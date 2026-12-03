const path = require('path');
const express = require('express');
const cors = require('cors');

const config = require('./config');
const routes = require('./routes');

const app = express();

app.use(cors());
app.use(express.json());

// Fichiers statiques (miniatures de templates, etc.)
const storageDir = path.resolve(config.storageDir);
app.use('/storage', express.static(storageDir));

app.get('/health', (req, res) => res.json({ ok: true, service: 'vid-backend' }));

app.use('/api', routes);

app.use((err, req, res, next) => {
  console.error('[unhandled]', err);
  res.status(500).json({ error: 'Erreur serveur inattendue' });
});

app.listen(config.port, () => {
  console.log(`[vid-backend] écoute sur http://localhost:${config.port}`);
});
