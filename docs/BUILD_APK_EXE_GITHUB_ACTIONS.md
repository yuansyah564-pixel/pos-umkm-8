# Build UMKM POS dengan GitHub Actions

Workflow: `Build UMKM POS (Android APK + Windows Installer Only)`.

1. Upload seluruh isi source ke root repository GitHub.
2. Push ke branch `main` atau `master`, atau jalankan workflow melalui tab **Actions**.
3. Unduh artifact yang diperlukan:
   - `UMKMPOS-Android-APK` untuk APK debug Android.
   - `UMKMPOS-Windows-Installer` untuk installer Windows NSIS x64.

Build APK memakai Node.js 22, JDK 21, Android SDK 35, dan Python/Pillow untuk memasang ikon serta plugin Android. Build Windows menghasilkan installer NSIS saja, tanpa Portable EXE.

APK dan installer belum tersedia sebagai hasil build dalam source ZIP ini. Keduanya dibuat oleh GitHub Actions ketika workflow dijalankan.
