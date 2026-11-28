# Status Revisi Arsitektur Multi Kasir

## Perubahan pada revisi ini
- POS Mini Revisi 2.18 dipertahankan sebagai aplikasi utama.
- Menu `Pengaturan > Multi Kasir (Server)` ditambahkan di aplikasi utama.
- UI Server terpisah dari prototipe lama tidak lagi menjadi aplikasi yang dibuild.
- Plugin HTTP Server native disertakan dan didaftarkan bersama plugin printer di MainActivity.
- Aplikasi POS Mini Kasir tetap menjadi APK terpisah.
- Workflow `main.yml` membangun POS Mini utama dan Kasir.

## Belum selesai
- Pengambilan IP lokal otomatis. Tampilan saat ini hanya placeholder, bukan alamat IP aktual.
- QR Code pairing dan pemindai kamera.
- Pengelolaan daftar perangkat dan pencabutan akses.
- Sinkronisasi master karyawan ke Server.
- Integrasi login Kasir ke database Server yang sudah dipersistenkan.
- Integrasi checkout POS Mini ke aplikasi Kasir.
- Integrasi antrean offline dengan checkout dan rekonsiliasi stok.
- Foreground service agar Server tetap hidup saat aplikasi diminimalkan/layar mati.
- Enkripsi TLS dan hardening API lokal.
- Build dan uji perangkat fisik.

## Pengujian wajib
1. Build dua APK melalui GitHub Actions.
2. Target minimum APK adalah Android 7 (API 24+). Layanan Server lokal menggunakan loopback dan tidak memerlukan Wi-Fi/internet untuk Kasir internal pada perangkat yang sama. Build dan uji fisik Android 7+ tetap wajib sebelum rilis.
3. Buka Pengaturan > Multi Kasir (Server), tekan Aktifkan Server dan periksa status.
4. Pastikan perangkat lain satu jaringan dapat mengakses endpoint health.
5. Baru setelah itu lanjutkan pairing dan sinkronisasi transaksi.
