# DESIGN.md — VS Jaya Store Management (Mobile-First)

## 1. Identity, Purpose & Mood
- **Product:** VS Jaya Store Management Website (`public/index.html`, `public/style.css`, `public/app.js`, `server.js`).
- **Primary Context:** Operasional harian Toko VS Jaya dari perangkat mobile (cek stok cepat, tambah/edit produk, catat transaksi, pantau ringkasan penjualan) dengan dukungan penuh saat dibuka di tablet dan desktop.
- **Visual Dial:** *Clean Operational Ledger* — tegas, tenang, berdensitas terukur, dan fokus pada keterbacaan angka serta kecepatan sentuh.
- **Anti-Slop Guardrails (Wajib Ditaati):**
  - Dilarang memakai gradien dekoratif ungu/biru generik atau efek glassmorphism/blur berlebihan.
  - Dilarang memakai hero banner marketing, slogan AI-ish, atau teks pengisi yang tidak membantu operasional toko.
  - Dilarang menyembunyikan informasi penting (harga, stok, status) di balik animasi hover yang tidak bekerja di layar sentuh.
  - Setiap elemen visual, badge, dan tombol harus memiliki fungsi operasional yang jelas.

## 2. Color System (Blue Shift Palette)
Seluruh aksen kehijauan dari referensi visual diubah ke spektrum biru yang konsisten, sementara warna netral dan peringatan dipertahankan:

- **Brand & Interactive Blues**
  - `--color-primary`: `#2B6CB0` — Tombol utama (`+ Add Product`, `Simpan`), indikator menu aktif, toggle aktif, bar/seri utama grafik.
  - `--color-primary-hover`: `#1E4E8C` — State `:hover` / `:active` tombol utama.
  - `--color-primary-soft`: `#EBF4FF` — Latar lembut item navigasi aktif, badge info, dan highlight baris terpilih.
  - `--color-secondary`: `#5BA4E5` — Seri pembanding grafik, aksen sekunder, progress bar lapis kedua.
  - `--color-accent-sky`: `#7CC4FA` — Highlight grafik (pengganti hijau terang/lime pada referensi) dan indikator tren positif ringan.

- **Semantic & Neutral (Retained from Reference)**
  - `--color-warning`: `#FFCB7C` — Peringatan stok menipis, delta turun/waspada, dan bar kategori pendukung.
  - `--color-warning-bg`: `#FFF6E5` — Latar badge peringatan.
  - `--color-warning-text`: `#5C3A00` — Teks gelap di atas latar peringatan agar kontras tetap aman (>= 4.5:1).
  - `--color-danger`: `#C53030` — Error validasi, stok habis, atau aksi hapus.
  - `--color-danger-bg`: `#FFF5F5` — Latar alert/badge kritis.
  - `--color-grey`: `#8793A6` — Ikon sekunder, placeholder input, label kolom, dan teks meta.
  - `--color-ink`: `#212325` — Teks utama, heading, nilai KPI, dan angka tabel.

- **Canvas, Surfaces & Borders**
  - `--color-canvas`: `#F5F7FA` — Latar luar halaman.
  - `--color-surface`: `#FFFFFF` — Permukaan kartu, bottom bar, drawer, tabel, dan modal.
  - `--color-surface-subtle`: `#EDF2F7` — Header tabel, track progress bar, dan area input non-aktif.
  - `--color-border`: `#DCE3EC` — Garis pemisah 1px yang konsisten (tanpa shadow tebal).

- **Contrast Rule:** Semua teks utama, angka harga/stok, dan label tombol harus memenuhi kontras minimal `4.5:1` terhadap latarnya. Teks putih (`#FFFFFF`) hanya dipakai di atas `--color-primary` atau warna gelap.

## 3. Typography
- **Font Family:**
  - UI & Display: `'Satoshi', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`.
  - Monospace (opsional khusus SKU/Invoice): `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`.
- **Fallback & Performance:** Pastikan `@font-face` memakai `font-display: swap` agar teks langsung terbaca di jaringan seluler sebelum file font selesai dimuat.
- **Scale (Mobile-First):**
  - Page Title: `1.25rem` (`20px`), `font-weight: 700`, `line-height: 1.25`.
  - Section Title: `1rem` (`16px`), `font-weight: 700`, `line-height: 1.3`.
  - KPI Value: `1.5rem` (`24px`) di mobile / `1.75rem` (`28px`) di desktop, `font-weight: 700`.
  - Body / List Item: `0.9375rem` (`15px`), `font-weight: 400–500`, `line-height: 1.45`.
  - Table Header / Meta / Badge: `0.75rem` (`12px`), `font-weight: 600`.
  - Minimum readable size: `12px` (hindari teks di bawah `12px` di mobile).
- **Numeric Rules:**
  - Wajib terapkan `font-variant-numeric: tabular-nums;` pada harga, jumlah stok, omzet, SKU, dan persentase.
  - Nama produk/pelanggan rata kiri; harga, stok, dan total rata kanan.

## 4. Layout & Breakpoints (Mobile-First)
Tulis seluruh CSS dasar untuk layar mobile terlebih dahulu, lalu tingkatkan secara bertahap dengan `min-width`.

- **Breakpoints:**
  - **Mobile (Default):** `< 640px`
  - **Tablet:** `>= 640px`
  - **Desktop:** `>= 1024px`

- **Navigation:**
  - **Mobile (`< 640px`):** Fixed **Bottom Navigation Bar** setinggi `64px` (ditambah `env(safe-area-inset-bottom)`) dengan maksimal 4 menu inti (misal: `Dashboard`, `Produk`, `Transaksi`, `Lainnya`). Menu aktif ditandai ikon & label berwarna `#2B6CB0` serta indikator garis tipis di atas ikon. Hindari sidebar permanen di mobile.
  - **Top Bar (Mobile):** Ringkas setinggi `56px` berisi judul halaman aktif + tombol pencarian/filter atau aksi utama tunggal.
  - **Desktop (`>= 1024px`):** Sidebar kiri tetap (`240px`) dengan penanda indikator vertikal `#2B6CB0` di sisi kiri menu aktif, serta top bar pencarian & tombol ekspor/tambah produk.

- **Spacing & Containers:**
  - Padding horizontal konten: `16px` di mobile, `24px` di tablet/desktop.
  - Padding bawah halaman mobile: `88px` agar konten paling bawah tidak tertutup bottom navigation bar.
  - Radius sudut: `12px` untuk kartu utama/modal, `8px` untuk tombol/input, `9999px` untuk badge status & toggle.
  - Tidak boleh ada horizontal overflow pada `body`/`html` (`overflow-x: hidden` bukan solusi; perbaiki lebar elemen anak).

## 5. Component Specifications

### A. KPI Cards
- **Mobile:** Grid `1` kolom penuh (atau `2` kolom kompak untuk metrik pendek seperti Total Order & Stok Kritis).
- **Desktop:** Grid `3–4` kolom sejajar.
- Isi kartu: label singkat (`--color-grey`), angka utama (`--color-ink`, `tabular-nums`), dan 1 baris delta/status. Tanpa dekorasi ikon raksasa yang memakan ruang.

### B. Product & Order Lists (Mobile Card vs Desktop Table)
- **Mobile (`< 640px`):**
  - Jangan memaksa tabel 6–8 kolom ke layar `360px`.
  - Ubah setiap baris produk/pesanan menjadi **Compact List Card**:
    - Baris atas: Nama produk (bold) + Badge status / Toggle aktif di kanan.
    - Baris tengah: SKU (`--color-grey`) + Harga (`tabular-nums`).
    - Baris bawah: Indikator stok (angka + warna peringatan bila menipis) + tombol aksi cepat (`Edit` / `Detail`).
  - Jika ada tabel analitik yang memang harus berbentuk tabel, bungkus khusus di `<div class="table-scroll">` dengan `overflow-x: auto; -webkit-overflow-scrolling: touch;`.
- **Desktop (`>= 1024px`):**
  - Tampilkan tabel penuh seperti referensi (produk + SKU, harga, stok, statistik/status, toggle aktif, aksi) dengan header `#EDF2F7`.

### C. Buttons, Inputs & Touch Targets
- Tinggi minimum kontrol interaktif (tombol, input, select, item nav): **`44px`** agar nyaman ditekan ibu jari.
- Jarak antar dua tombol/ikon aksi bersebelahan: minimal `8px`.
- Primary Button: latar `#2B6CB0`, teks `#FFFFFF`, font weight `600`.
- Secondary/Outline Button: latar `#FFFFFF`, border `1px solid #DCE3EC`, teks `#212325`.
- Toggle Switch: saat ON menggunakan `#2B6CB0`, saat OFF menggunakan `#DCE3EC` (tanpa hijau default).
- Wajib ada state `:hover`, `:active`, `:disabled` (`opacity: 0.5; cursor: not-allowed`), dan `:focus-visible` (`outline: 2px solid #2B6CB0; outline-offset: 2px`).

### D. Search, Filter & Modals/Bottom Sheets
- **Search & Filter (Mobile):** Input pencarian lebar penuh (`100%`). Filter status/kategori diletakkan di baris chip horizontal yang bisa di-scroll atau di dalam **Bottom Sheet**.
- **Form Tambah/Edit Produk (Mobile):** Tampilkan sebagai **Full-screen view** atau **Bottom Sheet** 1 kolom. Footer berisi tombol `Simpan` yang menempel jelas dan tidak tertutup keyboard virtual.

### E. Charts & Analytics
- Warna seri grafik:
  - Seri utama (Periode ini / Penjualan): `#2B6CB0`
  - Seri sekunder (Periode lalu / Pembelian): `#5BA4E5`
  - Seri tersier / highlight: `#7CC4FA`
  - Peringatan / tren turun: `#FFCB7C`
- Di mobile, sembunyikan label sumbu yang bertumpuk; gunakan legend ringkas di atas grafik dan izinkan interaksi tap untuk melihat detail nilai.

### F. Empty, Loading & Error States
- **Empty State:** Jelaskan secara singkat mengapa kosong (misal: *"Produk dengan kata kunci tersebut tidak ditemukan"*) dan sediakan 1 tombol aksi (`Reset Filter` atau `Tambah Produk`).
- **Loading State:** Skeleton sederhana berwarna `#EDF2F7` (tanpa spinner penuh layar untuk refresh kecil).
- **Error State:** Toast/banner non-blocking berwarna `--color-danger-bg` dengan teks `--color-danger` dan opsi coba lagi.

## 6. Motion & Micro-interactions
- Gunakan transisi fungsional singkat: `120ms–180ms ease-out` hanya pada `background-color`, `border-color`, `color`, `opacity`, dan `transform` (drawer/bottom sheet).
- Dilarang animasi memantul (bounce), melayang (floating cards), atau efek shimmer berlebihan.
- Wajib hormati `@media (prefers-reduced-motion: reduce)` dengan mematikan/mempersingkat transisi.

## 7. Implementation Scope & Checklist
- **Files to Update:** `public/index.html`, `public/style.css`, dan penyesuaian class/render state minimal pada `public/app.js` bila dibutuhkan untuk navigasi mobile atau card-list view.
- **Do Not Break:** Jangan mengubah kontrak endpoint, struktur respons JSON, atau logika backend pada `server.js` dan `vercel.json`.
- **Verification Checklist:**
  - [ ] Tidak ada horizontal scroll di tingkat halaman pada lebar `360px`, `390px`, dan `768px`.
  - [ ] Semua tombol dan link navigasi utama memiliki tinggi minimal `44px`.
  - [ ] Tidak ada sisa warna hijau (`#37A67E`, `#6AD97B`, `#BCF26E`) pada CSS maupun grafik.
  - [ ] Semua angka harga, stok, dan total sejajar menggunakan `tabular-nums`.
  - [ ] Kontras teks badge peringatan (`#FFCB7C`) tetap jelas terbaca menggunakan teks gelap `#5C3A00`.
  - [ ] Bottom navigation bar mobile tidak menutupi baris produk terakhir atau tombol simpan form.