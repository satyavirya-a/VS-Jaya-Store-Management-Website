# Dokumentasi Perubahan: Perbaikan UI Transaksi Barang & Produk Digital

Dokumen ini mencatat penyesuaian penamaan menu, alur tampilan halaman **Produk Digital**, format nominal Rupiah, dan perilaku kotak pencarian agar lebih konsisten serta mudah dipindai oleh kasir dan pemilik Toko VS Jaya.

Design Read: penyempurnaan antarmuka operasional untuk kasir dan pemilik Toko VS Jaya di mobile dan desktop, mengikuti arah *Clean Operational Ledger* (`DESIGN.md`), dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## Alasan Perubahan

- **Menu `Transaksi` -> `Transaksi Barang`**: Sebelumnya label `Transaksi` terasa ambigu karena *Produk Digital* juga merupakan transaksi. Mengubahnya menjadi `Transaksi Barang` (dengan judul halaman `Transaksi Barang` dan panel `Histori Transaksi Barang`) membuatnya sejajar dengan `Stok Barang` serta `Produk Digital`, sekaligus mencakup penjualan dan restock barang fisik.
- **Filter di atas kartu ringkasan (`Produk Digital`)**: Sebelumnya kartu ringkasan berada di atas panel filter tanggal, sehingga perlu tambahan teks `(Periode)` agar pengguna tahu angka mengikuti filter. Dengan urutan **Tombol Aksi -> Filter Produk Digital -> Kartu Ringkasan -> Daftar/Tabel Histori**, hubungan filter terhadap angka ringkasan menjadi jelas secara visual tanpa teks `(Periode)`.
- **Label kartu ringkasan lebih ringkas**: Judul 3 kartu di halaman Produk Digital diperbarui menjadi `Total Penjualan`, `Keuntungan`, dan `Jumlah Transaksi`, dilengkapi keterangan periode dinamis (`Hari ini (DD MMM YYYY)` atau rentang tanggal) pada header panel filter.
- **Format Rupiah tanpa `,00`**: Seluruh angka Rupiah di aplikasi menggunakan pembulatan tanpa dua angka desimal (`Rp 12.000`, bukan `Rp 12.000,00`) agar tabel dan kartu KPI lebih ringkas dibaca.
- **Kotak pencarian kontekstual**: Pada halaman `Produk Digital`, kotak pencarian di top bar otomatis berganti menjadi `Cari tujuan / pelanggan` dan memfilter transaksi digital di tempat (berdasarkan nomor tujuan, catatan, kode `#DG-xxxx`, atau jenis layanan) tanpa berpindah ke `Stok Barang`. Pada halaman lain, pencarian tetap berfungsi sebagai `Cari nama barang`.

## File yang Berubah

| File | Ringkasan Perubahan |
|---|---|
| `public/index.html` | Mengubah label menu `Transaksi` menjadi `Transaksi Barang`, judul panel menjadi `Histori Transaksi Barang`, menambahkan `id="global-search-label"`, memindahkan `#digital-filter-form` ke atas `#digital-kpis`, menambahkan `#digital-period-meta`, dan memperbarui 3 label kartu KPI menjadi `Total Penjualan`, `Keuntungan`, dan `Jumlah Transaksi`. |
| `public/app.js` | Mengubah `VIEW_TITLES.transactions` menjadi `'Transaksi Barang'`, menghapus `,00` pada `formatRp()`, menambahkan `formatPeriodMeta()`, `syncSearchBar()`, serta filter pencarian kontekstual pada `renderDigitalSales()` beserta tombol `Reset Filter` saat hasil kosong. |
| `public/style.css` | Menambahkan class `.panel-head` untuk menyelaraskan judul panel filter dengan keterangan periode dinamis secara responsif di mobile dan desktop. |

## Ringkasan Interaksi & Verifikasi

- **Pemeriksaan sintaks**: `node --check public/app.js` lulus tanpa error (exit code `0`).
- **Pemeriksaan integritas DOM & utilitas**:
  - Seluruh referensi ID `$('...')` pada `public/app.js` terverifikasi cocok 100% dengan elemen di `public/index.html` (`Missing IDs: []`).
  - `formatRp(12000)` menghasilkan `Rp 12.000` dan `formatRp(0)` menghasilkan `Rp 0`.
  - Posisi `#digital-filter-form` terverifikasi berada sebelum `#digital-kpis` di dalam `#digital`.
  - Label navigasi `Transaksi Barang` dan `VIEW_TITLES.transactions = 'Transaksi Barang'` terverifikasi tanpa kata `Kasir`.
- **Inspeksi elemen interaktif (berdasarkan kode)**:
  - Klik navigasi `Transaksi Barang` -> membuka `#transactions`, mengubah judul menjadi `Transaksi Barang`, menyinkronkan pencarian ke `Cari nama barang`.
  - Klik navigasi `Produk Digital` -> membuka `#digital`, menyinkronkan label & placeholder pencarian ke `Cari tujuan / pelanggan`.
  - Submit pencarian di `Produk Digital` -> memfilter `digitalSales` di tempat, memperbarui 3 kartu KPI, dan menampilkan empty state dengan tombol `Reset Filter` jika tidak ada kecocokan; mengosongkan input langsung mengembalikan daftar.
  - Submit filter tanggal di `Produk Digital` -> memuat ulang data sesuai rentang tanggal dan memperbarui `#digital-period-meta`.
- **Catatan**: Verifikasi browser live belum dijalankan pada sesi ini karena server lokal tidak dijalankan di luar sandbox; silakan muat ulang halaman di browser lokal untuk memeriksa tampilan akhir secara visual.
