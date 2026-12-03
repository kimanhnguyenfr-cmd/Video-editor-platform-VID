// Groundwork for pricing/signup lead capture.
//
// This does NOT process payments — it only records that someone showed
// interest in a plan, or signed up, so the data lands somewhere reviewable
// (storage/leads/*.csv, importable straight into Excel/Sheets). Wiring this
// up to a real payment provider (Stripe, Paddle, etc.) is a separate,
// later step for a developer to build on top of this.

const express = require('express');
const { appendCsvRow } = require('../services/csvLog');

const router = express.Router();

const PLAN_INTEREST_HEADERS = ['timestamp', 'email', 'plan', 'source', 'note'];

// POST /api/leads/plan-interest  { email, plan, source?, note? }
// Called from the Pricing page when someone picks a plan, before any
// payment step exists. Frontend usage example:
//
//   fetch(apiBase() + '/api/leads/plan-interest', {
//     method: 'POST',
//     headers: { 'Content-Type': 'application/json' },
//     body: JSON.stringify({ email, plan: 'Premium', source: 'pricing-page' })
//   });
router.post('/plan-interest', (req, res) => {
  const { email, plan, source, note } = req.body;
  if (!email || !plan) {
    return res.status(400).json({ error: 'email and plan are required' });
  }
  try {
    const filePath = appendCsvRow('plan-interest', PLAN_INTEREST_HEADERS, {
      timestamp: new Date().toISOString(),
      email,
      plan,
      source: source || 'unknown',
      note: note || ''
    });
    res.status(201).json({ saved: true, file: filePath });
  } catch (err) {
    console.error('[leads/plan-interest]', err);
    res.status(500).json({ error: 'Could not record plan interest' });
  }
});

module.exports = router;
