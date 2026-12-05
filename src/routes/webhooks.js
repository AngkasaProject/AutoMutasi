const crypto = require('node:crypto');
const express = require('express');
const { db } = require('../db');
const { admin } = require('../middleware');

const router = express.Router();

router.get('/', admin, (req, res) => res.json(
  db.prepare('SELECT id,url,active FROM webhook_configs WHERE environment=? ORDER BY rowid DESC').all(req.environment)
));

router.post('/', admin, (req, res) => {
  const { url, secret } = req.body || {};
  let parsed;
  try { parsed = new URL(url); } catch { return res.status(400).json({ error: 'URL tidak valid' }); }
  if (!['https:'].includes(parsed.protocol) || typeof secret !== 'string' || secret.length < 16) {
    return res.status(400).json({ error: 'Webhook wajib memakai HTTPS dan secret minimal 16 karakter' });
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO webhook_configs(id,url,secret,environment) VALUES(?,?,?,?)').run(id, parsed.toString(), secret, req.environment);
  res.status(201).json({ id, url: parsed.toString(), active: true });
});

router.patch('/:id', admin, (req, res) => {
  if (typeof req.body?.active !== 'boolean') return res.status(400).json({ error: 'active harus boolean' });
  const result = db.prepare('UPDATE webhook_configs SET active=? WHERE id=? AND environment=?').run(req.body.active ? 1 : 0, req.params.id, req.environment);
  if (!result.changes) return res.status(404).json({ error: 'Webhook tidak ditemukan' });
  res.json({ id: req.params.id, active: req.body.active });
});

router.delete('/:id', admin, (req, res) => {
  const result = db.prepare('DELETE FROM webhook_configs WHERE id=? AND environment=?').run(req.params.id, req.environment);
  if (!result.changes) return res.status(404).json({ error: 'Webhook tidak ditemukan' });
  res.status(204).end();
});

module.exports = router;
