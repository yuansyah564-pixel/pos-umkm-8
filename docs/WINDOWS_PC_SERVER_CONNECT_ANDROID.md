# Windows PC sebagai Server POS Mini untuk HP Android

## Yang disediakan
- HTTP API lokal pada semua interface jaringan (`0.0.0.0`, port default 8787).
- WebSocket `/ws` untuk notifikasi perubahan master data, transaksi, dan shift.
- Kode pairing sekali pakai dengan masa berlaku lima menit.
- Identitas terminal Kasir lokal khusus PC Server, terpisah dari setiap HP Kasir.
- Database JSON persisten pada direktori data aplikasi Windows.
- Lock NIK lintas perangkat, proses checkout terserialisasi, pemeriksaan stok, idempotensi transaksi, serta penyimpanan shift.
- Layanan tetap berjalan saat jendela disembunyikan ke system tray.

## Cara menghubungkan HP
1. Buka EXE Windows dan pilih Mode Server pada konfigurasi awal.
2. Pastikan laptop dan HP berada pada jaringan Wi-Fi/hotspot yang sama.
3. Aktifkan Server dari Pengaturan > Multi Kasir. Catat alamat IPv4 yang muncul, contohnya `http://192.168.1.20:8787`.
4. Buat kode pairing dari panel Pairing Perangkat Kasir.
5. Pada HP, pilih Mode Kasir lalu buka Pengaturan > Koneksi Server. Masukkan alamat laptop dan kode pairing.
6. Izinkan aplikasi di Windows Defender Firewall pada jaringan Private.

Jika Windows Firewall tidak menampilkan dialog izin, buka terminal sebagai Administrator:

```bat
netsh advfirewall firewall add rule name="POS Mini Local Server" dir=in action=allow protocol=TCP localport=8787 profile=private
```

Jika port 8787 dipakai aplikasi lain, ubah port pada panel Server dan pastikan port yang sama dibuka di firewall.

## Catatan operasional
- Jangan gunakan Guest Wi-Fi atau jaringan yang mengisolasi perangkat satu sama lain.
- Laptop harus tetap hidup dan tersambung ke jaringan. Menutup jendela saat Server aktif hanya menyembunyikan aplikasi ke tray; proses Server tetap berjalan.
- Pilih menu tray **Keluar dan Hentikan Server** untuk mematikan layanan.
- Data Server Windows disimpan permanen di folder profil khusus `%APPDATA%\UMKM POS`, dalam file `umkm-pos-server-db.json`. Jangan hapus folder profil aplikasi ketika memperbarui EXE. Simpan backup secara berkala. Lindungi akun Windows dan buat backup berkala.
- Database Windows tidak otomatis sama dengan database Server Android. Tetapkan satu perangkat sebagai Server pusat untuk satu toko.

## Batasan build/test
Tes otomatis menguji health API, pairing, WebSocket, login bersamaan, lock satu NIK, shift, checkout, persaingan stok, idempotensi, dan pemulihan database. Tes jaringan HP fisik dan build EXE final tetap harus dijalankan melalui GitHub Actions dan diuji pada jaringan toko.
