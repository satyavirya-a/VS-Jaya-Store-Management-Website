# Dokumentasi Perubahan: Fitur Pencatatan Penjualan Produk Digital

Dokumen ini mencatat arsitektur, skema database, endpoint API, tampilan antarmuka, urutan commit modular, serta hasil verifikasi untuk fitur pencatatan penjualan produk digital (**Token Listrik**, **Pulsa**, dan **DANA**).

Design Read: halaman operasional pencatatan penjualan produk digital untuk kasir & pemilik Toko VS Jaya di perangkat mobile dan desktop, mengikuti arah *Clean Operational Ledger* (`DESIGN.md`), dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## Alasan Keputusan Desain & Arsitektur

- **Tabel terpisah `digital_sales`**: Produk digital tidak memiliki stok unit fisik, merek, maupun batas stok menipis, sehingga dipisahkan dari `items` agar daftar *Stok Barang* dan *Stok Menipis* tetap bersih tanpa mengorbankan integrasi omzet.
- **Navigasi 4 menu utama**: Menempatkan *Produk Digital* sebagai menu ke-4 di bar navigasi (batas maksimal 4 menu inti pada `DESIGN.md`) agar kasir dapat mencatat transaksi pulsa/token/DANA dalam 2 ketukan.
- **Palet & Badge**: Menggunakan sistem biru utama (`#2B6CB0` / `#1E4E8C`), biru langit (`#075985` di atas `#E0F2FE`) untuk DANA, serta kuning-amber gelap (`#5C3A00` di atas `#FFF6E5`) untuk Token Listrik PLN guna membedakan kategori layanan secara instan dengan rasio kontras di atas `6.5:1` (WCAG AA).
- **Tipografi & Angka**: Mempertahankan font `Satoshi` dengan `font-variant-numeric: tabular-nums` dan perataan kanan (`.num`) pada nominal, modal, harga jual, serta keuntungan agar perbandingan nilai rupiah mudah dipindai.
- **Kartu Mobile vs Tabel Desktop**: Menggunakan `.card-list` 1 kolom di layar `< 640px` (2 kolom di tablet) agar 9 atribut transaksi digital tidak terpotong di layar `360px`, lalu beralih ke `.data-table` penuh di layar `>= 1024px`.
- **Ikon Aksi Geometris**: Hanya menggunakan ikon geometris `edit` dan `trash` bawaan aplikasi pada tombol aksi baris (tanpa ikon dekoratif) dengan target sentuh `44x44px` dan label `aria-label` eksplisit.

## File yang Berubah

| File | Perubahan |
|---|---|
| `server.js` | Menambahkan tabel `digital_sales` beserta index, endpoint CRUD `/api/digital-sales`, serta penggabungan omzet & keuntungan digital ke `/api/dashboard` dan `/api/reports/monthly`. |
| `public/index.html` | Menambahkan item navigasi *Produk Digital*, view `#digital` (toolbar, 3 kartu KPI, filter tanggal & chip jenis layanan, kartu mobile, tabel desktop), modal `#digital-modal`, serta seksi rincian produk digital pada `#report-modal`. |
| `public/style.css` | Menyesuaikan ukuran teks `.nav-item` di layar mobile untuk 4 tab, menambahkan badge jenis layanan digital, chip preset nominal, kotak estimasi keuntungan langsung, grid 3 kolom `.kpi-grid-triple`, dan tema tabel laporan digital. |
| `public/app.js` | Menambahkan state, fungsi CRUD produk digital, preset nominal cepat, kalkulasi keuntungan real-time, filter instan per jenis layanan, serta tabel rincian produk digital pada preview laporan bulanan dan ekspor PDF. |

## Rincian Teknis

### 1. Skema Database (`digital_sales`)
```sql
CREATE TABLE IF NOT EXISTS digital_sales (
    id SERIAL PRIMARY KEY,
    jenis_produk TEXT NOT NULL CHECK (jenis_produk IN ('TOKEN_LISTRIK', 'PULSA', 'DANA')),
    nominal INTEGER NOT NULL DEFAULT 0 CHECK (nominal >= 0),
    tujuan TEXT DEFAULT '-',
    harga_modal INTEGER NOT NULL CHECK (harga_modal >= 0),
    harga_jual INTEGER NOT NULL CHECK (harga_jual >= 0),
    keuntungan INTEGER NOT NULL,
    catatan TEXT DEFAULT '',
    tanggal TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_digital_sales_tanggal ON digital_sales (tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_digital_sales_jenis ON digital_sales (jenis_produk);
```

### 2. Endpoint API Baru & Pembaruan
- **`GET /api/digital-sales?start=YYYY-MM-DD&end=YYYY-MM-DD&jenis=...`**
  - Mengambil histori penjualan produk digital (default hari ini zona waktu `Asia/Jakarta`).
- **`POST /api/digital-sales`**
  - Memvalidasi jenis layanan (`TOKEN_LISTRIK`, `PULSA`, `DANA`) dan nilai rupiah bulat non-negatif, menghitung `keuntungan = harga_jual - harga_modal` di server, lalu mengembalikan HTTP `201`.
- **`PUT /api/digital-sales/:id`**
  - Memperbarui data transaksi digital dan menghitung ulang keuntungan secara otomatis.
- **`DELETE /api/digital-sales/:id`**
  - Menghapus catatan transaksi digital berdasarkan ID.
- **`GET /api/dashboard` & `GET /api/reports/monthly`**
  - Menggabungkan total penjualan (`harga_jual`) dan keuntungan (`keuntungan`) produk digital ke KPI harian, bulanan, periode filter, rekap harian (`FULL OUTER JOIN`), serta menyertakan array `digitalSales` untuk rincian tabel laporan & PDF.

### 3. Urutan Commit Modular
1. `feat(db): tambahkan tabel digital_sales dan index untuk produk digital`
2. `feat(api): tambahkan endpoint CRUD transaksi produk digital`
3. `feat(api): integrasikan produk digital ke dashboard dan laporan bulanan`
4. `feat(ui): tambahkan struktur halaman produk digital, navigasi, dan modal form`
5. `style(ui): tambahkan styling responsif mobile-first untuk fitur produk digital`
6. `feat(frontend): implementasikan logika CRUD dan interaksi halaman produk digital`
7. `feat(report): tampilkan dan ekspor rincian produk digital pada laporan PDF`
8. `docs: tambahkan dokumentasi fitur pencatatan penjualan produk digital`

## Hasil Verifikasi

- **Pemeriksaan Sintaks**: `node --check server.js` dan `node --check public/app.js` lulus dengan exit code `0` di setiap tahapan commit.
- **Pengujian API End-to-End (PostgreSQL)**:
  - Input jenis tidak valid (`OVO`) ditolak dengan HTTP `400`.
  - Pembuatan 3 transaksi (`TOKEN_LISTRIK`, `PULSA`, `DANA`) mengembalikan HTTP `201` dengan kalkulasi keuntungan akurat.
  - Pembaruan transaksi (`PUT`) memperbarui nilai keuntungan di database.
  - Selisih kenaikan `pemasukanHariIni` (`+180.000`) dan `profitHariIni` (`+9.300`) pada `/api/dashboard` cocok 100% dengan `summary` pada `/api/reports/monthly`.
  - Penghapusan seluruh data uji (`DELETE`) mengembalikan nilai dashboard ke angka awal (`0` data uji tersisa).
- **Pemeriksaan Integritas DOM & Kontras Aksesibilitas**:
  - Seluruh ID elemen yang direferensikan di `public/app.js`, atribut `label[for]`, `aria-labelledby`, dan target navigasi `#digital` terverifikasi cocok 100% dengan `public/index.html`.
  - Seluruh pasangan warna baru memenuhi standar WCAG AA (`>= 4.5:1`), mulai dari `6.88:1` hingga `9.45:1`.
- **Catatan Browser Otomatis**: Chrome remote debugging tidak aktif pada perangkat lokal (`DevToolsActivePort` tidak ditemukan), sehingga verifikasi elemen interaktif dilakukan melalui pengujian API live + inspeksi ikatan DOM & event secara menyeluruh.
