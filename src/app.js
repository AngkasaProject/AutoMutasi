require('dotenv').config();
const path = require('node:path');
const fs = require('node:fs/promises');
const { serveStatic } = require('@hono/node-server/serve-static');
const { backfillQrisIds, normalizeActiveProfiles } = require('./lib/qris');
const { bootstrapAdmin, bootstrapStaticQris } = require('./lib/bootstrap');
const { setDefaultRuntime } = require('./lib/runtime-context');
const { migrateSensitiveData } = require('./lib/sensitive-data');
const { createLocalStorage } = require('./lib/local-file-storage');
const database = require('./db');
const { createHttpApp } = require('./http-app');

async function createApp() {
  setDefaultRuntime({ database: database.db, fileStorage: createLocalStorage() });
  database.runMigrations();
  await migrateSensitiveData();
  await backfillQrisIds();
  await normalizeActiveProfiles();
  database.ensureIndexes();
  await bootstrapAdmin();
  await bootstrapStaticQris();

  const app = createHttpApp();
  const publicRoot = path.join(__dirname, '..', 'public');
  app.get('*', serveStatic({ root: publicRoot }));
  app.notFound(async context => {
    if (context.req.path.startsWith('/api/')) return context.json({ error: 'Endpoint tidak ditemukan' }, 404);
    if (context.req.method !== 'GET' && context.req.method !== 'HEAD') return context.text('Not found', 404);
    const index = await fs.readFile(path.join(publicRoot, 'index.html'), 'utf8');
    return context.html(index);
  });

  return app;
}

module.exports = createApp;
