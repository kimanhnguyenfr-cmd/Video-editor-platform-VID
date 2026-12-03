const { spawn } = require('child_process');

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args);
    let stdout = '', stderr = '';
    proc.stdout.on('data', (d) => (stdout += d));
    proc.stderr.on('data', (d) => (stderr += d));
    proc.on('error', reject);
    proc.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** Durée du fichier vidéo, en secondes. */
async function getDuration(path) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', path
  ]);
  return parseFloat(stdout.trim());
}

/**
 * Repère les portions "silencieuses" de la piste audio via le filtre ffmpeg
 * silencedetect, puis en déduit les portions "vivantes" (le complément).
 * C'est une heuristique simple basée sur le volume audio — pas un modèle
 * de détection de moments forts, mais un signal honnête et peu coûteux :
 * on évite de couper en plein silence/blanc.
 */
async function findLoudSegments(path, duration) {
  const { stderr } = await run('ffmpeg', [
    '-i', path, '-af', 'silencedetect=noise=-30dB:d=0.5', '-f', 'null', '-'
  ]);

  const silences = [];
  let start = null;
  for (const line of stderr.split('\n')) {
    const s = /silence_start:\s*([\d.]+)/.exec(line);
    const e = /silence_end:\s*([\d.]+)/.exec(line);
    if (s) start = parseFloat(s[1]);
    if (e && start !== null) {
      silences.push([start, parseFloat(e[1])]);
      start = null;
    }
  }

  if (silences.length === 0) {
    return [[0, duration]]; // pas de silence détecté : toute la vidéo est "vivante"
  }

  const loud = [];
  let cursor = 0;
  for (const [s, e] of silences) {
    if (s > cursor) loud.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < duration) loud.push([cursor, duration]);
  return loud.length > 0 ? loud : [[0, duration]];
}

/** Fenêtre [start, start+targetLen] centrée sur le plus long segment "vivant". */
function bestWindow(loudSegments, duration, targetLen) {
  const best = loudSegments.reduce((a, b) =>
    (b[1] - b[0]) > (a[1] - a[0]) ? b : a
  );
  const center = (best[0] + best[1]) / 2;
  let start = center - targetLen / 2;
  start = Math.max(0, Math.min(start, duration - targetLen));
  return { start: Math.max(0, start), duration: Math.min(targetLen, duration) };
}

/** Découpe un extrait [start, start+duration] en ré-encodant (coupe précise à l'image près). */
async function cutClip(inputPath, start, duration, outputPath) {
  const { code, stderr } = await run('ffmpeg', [
    '-y', '-ss', String(start), '-i', inputPath, '-t', String(duration),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
    '-c:a', 'aac', '-movflags', '+faststart', outputPath
  ]);
  if (code !== 0) throw new Error('ffmpeg a échoué : ' + stderr.slice(-1000));
  return outputPath;
}

module.exports = { getDuration, findLoudSegments, bestWindow, cutClip };
