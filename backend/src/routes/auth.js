const express = require('express');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const { pool } = require('../db/pool');
const { signToken } = require('../utils/jwt');
const { appendCsvRow } = require('../services/csvLog');

const router = express.Router();
const SIGNUP_HEADERS = ['timestamp', 'email', 'source'];
const googleClient = process.env.GOOGLE_CLIENT_ID ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID) : null;

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { email, password, companyName } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'email et password sont requis' });
  }
  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account already exists with this email' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, company_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, company_name, role, created_at`,
      [email, passwordHash, companyName || null]
    );
    const user = result.rows[0];
    try {
      appendCsvRow('signups', SIGNUP_HEADERS, {
        timestamp: new Date().toISOString(),
        email,
        source: 'register'
      });
    } catch (logErr) {
      console.error('[auth/register] could not log signup to CSV', logErr);
    }
    const token = signToken(user);
    res.status(201).json({ user, token });
  } catch (err) {
    console.error('[auth/register]', err);
    res.status(500).json({ error: 'Server error while creating the account' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'email et password sont requis' });
  }
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user || !user.password_hash) {
      return res.status(401).json({ error: 'Invalid credentials (this account may use Google sign-in instead)' });
    }
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Identifiants invalides' });
    }
    const token = signToken(user);
    delete user.password_hash;
    res.json({ user, token });
  } catch (err) {
    console.error('[auth/login]', err);
    res.status(500).json({ error: 'Erreur serveur lors de la connexion' });
  }
});

// POST /api/auth/google  { credential: "<Google ID token from Google Identity Services>" }
router.post('/google', async (req, res) => {
  if (!googleClient) {
    return res.status(501).json({
      error: 'Google sign-in is not configured on this server (missing GOOGLE_CLIENT_ID)'
    });
  }
  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ error: 'credential est requis' });
  }
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    const { sub: googleId, email, name } = payload;

    let result = await pool.query('SELECT * FROM users WHERE google_id = $1 OR email = $2', [googleId, email]);
    let user = result.rows[0];

    if (!user) {
      const insert = await pool.query(
        `INSERT INTO users (email, google_id, company_name)
         VALUES ($1, $2, $3) RETURNING id, email, company_name, role, created_at`,
        [email, googleId, name || null]
      );
      user = insert.rows[0];
    } else if (!user.google_id) {
      // Compte existant (email/mot de passe) qui se connecte maintenant via Google : on relie les deux.
      await pool.query('UPDATE users SET google_id = $1 WHERE id = $2', [googleId, user.id]);
    }

    const token = signToken(user);
    delete user.password_hash;
    res.json({ user, token });
  } catch (err) {
    console.error('[auth/google]', err);
    res.status(401).json({ error: 'Jeton Google invalide' });
  }
});

module.exports = router;
