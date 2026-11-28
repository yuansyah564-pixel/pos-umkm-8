# UMKM POS MultiMode v1.3.6

## Pembaruan

### Mode Kasir
- Home > Menu utama dibatasi menjadi Kasir, Absen, dan Pengaturan Printer.
- Dashboard tidak dapat diakses oleh Mode Kasir dan memberi pesan “Kasir tidak bisa mengakses”.
- Pengaturan Kasir berisi Pengaturan Printer, Pengaturan Struk, Absen, dan Logout Kasir. Kontrol layout gambar/inisial produk tidak tersedia di perangkat Kasir.
- Logout meminta konfirmasi; shift aktif dan transaksi tertunda harus diselesaikan terlebih dahulu. Setelah logout sukses, sesi perangkat dilepas dan aplikasi kembali ke pilihan Mode Server/Kasir.

### Server dan autentikasi
- Sebelum login shift pada Mode Server, master akun karyawan disinkronkan secara tegas ke layanan Server lokal. Aplikasi membaca ulang daftar karyawan Server sebelum meminta validasi PIN.
- Sinkronisasi rutin mempertahankan pembatasan percobaan PIN; lockout sementara hanya direset untuk NIK yang kredensial atau status aktifnya benar-benar berubah.
- Server Android mengikat listener LAN ke `0.0.0.0`, dengan listener loopback privat terpisah untuk terminal Kasir lokal pada HP Server.
- Alamat IPv4 Wi-Fi/hotspot diprioritaskan dan interface seluler/VPN dikecualikan dari kandidat alamat pairing. Status Server menampilkan alamat kandidat dan alamat listener.

### Branding dan onboarding
- Tombol kembali tersedia dalam alur awal pembuatan akun/pairing untuk kembali ke pilihan Mode Server/Kasir.
- Branding menggunakan ikon aplikasi unggahan terakhir, tautan `@jdvbussines`, dan footer Home “Since 2026”.

## Paket dan pipeline build

ZIP berisi source lengkap untuk GitHub Actions. Workflow membangun Android debug APK dan Windows NSIS installer EXE secara terpisah. Upload semua isi ZIP ke root repository lalu push ke `main`/`master` atau jalankan workflow secara manual. Unduh hasil pada artifacts workflow: `UMKMPOS-Android-APK` dan `UMKMPOS-Windows-Installer`.

## Hasil validasi source

- Pemeriksaan sintaks JavaScript: lulus.
- Rangkaian tes regresi JavaScript pada workflow: lulus.
- Tes SQLite multi-kasir: 6/6 lulus.
- Integritas ZIP: akan diperiksa pada paket final.
- Build APK/EXE di runner GitHub dan pengujian perangkat fisik belum dilakukan dalam sesi penyusunan ini.

## Koreksi paket GitHub (build fix)

Paket GitHub koreksi menyertakan kembali `native/android/PosMiniPrinterPlugin.java` dan `native/android/AndroidManifest.permissions.xml` yang terlewat dari ZIP sebelumnya. Workflow kini memiliki pemeriksaan preflight native Android sebelum instalasi plugin. Rincian: `docs/BUILD_FIX_ANDROID_NATIVE_SOURCE_1.3.6.md`.
