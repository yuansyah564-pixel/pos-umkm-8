# UMKM POS MultiMode v1.3.7

## Perbaikan utama
- Mengganti ketergantungan `SecretKeyFactory PBKDF2WithHmacSHA256` pada Android dengan implementasi PBKDF2-HMAC-SHA256 berbasis `Mac HmacSHA256`, yang tersedia pada Android API level 1+.
- Mempertahankan parameter hash PIN yang sudah dipakai: 120.000 iterasi, salt per akun, dan output 256-bit. Format hash tetap kompatibel dengan PBKDF2-HMAC-SHA256 standar, sehingga data PIN yang sudah tersimpan tidak perlu direset.
- Installer native Android kini menyalin helper PBKDF2 ke package aplikasi dan memverifikasi keberadaannya.
- Menambahkan tes vektor kriptografi dan pemeriksaan kompatibilitas dengan provider PBKDF2 standar.

## Catatan validasi
Tes Java lokal memverifikasi hasil helper terhadap implementasi JCA PBKDF2-HMAC-SHA256 standar. Build APK dan pengujian pada HP fisik tetap harus dijalankan melalui GitHub Actions/perangkat Android.
