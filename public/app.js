'use strict';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let items = [];
let transactions = [];
let txCart = [];
let pendingRestockItem = null;
let customCategory = false;

const filters = { query: '', category: '', sort: 'newest' };
const loaded = { low: false, items: false, tx: false };

const VIEW_TITLES = {
    dashboard: 'Ringkasan Penjualan',
    items: 'Kelola Stok Barang',
    transactions: 'Kasir & Histori Transaksi'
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
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(num || 0);
}

function formatDate(value) {
    return new Date(value).toLocaleString('id-ID');
}

function txCode(id) {
    return `#TX-${String(id).padStart(4, '0')}`;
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
    tx: { state: 'tx-state', content: ['tx-cards', 'tx-table-wrap'] }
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
function showView(name) {
    if (!VIEW_TITLES[name]) name = 'dashboard';
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('is-active', v.id === name));
    document.querySelectorAll('.nav-item').forEach((a) => {
        if (a.dataset.target === name) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    });
    $('page-title').textContent = VIEW_TITLES[name];
    document.title = `${VIEW_TITLES[name]} | Toko VS Jaya`;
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

async function loadLowStock() {
    showLoadingOnce('low');
    try {
        const data = await fetchJson('/api/items/lowstock');
        loaded.low = true;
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
        $('low-cards').innerHTML = data.map((item) => `
            <li class="card">
                <div class="item-top">
                    <div class="item-title">
                        <p class="item-name">${esc(item.nama_produk)}</p>
                        <p class="meta">${esc(item.merek && item.merek !== '-' ? item.merek : 'Tanpa merek')}</p>
                    </div>
                    ${statusBadge(item.stok)}
                </div>
                <dl class="item-prices">
                    <div><dt>Harga dasar</dt><dd>${formatRp(item.harga_dasar)}</dd></div>
                    <div><dt>Stok</dt><dd>${esc(item.stok)}</dd></div>
                </dl>
            </li>`).join('');
        $('low-stock-body').innerHTML = data.map((item) => `
            <tr>
                <td>${esc(item.nama_produk)}</td>
                <td>${esc(item.merek || '-')}</td>
                <td class="num">${formatRp(item.harga_dasar)}</td>
                <td class="num"><strong>${esc(item.stok)}</strong> ${statusBadge(item.stok)}</td>
            </tr>`).join('');
        setListState('low', 'ready');
    } catch (e) {
        console.error('Low stock error:', e);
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
        const s = stockStatus(item.stok);
        const meta = [item.merek && item.merek !== '-' ? item.merek : '', item.jenis_produk].filter(Boolean).join(' · ');
        return `
        <li class="card">
            <div class="item-top">
                ${itemThumb(item)}
                <div class="item-title">
                    <p class="item-name">${esc(item.nama_produk)}</p>
                    <p class="meta">${esc(meta)}</p>
                </div>
                ${statusBadge(item.stok)}
            </div>
            <dl class="item-prices">
                <div><dt>Harga dasar</dt><dd>${formatRp(item.harga_dasar)}</dd></div>
                <div><dt>Harga jual</dt><dd>${formatRp(item.harga_jual)}</dd></div>
            </dl>
            <div class="item-bottom">
                <p class="stock is-${s.key}">Stok <strong class="tnum">${esc(item.stok)}</strong></p>
                ${itemActions(item)}
            </div>
        </li>`;
    }).join('');

    body.innerHTML = data.map((item) => {
        const s = stockStatus(item.stok);
        return `
        <tr>
            <td><div class="cell-product">${itemThumb(item)}<strong>${esc(item.nama_produk)}</strong></div></td>
            <td>${esc(item.jenis_produk)}</td>
            <td>${esc(item.merek || '-')}</td>
            <td class="num"><span class="stock is-${s.key}"><strong>${esc(item.stok)}</strong></span> ${statusBadge(item.stok)}</td>
            <td class="num">${formatRp(item.harga_dasar)}</td>
            <td class="num">${formatRp(item.harga_jual)}</td>
            <td>${itemActions(item)}</td>
        </tr>`;
    }).join('');

    setListState('items', 'ready');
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
    if (customCategory) setCustomCategory(false);
    $('item-kategori').dispatchEvent(new Event('change'));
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
    $('item-kategori').dispatchEvent(new Event('change'));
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
            <div class="item-top">
                <div class="item-title"><p class="item-name tnum">${txCode(tx.id)}</p></div>
                ${typeBadge(tx.tipe_transaksi)}
            </div>
            <div class="tx-mid">
                <p class="meta">${esc(formatDate(tx.tanggal))}</p>
                <p class="tx-amount">${formatRp(tx.total_transaksi)}</p>
            </div>
            ${txActions(tx)}
        </li>`).join('');

    $('transactions-table-body').innerHTML = data.map((tx) => `
        <tr>
            <td class="tnum"><strong>${txCode(tx.id)}</strong></td>
            <td>${esc(formatDate(tx.tanggal))}</td>
            <td>${typeBadge(tx.tipe_transaksi)}</td>
            <td class="num"><strong>${formatRp(tx.total_transaksi)}</strong></td>
            <td>${txActions(tx)}</td>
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
    $('tx-search-results').innerHTML = '<li class="result-hint">Ketik minimal 2 huruf untuk mencari barang.</li>';
}

function openTxModal(type, prefilledItem = null) {
    txCart = [];
    $('tx-type').value = type;

    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    $('tx-date').value = now.toISOString().slice(0, 16);

    $('tx-modal-title').textContent = type === 'PENJUALAN' ? 'Catat Penjualan' : 'Restock / Beli Barang';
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
    const tipe = $('tx-type').value;

    if (results.length === 0) {
        container.innerHTML = '<li class="result-hint">Tidak ada barang yang cocok.</li>';
        return;
    }

    container.innerHTML = results.map((item) => {
        const unavailable = item.stok <= 0;
        const name = esc(brandPrefix(item) + item.nama_produk);
        const stock = unavailable
            ? `<span class="is-stock-warning">Stok: ${esc(item.stok)} ${item.stok < 0 ? '(minus)' : '(habis)'}</span>`
            : `Stok: <strong>${esc(item.stok)}</strong>`;
        const action = (tipe === 'PENJUALAN' && unavailable)
            ? `<button type="button" class="btn btn-danger-outline btn-sm" data-action="restock-item" data-id="${item.id}" aria-label="Restock ${name}">Restock</button>`
            : `<button type="button" class="btn btn-primary btn-sm" data-action="add-cart" data-id="${item.id}" aria-label="Tambah ${name} ke keranjang">Tambah</button>`;
        return `
        <li class="result">
            <div class="result-info">
                <strong>${name}</strong>
                <p class="meta tnum">${stock} | Beli ${formatRp(item.harga_dasar)} | Jual ${formatRp(item.harga_jual)}</p>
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
    const tipe = $('tx-type').value;
    let total = 0;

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
            <strong>${name}</strong>
            <p class="meta tnum">Beli ${formatRp(item.harga_dasar)} | Jual ${formatRp(item.harga_jual)}${item.original ? ` | Stok ${esc(item.original.stok)}` : ''}</p>
            ${warning}
            <div class="cart-fields">
                <div class="field">
                    <label for="cart-price-${item.id}">${tipe === 'PENJUALAN' ? 'Harga jual' : 'Harga beli'}</label>
                    <input type="number" id="cart-price-${item.id}" min="0" inputmode="numeric" value="${item.harga_input}" data-cart-price="${item.id}">
                </div>
                <div class="field">
                    <label for="cart-qty-${item.id}">Jumlah</label>
                    <input type="number" id="cart-qty-${item.id}" min="1" ${maxAttr} inputmode="numeric" value="${item.qty}" data-cart-qty="${item.id}">
                </div>
                <div class="cart-sub"><span>Subtotal</span><strong>${formatRp(subtotal)}</strong></div>
                <button type="button" class="btn btn-icon is-danger cart-remove" data-action="remove-cart" data-id="${item.id}" aria-label="Hapus ${name} dari keranjang" title="Hapus dari keranjang">${ICONS.close}</button>
            </div>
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
            filters.category = chip.dataset.category;
            applyItemFilters();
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
        }
    });

    document.querySelectorAll('.nav-item').forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            goTo(link.dataset.target);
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
        filters.query = $('global-search').value.trim();
        goTo('items');
        applyItemFilters();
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

    $('item-form').addEventListener('submit', submitItemForm);
}

function bindTransactionEvents() {
    $('btn-new-sale').addEventListener('click', () => openTxModal('PENJUALAN'));
    $('btn-new-purchase').addEventListener('click', () => openTxModal('PEMBELIAN'));

    $('btn-confirm-restock').addEventListener('click', () => {
        closeModal('restock-prompt-modal');
        if (pendingRestockItem) openTxModal('PEMBELIAN', pendingRestockItem);
    });

    $('tx-item-search').addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        if (query.length < 2) {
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
}

function init() {
    bindGlobalEvents();
    bindItemEvents();
    bindTransactionEvents();
    bindDashboardEvents();

    showView(location.hash.slice(1));
    setCustomCategory(false);

    const today = todayLocal();
    $('txlist-start').value = today;
    $('txlist-end').value = today;

    loadDashboard();
    loadItems();
    loadTransactions(today, today);
}

init();
