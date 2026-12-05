const crypto = require('node:crypto');
const express = require('express');
const QRCode = require('qrcode');
const { db } = require('../db');
const { admin, hash, now } = require('../middleware');

const router = express.Router();
const PAIRING_TTL_MS = 5 * 60_000;

function validServerUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

router.post('/', admin, async (req, res, next) => {
  const { name, server_url } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return res.status(400).json({ error: 'Nama perangkat harus 2-80 karakter' });
  }
  const serverUrl = validServerUrl(server_url);
  if (!serverUrl) return res.status(400).json({ error: 'URL dashboard harus HTTPS yang valid' });

  const token = crypto.randomBytes(32).toString('base64url');
  const environment = req.environment;
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
  const pairingPayload = JSON.stringify({
    type: 'qris-listener-pairing',
    version: 1,
    server_url: serverUrl,
    environment,
    token
  });
  try {
    const qr_data_url = await QRCode.toDataURL(pairingPayload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 320
    });
    const id = crypto.randomUUID();
    const createdAt = now();
    db.prepare('DELETE FROM listener_pairings WHERE expires_at<=? OR used_at IS NOT NULL').run(createdAt);
    db.prepare('INSERT INTO listener_pairings(id,environment,name,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)')
      .run(id, environment, name.trim(), hash(token), expiresAt, createdAt);
    res.status(201).json({
      id, name: name.trim(), environment, expires_at: expiresAt, qr_data_url,
      pairing_payload: pairingPayload
    });
  } catch (error) {
    next(error);
  }
});

router.post('/claim', (req, res) => {
  const token = req.body?.token;
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.status(400).json({ error: 'Token pairing tidak valid' });
  }
  const claimedAt = now();
  const result = db.transaction(() => {
    const pairing = db.prepare('SELECT * FROM listener_pairings WHERE token_hash=? AND used_at IS NULL AND expires_at>?')
      .get(hash(token), claimedAt);
    if (!pairing) return null;

    const marked = db.prepare('UPDATE listener_pairings SET used_at=? WHERE id=? AND used_at IS NULL AND expires_at>?')
      .run(claimedAt, pairing.id, claimedAt);
    if (!marked.changes) return null;

    const key = `qlk_${pairing.environment === 'production' ? 'live' : 'sandbox'}_${crypto.randomBytes(32).toString('hex')}`;
    const id = crypto.randomUUID();
    const prefix = key.slice(0, 20);
    db.prepare('INSERT INTO listener_api_keys(id,name,prefix,key_hash,created_at,environment) VALUES(?,?,?,?,?,?)')
      .run(id, pairing.name, prefix, hash(key), claimedAt, pairing.environment);
    return { key, name: pairing.name, environment: pairing.environment };
  })();

  if (!result) return res.status(410).json({ error: 'Pairing sudah digunakan atau kedaluwarsa. Buat QR baru dari dashboard.' });
  res.json(result);
});

module.exports = router;
