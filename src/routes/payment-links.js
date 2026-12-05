const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const { db, getConfig } = require('../lib/runtime-context');
const { admin, now, parseAmount, hash } = require('../middleware');
const { CheckoutConfigurationError, getPublicBaseUrl, prepareCheckoutSession } = require('../lib/checkout');
const { getCheckoutMethods } = require('../lib/checkout-methods');

const router = createRouter();

function getExpiry() {
  const ttl = Math.max(1, Math.min(Number(getConfig('ORDER_TTL_MINUTES')) || 30, 1440));
  return new Date(Date.now() + ttl * 60000).toISOString();
}

function statusFor(row) {
  if (row.status === 'REVOKED') return 'REVOKED';
  if (row.order_status) return row.order_status;
  if (row.status === 'PENDING' && Date.parse(row.expires_at) <= Date.now()) return 'EXPIRED';
  return row.status;
}

router.get('/payment-links', admin, async (req, res) => {
  const rows = await db.prepare(`SELECT s.id,s.invoice_id,s.amount,s.description,s.status,s.expires_at,s.created_at,
      o.status AS order_status
    FROM checkout_sessions s LEFT JOIN orders o ON o.id=s.order_id AND o.environment=s.environment
    WHERE s.environment=? AND s.source='dashboard'
    ORDER BY s.created_at DESC LIMIT 100`).all(req.environment);
  res.json({ data: rows.map(row => ({ ...row, status: statusFor(row) })) });
});

router.post('/payment-links', admin, async (req, res) => {
  const amount = parseAmount(req.body?.amount);
  if (!amount) return res.status(400).json({ error: 'amount integer positif wajib diisi' });
  const description = req.body?.description;
  if (description !== undefined && (typeof description !== 'string' || description.trim().length > 120)) {
    return res.status(400).json({ error: 'description maksimal 120 karakter' });
  }
  const environment = req.environment;
  const methods = await getCheckoutMethods(environment);
  if (!methods.qrisAvailable && !methods.accounts.length) {
    return res.status(503).json({ error: 'QRIS atau rekening aktif belum dikonfigurasi untuk checkout ini' });
  }

  const created = now();
  const invoiceId = `PL-${crypto.randomUUID().replace(/-/g, '').toUpperCase()}`;
  const session = {
    invoice_id: invoiceId,
    amount,
    description: typeof description === 'string' ? description.trim() || null : null,
    environment,
    source: 'dashboard',
    expires_at: getExpiry(),
    created_at: created
  };
  try {
    getPublicBaseUrl(environment);
    const checkout = prepareCheckoutSession(session);
    const result = await db.prepare(checkout.statement.sql).run(...checkout.statement.values);
    if (!result.changes) return res.status(409).json({ error: 'Invoice tidak dapat dibuat karena sudah digunakan' });
    return res.status(201).json({
      id: checkout.statement.values[0],
      invoice_id: invoiceId,
      amount,
      description: session.description,
      status: 'PENDING',
      expires_at: session.expires_at,
      created_at: created,
      checkout_url: checkout.url
    });
  } catch (error) {
    if (error instanceof CheckoutConfigurationError) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});

router.post('/payment-links/:id/rotate', admin, async (req, res) => {
  const session = await db.prepare(`SELECT s.*,o.status AS order_status,o.expires_at AS order_expires_at
    FROM checkout_sessions s LEFT JOIN orders o ON o.id=s.order_id AND o.environment=s.environment
    WHERE s.id=? AND s.environment=? AND s.source='dashboard'`).get(req.params.id, req.environment);
  if (!session) return res.status(404).json({ error: 'PaymentLink tidak ditemukan' });
  const expiry = session.order_expires_at || session.expires_at;
  if (!['PENDING', 'ORDER_CREATED'].includes(session.status)
    || (session.order_status && session.order_status !== 'PENDING')
    || Date.parse(expiry) <= Date.now()) {
    return res.status(409).json({ error: 'Link hanya dapat diterbitkan ulang sebelum pembayaran selesai atau kedaluwarsa' });
  }
  let baseUrl;
  try {
    baseUrl = getPublicBaseUrl(req.environment);
  } catch (error) {
    if (error instanceof CheckoutConfigurationError) return res.status(error.status).json({ error: error.message });
    throw error;
  }
  const token = crypto.randomBytes(32).toString('hex');
  const result = await db.prepare(`UPDATE checkout_sessions SET token_hash=?
    WHERE id=? AND environment=? AND source='dashboard' AND status IN ('PENDING','ORDER_CREATED')
      AND expires_at>? AND (order_id IS NULL OR EXISTS (
        SELECT 1 FROM orders WHERE id=checkout_sessions.order_id AND status='PENDING' AND expires_at>?
      ))`).run(hash(token), session.id, req.environment, now(), now());
  if (!result.changes) return res.status(409).json({ error: 'PaymentLink tidak lagi dapat diterbitkan ulang' });
  res.json({ invoice_id: session.invoice_id, checkout_url: `${baseUrl}/#/pay/${token}`, expires_at: expiry });
});

router.post('/payment-links/:id/revoke', admin, async (req, res) => {
  const session = await db.prepare(`SELECT s.*,o.status AS order_status
    FROM checkout_sessions s LEFT JOIN orders o ON o.id=s.order_id AND o.environment=s.environment
    WHERE s.id=? AND s.environment=? AND s.source='dashboard'`).get(req.params.id, req.environment);
  if (!session) return res.status(404).json({ error: 'PaymentLink tidak ditemukan' });
  if (session.status === 'REVOKED' || session.status === 'EXPIRED' || session.order_status === 'PAID') {
    return res.status(409).json({ error: 'PaymentLink sudah tidak dapat dibatalkan' });
  }

  const timestamp = now();
  const results = await db.batch([
    {
      sql: `UPDATE checkout_sessions SET status='REVOKED',revoked_at=?
        WHERE id=? AND environment=? AND source='dashboard' AND status IN ('PENDING','ORDER_CREATED')
          AND (order_id IS NULL OR EXISTS (
            SELECT 1 FROM orders WHERE id=checkout_sessions.order_id AND status='PENDING'
          ))`,
      values: [timestamp, session.id, req.environment]
    },
    {
      sql: `UPDATE orders SET status='EXPIRED' WHERE id=? AND environment=? AND status='PENDING'`,
      values: [session.order_id, req.environment]
    },
    {
      sql: 'DELETE FROM amount_reservations WHERE order_id=?',
      values: [session.order_id]
    }
  ]);
  if (!results[0]?.changes) return res.status(409).json({ error: 'PaymentLink sudah tidak dapat dibatalkan' });
  res.json({ ok: true, invoice_id: session.invoice_id, status: 'REVOKED' });
});

module.exports = router;
