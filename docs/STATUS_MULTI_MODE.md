# Status Revisi Multi Mode

## Dikerjakan
1. Menghapus kartu pemilihan mode yang tampil di luar menu.
2. Menambahkan menu `Pengaturan Server` pada bagian awal Pengaturan.
3. Submenu Pengaturan Server menyediakan pilihan Mode Server dan Mode Kasir.
4. Setiap pilihan meminta konfirmasi terlebih dahulu.
5. Setelah mode disimpan, popup keberhasilan ditampilkan.
6. Tombol Oke memanggil native Android `finishAffinity()` untuk menutup aplikasi.
7. Mode tersimpan dan digunakan saat aplikasi dibuka kembali.
8. Item menu kontrol di Pengaturan menyesuaikan mode aktif: `Kontrol Server` atau `Koneksi Server`.
9. Hak Akses Menu diubah dari dropdown menjadi switch per menu.
10. Switch ON menyimpan `employee`, sehingga karyawan dapat mengakses.
11. Switch OFF menyimpan `admin`, sehingga akses memerlukan verifikasi Admin melalui NIK dan password sesuai sistem autentikasi yang sudah ada.

## Pemeriksaan source
- Sintaks JavaScript diperiksa dengan `node --check`.
- APK belum dibuild dalam lingkungan ini.
- Native `finishAffinity()` sudah ditambahkan ke plugin PosMiniServer dan dipanggil dari tombol Oke.

## Belum selesai
- UI pairing masih kode manual, belum QR.
- Scan QR kamera.
- Sinkronisasi master karyawan.
- Integrasi checkout, antrean offline, dan sinkronisasi transaksi end-to-end.
- Foreground service untuk menjaga Server tetap berjalan saat aplikasi diminimalkan.
- Hardening keamanan jaringan lokal.
- Build Actions dan pengujian fisik.

## Revisi onboarding awal
- Pilihan Mode Server/Kasir dipindahkan ke alur pembukaan pertama.
- Server melanjutkan ke pembuatan akun atau pemulihan backup toko.
- Kasir langsung diarahkan ke pairing Server dan menyimpan identitas perangkat setelah pairing berhasil.
- Pairing belum sama dengan sinkronisasi seluruh backup. Transfer database toko lintas perangkat dan auto-login penuh masih memerlukan implementasi serta pengujian lanjutan.
- `Failed to fetch` diberi pesan diagnosis yang lebih jelas; keberhasilan komunikasi harus diuji pada APK Android di jaringan lokal.


## Perbaikan komunikasi pairing Android (18 November 2026)
- Hasil tes perangkat menunjukkan `GET /api/v1/health` berhasil dari browser HP Kasir, tetapi pairing dari WebView gagal dengan `Failed to fetch`.
- Konfigurasi Capacitor Android mengaktifkan mixed content agar WebView aplikasi dapat mengirim HTTP ke alamat IP lokal Server. Ini diperlukan karena UI aplikasi berjalan pada origin lokal yang aman sedangkan Server LAN masih memakai HTTP.
- Server menambahkan header CORS preflight dan `Access-Control-Allow-Private-Network: true` untuk permintaan `OPTIONS` dari WebView/Chromium.
- Setelah APK dibangun ulang, uji ulang pairing menggunakan kode baru yang belum kedaluwarsa. Perbaikan ini belum dianggap terverifikasi sampai pairing berhasil pada dua perangkat fisik.

## Investigasi dan perbaikan Failed to fetch (19 November 2026)
**Akar masalah utama:** `www/index.html` memuat meta CSP `default-src 'self'` tanpa `connect-src`. WebView memblokir semua `fetch` ke `http://192.168.x.x:8787`, sedangkan Chrome biasa tidak memakai CSP itu. Karena itu `/health` berhasil di Chrome tetapi gagal di aplikasi. Revisi CORS/PNA/mixed content sebelumnya tidak menyentuh penyebab ini.

**Perubahan:**
1. CSP: ditambah `connect-src 'self' http: https: ws:`.
2. Plugin native `PosMiniServer.httpRequest` (GET/POST, header, body JSON, timeout, status HTTP, body asli). Kasir memakainya lebih dulu; `fetch` hanya cadangan jika plugin tidak ada.
3. Error dibedakan: TIMEOUT, CONNECT_FAILED, UNKNOWN_HOST, INVALID_URL, ENDPOINT_NOT_FOUND, INVALID_RESPONSE, FETCH_BLOCKED, PAIRING_CODE_EXPIRED, PAIRING_CODE_INVALID.
4. Server: exception kini mengembalikan JSON error (sebelumnya socket ditutup tanpa respons yang juga tampil sebagai Failed to fetch).
5. Server: Store ID unik permanen, dikirim di `/health` dan `/pair/claim`; Kasir menyimpannya.

**Belum diuji:** kode belum dikompilasi dan belum dijalankan di perangkat. Verifikasi wajib: build APK lalu pairing pada dua HP fisik.
**Masih belum dikerjakan:** QR, sinkronisasi produk/karyawan/stok, checkout ke Server, antrean offline, foreground service, backup terpusat, hak akses di sisi Server.


## Revisi integrasi tahap lanjutan (19 November 2026)
- Mode Server melewati verifikasi NIK/password Admin berulang pada pemeriksaan akses menu (`go`) dan helper `adminAuth`; mode Kasir tetap mengikuti aturan hak akses lokal.
- API `GET /api/v1/devices` ditambahkan untuk menampilkan perangkat yang sudah pairing. Database devices ditingkatkan dengan kolom `last_seen`; aktivitas perangkat tercatat saat token digunakan. Status yang ditampilkan adalah Terdaftar/Nonaktif, bukan indikator online real-time.
- Master karyawan lokal pada perangkat Server dikirim ke plugin native ketika data disimpan dan tersedia tombol Sinkronkan Sekarang. PIN di-hash di native. Hanya karyawan yang memiliki NIK dan PIN terisi yang dikirim.
- Belum diimplementasikan pada tahap ini: sinkronisasi seluruh master produk/stok/profil toko, push real-time/WebSocket, antrean transaksi end-to-end, autentikasi sesi ke seluruh alur POS, pencabutan perangkat, serta Android Foreground Service.
- Build APK dan uji dua perangkat belum dilakukan. Perubahan harus dianggap kandidat revisi untuk diuji, bukan rilis terverifikasi.


## Revisi Multi-Kasir: transaksi dan stok Server (19 November 2026)
Status source: implementasi kandidat final telah dimasukkan; lihat `docs/REVISI_FINAL_TRANSAKSI_SERVER.md`.

Perubahan ini menggantikan catatan lama bahwa checkout Server, antrean transaksi, dan sinkronisasi operasional belum dikerjakan. Pemeriksaan source dan model SQL telah dijalankan. APK Android serta pengujian dua HP masih perlu dilakukan karena Android SDK/Gradle tidak tersedia pada lingkungan pengerjaan.
