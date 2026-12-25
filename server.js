const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { Pool, types } = require('pg');
types.setTypeParser(1114, str => str.replace(' ', 'T'));
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Gunakan ssl rejectUnauthorized false wajib untuk Supabase
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 1, // Membatasi max pooler di Vercel Serverless
    idleTimeoutMillis: 3000,
    connectionTimeoutMillis: 5000
});

const initializeDB = async () => {
    try {
        await pool.query(`CREATE TABLE IF NOT EXISTS items (
            id SERIAL PRIMARY KEY,
            merek TEXT DEFAULT '-',
            jenis_produk TEXT NOT NULL,
            nama_produk TEXT NOT NULL,
            harga_dasar INTEGER DEFAULT 0,
            harga_jual INTEGER NOT NULL,
            stok INTEGER DEFAULT 0,
            image_url TEXT,
            spesifikasi TEXT
        )`);
        await pool.query(`CREATE TABLE IF NOT EXISTS transactions (
            id SERIAL PRIMARY KEY,
            tipe_transaksi TEXT NOT NULL,
            total_transaksi INTEGER NOT NULL,
            tanggal TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);
        await pool.query(`CREATE TABLE IF NOT EXISTS transaction_details (
            id SERIAL PRIMARY KEY,
            transaction_id INTEGER REFERENCES transactions(id) ON DELETE CASCADE,
            item_id INTEGER REFERENCES items(id) ON DELETE CASCADE,
            jumlah INTEGER NOT NULL,
            harga_satuan INTEGER NOT NULL,
            keuntungan INTEGER DEFAULT 0
        )`);
        await pool.query(`CREATE TABLE IF NOT EXISTS digital_sales (
            id SERIAL PRIMARY KEY,
            jenis_produk TEXT NOT NULL CHECK (jenis_produk IN ('TOKEN_LISTRIK', 'PULSA', 'DANA')),
            nominal INTEGER NOT NULL DEFAULT 0 CHECK (nominal >= 0),
            tujuan TEXT DEFAULT '-',
            harga_modal INTEGER NOT NULL CHECK (harga_modal >= 0),
            harga_jual INTEGER NOT NULL CHECK (harga_jual >= 0),
            keuntungan INTEGER NOT NULL,
            catatan TEXT DEFAULT '',
            tanggal TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_digital_sales_tanggal ON digital_sales (tanggal DESC)`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_digital_sales_jenis ON digital_sales (jenis_produk)`);
        console.log("Connected to Supabase PostgreSQL.");
    } catch (err) {
        console.error("Failed to connect to DB:", err.message);
    }
};

initializeDB();

// Convert to Serverless Memory Storage
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// Helper Query (PostgreSQL pool.query)
const runQuery = async (text, params) => {
    return await pool.query(text, params);
};

// API: Items
app.get('/api/items', async (req, res) => {
    try {
        const result = await runQuery('SELECT * FROM items ORDER BY id DESC');
        res.json(result.rows);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/items/lowstock', async (req, res) => {
    try {
        const result = await runQuery('SELECT * FROM items WHERE stok <= 3 ORDER BY stok ASC');
        res.json(result.rows);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/items', upload.single('image'), async (req, res) => {
    const { nama_produk, jenis_produk, merek, harga_dasar, harga_jual, stok, spesifikasi } = req.body;
    let imageUrl = null;
    if (req.file) {
        const b64 = req.file.buffer.toString('base64');
        imageUrl = `data:${req.file.mimetype};base64,${b64}`;
    }
    
    const validStok = Math.max(0, parseInt(stok) || 0);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const q = `INSERT INTO items (nama_produk, jenis_produk, merek, harga_dasar, harga_jual, stok, image_url, spesifikasi) 
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`;
        const resItem = await client.query(q, [nama_produk, jenis_produk, merek || '-', parseInt(harga_dasar)||0, parseInt(harga_jual)||0, validStok, imageUrl, spesifikasi || '{}']);
        const itemId = resItem.rows[0].id;
        
        const txQ = `INSERT INTO transactions (tipe_transaksi, total_transaksi, tanggal) VALUES ('PEMBELIAN', $1, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')) RETURNING id`;
        const txRes = await client.query(txQ, [(parseInt(harga_dasar)||0) * validStok]);
        const txId = txRes.rows[0].id;
        
        await client.query(`INSERT INTO transaction_details (transaction_id, item_id, jumlah, harga_satuan, keuntungan) VALUES ($1, $2, $3, $4, 0)`, 
        [txId, itemId, validStok, parseInt(harga_dasar)||0]);
        
        await client.query('COMMIT');
        res.json({ id: itemId });
    } catch(err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally { client.release(); }
});

app.post('/api/items/bulk', async (req, res) => {
    const items = req.body; 
    if (!Array.isArray(items)) return res.status(400).json({ error: "Invalid data format" });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        let count = 0;
        
        for(let item of items) {
            let n = item['Nama Produk'] || item.nama_produk || item.nama || 'Barang Tanpa Nama';
            if(item['Keterangan']) n += ' - ' + item['Keterangan'];
            const jenis = item['Jenis Produk'] || item.jenis_produk || item.kategori || 'Lainnya';
            const m = item['Merek'] || item.merek || item.merk || '-';
            const dasar = parseInt(item['Harga Dasar'] || item.harga_dasar || item['Harga Beli'] || item.harga_beli || 0) || 0;
            const jual = parseInt(item['Harga Jual'] || item.harga_jual || 0) || 0;
            const s = Math.max(0, parseInt(item['Stok'] || item.stok || 0) || 0);

            let specs = {};
            const standardKeys = ['Nama Produk', 'nama_produk', 'nama', 'Jenis Produk', 'jenis_produk', 'kategori', 'Merek', 'merek', 'merk', 'Harga Dasar', 'harga_dasar', 'harga_beli', 'Harga Beli', 'Harga Jual', 'harga_jual', 'Stok', 'stok', 'Keterangan', '__rowNum__'];
            for(let key in item) {
                if(!standardKeys.includes(key) && item[key]) specs[key] = item[key];
            }
            
            const q = `INSERT INTO items (nama_produk, jenis_produk, merek, harga_dasar, harga_jual, stok, spesifikasi) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`;
            const resItem = await client.query(q, [n, jenis, m, dasar, jual, s, JSON.stringify(specs)]);
            const itemId = resItem.rows[0].id;
            
            const txRes = await client.query(`INSERT INTO transactions (tipe_transaksi, total_transaksi, tanggal) VALUES ('PEMBELIAN', $1, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')) RETURNING id`, [dasar * s]);
            await client.query(`INSERT INTO transaction_details (transaction_id, item_id, jumlah, harga_satuan, keuntungan) VALUES ($1, $2, $3, $4, 0)`, [txRes.rows[0].id, itemId, s, dasar]);
            count++;
        }
        await client.query('COMMIT');
        res.json({ success: true, count: count });
    } catch(err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally { client.release(); }
});

app.put('/api/items/:id', upload.single('image'), async (req, res) => {
    const { id } = req.params;
    const { nama_produk, jenis_produk, merek, harga_dasar, harga_jual, stok, spesifikasi } = req.body;
    const validStok = Math.max(0, parseInt(stok) || 0);
    try {
        if (req.file) {
            const b64 = req.file.buffer.toString('base64');
            const imageUrl = `data:${req.file.mimetype};base64,${b64}`;
            const q = `UPDATE items SET nama_produk=$1, jenis_produk=$2, merek=$3, harga_dasar=$4, harga_jual=$5, stok=$6, image_url=$7, spesifikasi=$8 WHERE id=$9`;
            await pool.query(q, [nama_produk, jenis_produk, merek, parseInt(harga_dasar)||0, parseInt(harga_jual)||0, validStok, imageUrl, spesifikasi || '{}', id]);
        } else {
            const q = `UPDATE items SET nama_produk=$1, jenis_produk=$2, merek=$3, harga_dasar=$4, harga_jual=$5, stok=$6, spesifikasi=$7 WHERE id=$8`;
            await pool.query(q, [nama_produk, jenis_produk, merek, parseInt(harga_dasar)||0, parseInt(harga_jual)||0, validStok, spesifikasi || '{}', id]);
        }
        res.json({ updated: true });
    } catch(err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/items/:id', async (req, res) => {
    try {
        await pool.query("DELETE FROM items WHERE id=$1", [req.params.id]);
        res.json({ deleted: true });
    } catch(err) { res.status(500).json({ error: err.message }); }
});

// APIs: Transactions
app.post('/api/transactions', async (req, res) => {
    const { tipe_transaksi, total_transaksi, items, tanggal } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Daftar barang dalam transaksi tidak boleh kosong.' });
    }

    let tanggalFormatted = tanggal ? tanggal.replace('T', ' ') + (tanggal.length <= 16 ? ':00' : '') : new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').substring(0, 19);
    
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Validasi ketersediaan stok terlebih dahulu jika PENJUALAN
        if (tipe_transaksi === 'PENJUALAN') {
            for (let item of items) {
                const qty = parseInt(item.jumlah) || 0;
                if (qty <= 0) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ error: 'Jumlah barang harus lebih dari 0.' });
                }

                const itemCheck = await client.query('SELECT id, nama_produk, stok, harga_dasar FROM items WHERE id = $1 FOR UPDATE', [item.item_id]);
                if (itemCheck.rows.length === 0) {
                    await client.query('ROLLBACK');
                    return res.status(404).json({ error: `Barang dengan ID ${item.item_id} tidak ditemukan.` });
                }

                const currentItem = itemCheck.rows[0];
                if (currentItem.stok < qty) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ 
                        error: `Stok untuk "${currentItem.nama_produk}" tidak mencukupi! (Tersedia: ${currentItem.stok}, Diminta: ${qty})`,
                        item_id: currentItem.id,
                        nama_produk: currentItem.nama_produk,
                        stok_tersedia: currentItem.stok,
                        jumlah_diminta: qty
                    });
                }
            }
        }

        const txRes = await client.query(`INSERT INTO transactions (tipe_transaksi, total_transaksi, tanggal) VALUES ($1, $2, $3) RETURNING id`, 
            [tipe_transaksi, parseInt(total_transaksi)||0, tanggalFormatted]);
        const txId = txRes.rows[0].id;
        
        for(let item of items) {
            const qty = parseInt(item.jumlah) || 0;
            const hargaSatuan = parseInt(item.harga_satuan) || 0;

            if (tipe_transaksi === 'PENJUALAN') {
                const hargaDasar = parseInt(item.harga_dasar_saat_ini) || 0;
                const k = (hargaSatuan - hargaDasar) * qty;
                await client.query(`INSERT INTO transaction_details (transaction_id, item_id, jumlah, harga_satuan, keuntungan) VALUES ($1, $2, $3, $4, $5)`, [txId, item.item_id, qty, hargaSatuan, k]);
                await client.query(`UPDATE items SET stok = stok - $1 WHERE id = $2`, [qty, item.item_id]);
            } else if (tipe_transaksi === 'PEMBELIAN') {
                if (qty <= 0) {
                    await client.query('ROLLBACK');
                    return res.status(400).json({ error: 'Jumlah barang masuk harus lebih dari 0.' });
                }
                await client.query(`INSERT INTO transaction_details (transaction_id, item_id, jumlah, harga_satuan, keuntungan) VALUES ($1, $2, $3, $4, 0)`, [txId, item.item_id, qty, hargaSatuan]);
                await client.query(`UPDATE items SET stok = stok + $1, harga_dasar = $2 WHERE id = $3`, [qty, hargaSatuan, item.item_id]);
            }
        }
        await client.query('COMMIT');
        res.json({ success: true, transaction_id: txId });
    } catch(err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally { client.release(); }
});

app.get('/api/transactions', async (req, res) => {
    const { start, end } = req.query;
    try {
        let result;
        if (start && end) {
            result = await pool.query("SELECT * FROM transactions WHERE DATE(tanggal) >= $1 AND DATE(tanggal) <= $2 ORDER BY tanggal DESC", [start, end]);
        } else {
            // Postgres local time equivalent (if timezone set)
            result = await pool.query("SELECT * FROM transactions WHERE DATE(tanggal) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE ORDER BY tanggal DESC");
        }
        res.json(result.rows);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/transactions/:id', async (req, res) => {
    try {
        const result = await pool.query(`SELECT td.*, i.nama_produk, i.merek 
            FROM transaction_details td JOIN items i ON td.item_id = i.id WHERE td.transaction_id = $1`, [req.params.id]);
        res.json(result.rows);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/items/:id/history', async (req, res) => {
    try {
        const result = await pool.query(`SELECT td.harga_satuan as harga_beli, td.jumlah, t.tanggal 
            FROM transaction_details td JOIN transactions t ON td.transaction_id = t.id 
            WHERE td.item_id = $1 AND t.tipe_transaksi = 'PEMBELIAN' ORDER BY t.tanggal DESC`, [req.params.id]);
        res.json(result.rows);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/transactions/:id', async (req, res) => {
    const { id } = req.params;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        
        const txRes = await client.query('SELECT tipe_transaksi FROM transactions WHERE id = $1', [id]);
        if (txRes.rows.length === 0) throw new Error("Transaksi tidak ditemukan");
        const tipe_transaksi = txRes.rows[0].tipe_transaksi;
        
        const detailsRes = await client.query('SELECT item_id, jumlah FROM transaction_details WHERE transaction_id = $1', [id]);
        
        for(let d of detailsRes.rows) {
            if (tipe_transaksi === 'PENJUALAN') {
                await client.query('UPDATE items SET stok = stok + $1 WHERE id = $2', [d.jumlah, d.item_id]);
            } else if (tipe_transaksi === 'PEMBELIAN') {
                await client.query('UPDATE items SET stok = GREATEST(stok - $1, 0) WHERE id = $2', [d.jumlah, d.item_id]);
            }
        }
        
        await client.query('DELETE FROM transactions WHERE id = $1', [id]);
        
        await client.query('COMMIT');
        res.json({ success: true, deleted: true });
    } catch(err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally { client.release(); }
});

// APIs: Digital Product Sales (Token Listrik, Pulsa, DANA)
const DIGITAL_PRODUCT_TYPES = ['TOKEN_LISTRIK', 'PULSA', 'DANA'];

function validateDigitalPayload(body = {}) {
    const jenis_produk = String(body.jenis_produk || '').trim().toUpperCase();
    if (!DIGITAL_PRODUCT_TYPES.includes(jenis_produk)) {
        return { error: 'Jenis produk digital tidak valid. Pilih Token Listrik, Pulsa, atau DANA.' };
    }

    const parseNonNegInt = (val) => {
        if (val === undefined || val === null || String(val).trim() === '') return null;
        const num = Number(val);
        return Number.isInteger(num) && num >= 0 ? num : null;
    };

    const nominal = parseNonNegInt(body.nominal);
    if (nominal === null) {
        return { error: 'Nominal harus berupa angka bulat minimal 0.' };
    }

    const harga_modal = parseNonNegInt(body.harga_modal);
    if (harga_modal === null) {
        return { error: 'Harga modal harus berupa angka bulat minimal 0.' };
    }

    const harga_jual = parseNonNegInt(body.harga_jual);
    if (harga_jual === null) {
        return { error: 'Harga jual harus berupa angka bulat minimal 0.' };
    }

    let tanggalFormatted;
    if (body.tanggal && String(body.tanggal).trim() !== '') {
        const raw = String(body.tanggal).trim().replace('T', ' ');
        const normalized = raw.length <= 16 ? `${raw}:00` : raw.substring(0, 19);
        if (Number.isNaN(new Date(normalized.replace(' ', 'T')).getTime())) {
            return { error: 'Format waktu transaksi tidak valid.' };
        }
        tanggalFormatted = normalized;
    } else {
        tanggalFormatted = new Date(Date.now() + 7 * 3600 * 1000).toISOString().replace('T', ' ').substring(0, 19);
    }

    const tujuan = String(body.tujuan || '').trim() || '-';
    const catatan = String(body.catatan || '').trim();
    const keuntungan = harga_jual - harga_modal;

    return {
        data: {
            jenis_produk,
            nominal,
            tujuan,
            harga_modal,
            harga_jual,
            keuntungan,
            catatan,
            tanggal: tanggalFormatted
        }
    };
}

app.get('/api/digital-sales', async (req, res) => {
    const { start, end, jenis } = req.query;
    try {
        const conditions = [];
        const params = [];

        if (start && end) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
                return res.status(400).json({ error: 'Format tanggal filter tidak valid. Gunakan YYYY-MM-DD.' });
            }
            params.push(start, end);
            conditions.push(`DATE(tanggal) >= $${params.length - 1} AND DATE(tanggal) <= $${params.length}`);
        } else {
            conditions.push(`DATE(tanggal) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE`);
        }

        if (jenis) {
            const jenisUpper = String(jenis).trim().toUpperCase();
            if (!DIGITAL_PRODUCT_TYPES.includes(jenisUpper)) {
                return res.status(400).json({ error: 'Filter jenis produk digital tidak valid.' });
            }
            params.push(jenisUpper);
            conditions.push(`jenis_produk = $${params.length}`);
        }

        const sql = `SELECT * FROM digital_sales WHERE ${conditions.join(' AND ')} ORDER BY tanggal DESC, id DESC`;
        const result = await pool.query(sql, params);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/digital-sales', async (req, res) => {
    const validated = validateDigitalPayload(req.body);
    if (validated.error) return res.status(400).json({ error: validated.error });

    const { jenis_produk, nominal, tujuan, harga_modal, harga_jual, keuntungan, catatan, tanggal } = validated.data;
    try {
        const result = await pool.query(
            `INSERT INTO digital_sales (jenis_produk, nominal, tujuan, harga_modal, harga_jual, keuntungan, catatan, tanggal)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING *`,
            [jenis_produk, nominal, tujuan, harga_modal, harga_jual, keuntungan, catatan, tanggal]
        );
        res.status(201).json({ success: true, data: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/digital-sales/:id', async (req, res) => {
    const saleId = Number(req.params.id);
    if (!Number.isInteger(saleId) || saleId <= 0) {
        return res.status(400).json({ error: 'ID transaksi produk digital tidak valid.' });
    }

    const validated = validateDigitalPayload(req.body);
    if (validated.error) return res.status(400).json({ error: validated.error });

    const { jenis_produk, nominal, tujuan, harga_modal, harga_jual, keuntungan, catatan, tanggal } = validated.data;
    try {
        const result = await pool.query(
            `UPDATE digital_sales
             SET jenis_produk = $1, nominal = $2, tujuan = $3, harga_modal = $4, harga_jual = $5, keuntungan = $6, catatan = $7, tanggal = $8
             WHERE id = $9
             RETURNING *`,
            [jenis_produk, nominal, tujuan, harga_modal, harga_jual, keuntungan, catatan, tanggal, saleId]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Transaksi produk digital tidak ditemukan.' });
        }
        res.json({ success: true, data: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/digital-sales/:id', async (req, res) => {
    const saleId = Number(req.params.id);
    if (!Number.isInteger(saleId) || saleId <= 0) {
        return res.status(400).json({ error: 'ID transaksi produk digital tidak valid.' });
    }

    try {
        const result = await pool.query('DELETE FROM digital_sales WHERE id = $1 RETURNING id', [saleId]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Transaksi produk digital tidak ditemukan.' });
        }
        res.json({ success: true, deleted: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Dashboard
app.get('/api/dashboard', async (req, res) => {
    const { start, end } = req.query;
    try {
        const results = { profitHariIni:0, pemasukanHariIni:0, profitBulanIni:0, pemasukanBulanIni:0, profitFilter:0, pemasukanFilter:0 };
        
        let hp = await pool.query(`SELECT SUM(keuntungan) as total FROM transaction_details td JOIN transactions t ON td.transaction_id = t.id WHERE t.tipe_transaksi='PENJUALAN' AND DATE(t.tanggal) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE`);
        let hm = await pool.query(`SELECT SUM(total_transaksi) as total FROM transactions t WHERE t.tipe_transaksi='PENJUALAN' AND DATE(t.tanggal) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE`);
        let bmp = await pool.query(`SELECT SUM(keuntungan) as total FROM transaction_details td JOIN transactions t ON td.transaction_id = t.id WHERE t.tipe_transaksi='PENJUALAN' AND EXTRACT(MONTH FROM t.tanggal) = EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE) AND EXTRACT(YEAR FROM t.tanggal) = EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE)`);
        let bm = await pool.query(`SELECT SUM(total_transaksi) as total FROM transactions t WHERE t.tipe_transaksi='PENJUALAN' AND EXTRACT(MONTH FROM t.tanggal) = EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE) AND EXTRACT(YEAR FROM t.tanggal) = EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE)`);

        const digRes = await pool.query(`
            SELECT
                COALESCE(SUM(harga_jual) FILTER (WHERE DATE(tanggal) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE), 0) AS pemasukan_hari_ini,
                COALESCE(SUM(keuntungan) FILTER (WHERE DATE(tanggal) = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE), 0) AS profit_hari_ini,
                COALESCE(SUM(harga_jual) FILTER (
                    WHERE EXTRACT(MONTH FROM tanggal) = EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE)
                      AND EXTRACT(YEAR FROM tanggal) = EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE)
                ), 0) AS pemasukan_bulan_ini,
                COALESCE(SUM(keuntungan) FILTER (
                    WHERE EXTRACT(MONTH FROM tanggal) = EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE)
                      AND EXTRACT(YEAR FROM tanggal) = EXTRACT(YEAR FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::DATE)
                ), 0) AS profit_bulan_ini
            FROM digital_sales
        `);
        const digRow = digRes.rows[0] || {};

        results.profitHariIni = (Number(hp.rows[0]?.total) || 0) + (Number(digRow.profit_hari_ini) || 0);
        results.pemasukanHariIni = (Number(hm.rows[0]?.total) || 0) + (Number(digRow.pemasukan_hari_ini) || 0);
        results.profitBulanIni = (Number(bmp.rows[0]?.total) || 0) + (Number(digRow.profit_bulan_ini) || 0);
        results.pemasukanBulanIni = (Number(bm.rows[0]?.total) || 0) + (Number(digRow.pemasukan_bulan_ini) || 0);

        if (start && end) {
            let fp = await pool.query(`SELECT SUM(keuntungan) as total FROM transaction_details td JOIN transactions t ON td.transaction_id = t.id WHERE t.tipe_transaksi='PENJUALAN' AND DATE(t.tanggal) >= $1 AND DATE(t.tanggal) <= $2`, [start, end]);
            let fm = await pool.query(`SELECT SUM(total_transaksi) as total FROM transactions t WHERE t.tipe_transaksi='PENJUALAN' AND DATE(t.tanggal) >= $1 AND DATE(t.tanggal) <= $2`, [start, end]);
            let df = await pool.query(`SELECT COALESCE(SUM(harga_jual), 0) AS pemasukan, COALESCE(SUM(keuntungan), 0) AS profit FROM digital_sales WHERE DATE(tanggal) >= $1 AND DATE(tanggal) <= $2`, [start, end]);
            const dfRow = df.rows[0] || {};

            results.profitFilter = (Number(fp.rows[0]?.total) || 0) + (Number(dfRow.profit) || 0);
            results.pemasukanFilter = (Number(fm.rows[0]?.total) || 0) + (Number(dfRow.pemasukan) || 0);
        }

        res.json(results);
    } catch(err) { res.status(500).json({ error: err.message }); }
});

// Laporan Keuangan Bulanan
app.get('/api/reports/monthly', async (req, res) => {
    let { month } = req.query;
    if (!month) {
        const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
        month = nowWib.toISOString().slice(0, 7);
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
        return res.status(400).json({ error: 'Format bulan tidak valid. Gunakan YYYY-MM.' });
    }

    const startDate = `${month}-01`;
    try {
        const [txSummaryRes, profitSummaryRes, dailyRes, salesItemsRes, purchaseItemsRes, digitalItemsRes] = await Promise.all([
            pool.query(
                `SELECT
                    COALESCE(SUM(CASE WHEN tipe_transaksi = 'PENJUALAN' THEN total_transaksi ELSE 0 END), 0) AS total_penjualan,
                    COALESCE(SUM(CASE WHEN tipe_transaksi = 'PEMBELIAN' THEN total_transaksi ELSE 0 END), 0) AS total_pembelian,
                    COUNT(*) FILTER (WHERE tipe_transaksi = 'PENJUALAN') AS jumlah_penjualan,
                    COUNT(*) FILTER (WHERE tipe_transaksi = 'PEMBELIAN') AS jumlah_pembelian
                 FROM transactions
                 WHERE tanggal >= $1::timestamp AND tanggal < ($1::date + INTERVAL '1 month')::timestamp`,
                [startDate]
            ),
            pool.query(
                `SELECT COALESCE(SUM(td.keuntungan), 0) AS total_keuntungan
                 FROM transaction_details td
                 JOIN transactions t ON td.transaction_id = t.id
                 WHERE t.tipe_transaksi = 'PENJUALAN'
                   AND t.tanggal >= $1::timestamp AND t.tanggal < ($1::date + INTERVAL '1 month')::timestamp`,
                [startDate]
            ),
            pool.query(
                `WITH tx_daily AS (
                    SELECT
                        DATE(t.tanggal) AS tanggal,
                        COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'PENJUALAN' THEN t.total_transaksi ELSE 0 END), 0) AS penjualan,
                        COALESCE(SUM(CASE WHEN t.tipe_transaksi = 'PEMBELIAN' THEN t.total_transaksi ELSE 0 END), 0) AS pembelian
                    FROM transactions t
                    WHERE t.tanggal >= $1::timestamp AND t.tanggal < ($1::date + INTERVAL '1 month')::timestamp
                    GROUP BY DATE(t.tanggal)
                ),
                profit_daily AS (
                    SELECT
                        DATE(t.tanggal) AS tanggal,
                        COALESCE(SUM(td.keuntungan), 0) AS keuntungan
                    FROM transaction_details td
                    JOIN transactions t ON td.transaction_id = t.id
                    WHERE t.tipe_transaksi = 'PENJUALAN'
                      AND t.tanggal >= $1::timestamp AND t.tanggal < ($1::date + INTERVAL '1 month')::timestamp
                    GROUP BY DATE(t.tanggal)
                ),
                phys_daily AS (
                    SELECT
                        d.tanggal,
                        d.penjualan,
                        d.pembelian,
                        COALESCE(p.keuntungan, 0) AS keuntungan
                    FROM tx_daily d
                    LEFT JOIN profit_daily p ON d.tanggal = p.tanggal
                ),
                dig_daily AS (
                    SELECT
                        DATE(ds.tanggal) AS tanggal,
                        COALESCE(SUM(ds.harga_jual), 0) AS penjualan,
                        COALESCE(SUM(ds.keuntungan), 0) AS keuntungan
                    FROM digital_sales ds
                    WHERE ds.tanggal >= $1::timestamp AND ds.tanggal < ($1::date + INTERVAL '1 month')::timestamp
                    GROUP BY DATE(ds.tanggal)
                )
                SELECT
                    TO_CHAR(COALESCE(ph.tanggal, dg.tanggal), 'YYYY-MM-DD') AS tanggal,
                    COALESCE(ph.penjualan, 0) + COALESCE(dg.penjualan, 0) AS penjualan,
                    COALESCE(ph.pembelian, 0) AS pembelian,
                    COALESCE(ph.keuntungan, 0) + COALESCE(dg.keuntungan, 0) AS keuntungan
                FROM phys_daily ph
                FULL OUTER JOIN dig_daily dg ON ph.tanggal = dg.tanggal
                ORDER BY COALESCE(ph.tanggal, dg.tanggal) ASC`,
                [startDate]
            ),
            pool.query(
                `SELECT
                    t.id AS transaction_id,
                    t.tanggal,
                    i.nama_produk,
                    i.merek,
                    td.jumlah,
                    td.harga_satuan,
                    (td.jumlah * td.harga_satuan) AS subtotal,
                    td.keuntungan
                 FROM transaction_details td
                 JOIN transactions t ON td.transaction_id = t.id
                 JOIN items i ON td.item_id = i.id
                 WHERE t.tipe_transaksi = 'PENJUALAN'
                   AND t.tanggal >= $1::timestamp AND t.tanggal < ($1::date + INTERVAL '1 month')::timestamp
                 ORDER BY t.tanggal ASC, td.id ASC`,
                [startDate]
            ),
            pool.query(
                `SELECT
                    t.id AS transaction_id,
                    t.tanggal,
                    i.nama_produk,
                    i.merek,
                    td.jumlah,
                    td.harga_satuan,
                    (td.jumlah * td.harga_satuan) AS subtotal
                 FROM transaction_details td
                 JOIN transactions t ON td.transaction_id = t.id
                 JOIN items i ON td.item_id = i.id
                 WHERE t.tipe_transaksi = 'PEMBELIAN'
                   AND t.tanggal >= $1::timestamp AND t.tanggal < ($1::date + INTERVAL '1 month')::timestamp
                 ORDER BY t.tanggal ASC, td.id ASC`,
                [startDate]
            ),
            pool.query(
                `SELECT
                    id,
                    tanggal,
                    jenis_produk,
                    nominal,
                    tujuan,
                    harga_modal,
                    harga_jual,
                    keuntungan,
                    catatan
                 FROM digital_sales
                 WHERE tanggal >= $1::timestamp AND tanggal < ($1::date + INTERVAL '1 month')::timestamp
                 ORDER BY tanggal ASC, id ASC`,
                [startDate]
            )
        ]);

        const txSum = txSummaryRes.rows[0] || {};
        const digitalSales = digitalItemsRes.rows.map((r) => ({
            id: Number(r.id),
            tanggal: r.tanggal,
            jenis_produk: r.jenis_produk,
            nominal: Number(r.nominal) || 0,
            tujuan: r.tujuan || '-',
            harga_modal: Number(r.harga_modal) || 0,
            harga_jual: Number(r.harga_jual) || 0,
            keuntungan: Number(r.keuntungan) || 0,
            catatan: r.catatan || ''
        }));

        const totalPenjualanDigital = digitalSales.reduce((s, d) => s + d.harga_jual, 0);
        const totalModalDigital = digitalSales.reduce((s, d) => s + d.harga_modal, 0);
        const totalKeuntunganDigital = digitalSales.reduce((s, d) => s + d.keuntungan, 0);
        const jumlahTransaksiDigital = digitalSales.length;

        const physSales = Number(txSum.total_penjualan) || 0;
        const physProfit = Number(profitSummaryRes.rows[0]?.total_keuntungan) || 0;
        const physSalesCount = Number(txSum.jumlah_penjualan) || 0;

        res.json({
            month,
            summary: {
                totalPenjualan: physSales + totalPenjualanDigital,
                totalPembelian: Number(txSum.total_pembelian) || 0,
                totalKeuntungan: physProfit + totalKeuntunganDigital,
                jumlahTransaksiPenjualan: physSalesCount + jumlahTransaksiDigital,
                jumlahTransaksiPembelian: Number(txSum.jumlah_pembelian) || 0,
                totalPenjualanDigital,
                totalModalDigital,
                totalKeuntunganDigital,
                jumlahTransaksiDigital
            },
            daily: dailyRes.rows.map((r) => ({
                tanggal: r.tanggal,
                penjualan: Number(r.penjualan) || 0,
                pembelian: Number(r.pembelian) || 0,
                keuntungan: Number(r.keuntungan) || 0
            })),
            salesItems: salesItemsRes.rows.map((r) => ({
                transaction_id: Number(r.transaction_id),
                tanggal: r.tanggal,
                nama_produk: r.nama_produk,
                merek: r.merek || '-',
                jumlah: Number(r.jumlah) || 0,
                harga_satuan: Number(r.harga_satuan) || 0,
                subtotal: Number(r.subtotal) || 0,
                keuntungan: Number(r.keuntungan) || 0
            })),
            purchaseItems: purchaseItemsRes.rows.map((r) => ({
                transaction_id: Number(r.transaction_id),
                tanggal: r.tanggal,
                nama_produk: r.nama_produk,
                merek: r.merek || '-',
                jumlah: Number(r.jumlah) || 0,
                harga_satuan: Number(r.harga_satuan) || 0,
                subtotal: Number(r.subtotal) || 0
            })),
            digitalSales
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
