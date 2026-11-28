# UMKM POS MultiMode v1.3.9 - QR Build Dependency Fix

## Penyebab build gagal

Paket npm `qrcode@1.5.4` tidak menyertakan folder precompiled `build/` pada tarball npm-nya. Skrip sebelumnya mencari `build/qrcode.min.js` dan berhenti saat file tersebut tidak ditemukan.

## Perbaikan

- QR browser bundle sekarang dibangun langsung dari modul `qrcode` dengan `esbuild`.
- Skrip tidak lagi mengandalkan `node_modules/qrcode/build/qrcode.min.js`.
- `mainFields` diprioritaskan ke `browser`, agar build mengambil implementasi browser dari paket.
- Bridge scanner ML Kit tetap dibangun secara lokal dengan esbuild.
- Workflow tetap memverifikasi keberadaan kedua file vendor sebelum melanjutkan build Android/Windows.

## Validasi

Source diperiksa dengan pemeriksaan sintaks dan tes regresi proyek. Instalasi npm penuh dan build APK/EXE perlu dijalankan oleh GitHub Actions karena registry npm tidak dapat diakses dari lingkungan penyusunan ini.
