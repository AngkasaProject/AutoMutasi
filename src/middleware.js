const crypto = require('node:crypto');
const { db, getRuntime } = require('./lib/runtime-context');

const ENVIRONMENTS = new Set(['sandbox', 'production']);
const LISTENER_KEYS = {
  sandbox: process.env.LISTENER_API_KEY_SANDBOX || process.env.LISTENER_API_KEY || '',
  production: process.env.LISTENER_API_KEY_PRODUCTION || ''
};

const same = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const now = () => new Date().toISOString();
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
function getListenerKey(environment) {
  const bindings = getRuntime().environment || {};
  const suffix = environment.toUpperCase();
  return bindings[`LISTENER_API_KEY_${suffix}`]
    || (environment === 'sandbox' ? bindings.LISTENER_API_KEY : '')
    || LISTENER_KEYS[environment];
}

async function admin(req, res, next) {
  const token = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('qris_session='))?.slice('qris_session='.length);
  if (!token) return res.status(401).json({ error: 'Silakan login kembali' });
  const session = await db.prepare('SELECT a.id,a.username,a.must_change_password FROM admin_sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token_hash=? AND s.expires_at>?').get(hash(decodeURIComponent(token)), now());
  if (!session) return res.status(401).json({ error: 'Sesi login berakhir' });
  const environment = req.get('x-dashboard-environment') || 'sandbox';
  if (!ENVIRONMENTS.has(environment)) return res.status(400).json({ error: 'Environment tidak valid' });
  req.adminUser = session;
  req.environment = environment;
  next();
}

async function requireApiKey(req, res, next) {
  const key = req.get('x-api-key') || '';
  const record = await db.prepare('SELECT id,environment FROM api_keys WHERE key_hash=?').get(hash(key));
  if (!key || !record) return res.status(401).json({ error: 'API key tidak valid' });
  await db.prepare('UPDATE api_keys SET last_used_at=? WHERE id=?').run(now(), record.id);
  req.environment = record.environment;
  req.apiKey = record.id;
  req.orderSource = 'api';
  next();
}

function requireApiPaymentMethod(req, res, next) {
  const checkoutMode = req.body?.checkout_mode ?? 'embedded';
  const hasPaymentMethod = Object.prototype.hasOwnProperty.call(req.body || {}, 'payment_method');
  if (checkoutMode === 'hosted' && !hasPaymentMethod) return next();
  const paymentMethod = hasPaymentMethod ? req.body.payment_method : 'qris';
  if (!['qris', 'account'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'payment_method harus qris atau account' });
  }
  if (paymentMethod === 'account') return next();

  const qrisId = typeof req.body?.qris_id === 'string'
    ? req.body.qris_id
    : Number.isSafeInteger(req.body?.qris_id) ? String(req.body.qris_id) : '';
  if (!/^\d{4}$/.test(qrisId)) {
    return res.status(400).json({ error: 'qris_id empat digit wajib diisi untuk membuat order melalui API' });
  }
  req.body.qris_id = qrisId;
  next();
}

async function listener(req, res, next) {
  const environment = req.params.environment || 'sandbox';
  if (!ENVIRONMENTS.has(environment)) return res.status(400).json({ error: 'Environment listener tidak valid' });
  const key = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] || '';
  const configuredKey = getListenerKey(environment);
  const record = key
    ? await db.prepare('SELECT id FROM listener_api_keys WHERE key_hash=? AND environment=?').get(hash(key), environment)
    : null;
  const configured = configuredKey
    || Boolean(await db.prepare('SELECT 1 FROM listener_api_keys WHERE environment=? LIMIT 1').get(environment));
  if (!configured) return res.status(503).json({ error: `Listener ${environment} belum dikonfigurasi` });
  if (record) {
    await db.prepare('UPDATE listener_api_keys SET last_used_at=? WHERE id=?').run(now(), record.id);
  } else if (!configuredKey || !same(key, configuredKey)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  req.environment = environment;
  next();
}

function parseAmount(value) {
  if (Number.isSafeInteger(value) && value > 0) return value;
  // Only a plain digit string is accepted; ambiguous formats like "50.000,00" must not silently become 5000000.
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value.trim())) return null;
  const amount = Number(value.trim());
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

module.exports = {
  ENVIRONMENTS,
  LISTENER_KEYS,
  getListenerKey,
  same,
  now,
  hash,
  admin,
  requireApiKey,
  requireApiPaymentMethod,
  listener,
  parseAmount
};
