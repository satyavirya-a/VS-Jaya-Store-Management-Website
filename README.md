# Toko VS Jaya: Sistem Manajemen Toko & Inventaris

Aplikasi web operasional toko untuk manajemen stok barang, kasir (POS), pencatatan produk digital, dan laporan keuangan bulanan (PDF). Dibangun dengan Node.js (Express), PostgreSQL (Supabase), dan frontend responsif tanpa framework, siap dijalankan di Vercel Serverless.

## Fitur Utama

- **Dashboard**: Ringkasan pemasukan dan keuntungan (hari ini, bulan ini, dan filter rentang tanggal) yang menggabungkan penjualan barang fisik serta produk digital, ditambah indikator stok menipis (`stok <= 3`).
- **Stok Barang**: Tambah, ubah, hapus barang dengan spesifikasi dinamis, riwayat harga beli, impor massal Excel/CSV (`xlsx`), serta kompresi foto di browser (disimpan sebagai `Base64` di database untuk menghindari batas payload serverless).
- **Transaksi (Penjualan & Restock)**: Pencatatan penjualan dengan validasi ketersediaan stok, pencatatan pembelian (restock) yang memperbarui stok dan harga dasar, filter histori per tanggal, serta pembatalan transaksi (void) yang otomatis mengembalikan stok.
- **Produk Digital**: Pencatatan penjualan **Token Listrik**, **Pulsa**, dan **DANA** dengan perhitungan keuntungan otomatis (`harga_jual - harga_modal`), filter jenis layanan dan periode, serta pencarian kontekstual.
- **Laporan Keuangan Bulanan (PDF)**: Pratinjau laporan per bulan dan ekspor ke PDF (`jsPDF` + `jspdf-autotable`) berisi ringkasan keuangan, rekap harian, rincian penjualan, pembelian, dan produk digital.

## Teknologi & Struktur

- **Backend**: Node.js, Express, `pg` (PostgreSQL / Supabase), `multer` (memory storage).
- **Frontend**: HTML, CSS (palet Slate-Blue, font lokal `Satoshi`), Vanilla JS, `xlsx`, `jsPDF`, `jspdf-autotable`.

```text
server.js          # Server Express, inisialisasi tabel PostgreSQL, dan REST API
vercel.json        # Konfigurasi routing Vercel Serverless
public/
  index.html       # Struktur 4 halaman (Dashboard, Stok Barang, Transaksi, Produk Digital)
  style.css        # Styling mobile-first responsif
  app.js           # Logika interaksi UI, kompresi gambar, impor Excel, ekspor PDF
  fonts/           # Font Satoshi lokal
docs/              # Catatan detail per fitur dan perubahan UI
```

## Menjalankan Secara Lokal

1. Instal dependensi:
   ```bash
   npm install
   ```
2. Buat file `.env` di root proyek:
   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST:6543/postgres?pgbouncer=true
   PORT=3000
   ```
3. Jalankan server:
   ```bash
   npm start
   ```
   Buka `http://localhost:3000`. Tabel `items`, `transactions`, `transaction_details`, dan `digital_sales` dibuat otomatis saat server pertama kali terhubung ke database.

## Deploy ke Vercel

1. Hubungkan repositori ini ke proyek Vercel.
2. Buka **Settings > Environment Variables**, lalu tambahkan `DATABASE_URL` menggunakan connection string Supabase PostgreSQL.
   > **Penting untuk Vercel**: Gunakan **Transaction Pooler** (port `6543`, bukan `5432`) dan tambahkan `?pgbouncer=true` di akhir URL untuk mencegah error batas koneksi `MaxClientsInSessionMode`.
3. Lakukan redeploy.

## Ringkasan API

| Endpoint | Fungsi |
|---|---|
| `GET /api/dashboard` | KPI pemasukan & keuntungan (harian, bulanan, filter `start` & `end`) |
| `GET/POST /api/items`, `PUT/DELETE /api/items/:id` | CRUD barang, `GET /api/items/lowstock`, `POST /api/items/bulk`, `GET /api/items/:id/history` |
| `GET/POST /api/transactions`, `GET/DELETE /api/transactions/:id` | Histori, catat penjualan/restock, detail, dan void transaksi |
| `GET/POST /api/digital-sales`, `PUT/DELETE /api/digital-sales/:id` | CRUD penjualan produk digital (`TOKEN_LISTRIK`, `PULSA`, `DANA`) |
| `GET /api/reports/monthly?month=YYYY-MM` | Data lengkap laporan keuangan bulanan (fisik + digital) |

## Dokumentasi Tambahan

- [Produk Digital](docs/produk-digital.md)
- [Laporan Keuangan PDF](docs/laporan-keuangan-pdf.md)
- [Perbaikan UI Transaksi & Produk Digital](docs/perbaikan-ui-transaksi-digital.md)
- [Perubahan Desain Minimalis](docs/perubahan-design-minimalis.md)
