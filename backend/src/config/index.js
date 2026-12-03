// Point d'entrée unique pour toute la configuration de l'application.
// Un développeur qui reprend ce projet peut lire ce seul fichier pour savoir
// quelles variables d'environnement existent, à quoi elles servent, et
// quelle valeur par défaut est utilisée si elles sont absentes.
//
// Toutes les valeurs par défaut ci-dessous sont pensées pour le développement
// local uniquement — ne jamais les utiliser telles quelles en production
// (voir README.md, section "Déploiement").

require('dotenv').config();

const config = {
  // ---- Serveur ----
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 4000,

  // ---- Base de données ----
  databaseUrl: process.env.DATABASE_URL,

  // ---- Authentification ----
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  googleClientId: process.env.GOOGLE_CLIENT_ID || null,

  // ---- Stockage fichiers ----
  storageDir: process.env.STORAGE_DIR || './storage',
  maxUploadSizeMb: parseInt(process.env.MAX_UPLOAD_SIZE_MB, 10) || 500,

  // ---- FFmpeg ----
  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',

  // ---- Email (essai gratuit 7 jours) ----
  smtp: {
    host: process.env.SMTP_HOST || null,
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || null,
    pass: process.env.SMTP_PASS || null,
    from: process.env.SMTP_FROM || null
  },

  // ---- Pixabay (feature "Script → Video") ----
  pixabayApiKey: process.env.PIXABAY_API_KEY || null,

  // ---- Jamendo (feature "suggest free music" in Automatic assembly) ----
  // Free tier client_id, non-commercial use only — see README for the
  // commercial-licensing caveat before using suggested tracks in real videos.
  jamendoClientId: process.env.JAMENDO_CLIENT_ID || null
};

// Garde-fou simple : on avertit (sans bloquer le démarrage en dev) si une
// variable critique manque, plutôt que de laisser une erreur cryptique
// apparaître plus tard au premier appel réseau/DB.
function checkRequiredConfig() {
  const missing = [];
  if (!config.databaseUrl) missing.push('DATABASE_URL');
  if (config.env === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
    missing.push('JWT_SECRET (valeur par défaut détectée en production)');
  }
  if (missing.length > 0) {
    console.warn('[config] Variables manquantes ou non configurées : ' + missing.join(', '));
  }
}

checkRequiredConfig();

module.exports = config;
