# Panduan Alur Operasional UMKM POS

## Urutan setup pertama

1. Lengkapi profil usaha dan pengaturan struk.
2. Tambahkan Supplier bila ingin mengelompokkan pembelian.
3. Tambahkan bahan yang dibeli di **Bahan Baku**. Pilih kategori seperti Bahan Baku, Kemasan, Topping, atau Operasional.
4. Tentukan satuan stok dasar. Jika tepung disimpan dalam gram, pilih `g`; bila dibeli per kilogram, pilih satuan pembelian `kg` dengan konversi `1000`.
5. Catat pembelian melalui **Pembelian Bahan**. Setelah disimpan, stok masuk akan terlihat pada **Persediaan** dan **Mutasi Stok**.
6. Tambahkan produk hasil olahan di **Produk Setengah Jadi** dan **Produk Jadi**.
7. Susun resep masing-masing produk di **Resep Produksi**.
8. Jalankan batch melalui **Produksi**. Hasil batch menambah stok produk yang diproduksi.
9. Atur level, pilihan, dan topping di **Varian & Add-on**.
10. Buka shift dan mulai melayani penjualan melalui **Kasir**.

## Konsep satuan dan hasil resep

Jumlah komponen pada resep adalah kebutuhan untuk satu hasil batch yang ditentukan. Kebutuhan aktual dihitung:

`kebutuhan aktual = jumlah komponen per batch × jumlah produksi / hasil batch resep`

Contoh: 500 g tepung menghasilkan 40 kulit risol. Jika target produksi 20 kulit risol, kebutuhan tepung adalah 500 × 20 / 40 = 250 g.

Pastikan satuan komponen resep sama dengan satuan stok dasar master bahan. Gunakan satuan yang konsisten, misalnya gram untuk bahan padat, ml untuk cairan, dan pcs untuk item satuan.

## Batasan alur kasir

Kasir hanya menampilkan produk jadi. Produk setengah jadi merupakan stok internal untuk dipakai sebagai komponen resep produk lain. Bahan baku, kemasan, dan topping tidak ditampilkan sebagai produk jual, kecuali didaftarkan tersendiri sebagai produk jadi.

## Sinkronisasi multi-perangkat

Selesaikan setup master data di perangkat Server terlebih dahulu. Pair perangkat Kasir ke Server, lalu refresh data master. Resep dan konfigurasi add-on ikut tersinkron. Server tetap menjadi sumber validasi akhir untuk stok dan transaksi lintas perangkat.
