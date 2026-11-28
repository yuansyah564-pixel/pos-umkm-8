# UMKM POS MultiMode v1.3.9

Rilis 1.3.9 menambahkan sambutan JDV Group setelah aktivasi lisensi, memperbaiki Logout Kasir agar sesi dan status pairing perangkat benar-benar dilepas dari Server, serta mengganti pairing manual menjadi QR berisi kode pairing, alamat IPv4 Server, dan port. QR dibuat secara lokal, dan perangkat Kasir cukup menekan Scan Barcode Server untuk memindai QR. Paket source ini disiapkan untuk diunggah langsung ke root repository GitHub dan menyediakan GitHub Actions untuk membangun APK Android serta installer EXE Windows.

Rilis 1.3.8 memperbaiki penyegaran status Kasir setelah shift ditutup dan mempercepat proses Buka Shift dengan hanya menyinkronkan master autentikasi karyawan, tanpa mempublikasikan ulang seluruh katalog dan tanpa permintaan daftar karyawan tambahan.

Rilis 1.3.2 menyempurnakan Produk Titipan dan Pembelian Persediaan dengan PO, Receipt parsial, Retur Supplier, dan pengiriman bukti Receipt melalui WhatsApp. SKU Produk Jadi dan Produk Titipan distandarkan menjadi satu SKU otomatis yang unik dan tepat 6 digit. Rilis ini juga menambahkan Cetak SKU Code 128, halaman penuh Catatan Barang Keluar dengan pencarian/scan, navigasi kembali sesuai halaman asal, pengelompokan Pengaturan Kasir, dan Master Jadwal karyawan.

# UMKM POS MultiMode

**Source version: 1.3.9** · Kasir mandiri tanpa Server LAN, Server jaringan opsional untuk HP Kasir, serta seluruh pembaruan UMKM POS sebelumnya.

Aplikasi kasir dan operasional untuk usaha makanan/minuman olahan, camilan, bakery, katering, frozen food, dan usaha sejenis. Fondasinya berasal dari proyek POS Mini MultiMode yang kamu kirim, lalu menu, alur stok, resep, produksi, pembelian, dan identitas visualnya diadaptasi menjadi **UMKM POS** dengan tema kuning cerah.

## Fitur UMKM

- **Bahan Mentah**: halaman induk berisi submenu Bahan Baku, Kemasan, dan Operasional. Topping memakai master Bahan Baku yang sama, tetapi kategori HPP-nya tetap dipisahkan menjadi Topping / Isian.
- **Master Produk Setengah Jadi**: komponen olahan seperti kulit risol, adonan, atau saus racikan. Produk ini disimpan sebagai stok internal dan tidak pernah ditampilkan di kasir.
- **Master Produk Jadi**: produk yang benar-benar dijual, seperti risol mayo atau mie level.
- **Resep Produksi**: satu resep memiliki hasil batch. Komponennya bisa berupa bahan baku dan/atau produk setengah jadi. Produk jadi tidak boleh menjadi bahan dari resep produk jadi lain.
- **Produksi**: aplikasi menghitung kebutuhan bahan secara proporsional terhadap jumlah yang akan dibuat, memeriksa ketersediaan stok, mengurangi stok komponen, dan menambahkan stok hasil.
- **Pembelian Bahan**: catat supplier, tanggal, item, jumlah kemasan, harga, diskon, biaya tambahan, status pembayaran, dan catatan. Stok bertambah otomatis setelah disimpan. Harga modal bahan memasukkan alokasi diskon/ongkir pembelian.
- **Cetak Faktur Pembelian**, kartu resep, dan bukti produksi.
- **Add-on**: empat submenu Master Add-on, Resep Add-on, Produksi Add-on, dan Varian Add-on. Add-on memiliki stok hasil produksi sendiri, dihitung berdasarkan resep, dan dikurangi saat dipilih di kasir.
- **Persediaan dan Mutasi**: stok bahan baku, topping/isian, kemasan, operasional, setengah jadi, serta produk jadi ditampilkan terpisah. Biaya lainnya tetap dihitung di HPP tanpa dianggap sebagai stok fisik.
- **Barang Keluar Lainnya**: catat kedaluwarsa, rusak, digunakan sendiri, sampel, kehilangan, dan jenis keluar lainnya. Nilai HPP barang keluar dicatat terpisah dari pengeluaran kas.
- **Pengaturan Promo**: daftar dan editor promo dibuka sebagai halaman khusus; popup hanya dipakai untuk memilih Produk Jadi.
- **Auto Produksi**: ketika Produk Jadi stok 0 dipilih di Kasir/Server, pengguna dapat membuka halaman produksi cepat, melihat kebutuhan bahan dan HPP, mengonfirmasi jumlah, lalu mencetak bukti produksi sebelum kembali melanjutkan transaksi.
- **POS, struk, shift, riwayat transaksi, pengaturan printer, dan mode Server/Kasir multi-perangkat** meneruskan kemampuan dasar proyek sumber.

## Pembaruan visual 1.2.3 (dipertahankan hingga 1.3.0)

- Seluruh halaman memakai palet kuning emas dan krem yang konsisten, termasuk Pengaturan, Dashboard, navigasi Kasir, onboarding, dan layar selesai membuat akun Owner.
- Ikon navigasi, kartu menu, KPI, menu Bahan Mentah, Add-on, kamera, retur, dan layar kunci memakai inline SVG/vector agar warnanya mengikuti tema dan tampil seragam.
- Struktur proyek di dalam ZIP sudah berada langsung pada root repository, termasuk `.github/workflows`, `www`, `electron`, `native`, `scripts`, `tests`, `branding`, dan `package.json`.

## Contoh alur: Kulit Risol dan Risol Mayo

1. Tambahkan bahan baku **Tepung Terigu** dengan satuan stok dasar `g`, satuan pembelian `kg`, dan faktor konversi `1000`.
2. Catat pembelian tepung, misalnya 1 kg. Stok bahan bertambah 1.000 g dan faktur pembelian dapat dicetak dari riwayat pembelian.
3. Tambahkan produk setengah jadi **Kulit Risol** dengan satuan `pcs`.
4. Buat resep Kulit Risol: hasil batch `40 pcs`, komponen Tepung Terigu `500 g` (tambahkan bahan lain sesuai resep sebenarnya).
5. Catat produksi Kulit Risol sebanyak `20 pcs`. Sistem menghitung `500 / 40 × 20 = 250 g` tepung, memeriksa stok, mengurangi bahan, lalu menambah 20 pcs Kulit Risol.
6. Tambahkan produk jadi **Risol Mayo**, lalu buat resepnya dengan komponen Kulit Risol dan komponen lain. Buat batch Risol Mayo melalui menu Produksi.
7. Kasir hanya menampilkan Risol Mayo. Kulit Risol dan tepung tidak bisa dijual langsung.

## Contoh varian Mie Level

Tambahkan item di **Master Add-on**, susun resep serta lakukan produksi add-on, lalu buka **Varian Add-on**. Buat grup untuk produk Mie Level, kemudian pilih opsi dari Resep Add-on. Beri harga tambahan Rp0 untuk Level 0–2 dan Rp2.000 untuk Level 3–5. Grup topping dapat memakai pilihan berganda; stok add-on hasil produksi divalidasi dan dikurangi saat Server menerima transaksi.

## Menjalankan di komputer

Prasyarat: Node.js 22 dan Windows 10/11 64-bit.

```powershell
npm install
npm run desktop:start
```

Membuat installer Windows:

```powershell
npm run desktop:build
```

Hasil installer berada di `dist/` dengan nama `UMKMPOS-Windows-Installer-1.3.9-x64.exe`. Build Windows dikonfigurasi sebagai installer NSIS saja, bukan paket Portable.

## Membuat APK Android

Prasyarat: Node.js 22, JDK 21, Android SDK, Python 3, dan Pillow.

```bash
npm install
npx cap add android
npx cap sync android
python3 scripts/install-native-printer.py
python3 -m pip install Pillow
python3 scripts/install-branding.py
cd android
./gradlew assembleDebug
```

APK debug berada di `android/app/build/outputs/apk/debug/app-debug.apk`.

## Build otomatis dari GitHub Actions

1. Buat repository GitHub baru.
2. Ekstrak ZIP lalu unggah seluruh isi proyek langsung ke root repository. Folder `.github`, `www`, `electron`, `native`, `scripts`, `tests`, `branding`, dan `package.json` harus sejajar di root.
3. Commit dan push ke branch `main` atau `master`.
4. Buka **Actions**. Workflow **Build UMKM POS (Android APK + Windows Installer Only)** berjalan otomatis saat push, atau bisa dijalankan melalui **Run workflow**.
5. Unduh artifact `UMKMPOS-Android-APK` dan/atau `UMKMPOS-Windows-Installer` dari hasil workflow.

APK dari workflow ini adalah APK debug untuk pengujian, belum ditandatangani untuk distribusi Play Store.

## Perhitungan HPP dan biaya resep

Resep menampilkan rincian lima kelompok biaya: **Bahan Baku**, **Topping / Isian**, **Kemasan**, **Operasional**, dan **Biaya Lainnya**. Empat kelompok pertama dapat berupa persediaan fisik yang dikurangi saat produksi. Biaya lainnya adalah biaya nonstok yang masuk ke HPP tanpa menambah atau mengurangi kuantitas persediaan. Jika resep produk jadi memakai produk setengah jadi, perhitungan HPP merambat ke resep setengah jadi, tetapi stok yang dipotong saat produksi produk jadi tetap stok produk setengah jadi yang tersedia.

Pembelian menyimpan subtotal, diskon, biaya layanan, dan ongkir. Diskon dan biaya perolehan dialokasikan secara proporsional ke tiap item sebelum harga modal rata-rata bahan diperbarui. Catatan barang keluar (misalnya rusak atau kedaluwarsa) mengurangi kuantitas stok dan menampilkan nilai HPP keluar terpisah dari arus kas.

## Kasir mandiri tanpa Server jaringan

Kasir pada perangkat utama (mode Server/Owner) tetap dapat dipakai walaupun Server jaringan belum diaktifkan dan tidak ada HP Kasir yang terhubung. Saat shift lokal dibuka, aplikasi memakai API privat loopback di `127.0.0.1` pada port dinamis. Layanan privat ini hanya bisa diakses perangkat yang sama dan tidak membuka port `8787` ke jaringan.

Tombol **Aktifkan Server** hanya digunakan jika ingin menghubungkan HP Kasir lain melalui Wi-Fi/hotspot yang sama. Tombol **Hentikan Server** hanya menghentikan listener jaringan; kasir lokal di perangkat utama tetap dapat berjalan.

## Mode Server dan Kasir

- Perangkat Server menyimpan master produk, bahan, resep, add-on, pembelian, hutang, produksi, dan mutasi stok.
- Perangkat Kasir mengambil master data dari Server melalui jaringan lokal yang sama.
- Transaksi penjualan divalidasi di Server. Stok produk jadi dan konsumsi stok add-on dikurangi dalam satu proses transaksi. Jika stok tidak cukup, Server menolak transaksi.
- Jika Server tidak dapat dihubungi, transaksi mengikuti antrean lokal bawaan proyek dan belum dianggap final sampai Server memvalidasi serta menerimanya.

## Penyimpanan data

UMKM POS memiliki ruang penyimpanan tersendiri dan tidak memakai database maupun folder data POS Mini. Identitas penyimpanannya dipisahkan pada beberapa lapisan:

- **Windows:** profil aplikasi di `%APPDATA%\UMKM POS`, termasuk localStorage dan database Server `umkm-pos-server-db.json`.
- **Android:** ID aplikasi `id.umkmpos.multimode`, database Server `umkm_server.db`, dan preferensi `umkm_server*` berada di ruang privat aplikasi UMKM.
- **PDF Android:** disimpan di folder app-specific `Documents/UMKM POS/Struk` dan `Documents/UMKM POS/Barcode`.
- **Data web lokal:** memakai kunci `umkm_*`, terpisah dari kunci lama `posmini_*`. Data POS Mini lama tidak dibaca atau diubah oleh UMKM POS.
- **Backup:** file ekspor lengkap terenkripsi menggunakan awalan `UMKM-POS-Full-Backup-` dan disimpan ke Downloads saat fitur backup desktop digunakan.

Pemisahan ini berlaku untuk instalasi/build UMKM dengan `appId` dan konfigurasi pada proyek ini. Lakukan backup melalui menu pengaturan sebelum berpindah perangkat atau memasang ulang aplikasi.

## Catatan build

Source project, konfigurasi GitHub Actions, dan tes otomatis disiapkan di ZIP ini. APK dan installer Windows **belum dibuild di sesi ini**; jalankan workflow atau langkah build di atas untuk menghasilkan file instalasinya.


## Revisi 1.1.1 · Editor Resep dan Konversi Pembelian

- Tombol **Susun Resep** dan **Edit** sekarang membuka halaman editor penuh, bukan modal. Input dikelompokkan ke kartu terpisah untuk produk setengah jadi, bahan baku, topping/isian, kemasan, operasional, dan biaya lainnya. Panel rincian HPP tampil di sisi kanan pada desktop dan mengikuti perubahan komposisi secara langsung.
- Konversi satuan standar dihitung dari pasangan satuan pembelian dan satuan dasar. Contoh: 1 kg menjadi 1.000 g, gram menjadi g dengan faktor 1, 1 liter menjadi 1.000 ml, dan ml menjadi ml dengan faktor 1.
- Faktor lama yang tersimpan keliru tidak lagi digunakan untuk pasangan satuan standar. Untuk pack/dus atau satuan kemasan khusus, faktor manual tetap digunakan.
- Riwayat pembelian lama tidak diubah otomatis karena mungkin sudah memiliki pemakaian stok setelah pembelian. Periksa dan sesuaikan saldo stok lama melalui Stok Opname bila sebelumnya terjadi salah konversi.

Pengujian tambahan mencakup konversi 1 kg = 1.000 g, 0,5 liter = 500 ml, biaya modal per satuan dasar, serta kontrak halaman editor resep dua kolom.


## Backup Lengkap dan Pemulihan · Revisi 1.1.2

Fitur **Unduh Backup Lengkap JSON** membuat snapshot terenkripsi yang mencakup seluruh tabel data UMKM POS yang diketahui aplikasi, termasuk produk, persediaan, kategori, pemasok, resep, add-on, produksi, pembelian, penjualan, mutasi, stok opname, barang keluar, promo, pengeluaran, hutang, setoran, karyawan, presensi, jadwal, retur, member, target, pengaturan, profil Owner, gambar produk, dan logo struk yang tersimpan di data aplikasi. Keranjang aktif dikosongkan dari backup. Token login, kredensial pairing perangkat, lisensi perangkat, dan token sesi kasir (termasuk token pada antrean transaksi tertunda) tidak disalin. Setelah restore, perangkat Kasir perlu pairing dan login ulang.

Backup lengkap hanya dapat dibuat dari perangkat Owner/Server, bukan dari HP Kasir. Pada Mode Server, backup juga mengambil master data terkini dan ledger Server: transaksi yang diterima, mutasi stok, serta riwayat shift. Proses backup lengkap dibatalkan apabila sinkronisasi atau pembacaan Server gagal agar file tidak diam-diam menjadi snapshot parsial. Pemulihan mengembalikan ledger Server, tetapi menghapus sesi login dan pairing lama sebagai langkah keamanan. Master karyawan dipublikasikan ulang dari data Owner setelah pemulihan.

Format ekspor baru adalah `UMKM-POS-FULL-BACKUP` versi 2 dengan AES-256-GCM dan PBKDF2-SHA256 (250.000 iterasi). Import tetap mendukung format lama `POSMINI-JSON-BACKUP` versi 1 untuk migrasi data yang memang disediakan pengguna. File POS Mini lama tidak otomatis ditimpa atau dihapus. Import backup lama hanya dapat memulihkan data yang benar-benar ada di dalam file tersebut; ledger transaksi Server yang tidak ada di file sumber tidak dapat dibuat ulang.

**Catatan keamanan:** backup dienkripsi agar isi file tidak terbaca secara langsung saat dibuka biasa. Pada versi ini kunci enkripsi aplikasi tertanam di source aplikasi, sehingga enkripsi ini bukan pengganti kata sandi backup pribadi dan tidak memberikan perlindungan kuat terhadap orang yang memiliki source code. Simpan file backup di lokasi privat dan jangan membagikannya. File backup berisi informasi usaha dan data akun Owner.

## Lisensi Khusus UMKM POS · Revisi 1.1.3

UMKM POS menggunakan identitas lisensi sendiri dan tidak berbagi hash/validator dengan POS Mini. Kode lisensi UMKM POS berformat 30 karakter alfanumerik dan hanya diterima oleh validator UMKM POS. Kode POS Mini ditolak oleh UMKM POS, dan kode UMKM POS tidak dikenali oleh POS Mini.

Status lisensi disimpan pada namespace `umkm_license_*`, sedangkan mekanisme trial memakai `umkm_trial_started_at`. Nama fungsi, status penguncian, dan timer trial juga memakai namespace UMKM. Pada pembaruan pertama ke revisi ini, penanda aktivasi lama yang dibuat saat UMKM POS masih memakai validator POS Mini akan dihapus satu kali; data usaha dan waktu mulai trial tetap dipertahankan. Pengguna perlu mengaktifkan ulang dengan kode lisensi UMKM POS yang baru. Versi namespace `2` akan mencegah migrasi ini mengulang pada pembaruan berikutnya.

Kode lisensi yang diterbitkan pada revisi ini masih merupakan satu kode universal untuk produk UMKM POS, bukan kode unik per pelanggan/perangkat. Kode tidak disertakan di source ZIP; simpan file TXT lisensi secara terpisah dan jangan unggah ke repository publik.

## Revisi 1.2.0 — Semua revisi operasional

- Pengaturan Promo dan editor promo menggunakan halaman khusus; popup hanya untuk memilih Produk Jadi.
- Menu Bahan Mentah memiliki submenu Bahan Baku, Kemasan, dan Operasional. Topping mengambil master Bahan Baku yang sama, tetapi kategori HPP tetap terpisah.
- Editor Resep Produk Jadi dan Resep Add-on adalah halaman penuh dua kolom; penambahan komponen menggunakan popup terfilter yang menampilkan biaya satuan, kuantitas pemakaian, dan biaya terpakai.
- Menu Add-on memiliki Master Add-on, Resep Add-on, Produksi Add-on, dan Varian Add-on. Opsi kasir bersumber dari Resep Add-on, memiliki harga tambahan, jumlah konsumsi stok, dan aturan wajib/opsional serta pilihan tunggal/berganda.
- Auto Produksi dari Kasir atau Server menampilkan halaman produksi cepat, menghitung kebutuhan resep dan HPP, meminta konfirmasi final sebelum perubahan stok, menyimpan batch secara atomik di Server, memperbarui perangkat Kasir, dan menampilkan bukti produksi yang dapat dicetak.
- Server Windows dan Android menghitung ulang kebutuhan bahan dan HPP dari master resep Server, menolak komponen resep yang tidak valid, dan mencegah batch duplikat.


## Revisi 1.2.1 — Hotfix Auto Produksi dan navigasi Add-on

- Auto Produksi membuka ringkasan kosong yang netral saat belum ada produk dipilih; pesan validasi tidak muncul sebelum ada daftar produksi.
- Katalog Auto Produksi hanya menampilkan Produk Jadi dengan pohon resep yang valid, termasuk seluruh resep Produk Setengah Jadi yang menjadi komponen.
- Jika resep lama tidak valid, halaman menampilkan alasan spesifik pada baris produk, bukan pesan generik. Produk dengan resep yang tidak valid juga ditolak sebelum dialog Auto Produksi dibuka dari Kasir.
- Tombol kanan atas pada Master Add-on, Resep Add-on, Produksi Add-on, dan Varian Add-on kini kembali ke Menu Add-on, bukan ke Pengaturan.
- Format backup tetap kompatibel; versi aplikasi dalam manifest backup diperbarui ke 1.2.2.


## Revisi 1.2.2 — Perbaikan teks pencarian Auto Produksi

- Memperbaiki benturan nama state pencarian `umAutoSearch` dengan named property browser untuk elemen HTML yang memiliki `id="umAutoSearch"`.
- State pencarian sekarang memakai namespace `window.__umAutoSearchQuery`, sehingga browser tidak dapat mengembalikan elemen `<input>` saat aplikasi membaca nilai pencarian.
- Input pencarian menyimpan teks dari `event.target.value`; hasilnya tidak lagi berubah menjadi `[object HTMLInputElement]`.
- Menambahkan tes regresi khusus untuk mencegah penggunaan ulang nama global yang sama dengan ID elemen pencarian.


## Kasir mandiri tanpa Server LAN

UMKM POS dapat dipakai untuk kasir pada perangkat yang sama tanpa mengaktifkan Server jaringan dan tanpa memasangkan HP Kasir lain. Saat shift kasir lokal dibuka, aplikasi menyalakan API privat pada `127.0.0.1` dengan port dinamis. Listener privat ini tidak memakai port LAN `8787` dan tidak menerima koneksi dari perangkat lain.

Tombol **Aktifkan Server** hanya diperlukan jika toko ingin menghubungkan perangkat HP Kasir tambahan melalui Wi-Fi/hotspot yang sama. Menghentikan Server jaringan tidak menghentikan layanan kasir lokal pada perangkat yang sama.


## Rilis 1.2.5 — Menu, Mode Kasir, dan Auto Produksi

Lihat panduan implementasi menu Absen dan Auto Produksi untuk daftar perubahan. Rilis ini merapikan menu Produk/Operasional, membatasi lima menu Pengaturan pada Mode Kasir, memperbaiki popup pemilihan produk promo, menambahkan Logout teks pada login Owner, serta memperluas bukti dan Riwayat Auto Produksi dengan NIK/nama Kasir dan filter tanggal/waktu. Auto Produksi disesuaikan untuk layar HP dan tombol X pada preview mengembalikan pengguna ke POS.

## Rilis 1.2.5 — Navigasi, Riwayat, dan Operasional Kasir

- Pengaturan dikelompokkan ke menu induk **Produk** dan **Operasional**; fungsi submenu yang sudah ada tetap dipertahankan.
- Pengaturan pada Mode Kasir hanya menampilkan Absen, Riwayat Absen, Pengaturan Printer, Konsultasi Aplikasi, dan Data Karyawan.
- Riwayat Auto Produksi berdiri terpisah dari Riwayat Transaksi, mendukung filter rentang tanggal/waktu, pencarian NIK/nama Kasir, dan cetak ulang bukti.
- Bukti Auto Produksi memakai format thermal khusus yang menampilkan produk, qty × HPP per unit, total item, total keseluruhan, NIK, dan nama Kasir tanpa rincian pembayaran.
- Auto Produksi responsif di layar HP; penutupan preview kembali ke POS dan tidak memicu layar kunci shift secara tidak perlu.
- Filter Riwayat Absen mendukung rentang tanggal/waktu dan format waktu lama.


## Rilis 1.2.6 — Perbaikan sesi tutup shift dan Auto Produksi di HP Kasir

- Saat shift ditutup, sesi kasir lokal dibersihkan: token sesi yang tersimpan di objek shift dan localStorage dihapus, ID shift aktif serta keranjang dikosongkan, dan ringkasan menampilkan tombol **Login Ulang** untuk membuka shift berikutnya menggunakan NIK/PIN.
- Penutupan shift yang dimulai dari perangkat itu sendiri tidak lagi berlomba dengan event realtime `shift_closed` untuk membuka form login dua kali. Penutupan dari perangkat lain tetap memaksa perangkat Kasir kembali ke alur login.
- Auto Produksi pada Mode Kasir sekarang memakai `serverSessionToken` milik shift yang aktif di HP tersebut, bukan token login terpisah dari menu Pengaturan di komputer.
- Jika token pada HP kedaluwarsa sementara shift masih aktif, aplikasi meminta verifikasi ulang NIK/PIN di HP dan mencoba kembali satu kali. Jika tidak ada shift di HP, pesan menjelaskan bahwa shift perlu dibuka di HP itu sendiri dan tidak memerlukan login kasir di komputer.
- Server tetap memvalidasi shift dan sesi dari perangkat yang sama sebelum menyimpan Auto Produksi. Server tetap menghitung ulang kebutuhan resep dan memproses pemakaian bahan serta hasil produksi secara atomik; login komputer tidak dipakai sebagai jalan pintas untuk melewati validasi.
- GitHub Actions menambahkan tes alur login kasir HP → buka shift HP → Auto Produksi → tutup shift → login ulang di HP, serta tes pembersihan token lokal setelah tutup shift.


## Rilis 1.2.8 — Pembelian, Stok & Mutasi, dan Stok Opname

- Pembelian Persediaan kini dibuka sebagai halaman tersendiri. Tombol Tambah Bahan Mentah membuka pilihan kategori Bahan Baku, Kemasan, atau Operasional; setelah memilih item, aplikasi kembali ke halaman pembelian.
- Daftar pembelian memakai empat kolom: Nama Item, Qty, Harga Beli, dan Total Qty × Harga. Qty dilengkapi tombol plus/minus, harga bisa diedit, dan total baris serta total pembelian dihitung otomatis. Konversi satuan dasar, alokasi diskon/ongkir/biaya layanan, dan harga modal rata-rata tetap dipertahankan.
- Menu **Stok & Mutasi** memiliki empat submenu terpisah: Stok, Mutasi, Stok Opname, dan Riwayat Stok Opname. Halaman Stok hanya menampilkan saldo dan nilai persediaan; daftar Mutasi berada pada halaman sendiri dengan pencarian serta rentang tanggal.
- Stok Opname tidak menggunakan rak. Pengguna memilih langsung item persediaan yang akan dihitung, memasukkan qty fisik, menyimpan draft, lalu memposting penyesuaian. Riwayat menyimpan tanggal/waktu, NIK, nama petugas, jumlah item, selisih, dan status.
- Rekonsiliasi stok opname hanya memperhitungkan pergerakan setelah waktu item dihitung jika timestamp sumber tersedia. Data historis tanpa waktu yang dapat diverifikasi tidak diasumsikan sebagai pergerakan setelah penghitungan.
- Menu Produk, Operasional, dan Add-on memakai renderer daftar vertikal yang sama dengan ikon SVG lokal berukuran dan berjarak konsisten. Ikon Operasional menggunakan vector lokal; tidak bergantung pada file gambar yang dapat hilang.
- Hak akses dan menu Mode Kasir tetap mempertahankan lima entri yang sudah ditentukan: Absen, Riwayat Absen, Pengaturan Printer, Konsultasi Aplikasi, dan Data Karyawan.

Dashboard belum diubah pada rilis ini dan akan menjadi tahap revisi berikutnya sesuai rencana.


## Revisi 1.2.8

- Pembelian persediaan memakai layout dua kolom: daftar item di kiri dan ringkasan biaya di kanan, dengan tata letak mobile yang responsif.
- Produksi reguler menampilkan ringkasan bahan/HPP per batch yang diperbarui saat kuantitas diubah.
- Stok Opname mendukung 10 item per halaman, pagination, serta pilihan item yang tetap tersimpan saat berpindah halaman.
- Ikon menu Pengaturan untuk Produk, Operasional, Add-on, Karyawan, Presensi, Supplier, dan Hutang Supplier memakai SVG lokal yang valid.
- Pengaturan Kasir mendukung tampilan gambar produk 1:1, inisial produk, atau tanpa media.
- Dashboard belum diubah pada revisi ini dan menjadi tahap pengembangan berikutnya.


## Rilis 1.2.9 — Popup Tambah Produk pada Produksi Reguler

- Tombol **+ Produk** pada halaman Produksi membuka popup pemilihan produk, tidak menampilkan katalog permanen pada halaman utama.
- Popup menampilkan daftar produk sesuai jenis yang dipilih sebelumnya: **Produk Jadi** atau **Produk Setengah Jadi**.
- Kolom cari memfilter nama, kode, PLU, barcode, dan kategori. Daftar langsung terlihat saat popup dibuka dan menyaring hasil ketika pengguna mengetik.
- Produk dengan resep valid memiliki tombol **Pilih**. Produk yang resepnya belum ada/tidak valid tetap terlihat dengan tindakan **Buat Resep** atau **Perbaiki Resep**, sehingga tidak hilang diam-diam dari daftar.
- Setelah produk dipilih, popup tertutup dan item masuk ke Daftar Produk Produksi. Jika produk yang sama dipilih lagi, qty pada baris tersebut bertambah. Tombol Batal menutup popup tanpa mengubah daftar.
- Perbaikan penting: popup tidak lagi bergantung pada nilai kembalian `modal()` yang hanya mengembalikan elemen form; picker ini adalah popup non-form dan diinisialisasi dengan memeriksa elemen modal serta kontrolnya secara langsung.


## Rilis 1.3.0 — Dashboard, Target Penjualan, dan Finalisasi Produksi

- Dashboard menggunakan tab kategori Keseluruhan, Penjualan, Persediaan, Pembelian, Produksi, Keuangan, dan Stock Opname. Hanya kategori aktif yang ditampilkan agar halaman lebih ringkas.
- Filter Dashboard mendukung Hari ini, 7 hari, Bulan ini, Tahun ini, dan rentang tanggal khusus. Data ringkasan, grafik, aktivitas, dan nilai persediaan dihitung dari database aplikasi; nilai persediaan memakai modal/HPP, bukan harga jual.
- Menu Target Penjualan tersedia pada Pengaturan → Target & Perencanaan. Satu target disimpan per bulan dan tahun, dengan tiga indikator opsional: Sales, Omzet, dan Jumlah Struk. Aktual dan progress dihitung dari transaksi tersimpan.
- Dashboard menampilkan aktivitas transaksi terbaru dengan akses ke bukti/struk. Target Penjualan tercakup dalam database, backup/restore, serta pertukaran master data Server/Kasir.
- Tombol Ya, Produksi dan Batal pada popup konfirmasi Produksi diikat langsung ke elemen popup. Proses memvalidasi resep dan stok, mencegah klik ganda, memperbarui stok hasil produksi, serta menyediakan preview bukti produksi setelah berhasil.
- Kegagalan penyimpanan produksi memulihkan snapshot stok, mutasi, batch, dan antrean perubahan stok.
- Tautan Logout kecil pada layar Login Owner dipertahankan di bawah tombol LOGIN. Layout Auto Produksi dijaga responsif dan format struknya disamakan dengan struk transaksi.


## Rilis 1.3.2 — Produk Titipan, Pembelian, SKU, dan Master Jadwal

- Halaman utama Produk Titipan menjadi halaman pilihan Supplier, PO / Pre Order, Receipt, Retur Supplier, List Produk, dan Stock. Ringkasan Produk Titipan dipusatkan di Dashboard; tombol Tambah Produk hanya tersedia pada List Produk.
- Jika belum ada supplier, Tambah Produk menampilkan konfirmasi untuk menambah supplier terlebih dahulu. Setelah supplier disimpan, pengguna kembali ke List Produk.
- Produk Jadi dan Produk Titipan memakai SKU otomatis, unik, dan tepat enam digit sebagai satu identitas. PLU terpisah dihapus untuk kedua jenis produk. Label SKU dicetak terpusat menggunakan Code 128 melalui Pengaturan → Operasional → Cetak SKU.
- Produk Titipan mendukung PO opsional dan Receipt. Receipt dapat dibuat dari PO yang belum selesai, termasuk penerimaan sebagian dengan kuantitas sisa; Receipt langsung tanpa PO juga didukung. Stok bertambah berdasarkan jumlah aktual yang diterima.
- Detail Receipt menyediakan Cetak Receipt dan Kirim WhatsApp dengan ringkasan yang disiapkan otomatis untuk supplier.
- Retur Supplier meminta pengguna memilih supplier melalui pencarian ketik terlebih dahulu, lalu membatasi pilihan produk ke supplier tersebut. Jumlah retur divalidasi terhadap stok aktual dan proses penyimpanan memiliki pemulihan data jika gagal.
- Pembelian Persediaan membuka halaman submenu Pre Order, Receipt, Retur Supplier, Supplier, dan Hutang Supplier sebelum membuka halaman masing-masing.
- Catatan Barang Keluar dibuka sebagai halaman penuh. Pemilihan produk dimulai dari kategori persediaan, kemudian dapat dicari dengan mengetik atau scan barcode melalui kamera jika perangkat mendukung BarcodeDetector.
- Menu Pengaturan Kasir mengelompokkan Pengaturan Printer, Pengaturan Struk, dan Pengaturan Kasir. Cetak SKU ditempatkan terpisah di Pengaturan → Operasional.
- Tim → Master Jadwal memungkinkan pengaturan kode, nama, jam mulai, dan jam selesai. Durasi dihitung otomatis dari selisih kedua waktu, termasuk jadwal yang melewati tengah malam.
- Tombol Kembali pada halaman yang dikelola UMKM mengikuti riwayat halaman asal. Data supplier titipan, PO, Receipt, retur, Master Jadwal, dan Pre Order Pembelian ditambahkan ke backup/restore dan sinkronisasi master Server/Kasir.


## Rilis 1.3.3 — Hotfix Stabilitas Navigasi

- Memindahkan inisialisasi default Master Jadwal ke setelah deklarasi timer sinkronisasi master Server sehingga pemanggilan `save()` tidak lagi mengakses `employeeSyncTimer` dalam temporal dead zone.
- Memperbaiki referensi renderer PO/Retur yang sebelumnya menunjuk nama fungsi yang tidak didefinisikan.
- Memastikan modul UMKM dapat menyelesaikan proses instalasi, mengganti navigasi sidebar, dan memasang renderer halaman sebelum menu baru digunakan.
- Menambahkan uji regresi untuk urutan bootstrap dan pemetaan renderer.
- Audit runtime pada seluruh 68 page key yang terdaftar tidak menemukan halaman non-Dashboard yang jatuh ke konten Dashboard; klik langsung menu Produk juga membuka halaman Produk.


## Rilis 1.3.5 — Mode, Pengaturan, dan Identitas Aplikasi

- Mode Kasir hanya menampilkan akses Kasir, Absen, Pengaturan Printer, dan Cetak SKU pada Home. Dashboard dibatasi dengan pesan “Kasir tidak bisa mengakses”.
- Pengaturan pada perangkat Kasir hanya berisi Pengaturan Printer dan Pengaturan Struk. Pengaturan layout tampilan produk (gambar/inisial) tetap berada di Mode Server.
- Pengaturan Admin dipisah menjadi Pengaturan Profil Toko dan Keamanan dan Akun Admin. Hak Akses tidak lagi ditampilkan sebagai menu Admin; Backup Lengkap & Pemulihan tersedia melalui Profil Owner.
- Alur pembuatan akun dan pairing menyediakan tombol Kembali ke pilihan Mode Server/Mode Kasir selama proses awal.
- Branding sidebar menampilkan tautan @jdvbussines ke https://profiljdvbusiness.netlify.app. Logo transparan UMKM POS digunakan untuk ikon/splash, dan Home menampilkan footer “Since 2026”.
- Penutupan shift yang berhasil membersihkan sesi kasir dan mengarahkan kembali ke Kasiran. Sinkronisasi master karyawan Server diselesaikan sebelum validasi login NIK/PIN.
- Struktur source ZIP menempatkan file proyek langsung di root arsip. Dokumen historis `REVISION_*.md` dan `docs/REVISI_*.md` dikeluarkan dari paket agar unggahan GitHub lebih ringkas.


## Rilis 1.3.6: Android Server, Menu Kasir, dan Logout Perangkat

- Home Mode Kasir pada bagian Menu utama hanya menampilkan **Kasir**, **Absen**, dan **Pengaturan Printer**. Menu produksi, pembelian, bahan, persediaan, dan administrasi tidak ditampilkan pada Home Kasir.
- Dashboard tetap dibatasi untuk Mode Kasir dan menampilkan pesan **Kasir tidak bisa mengakses** jika dibuka melalui navigasi langsung.
- Pengaturan Kasir pada perangkat Kasir hanya berisi **Pengaturan Printer**, **Pengaturan Struk**, **Absen**, dan **Logout Kasir**. Pengaturan layout tampilan produk (gambar/inisial) hanya tersedia pada Mode Server.
- Logout Kasir meminta konfirmasi, menolak logout ketika shift masih terbuka atau transaksi masih menunggu validasi Server, melepaskan sesi perangkat, dan kembali ke halaman pemilihan Mode Server/Kasir.
- Login kasir pada Mode Server menyinkronkan master karyawan ke layanan Server lokal, membaca ulang daftar karyawan Server, lalu memverifikasi NIK/PIN. Kegagalan sinkronisasi ditampilkan sebagai pesan yang jelas. Lockout sementara hanya direset bila kredensial karyawan memang berubah, bukan pada sinkronisasi rutin.
- Server Android menyediakan listener LAN pada semua interface (`0.0.0.0`), sambil tetap menyediakan listener loopback privat terpisah untuk Kasir pada perangkat Server itu sendiri. Deteksi alamat memprioritaskan Wi-Fi/hotspot dan menyingkirkan interface seluler/VPN dari daftar alamat LAN.
- Branding menggunakan ikon unggahan terakhir, tautan `@jdvbussines` menuju profil JDVBusiness, dan footer Home **Since 2026**.

### Build Android APK dan Windows EXE melalui GitHub

1. Ekstrak ZIP rilis ini. Unggah **seluruh isi ZIP** langsung ke root repository GitHub, sehingga `.github`, `www`, `native`, `electron`, `branding`, `scripts`, dan `tests` berada di root repository. Jangan mengunggah folder pembungkus.
2. Push ke branch `main` atau `master`, atau jalankan workflow **Build UMKM POS (Android APK + Windows Installer Only)** melalui tab **Actions**.
3. Setelah kedua job selesai, buka run workflow tersebut dan unduh artifacts **UMKMPOS-Android-APK** serta **UMKMPOS-Windows-Installer**. APK merupakan debug APK dari workflow saat ini; Windows menghasilkan installer NSIS `.exe`, bukan portable EXE.

**Validasi source lokal:** seluruh tes regresi JavaScript yang terdaftar pada workflow serta 6 tes SQLite berhasil dijalankan. Pemeriksaan sintaks JavaScript juga lulus. Build APK/EXE dari runner GitHub dan pengujian fisik pada HP, laptop, jaringan Wi-Fi/hotspot, serta printer belum dijalankan pada saat paket ini dibuat.


## Android employee PIN cryptography (v1.3.7)

Android Server hashes employee PINs with PBKDF2-HMAC-SHA256 using the bundled `Pbkdf2Sha256` implementation over the platform `Mac` HmacSHA256 primitive. This avoids depending on `SecretKeyFactory` PBKDF2-HMAC-SHA256, which Android documents as available only from API 26, while preserving the existing 120,000-iteration, 256-bit PBKDF2 output format. The GitHub Android workflow runs the RFC/JCA compatibility test before copying native sources into the generated Android project.


## Rilis 1.3.7: Kompatibilitas PBKDF2 Android

Rilis ini menghilangkan ketergantungan pada `SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")` di plugin Server Android. Implementasi PBKDF2-HMAC-SHA256 sekarang menggunakan `javax.crypto.Mac` dengan algoritma `HmacSHA256` yang didokumentasikan tersedia sejak API 1. Parameter tetap 120.000 iterasi dan output 256-bit, kompatibel dengan hash PBKDF2 standar yang telah tersimpan. Workflow Android menjalankan vektor RFC dan pembandingan dengan JCA sebelum source native dipasang.


## Rilis 1.3.8: Perbaikan Tutup Shift dan Percepatan Buka Shift

- Saat Server mengirim event shift ditutup/dilepas, halaman Kasir langsung dirender ulang agar tombol `Tutup Shift & Hitung Laci` tidak tertinggal pada layar.
- Jika shift aktif pada perangkat ini ditutup dari perangkat lain, sesi aktif lokal, token, keranjang, dan status kunci Kasir dibersihkan.
- Setelah penutupan shift lokal dikonfirmasi Server, status sesi, token, dan `currentSessionId` dibersihkan sebelum data disimpan dan halaman Kasir dirender.
- Tombol selesai pada ringkasan penutupan juga memicu render ulang halaman Kasir.
- Buka Shift tidak lagi menjalankan publikasi ulang semua master toko dan tidak lagi meminta daftar karyawan kedua kali. Sinkronisasi autentikasi karyawan, verifikasi PIN Server, dan pencatatan shift tetap dilakukan.
- Tombol Buka Shift langsung dinonaktifkan saat proses dimulai, menampilkan status proses, dan mencegah pengiriman ganda.


## Catatan teknis v1.3.8

Detail perbaikan lifecycle shift dan optimasi Buka Shift tersedia di `docs/SHIFT_LIFECYCLE_1.3.8.md`. Catatan rilis tersedia di `RELEASE_NOTES_1.3.8.md`.


## Rilis 1.3.9: JDV Group, Logout Perangkat, dan QR Pairing

- Aktivasi lisensi yang berhasil menampilkan sambutan JDV Group dan ucapan terima kasih atas dukungan pembelian lisensi.
- Logout Kasir menghapus seluruh sesi milik perangkat, menonaktifkan token pairing perangkat di Server, serta membersihkan status pairing dan login di perangkat. Server melindungi shift terbuka dan menolak logout sampai shift ditutup.
- Mode Server membuat QR Pairing yang memuat `pairingCode`, `serverAddress`, dan `port`. Token pairing lama tetap sekali pakai dan berlaku lima menit.
- Mode Kasir hanya menampilkan tombol **Scan Barcode Server**. Hasil pemindaian tervalidasi lalu dipakai untuk memeriksa koneksi dan melakukan claim pairing otomatis.
- QR dirender offline memakai bundle lokal `qrcode`. Pemindai Android memakai Capacitor ML Kit Barcode Scanning 7.x, sementara Browser/Electron memakai BarcodeDetector jika tersedia. Izin kamera sudah tercantum di manifest Android.
- `npm install` membangun bundle QR langsung dari modul `qrcode` memakai esbuild ke `www/vendor/qrcode.min.js`, lalu membundel bridge JavaScript ML Kit ke `www/vendor/barcode-scanner.js`. Proses tidak bergantung pada folder `build/` precompiled yang tidak disertakan di npm `qrcode@1.5.4`. GitHub Actions memeriksa kedua aset sebelum build.

Detail implementasi tersedia di `QR_PAIRING_1.3.9_IMPLEMENTATION.md`, sedangkan catatan rilis lengkap ada di `RELEASE_NOTES_1.3.9.md`.
