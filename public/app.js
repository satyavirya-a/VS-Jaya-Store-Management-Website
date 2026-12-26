'use strict';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let items = [];
let transactions = [];
let digitalSales = [];
let txCart = [];
let pendingRestockItem = null;
let customCategory = false;
let currentReport = null;

const filters = { query: '', category: '', sort: 'newest' };
const digitalFilters = { jenis: '', query: '' };
const loaded = { low: false, items: false, tx: false, digital: false };
let activeView = 'dashboard';

const VIEW_TITLES = {
    dashboard: 'Ringkasan Penjualan',
    items: 'Kelola Stok Barang',
    transactions: 'Kasir & Histori Transaksi',
    digital: 'Penjualan Produk Digital'
};

const VIEW_SUBTITLES = {
    dashboard: 'Pantau pemasukan langsung, keuntungan bersih, dan barang yang perlu segera di-restock.',
    items: 'Atur harga dasar, harga jual, kategori, dan jumlah stok seluruh produk toko.',
    transactions: 'Catat penjualan kasir, pembelian restock, dan tinjau detail transaksi.',
    digital: 'Kelola transaksi Token Listrik, Pulsa, dan top-up DANA dalam satu tempat.'
};

const DIGITAL_TYPES = {
    TOKEN_LISTRIK: {
        label: 'Token Listrik',
        badgeClass: 'badge-pln',
        targetLabel: 'No. Meter / ID Pelanggan PLN',
        targetPlaceholder: 'Opsional, contoh: 14123456789'
    },
    PULSA: {
        label: 'Pulsa',
        badgeClass: 'badge-pulsa',
        targetLabel: 'Nomor HP Pelanggan',
        targetPlaceholder: 'Opsional, contoh: 081234567890'
    },
    DANA: {
        label: 'DANA',
        badgeClass: 'badge-dana',
        targetLabel: 'Nomor Akun DANA',
        targetPlaceholder: 'Opsional, contoh: 085678901234'
    }
};
const DEFAULT_CATEGORIES = ['Lampu', 'Stop Kontak', 'Steker', 'Kabel', 'Lainnya'];
const specTemplates = {
    'Lampu': ['Watt', 'Warna Lampu'],
    'Kabel': ['Panjang (Meter)', 'Ukuran Kawat'],
    'Stop Kontak': ['Jumlah Lubang', 'Tipe Pemasangan'],
    'Steker': ['Model', 'Ampere'],
    'Lainnya': []
};

// Ikon aksi: bentuk geometris sederhana, dipakai hanya untuk tombol aksi baris.
const svg = (path) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${path}</svg>`;
const ICONS = {
    edit: svg('<path d="M4 16 15 5l4 4L8 20H4z"/><path d="M16.4 3.6 18 2l4 4-1.6 1.6z"/>'),
    history: svg('<path fill-rule="evenodd" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14z"/><path d="M11 7h2v4.6l3 1.8-1 1.7-4-2.4z"/>'),
    trash: svg('<path d="M9 3h6l1 2h5v2H3V5h5z"/><path d="M5 9h14l-1 12H6z"/>'),
    close: svg('<path d="M5.6 4.2 12 10.6l6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4z"/>')
};

// ---------------------------------------------------------------------------
// Utilitas
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function formatRp(num) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 0
    }).format(Math.round(num || 0));
}

function formatRpRound(num) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 0
    }).format(Math.round(num || 0));
}

function formatDate(value) {
    return new Date(value).toLocaleString('id-ID');
}

function txCode(id) {
    return `#TX-${String(id).padStart(4, '0')}`;
}

function digitalCode(id) {
    return `#DG-${String(id).padStart(4, '0')}`;
}

function digitalTypeLabel(jenis) {
    return DIGITAL_TYPES[jenis]?.label || jenis || '-';
}

function digitalTypeBadge(jenis) {
    const cfg = DIGITAL_TYPES[jenis];
    if (!cfg) return `<span class="badge badge-neutral">${esc(jenis || '-')}</span>`;
    return `<span class="badge ${cfg.badgeClass}">${esc(cfg.label)}</span>`;
}

function nowDateTimeLocal() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
}

function toDateTimeLocalInput(value) {
    if (!value) return nowDateTimeLocal();
    const s = String(value).replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16);
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return nowDateTimeLocal();
    dt.setMinutes(dt.getMinutes() - dt.getTimezoneOffset());
    return dt.toISOString().slice(0, 16);
}

function initials(name) {
    const words = String(name || '?').trim().split(/\s+/).slice(0, 2);
    return words.map((w) => w.charAt(0).toUpperCase()).join('') || '?';
}

function brandPrefix(item) {
    return item.merek && item.merek !== '-' ? `${item.merek} - ` : '';
}

function stockStatus(stok) {
    const n = Number(stok) || 0;
    if (n <= 0) return { key: 'out', label: 'Habis' };
    if (n <= 3) return { key: 'low', label: 'Menipis' };
    return { key: 'ok', label: 'Aman' };
}

function statusBadge(stok) {
    const s = stockStatus(stok);
    return `<span class="badge badge-${s.key}">${s.label}</span>`;
}

function typeBadge(tipe) {
    return tipe === 'PENJUALAN'
        ? '<span class="badge badge-ok">Penjualan</span>'
        : '<span class="badge badge-neutral">Pembelian</span>';
}

function todayLocal() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
}

function currentMonthLocal() {
    return todayLocal().slice(0, 7);
}

function formatMonthLabel(ym) {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '-';
    const [y, m] = ym.split('-').map(Number);
    return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}

function formatDateOnly(isoDate) {
    const parts = String(isoDate || '').slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate || '-');
    return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
        .format(new Date(parts[0], parts[1] - 1, parts[2]));
}

function formatDateShort(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value || '-');
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(d);
}

async function fetchJson(url, options) {
    const res = await fetch(url, options);
    let data = null;
    try { data = await res.json(); } catch (e) { /* respons bukan JSON */ }
    if (!res.ok) throw new Error((data && data.error) || `Server error (${res.status})`);
    return data;
}

// ---------------------------------------------------------------------------
// Dialog, toast, konfirmasi
// ---------------------------------------------------------------------------
function openModal(id) {
    const dlg = $(id);
    if (!dlg.open) dlg.showModal();
}

function closeModal(id) {
    const dlg = $(id);
    if (dlg.open) dlg.close();
}

function showToast(message, { type = 'info', actionLabel = '', onAction = null, duration } = {}) {
    const region = $('toast-region');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const text = document.createElement('p');
    text.textContent = message;
    toast.append(text);

    const dismiss = () => toast.remove();

    if (actionLabel && onAction) {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'btn';
        action.textContent = actionLabel;
        action.addEventListener('click', () => { dismiss(); onAction(); });
        toast.append(action);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn';
    close.textContent = 'Tutup';
    close.addEventListener('click', dismiss);
    toast.append(close);

    while (region.children.length >= 3) region.firstElementChild.remove();
    region.append(toast);

    const ms = duration ?? (type === 'error' ? 0 : 4000);
    if (ms > 0) setTimeout(dismiss, ms);
}

function confirmDialog({ title, message, confirmLabel = 'Ya', danger = false }) {
    return new Promise((resolve) => {
        const dlg = $('confirm-modal');
        const ok = $('confirm-ok');
        let result = false;
        $('confirm-title').textContent = title;
        $('confirm-message').textContent = message;
        ok.textContent = confirmLabel;
        ok.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
        ok.onclick = () => { result = true; dlg.close(); };
        $('confirm-cancel').onclick = () => dlg.close();
        dlg.addEventListener('close', () => resolve(result), { once: true });
        dlg.showModal();
    });
}

// ---------------------------------------------------------------------------
// State daftar: memuat, kosong, galat
// ---------------------------------------------------------------------------
const LISTS = {
    low: { state: 'low-state', content: ['low-cards', 'low-table-wrap'] },
    items: { state: 'items-state', content: ['items-cards', 'items-table-wrap'] },
    tx: { state: 'tx-state', content: ['tx-cards', 'tx-table-wrap'] },
    digital: { state: 'digital-state', content: ['digital-cards', 'digital-table-wrap'] }
};

function fillState(box, kind, opts = {}) {
    box.hidden = false;
    box.className = `state state-${kind}`;
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    box.innerHTML = '';

    if (kind === 'loading') {
        box.innerHTML = '<span class="sr-only">Memuat data</span>'
            + '<div class="skeleton-row"></div><div class="skeleton-row"></div><div class="skeleton-row"></div>';
        return;
    }

    const title = document.createElement('p');
    title.className = 'state-title';
    title.textContent = opts.title || '';
    box.append(title);

    if (opts.message) {
        const msg = document.createElement('p');
        msg.textContent = opts.message;
        box.append(msg);
    }
    if (opts.actionLabel && opts.onAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary';
        btn.textContent = opts.actionLabel;
        btn.addEventListener('click', opts.onAction);
        box.append(btn);
    }
}

function setListState(key, kind, opts = {}) {
    const cfg = LISTS[key];
    const box = $(cfg.state);
    const ready = kind === 'ready';
    cfg.content.forEach((id) => { $(id).hidden = !ready; });
    if (ready) {
        box.hidden = true;
        box.innerHTML = '';
        return;
    }
    fillState(box, kind, opts);
}

function showLoadingOnce(key) {
    if (!loaded[key]) setListState(key, 'loading');
}

// ---------------------------------------------------------------------------
// Navigasi
// ---------------------------------------------------------------------------
function formatPeriodMeta(start, end) {
    if (!start && !end) return 'Semua waktu';
    if (start && end) {
        if (start === end) {
            return start === todayLocal()
                ? `Hari ini (${formatDateOnly(start)})`
                : formatDateOnly(start);
        }
        return `${formatDateOnly(start)} - ${formatDateOnly(end)}`;
    }
    return formatDateOnly(start || end);
}

function syncSearchBar(viewName) {
    const input = $('global-search');
    const label = $('global-search-label');
    if (viewName === 'digital') {
        const text = 'Cari tujuan / pelanggan...';
        input.placeholder = text;
        if (label) label.textContent = 'Cari tujuan / pelanggan';
        input.value = digitalFilters.query;
    } else {
        const text = 'Cari nama barang...';
        input.placeholder = text;
        if (label) label.textContent = 'Cari nama barang';
        input.value = filters.query;
    }
}

function updateMobileHeaderMeta(viewName = activeView) {
    const el = $('mobile-header-meta');
    if (!el) return;
    if (viewName === 'dashboard') el.textContent = formatDateOnly(todayLocal());
    else if (viewName === 'items') el.textContent = `${items.length} barang`;
    else if (viewName === 'transactions') el.textContent = 'Kasir';
    else if (viewName === 'digital') el.textContent = 'Digital';
}

function showView(name) {
    if (!VIEW_TITLES[name]) name = 'dashboard';
    activeView = name;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('is-active', v.id === name));
    document.querySelectorAll('.nav-item').forEach((a) => {
        if (a.dataset.target === name) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-actions-for]').forEach((group) => {
        group.hidden = group.dataset.actionsFor !== name;
    });
    $('page-title').textContent = VIEW_TITLES[name];
    const sub = $('page-subtitle');
    if (sub) sub.textContent = VIEW_SUBTITLES[name] || '';
    document.title = `${VIEW_TITLES[name]} | Toko VS Jaya`;
    syncSearchBar(name);
    updateMobileHeaderMeta(name);
    window.scrollTo(0, 0);
}

// pushState menjaga tombol Back tetap bekerja tanpa lompatan anchor di bawah top bar sticky
function goTo(name) {
    if (location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
    showView(name);
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
async function loadDashboard(start = '', end = '') {
    await Promise.all([loadSummary(start, end), loadLowStock()]);
}

async function loadSummary(start, end) {
    const kpis = $('dash-kpis');
    const errBox = $('dash-error');
    kpis.classList.add('is-loading');
    kpis.setAttribute('aria-busy', 'true');
    try {
        let url = '/api/dashboard';
        if (start && end) url += `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
        const data = await fetchJson(url);

        $('dash-income-today').textContent = formatRp(data.pemasukanHariIni);
        $('dash-profit-today').textContent = formatRp(data.profitHariIni);
        $('dash-income-month').textContent = formatRp(data.pemasukanBulanIni);
        $('dash-profit-month').textContent = formatRp(data.profitBulanIni);

        const custom = $('custom-filter-results');
        if (start && end) {
            custom.hidden = false;
            $('dash-income-filter').textContent = formatRp(data.pemasukanFilter);
            $('dash-profit-filter').textContent = formatRp(data.profitFilter);
        } else {
            custom.hidden = true;
        }
        errBox.hidden = true;
        kpis.hidden = false;
    } catch (e) {
        console.error('Dashboard Error:', e);
        kpis.hidden = true;
        $('custom-filter-results').hidden = true;
        fillState(errBox, 'error', {
            title: 'Ringkasan penjualan gagal dimuat',
            message: e.message,
            actionLabel: 'Coba lagi',
            onAction: () => loadSummary(start, end)
        });
    } finally {
        kpis.classList.remove('is-loading');
        kpis.removeAttribute('aria-busy');
    }
}

// ---------------------------------------------------------------------------
// Laporan Keuangan Bulanan & Ekspor PDF
// ---------------------------------------------------------------------------
function setReportState(kind, opts = {}) {
    const box = $('report-state');
    const content = $('report-content');
    const btnPdf = $('btn-export-pdf');
    const ready = kind === 'ready';

    content.hidden = !ready;
    btnPdf.disabled = !ready;

    if (ready) {
        box.hidden = true;
        box.innerHTML = '';
        return;
    }
    fillState(box, kind, opts);
}

function populateReportYears(selectedYear) {
    const select = $('report-year');
    const nowYear = Number(todayLocal().slice(0, 4));
    const minYear = Math.min(2024, selectedYear, nowYear - 2);
    const maxYear = Math.max(nowYear, selectedYear);
    const options = [];
    for (let y = maxYear; y >= minYear; y--) {
        options.push(`<option value="${y}">${y}</option>`);
    }
    select.innerHTML = options.join('');
    select.value = String(selectedYear);
}

function getSelectedReportMonth() {
    const year = $('report-year').value;
    const month = $('report-month').value;
    return year && month ? `${year}-${month}` : '';
}

function openReportModal() {
    const dashStart = $('dash-start').value;
    const defaultYm = dashStart ? dashStart.slice(0, 7) : currentMonthLocal();
    const [yearStr, monthStr] = defaultYm.split('-');
    populateReportYears(Number(yearStr));
    $('report-month').value = monthStr;
    openModal('report-modal');
    loadMonthlyReport(defaultYm);
}

async function loadMonthlyReport(month) {
    if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        showToast('Pilih bulan yang valid terlebih dahulu.', { type: 'error' });
        return;
    }
    currentReport = null;
    setReportState('loading');
    try {
        const data = await fetchJson(`/api/reports/monthly?month=${encodeURIComponent(month)}`);
        const digitalRows = Array.isArray(data.digitalSales) ? data.digitalSales : [];
        const hasTx = data.daily.length > 0 || data.salesItems.length > 0 || data.purchaseItems.length > 0 || digitalRows.length > 0;
        if (!hasTx) {
            setReportState('empty', {
                title: `Belum ada transaksi pada ${formatMonthLabel(month)}`,
                message: 'Pilih bulan lain yang memiliki catatan penjualan atau pembelian.'
            });
            return;
        }
        currentReport = data;
        renderMonthlyReport(data);
        setReportState('ready');
    } catch (e) {
        console.error('Report Error:', e);
        setReportState('error', {
            title: 'Laporan keuangan gagal dimuat',
            message: e.message,
            actionLabel: 'Coba lagi',
            onAction: () => loadMonthlyReport(month)
        });
    }
}

function renderMonthlyReport(data) {
    const { summary, daily, salesItems, purchaseItems, month } = data;
    const digitalRows = Array.isArray(data.digitalSales) ? data.digitalSales : [];
    const digCount = Number(summary.jumlahTransaksiDigital) || digitalRows.length;
    const physCount = Math.max(0, (Number(summary.jumlahTransaksiPenjualan) || 0) - digCount);

    $('report-total-sales').textContent = formatRpRound(summary.totalPenjualan);
    $('report-count-sales').textContent = digCount > 0
        ? `${summary.jumlahTransaksiPenjualan} transaksi (${physCount} barang, ${digCount} digital)`
        : `Total penjualan (${summary.jumlahTransaksiPenjualan} transaksi)`;
    $('report-total-purchase').textContent = formatRpRound(summary.totalPembelian);
    $('report-count-purchase').textContent = `Total pembelian (${summary.jumlahTransaksiPembelian} transaksi)`;
    $('report-total-profit').textContent = formatRpRound(summary.totalKeuntungan);
    $('report-period-meta').textContent = `Keuntungan bersih periode ${formatMonthLabel(month)}`;

    const dailyTotalSales = daily.reduce((s, d) => s + d.penjualan, 0);
    const dailyTotalPurchase = daily.reduce((s, d) => s + d.pembelian, 0);
    const dailyTotalProfit = daily.reduce((s, d) => s + d.keuntungan, 0);

    $('report-daily-body').innerHTML = daily.map((d) => `
        <tr>
            <td>${esc(formatDateOnly(d.tanggal))}</td>
            <td class="num ${d.penjualan > 0 ? 'report-val-sales' : ''}">${formatRpRound(d.penjualan)}</td>
            <td class="num ${d.pembelian > 0 ? 'report-val-purchase' : ''}">${formatRpRound(d.pembelian)}</td>
            <td class="num ${d.keuntungan > 0 ? 'report-val-profit' : ''}">${formatRpRound(d.keuntungan)}</td>
        </tr>`).join('') + `
        <tr class="table-total-row">
            <td>Total (${daily.length} hari aktif)</td>
            <td class="num">${formatRpRound(dailyTotalSales)}</td>
            <td class="num">${formatRpRound(dailyTotalPurchase)}</td>
            <td class="num">${formatRpRound(dailyTotalProfit)}</td>
        </tr>`;

    if (salesItems.length === 0) {
        $('report-sales-body').innerHTML = '<tr><td colspan="8">Tidak ada penjualan barang pada bulan ini.</td></tr>';
    } else {
        const salesQty = salesItems.reduce((s, i) => s + i.jumlah, 0);
        const salesSub = salesItems.reduce((s, i) => s + i.subtotal, 0);
        const salesProfit = salesItems.reduce((s, i) => s + i.keuntungan, 0);
        $('report-sales-body').innerHTML = salesItems.map((i) => `
            <tr>
                <td>${esc(formatDateShort(i.tanggal))}</td>
                <td class="tnum">${txCode(i.transaction_id)}</td>
                <td>${esc(i.nama_produk)}</td>
                <td>${esc(i.merek)}</td>
                <td class="num">${esc(i.jumlah)}</td>
                <td class="num">${formatRpRound(i.harga_satuan)}</td>
                <td class="num report-val-sales">${formatRpRound(i.subtotal)}</td>
                <td class="num ${i.keuntungan > 0 ? 'report-val-profit' : ''}">${formatRpRound(i.keuntungan)}</td>
            </tr>`).join('') + `
            <tr class="table-total-row">
                <td colspan="4">Total Penjualan Barang</td>
                <td class="num">${salesQty}</td>
                <td></td>
                <td class="num">${formatRpRound(salesSub)}</td>
                <td class="num">${formatRpRound(salesProfit)}</td>
            </tr>`;
    }

    if (digitalRows.length === 0) {
        $('report-digital-body').innerHTML = '<tr><td colspan="8">Tidak ada penjualan produk digital pada bulan ini.</td></tr>';
    } else {
        const digNominal = digitalRows.reduce((s, d) => s + d.nominal, 0);
        const digModal = digitalRows.reduce((s, d) => s + d.harga_modal, 0);
        const digJual = digitalRows.reduce((s, d) => s + d.harga_jual, 0);
        const digProfit = digitalRows.reduce((s, d) => s + d.keuntungan, 0);
        $('report-digital-body').innerHTML = digitalRows.map((d) => `
            <tr>
                <td>${esc(formatDateShort(d.tanggal))}</td>
                <td class="tnum">${digitalCode(d.id)}</td>
                <td>${esc(digitalTypeLabel(d.jenis_produk))}</td>
                <td>${esc(d.tujuan || '-')}</td>
                <td class="num">${formatRpRound(d.nominal)}</td>
                <td class="num">${formatRpRound(d.harga_modal)}</td>
                <td class="num report-val-digital">${formatRpRound(d.harga_jual)}</td>
                <td class="num ${d.keuntungan > 0 ? 'report-val-profit' : ''}">${formatRpRound(d.keuntungan)}</td>
            </tr>`).join('') + `
            <tr class="table-total-row">
                <td colspan="4">Total Produk Digital (${digitalRows.length} transaksi)</td>
                <td class="num">${formatRpRound(digNominal)}</td>
                <td class="num">${formatRpRound(digModal)}</td>
                <td class="num">${formatRpRound(digJual)}</td>
                <td class="num">${formatRpRound(digProfit)}</td>
            </tr>`;
    }

    if (purchaseItems.length === 0) {
        $('report-purchase-body').innerHTML = '<tr><td colspan="7">Tidak ada pembelian barang pada bulan ini.</td></tr>';
    } else {
        const purchaseQty = purchaseItems.reduce((s, i) => s + i.jumlah, 0);
        const purchaseSub = purchaseItems.reduce((s, i) => s + i.subtotal, 0);
        $('report-purchase-body').innerHTML = purchaseItems.map((i) => `
            <tr>
                <td>${esc(formatDateShort(i.tanggal))}</td>
                <td class="tnum">${txCode(i.transaction_id)}</td>
                <td>${esc(i.nama_produk)}</td>
                <td>${esc(i.merek)}</td>
                <td class="num">${esc(i.jumlah)}</td>
                <td class="num">${formatRpRound(i.harga_satuan)}</td>
                <td class="num report-val-purchase">${formatRpRound(i.subtotal)}</td>
            </tr>`).join('') + `
            <tr class="table-total-row">
                <td colspan="4">Total Pembelian Barang</td>
                <td class="num">${purchaseQty}</td>
                <td></td>
                <td class="num">${formatRpRound(purchaseSub)}</td>
            </tr>`;
    }
}

function drawPdfSectionHeading(doc, num, title, y) {
    doc.setFillColor(239, 244, 255);
    doc.roundedRect(14, y - 4.1, 8.5, 5.4, 1.4, 1.4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(29, 78, 216);
    doc.text(num, 18.25, y - 0.3, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(11, 28, 48);
    doc.text(title, 25, y);
}

function drawPdfSummaryCard(doc, { x, y, w, h, label, value, sub, bg, border, labelColor, valueColor, subColor }) {
    doc.setFillColor(...bg);
    doc.setDrawColor(...border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, w, h, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...labelColor);
    doc.text(label, x + 4.5, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...valueColor);
    doc.text(value, x + 4.5, y + 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...subColor);
    doc.text(sub, x + 4.5, y + 20.5);
}

function exportReportPdf() {
    if (!currentReport) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('Pustaka PDF belum termuat. Periksa koneksi internet lalu muat ulang halaman.', { type: 'error' });
        return;
    }

    const btn = $('btn-export-pdf');
    const prevHtml = btn.innerHTML;
    btn.textContent = 'Menyiapkan PDF...';
    btn.disabled = true;

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const { summary, daily, salesItems, purchaseItems, month } = currentReport;
        const digitalRows = Array.isArray(currentReport.digitalSales) ? currentReport.digitalSales : [];
        const digCount = Number(summary.jumlahTransaksiDigital) || digitalRows.length;
        const physCount = Math.max(0, (Number(summary.jumlahTransaksiPenjualan) || 0) - digCount);
        const periodLabel = formatMonthLabel(month);
        const printedAt = formatDateShort(new Date());
        const pageW = doc.internal.pageSize.getWidth();
        const contentW = pageW - 28;

        // Slate-Blue Crisp palette (matching Stitch LaporanKeuanganPDF)
        const inkDark = [11, 28, 48];
        const mutedSlate = [67, 70, 85];
        const lineBorder = [213, 219, 232];
        const primaryBlue = [29, 78, 216];
        const onPrimarySoft = [220, 225, 255];
        const secondaryBlue = [0, 99, 152];
        const secondaryBg = [231, 242, 255];
        const secondaryText = [0, 71, 110];
        const surfaceLow = [239, 244, 255];
        const surfaceAlt = [248, 249, 255];
        const warningText = [120, 53, 15];

        // Document Header (clean white with royal blue mark & bottom rule)
        doc.setFillColor(...primaryBlue);
        doc.roundedRect(14, 12, 10, 10, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(255, 255, 255);
        doc.text('VS', 19, 18.3, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...primaryBlue);
        doc.text('TOKO VS JAYA', 27.5, 15.5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13.5);
        doc.setTextColor(...inkDark);
        doc.text('Laporan Keuangan Bulanan', 27.5, 21.5);

        // Period badge on right
        doc.setFillColor(...secondaryBg);
        const badgeW = Math.max(30, doc.getTextWidth(periodLabel) * 0.62 + 12);
        doc.roundedRect(pageW - 14 - badgeW, 11.5, badgeW, 6.2, 3.1, 3.1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...secondaryText);
        doc.text(periodLabel, pageW - 14 - badgeW / 2, 15.6, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...mutedSlate);
        doc.text(`Dicetak: ${printedAt}`, pageW - 14, 21.5, { align: 'right' });

        doc.setDrawColor(...lineBorder);
        doc.setLineWidth(0.35);
        doc.line(14, 26.5, pageW - 14, 26.5);

        // 01. Ringkasan Keuangan (3 equal cards: Penjualan, Pembelian, Hero Keuntungan)
        let nextY = 35;
        drawPdfSectionHeading(doc, '01', 'Ringkasan Keuangan', nextY);

        const gap = 3.5;
        const colW = (contentW - gap * 2) / 3;
        const cardH = 24.5;
        const cardY = nextY + 3.5;

        drawPdfSummaryCard(doc, {
            x: 14, y: cardY, w: colW, h: cardH,
            label: 'Total Penjualan',
            value: formatRpRound(summary.totalPenjualan),
            sub: digCount > 0
                ? `${summary.jumlahTransaksiPenjualan} tx (${physCount} brg, ${digCount} digital)`
                : `${summary.jumlahTransaksiPenjualan} transaksi penjualan`,
            bg: surfaceLow, border: lineBorder,
            labelColor: secondaryBlue, valueColor: inkDark, subColor: mutedSlate
        });

        drawPdfSummaryCard(doc, {
            x: 14 + colW + gap, y: cardY, w: colW, h: cardH,
            label: 'Total Pembelian',
            value: formatRpRound(summary.totalPembelian),
            sub: `${summary.jumlahTransaksiPembelian} transaksi pembelian`,
            bg: [255, 255, 255], border: lineBorder,
            labelColor: warningText, valueColor: inkDark, subColor: mutedSlate
        });

        drawPdfSummaryCard(doc, {
            x: 14 + (colW + gap) * 2, y: cardY, w: colW, h: cardH,
            label: 'Total Keuntungan',
            value: formatRpRound(summary.totalKeuntungan),
            sub: `Dari ${daily.length} hari aktif`,
            bg: primaryBlue, border: primaryBlue,
            labelColor: onPrimarySoft, valueColor: [255, 255, 255], subColor: onPrimarySoft
        });

        // 02. Keuntungan Harian
        nextY = cardY + cardH + 10;
        drawPdfSectionHeading(doc, '02', 'Keuntungan Harian (Hari dengan Transaksi)', nextY);

        const dailyTotalSales = daily.reduce((s, d) => s + d.penjualan, 0);
        const dailyTotalPurchase = daily.reduce((s, d) => s + d.pembelian, 0);
        const dailyTotalProfit = daily.reduce((s, d) => s + d.keuntungan, 0);

        doc.autoTable({
            startY: nextY + 3.5,
            head: [['Tanggal', 'Penjualan', 'Pembelian', 'Keuntungan']],
            body: daily.map((d) => [
                formatDateOnly(d.tanggal),
                formatRpRound(d.penjualan),
                formatRpRound(d.pembelian),
                formatRpRound(d.keuntungan)
            ]),
            foot: [[
                `Total (${daily.length} hari aktif)`,
                formatRpRound(dailyTotalSales),
                formatRpRound(dailyTotalPurchase),
                formatRpRound(dailyTotalProfit)
            ]],
            showFoot: 'lastPage',
            theme: 'grid',
            headStyles: { fillColor: surfaceLow, textColor: mutedSlate, fontSize: 8, fontStyle: 'bold', cellPadding: 2.5 },
            footStyles: { fillColor: surfaceLow, textColor: inkDark, fontStyle: 'bold', fontSize: 8, cellPadding: 2.5 },
            alternateRowStyles: { fillColor: surfaceAlt },
            styles: { fontSize: 8, textColor: inkDark, lineColor: lineBorder, lineWidth: 0.2, cellPadding: 2.2 },
            columnStyles: {
                1: { halign: 'right' },
                2: { halign: 'right', textColor: mutedSlate },
                3: { halign: 'right', textColor: primaryBlue, fontStyle: 'bold' }
            },
            margin: { left: 14, right: 14, bottom: 16 }
        });

        // 03. Rincian Barang Penjualan
        nextY = doc.lastAutoTable.finalY + 10;
        if (nextY > 235) { doc.addPage(); nextY = 18; }
        drawPdfSectionHeading(doc, '03', 'Rincian Barang Penjualan', nextY);

        if (salesItems.length === 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.setTextColor(...mutedSlate);
            doc.text('Tidak ada penjualan barang pada bulan ini.', 14, nextY + 6);
            nextY += 12;
        } else {
            const salesQty = salesItems.reduce((s, i) => s + i.jumlah, 0);
            const salesSub = salesItems.reduce((s, i) => s + i.subtotal, 0);
            const salesProfit = salesItems.reduce((s, i) => s + i.keuntungan, 0);

            doc.autoTable({
                startY: nextY + 3.5,
                head: [['Tanggal', 'ID', 'Produk', 'Merek', 'Qty', 'Harga', 'Subtotal', 'Untung']],
                body: salesItems.map((i) => [
                    formatDateShort(i.tanggal),
                    txCode(i.transaction_id),
                    i.nama_produk,
                    i.merek,
                    String(i.jumlah),
                    formatRpRound(i.harga_satuan),
                    formatRpRound(i.subtotal),
                    formatRpRound(i.keuntungan)
                ]),
                foot: [['Total Penjualan Barang', '', '', '', String(salesQty), '', formatRpRound(salesSub), formatRpRound(salesProfit)]],
                showFoot: 'lastPage',
                theme: 'grid',
                headStyles: { fillColor: surfaceLow, textColor: mutedSlate, fontSize: 7.5, fontStyle: 'bold', cellPadding: 2.2 },
                footStyles: { fillColor: surfaceLow, textColor: inkDark, fontStyle: 'bold', fontSize: 7.5, cellPadding: 2.2 },
                alternateRowStyles: { fillColor: surfaceAlt },
                styles: { fontSize: 7.5, textColor: inkDark, lineColor: lineBorder, lineWidth: 0.2, cellPadding: 2 },
                columnStyles: {
                    1: { textColor: mutedSlate },
                    4: { halign: 'right' },
                    5: { halign: 'right' },
                    6: { halign: 'right', fontStyle: 'bold' },
                    7: { halign: 'right', textColor: primaryBlue, fontStyle: 'bold' }
                },
                margin: { left: 14, right: 14, bottom: 16 }
            });
            nextY = doc.lastAutoTable.finalY + 10;
        }

        // 04. Rincian Penjualan Produk Digital
        if (nextY > 235) { doc.addPage(); nextY = 18; }
        drawPdfSectionHeading(doc, '04', 'Rincian Penjualan Produk Digital', nextY);

        if (digitalRows.length === 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.setTextColor(...mutedSlate);
            doc.text('Tidak ada penjualan produk digital pada bulan ini.', 14, nextY + 6);
            nextY += 12;
        } else {
            const digNominal = digitalRows.reduce((s, d) => s + d.nominal, 0);
            const digModal = digitalRows.reduce((s, d) => s + d.harga_modal, 0);
            const digJual = digitalRows.reduce((s, d) => s + d.harga_jual, 0);
            const digProfit = digitalRows.reduce((s, d) => s + d.keuntungan, 0);

            doc.autoTable({
                startY: nextY + 3.5,
                head: [['Tanggal', 'ID', 'Jenis', 'Tujuan', 'Nominal', 'Modal', 'Jual', 'Untung']],
                body: digitalRows.map((d) => [
                    formatDateShort(d.tanggal),
                    digitalCode(d.id),
                    digitalTypeLabel(d.jenis_produk),
                    d.tujuan || '-',
                    formatRpRound(d.nominal),
                    formatRpRound(d.harga_modal),
                    formatRpRound(d.harga_jual),
                    formatRpRound(d.keuntungan)
                ]),
                foot: [[
                    `Total (${digitalRows.length} tx)`,
                    '', '', '',
                    formatRpRound(digNominal),
                    formatRpRound(digModal),
                    formatRpRound(digJual),
                    formatRpRound(digProfit)
                ]],
                showFoot: 'lastPage',
                theme: 'grid',
                headStyles: { fillColor: surfaceLow, textColor: mutedSlate, fontSize: 7.5, fontStyle: 'bold', cellPadding: 2.2 },
                footStyles: { fillColor: surfaceLow, textColor: inkDark, fontStyle: 'bold', fontSize: 7.5, cellPadding: 2.2 },
                alternateRowStyles: { fillColor: surfaceAlt },
                styles: { fontSize: 7.5, textColor: inkDark, lineColor: lineBorder, lineWidth: 0.2, cellPadding: 2 },
                columnStyles: {
                    1: { textColor: mutedSlate },
                    4: { halign: 'right' },
                    5: { halign: 'right' },
                    6: { halign: 'right', fontStyle: 'bold' },
                    7: { halign: 'right', textColor: primaryBlue, fontStyle: 'bold' }
                },
                margin: { left: 14, right: 14, bottom: 16 }
            });
            nextY = doc.lastAutoTable.finalY + 10;
        }

        // 05. Rincian Barang Pembelian
        if (nextY > 235) { doc.addPage(); nextY = 18; }
        drawPdfSectionHeading(doc, '05', 'Rincian Barang Pembelian', nextY);

        if (purchaseItems.length === 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.setTextColor(...mutedSlate);
            doc.text('Tidak ada pembelian barang pada bulan ini.', 14, nextY + 6);
        } else {
            const purchaseQty = purchaseItems.reduce((s, i) => s + i.jumlah, 0);
            const purchaseSub = purchaseItems.reduce((s, i) => s + i.subtotal, 0);

            doc.autoTable({
                startY: nextY + 3.5,
                head: [['Tanggal', 'ID', 'Produk', 'Merek', 'Qty', 'Harga Beli', 'Subtotal']],
                body: purchaseItems.map((i) => [
                    formatDateShort(i.tanggal),
                    txCode(i.transaction_id),
                    i.nama_produk,
                    i.merek,
                    String(i.jumlah),
                    formatRpRound(i.harga_satuan),
                    formatRpRound(i.subtotal)
                ]),
                foot: [['Total Pembelian Stok', '', '', '', String(purchaseQty), '', formatRpRound(purchaseSub)]],
                showFoot: 'lastPage',
                theme: 'grid',
                headStyles: { fillColor: surfaceLow, textColor: mutedSlate, fontSize: 7.5, fontStyle: 'bold', cellPadding: 2.2 },
                footStyles: { fillColor: surfaceLow, textColor: inkDark, fontStyle: 'bold', fontSize: 7.5, cellPadding: 2.2 },
                alternateRowStyles: { fillColor: surfaceAlt },
                styles: { fontSize: 7.5, textColor: inkDark, lineColor: lineBorder, lineWidth: 0.2, cellPadding: 2 },
                columnStyles: {
                    1: { textColor: mutedSlate },
                    4: { halign: 'right' },
                    5: { halign: 'right' },
                    6: { halign: 'right', fontStyle: 'bold' }
                },
                margin: { left: 14, right: 14, bottom: 16 }
            });
        }

        // Footer nomor halaman
        const pageCount = doc.internal.getNumberOfPages();
        const pageH = doc.internal.pageSize.getHeight();
        for (let p = 1; p <= pageCount; p++) {
            doc.setPage(p);
            doc.setDrawColor(...lineBorder);
            doc.setLineWidth(0.25);
            doc.line(14, pageH - 12, pageW - 14, pageH - 12);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(...mutedSlate);
            doc.text(`Toko VS Jaya | Laporan Keuangan ${periodLabel}`, 14, pageH - 7.5);
            doc.text(`Halaman ${p} dari ${pageCount}`, pageW - 14, pageH - 7.5, { align: 'right' });
        }

        doc.save(`Laporan-Keuangan-Toko-VS-Jaya-${month}.pdf`);
        showToast(`Laporan PDF ${periodLabel} berhasil diunduh.`, { type: 'success' });
    } catch (err) {
        console.error('PDF Export Error:', err);
        showToast(`Gagal membuat PDF: ${err.message}`, { type: 'error' });
    } finally {
        btn.innerHTML = prevHtml;
        btn.disabled = !currentReport;
    }
}

async function loadLowStock() {
    showLoadingOnce('low');
    const countBadge = $('low-stock-count');
    try {
        const data = await fetchJson('/api/items/lowstock');
        loaded.low = true;
        if (countBadge) {
            countBadge.textContent = String(data.length);
            countBadge.hidden = data.length === 0;
        }
        if (data.length === 0) {
            $('low-cards').innerHTML = '';
            $('low-stock-body').innerHTML = '';
            setListState('low', 'empty', {
                title: 'Stok semua barang aman',
                message: 'Tidak ada barang dengan sisa 3 atau kurang.',
                actionLabel: 'Lihat Stok Barang',
                onAction: () => goTo('items')
            });
            return;
        }
        $('low-cards').innerHTML = data.map((item) => {
            const meta = [item.merek && item.merek !== '-' ? item.merek : 'Tanpa merek', formatRp(item.harga_dasar)].join(' · ');
            return `
            <li class="card card-low">
                <div class="item-title">
                    <p class="item-name">${esc(item.nama_produk)}</p>
                    <p class="meta tnum">${esc(meta)}</p>
                </div>
                <div class="card-low-right">
                    <strong class="tnum">${esc(item.stok)}</strong>
                    ${statusBadge(item.stok)}
                </div>
            </li>`;
        }).join('');
        $('low-stock-body').innerHTML = data.map((item) => `
            <tr>
                <td><strong>${esc(item.nama_produk)}</strong></td>
                <td class="meta">${esc(item.merek || '-')}</td>
                <td class="num">${formatRp(item.harga_dasar)}</td>
                <td class="num"><div class="cell-stock"><strong>${esc(item.stok)}</strong> ${statusBadge(item.stok)}</div></td>
            </tr>`).join('');
        setListState('low', 'ready');
    } catch (e) {
        console.error('Low stock error:', e);
        if (countBadge) countBadge.hidden = true;
        setListState('low', 'error', {
            title: 'Daftar stok menipis gagal dimuat',
            message: e.message,
            actionLabel: 'Coba lagi',
            onAction: loadLowStock
        });
    }
}

// ---------------------------------------------------------------------------
// Stok Barang
// ---------------------------------------------------------------------------
async function loadItems() {
    showLoadingOnce('items');
    try {
        items = await fetchJson('/api/items');
        loaded.items = true;
        updateCategoryControls();
        applyItemFilters();
    } catch (e) {
        console.error(e);
        items = [];
        setListState('items', 'error', {
            title: 'Barang gagal dimuat',
            message: `${e.message}. Periksa koneksi, atau pastikan DATABASE_URL sudah diatur di server.`,
            actionLabel: 'Coba lagi',
            onAction: loadItems
        });
    }
}

function getCategories() {
    const fromDb = items.map((i) => i.jenis_produk);
    return [...new Set([...DEFAULT_CATEGORIES, ...fromDb])].filter(Boolean);
}

function updateCategoryControls() {
    const cats = getCategories();

    // Chip filter
    const row = $('category-chips');
    row.innerHTML = '';
    ['', ...cats].forEach((cat) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.dataset.category = cat;
        chip.textContent = cat || 'Semua';
        chip.setAttribute('aria-pressed', String(filters.category === cat));
        row.append(chip);
    });

    // Select di form barang
    const formSelect = $('item-kategori');
    const current = formSelect.value;
    formSelect.innerHTML = cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (current && cats.includes(current)) formSelect.value = current;
}

function applyItemFilters() {
    let list = [...items];
    if (filters.category) list = list.filter((i) => i.jenis_produk === filters.category);
    if (filters.query) {
        const q = filters.query.toLowerCase();
        list = list.filter((i) => String(i.nama_produk).toLowerCase().includes(q));
    }
    if (filters.sort === 'stock-asc') list.sort((a, b) => a.stok - b.stok);
    else if (filters.sort === 'stock-desc') list.sort((a, b) => b.stok - a.stok);
    else list.sort((a, b) => b.id - a.id);

    document.querySelectorAll('#category-chips .chip').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(chip.dataset.category === filters.category));
    });
    renderItems(list);
}

function resetItemFilters() {
    filters.query = '';
    filters.category = '';
    filters.sort = 'newest';
    $('global-search').value = '';
    $('sort-items').value = 'newest';
    applyItemFilters();
}

function itemThumb(item) {
    if (item.image_url) {
        return `<img class="thumb" src="${esc(item.image_url)}" alt="" width="44" height="44" loading="lazy" decoding="async">`;
    }
    return `<span class="avatar" aria-hidden="true">${esc(initials(item.nama_produk))}</span>`;
}

function itemActions(item) {
    const name = esc(item.nama_produk);
    return `<div class="actions">
        <button type="button" class="btn btn-icon" data-action="edit-item" data-id="${item.id}" aria-label="Edit ${name}" title="Edit">${ICONS.edit}</button>
        <button type="button" class="btn btn-icon" data-action="history-item" data-id="${item.id}" aria-label="Histori pembelian ${name}" title="Histori pembelian">${ICONS.history}</button>
        <button type="button" class="btn btn-icon is-danger" data-action="delete-item" data-id="${item.id}" aria-label="Hapus ${name}" title="Hapus">${ICONS.trash}</button>
    </div>`;
}

function renderItems(data) {
    const cards = $('items-cards');
    const body = $('items-table-body');
    const filtered = Boolean(filters.query || filters.category);

    $('btn-reset-filter').hidden = !filtered;
    let summary = `${data.length} barang`;
    if (filters.query) summary += ` untuk "${filters.query}"`;
    if (filters.category) summary += ` di jenis ${filters.category}`;
    $('items-summary').textContent = summary;

    if (data.length === 0) {
        cards.innerHTML = '';
        body.innerHTML = '';
        if (items.length === 0) {
            setListState('items', 'empty', {
                title: 'Belum ada barang',
                message: 'Tambahkan barang pertama atau import dari file Excel/CSV.',
                actionLabel: 'Tambah Barang',
                onAction: openAddItem
            });
        } else {
            setListState('items', 'empty', {
                title: filters.query ? 'Produk dengan kata kunci tersebut tidak ditemukan' : 'Tidak ada barang pada jenis ini',
                message: 'Ubah kata kunci atau jenis produk untuk melihat barang lain.',
                actionLabel: 'Reset Filter',
                onAction: resetItemFilters
            });
        }
        return;
    }

    cards.innerHTML = data.map((item) => {
        const meta = [item.jenis_produk, item.merek && item.merek !== '-' ? item.merek : ''].filter(Boolean).join(' · ');
        return `
        <li class="card">
            <div class="item-top">
                <div class="item-identity">
                    ${itemThumb(item)}
                    <div class="item-title">
                        <p class="item-name">${esc(item.nama_produk)}</p>
                        <p class="meta">${esc(meta)}</p>
                    </div>
                </div>
                ${statusBadge(item.stok)}
            </div>
            <dl class="card-metrics-strip">
                <div><dt>Stok</dt><dd>${esc(item.stok)}</dd></div>
                <div><dt>Dasar</dt><dd>${formatRp(item.harga_dasar)}</dd></div>
                <div><dt>Jual</dt><dd class="is-accent">${formatRp(item.harga_jual)}</dd></div>
            </dl>
            <div class="item-bottom">
                <span class="meta">Kelola produk</span>
                ${itemActions(item)}
            </div>
        </li>`;
    }).join('');

    body.innerHTML = data.map((item) => `
        <tr>
            <td><div class="cell-product">${itemThumb(item)}<strong>${esc(item.nama_produk)}</strong></div></td>
            <td class="meta">${esc(item.jenis_produk)}</td>
            <td class="meta">${esc(item.merek || '-')}</td>
            <td class="num"><div class="cell-stock"><strong>${esc(item.stok)}</strong> ${statusBadge(item.stok)}</div></td>
            <td class="num">${formatRp(item.harga_dasar)}</td>
            <td class="num"><strong>${formatRp(item.harga_jual)}</strong></td>
            <td class="num">${itemActions(item)}</td>
        </tr>`).join('');

    updateMobileHeaderMeta();
    setListState('items', 'ready');
}

function updateItemMarginPreview() {
    const beli = parseInt($('item-harga-beli').value, 10) || 0;
    const jual = parseInt($('item-harga-jual').value, 10) || 0;
    const margin = jual - beli;
    const box = $('item-margin-box');
    const out = $('item-margin-preview');
    if (!box || !out) return;
    out.textContent = margin > 0 ? `+ ${formatRp(margin)}` : formatRp(margin);
    box.classList.toggle('is-loss', margin < 0);
}

function setCustomCategory(on) {
    customCategory = on;
    const select = $('item-kategori');
    const input = $('item-kategori-baru');
    select.hidden = on;
    input.hidden = !on;
    select.required = !on;
    input.required = on;
    $('btn-toggle-kategori').textContent = on ? 'Pakai Daftar' : 'Kategori Baru';
    if (on) input.focus();
}

function openAddItem() {
    $('item-form').reset();
    $('item-id').value = '';
    $('item-modal').dataset.specs = '{}';
    const imgName = $('item-image-name');
    if (imgName) imgName.textContent = 'Pilih foto produk';
    if (customCategory) setCustomCategory(false);
    $('item-kategori').dispatchEvent(new Event('change'));
    updateItemMarginPreview();
    $('item-modal-title').textContent = 'Tambah Barang Baru';
    openModal('item-modal');
}

function editItem(item) {
    $('item-form').reset();
    if (customCategory) setCustomCategory(false);
    $('item-id').value = item.id;
    $('item-nama').value = item.nama_produk;
    $('item-kategori').value = item.jenis_produk;
    $('item-merk').value = item.merek || '';
    $('item-harga-beli').value = item.harga_dasar;
    $('item-harga-jual').value = item.harga_jual;
    $('item-stok').value = item.stok;
    $('item-modal').dataset.specs = item.spesifikasi || '{}';
    const imgName = $('item-image-name');
    if (imgName) imgName.textContent = item.image_url ? 'Ganti foto produk' : 'Pilih foto produk';
    $('item-kategori').dispatchEvent(new Event('change'));
    updateItemMarginPreview();
    $('item-modal-title').textContent = 'Edit Barang';
    openModal('item-modal');
}

async function deleteItem(item) {
    const ok = await confirmDialog({
        title: 'Hapus barang?',
        message: `"${item.nama_produk}" akan dihapus beserta rincian transaksinya. Tindakan ini tidak bisa dibatalkan.`,
        confirmLabel: 'Hapus',
        danger: true
    });
    if (!ok) return;
    try {
        await fetchJson(`/api/items/${item.id}`, { method: 'DELETE' });
        showToast('Barang dihapus.', { type: 'success' });
        loadItems();
        loadDashboard();
    } catch (e) {
        console.error(e);
        showToast(`Gagal menghapus barang: ${e.message}`, { type: 'error', actionLabel: 'Coba lagi', onAction: () => deleteItem(item) });
    }
}

async function openItemHistory(item) {
    $('item-history-title').textContent = `Histori Harga Dasar: ${item.nama_produk}`;
    const tbody = $('item-history-body');
    tbody.innerHTML = '<tr><td colspan="3">Memuat histori...</td></tr>';
    openModal('item-history-modal');
    try {
        const history = await fetchJson(`/api/items/${item.id}/history`);
        if (history.length === 0) {
            tbody.innerHTML = '<tr><td colspan="3">Belum ada histori pembelian untuk barang ini.</td></tr>';
            return;
        }
        tbody.innerHTML = history.map((h) => `
            <tr>
                <td>${esc(formatDate(h.tanggal))}</td>
                <td class="num">${esc(h.jumlah)}</td>
                <td class="num">${formatRp(h.harga_beli)}</td>
            </tr>`).join('');
    } catch (e) {
        console.error(e);
        tbody.innerHTML = `<tr><td colspan="3">Histori gagal dimuat: ${esc(e.message)}</td></tr>`;
    }
}

function buildDynamicForm(kategori, existingData = {}) {
    const container = $('dynamic-specs-fields');
    const legend = $('dynamic-specs-legend');
    if (legend) legend.textContent = kategori ? `Spesifikasi Tambahan (${kategori})` : 'Spesifikasi Tambahan';
    const fields = specTemplates[kategori] || [];
    container.innerHTML = '';

    if (fields.length === 0 && Object.keys(existingData).length === 0) {
        container.innerHTML = '<p class="meta">Tidak ada spesifikasi khusus untuk jenis ini.</p>';
        return;
    }

    const allKeys = [...new Set([...fields, ...Object.keys(existingData)])];
    allKeys.forEach((field, idx) => {
        const group = document.createElement('div');
        group.className = 'field';
        const label = document.createElement('label');
        label.htmlFor = `spec-${idx}`;
        label.textContent = field;
        const input = document.createElement('input');
        input.type = 'text';
        input.id = `spec-${idx}`;
        input.className = 'dynamic-spec-input';
        input.dataset.key = field;
        input.value = existingData[field] || '';
        input.placeholder = 'Opsional';
        group.append(label, input);
        container.append(group);
    });
}

// Kompres gambar sebelum upload (menghindari batas payload Vercel)
async function compressImage(file, maxWidth = 800, maxHeight = 800, quality = 0.7) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onload = () => {
                let width = img.width;
                let height = img.height;
                if (width > height) {
                    if (width > maxWidth) {
                        height *= maxWidth / width;
                        width = maxWidth;
                    }
                } else if (height > maxHeight) {
                    width *= maxHeight / height;
                    height = maxHeight;
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                canvas.getContext('2d').drawImage(img, 0, 0, width, height);
                canvas.toBlob((blob) => {
                    resolve(new File([blob], file.name, {
                        type: file.type || 'image/jpeg',
                        lastModified: Date.now()
                    }));
                }, file.type || 'image/jpeg', quality);
            };
            img.onerror = (error) => reject(error);
        };
        reader.onerror = (error) => reject(error);
    });
}

async function submitItemForm(e) {
    e.preventDefault();
    const btnSubmit = e.target.querySelector('button[type="submit"]');
    const originalText = btnSubmit.textContent;
    btnSubmit.textContent = 'Menyimpan...';
    btnSubmit.disabled = true;

    const catVal = customCategory ? $('item-kategori-baru').value.trim() : $('item-kategori').value;
    const validStok = Math.max(0, parseInt($('item-stok').value) || 0);
    const id = $('item-id').value;

    const formData = new FormData();
    formData.append('nama_produk', $('item-nama').value);
    formData.append('jenis_produk', catVal);
    formData.append('merek', $('item-merk').value);
    formData.append('harga_dasar', $('item-harga-beli').value);
    formData.append('harga_jual', $('item-harga-jual').value);
    formData.append('stok', validStok);

    const specs = {};
    document.querySelectorAll('.dynamic-spec-input').forEach((input) => {
        if (input.value.trim() !== '') specs[input.dataset.key] = input.value.trim();
    });
    formData.append('spesifikasi', JSON.stringify(specs));

    const fileInput = $('item-image');
    if (fileInput.files.length > 0) {
        try {
            formData.append('image', await compressImage(fileInput.files[0]));
        } catch (err) {
            console.error('Gagal kompresi, menggunakan file asli', err);
            formData.append('image', fileInput.files[0]);
        }
    }

    const url = id ? `/api/items/${id}` : '/api/items';
    const method = id ? 'PUT' : 'POST';

    try {
        const res = await fetch(url, { method, body: formData });
        if (res.ok) {
            closeModal('item-modal');
            loadItems();
            loadDashboard();
            showToast('Barang berhasil disimpan.', { type: 'success' });
        } else {
            showToast('Gagal menyimpan barang.', { type: 'error' });
        }
    } catch (err) {
        console.error(err);
        showToast('Kesalahan jaringan: koneksi bermasalah atau file foto terlalu besar.', { type: 'error' });
    } finally {
        btnSubmit.textContent = originalText;
        btnSubmit.disabled = false;
    }
}

function handleImportFile(e) {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;

    if (typeof XLSX === 'undefined') {
        showToast('Pustaka import belum termuat. Periksa koneksi internet lalu muat ulang halaman.', { type: 'error' });
        input.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = async (ev) => {
        try {
            const data = new Uint8Array(ev.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];

            // Deteksi header: lewati baris kosong di atas
            const jsonRaw = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
            let startRow = 0;
            for (let i = 0; i < jsonRaw.length; i++) {
                const rowStr = jsonRaw[i].join('').toLowerCase();
                if (rowStr.includes('nama') || rowStr.includes('produk') || rowStr.includes('merek')) {
                    startRow = i;
                    break;
                }
            }
            if (worksheet['!ref']) {
                const range = XLSX.utils.decode_range(worksheet['!ref']);
                if (startRow > 0 && startRow <= range.e.r) {
                    range.s.r = startRow;
                    worksheet['!ref'] = XLSX.utils.encode_range(range);
                }
            }

            const rows = XLSX.utils.sheet_to_json(worksheet);
            if (rows.length === 0) {
                showToast('File kosong atau formatnya salah.', { type: 'error' });
                return;
            }

            const ok = await confirmDialog({
                title: 'Import barang?',
                message: `Ditemukan ${rows.length} baris data. Lanjutkan mengimpor?`,
                confirmLabel: 'Import'
            });
            if (!ok) return;

            const result = await fetchJson('/api/items/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(rows)
            });
            if (result.success) {
                showToast(`Berhasil mengimpor ${result.count} barang.`, { type: 'success' });
                loadItems();
                loadDashboard();
            } else {
                showToast('Gagal mengimpor data.', { type: 'error' });
            }
        } catch (err) {
            console.error(err);
            showToast(`Gagal mengimpor data: ${err.message}`, { type: 'error' });
        } finally {
            input.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
}

// ---------------------------------------------------------------------------
// Transaksi: histori
// ---------------------------------------------------------------------------
async function loadTransactions(start = '', end = '') {
    showLoadingOnce('tx');
    try {
        let url = '/api/transactions';
        if (start && end) url += `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
        transactions = await fetchJson(url);
        loaded.tx = true;
        renderTransactions(transactions);
    } catch (e) {
        console.error('Tx Error:', e);
        transactions = [];
        setListState('tx', 'error', {
            title: 'Histori transaksi gagal dimuat',
            message: e.message,
            actionLabel: 'Coba lagi',
            onAction: () => loadTransactions(start, end)
        });
    }
}

function txActions(tx) {
    const code = txCode(tx.id);
    return `<div class="actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="tx-detail" data-id="${tx.id}" aria-label="Detail transaksi ${code}">Detail</button>
        <button type="button" class="btn btn-danger-outline btn-sm" data-action="tx-cancel" data-id="${tx.id}" aria-label="Batalkan transaksi ${code}">Batalkan</button>
    </div>`;
}

function renderTransactions(data) {
    if (data.length === 0) {
        $('tx-cards').innerHTML = '';
        $('transactions-table-body').innerHTML = '';
        setListState('tx', 'empty', {
            title: 'Belum ada transaksi pada rentang tanggal ini',
            message: 'Ubah rentang tanggal, atau catat penjualan baru.',
            actionLabel: 'Catat Penjualan',
            onAction: () => openTxModal('PENJUALAN')
        });
        return;
    }

    $('tx-cards').innerHTML = data.map((tx) => `
        <li class="card">
            <div class="tx-card-head">
                <div class="tx-card-id">
                    <span class="item-name tnum">${txCode(tx.id)}</span>
                    ${typeBadge(tx.tipe_transaksi)}
                </div>
                <span class="meta tnum">${esc(formatDateShort(tx.tanggal))}</span>
            </div>
            <div class="item-bottom">
                <p class="tx-amount">${formatRp(tx.total_transaksi)}</p>
                ${txActions(tx)}
            </div>
        </li>`).join('');

    $('transactions-table-body').innerHTML = data.map((tx) => `
        <tr>
            <td class="tnum"><strong>${txCode(tx.id)}</strong></td>
            <td class="meta tnum">${esc(formatDateShort(tx.tanggal))}</td>
            <td>${typeBadge(tx.tipe_transaksi)}</td>
            <td class="num"><strong>${formatRp(tx.total_transaksi)}</strong></td>
            <td class="num">${txActions(tx)}</td>
        </tr>`).join('');

    setListState('tx', 'ready');
}

async function openTxDetail(txId) {
    $('tx-detail-title').textContent = `Detail Transaksi ${txCode(txId)}`;
    const tbody = $('tx-detail-body');
    tbody.innerHTML = '<tr><td colspan="5">Memuat rincian...</td></tr>';
    openModal('tx-detail-modal');
    try {
        const details = await fetchJson(`/api/transactions/${txId}`);
        if (details.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5">Tidak ada rincian untuk transaksi ini.</td></tr>';
            return;
        }
        tbody.innerHTML = details.map((d) => `
            <tr>
                <td>${esc(d.nama_produk)}</td>
                <td>${esc(d.merek || '-')}</td>
                <td class="num">${esc(d.jumlah)}</td>
                <td class="num">${formatRp(d.harga_satuan)}</td>
                <td class="num ${d.keuntungan > 0 ? 'kpi-profit' : ''}">${formatRp(d.keuntungan)}</td>
            </tr>`).join('');
    } catch (e) {
        console.error(e);
        tbody.innerHTML = `<tr><td colspan="5">Rincian gagal dimuat: ${esc(e.message)}</td></tr>`;
    }
}

async function deleteTransaction(id) {
    const ok = await confirmDialog({
        title: `Batalkan transaksi ${txCode(id)}?`,
        message: 'Stok barang akan otomatis dikembalikan ke status semula.',
        confirmLabel: 'Batalkan Transaksi',
        danger: true
    });
    if (!ok) return;

    try {
        await fetchJson(`/api/transactions/${id}`, { method: 'DELETE' });
        showToast('Transaksi dibatalkan dan stok telah disesuaikan.', { type: 'success' });
        const start = $('txlist-start').value;
        const end = $('txlist-end').value;
        loadTransactions(start, end);
        loadDashboard(start, end);
        loadItems();
    } catch (e) {
        console.error(e);
        showToast(`Gagal membatalkan transaksi: ${e.message}`, { type: 'error', actionLabel: 'Coba lagi', onAction: () => deleteTransaction(id) });
    }
}

// ---------------------------------------------------------------------------
// Transaksi: kasir dan restock
// ---------------------------------------------------------------------------
function promptQuickRestock(item, requestedQty = 1) {
    pendingRestockItem = item;
    $('restock-prompt-item-name').textContent = `${brandPrefix(item)}${item.nama_produk}`;

    let info;
    if (item.stok < 0) {
        info = `Stok saat ini negatif (${item.stok}). Restock minimal ${Math.abs(item.stok) + requestedQty} unit agar stok kembali normal.`;
    } else if (item.stok === 0) {
        info = 'Stok saat ini habis (0).';
    } else {
        info = `Stok tersisa ${item.stok} unit (diminta ${requestedQty} unit).`;
    }
    $('restock-prompt-stock-info').textContent = info;
    openModal('restock-prompt-modal');
}

function resetTxSearch() {
    $('tx-item-search').value = '';
    const countEl = $('tx-search-count');
    if (countEl) countEl.textContent = '';
    $('tx-search-results').innerHTML = '<li class="result-hint">Ketik minimal 2 huruf untuk mencari barang.</li>';
}

function openTxModal(type, prefilledItem = null) {
    txCart = [];
    $('tx-type').value = type;

    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    $('tx-date').value = now.toISOString().slice(0, 16);

    $('tx-modal-title').textContent = type === 'PENJUALAN' ? 'Catat Penjualan' : 'Restock / Beli Barang';
    const sub = $('tx-modal-subtitle');
    if (sub) {
        sub.textContent = type === 'PENJUALAN'
            ? 'Cari barang lalu masukkan ke keranjang'
            : 'Cari barang untuk restock dan perbarui harga beli';
    }
    resetTxSearch();

    if (prefilledItem) {
        const suggestedQty = prefilledItem.stok < 0 ? (Math.abs(prefilledItem.stok) + 1) : 1;
        txCart.push({
            id: prefilledItem.id,
            nama_produk: brandPrefix(prefilledItem) + prefilledItem.nama_produk,
            harga_dasar: prefilledItem.harga_dasar,
            harga_jual: prefilledItem.harga_jual,
            harga_input: type === 'PENJUALAN' ? prefilledItem.harga_jual : prefilledItem.harga_dasar,
            qty: suggestedQty,
            original: prefilledItem
        });
    }

    renderCart();
    openModal('tx-modal');
}

function renderTxSearchResults(results) {
    const container = $('tx-search-results');
    const countEl = $('tx-search-count');
    const tipe = $('tx-type').value;

    if (countEl) countEl.textContent = `${results.length} cocok`;

    if (results.length === 0) {
        container.innerHTML = '<li class="result-hint">Tidak ada barang yang cocok.</li>';
        return;
    }

    container.innerHTML = results.map((item) => {
        const unavailable = item.stok <= 0;
        const s = stockStatus(item.stok);
        const name = esc(brandPrefix(item) + item.nama_produk);
        const stockPill = `<span class="badge badge-${s.key} tnum">Stok ${esc(item.stok)}</span>`;
        const priceLabel = tipe === 'PENJUALAN'
            ? `Jual ${formatRp(item.harga_jual)}`
            : `Beli ${formatRp(item.harga_dasar)}`;
        const action = (tipe === 'PENJUALAN' && unavailable)
            ? `<button type="button" class="btn btn-danger-outline btn-sm" data-action="restock-item" data-id="${item.id}" aria-label="Restock ${name}">Restock</button>`
            : `<button type="button" class="btn btn-primary btn-sm" data-action="add-cart" data-id="${item.id}" aria-label="Tambah ${name} ke keranjang">Tambah</button>`;
        return `
        <li class="result">
            <div class="result-info">
                <strong>${name}</strong>
                <div class="result-meta-row">
                    ${stockPill}
                    <span class="meta tnum">${priceLabel}</span>
                </div>
            </div>
            ${action}
        </li>`;
    }).join('');
}

function addToCart(id) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const tipe = $('tx-type').value;
    const existing = txCart.find((c) => c.id === id);

    if (tipe === 'PENJUALAN') {
        if (item.stok <= 0) {
            promptQuickRestock(item, 1);
            return;
        }
        if (existing && (existing.qty + 1 > item.stok)) {
            promptQuickRestock(item, existing.qty + 1);
            return;
        }
    }

    if (existing) {
        existing.qty++;
    } else {
        txCart.push({
            id: item.id,
            nama_produk: brandPrefix(item) + item.nama_produk,
            harga_dasar: item.harga_dasar,
            harga_jual: item.harga_jual,
            harga_input: tipe === 'PENJUALAN' ? item.harga_jual : item.harga_dasar,
            qty: 1,
            original: item
        });
    }
    renderCart();
}

function updateQty(id, qty) {
    const item = txCart.find((c) => c.id === id);
    if (!item) return;
    const tipe = $('tx-type').value;
    let parsed = parseInt(qty);
    if (isNaN(parsed) || parsed < 1) parsed = 1;

    if (tipe === 'PENJUALAN' && parsed > item.original.stok) {
        promptQuickRestock(item.original, parsed);
        item.qty = Math.max(1, item.original.stok);
        renderCart();
        return;
    }
    item.qty = parsed;
    renderCart();
}

function updatePrice(id, price) {
    const item = txCart.find((c) => c.id === id);
    if (item) {
        item.harga_input = Math.max(0, parseInt(price) || 0);
        renderCart();
    }
}

function removeFromCart(id) {
    txCart = txCart.filter((c) => c.id !== id);
    renderCart();
}

function renderCart() {
    const list = $('tx-cart-body');
    const countBadge = $('tx-cart-count');
    const tipe = $('tx-type').value;
    let total = 0;

    if (countBadge) countBadge.textContent = `${txCart.length} item`;

    if (txCart.length === 0) {
        list.innerHTML = '<li class="result-hint">Keranjang masih kosong. Cari barang lalu tekan Tambah.</li>';
        $('tx-total').textContent = formatRp(0);
        return;
    }

    list.innerHTML = txCart.map((item) => {
        const subtotal = item.harga_input * item.qty;
        total += subtotal;

        const lowStock = tipe === 'PENJUALAN' && item.original
            && (item.original.stok <= 0 || item.qty > item.original.stok);
        const warning = lowStock ? `<p class="is-stock-warning">Sisa stok: ${esc(item.original.stok)}</p>` : '';
        const maxAttr = tipe === 'PENJUALAN' ? `max="${Math.max(1, item.original.stok)}"` : '';
        const name = esc(item.nama_produk);

        return `
        <li class="cart-item">
            <div class="cart-item-head">
                <div class="cart-item-title">
                    <strong>${name}</strong>
                    <p class="meta tnum">Beli ${formatRp(item.harga_dasar)} · Jual ${formatRp(item.harga_jual)}${item.original ? ` · Stok ${esc(item.original.stok)}` : ''}</p>
                    ${warning}
                </div>
                <button type="button" class="btn btn-icon is-danger" data-action="remove-cart" data-id="${item.id}" aria-label="Hapus ${name} dari keranjang" title="Hapus dari keranjang">${ICONS.trash}</button>
            </div>
            <div class="cart-controls">
                <div class="field">
                    <label for="cart-price-${item.id}">${tipe === 'PENJUALAN' ? 'Harga Jual' : 'Harga Beli'}</label>
                    <input type="number" id="cart-price-${item.id}" min="0" inputmode="numeric" value="${item.harga_input}" data-cart-price="${item.id}">
                </div>
                <div class="field">
                    <label for="cart-qty-${item.id}">Jumlah</label>
                    <div class="stepper">
                        <button type="button" class="stepper-btn" data-action="dec-cart" data-id="${item.id}" aria-label="Kurangi jumlah ${name}">-</button>
                        <input type="number" class="stepper-input tnum" id="cart-qty-${item.id}" min="1" ${maxAttr} inputmode="numeric" value="${item.qty}" data-cart-qty="${item.id}">
                        <button type="button" class="stepper-btn" data-action="inc-cart" data-id="${item.id}" aria-label="Tambah jumlah ${name}">+</button>
                    </div>
                </div>
            </div>
            <div class="cart-sub"><span>Subtotal</span><strong>${formatRp(subtotal)}</strong></div>
        </li>`;
    }).join('');

    $('tx-total').textContent = formatRp(total);
}

async function submitTransaction(e) {
    if (txCart.length === 0) {
        showToast('Keranjang transaksi masih kosong. Cari dan tambahkan barang terlebih dahulu.', { type: 'error' });
        return;
    }

    const tipe = $('tx-type').value;

    // Validasi stok sisi kasir sebelum dikirim
    if (tipe === 'PENJUALAN') {
        for (const item of txCart) {
            if (item.original && (item.original.stok <= 0 || item.qty > item.original.stok)) {
                promptQuickRestock(item.original, item.qty);
                return;
            }
        }
    }

    const btnSubmit = e.currentTarget;
    const originalText = btnSubmit.textContent;
    btnSubmit.textContent = 'Memproses...';
    btnSubmit.disabled = true;

    const total = txCart.reduce((sum, item) => sum + (item.qty * item.harga_input), 0);
    const payload = {
        tipe_transaksi: tipe,
        total_transaksi: total,
        tanggal: $('tx-date').value,
        items: txCart.map((i) => ({
            item_id: i.id,
            jumlah: i.qty,
            harga_satuan: i.harga_input,
            harga_dasar_saat_ini: i.original.harga_dasar
        }))
    };

    try {
        const res = await fetch('/api/transactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (res.ok && data.success) {
            closeModal('tx-modal');
            submitTxFilter();
            loadDashboard();
            loadItems();
            showToast('Transaksi berhasil disimpan.', { type: 'success' });
        } else if (data.item_id && items.find((i) => i.id === data.item_id)) {
            promptQuickRestock(items.find((i) => i.id === data.item_id), data.jumlah_diminta || 1);
        } else {
            showToast(`Gagal menyimpan transaksi: ${data.error || 'Terjadi kesalahan sistem'}`, { type: 'error' });
        }
    } catch (err) {
        console.error(err);
        showToast('Kesalahan jaringan saat memproses transaksi.', { type: 'error' });
    } finally {
        btnSubmit.textContent = originalText;
        btnSubmit.disabled = false;
    }
}

function submitTxFilter() {
    const start = $('txlist-start').value;
    const end = $('txlist-end').value;
    if (start && end && start > end) {
        showToast('Tanggal awal tidak boleh lebih besar dari tanggal akhir.', { type: 'error' });
        return;
    }
    loadTransactions(start, end);
}

// ---------------------------------------------------------------------------
// Produk Digital (Token Listrik, Pulsa, DANA)
// ---------------------------------------------------------------------------
async function loadDigitalSales(start = '', end = '') {
    showLoadingOnce('digital');
    const periodEl = $('digital-period-meta');
    if (periodEl) periodEl.textContent = formatPeriodMeta(start, end);
    try {
        let url = '/api/digital-sales';
        if (start && end) url += `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
        digitalSales = await fetchJson(url);
        loaded.digital = true;
        renderDigitalSales();
    } catch (e) {
        console.error('Digital Sales Error:', e);
        digitalSales = [];
        $('digital-total-sales').textContent = formatRp(0);
        $('digital-total-profit').textContent = formatRp(0);
        $('digital-total-count').textContent = '0';
        setListState('digital', 'error', {
            title: 'Histori produk digital gagal dimuat',
            message: e.message,
            actionLabel: 'Coba lagi',
            onAction: () => loadDigitalSales(start, end)
        });
    }
}

function digitalActions(d) {
    const code = digitalCode(d.id);
    const label = `${digitalTypeLabel(d.jenis_produk)} ${code}`;
    return `<div class="actions">
        <button type="button" class="btn btn-icon" data-action="edit-digital" data-id="${d.id}" aria-label="Edit ${esc(label)}" title="Edit">${ICONS.edit}</button>
        <button type="button" class="btn btn-icon is-danger" data-action="delete-digital" data-id="${d.id}" aria-label="Hapus ${esc(label)}" title="Hapus">${ICONS.trash}</button>
    </div>`;
}

function renderDigitalSales() {
    document.querySelectorAll('#digital-type-chips .chip').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(chip.dataset.digitalType === digitalFilters.jenis));
    });

    let list = digitalFilters.jenis
        ? digitalSales.filter((d) => d.jenis_produk === digitalFilters.jenis)
        : [...digitalSales];

    if (digitalFilters.query) {
        const q = digitalFilters.query.toLowerCase();
        list = list.filter((d) => {
            const haystack = [
                digitalCode(d.id),
                digitalTypeLabel(d.jenis_produk),
                d.tujuan || '',
                d.catatan || ''
            ].join(' ').toLowerCase();
            return haystack.includes(q);
        });
    }

    const totalSales = list.reduce((sum, d) => sum + (Number(d.harga_jual) || 0), 0);
    const totalProfit = list.reduce((sum, d) => sum + (Number(d.keuntungan) || 0), 0);
    $('digital-total-sales').textContent = formatRp(totalSales);
    $('digital-total-profit').textContent = formatRp(totalProfit);
    $('digital-total-count').textContent = String(list.length);

    if (list.length === 0) {
        $('digital-cards').innerHTML = '';
        $('digital-table-body').innerHTML = '';
        if (digitalSales.length > 0 && (digitalFilters.jenis || digitalFilters.query)) {
            const emptyTitle = digitalFilters.query
                ? `Transaksi digital untuk "${digitalFilters.query}" tidak ditemukan`
                : `Tidak ada transaksi ${digitalTypeLabel(digitalFilters.jenis)} pada rentang ini`;
            setListState('digital', 'empty', {
                title: emptyTitle,
                message: 'Ubah kata kunci pencarian atau pilih jenis layanan lain.',
                actionLabel: 'Reset Filter',
                onAction: () => {
                    digitalFilters.jenis = '';
                    digitalFilters.query = '';
                    if (activeView === 'digital') $('global-search').value = '';
                    renderDigitalSales();
                }
            });
        } else {
            setListState('digital', 'empty', {
                title: 'Belum ada penjualan produk digital pada rentang tanggal ini',
                message: 'Ubah rentang tanggal, atau catat penjualan produk digital baru.',
                actionLabel: 'Catat Produk Digital',
                onAction: openAddDigital
            });
        }
        return;
    }

    $('digital-cards').innerHTML = list.map((d) => {
        const profitVal = Number(d.keuntungan) || 0;
        const profitClass = profitVal < 0 ? 'is-out' : 'is-accent';
        const targetInfo = [
            d.tujuan && d.tujuan !== '-' ? `Tujuan: ${d.tujuan}` : '',
            d.catatan ? d.catatan : ''
        ].filter(Boolean).join(' · ');

        return `
        <li class="card">
            <div class="tx-card-head">
                <div class="tx-card-id">
                    <span class="item-name tnum">${digitalCode(d.id)}</span>
                    ${digitalTypeBadge(d.jenis_produk)}
                </div>
                <span class="meta tnum">${esc(formatDateShort(d.tanggal))}</span>
            </div>
            ${targetInfo ? `<p class="meta">${esc(targetInfo)}</p>` : ''}
            <dl class="card-metrics-strip">
                <div><dt>Modal</dt><dd>${formatRp(d.harga_modal)}</dd></div>
                <div><dt>Jual</dt><dd>${formatRp(d.harga_jual)}</dd></div>
                <div><dt>Untung</dt><dd class="${profitClass}">${formatRp(profitVal)}</dd></div>
            </dl>
            <div class="item-bottom">
                <span class="meta tnum">Nominal ${formatRp(d.nominal)}</span>
                ${digitalActions(d)}
            </div>
        </li>`;
    }).join('');

    $('digital-table-body').innerHTML = list.map((d) => {
        const profitVal = Number(d.keuntungan) || 0;
        const targetCell = d.catatan
            ? `<div>${esc(d.tujuan || '-')}</div><p class="meta">${esc(d.catatan)}</p>`
            : esc(d.tujuan || '-');

        return `
        <tr>
            <td class="tnum"><strong>${digitalCode(d.id)}</strong></td>
            <td class="meta tnum">${esc(formatDateShort(d.tanggal))}</td>
            <td>${digitalTypeBadge(d.jenis_produk)}</td>
            <td class="num">${formatRp(d.nominal)}</td>
            <td class="meta">${targetCell}</td>
            <td class="num">${formatRp(d.harga_modal)}</td>
            <td class="num"><strong>${formatRp(d.harga_jual)}</strong></td>
            <td class="num ${profitVal > 0 ? 'kpi-profit' : ''}"><strong>${formatRp(profitVal)}</strong></td>
            <td class="num">${digitalActions(d)}</td>
        </tr>`;
    }).join('');

    setListState('digital', 'ready');
}

function setDigitalService(jenis) {
    const valid = DIGITAL_TYPES[jenis] ? jenis : 'TOKEN_LISTRIK';
    $('digital-jenis').value = valid;
    document.querySelectorAll('#digital-jenis-segments [data-digital-service]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.digitalService === valid));
    });
    syncDigitalTargetField(valid);
}

function syncDigitalTargetField(jenis) {
    const cfg = DIGITAL_TYPES[jenis] || DIGITAL_TYPES.TOKEN_LISTRIK;
    $('digital-tujuan-label').textContent = cfg.targetLabel;
    $('digital-tujuan').placeholder = cfg.targetPlaceholder;
}

function updateDigitalProfitPreview() {
    const nominalVal = Number($('digital-nominal').value);
    document.querySelectorAll('.nominal-chip').forEach((chip) => {
        const match = $('digital-nominal').value !== '' && Number(chip.dataset.nominal) === nominalVal;
        chip.setAttribute('aria-pressed', String(match));
    });

    const modal = parseInt($('digital-modal-harga').value, 10) || 0;
    const jual = parseInt($('digital-jual-harga').value, 10) || 0;
    const profit = jual - modal;

    $('digital-profit-preview').textContent = profit > 0 ? `+ ${formatRp(profit)}` : formatRp(profit);
    $('digital-profit-box').classList.toggle('is-loss', profit < 0);
}

function applyDigitalNominalPreset(amount) {
    if (!Number.isFinite(amount) || amount < 0) return;
    $('digital-nominal').value = String(amount);
    if ($('digital-id').value === '' && $('digital-modal-harga').value.trim() === '') {
        $('digital-modal-harga').value = String(amount);
    }
    updateDigitalProfitPreview();
    $('digital-jual-harga').focus();
}

function openAddDigital() {
    $('digital-form').reset();
    $('digital-id').value = '';
    setDigitalService(digitalFilters.jenis || 'TOKEN_LISTRIK');
    $('digital-tanggal').value = nowDateTimeLocal();
    updateDigitalProfitPreview();
    $('digital-modal-title').textContent = 'Catat Produk Digital';
    openModal('digital-modal');
}

function editDigitalSale(d) {
    $('digital-form').reset();
    $('digital-id').value = String(d.id);
    setDigitalService(d.jenis_produk);
    $('digital-tanggal').value = toDateTimeLocalInput(d.tanggal);
    $('digital-nominal').value = d.nominal;
    $('digital-tujuan').value = d.tujuan && d.tujuan !== '-' ? d.tujuan : '';
    $('digital-modal-harga').value = d.harga_modal;
    $('digital-jual-harga').value = d.harga_jual;
    $('digital-catatan').value = d.catatan || '';
    updateDigitalProfitPreview();
    $('digital-modal-title').textContent = `Edit Transaksi ${digitalCode(d.id)}`;
    openModal('digital-modal');
}

async function submitDigitalForm(e) {
    e.preventDefault();
    const btnSubmit = $('btn-submit-digital');
    const prevText = btnSubmit.textContent;
    btnSubmit.textContent = 'Menyimpan...';
    btnSubmit.disabled = true;

    const id = $('digital-id').value.trim();
    const payload = {
        jenis_produk: $('digital-jenis').value,
        tanggal: $('digital-tanggal').value,
        nominal: parseInt($('digital-nominal').value, 10) || 0,
        tujuan: $('digital-tujuan').value.trim(),
        harga_modal: parseInt($('digital-modal-harga').value, 10) || 0,
        harga_jual: parseInt($('digital-jual-harga').value, 10) || 0,
        catatan: $('digital-catatan').value.trim()
    };

    const url = id ? `/api/digital-sales/${id}` : '/api/digital-sales';
    const method = id ? 'PUT' : 'POST';

    try {
        await fetchJson(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        closeModal('digital-modal');
        submitDigitalFilter();
        loadDashboard($('dash-start').value, $('dash-end').value);
        showToast(id ? 'Transaksi produk digital diperbarui.' : 'Penjualan produk digital berhasil dicatat.', { type: 'success' });
    } catch (err) {
        console.error(err);
        showToast(`Gagal menyimpan transaksi digital: ${err.message}`, { type: 'error' });
    } finally {
        btnSubmit.textContent = prevText;
        btnSubmit.disabled = false;
    }
}

async function deleteDigitalSale(d) {
    const ok = await confirmDialog({
        title: `Hapus transaksi ${digitalCode(d.id)}?`,
        message: `Catatan ${digitalTypeLabel(d.jenis_produk)} senilai ${formatRp(d.harga_jual)} akan dihapus dari histori dan ringkasan penjualan.`,
        confirmLabel: 'Hapus',
        danger: true
    });
    if (!ok) return;

    try {
        await fetchJson(`/api/digital-sales/${d.id}`, { method: 'DELETE' });
        showToast('Transaksi produk digital dihapus.', { type: 'success' });
        submitDigitalFilter();
        loadDashboard($('dash-start').value, $('dash-end').value);
    } catch (err) {
        console.error(err);
        showToast(`Gagal menghapus transaksi digital: ${err.message}`, {
            type: 'error',
            actionLabel: 'Coba lagi',
            onAction: () => deleteDigitalSale(d)
        });
    }
}

function submitDigitalFilter() {
    const start = $('digital-start').value;
    const end = $('digital-end').value;
    if ((start && !end) || (!start && end)) {
        showToast('Isi tanggal awal dan tanggal akhir.', { type: 'error' });
        return;
    }
    if (start && end && start > end) {
        showToast('Tanggal awal tidak boleh lebih besar dari tanggal akhir.', { type: 'error' });
        return;
    }
    loadDigitalSales(start, end);
}

// ---------------------------------------------------------------------------
// Pengikatan event
// ---------------------------------------------------------------------------
function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
        const closer = e.target.closest('[data-close]');
        if (closer) {
            closer.closest('dialog').close();
            return;
        }
        if (e.target instanceof HTMLDialogElement && e.target.hasAttribute('data-backdrop-close')) {
            e.target.close();
            return;
        }

        const chip = e.target.closest('.chip');
        if (chip) {
            if (chip.hasAttribute('data-digital-type')) {
                digitalFilters.jenis = chip.dataset.digitalType;
                renderDigitalSales();
                return;
            }
            if (chip.hasAttribute('data-nominal')) {
                applyDigitalNominalPreset(Number(chip.dataset.nominal));
                return;
            }
            if (chip.hasAttribute('data-category')) {
                filters.category = chip.dataset.category;
                applyItemFilters();
                return;
            }
        }

        const segBtn = e.target.closest('[data-digital-service]');
        if (segBtn) {
            setDigitalService(segBtn.dataset.digitalService);
            return;
        }

        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const id = Number(btn.dataset.id);
        const item = items.find((i) => i.id === id);

        switch (btn.dataset.action) {
            case 'edit-item': if (item) editItem(item); break;
            case 'history-item': if (item) openItemHistory(item); break;
            case 'delete-item': if (item) deleteItem(item); break;
            case 'tx-detail': openTxDetail(id); break;
            case 'tx-cancel': deleteTransaction(id); break;
            case 'add-cart': addToCart(id); break;
            case 'restock-item': if (item) promptQuickRestock(item, 1); break;
            case 'remove-cart': removeFromCart(id); break;
            case 'dec-cart': {
                const c = txCart.find((x) => x.id === id);
                if (c) updateQty(id, Math.max(1, c.qty - 1));
                break;
            }
            case 'inc-cart': {
                const c = txCart.find((x) => x.id === id);
                if (c) updateQty(id, c.qty + 1);
                break;
            }
            case 'edit-digital': {
                const d = digitalSales.find((x) => x.id === id);
                if (d) editDigitalSale(d);
                break;
            }
            case 'delete-digital': {
                const d = digitalSales.find((x) => x.id === id);
                if (d) deleteDigitalSale(d);
                break;
            }
        }
    });

    document.querySelectorAll('.nav-item, .brand').forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            goTo(link.dataset.target || 'dashboard');
        });
    });

    window.addEventListener('hashchange', () => {
        showView(location.hash.slice(1));
        requestAnimationFrame(() => window.scrollTo(0, 0));
    });
}

function bindItemEvents() {
    $('search-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const q = $('global-search').value.trim();
        if (activeView === 'digital') {
            digitalFilters.query = q;
            renderDigitalSales();
            return;
        }
        filters.query = q;
        goTo('items');
        applyItemFilters();
    });

    $('global-search').addEventListener('input', (e) => {
        if (e.target.value !== '') return;
        if (activeView === 'digital' && digitalFilters.query !== '') {
            digitalFilters.query = '';
            renderDigitalSales();
        } else if (activeView === 'items' && filters.query !== '') {
            filters.query = '';
            applyItemFilters();
        }
    });

    $('btn-add-item').addEventListener('click', openAddItem);
    $('btn-import').addEventListener('click', () => $('import-file').click());
    $('import-file').addEventListener('change', handleImportFile);
    $('btn-reset-filter').addEventListener('click', resetItemFilters);
    $('btn-toggle-kategori').addEventListener('click', () => setCustomCategory(!customCategory));

    $('sort-items').addEventListener('change', (e) => {
        filters.sort = e.target.value;
        applyItemFilters();
    });

    $('item-kategori').addEventListener('change', (e) => {
        const modal = $('item-modal');
        const defaults = modal.dataset.specs ? JSON.parse(modal.dataset.specs) : {};
        buildDynamicForm(e.target.value, defaults);
    });

    $('item-harga-beli').addEventListener('input', updateItemMarginPreview);
    $('item-harga-jual').addEventListener('input', updateItemMarginPreview);
    $('item-image').addEventListener('change', (e) => {
        const label = $('item-image-name');
        if (!label) return;
        const file = e.target.files[0];
        label.textContent = file ? file.name : 'Pilih foto produk';
    });

    $('item-form').addEventListener('submit', submitItemForm);
}

function bindTransactionEvents() {
    $('btn-new-sale').addEventListener('click', () => openTxModal('PENJUALAN'));
    $('btn-new-purchase').addEventListener('click', () => openTxModal('PEMBELIAN'));
    const dashSaleBtn = $('btn-dash-new-sale');
    if (dashSaleBtn) dashSaleBtn.addEventListener('click', () => openTxModal('PENJUALAN'));

    $('btn-confirm-restock').addEventListener('click', () => {
        closeModal('restock-prompt-modal');
        if (pendingRestockItem) openTxModal('PEMBELIAN', pendingRestockItem);
    });

    $('tx-item-search').addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        if (query.length < 2) {
            const countEl = $('tx-search-count');
            if (countEl) countEl.textContent = '';
            $('tx-search-results').innerHTML = '<li class="result-hint">Ketik minimal 2 huruf untuk mencari barang.</li>';
            return;
        }
        renderTxSearchResults(items.filter((i) =>
            String(i.nama_produk).toLowerCase().includes(query) || (i.merek && i.merek.toLowerCase().includes(query))));
    });

    $('tx-cart-body').addEventListener('change', (e) => {
        const price = e.target.dataset.cartPrice;
        const qty = e.target.dataset.cartQty;
        if (price) updatePrice(Number(price), e.target.value);
        if (qty) updateQty(Number(qty), e.target.value);
    });

    $('btn-submit-tx').addEventListener('click', submitTransaction);

    $('txlist-form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitTxFilter();
    });
}

function bindDashboardEvents() {
    $('dash-filter-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const start = $('dash-start').value;
        const end = $('dash-end').value;
        if ((start && !end) || (!start && end)) {
            showToast('Isi tanggal awal dan tanggal akhir.', { type: 'error' });
            return;
        }
        if (start && end && start > end) {
            showToast('Tanggal awal tidak boleh lebih besar dari tanggal akhir.', { type: 'error' });
            return;
        }
        loadDashboard(start, end);
    });

    $('btn-open-report').addEventListener('click', openReportModal);
    $('report-filter-form').addEventListener('submit', (e) => {
        e.preventDefault();
        loadMonthlyReport(getSelectedReportMonth());
    });
    $('report-month').addEventListener('change', () => {
        loadMonthlyReport(getSelectedReportMonth());
    });
    $('report-year').addEventListener('change', () => {
        loadMonthlyReport(getSelectedReportMonth());
    });
    $('btn-export-pdf').addEventListener('click', exportReportPdf);
}

function bindDigitalEvents() {
    $('btn-add-digital').addEventListener('click', openAddDigital);

    ['digital-nominal', 'digital-modal-harga', 'digital-jual-harga'].forEach((id) => {
        $(id).addEventListener('input', updateDigitalProfitPreview);
    });

    $('digital-form').addEventListener('submit', submitDigitalForm);

    $('digital-filter-form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitDigitalFilter();
    });
}

function init() {
    bindGlobalEvents();
    bindItemEvents();
    bindTransactionEvents();
    bindDigitalEvents();
    bindDashboardEvents();

    const today = todayLocal();
    const todayFormatted = formatDateOnly(today);
    const monthFormatted = formatMonthLabel(currentMonthLocal());
    if ($('dash-updated-meta')) $('dash-updated-meta').textContent = `Diperbarui hari ini, ${todayFormatted}`;
    if ($('dash-today-date')) $('dash-today-date').textContent = todayFormatted;
    if ($('dash-month-label')) $('dash-month-label').textContent = monthFormatted;

    showView(location.hash.slice(1));
    setCustomCategory(false);

    $('txlist-start').value = today;
    $('txlist-end').value = today;
    $('digital-start').value = today;
    $('digital-end').value = today;

    loadDashboard();
    loadItems();
    loadTransactions(today, today);
    loadDigitalSales(today, today);
}

init();
