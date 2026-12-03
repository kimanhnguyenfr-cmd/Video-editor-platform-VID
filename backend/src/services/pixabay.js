// Wrapper around the Pixabay REST API (video search) + a small helper to
// download the chosen clip to our own storage.
//
// Why download instead of hotlinking the Pixabay CDN URL directly?
//   1. Pixabay's own docs recommend storing videos on your server rather
//      than relying on permanent hotlinking.
//   2. The frontend export pipeline captures the <video> element onto a
//      <canvas> (canvas.captureStream()) to produce the final MP4. That only
//      works if the video is same-origin or served with permissive CORS
//      headers — serving it from our own /storage route guarantees that,
//      whereas relying on Pixabay's CDN CORS behavior would be fragile.

const fs = require('fs');
const path = require('path');
const https = require('https');
const config = require('../config');

const PIXABAY_VIDEO_ENDPOINT = 'https://pixabay.com/api/videos/';
const CACHE_DIR = path.resolve(config.storageDir, 'pixabay-cache');

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
}

/**
 * Searches Pixabay videos for a keyword. Returns the raw `hits` array from
 * the API (empty array if nothing found or the key isn't configured).
 */
async function searchVideos(keyword, perPage = 3) {
  if (!config.pixabayApiKey) {
    throw new Error('PIXABAY_API_KEY is not configured on the server (.env)');
  }
  const url = `${PIXABAY_VIDEO_ENDPOINT}?key=${encodeURIComponent(config.pixabayApiKey)}` +
    `&q=${encodeURIComponent(keyword)}&per_page=${perPage}&safesearch=true`;

  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Pixabay API error ${res.status}: ${text || res.statusText}`);
  }
  const data = await res.json();
  return data.hits || [];
}

/**
 * Picks the "medium" quality rendition of a Pixabay video hit (good balance
 * of file size vs quality for a web editor) — falls back to whatever is
 * available.
 */
function pickVideoFileUrl(hit) {
  const v = hit.videos || {};
  return (v.medium && v.medium.url) || (v.small && v.small.url) || (v.tiny && v.tiny.url) || (v.large && v.large.url) || null;
}

/**
 * Downloads a remote video URL into storage/pixabay-cache/<pixabayId>.mp4
 * and returns the local path. Skips the download if already cached.
 */
function downloadVideo(remoteUrl, pixabayId) {
  ensureCacheDir();
  const destPath = path.join(CACHE_DIR, `${pixabayId}.mp4`);
  if (fs.existsSync(destPath)) return Promise.resolve(destPath);

  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);
    https.get(remoteUrl, (response) => {
      if (response.statusCode !== 200) {
        file.close();
        fs.unlink(destPath, () => {});
        reject(new Error(`Pixabay video download failed with status ${response.statusCode}`));
        return;
      }
      response.pipe(file);
      file.on('finish', () => file.close(() => resolve(destPath)));
    }).on('error', (err) => {
      file.close();
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

module.exports = { searchVideos, pickVideoFileUrl, downloadVideo, CACHE_DIR };
