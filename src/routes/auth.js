const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const { db, getConfig, getRuntime } = require('../lib/runtime-context');
const { admin, hash, now, same } = require('../middleware');

const router = createRouter();
const loginAttempts = new Map();
const LOGIN_ATTEMPT_MAX_ENTRIES = 5000;
function getSessionHours() {
  return Math.max(1, Math.min(Number(getConfig('ADMIN_SESSION_TTL_HOURS')) || 12, 168));
}

function recordLoginFailure(ip) {
  const attempt = loginAttempts.get(ip) || { count: 0, until: 0 };
  attempt.count += 1;
  if (attempt.count >= 8) { attempt.until = Date.now() + 5 * 60_000; attempt.count = 0; }
  loginAttempts.set(ip, attempt);
  if (loginAttempts.size <= LOGIN_ATTEMPT_MAX_ENTRIES) return;
  const timestamp = Date.now();
  for (const [key, entry] of loginAttempts) {
    if (entry.until <= timestamp && entry.count === 0) loginAttempts.delete(key);
    if (loginAttempts.size <= LOGIN_ATTEMPT_MAX_ENTRIES) return;
  }
  // Still oversized (all entries in cooldown): drop the oldest insertions.
  for (const key of loginAttempts.keys()) {
    if (loginAttempts.size <= LOGIN_ATTEMPT_MAX_ENTRIES) return;
    loginAttempts.delete(key);
  }
}

router.post('/login', async (req, res) => {
  const ip = req.ip;
  const attempt = loginAttempts.get(ip) || { count: 0, until: 0 };
  if (attempt.until > Date.now()) return res.status(429).json({ error: 'Terlalu banyak percobaan. Tunggu beberapa menit.' });
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string' || username.length > 100 || password.length > 200) {
    return res.status(400).json({ error: 'Kredensial tidak valid' });
  }
  const account = await db.prepare('SELECT * FROM admins WHERE username=?').get(username);
  let valid = false;
  if (account && typeof password === 'string') {
    const [salt, expected] = account.password_hash.split(':');
    valid = same(crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex'), expected);
  }
  if (!valid) {
    recordLoginFailure(ip);
    return res.status(401).json({ error: 'Username atau password salah' });
  }
  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('base64url');
  const sessionHours = getSessionHours();
  const expires = new Date(Date.now() + sessionHours * 3600_000).toISOString();
  await db.prepare('INSERT INTO admin_sessions VALUES(?,?,?,?)').run(hash(token), account.id, expires, now());
  const secureCookie = getRuntime().environment || getConfig('NODE_ENV') === 'production';
  res.setHeader('Set-Cookie', `qris_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionHours * 3600}${secureCookie ? '; Secure' : ''}`);
  res.json({ username: account.username, expires_at: expires, must_change_password: Boolean(account.must_change_password) });
});

router.get('/me', admin, (req, res) => res.json({
  username: req.adminUser.username,
  must_change_password: Boolean(req.adminUser.must_change_password)
}));

router.post('/change-password', admin, async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (typeof current_password !== 'string' || typeof new_password !== 'string') {
    return res.status(400).json({ error: 'Password lama dan password baru wajib diisi' });
  }
  if (new_password.length < 8 || new_password.length > 200) {
    return res.status(400).json({ error: 'Password baru minimal 8 karakter' });
  }
  if (new_password === current_password) {
    return res.status(400).json({ error: 'Password baru harus berbeda dari password lama' });
  }
  const account = await db.prepare('SELECT password_hash FROM admins WHERE id=?').get(req.adminUser.id);
  const [salt, expected] = account.password_hash.split(':');
  if (!same(crypto.scryptSync(current_password, Buffer.from(salt, 'hex'), 64).toString('hex'), expected)) {
    return res.status(401).json({ error: 'Password lama salah' });
  }
  const newSalt = crypto.randomBytes(16).toString('hex');
  const newHash = crypto.scryptSync(new_password, Buffer.from(newSalt, 'hex'), 64).toString('hex');
  await db.prepare('UPDATE admins SET password_hash=?, must_change_password=0 WHERE id=?').run(`${newSalt}:${newHash}`, req.adminUser.id);
  res.json({ ok: true });
});

router.post('/logout', admin, async (req, res) => {
  const token = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('qris_session='))?.slice('qris_session='.length);
  if (token) await db.prepare('DELETE FROM admin_sessions WHERE token_hash=?').run(hash(decodeURIComponent(token)));
  res.setHeader('Set-Cookie', 'qris_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  res.json({ ok: true });
});

module.exports = router;
