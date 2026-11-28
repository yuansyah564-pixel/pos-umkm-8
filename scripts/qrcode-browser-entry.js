import QRCode from 'qrcode';

// Expose the browser API expected by the static HTML app.
// esbuild resolves qrcode's `browser` entry, so this does not rely on the
// optional precompiled build/qrcode.min.js file removed from qrcode@1.5.2+.
if (typeof window !== 'undefined') {
  window.QRCode = QRCode;
}
