// Groundwork for suggesting a free background music track (Jamendo).
//
// IMPORTANT LICENSE NOTE (also shown in the frontend UI): Jamendo's free API
// tier is for non-commercial use only. Since VID is a marketing tool, any
// track suggested here should be treated as a PREVIEW — a real commercial
// video needs a paid Jamendo Licensing subscription (or a different
// commercially-licensed source) before it ships to an end client.

const express = require('express');
const config = require('../config');

const router = express.Router();

// GET /api/jamendo/search?mood=corporate
router.get('/search', async (req, res) => {
  if (!config.jamendoClientId) {
    return res.status(500).json({ error: 'JAMENDO_CLIENT_ID is not configured on the server. Add it to .env and restart.' });
  }
  const mood = req.query.mood || 'corporate';
  try {
    const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(config.jamendoClientId)}` +
      `&format=json&limit=6&tags=${encodeURIComponent(mood)}&include=musicinfo&audioformat=mp32`;
    const resp = await fetch(url);
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`Jamendo API error ${resp.status}: ${text || resp.statusText}`);
    }
    const data = await resp.json();
    const tracks = (data.results || []).map((t) => ({
      id: t.id,
      name: t.name,
      artist: t.artist_name,
      previewUrl: t.audio, // Jamendo's own CDN URL — served straight to the browser
      durationSec: t.duration,
      jamendoPageUrl: `https://www.jamendo.com/track/${t.id}`
    }));
    res.json({ tracks, license: 'non-commercial-preview-only' });
  } catch (err) {
    console.error('[jamendo/search]', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
