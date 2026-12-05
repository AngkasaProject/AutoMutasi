const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin, now } = require('../middleware');
const { encryptSensitive, decryptSensitive } = require('../lib/sensitive-data');

const router = createRouter();

function maskAccountNumber(value) {
  const compact = value.replace(/[\s-]/g, '');
  return `****${compact.slice(-4)}`;
}

router.get('/', admin, async (req, res) => {
  const accounts = await db.prepare(
    'SELECT id,name,bank,account_number,account_number_masked,active,created_at FROM accounts WHERE environment=? ORDER BY created_at DESC'
  ).all(req.environment);
  res.json(accounts.map(account => ({
    ...account,
    account_number: decryptSensitive(account.account_number)
  })));
});

router.post('/', admin, async (req, res) => {
  const { name, bank, account_number, account_number_masked } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return res.status(400).json({ error: 'Nama rekening harus 2-80 karakter' });
  }
  if (bank !== undefined && (typeof bank !== 'string' || bank.trim().length > 60)) {
    return res.status(400).json({ error: 'Nama bank maksimal 60 karakter' });
  }
  if (account_number !== undefined && (typeof account_number !== 'string' || account_number.trim().length > 40)) {
    return res.status(400).json({ error: 'Nomor rekening maksimal 40 karakter' });
  }
  if (account_number_masked !== undefined && (typeof account_number_masked !== 'string' || account_number_masked.length > 40)) {
    return res.status(400).json({ error: 'Nomor rekening tersamar maksimal 40 karakter' });
  }
  const id = crypto.randomUUID();
  const normalizedNumber = account_number?.trim() || null;
  const maskedNumber = account_number_masked?.trim() || (normalizedNumber ? maskAccountNumber(normalizedNumber) : null);
  try {
    await db.prepare('INSERT INTO accounts(id,environment,name,bank,account_number,account_number_masked,active,created_at) VALUES(?,?,?,?,?,?,1,?)')
      .run(id, req.environment, name.trim(), bank?.trim() || null, encryptSensitive(normalizedNumber), maskedNumber, now());
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Nama rekening sudah dipakai pada environment ini' });
    }
    throw error;
  }
  res.status(201).json({
    id, name: name.trim(), bank: bank?.trim() || null,
    account_number: normalizedNumber,
    account_number_masked: maskedNumber, active: true
  });
});

router.patch('/:id', admin, async (req, res) => {
  const stored = await db.prepare('SELECT * FROM accounts WHERE id=? AND environment=?').get(req.params.id, req.environment);
  if (!stored) return res.status(404).json({ error: 'Rekening tidak ditemukan' });
  const current = { ...stored, account_number: decryptSensitive(stored.account_number) };
  const { name, bank, account_number, account_number_masked, active } = req.body || {};
  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)) {
    return res.status(400).json({ error: 'Nama rekening tidak valid' });
  }
  if (bank !== undefined && (typeof bank !== 'string' || bank.trim().length > 60)) {
    return res.status(400).json({ error: 'Nama bank maksimal 60 karakter' });
  }
  if (account_number !== undefined && (typeof account_number !== 'string' || account_number.trim().length > 40)) {
    return res.status(400).json({ error: 'Nomor rekening maksimal 40 karakter' });
  }
  if (account_number_masked !== undefined && (typeof account_number_masked !== 'string' || account_number_masked.length > 40)) {
    return res.status(400).json({ error: 'Nomor rekening tersamar maksimal 40 karakter' });
  }
  if (active !== undefined && typeof active !== 'boolean') return res.status(400).json({ error: 'active harus boolean' });
  const normalizedNumber = account_number === undefined
    ? current.account_number
    : account_number.trim() || null;
  let maskedNumber = current.account_number_masked;
  if (account_number_masked !== undefined) maskedNumber = account_number_masked.trim() || null;
  else if (account_number !== undefined) maskedNumber = normalizedNumber ? maskAccountNumber(normalizedNumber) : null;
  await db.prepare('UPDATE accounts SET name=?,bank=?,account_number=?,account_number_masked=?,active=? WHERE id=? AND environment=?')
    .run(
      name?.trim() || current.name,
      bank?.trim() ?? current.bank,
      encryptSensitive(normalizedNumber),
      maskedNumber,
      active === undefined ? current.active : Number(active),
      current.id,
      req.environment
    );
  res.json({ id: current.id, ok: true });
});

router.delete('/:id', admin, async (req, res) => {
  const current = await db.prepare('SELECT id FROM accounts WHERE id=? AND environment=?').get(req.params.id, req.environment);
  if (!current) return res.status(404).json({ error: 'Rekening tidak ditemukan' });
  const used = (await db.prepare('SELECT COUNT(*) AS n FROM mutations WHERE account_id=?').get(current.id)).n;
  if (used > 0) return res.status(409).json({ error: `Rekening dipakai ${used} mutasi; nonaktifkan saja` });
  await db.prepare('DELETE FROM accounts WHERE id=? AND environment=?').run(current.id, req.environment);
  res.status(204).end();
});

module.exports = router;
