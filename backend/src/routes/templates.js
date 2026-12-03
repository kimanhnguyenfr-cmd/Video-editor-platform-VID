const express = require('express');
const path = require('path');
const multer = require('multer');
const { pool } = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

const storageDir = path.resolve(process.env.STORAGE_DIR || './storage', 'templates');
const upload = multer({ dest: storageDir });

// GET /api/templates?category=interview
// Public (tout utilisateur connecté peut parcourir les modèles publiés)
router.get('/', requireAuth, async (req, res) => {
  const { category } = req.query;
  try {
    const params = [];
    let query = 'SELECT id, name, category, description, thumbnail_url, layers, created_at FROM templates WHERE is_published = true';
    if (category) {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }
    query += ' ORDER BY created_at DESC';
    const result = await pool.query(query, params);
    res.json({ templates: result.rows });
  } catch (err) {
    console.error('[templates/list]', err);
    res.status(500).json({ error: 'Server error while fetching templates' });
  }
});

// GET /api/templates/:id
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM templates WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }
    res.json({ template: result.rows[0] });
  } catch (err) {
    console.error('[templates/get]', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/templates  (admin uniquement)
// multipart/form-data : thumbnail (fichier image/vecteur) + champs texte
// "layers" doit être une chaîne JSON décrivant les calques par ratio
router.post('/', requireAuth, requireAdmin, upload.single('thumbnail'), async (req, res) => {
  const { name, category, description, layers } = req.body;
  if (!name || !category || !layers) {
    return res.status(400).json({ error: 'name, category et layers sont requis' });
  }
  let parsedLayers;
  try {
    parsedLayers = JSON.parse(layers);
  } catch (err) {
    return res.status(400).json({ error: 'layers must be valid JSON' });
  }
  const thumbnailUrl = req.file ? `/storage/templates/${req.file.filename}` : null;
  try {
    const result = await pool.query(
      `INSERT INTO templates (name, category, description, thumbnail_url, layers, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name, category, description || null, thumbnailUrl, parsedLayers, req.user.id]
    );
    res.status(201).json({ template: result.rows[0] });
  } catch (err) {
    console.error('[templates/create]', err);
    res.status(500).json({ error: 'Server error while creating the template' });
  }
});

// DELETE /api/templates/:id (admin uniquement)
router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    await pool.query('DELETE FROM templates WHERE id = $1', [req.params.id]);
    res.status(204).end();
  } catch (err) {
    console.error('[templates/delete]', err);
    res.status(500).json({ error: 'Erreur serveur lors de la suppression' });
  }
});

module.exports = router;
