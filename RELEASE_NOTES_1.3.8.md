# UMKM POS MultiMode v1.3.8

## Perbaikan Tutup Shift

- Event perubahan shift dari plugin Server lokal sekarang memperbarui status sesi lokal dan langsung me-render ulang halaman Kasir ketika halaman POS sedang terbuka.
- Saat shift aktif pada perangkat ini ditutup atau dilepas, `currentSessionId`, keranjang, member tertaut, status kunci Kasir, dan token sesi lokal dibersihkan.
- Status penutupan disimpan dengan penanda `closed`, `serverClosed`, dan `serverShiftStatus` agar status lokal konsisten dengan konfirmasi Server.
- Penutupan shift dari perangkat lain juga memperbarui tampilan Kasir yang sedang aktif di perangkat terkait.
- Tombol selesai pada ringkasan penutupan memicu render ulang untuk memastikan tombol `Tutup Shift & Hitung Laci` tidak tertinggal.
- Pembukuan setoran tetap idempoten berdasarkan `sessionId`, sehingga event dan respons penutupan tidak membuat setoran ganda.

## Percepatan Buka Shift

- Mode Server hanya menyinkronkan tabel autentikasi karyawan sebelum login, bukan memublikasikan ulang seluruh master toko.
- Menghapus permintaan daftar karyawan `/api/v1/employees` yang sebelumnya dilakukan lagi sebelum autentikasi. Validasi otoritatif tetap dilakukan oleh endpoint login Server.
- Tombol `Buka Shift` langsung berubah menjadi status proses dan dinonaktifkan selama operasi berlangsung.
- Pengiriman form ganda dicegah melalui guard `form.dataset.busy`.
- Status proses menampilkan tahapan sinkronisasi akun, verifikasi PIN, dan pencatatan shift.
- Proteksi jadwal, absensi, NIK/PIN, autentikasi Server, serta pencegahan shift ganda tetap dipertahankan.

## Pengujian

- Seluruh suite regresi JavaScript yang dipanggil workflow GitHub Actions lulus.
- 6 tes SQLite untuk konkurensi, penguncian NIK, transaksi idempoten, dan mutasi stok lulus.
- Pemeriksaan source native Android dan kompatibilitas PBKDF2 lulus.
- Tes khusus v1.3.8 memeriksa pembersihan sesi, render ulang halaman Kasir, penguncian submit ganda, dan pengurangan request saat Buka Shift.

APK, installer EXE, serta pengujian fisik Android/Windows/printer harus dibangun atau diuji kembali melalui GitHub Actions dan perangkat nyata setelah source ini diunggah.
