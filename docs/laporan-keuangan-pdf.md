# Dokumentasi Perubahan: Fitur Laporan Keuangan Bulanan (Ekspor PDF)

Dokumen ini mencatat perubahan kode, endpoint baru, tampilan UI, serta hasil verifikasi untuk fitur Laporan Keuangan Bulanan yang dapat diekspor ke format PDF.

Design Read: modal laporan keuangan bulanan dan ekspor PDF untuk operasional Toko VS Jaya, mengikuti arah *Clean Operational Ledger* (`DESIGN.md`), dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## File yang Berubah

| File | Perubahan |
|---|---|
| `server.js` | Menambahkan endpoint read-only `GET /api/reports/monthly`. Endpoint lama tidak diubah. |
| `public/index.html` | Menambahkan script CDN `jsPDF` dan `jspdf-autotable` (`defer`), tombol `Laporan Keuangan (PDF)` di bawah tombol `Tampilkan Penjualan` pada Dashboard, serta modal `#report-modal`. |
| `public/style.css` | Menambahkan dukungan styling `input[type='month']`, penempatan tombol laporan di bawah tombol `Tampilkan Penjualan` pada mobile hingga desktop, serta layout internal modal laporan. |
| `public/app.js` | Menambahkan logika fetch laporan bulanan, preview KPI & 3 tabel rincian (loading/empty/error state), serta generator ekspor PDF multi-halaman. |

## Rincian Perubahan

### 1. Backend (`server.js`)
- **`GET /api/reports/monthly?month=YYYY-MM`**
  - Jika parameter `month` tidak diisi, otomatis memakai bulan berjalan berdasarkan zona waktu `Asia/Jakarta`.
  - Validasi format `YYYY-MM` menggunakan regex `/^\d{4}-(0[1-9]|1[0-2])$/` (mengembalikan HTTP `400` jika tidak valid).
  - Mengembalikan JSON dengan 4 bagian data:
    - `summary`: `totalPenjualan`, `totalPembelian`, `totalKeuntungan`, `jumlahTransaksiPenjualan`, `jumlahTransaksiPembelian`.
    - `daily`: rekap harian penjualan, pembelian, dan keuntungan khusus untuk tanggal yang memiliki transaksi pada bulan tersebut (diurutkan kronologis).
    - `salesItems`: daftar rinci barang penjualan (tanggal, ID transaksi, nama produk, merek, jumlah, harga satuan, subtotal, keuntungan).
    - `purchaseItems`: daftar rinci barang pembelian/restock (tanggal, ID transaksi, nama produk, merek, jumlah, harga beli, subtotal).
  - Transaksi `PEMBELIAN` otomatis dari aksi Tambah Barang dan Import Excel/CSV ikut terhitung agar konsisten dengan tabel `transactions`.

### 2. Akses & UI Dashboard (`public/index.html`, `public/style.css`)
- Tombol **`Laporan Keuangan (PDF)`** (`#btn-open-report`) diletakkan di dalam form `#dash-filter-form` tepat di bawah tombol **`Tampilkan Penjualan`** (`#btn-filter-dash`):
  - Mobile (`< 640px`): lebar penuh di bawah tombol `Tampilkan Penjualan` dengan tinggi minimal `44px`.
  - Tablet & Desktop (`>= 640px`): ditempatkan di `grid-column: 3` sehingga sejajar vertikal tepat di bawah tombol `Tampilkan Penjualan`.
- Modal **`#report-modal`** menggunakan `<dialog class="modal modal-wide" data-backdrop-close>`:
  - Pemilih periode menggunakan dua dropdown (`<select>`): **Bulan** (`#report-month`, berisi nama bulan alfabet Januari sampai Desember) dan **Tahun** (`#report-year`, terisi otomatis hingga tahun berjalan), dilengkapi tombol `Tampilkan`.
  - State lengkap: skeleton saat memuat, empty state saat bulan tidak memiliki transaksi (tombol `Ekspor PDF` nonaktif), dan error state dengan tombol `Coba lagi`.
  - Preview 3 kartu KPI ringkasan dan 3 tabel dalam `.table-scroll` dengan angka `tabular-nums` rata kanan serta baris total di bagian bawah tiap tabel.

### 3. Ekspor PDF (`public/app.js`)
- Menggunakan `jsPDF` + `jspdf-autotable` dari CDN (`defer` di `public/index.html`), mengikuti pola `xlsx.full.min.js`.
- Menghasilkan file A4 Portrait bernama `Laporan-Keuangan-Toko-VS-Jaya-YYYY-MM.pdf` yang berisi:
  1. Header toko, periode bulan, dan waktu cetak.
  2. Tabel Ringkasan Keuangan.
  3. Tabel Keuntungan Harian (hari dengan transaksi) + baris total.
  4. Tabel Rincian Barang Penjualan + baris total.
  5. Tabel Rincian Barang Pembelian + baris total.
  6. Footer nomor halaman otomatis (`Halaman X dari Y`) pada setiap halaman.

## Verifikasi

- **Syntax check**: `node --check server.js` dan `node --check public/app.js` lulus (exit code `0`).
- **API check (`http://localhost:3001`)**:
  - `GET /api/reports/monthly` (bulan `2026-12`) mengembalikan HTTP `200` dengan `totalPenjualan: 1508000`, `totalPembelian: 726400`, `totalKeuntungan: 513600`, `daily: 16 hari aktif`, `salesItems: 48 baris`, `purchaseItems: 7 baris`.
  - Konsistensi angka: total penjualan (`1508000`) dan total keuntungan (`513600`) cocok 100% dengan `GET /api/dashboard` serta penjumlahan seluruh baris `daily`.
  - `GET /api/reports/monthly?month=2020-01` mengembalikan array kosong (`daily: 0`, `salesItems: 0`, `purchaseItems: 0`).
  - `GET /api/reports/monthly?month=invalid` mengembalikan HTTP `400`.
- **Browser click-through otomatis**: Tidak dapat dijalankan karena Chrome remote debugging tidak aktif pada perangkat lokal. Verifikasi visual & unduh PDF perlu dilakukan langsung di browser.

## Catatan Update & Troubleshooting Error

### 1. Error `Server error (404)` saat Membuka Modal Laporan
- **Gejala**: Saat menekan tombol `Laporan Keuangan (PDF)`, modal terbuka dengan pesan `Laporan keuangan gagal dimuat - Server error (404)`.
- **Penyebab**: Proses `node server.js` versi lama masih berjalan di port `3000` (dimulai sebelum endpoint baru ditambahkan). Karena `express.static` membaca file di folder `public/` langsung dari disk, tampilan modal baru langsung muncul di browser, tetapi route backend baru `GET /api/reports/monthly` belum terdaftar di memori proses Node.js yang lama sehingga server mengembalikan `404 Not Found`.
- **Solusi**: Hentikan proses `node server.js` lama yang memakai port `3000`, lalu jalankan ulang `node server.js` (atau `npm start`). Setelah server di-restart, endpoint `GET /api/reports/monthly` langsung aktif dan mengembalikan HTTP `200`.

### 2. Update Pemilih Periode: `<input type="month">` diganti Dropdown Bulan (Alfabet) & Tahun
- **Alasan**: Elemen `<input type="month">` tidak didukung secara konsisten di semua browser (di beberapa browser hanya tampil sebagai input teks `YYYY-MM`) dan kurang nyaman dipilih di perangkat mobile.
- **Perubahan**:
  - `public/index.html`: Mengganti `<input type="month" id="report-month">` menjadi dua `<select>`: **Bulan** (`#report-month`, opsi `Januari` sampai `Desember`) dan **Tahun** (`#report-year`).
  - `public/style.css`: Menyesuaikan `.report-controls` menjadi grid 2 kolom (Bulan & Tahun) dengan tombol `Tampilkan` lebar penuh di mobile, serta 1 baris sejajar di tablet/desktop. Menghapus selector `input[type='month']` yang tidak lagi terpakai.
  - `public/app.js`: Menambahkan helper `populateReportYears()` dan `getSelectedReportMonth()` yang menggabungkan nilai tahun dan bulan menjadi format `YYYY-MM` saat memanggil `/api/reports/monthly`.

### 3. Perbaikan Baris Total Berulang di PDF & Pembaruan Visual Laporan
- **Masalah Baris Total Berulang**:
  - **Gejala**: Pada tabel PDF yang panjang hingga berpindah halaman (seperti *Keuntungan Harian* dan *Rincian Barang Penjualan*), baris `Total` muncul di bagian bawah setiap halaman meski tabel belum selesai.
  - **Penyebab**: Opsi default `jspdf-autotable` adalah `showFoot: 'everyPage'`, sehingga baris `foot` otomatis diulang di setiap halaman tabel.
  - **Solusi**: Menambahkan `showFoot: 'lastPage'` pada seluruh pemanggilan `doc.autoTable(...)` agar baris `Total` hanya tampil satu kali di akhir tabel. Ambang pindah halaman sebelum judul bagian juga dinaikkan (`nextY > 235`) agar judul tidak terpotong di bawah halaman.
- **Pembaruan Warna & Bentuk (Modal Preview & PDF)**:
  - **Ringkasan Keuangan**: Diubah dari tabel polos menjadi 3 kartu membulat berwarna (layout 2 kartu sejajar di atas + 1 kartu penuh di bawah): **Biru** (`#EEF4FF` / `#1E40AF`) untuk Total Penjualan, **Oranye-Amber** (`#FFF7ED` / `#9A3412`) untuk Total Pembelian, dan **Hijau Emerald** (`#ECFDF5` / `#166534`) untuk Total Keuntungan.
  - **Header & Tabel Rincian**: Header PDF diberi banner biru lembut dengan badge periode di kanan. Setiap tabel kini punya identitas warna konsisten (Hijau untuk *Keuntungan Harian*, Biru untuk *Rincian Penjualan*, Amber untuk *Rincian Pembelian*) dengan *zebra striping* tipis dan penanda warna di judul bagian.
  - **Format Rupiah**: Menggunakan `formatRpRound()` tanpa desimal `,00` pada laporan dan PDF agar angka lebih ringkas dan mudah dibaca.


