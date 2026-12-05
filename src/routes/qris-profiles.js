const express = require('express');
const { db } = require('../db');
const { admin, now } = require('../middleware');
const { generateQrisId } = require('../lib/qris');

const router = express.Router();

router.get('/', admin, (req, res) => res.json(
  db.prepare('SELECT qris_id,name,active,created_at FROM qris_profiles WHERE environment=? ORDER BY created_at DESC').all(req.environment)
));

router.post('/', admin, (req, res) => {
  const { name, payload } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80
    || typeof payload !== 'string' || payload.length < 20 || payload.length > 4096) {
    return res.status(400).json({ error: 'Nama dan payload QRIS yang valid wajib diisi' });
  }
  const profile = db.transaction(() => {
    const qrisId = generateQrisId(req.environment);
    const active = db.prepare('SELECT COUNT(*) AS n FROM qris_profiles WHERE active=1 AND environment=?').get(req.environment).n === 0 ? 1 : 0;
    db.prepare('INSERT INTO qris_profiles(id,name,payload,active,created_at,environment,qris_id) VALUES(?,?,?,?,?,?,?)')
      .run(require('node:crypto').randomUUID(), name.trim(), payload.trim(), active, now(), req.environment, qrisId);
    return { qris_id: qrisId, active: Boolean(active) };
  })();
  res.status(201).json({ ...profile, name: name.trim() });
});

router.patch('/:id', admin, (req, res) => {
  const { name, payload, active } = req.body || {};
  const current = db.prepare('SELECT * FROM qris_profiles WHERE (qris_id=? OR id=?) AND environment=?').get(req.params.id, req.params.id, req.environment);
  if (!current) return res.status(404).json({ error: 'QRIS tidak ditemukan' });
  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)) {
    return res.status(400).json({ error: 'Nama QRIS tidak valid' });
  }
  if (payload !== undefined && (typeof payload !== 'string' || payload.trim().length < 20 || payload.trim().length > 4096)) {
    return res.status(400).json({ error: 'Payload QRIS tidak valid' });
  }
  if (active !== undefined && typeof active !== 'boolean') return res.status(400).json({ error: 'active harus boolean' });
  db.transaction(() => {
    // Only one QRIS profile may be active per environment, otherwise order creation without qris_id is ambiguous.
    if (active === true) {
      db.prepare('UPDATE qris_profiles SET active=0 WHERE environment=? AND id<>?').run(req.environment, current.id);
    }
    db.prepare('UPDATE qris_profiles SET name=?,payload=?,active=? WHERE id=? AND environment=?')
      .run(name?.trim() || current.name, payload?.trim() || current.payload, active === undefined ? current.active : Number(active), current.id, req.environment);
  })();
  res.json({ qris_id: current.qris_id, ok: true });
});

router.delete('/:id', admin, (req, res) => {
  const profile = db.prepare('SELECT id,qris_id FROM qris_profiles WHERE environment=? AND (qris_id=? OR id=?)').get(req.environment, req.params.id, req.params.id);
  if (!profile) return res.status(404).json({ error: 'QRIS tidak ditemukan' });
  const pending = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE environment=? AND qris_id=? AND status='PENDING'").get(req.environment, profile.qris_id).n;
  if (pending > 0) {
    return res.status(409).json({ error: `Masih ada ${pending} order pending yang memakai QRIS ini; selesaikan atau tunggu kedaluwarsa` });
  }
  db.prepare('DELETE FROM qris_profiles WHERE id=? AND environment=?').run(profile.id, req.environment);
  res.status(204).end();
});

module.exports = router;
