const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { getDuration, findLoudSegments, bestWindow } = require('../services/autoclip');

const router = express.Router();

const storageDir = path.resolve(process.env.STORAGE_DIR || './storage', 'tmp-analyze');
fs.mkdirSync(storageDir, { recursive: true });
const upload = multer({ dest: storageDir });

const MAX_SOURCE_SECONDS = 60;
const TARGET_DURATIONS = [10, 20, 30];

// POST /api/analyze-highlights  (multipart/form-data: file)
// Répond directement avec les fenêtres [start, duration] recommandées pour
// 10s / 20s / 30s, basées sur la portion la plus "vivante" de l'audio.
// Ne persiste rien : le fichier temporaire est supprimé après analyse.
router.post('/', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'file est requis' });
  }

  const cleanup = () => fs.unlink(req.file.path, () => {});

  let duration;
  try {
    duration = await getDuration(req.file.path);
  } catch (err) {
    cleanup();
    return res.status(400).json({ error: 'Could not read this video file' });
  }

  if (duration > MAX_SOURCE_SECONDS + 1) {
    cleanup();
    return res.status(400).json({
      error: `Video too long (${duration.toFixed(1)}s) — ${MAX_SOURCE_SECONDS}s maximum`
    });
  }

  try {
    const loudSegments = await findLoudSegments(req.file.path, duration);
    const windows = {};
    for (const target of TARGET_DURATIONS) {
      const effectiveTarget = Math.min(target, duration);
      windows[target] = bestWindow(loudSegments, duration, effectiveTarget);
    }
    res.json({ duration, windows });
  } catch (err) {
    console.error('[analyze-highlights]', err);
    res.status(500).json({ error: "Erreur lors de l'analyse audio" });
  } finally {
    cleanup();
  }
});

module.exports = router;
