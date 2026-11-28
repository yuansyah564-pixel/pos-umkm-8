import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';

// Expose the imported plugin explicitly because this app uses static script tags
// rather than a module bundler at runtime.
if (typeof window !== 'undefined') {
  window.UMKMBarcodeScanner = { BarcodeScanner, BarcodeFormat };
}
