const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin, getListenerKey } = require('../middleware');

const router = createRouter();

function clampLimit(value, fallback = 50, max = 200) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function paginate(rows, limit) {
  const hasMore = rows.length > limit;
  return { rows: hasMore ? rows.slice(0, limit) : rows, hasMore };
}

router.get('/stats', admin, async (req, res) => {
  const environment = req.environment;
  const stats = await db.prepare(
    `SELECT COUNT(*) total,
            COALESCE(SUM(status='PENDING'),0) pending,
            COALESCE(SUM(status='PAID'),0) paid
     FROM orders WHERE environment=?`
  ).get(environment);
  const revenue = await db.prepare(
    `SELECT COALESCE(SUM(amount),0) total FROM orders WHERE environment=? AND status='PAID'`
  ).get(environment);
  res.json({ environment, ...stats, paid_amount: revenue.total });
});

router.get('/orders', admin, async (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = await db.prepare(
    `SELECT invoice_id, amount, base_amount, unique_code, payment_method, account_id, account_name, account_bank,
            status, expires_at, paid_at, payment_source, qris_id, qris_name, created_at,
            checkout_return_url IS NOT NULL AS hosted_checkout, source
     FROM orders WHERE environment=? ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/mutations', admin, async (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = await db.prepare(
    `SELECT source, reference, amount, occurred_at, received_at, matched_order_id
     FROM mutations WHERE environment=? ORDER BY received_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/deliveries', admin, async (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = await db.prepare(
    `SELECT event_id, url, status, attempted_at, invoice_id, error_detail FROM webhook_deliveries
     WHERE environment=? ORDER BY attempted_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/payment-audits', admin, async (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = await db.prepare(
    `SELECT invoice_id, admin_username, previous_status, new_status, reason, created_at
     FROM payment_status_audits WHERE environment=? ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/daily', admin, async (req, res) => {
  const days = Math.max(1, Math.min(Number(req.query.days) || 14, 90));
  const rows = await db.prepare(
    `SELECT substr(created_at,1,10) AS day,
            COUNT(*) AS total,
            COALESCE(SUM(status='PAID'),0) AS paid,
            COALESCE(SUM(CASE WHEN status='PAID' THEN amount ELSE 0 END),0) AS paid_amount
     FROM orders WHERE environment=? AND created_at >= ?
     GROUP BY day ORDER BY day`
  ).all(req.environment, new Date(Date.now() - days * 86400000).toISOString().slice(0, 10));
  res.json({ environment: req.environment, days, data: rows });
});

router.get('/:environment/events', admin, async (req, res) => {
  if (req.params.environment !== req.environment) return res.status(404).json({ error: 'Tidak ditemukan' });
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const rows = await db.prepare(`SELECT id,device_id,stage,source,reference,amount,detail,created_at
    FROM listener_events WHERE environment=? ORDER BY created_at DESC LIMIT ?`).all(req.environment, limit);
  return res.json({ data: rows });
});

router.get('/listener-events', admin, async (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const deviceId = typeof req.query.device_id === 'string' ? req.query.device_id.slice(0, 64) : null;
  const rows = await db.prepare(`SELECT id,device_id,stage,source,reference,amount,detail,created_at
    FROM listener_events WHERE environment=? AND (? IS NULL OR device_id=?)
    ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(req.environment, deviceId, deviceId, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/listener', admin, async (req, res) => {
  const environment = req.environment;
  const listenerKeys = await db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM listener_api_keys WHERE environment=? ORDER BY created_at DESC').all(environment);
  res.json({
    endpoint: `/api/listener/${environment}/mutations`,
    health_endpoint: `/api/listener/${environment}/health`,
    configured: listenerKeys.length > 0 || Boolean(getListenerKey(environment)),
    keys: listenerKeys
  });
});

module.exports = router;
