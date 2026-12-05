const crypto = require('node:crypto');
const express = require('express');
const { db } = require('../db');
const { admin, hash, now } = require('../middleware');

const router = express.Router();

router.get('/', admin, (req, res) => res.json(
  db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM api_keys WHERE environment=? ORDER BY created_at DESC').all(req.environment)
));

router.post('/', admin, (req, res) => {
  const name = req.body?.name;
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return res.status(400).json({ error: 'Nama API key harus 2-80 karakter' });
  }
  const prefix = req.environment === 'production' ? 'qpk_live_' : 'qpk_sandbox_';
  const key = `${prefix}${crypto.randomBytes(32).toString('hex')}`;
  const id = crypto.randomUUID();
  const keyPrefix = key.slice(0, 20);
  db.prepare('INSERT INTO api_keys(id,name,prefix,key_hash,created_at,environment) VALUES(?,?,?,?,?,?)')
    .run(id, name.trim(), keyPrefix, hash(key), now(), req.environment);
  res.status(201).json({ id, name: name.trim(), prefix: keyPrefix, key });
});

router.delete('/:id', admin, (req, res) => {
  const result = db.prepare('DELETE FROM api_keys WHERE id=? AND environment=?').run(req.params.id, req.environment);
  if (!result.changes) return res.status(404).json({ error: 'API key tidak ditemukan' });
  res.status(204).end();
});

module.exports = router;
