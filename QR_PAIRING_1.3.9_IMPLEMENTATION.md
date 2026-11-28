# QR Pairing and Device Logout v1.3.9

## QR payload
The QR is a JSON payload with exactly these fields:

- `type`: `UMKM_POS_PAIRING`
- `version`: `1`
- `pairingCode`: one-time Server-issued code
- `serverAddress`: Server IPv4 address
- `port`: Server TCP port

The pairing code remains managed by the existing Server endpoint and expires after five minutes. The QR itself is locally rendered; it is not uploaded to an external QR service.

## Pairing flow
- Server status is read to obtain the IPv4 address and port.
- Server creates one-time code and renders the QR using the local `qrcode` browser bundle generated from the npm module by esbuild during `npm install`.
- Kasir scans QR using the imported Capacitor ML Kit plugin on Android. Its JavaScript bridge is bundled for the static-script app with esbuild during `npm install`. BarcodeDetector is used for desktop/web when available.
- Both the onboarding path and the Koneksi Server settings path use Scan Barcode Server. No manual address, port, or pairing-code inputs remain on the Kasir connection page.
- Payload is type/version/IPv4/port/code validated before the Kasir contacts `/api/v1/health` and claims `/api/v1/pair/claim`.

## Logout semantics
- The device token identifies only the requesting paired device.
- Server refuses logout if the device has any open shift.
- Otherwise all cashier sessions tied to that device are deleted and the paired device record is marked inactive.
- The client clears its local paired identity/session and returns to device-mode selection.
