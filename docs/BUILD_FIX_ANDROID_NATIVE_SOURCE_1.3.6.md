# Build Fix v1.3.6: Native Android Printer Source

## Penyebab kegagalan

Workflow Android menjalankan `scripts/install-native-printer.py`. Skrip tersebut membutuhkan:

- `native/android/src/main/java/id/posmini/tokokelontong/PosMiniPrinterPlugin.java`
- `native/android/AndroidManifest.permissions.xml`
- `native/server/PosMiniServerPlugin.java`

ZIP v1.3.6 sebelumnya tidak menyertakan dua file pertama sehingga job berhenti sebelum branding dan `assembleDebug`.

## Perbaikan

- Mengembalikan source native printer Android dan deklarasi izin Bluetooth dari baseline proyek sebelumnya.
- Menambahkan langkah preflight pada workflow Android untuk memastikan seluruh source native tersedia sebelum instalasi plugin.
- Menambahkan tes `tests/test_native_android_sources.py` agar source yang dibutuhkan tidak tertinggal dari paket berikutnya.

## Validasi yang dilakukan

- 35 tes JavaScript pada workflow Windows: lulus.
- 6 tes SQLite multi-kasir: lulus.
- Tes keberadaan native Android source: lulus.
- Simulasi `scripts/install-native-printer.py` dengan struktur proyek Android hasil generate: berhasil menyalin dan mendaftarkan kedua plugin serta menambahkan izin manifest.

Build APK pada runner GitHub dan uji perangkat fisik tetap harus dikonfirmasi dari hasil workflow setelah ZIP koreksi diunggah.
