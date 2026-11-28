/* Offline QR pairing helper. Uses ML Kit on Android and BarcodeDetector as a desktop/web fallback. */
(function (root) {
  'use strict';
  const QR_TYPE = 'UMKM_POS_PAIRING';
  const isValidIpv4 = value => {
    const parts = String(value || '').split('.');
    return parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
  };
  function buildPayload({ pairingCode, serverAddress, port }) {
    const code = String(pairingCode || '').trim().toUpperCase();
    const address = String(serverAddress || '').trim();
    const numericPort = Number(port);
    if (!/^[A-Z0-9]{6,12}$/.test(code)) throw new Error('Kode pairing tidak valid.');
    if (!isValidIpv4(address) || address === '0.0.0.0' || address === '127.0.0.1') throw new Error('Alamat IPv4 Server tidak valid. Pastikan Server terhubung ke Wi-Fi atau hotspot.');
    if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) throw new Error('Port Server tidak valid.');
    return { type: QR_TYPE, version: 1, pairingCode: code, serverAddress: address, port: numericPort };
  }
  function decodePayload(rawValue) {
    let parsed;
    try { parsed = JSON.parse(String(rawValue || '')); }
    catch (_) { throw new Error('QR tidak dikenali. Pindai QR Pairing dari UMKM POS Mode Server.'); }
    if (!parsed || parsed.type !== QR_TYPE || Number(parsed.version) !== 1) throw new Error('QR bukan QR Pairing UMKM POS yang didukung.');
    return buildPayload(parsed);
  }
  function generate(canvas, payload) {
    if (!root.QRCode || typeof root.QRCode.toCanvas !== 'function') throw new Error('Modul QR Code belum tersedia. Instal ulang paket aplikasi terbaru.');
    return new Promise((resolve, reject) => root.QRCode.toCanvas(canvas, JSON.stringify(buildPayload(payload)), {
      width: 280, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#101828', light: '#FFFFFF' }
    }, error => error ? reject(error) : resolve(canvas)));
  }
  function makeOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'barcode-scanner-modal umkm-qr-scan-overlay';
    overlay.innerHTML = `<div class="umkm-qr-scan-panel"><div class="umkm-qr-scan-top"><b>Scan Barcode Server</b><button type="button" class="umkm-qr-scan-close" aria-label="Tutup pemindai">×</button></div><div class="umkm-qr-scan-guide"><span></span></div><p>Arahkan kamera ke QR Pairing pada HP atau PC Server.</p><small>QR berisi alamat Server, port, dan kode pairing.</small><video class="umkm-qr-scan-video" playsinline muted></video></div>`;
    document.body.appendChild(overlay);
    document.body.classList.add('barcode-scanner-active');
    return overlay;
  }
  async function scan() {
    const overlay = makeOverlay();
    const closeButton = overlay.querySelector('.umkm-qr-scan-close');
    const video = overlay.querySelector('video');
    let listener = null, stream = null, raf = 0, scanner = null, settled = false;
    let resolveResult, rejectResult;
    const resultPromise = new Promise((resolve, reject) => { resolveResult = resolve; rejectResult = reject; });
    const cleanup = async () => {
      if (raf) cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach(track => track.stop());
      if (video) video.srcObject = null;
      try { if (listener) await listener.remove(); } catch (_) {}
      try { if (scanner?.stopScan) await scanner.stopScan(); } catch (_) {}
      document.body.classList.remove('barcode-scanner-active');
      overlay.remove();
    };
    const finish = async (value, error) => {
      if (settled) return;
      settled = true;
      await cleanup();
      if (error) rejectResult(error); else resolveResult(value);
    };
    closeButton.addEventListener('click', () => finish(null, new Error('Pemindaian QR dibatalkan.')));
    try {
      const capacitor = root.Capacitor;
      const isAndroid = !!(capacitor && typeof capacitor.getPlatform === 'function' && capacitor.getPlatform() === 'android');
      const scannerBundle = root.UMKMBarcodeScanner;
      scanner = isAndroid ? scannerBundle?.BarcodeScanner : null;
      if (scanner?.startScan && scanner?.addListener) {
        const permission = await scanner.requestPermissions();
        if (!['granted', 'limited'].includes(permission?.camera)) throw new Error('Izin kamera belum diberikan. Izinkan kamera untuk memindai QR Pairing.');
        listener = await scanner.addListener('barcodesScanned', event => {
          const barcode = (event?.barcodes || []).find(item => item?.rawValue);
          if (barcode?.rawValue) finish(barcode.rawValue, null);
        });
        await scanner.startScan({ formats: [scannerBundle.BarcodeFormat.QrCode], lensFacing: 'BACK' });
      } else if (root.BarcodeDetector && navigator.mediaDevices?.getUserMedia) {
        const detector = new root.BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
        video.style.display = 'block'; video.srcObject = stream; await video.play();
        const detectFrame = async () => {
          if (settled) return;
          try {
            const matches = await detector.detect(video);
            const found = matches.find(item => item?.rawValue);
            if (found?.rawValue) { await finish(found.rawValue, null); return; }
          } catch (_) {}
          if (!settled) raf = requestAnimationFrame(detectFrame);
        };
        detectFrame();
      } else {
        throw new Error('Pemindai QR tidak tersedia. Gunakan APK UMKM POS Android terbaru yang sudah dilengkapi modul pemindai.');
      }
    } catch (error) {
      await finish(null, error);
    }
    return resultPromise;
  }
  root.UMKMQrPairing = { buildPayload, decodePayload, generate, scan };
})(typeof window !== 'undefined' ? window : globalThis);
