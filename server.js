const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors()); // Permite que Next.js (puerto 3000) hable con este API
app.use(express.json());

// --- CONFIGURACIÓN DE STORAGE (MULTER) ---
// Guardaremos las fotos directamente en la carpeta public de Next.js para servirlas fácil
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Ajusta esta ruta para que apunte a tu carpeta public/fotos-xv en Next.js
        const uploadPath = path.join(__dirname, '../public/fotos-xv');
        if (!fs.existsSync(uploadPath)) fs.mkdirSync(uploadPath, { recursive: true });
        cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// --- CONEXIÓN DB ---
const db = mysql.createPool({
    uri: process.env.DATABASE_URL || 'mysql://u835880732_quince:w%3AIdUP%3DW3@srv650.hstgr.io:3306/u835880732_quince',
    waitForConnections: true,
    connectionLimit: 10,
    ssl: { rejectUnauthorized: false } // Necesario para Hostinger externo
});

// --- RUTAS ---

// 1. Obtener imágenes (con filtro opcional de categoría)
app.get('/images', async (req, res) => {
    try {
        const { category_id } = req.query;
        let query = 'SELECT * FROM images';
        let params = [];

        if (category_id && category_id !== 'all') {
            query += ' WHERE category_id = ?';
            params.push(category_id);
        }

        query += ' ORDER BY created_at DESC';
        const [rows] = await db.query(query, params);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Obtener Categorías
app.get('/categories', async (req, res) => {
    const [rows] = await db.query('SELECT * FROM categories');
    res.json(rows);
});

// 3. Crear Categoría
app.post('/categories', async (req, res) => {
    const { name } = req.body;
    try {
        const [result] = await db.query('INSERT INTO categories (name) VALUES (?)', [name]);
        res.json({ id: result.insertId, name });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 4. Subir Imagen
app.post('/upload', upload.single('image'), async (req, res) => {
    if (!req.file) return res.status(400).send('No file uploaded');

    const { category_id } = req.body;
    const webUrl = `/fotos-xv/${req.file.filename}`; // Ruta relativa para Next.js

    try {
        await db.query('INSERT INTO images (url, category_id) VALUES (?, ?)', [webUrl, category_id || null]);
        res.json({ success: true, url: webUrl });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 5. Toggle Solicitud de Edición (IMPORTANTE)
app.put('/images/:id/toggle-edit', async (req, res) => {
    const { id } = req.params;
    try {
        // Primero obtenemos el estado actual
        const [rows] = await db.query('SELECT is_requested FROM images WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).send('Image not found');

        const newState = !rows[0].is_requested;

        // Actualizamos
        await db.query('UPDATE images SET is_requested = ? WHERE id = ?', [newState, id]);

        res.json({ success: true, is_requested: newState });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(4000, () => {
    console.log('API corriendo en http://localhost:4000');
});