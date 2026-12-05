const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { listener, now, hash, parseAmount } = require('../middleware');
const { dispatchWebhooks } = require('../lib/webhooks');

const router = createRouter();

router.get('/:environment/health', listener, (req, res) => res.json({ status: 'ok', environment: req.environment }));
router.get('/:environment/accounts', listener, async (req, res) => {
  const accounts = await db.prepare(
    'SELECT id,name,bank,account_number_masked FROM accounts WHERE environment=? AND active=1 ORDER BY created_at'
  ).all(req.environment);
  res.json(accounts);
});

async function resolveAccount(environment, requested) {
  if (requested !== undefined && requested !== null && requested !== '') {
    if (typeof requested !== 'string' || requested.length > 80) return { error: 'account_id tidak valid' };
    const account = await db.prepare('SELECT id FROM accounts WHERE id=? AND environment=?').get(requested, environment);
    if (!account) return { error: 'account_id tidak dikenal pada environment ini' };
    return { id: account.id };
  }
  const fallback = await db.prepare('SELECT id FROM accounts WHERE environment=? AND active=1 ORDER BY created_at LIMIT 1').get(environment);
  return { id: fallback?.id || null };
}

async function receiveMutation(req, res) {
  const { reference, amount: rawAmount, source = 'android-listener', occurred_at = null, account_id, balance_after } = req.body || {};
  const environment = req.environment;
  const amount = parseAmount(rawAmount);
  if (typeof reference !== 'string' || reference.length < 3 || reference.length > 160 || !amount
    || typeof source !== 'string' || !source.trim() || source.length > 100
    || (occurred_at !== null && (typeof occurred_at !== 'string' || occurred_at.length > 80 || !Number.isFinite(Date.parse(occurred_at))))) {
    return res.status(400).json({ error: 'reference, amount integer positif, source, dan occurred_at valid wajib diisi' });
  }
  const account = await resolveAccount(environment, account_id);
  if (account.error) return res.status(400).json({ error: account.error });
  const balance = balance_after === undefined || balance_after === null ? null : parseAmount(balance_after);
  if (balance_after !== undefined && balance_after !== null && balance === null) {
    return res.status(400).json({ error: 'balance_after harus bilangan bulat positif bila dikirim' });
  }
  const paymentSource = source.trim();
  const rawHash = hash(JSON.stringify(req.body));
  const received = now();
  try {
    const pending = await db.prepare(`SELECT * FROM orders
      WHERE environment=? AND amount=? AND status='PENDING' AND expires_at>?
        AND (payment_method='qris' OR (payment_method='account' AND account_id=?))
      ORDER BY created_at`).all(environment, amount, received, account.id);
    // Multiple open orders at the same amount are ambiguous: leave mutation unmatched for review.
    const order = pending.length === 1 ? pending[0] : null;
    const mutationId = crypto.randomUUID();
    const statements = [{
      sql: `INSERT INTO mutations
        (id,source,reference,amount,occurred_at,received_at,matched_order_id,raw_hash,environment,account_id,direction,balance_after)
        VALUES(?,?,?,?,?,?,CASE WHEN ? IS NOT NULL AND (
          SELECT COUNT(*) FROM orders WHERE environment=? AND amount=? AND status='PENDING' AND expires_at>?
            AND (payment_method='qris' OR (payment_method='account' AND account_id=?))
        )=1 AND EXISTS (
          SELECT 1 FROM orders WHERE id=? AND status='PENDING' AND expires_at>?
        ) THEN ? ELSE NULL END,?,?,?,'credit',?)`,
      values: [
        mutationId, source, reference, amount, occurred_at, received, order?.id || null,
        environment, amount, received, account.id, order?.id || null, received,
        order?.id || null, rawHash, environment, account.id, balance
      ]
    }];
    if (order) {
      statements.push({
        sql: `UPDATE orders SET status='PAID',paid_at=?,payment_source=?
          WHERE id=? AND environment=? AND status='PENDING' AND EXISTS (
            SELECT 1 FROM mutations WHERE id=? AND matched_order_id=?
          )`,
        values: [received, paymentSource, order.id, environment, mutationId, order.id]
      });
      statements.push({
        sql: 'DELETE FROM amount_reservations WHERE order_id=? AND EXISTS (SELECT 1 FROM orders WHERE id=? AND status=\'PAID\')',
        values: [order.id, order.id]
      });
    }
    const batchResults = await db.batch(statements);
    const match = order && batchResults[1]?.changes
      ? { ...order, status: 'PAID', paid_at: received, payment_source: paymentSource }
      : null;
    if (match) {
      const event = {
        id: crypto.randomUUID(), event: 'payment.succeeded', invoice_id: match.invoice_id,
        amount: match.amount, paid_at: match.paid_at, environment,
        payment_source: paymentSource,
        payment_method: match.payment_method,
        qris_id: match.qris_id, qris_name: match.qris_name,
        account_id: match.account_id, account_name: match.account_name, account_bank: match.account_bank,
        verification_method: 'android_listener'
      };
      await dispatchWebhooks(event, environment);
    }
    res.status(202).json({
      received: true, matched: Boolean(match), invoice_id: match?.invoice_id || null,
      payment_source: paymentSource, account_id: account.id
    });
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(200).json({ received: true, duplicate: true, matched: false });
    console.error('Gagal menyimpan mutasi listener', e);
    res.status(500).json({ error: 'Gagal menyimpan mutasi' });
  }
}

router.post('/:environment/mutations', listener, receiveMutation);
router.post('/mutations', listener, receiveMutation);

module.exports = router;