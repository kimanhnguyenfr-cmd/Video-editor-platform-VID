// Exécute db/schema.sql contre la base configurée dans DATABASE_URL.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8');
  console.log('[migrate] Application du schéma...');
  await pool.query(sql);
  console.log('[migrate] Terminé.');
  await pool.end();
}

main().catch((err) => {
  console.error('[migrate] Échec :', err);
  process.exit(1);
});
