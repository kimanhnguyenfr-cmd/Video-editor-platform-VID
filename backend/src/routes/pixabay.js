// Groundwork for the "Script → Video" feature: takes a marketing script,
// splits it into lines, finds a matching free Pixabay video clip for each
// line, and returns everything the frontend needs to auto-build a timeline
// (clip URL, estimated duration, and the line of text to overlay on it).
//
// This does NOT touch background music — Pixabay does not expose an
// official public API for its Music library (only Images and Videos are
// documented), so audio remains something the user adds manually via the
// existing "+ Add audio track" upload in the editor.

const express = require('express');
const config = require('../config');
const { splitScript, extractKeyword, estimateReadSeconds } = require('../services/scriptParser');
const { searchVideos, pickVideoFileUrl, downloadVideo } = require('../services/pixabay');

const router = express.Router();

// POST /api/pixabay/generate-from-script  { script, wordsPerMinute? }
router.post('/generate-from-script', async (req, res) => {
  if (!config.pixabayApiKey) {
    return res.status(500).json({ error: 'PIXABAY_API_KEY is not configured on the server. Add it to .env and restart.' });
  }

  const { script, wordsPerMinute } = req.body;
  if (!script || !String(script).trim()) {
    return res.status(400).json({ error: 'script is required' });
  }

  const lines = splitScript(script).slice(0, 20); // sane cap per generation
  if (lines.length === 0) {
    return res.status(400).json({ error: 'Could not find any sentences in that script' });
  }

  const results = [];
  const errors = [];

  for (const line of lines) {
    const keyword = extractKeyword(line);
    try {
      const hits = await searchVideos(keyword, 3);
      const hit = hits[0];
      if (!hit) {
        errors.push({ line, keyword, error: 'No matching Pixabay video found' });
        continue;
      }
      const remoteUrl = pickVideoFileUrl(hit);
      if (!remoteUrl) {
        errors.push({ line, keyword, error: 'Pixabay result had no usable video file' });
        continue;
      }
      const localPath = await downloadVideo(remoteUrl, hit.id);
      const relativeUrl = '/storage/pixabay-cache/' + require('path').basename(localPath);

      results.push({
        text: line,
        keyword,
        estDuration: estimateReadSeconds(line, wordsPerMinute || 150),
        sourceDuration: hit.duration || null,
        videoUrl: relativeUrl,
        pixabayId: hit.id,
        pixabayPageUrl: hit.pageURL || null
      });
    } catch (err) {
      console.error('[pixabay/generate-from-script]', err.message);
      errors.push({ line, keyword, error: err.message });
    }
  }

  res.json({ clips: results, errors, totalLines: lines.length });
});

module.exports = router;
