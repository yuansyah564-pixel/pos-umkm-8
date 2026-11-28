# POS Mini Android: Perbaikan penyimpanan backup

- Fungsi download sekarang mencoba menyimpan file melalui Capacitor Filesystem ke `Download/<nama-file>` pada Android.
- Jika Filesystem tidak tersedia, fungsi fallback ke unduhan browser.
- Tambahkan dependency `@capacitor/filesystem`; jalankan `npm install` dan `npx cap sync android` sebelum build.

Catatan: source archive yang diberikan hanya berisi web assets dan konfigurasi Capacitor, tidak menyertakan folder Android native. Integrasi printer Bluetooth/USB dan scanner native perlu diuji pada perangkat dan printer target; fitur web camera BarcodeDetector saja tidak menjamin dukungan di Android WebView.


## Izin kamera dan Bluetooth Android
- Menambahkan `android.permission.CAMERA` ke manifest Android hasil generate.
- Izin Bluetooth Android 12+ tetap memakai `BLUETOOTH_SCAN` dan `BLUETOOTH_CONNECT`; Android biasanya menampilkannya sebagai satu grup **Perangkat di sekitar**, bukan label Bluetooth terpisah.
- Pada Android 11 ke bawah, pemindaian Bluetooth juga memerlukan izin lokasi runtime sesuai versi Android dan kebijakan perangkat.
- Setelah build ulang dan install APK, buka Info Aplikasi > Izin untuk memeriksa Kamera dan Perangkat di sekitar.

Catatan: penambahan deklarasi izin membuat izin kamera terdaftar di APK, tetapi keberhasilan scan tetap bergantung pada pemberian izin runtime WebView dan dukungan BarcodeDetector pada WebView perangkat.


## Perbaikan komunikasi izin Bluetooth Native ↔ WebView
- `BLUETOOTH_SCAN` dan `BLUETOOTH_CONNECT` diminta bersama saat scan pada Android 12+.
- Callback izin scan kini memeriksa hasil aktual Android; jika diberikan, callback melanjutkan `startScan()` untuk permintaan yang sama, bukan meminta pengguna menekan tombol lagi.
- `BLUETOOTH_CONNECT` untuk daftar perangkat tersimpan, pairing, dan cetak memiliki callback masing-masing yang melanjutkan operasi setelah izin diberikan.
- `isAvailable()` meminta izin CONNECT saat dibutuhkan dan mengembalikan status permission native.
- Ditambahkan metode bridge `permissionStatus()` untuk membaca status izin terbaru dari Android.
- Android 6–11 meminta izin lokasi runtime sebelum discovery Bluetooth.
- Tidak ada perubahan pada HTML/CSS tampilan POS Mini maupun Pengaturan Printer.


## Diagnostik izin Bluetooth Native (pembaruan)
- Pemeriksaan status izin sekarang memakai `Context.checkSelfPermission()` langsung pada Android, bukan hanya status alias permission Capacitor.
- Ditambahkan metode Native `diagnostics()` yang mengembalikan versi Android, package name, status izin runtime, serta apakah BLUETOOTH_SCAN / BLUETOOTH_CONNECT benar-benar tercantum pada Manifest APK.
- JavaScript Bridge menyediakan `PosMiniPrinter.diagnostics()` untuk membaca hasil pemeriksaan Native saat pengujian.
- Tujuan diagnostik ini adalah membedakan dua penyebab yang sebelumnya tampak sama di layar: permission tidak terdaftar di APK atau permission terdaftar tetapi runtime belum granted.


## Build fix
- Mengganti nama helper internal `isPermissionDeclared()` menjadi `isPermissionInManifest()` untuk menghindari bentrok dengan method `Plugin.isPermissionDeclared(String)` yang sudah tersedia di Capacitor.


## Integrasi cetak struk Bluetooth RPP02N
- Tombol Cetak pada dialog struk kini memprioritaskan `PosMiniPrinter.printText()` jika printer utama Bluetooth sudah dipilih.
- Data struk dikirim melalui plugin Native `printRaw()` menggunakan Bluetooth Classic RFCOMM SPP, bukan lagi diarahkan ke dialog cetak Android/Web print.
- Ditambahkan formatter ESC/POS sederhana: inisialisasi printer, lebar baris 32 karakter untuk kertas 58 mm atau 48 karakter untuk 80 mm, line feed, dan feed akhir.
- Tombol Tes Cetak Struk di pengaturan juga menggunakan koneksi Bluetooth Native ketika alamat printer utama tersimpan.
- Jika Bluetooth Native tidak tersedia atau belum ada printer utama, jalur cetak lama tetap menjadi fallback.
- Tidak ada perubahan pada HTML/CSS atau tampilan Pengaturan Printer/POS. Perubahan UI hanya status tombol Cetak sementara saat pengiriman.
- Catatan: keberhasilan cetak fisik tetap perlu diuji dengan RPP02N target. Implementasi ini mengasumsikan RPP02N mendukung Bluetooth Classic SPP dan ESC/POS.


## Perapihan hasil cetak RPP02N agar mendekati preview
- Struk Bluetooth kini disusun dengan lebar kolom tetap: 32 karakter untuk 58 mm dan 48 karakter untuk 80 mm.
- Nama toko dipusatkan; alamat, nomor telepon, transaksi, tanggal, kasir, member, item, qty/harga, diskon, total, metode, uang diterima, kembalian, dan catatan disusun berurutan.
- Nilai uang disejajarkan ke kanan agar menyerupai preview layar.
- Baris nama barang panjang dibungkus ke baris berikutnya.
- Menghapus perintah pemilihan code page ESC t 0 yang berpotensi tidak cocok dengan tabel karakter printer. Pengiriman menggunakan ASCII aman dan hanya inisialisasi ESC @.
- Karakter beraksen ditransliterasi dan simbol non-ASCII diganti agar tidak menghasilkan byte UTF-8 yang salah dibaca printer.
- JavaScript diperiksa menggunakan `node --check` untuk `app.js` dan `posmini-printer-bridge.js`; keduanya lolos.
- Hasil cetak fisik tetap perlu diverifikasi pada RPP02N.


## Cetak langsung dari PDF ke RPP02N (tanpa dialog)
- Tombol Cetak pada preview struk sekarang memanggil Native `printHtmlPdf(address, html, paper)`.
- Android merender HTML preview struk melalui WebView off-screen, membuat bitmap, lalu menyimpan dokumen PDF di folder app-specific `Documents/UMKM POS/Struk`.
- Bitmap yang sama dikonversi menjadi perintah ESC/POS raster `GS v 0` dan dikirim melalui Bluetooth Classic SPP ke printer utama.
- Tidak membuka Android Print Dialog, tidak membuka pemilih file, dan tidak meminta pengguna memilih printer lagi.
- Lebar raster: 384 dot untuk kertas 58 mm dan 576 dot untuk 80 mm.
- PDF disimpan sebelum proses pengiriman ke printer. Nama file PDF dikembalikan ke JavaScript untuk notifikasi.
- Tombol Tes Cetak di pengaturan juga menggunakan jalur PDF-to-raster yang sama.
- Perbaikan ini menggantikan jalur cetak teks yang sebelumnya berisiko merusak karakter/encoding.
- Tampilan POS dan preview struk tidak diubah.
- Pemeriksaan sintaks JavaScript dilakukan dengan `node --check`; build Android dan uji cetak fisik masih perlu dilakukan melalui GitHub Actions dan perangkat RPP02N.

## Perbaikan karakter tanda tanya setelah IDR
- Sebelum HTML struk dirender ke WebView/PDF, karakter spasi non-breaking (U+00A0), narrow no-break space (U+202F), figure space (U+2007), serta entitas HTML `&nbsp;` dinormalisasi menjadi spasi ASCII biasa.
- Format nominal tetap `IDR 29,000` sesuai contoh pengguna; tidak mengubah menjadi `Rp`.
- Perubahan hanya pada normalisasi HTML jalur PDF-to-Bitmap, tidak mengubah formatter global maupun tampilan POS/preview.


## Aturan mode cetak
- Cetak struk transaksi dan Tes Cetak Printer tetap menggunakan `PosMiniPrinter.printHtmlPdf()` untuk PDF sementara, penyimpanan PDF, render bitmap, lalu Bluetooth SPP langsung ke printer utama tanpa dialog Android.
- Semua fitur cetak non-struk tetap memakai alur print window/browser (`window.print()` dari jendela cetak) agar dialog sistem tampil dan pengguna dapat memilih printer atau Save as PDF.
- Tidak ada pemanggilan `printHtmlPdf()` dari modul cetak label, promo, planogram, laporan, faktur, atau dokumen lain.
- Tampilan POS, pengaturan printer, dan preview struk tidak diubah.

## Pengaturan Struk (Revisi 129)
- Menambahkan menu Administrasi → Pengaturan Struk.
- Pilihan ukuran kertas 58 mm dan 80 mm dipindahkan ke menu khusus Pengaturan Struk.
- Menambahkan opsi Tampilkan Logo, upload logo PNG/JPG/JPEG/SVG/WEBP, ganti logo, dan hapus logo.
- Logo dinormalisasi menjadi PNG, disimpan sebagai data lokal aplikasi, dan ditampilkan rata tengah di atas nama toko.
- Nama toko, alamat, dan nomor telepon tetap mengambil data dari Profil Toko.
- Menambahkan pesan footer, preview struk, tombol simpan, dan reset pengaturan.
- Logo diterapkan pada struk transaksi dan tes cetak Bluetooth. Jika footer dikosongkan, footer tidak dicetak.
- Alur cetak struk langsung Bluetooth PDF/raster dan dialog cetak untuk dokumen non-struk tidak diubah.


## Native WebView Bitmap Printing
Receipt and test-receipt Bluetooth printing render the original HTML/CSS in an Android WebView, capture the full page as a bitmap, normalize it to 384 dots (58mm) or 576 dots (80mm), and send ESC/POS raster directly over Bluetooth. This route does not generate or use PDF. Non-receipt documents retain Android print dialog behavior.

## Kalibrasi struk lintas perangkat
- Native HTML receipt rendering now uses a fixed printer-dot canvas (384 dots for 58mm, 576 dots for 80mm).
- Android display density is no longer used as a bitmap scaling multiplier.
- Screen density DPI and phone/tablet heuristic are reported as diagnostic metadata only.
- Removed the forced 9px body font override so receipt template typography is preserved.
- Physical printer testing is still required; no APK build/device test was performed in this environment.


## Revisi 1.2.6 — Shift close dan Auto Produksi di perangkat Kasir
- `www/app.js`: bersihkan token shift lokal setelah tutup shift, cegah race dengan event realtime, dan sediakan Login Ulang.
- `www/umkm-module.js`: Auto Produksi Mode Kasir mengambil token dari shift pada HP itu sendiri; pulihkan sesi dengan PIN pada HP jika token perlu diperbarui.
- `electron/local-server.cjs` dan `native/server/PosMiniServerPlugin.java`: kontrak Server yang ada tetap mensyaratkan sesi valid dan shift aktif pada device yang melakukan produksi; stok tetap diproses atomik di Server.
- Tes baru: `tests/test_cashier_device_auto_production.cjs` dan `tests/test_shift_close_relogin_and_cashier_auto_production.cjs`.
