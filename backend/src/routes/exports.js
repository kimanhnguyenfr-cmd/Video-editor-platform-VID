const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { pool } = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { convertWebmToMp4 } = require('../services/ffmpeg');

const router = express.Router();

const storageDir = path.resolve(process.env.STORAGE_DIR || './storage', 'exports');
fs.mkdirSync(storageDir, { recursive: true });
const upload = multer({ dest: storageDir });

// POST /api/exports
// multipart/form-data : file (le .webm généré par l'éditeur), aspectRatio, templateId (optionnel)
router.post('/', requireAuth, upload.single('file'), async (req, res) => {
  const { aspectRatio, templateId } = req.body;
  if (!req.file || !aspectRatio) {
    return res.status(400).json({ error: 'file et aspectRatio sont requis' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO export_jobs (user_id, template_id, aspect_ratio, source_path, status)
       VALUES ($1, $2, $3, $4, 'queued')
       RETURNING *`,
      [req.user.id, templateId || null, aspectRatio, req.file.path]
    );
    const job = result.rows[0];

    // Traitement asynchrone : on répond tout de suite avec l'id du job,
    // le client interroge GET /api/exports/:id pour suivre la progression.
    processJob(job.id).catch((err) => {
      console.error('[exports/process] échec non rattrapé', err);
    });

    res.status(202).json({ job });
  } catch (err) {
    console.error('[exports/create]', err);
    res.status(500).json({ error: "Server error while creating the export" });
  }
});

// GET /api/exports/:id
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM export_jobs WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Export introuvable' });
    }
    res.json({ job: result.rows[0] });
  } catch (err) {
    console.error('[exports/get]', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/exports/:id/download
router.get('/:id/download', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM export_jobs WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    const job = result.rows[0];
    if (!job || job.status !== 'done' || !job.output_path) {
      return res.status(404).json({ error: 'The exported file is not ready yet' });
    }
    res.download(job.output_path, `vid-export-${job.aspect_ratio.replace('/', 'x')}.mp4`);
  } catch (err) {
    console.error('[exports/download]', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

async function processJob(jobId) {
  const { rows } = await pool.query('SELECT * FROM export_jobs WHERE id = $1', [jobId]);
  const job = rows[0];
  if (!job) return;

  await pool.query("UPDATE export_jobs SET status = 'processing' WHERE id = $1", [jobId]);

  const outputPath = job.source_path.replace(/\.webm$/, '') + '.mp4';

  try {
    await convertWebmToMp4(job.source_path, outputPath, () => {
      // Pour une vraie barre de progression, comparer le temps encodé
      // à la durée totale du fichier source (récupérable via ffprobe).
    });
    await pool.query(
      `UPDATE export_jobs SET status = 'done', output_path = $2, progress = 100, completed_at = now()
       WHERE id = $1`,
      [jobId, outputPath]
    );
  } catch (err) {
    console.error('[exports/processJob]', err);
    await pool.query(
      "UPDATE export_jobs SET status = 'failed', error_message = $2 WHERE id = $1",
      [jobId, String(err.message || err)]
    );
  }
}

module.exports = router;
