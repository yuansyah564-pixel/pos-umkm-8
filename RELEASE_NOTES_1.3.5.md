# UMKM POS MultiMode v1.3.5

## Perubahan utama

- Home Mode Kasir dibatasi pada Kasir, Absen, Pengaturan Printer, dan Cetak SKU. Dashboard tidak dapat dibuka dari perangkat Kasir dan menampilkan pesan “Kasir tidak bisa mengakses”.
- Pengaturan perangkat Kasir hanya menampilkan Pengaturan Printer dan Pengaturan Struk. Pengaturan layout Kasiran seperti gambar/inisial produk hanya tersedia di Mode Server.
- Pengaturan Admin memiliki dua submenu: Pengaturan Profil Toko dan Keamanan dan Akun Admin. Hak Akses dihapus dari menu Admin; Backup Lengkap & Pemulihan tetap di bagian Profil Owner.
- Halaman pembuatan akun/pairing Mode Server dan Mode Kasir memiliki tombol Kembali ke pilihan mode selama onboarding belum selesai.
- Branding aplikasi menggunakan logo UMKM POS transparan, tautan @jdvbussines ke https://profiljdvbusiness.netlify.app, serta footer Home “Since 2026”.
- Tutup Shift yang berhasil membersihkan sesi kasir aktif dan kembali ke halaman Kasiran.
- Master karyawan Server disinkronkan sebelum validasi NIK/PIN, untuk mencegah data autentikasi Server tertinggal dari data yang baru disimpan.

## Arsitektur perangkat

Mode Server pada perangkat yang sama tetap memakai layanan lokal melalui localhost/private loopback, bukan koneksi Wi-Fi LAN atau pairing ke perangkat lain. Perangkat Kasir terpisah tetap berkomunikasi ke Server melalui jaringan lokal sesuai konfigurasi pairing.

## Paket GitHub

ZIP source menempatkan `.github`, `www`, `electron`, `native`, `branding`, `scripts`, `tests`, dan file proyek di root arsip. Dokumen catatan revisi lama `REVISION_*.md` dan `docs/REVISI_*.md` tidak disertakan. Folder source, aset branding, native plugin, dan workflow CI tetap dipertahankan.

## Validasi otomatis

- 40 tes JavaScript/Node.js.
- 6 tes SQLite.
- Pemeriksaan sintaks JavaScript dan integritas ZIP.

Tes fisik pada perangkat Android, printer Bluetooth, dan installer Windows belum dilakukan pada sesi ini.
