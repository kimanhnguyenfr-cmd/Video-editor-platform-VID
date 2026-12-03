// Lightweight CSV logger — no external dependency required.
//
// This is intentionally simple: it appends one row per event to a .csv file
// under storage/leads/. Any spreadsheet app (Excel, Google Sheets, Numbers)
// opens .csv files natively, so this is a reasonable "basic version" of
// "save signups/plan interest to an Excel file" without pulling in a heavy
// xlsx-writing dependency for an MVP.
//
// Suggested next steps for a developer picking this up:
//   - Swap this for a real spreadsheet using the 'exceljs' npm package if a
//     true .xlsx file (with multiple sheets, formatting, etc.) is needed.
//   - Or, more robustly for production: write to a `leads` table in Postgres
//     (a `leads` table alongside `users` in db/schema.sql) and generate the
//     Excel export on demand from that table instead of appending to a flat
//     file — this avoids concurrent-write issues at higher volume.

const fs = require('fs');
const path = require('path');
const config = require('../config');

const LEADS_DIR = path.resolve(config.storageDir, 'leads');

function ensureLeadsDir() {
  if (!fs.existsSync(LEADS_DIR)) {
    fs.mkdirSync(LEADS_DIR, { recursive: true });
  }
}

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/**
 * Appends one row to storage/leads/<fileName>.csv, writing the header row
 * first if the file doesn't exist yet.
 * @param {string} fileName e.g. 'signups' -> storage/leads/signups.csv
 * @param {string[]} headers column names, only used the first time the file is created
 * @param {Object} row plain object whose keys should match `headers`
 */
function appendCsvRow(fileName, headers, row) {
  ensureLeadsDir();
  const filePath = path.join(LEADS_DIR, fileName + '.csv');
  const isNewFile = !fs.existsSync(filePath);
  const line = headers.map((h) => csvEscape(row[h])).join(',') + '\n';
  if (isNewFile) {
    fs.writeFileSync(filePath, headers.map(csvEscape).join(',') + '\n' + line, 'utf8');
  } else {
    fs.appendFileSync(filePath, line, 'utf8');
  }
  return filePath;
}

module.exports = { appendCsvRow, LEADS_DIR };
