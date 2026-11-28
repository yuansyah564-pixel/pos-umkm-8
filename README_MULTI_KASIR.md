# POS Mini Multi Mode: Satu APK, Dua Peran Perangkat

Semua perangkat menggunakan APK yang sama. Peran dipilih satu kali saat onboarding awal dan dikunci secara persisten pada perangkat.

## Mode Server
- Menjalankan Server lokal dan mengelola data toko.
- Dapat membuka terminal Kasir lokal sendiri dengan identitas perangkat terpisah.
- Boleh berjualan dengan NIK berbeda dari NIK yang sedang aktif pada perangkat lain.
- Memantau sesi remote serta melepaskan lock NIK melalui administrasi Server.

## Mode Kasir
- Terhubung ke Server melalui Wi-Fi/hotspot lokal.
- Menyimpan cache master produk dan data karyawan.
- Perubahan master produk baru diterapkan setelah pengguna menekan Refresh.
- Buka Shift mencocokkan NIK/PIN dari data lokal; Server tetap mengelola penguncian NIK satu perangkat satu sesi.
- Home Mode Kasir hanya menampilkan Kasir, Absen, dan Pengaturan Printer.
- Pengaturan Kasir hanya menampilkan Pengaturan Printer, Pengaturan Struk, Absen, dan Logout Kasir. Pengaturan layout produk tetap berada di Mode Server.
- Logout meminta konfirmasi, tidak mengizinkan keluar ketika shift masih aktif atau transaksi belum tervalidasi, lalu mengembalikan perangkat ke pemilihan Mode Server/Kasir.
- Printer dan struk merupakan pengaturan lokal perangkat Kasir.

## Transaksi dan stok
- Server adalah pusat penerimaan transaksi dan validasi stok.
- Stok diperiksa dan dikurangi secara atomik di Server saat transaksi diterima.
- ID transaksi digunakan untuk idempotensi saat retry.
- Transaksi yang masuk antrean saat offline belum dianggap final sampai Server memvalidasi.
- Riwayat transaksi, mutasi stok, setoran, dan shift disimpan/ditarik melalui layanan Server.

## Revisi UI 20 November 2026
- Kartu Home menampilkan “Halo! Selamat Datang” dan nama sesi lokal; jika belum ada sesi, tampil “Sahabat!”.
- Spending Overview: Total Struk Tercetak, Keuntungan, Margin.
- Promo mendukung Periode, Tanggal Tertentu, dan Hari Tertentu.

## Status pengujian
Tes simulasi SQLite multi-kasir dan jadwal promo lulus pada source. Pemeriksaan sintaks JavaScript lulus. Build APK Android dan uji fisik lintas perangkat belum dijalankan pada lingkungan penyusunan ZIP ini.


## Server Android dan Windows

Server Android menerima koneksi LAN melalui listener yang terikat ke seluruh interface, sedangkan Kasir pada perangkat Server sendiri memakai layanan privat loopback. Daftar alamat jaringan memprioritaskan Wi-Fi/hotspot agar alamat seluler tidak dipilih sebagai alamat pairing. Login kasir memverifikasi master karyawan yang sudah disinkronkan ke database autentikasi Server.

## Server pada PC Windows

EXE Windows sekarang menjalankan layanan HTTP dan WebSocket lokal pada port 8787 sehingga dapat menjadi Server utama untuk HP Android Kasir. Lihat `docs/WINDOWS_PC_SERVER_CONNECT_ANDROID.md` untuk panduan IP, pairing, dan Windows Firewall.


### Penggunaan kasir pada perangkat Server itu sendiri

Kasir pada PC/HP Server dapat dibuka tanpa mengaktifkan Server LAN dan tanpa HP Kasir tambahan. Aplikasi menggunakan layanan lokal privat `127.0.0.1` pada port dinamis hanya untuk operasi shift dan transaksi perangkat tersebut. Aktifkan Server LAN hanya ketika membutuhkan koneksi multi-perangkat. Tombol Hentikan Server hanya menghentikan akses jaringan, bukan kasir lokal di perangkat Server.


## Auto Produksi dari HP Kasir dan sesi setelah tutup shift
- Auto Produksi memakai sesi shift yang dibuka pada HP Kasir itu sendiri. Tidak diperlukan login kasir dari komputer Owner/Server.
- Jika sesi di HP kedaluwarsa tetapi shift masih tercatat aktif di Server, HP meminta verifikasi NIK/PIN kembali pada perangkat yang sama.
- Perangkat HP tetap harus dipasangkan ke Server dan dapat menjangkau Server untuk memperbarui stok bersama. Auto Produksi tidak dijalankan secara offline pada cache HP karena dapat menyebabkan stok pusat tidak konsisten.
- Setelah tutup shift dikonfirmasi Server, token sesi diakhiri, status shift lokal ditutup, dan tombol **Login Ulang** membuka form NIK/PIN untuk shift berikutnya.
