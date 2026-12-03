const { spawn } = require('child_process');

/**
 * Convertit un fichier WebM (issu de MediaRecorder côté navigateur) en MP4
 * (H.264/AAC, faststart pour la lecture progressive / réseaux sociaux).
 *
 * Commande validée manuellement :
 *   ffmpeg -i input.webm -c:v libx264 -preset veryfast -crf 23 \
 *          -c:a aac -movflags +faststart output.mp4
 *
 * @param {string} inputPath  chemin du .webm source
 * @param {string} outputPath chemin du .mp4 de sortie
 * @param {(percent: number) => void} onProgress callback optionnel (0-100)
 */
function convertWebmToMp4(inputPath, outputPath, onProgress) {
  return new Promise((resolve, reject) => {
    const ffmpegBin = process.env.FFMPEG_PATH || 'ffmpeg';
    const args = [
      '-y',
      '-i', inputPath,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-c:a', 'aac',
      '-movflags', '+faststart',
      outputPath
    ];

    const proc = spawn(ffmpegBin, args);
    let stderr = '';

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      // ffmpeg écrit sa progression sur stderr, ex: "time=00:00:01.20"
      const match = /time=(\d+):(\d+):(\d+\.\d+)/.exec(chunk.toString());
      if (match && onProgress) {
        const seconds = (+match[1]) * 3600 + (+match[2]) * 60 + parseFloat(match[3]);
        onProgress(seconds); // le caller convertit en % s'il connaît la durée totale
      }
    });

    proc.on('error', (err) => reject(err));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ outputPath });
      } else {
        reject(new Error(`ffmpeg a quitté avec le code ${code}\n${stderr.slice(-2000)}`));
      }
    });
  });
}

module.exports = { convertWebmToMp4 };
