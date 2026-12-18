const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin, getListenerKey } = require('../middleware');

const router = createRouter();

router.get('/', admin, async (req, res) => {
  const environment = req.environment;
  const stats = await db.prepare(
    `SELECT COUNT(*) total,
            COALESCE(SUM(status='PENDING'),0) pending,
            COALESCE(SUM(status='PAID'),0) paid
     FROM orders WHERE environment=?`
  ).get(environment);
  const orders = await db.prepare(`SELECT invoice_id, amount, base_amount, unique_code, payment_method, account_id, account_name,
    account_bank, status, expires_at, paid_at, payment_source, qris_id, qris_name, created_at,
    checkout_return_url IS NOT NULL AS hosted_checkout, source
    FROM orders WHERE environment=? ORDER BY created_at DESC LIMIT 50`).all(environment);
  const mutations = await db.prepare('SELECT source, reference, amount, occurred_at, received_at, matched_order_id FROM mutations WHERE environment=? ORDER BY received_at DESC LIMIT 50').all(environment);
  const webhooks = await db.prepare('SELECT id,url,active FROM webhook_configs WHERE environment=? ORDER BY rowid DESC').all(environment);
  const deliveries = await db.prepare('SELECT event_id,url,status,attempted_at,invoice_id,error_detail FROM webhook_deliveries WHERE environment=? ORDER BY attempted_at DESC LIMIT 50').all(environment);
  const qrisProfiles = await db.prepare('SELECT qris_id,name,active,created_at FROM qris_profiles WHERE environment=? ORDER BY created_at DESC').all(environment);
  const apiKeys = await db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM api_keys WHERE environment=? ORDER BY created_at DESC').all(environment);
  const listenerKeys = await db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM listener_api_keys WHERE environment=? ORDER BY created_at DESC').all(environment);
  const listenerEvents = await db.prepare('SELECT id,device_id,stage,source,reference,amount,detail,created_at FROM listener_events WHERE environment=? ORDER BY created_at DESC LIMIT 100').all(environment);
  const paymentAudits = await db.prepare('SELECT invoice_id,admin_username,previous_status,new_status,reason,created_at FROM payment_status_audits WHERE environment=? ORDER BY created_at DESC LIMIT 50').all(environment);
  res.json({
    environment,
    listener: {
      endpoint: `/api/listener/${environment}/mutations`,
      health_endpoint: `/api/listener/${environment}/health`,
      configured: listenerKeys.length > 0 || Boolean(getListenerKey(environment))
    },
    stats, orders, mutations, webhooks, deliveries, qrisProfiles, apiKeys, listenerKeys, listenerEvents, paymentAudits
  });
});

module.exports = router;
