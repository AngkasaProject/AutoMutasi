const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin } = require('../middleware');
const { encryptSensitive } = require('../lib/sensitive-data');
const { validateWebhookUrl } = require('../lib/webhooks');

const router = createRouter();

router.get('/', admin, async (req, res) => res.json(
  await db.prepare('SELECT id,url,active FROM webhook_configs WHERE environment=? ORDER BY rowid DESC').all(req.environment)
));

router.post('/', admin, async (req, res) => {
  const { url, secret } = req.body || {};
  let parsed;
  try { parsed = validateWebhookUrl(url); } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (typeof secret !== 'string' || secret.length < 16) {
    return res.status(400).json({ error: 'Webhook wajib memakai HTTPS dan secret minimal 16 karakter' });
  }
  const id = crypto.randomUUID();
  await db.prepare('INSERT INTO webhook_configs(id,url,secret,environment) VALUES(?,?,?,?)')
    .run(id, parsed.toString(), encryptSensitive(secret), req.environment);
  res.status(201).json({ id, url: parsed.toString(), active: true });
});

router.patch('/:id', admin, async (req, res) => {
  if (typeof req.body?.active !== 'boolean') return res.status(400).json({ error: 'active harus boolean' });
  const result = await db.prepare('UPDATE webhook_configs SET active=? WHERE id=? AND environment=?').run(req.body.active ? 1 : 0, req.params.id, req.environment);
  if (!result.changes) return res.status(404).json({ error: 'Webhook tidak ditemukan' });
  res.json({ id: req.params.id, active: req.body.active });
});

router.delete('/:id', admin, async (req, res) => {
  const result = await db.prepare('DELETE FROM webhook_configs WHERE id=? AND environment=?').run(req.params.id, req.environment);
  if (!result.changes) return res.status(404).json({ error: 'Webhook tidak ditemukan' });
  res.status(204).end();
});

module.exports = router;
