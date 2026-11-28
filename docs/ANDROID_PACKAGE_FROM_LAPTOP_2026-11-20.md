# Android package conversion - 20 November 2026

Paket ini disusun untuk Android dari source Android POS Mini Multi Mode dan mengambil pembaruan `www/app.js` dari paket laptop terakhir. Yang dibawa dari paket laptop adalah pemisahan dashboard berdasarkan mode perangkat, bukan service worker/PWA.

## Perubahan yang dibawa

- Mode Kasir: kartu Home menyapa karyawan yang memiliki sesi lokal; jika belum login menampilkan Sahabat.
- Mode Kasir: Spending Overview menampilkan total struk tercetak, keuntungan, dan margin.
- Mode Server: hero Total Sales Hari Ini dan slide ringkasan penjualan Server tetap menggunakan tampilan Server.
- Promo: mempertahankan jadwal Periode, Tanggal Tertentu, dan Hari Tertentu di source aplikasi.

## Android native yang dipertahankan

- `capacitor.config.json`, `package.json`, dan workflow Android GitHub Actions.
- `native/server/PosMiniServerPlugin.java`.
- `native/android/.../PosMiniPrinterPlugin.java` dan izin manifest.
- Skrip registrasi plugin native dan branding.
- Android `www/index.html`, server bridge, printer bridge, CSS, splash, dan assets.

## Verifikasi source

Jalankan `node --check www/app.js`, `node --check www/posmini-server-bridge.js`, `node --check www/posmini-printer-bridge.js`, `node tests/test_promo_schedules.js`, `node tests/test_home_dashboard_scope.js`, dan `python3 tests/test_multikasir_sqlite_flow.py`.

Build APK dan pengujian pada perangkat fisik tetap harus dijalankan melalui GitHub Actions dan dua perangkat Android.
