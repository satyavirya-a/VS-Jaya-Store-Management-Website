# Walkthrough: Redesign UI VS Jaya Store

Rencana ada di `docs/IMPLEMENTATION_PLAN.md`. Dokumen ini mencatat apa yang benar-benar diubah dan bagaimana diverifikasi.

Design Read: aplikasi operasional toko untuk pemilik dan kasir di HP, *Clean Operational Ledger*, dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## File yang berubah

| File | Perubahan |
|---|---|
| `public/index.html` | Ditulis ulang. Struktur semantik, tanpa style inline, tanpa emoji. |
| `public/style.css` | Ditulis ulang mobile-first dengan token `DESIGN.md`. |
| `public/app.js` | Ditulis ulang. Semua logika bisnis dan pemanggilan API dipertahankan. |
| `public/fonts/Satoshi-Variable.woff2` | Baru. Disalin dari `Satoshi_Complete/Fonts/WEB/fonts/`. |
| `docs/IMPLEMENTATION_PLAN.md`, `docs/WALKTHROUGH.md` | Baru. |

`server.js`, `vercel.json`, endpoint, dan bentuk JSON tidak disentuh.

## Yang berubah, per area

**Fondasi**
- Satoshi dimuat dari server sendiri (`@font-face`, `font-display: swap`, di-preload). Inter dan Google Fonts dihapus.
- Token warna biru dari `DESIGN.md`. Tidak ada sisa hijau di CSS, JS, maupun HTML.
- Skrip xlsx memakai `defer`, jadi tidak lagi memblokir render.
- `cursor: pointer` dan `:focus-visible` diatur sekali di CSS dasar. `prefers-reduced-motion` dihormati.

**Navigasi**
- Mobile dan tablet: bottom bar 64px dengan 3 menu (Dashboard, Stok Barang, Transaksi), tanpa ikon. Menu aktif ditandai warna dan garis tipis di atasnya. Desktop (1024px ke atas): sidebar 240px dengan penanda vertikal.
- Menu sekarang berupa link `<a href="#...">`, bisa difokus keyboard, memakai `aria-current`, dan riwayat peramban dicatat lewat `pushState` (tombol Back belum diuji manual).
- Top bar berisi judul halaman aktif (satu `<h1>`) dan pencarian yang bisa dikirim dengan Enter.

**Komponen**
- Tombol, input, dan select minimal 44px, dengan state hover, active, disabled, dan focus.
- Modal memakai `<dialog>` bawaan: bottom sheet di mobile, dialog tengah di tablet dan desktop. Escape menutup, fokus kembali ke pemicu, footer berisi tombol Simpan tetap terlihat.
- `alert()` dan `confirm()` diganti toast non-blocking (galat disertai tombol "Coba lagi") dan dialog konfirmasi.

**Dashboard**
- Kartu KPI: 1 kolom di mobile, 2 di tablet, 4 mulai 1280px. Angka memakai `tabular-nums`.
- Filter periode memakai label tanggal dan memvalidasi isian.
- Stok menipis: kartu di mobile, tabel di desktop, dengan badge Habis/Menipis.

**Stok Barang**
- Mobile: kartu ringkas (nama, merek, jenis, harga, stok, status, tiga aksi). Desktop: tabel penuh.
- Filter jenis produk menjadi chip yang bisa digulir. Pilihan urutan memakai select berlabel. Ada ringkasan jumlah hasil dan tombol Reset Filter.
- Ikon Edit, Riwayat, dan Hapus berupa SVG inline buatan sendiri, masing-masing dengan `aria-label` berisi nama barang.
- Placeholder dari `via.placeholder.com` diganti avatar inisial.

**Transaksi**
- Histori: kartu di mobile, tabel di desktop. Penjualan berbadge biru, pembelian berbadge netral.
- Kasir: satu kolom di mobile, dua kolom di desktop. Keranjang berbentuk kartu (bukan tabel selebar 450px). Total dan tombol selesai menempel di footer.
- Modal restock memakai warna biru dan merah, tanpa hijau dan emoji.

**State**
- Setiap daftar punya skeleton saat pertama dimuat, empty state dengan satu aksi, dan error state dengan "Coba lagi".

## Perubahan perilaku (disengaja)

1. Membatalkan prompt restock hanya menutup prompt itu. Sebelumnya semua modal ikut tertutup dan keranjang hilang.
2. Filter periode dashboard sekarang meminta kedua tanggal terisi dan tidak membolehkan tanggal awal setelah tanggal akhir. Mengosongkan keduanya mengembalikan tampilan normal.
3. Form edit barang mengosongkan input file dan kembali ke daftar jenis produk, agar sisa isian sebelumnya tidak terbawa.
4. Hapus barang kini memeriksa respons server dan menampilkan galat jika gagal. Sebelumnya gagal tanpa pemberitahuan.
5. Semua teks dari database (nama, merek, jenis) di-escape sebelum masuk ke HTML. Handler `onclick` inline yang menyisipkan JSON diganti event delegation.
6. Tombol "Batal" di baris histori diberi nama "Batalkan" agar tidak ambigu dengan "Batal" pada form.

## Keputusan yang menyimpang dari `DESIGN.md` (R-37)

- `--color-grey #8793A6` hanya 3.1:1 di atas putih, di bawah aturan kontras 4.5:1 milik `DESIGN.md` sendiri. Teks sekunder dan placeholder memakai `--color-text-muted #5A6678`. Token grey tetap ada untuk elemen non-teks.
- Menu "Lainnya" tidak dibuat karena aplikasi hanya punya 3 halaman. Toggle aktif/nonaktif tidak dibuat karena database tidak punya field itu. Delta tren KPI dan warna seri grafik tidak dipakai karena tidak ada datanya.
- Bottom bar dipakai sampai 1023px, sedangkan `DESIGN.md` hanya menyebut mobile. Tablet tidak punya aturan sendiri, dan sidebar permanen di tablet dihindari.
- Penanda garis vertikal menu aktif di desktop dipertahankan sesuai `DESIGN.md`. Fungsinya menandai halaman aktif.

## Verifikasi

Dijalankan di Edge headless terhadap server tiruan (di luar repo, karena `node_modules` dan database tidak tersedia). Hasil: 73 pemeriksaan, 0 gagal.

- Lebar 360, 390, 768, dan 1280, pada tiga halaman: tidak ada scroll horizontal, semua kontrol terlihat minimal 44px, halaman terbuka di posisi atas, font Satoshi termuat.
- Klik-through:
  - Chip Kabel memfilter menjadi 1 kartu dan `aria-pressed` berubah.
  - Pencarian tanpa hasil menampilkan empty state, dan Reset Filter mengembalikan 5 kartu.
  - Pencarian dari Dashboard pindah ke Stok Barang dan memfilter.
  - Modal tambah barang terbuka dan Escape menutupnya. Toggle kategori baru bekerja.
  - Edit mengisi form dan 2 kolom spesifikasi. Hapus membuka konfirmasi dan Batal menutupnya.
  - Histori barang dan detail transaksi terbuka dengan data.
  - Kasir: cari, tambah ke keranjang, ubah jumlah menjadi 3, total menjadi Rp 75.000. Barang stok 0 menampilkan tombol Restock dan prompt muncul di atas kasir. Batal restock tidak menutup kasir. Submit menutup modal dan menampilkan toast.
  - Filter periode dashboard menampilkan hasil.
- Nama barang berisi `<b>` dan tanda kutip tampil sebagai teks, tidak dieksekusi.
- Server tiruan yang selalu gagal menampilkan error state dengan "Coba lagi" di keempat daftar. Server tiruan tanpa data menampilkan empty state dengan satu aksi.
- Konsol tanpa error. Tidak ada hijau, em dash, emoji, `outline: none`, style inline di HTML, maupun `alert()`/`confirm()`.

## Belum diverifikasi

- Backend asli, database, dan deploy Vercel (termasuk apakah `public/fonts/` ikut tersaji). Cek setelah deploy.
- Import Excel/CSV, unggah dan kompresi gambar, serta toast galat jaringan saat simpan. Kodenya dipertahankan, tetapi tidak dijalankan.
- Perangkat dan keyboard virtual yang sebenarnya. Footer form memakai `dvh` dan `env(safe-area-inset-bottom)`, tetapi belum dicoba di HP.
- Tema gelap tidak dibuat. `DESIGN.md` tidak memintanya.

## Delivery Gate antislop (ringkas)

- Hard Gate: R-02 PASS (tanpa em dash, dicek otomatis). R-03 PASS (overflow dan tinggi kontrol diukur di 4 lebar). R-17, R-18, R-36, R-38 PASS (tidak ada angka, testimoni, atau klaim karangan, KPI hanya dari API). R-23 PASS (logo berupa teks, avatar inisial berlabel). R-24 PASS (3 menu, semuanya halaman nyata). R-25 PASS (teks sekunder dinaikkan ke #5A6678). R-26 PASS (setiap kontrol diklik di atas). R-27 PASS (empty, loading, error di semua daftar). R-32 PASS (Escape, fokus terlihat, link dan tombol native). R-33 PASS. R-35 PASS (dijalankan dan diklik, konsol bersih, dengan batas di bagian "Belum diverifikasi"). R-39: PASS dengan satu catatan, kolom pencarian global memakai label tersembunyi (`sr-only`) dan placeholder, bukan label yang terlihat, karena ruang top bar sempit. R-40 PASS (gambar punya `width`/`height`, skrip `defer`, tidak ada angka performa yang dilaporkan).
- Purpose-Gate: aksen satu warna biru, tanpa gradien, glow, blur, bayangan, grid, atau ilustrasi. Ikon hanya tiga SVG aksi yang relevan. Badge hanya untuk status stok dan jenis transaksi.
- Liveliness: dial dideklarasikan, satu titik fokus per layar (tombol utama), aksen biru tunggal, motif identitas berupa penanda aktif biru dan angka tabular.
- Quality Locks: tanpa template AI, radius konsisten (12/8px, pill hanya badge dan chip), CTA spesifik, tidak menyerupai produk lain.
