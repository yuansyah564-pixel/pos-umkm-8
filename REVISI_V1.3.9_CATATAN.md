# Catatan Revisi UMKM POS v1.3.9

## Perbaikan yang diterapkan

1. **Onboarding Mode Server**
   - Menambahkan helper field yang dipakai oleh layar onboarding.
   - Menambahkan alur formulir Buat Akun Toko Baru dengan validasi nama Owner, nama toko, password, konfirmasi password, dan modal awal.
   - Pembuatan akun menyimpan profil Owner, hash password sesuai mekanisme aplikasi yang ada, identitas Owner, mode Server, dan waktu awal uji coba.
   - Tombol Pulihkan Backup tetap diarahkan ke alur pemilihan file JSON dan validasi backup yang sudah tersedia.
   - Helper field juga memperbaiki form Login Owner yang memakai helper yang sama.

2. **Pairing QR kamera**
   - Menghapus garis bidik oranye/kuning yang menutupi area preview kamera.
   - Mempertahankan batas panduan scan putih dan alur scanner yang sudah ada.

3. **Menu koneksi terpisah**
   - Kontrol Server hanya untuk mengaktifkan, menghentikan, dan memeriksa Server jaringan.
   - Menu **Pairing Server** berdiri sendiri untuk membuat QR perangkat Kasir dan mengelola daftar perangkat yang telah dipasangkan.
   - Menu **Pairing WhatsApp** berdiri sendiri, terpisah dari Pairing Server.

4. **Ketahanan Server**
   - Validasi port Android Server (1024–65535).
   - Membersihkan socket dan status listener jika proses bind/start gagal.
   - Memastikan status listener diperbarui jika accept loop berhenti karena gangguan.
   - Memisahkan keberhasilan menyalakan listener dari kegagalan sinkronisasi master awal agar UI tidak salah melaporkan Server gagal aktif.
   - Menambahkan penanganan event `serverError` untuk memperbarui status Server di layar.

5. **Tutup shift**
   - Setelah endpoint tutup shift memberi respons berhasil, aplikasi memeriksa ulang status melalui endpoint status Server.
   - Aplikasi baru menandai shift lokal tutup dan menampilkan ringkasan setelah Server mengembalikan `found: true` dan `status: closed`.
   - Bila konfirmasi status belum didapat, aplikasi tidak menampilkan sukses palsu dan meminta pengguna mencoba lagi setelah koneksi diperiksa.

## Belum selesai / batasan yang diketahui

- **Pairing WhatsApp Web dan kirim otomatis belum diimplementasikan.** Arsip sumber yang diberikan belum memiliki service WhatsApp Web/session gateway di Android maupun Windows. Layar Pairing WhatsApp sengaja menampilkan status “Belum terhubung”; tidak membuat QR buatan atau menyatakan sesi telah aktif. Pengiriman WhatsApp manual yang sudah ada pada struk tetap dipertahankan. Untuk auto-send, delivery status, riwayat, dan resend diperlukan service terpisah dan pengujian akun WhatsApp nyata.
- Arsip ini tidak menyertakan project Android Gradle/`gradlew`/folder `android` siap-build. Karena itu APK Android tidak dapat dibuat atau diuji dari arsip ini saja. Source plugin Java telah diperiksa oleh source-contract tests, tetapi belum dikompilasi terhadap Android SDK/Capacitor runtime.
- Build installer Windows juga belum dijalankan karena dependensi `node_modules` tidak disertakan. Alur HTTP Server Windows diuji langsung dengan Node.js.
- Pairing QR, preview kamera, printer, izin Android, dan jaringan Wi-Fi/hotspot tetap memerlukan uji perangkat Android nyata sebelum dinyatakan siap produksi.

## Catatan pengujian

- Full regression suite: 46 file test (Node.js dan Python) dijalankan, seluruhnya lulus pada pengujian akhir.
- Pengulangan tambahan: 100 kali tes status/tutup shift, 100 kali tes Server Windows lokal, 100 kali tes kontrak QR pairing, serta 20 kali tes kasir mandiri tanpa Server LAN; seluruh pengulangan lulus.
- Pemeriksaan sintaks `node --check` dijalankan pada file JavaScript utama dan bridge.

Hasil tes otomatis tidak menggantikan uji perangkat Android fisik atau pengujian WhatsApp Web dengan akun nyata.
