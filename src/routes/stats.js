const express = require('express');
const { db } = require('../db');
const { admin, LISTENER_KEYS } = require('../middleware');

const router = express.Router();

function clampLimit(value, fallback = 50, max = 200) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

function paginate(rows, limit) {
  const hasMore = rows.length > limit;
  return { rows: hasMore ? rows.slice(0, limit) : rows, hasMore };
}

router.get('/stats', admin, (req, res) => {
  const environment = req.environment;
  const stats = db.prepare(
    `SELECT COUNT(*) total,
            COALESCE(SUM(status='PENDING'),0) pending,
            COALESCE(SUM(status='PAID'),0) paid
     FROM orders WHERE environment=?`
  ).get(environment);
  const revenue = db.prepare(
    `SELECT COALESCE(SUM(amount),0) total FROM orders WHERE environment=? AND status='PAID'`
  ).get(environment);
  res.json({ environment, ...stats, paid_amount: revenue.total });
});

router.get('/orders', admin, (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = db.prepare(
    `SELECT invoice_id, amount, base_amount, unique_code, payment_method, account_id, account_name, account_bank,
            status, expires_at, paid_at, payment_source, qris_id, qris_name, created_at
     FROM orders WHERE environment=? ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/mutations', admin, (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = db.prepare(
    `SELECT source, reference, amount, occurred_at, received_at, matched_order_id
     FROM mutations WHERE environment=? ORDER BY received_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/deliveries', admin, (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = db.prepare(
    `SELECT event_id, url, status, attempted_at FROM webhook_deliveries
     WHERE environment=? ORDER BY attempted_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/payment-audits', admin, (req, res) => {
  const limit = clampLimit(req.query.limit);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = db.prepare(
    `SELECT invoice_id, admin_username, previous_status, new_status, reason, created_at
     FROM payment_status_audits WHERE environment=? ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(req.environment, limit + 1, offset);
  const { rows: page, hasMore } = paginate(rows, limit);
  res.json({ data: page, next_offset: hasMore ? offset + limit : null });
});

router.get('/daily', admin, (req, res) => {
  const days = Math.max(1, Math.min(Number(req.query.days) || 14, 90));
  const rows = db.prepare(
    `SELECT substr(created_at,1,10) AS day,
            COUNT(*) AS total,
            COALESCE(SUM(status='PAID'),0) AS paid,
            COALESCE(SUM(CASE WHEN status='PAID' THEN amount ELSE 0 END),0) AS paid_amount
     FROM orders WHERE environment=? AND created_at >= ?
     GROUP BY day ORDER BY day`
  ).all(req.environment, new Date(Date.now() - days * 86400000).toISOString().slice(0, 10));
  res.json({ environment: req.environment, days, data: rows });
});

router.get('/listener', admin, (req, res) => {
  const environment = req.environment;
  const listenerKeys = db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM listener_api_keys WHERE environment=? ORDER BY created_at DESC').all(environment);
  res.json({
    endpoint: `/api/listener/${environment}/mutations`,
    health_endpoint: `/api/listener/${environment}/health`,
    configured: listenerKeys.length > 0 || Boolean(LISTENER_KEYS[environment]),
    keys: listenerKeys
  });
});

module.exports = router;
