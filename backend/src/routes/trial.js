const express = require('express');
const { pool } = require('../db/pool');
const { signToken } = require('../utils/jwt');
const { sendVerificationCode, smtpConfigured } = require('../services/email');
const { appendCsvRow } = require('../services/csvLog');

const SIGNUP_HEADERS = ['timestamp', 'email', 'source'];

const router = express.Router();

// In-memory store for pending verification codes.
// Fine for a single-instance MVP; move to Redis/DB for multi-instance production.
const pendingCodes = new Map(); // email -> { code, expiresAt }

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000)); // 6 digits
}

// POST /api/auth/trial/start  { email }
router.post('/start', async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'email is required' });
  }
  const code = generateCode();
  pendingCodes.set(email, { code, expiresAt: Date.now() + CODE_TTL_MS });

  try {
    const result = await sendVerificationCode(email, code);
    const response = { sent: result.sent };
    if (result.dev) {
      // Dev convenience only: lets you test the flow without real SMTP configured.
      response.devCode = code;
      response.devNote = 'No SMTP configured on the server — this code is only returned because email sending is not set up yet.';
    }
    res.json(response);
  } catch (err) {
    console.error('[trial/start]', err);
    res.status(500).json({ error: 'Could not send the verification email' });
  }
});

// POST /api/auth/trial/verify  { email, code }
router.post('/verify', async (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) {
    return res.status(400).json({ error: 'email and code are required' });
  }
  const pending = pendingCodes.get(email);
  if (!pending || pending.code !== String(code) || Date.now() > pending.expiresAt) {
    return res.status(401).json({ error: 'Invalid or expired code' });
  }
  pendingCodes.delete(email);

  try {
    let result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    let user = result.rows[0];

    if (!user) {
      const insert = await pool.query(
        `INSERT INTO users (email, trial_started_at, trial_ends_at)
         VALUES ($1, now(), now() + interval '7 days')
         RETURNING id, email, company_name, role, trial_started_at, trial_ends_at, created_at`,
        [email]
      );
      user = insert.rows[0];
      try {
        appendCsvRow('signups', SIGNUP_HEADERS, {
          timestamp: new Date().toISOString(),
          email,
          source: 'trial'
        });
      } catch (logErr) {
        console.error('[trial/verify] could not log signup to CSV', logErr);
      }
    } else if (!user.trial_started_at) {
      const update = await pool.query(
        `UPDATE users SET trial_started_at = now(), trial_ends_at = now() + interval '7 days'
         WHERE id = $1
         RETURNING id, email, company_name, role, trial_started_at, trial_ends_at, created_at`,
        [user.id]
      );
      user = update.rows[0];
    }

    const token = signToken(user);
    delete user.password_hash;
    res.json({ user, token });
  } catch (err) {
    console.error('[trial/verify]', err);
    res.status(500).json({ error: 'Could not create the account' });
  }
});

module.exports = router;
