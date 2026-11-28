# POS Mini Final Revisi 2.14

## Gabungan fitur
- Semua fitur dan perbaikan dari Revisi 2.13.
- Backup Owner berisi password pemulihan dalam payload terenkripsi AES-256-GCM.
- Trial 3 jam, dihitung sejak akun Owner dibuat.
- Menu Profil Owner menampilkan status trial dan tombol Masukkan Lisensi.
- Setelah trial habis, aplikasi meminta aktivasi lisensi atau penghapusan backup.
- Lisensi universal 30 karakter, tidak diikat ke Owner ID.
- Kode lisensi dan private key tidak disertakan dalam paket source publik.

## Catatan
- Backup lama sebelum Revisi 2.13 tidak berisi password pemulihan.
- Validasi lisensi offline bukan perlindungan anti-tamper sempurna.
- Build APK Android dan uji printer fisik belum dilakukan dalam sesi ini.
