// Mounts every route module under /api. Keeps server.js focused on app
// setup (middleware, static files, error handling) rather than route wiring.

const express = require('express');

const authRoutes = require('./auth');
const trialRoutes = require('./trial');
const templateRoutes = require('./templates');
const exportRoutes = require('./exports');
const analyzeHighlightsRoutes = require('./analyzeHighlights');
const leadsRoutes = require('./leads');
const pixabayRoutes = require('./pixabay');
const jamendoRoutes = require('./jamendo');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/auth/trial', trialRoutes);
router.use('/templates', templateRoutes);
router.use('/exports', exportRoutes);
router.use('/analyze-highlights', analyzeHighlightsRoutes);
router.use('/leads', leadsRoutes);
router.use('/pixabay', pixabayRoutes);
router.use('/jamendo', jamendoRoutes);

module.exports = router;
