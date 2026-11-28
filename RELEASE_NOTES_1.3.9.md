# UMKM POS MultiMode v1.3.9

## Aktivasi Lisensi
- Setelah kode lisensi UMKM POS tervalidasi dan aktivasi berhasil, aplikasi menampilkan ucapan Selamat Datang di JDV Group beserta ucapan terima kasih atas dukungan pembelian lisensi.

## Logout Kasir dan Pelepasan Perangkat
- Logout dari Mode Kasir sekarang menghubungi Server menggunakan token pairing perangkat, sehingga sesi server yang tertinggal tetap dapat dibersihkan meskipun token login kasir lokal sudah tidak tersedia.
- Server memeriksa shift terbuka. Logout ditolak dengan pesan yang jelas jika perangkat masih memiliki shift aktif.
- Setelah tidak ada shift terbuka, Server menghapus semua sesi kasir milik perangkat tersebut dan menonaktifkan status pairing perangkat.
- Aplikasi menghapus status login, token sesi, token perangkat, dan data pairing lokal, lalu kembali ke layar awal pemilihan Mode Server/Kasir.
- Endpoint logout Android dan Windows menerapkan validasi token perangkat dan pembersihan sesi dalam satu operasi terkontrol.

## QR Pairing Server
- Mode Server menampilkan QR Pairing otomatis, tidak lagi hanya menampilkan kode teks.
- QR memuat tiga data: kode pairing sekali pakai, alamat IPv4 Server, dan port Server.
- Kode pairing mengikuti masa berlaku lima menit dan hanya dapat digunakan sekali di Server.
- Mode Kasir hanya menampilkan tombol Scan Barcode Server. Pemindaian QR mengisi alamat, port, dan kode secara otomatis tanpa input manual.
- Pemindaian Android menggunakan plugin Capacitor ML Kit Barcode Scanning 7.3.0 (Capacitor 7); desktop/browser menggunakan BarcodeDetector bila didukung.
- QR dibuat secara lokal/offline menggunakan bundle QR Code yang disalin ke `www/vendor` saat `npm install`; tidak memakai layanan QR daring.

## Pipeline dan validasi
- Versi proyek dinaikkan ke v1.3.9.
- Workflow GitHub Actions memeriksa aset QR lokal, menjalankan regresi aplikasi, dan tetap membangun APK Android serta installer Windows.
- Tes integrasi Server Windows dan kontrak QR v1.3.9 dijalankan lokal pada sesi revisi.
- Build APK/EXE GitHub Actions dan uji kamera/perangkat fisik belum dijalankan pada sesi ini. Jalankan workflow setelah mengunggah ZIP source ke repository.


## Hotfix dependency QR untuk GitHub Actions
- Memperbaiki kegagalan `postinstall` karena npm `qrcode@1.5.4` tidak memuat direktori precompiled `build/`.
- QR browser asset sekarang dibangun langsung dari package `qrcode` dengan esbuild dan browser entry point.
- Bridge ML Kit tetap dibundel lokal; dua aset tetap diverifikasi oleh workflow sebelum proses build.
- APK/EXE harus dibangun ulang dari ZIP hotfix ini.
