require('dotenv').config();
const path = require('node:path');
const express = require('express');
const { runMigrations, ensureIndexes } = require('./db');
const { backfillQrisIds, normalizeActiveProfiles } = require('./lib/qris');
const { bootstrapAdmin, bootstrapStaticQris } = require('./lib/bootstrap');

runMigrations();
backfillQrisIds();
normalizeActiveProfiles();
ensureIndexes();
bootstrapAdmin();
bootstrapStaticQris();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/qris-profiles', require('./routes/qris-profiles'));
app.use('/api/webhooks', require('./routes/webhooks'));
app.use('/api/keys', require('./routes/keys'));
app.use('/api/accounts', require('./routes/accounts'));
app.use('/api/listener-keys', require('./routes/listener-keys'));
app.use('/api/listener-pairings', require('./routes/listener-pairings'));
app.use('/api/listener', require('./routes/listeners'));
app.use('/api/v1/accounts', require('./routes/api-accounts'));
app.use('/api', require('./routes/stats'));
app.use('/api', require('./routes/orders'));

app.use(express.static(path.join(__dirname, '..', 'public')));
// SPA fallback: non-API GET requests serve index.html for client-side routing.
app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Payload terlalu besar' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Body JSON tidak valid' });
  const status = Number(err.status || err.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    return res.status(status).json({ error: err.expose === false ? 'Permintaan gagal diproses' : (err.message || 'Permintaan gagal diproses') });
  }
  console.error(err);
  res.status(500).json({ error: 'Terjadi kesalahan pada server' });
});

module.exports = app;
