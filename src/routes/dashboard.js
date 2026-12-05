const express = require('express');
const { db } = require('../db');
const { admin, LISTENER_KEYS } = require('../middleware');

const router = express.Router();

router.get('/', admin, (req, res) => {
  const environment = req.environment;
  const stats = db.prepare(
    `SELECT COUNT(*) total,
            COALESCE(SUM(status='PENDING'),0) pending,
            COALESCE(SUM(status='PAID'),0) paid
     FROM orders WHERE environment=?`
  ).get(environment);
  const orders = db.prepare(`SELECT invoice_id, amount, base_amount, unique_code, payment_method, account_id, account_name,
    account_bank, status, expires_at, paid_at, payment_source, qris_id, qris_name, created_at
    FROM orders WHERE environment=? ORDER BY created_at DESC LIMIT 50`).all(environment);
  const mutations = db.prepare('SELECT source, reference, amount, occurred_at, received_at, matched_order_id FROM mutations WHERE environment=? ORDER BY received_at DESC LIMIT 50').all(environment);
  const webhooks = db.prepare('SELECT id,url,active FROM webhook_configs WHERE environment=? ORDER BY rowid DESC').all(environment);
  const deliveries = db.prepare('SELECT event_id,url,status,attempted_at FROM webhook_deliveries WHERE environment=? ORDER BY attempted_at DESC LIMIT 50').all(environment);
  const qrisProfiles = db.prepare('SELECT qris_id,name,active,created_at FROM qris_profiles WHERE environment=? ORDER BY created_at DESC').all(environment);
  const apiKeys = db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM api_keys WHERE environment=? ORDER BY created_at DESC').all(environment);
  const listenerKeys = db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM listener_api_keys WHERE environment=? ORDER BY created_at DESC').all(environment);
  const paymentAudits = db.prepare('SELECT invoice_id,admin_username,previous_status,new_status,reason,created_at FROM payment_status_audits WHERE environment=? ORDER BY created_at DESC LIMIT 50').all(environment);
  res.json({
    environment,
    listener: {
      endpoint: `/api/listener/${environment}/mutations`,
      health_endpoint: `/api/listener/${environment}/health`,
      configured: listenerKeys.length > 0 || Boolean(LISTENER_KEYS[environment])
    },
    stats, orders, mutations, webhooks, deliveries, qrisProfiles, apiKeys, listenerKeys, paymentAudits
  });
});

module.exports = router;
