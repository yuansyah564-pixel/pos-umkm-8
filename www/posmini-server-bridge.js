/* Unified Server bridge: Capacitor native implementation on Android and Electron local server on Windows. */
(function () {
  const plugin = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PosMiniServer;
  const desktop = () => window.PosMiniDesktop;
  const unavailable = () => new Error('Layanan Server lokal tidak tersedia. Gunakan APK Android atau installer Windows UMKM POS terbaru.');
  const has = () => !!plugin() || !!desktop();

  async function httpRequest(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const headers = Object.assign({}, opts.headers || {});
    const body = opts.body === undefined ? undefined : (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body));
    if (body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const timeoutMs = opts.timeoutMs || 8000;
    const fail = (code, message, extra) => Object.assign(new Error(message), { code }, extra || {});
    let status, text;
    const d = desktop(), p = plugin();
    if (d && d.httpRequest) {
      try {
        const r = await d.httpRequest({ url, method, headers, body, timeoutMs });
        status = r.status; text = r.body || '';
      } catch (e) { throw fail(e.code || 'NETWORK_ERROR', e.message || 'Kesalahan jaringan'); }
    } else if (p && p.httpRequest) {
      try { const r = await p.httpRequest({ url, method, headers, body, timeoutMs }); status = r.status; text = r.body || ''; }
      catch (e) { throw fail(e.code || 'NETWORK_ERROR', e.message || 'Kesalahan jaringan'); }
    } else {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try { const r = await fetch(url, { method, headers, body, signal: ctl.signal }); status = r.status; text = await r.text(); }
      catch (e) { throw fail(e.name === 'AbortError' ? 'TIMEOUT' : 'FETCH_BLOCKED', e.message || 'fetch gagal'); }
      finally { clearTimeout(timer); }
    }
    let json = null; try { json = text ? JSON.parse(text) : null; } catch (_) { json = null; }
    if (status === 404) throw fail('ENDPOINT_NOT_FOUND', 'Endpoint tidak ditemukan', { status });
    if (json === null && status !== 204) throw fail('INVALID_RESPONSE', 'Respons Server bukan JSON yang valid', { status, raw: String(text).slice(0, 200) });
    return { status, ok: status >= 200 && status < 300 && (!json || json.ok !== false), json: json || {} };
  }

  const api = {
    available: async () => has(),
    exitApp: async () => { const d=desktop(), p=plugin(); if(d?.exitApp)return d.exitApp(); if(p)return p.exitApp(); throw unavailable(); },
    resetData: async () => { const d=desktop(), p=plugin(); if(d?.resetData)return d.resetData(); if(p?.resetServerData)return p.resetServerData(); throw unavailable(); },
    status: async () => { const d=desktop(), p=plugin(); if(d?.status)return d.status(); if(p)return p.status(); throw unavailable(); },
    getServerSnapshot: async () => { const d=desktop(), p=plugin(); if(d?.getServerSnapshot)return d.getServerSnapshot(); if(p?.getServerSnapshot)return p.getServerSnapshot(); throw unavailable(); },
    restoreServerBackupSnapshot: async snapshot => { const d=desktop(), p=plugin(); if(d?.restoreServerBackupSnapshot)return d.restoreServerBackupSnapshot(snapshot); if(p?.restoreServerBackupSnapshot)return p.restoreServerBackupSnapshot({snapshotJson:JSON.stringify(snapshot)}); throw unavailable(); },
    forceUnlockCashier: async nik => { const d=desktop(), p=plugin(); if(d?.forceUnlockCashier)return d.forceUnlockCashier(nik); if(p?.forceUnlockCashier)return p.forceUnlockCashier({nik}); throw unavailable(); },
    networkInfo: async () => { const d=desktop(), p=plugin(); if(d?.status)return d.status(); if(p)return p.status(); throw unavailable(); },
    start: async (port=8787) => { const d=desktop(), p=plugin(); if(d?.start)return d.start(port); if(p)return p.startServer({port}); throw unavailable(); },
    startLocal: async () => { const d=desktop(), p=plugin(); if(d?.startLocal)return d.startLocal(); if(p?.startLocalServer)return p.startLocalServer(); throw unavailable(); },
    stop: async () => { const d=desktop(), p=plugin(); if(d?.stop)return d.stop(); if(p)return p.stopServer(); throw unavailable(); },
    createPairingCode: async () => { const d=desktop(), p=plugin(); if(d?.createPairingCode)return d.createPairingCode(); if(p)return p.createPairingCode(); throw unavailable(); },
    serverTerminalCredentials: async () => { const d=desktop(), p=plugin(); if(d?.serverTerminalCredentials)return d.serverTerminalCredentials(); if(p?.getServerTerminalCredentials)return p.getServerTerminalCredentials(); throw unavailable(); },
    getServerTerminalCredentials: async () => api.serverTerminalCredentials(),
    setEmployees: async employees => { const d=desktop(), p=plugin(); if(d?.setEmployees)return d.setEmployees(employees); if(p)return p.setEmployees({employees}); throw unavailable(); },
    setMasterData: async (data, stockDeltas=[]) => { const d=desktop(), p=plugin(); if(d?.setMasterData)return d.setMasterData(data,stockDeltas); if(p)return p.setMasterData({data,stockDeltas}); throw unavailable(); },
    request: httpRequest,
    addListener: async (eventName, callback) => { const d=desktop(), p=plugin(); if(d?.addListener)return d.addListener(eventName,callback); if(p?.addListener)return p.addListener(eventName,callback); throw unavailable(); },
    describeError: e => {
      const m = { TIMEOUT: 'Server tidak merespons (timeout). Periksa IP, port, dan jaringan Wi-Fi.',
        CONNECT_FAILED: 'Server tidak aktif atau IP tidak dapat dijangkau. Pastikan Server menyala dan satu jaringan.',
        UNKNOWN_HOST: 'Alamat Server tidak dikenali. Periksa penulisan alamat.',
        INVALID_URL: 'Alamat Server harus diawali http:// , contoh http://192.168.1.5:8787',
        ENDPOINT_NOT_FOUND: 'Endpoint tidak ditemukan. Versi layanan Server UMKM POS mungkin berbeda.',
        INVALID_RESPONSE: 'Respons Server tidak valid.',
        FETCH_BLOCKED: 'Permintaan diblokir WebView (CSP/CORS/Private Network). Gunakan aplikasi POS Mini terbaru.',
        PAIRING_CODE_EXPIRED: 'Kode pairing sudah kedaluwarsa. Buat kode baru di Server.',
        PAIRING_CODE_INVALID: 'Kode pairing salah atau sudah dipakai.',
        NETWORK_ERROR: 'Kesalahan jaringan: ' + (e && e.message || '') };
      return (e && m[e.code]) || (e && e.message) || 'Terjadi kesalahan.';
    }
  };
  window.PosMiniServer = api;
})();
