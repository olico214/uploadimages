const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

// --- 1. CONFIGURACIÓN DE ARCHIVOS ESTÁTICOS ---
// Esto permite acceder a las imágenes vía: http://midominio.com:4000/fotos-xv/imagen.jpg
// Mapeamos la ruta URL '/fotos-xv' a la carpeta física local
app.use('/fotos-xv', express.static(path.join(__dirname, 'public/fotos-xv')));

// --- 2. CONFIGURACIÓN DE MULTER (GUARDAR LOCALMENTE) ---
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Guardamos dentro de la carpeta del proyecto API
        const uploadPath = path.join(__dirname, 'public', 'fotos-xv');

        // Si la carpeta no existe, la crea automáticamente
        if (!fs.existsSync(uploadPath)) {
            fs.mkdirSync(uploadPath, { recursive: true });
        }
        cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
        // Generar nombre único para no sobrescribir
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

// --- CONEXIÓN DB ---
const db = mysql.createPool({
    uri: 'mysql://u835880732_quince:w%3AIdUP%3DW3@srv650.hstgr.io:3306/u835880732_quince',
    waitForConnections: true,
    connectionLimit: 10,
    ssl: { rejectUnauthorized: false }
});

// --- RUTAS ---

app.post('/upload', upload.array('images'), async (req, res) => {
    // Si no hay archivos, error
    if (!req.files || req.files.length === 0) {
        return res.status(400).send('No files uploaded');
    }

    const { category_id } = req.body;
    const catId = category_id || 1; // Default categoría 1 si no envían nada

    try {
        // Preparamos todas las inserciones a la BD en paralelo
        const insertPromises = req.files.map(file => {
            const webUrl = `/fotos-xv/${file.filename}`;
            // Retornamos la promesa de la query
            return db.query('INSERT INTO images (url, category_id) VALUES (?, ?)', [webUrl, catId]);
        });

        // Esperamos a que TODAS se guarden en MySQL
        await Promise.all(insertPromises);

        res.json({ success: true, count: req.files.length, message: "Imágenes guardadas" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
});

// Obtener imágenes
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

// Obtener Categorías
app.get('/categories', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM categories');
        res.json(rows);
    } catch (err) { res.status(500).send(err.message); }
});

// Toggle Solicitud de Edición
app.put('/images/:id/toggle-edit', async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT is_requested FROM images WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).send('Image not found');

        const newState = !rows[0].is_requested;
        await db.query('UPDATE images SET is_requested = ? WHERE id = ?', [newState, id]);

        res.json({ success: true, is_requested: newState });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// --- RUTAS NUEVAS (COMENTARIOS Y ELIMINAR) ---

// 1. Toggle Solicitud de Eliminación (Parecido al de edición)
app.put('/images/:id/toggle-delete', async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT is_deletion_requested FROM images WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).send('Image not found');

        const newState = !rows[0].is_deletion_requested;
        await db.query('UPDATE images SET is_deletion_requested = ? WHERE id = ?', [newState, id]);

        res.json({ success: true, is_deletion_requested: newState });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Obtener Comentarios de una imagen
app.get('/images/:id/comments', async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT * FROM comments WHERE image_id = ? ORDER BY created_at DESC', [id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. Publicar un Comentario
app.post('/images/:id/comments', async (req, res) => {
    const { id } = req.params;
    const { author, text } = req.body;

    if (!text) return res.status(400).json({ error: "El comentario no puede estar vacío" });

    try {
        await db.query('INSERT INTO comments (image_id, author, text) VALUES (?, ?, ?)', [id, author || 'Invitado', text]);

        // Devolvemos el comentario creado para actualizar el frontend rápido
        res.json({ success: true, comment: { author: author || 'Invitado', text, created_at: new Date() } });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Iniciar servidor
app.listen(4000, () => {
    console.log('API corriendo en el puerto 4000');
});