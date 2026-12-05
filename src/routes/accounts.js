const crypto = require('node:crypto');
const express = require('express');
const { db } = require('../db');
const { admin, now } = require('../middleware');

const router = express.Router();

router.get('/', admin, (req, res) => {
  res.json(db.prepare(
    'SELECT id,name,bank,account_number_masked,active,created_at FROM accounts WHERE environment=? ORDER BY created_at DESC'
  ).all(req.environment));
});

router.post('/', admin, (req, res) => {
  const { name, bank, account_number_masked } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return res.status(400).json({ error: 'Nama rekening harus 2-80 karakter' });
  }
  if (bank !== undefined && (typeof bank !== 'string' || bank.trim().length > 60)) {
    return res.status(400).json({ error: 'Nama bank maksimal 60 karakter' });
  }
  if (account_number_masked !== undefined && (typeof account_number_masked !== 'string' || account_number_masked.length > 40)) {
    return res.status(400).json({ error: 'Nomor rekening tersamar maksimal 40 karakter' });
  }
  const id = crypto.randomUUID();
  try {
    db.prepare('INSERT INTO accounts(id,environment,name,bank,account_number_masked,active,created_at) VALUES(?,?,?,?,?,1,?)')
      .run(id, req.environment, name.trim(), bank?.trim() || null, account_number_masked?.trim() || null, now());
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Nama rekening sudah dipakai pada environment ini' });
    }
    throw error;
  }
  res.status(201).json({ id, name: name.trim(), bank: bank?.trim() || null, account_number_masked: account_number_masked?.trim() || null, active: true });
});

router.patch('/:id', admin, (req, res) => {
  const current = db.prepare('SELECT * FROM accounts WHERE id=? AND environment=?').get(req.params.id, req.environment);
  if (!current) return res.status(404).json({ error: 'Rekening tidak ditemukan' });
  const { name, bank, account_number_masked, active } = req.body || {};
  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)) {
    return res.status(400).json({ error: 'Nama rekening tidak valid' });
  }
  if (active !== undefined && typeof active !== 'boolean') return res.status(400).json({ error: 'active harus boolean' });
  db.prepare('UPDATE accounts SET name=?,bank=?,account_number_masked=?,active=? WHERE id=? AND environment=?')
    .run(name?.trim() || current.name, bank?.trim() ?? current.bank, account_number_masked?.trim() ?? current.account_number_masked, active === undefined ? current.active : Number(active), current.id, req.environment);
  res.json({ id: current.id, ok: true });
});

router.delete('/:id', admin, (req, res) => {
  const current = db.prepare('SELECT id FROM accounts WHERE id=? AND environment=?').get(req.params.id, req.environment);
  if (!current) return res.status(404).json({ error: 'Rekening tidak ditemukan' });
  const used = db.prepare('SELECT COUNT(*) AS n FROM mutations WHERE account_id=?').get(current.id).n;
  if (used > 0) return res.status(409).json({ error: `Rekening dipakai ${used} mutasi; nonaktifkan saja` });
  db.prepare('DELETE FROM accounts WHERE id=? AND environment=?').run(current.id, req.environment);
  res.status(204).end();
});

module.exports = router;
