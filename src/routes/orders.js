const crypto = require('node:crypto');
const express = require('express');
const QRCode = require('qrcode');
const { db } = require('../db');
const { admin, requireApiKey, requireQrisId, now, parseAmount } = require('../middleware');
const { reserveUniqueAmount } = require('../lib/reservations');
const { dispatchWebhooks } = require('../lib/webhooks');
const { buildDynamicQrisPayload, QrisPayloadError } = require('../qris-payload');
const { UniqueAmountAllocationError } = require('../unique-amount');

const router = express.Router();

async function createOrder(req, res, next) {
  let reservationId = null;
  try {
    const { invoice_id, amount } = req.body || {};
    const environment = req.environment;
    const baseAmount = parseAmount(amount);
    if (typeof invoice_id !== 'string' || !/^[\w.-]{1,80}$/.test(invoice_id) || !baseAmount) {
      return res.status(400).json({ error: 'invoice_id (1-80 karakter) dan amount integer positif wajib diisi' });
    }
    const hasCustomCode = Object.prototype.hasOwnProperty.call(req.body || {}, 'unique_code');
    const customCode = hasCustomCode ? req.body.unique_code : undefined;
    const requestedQrisId = req.body?.qris_id;
    let profile;
    if (requestedQrisId) {
      profile = db.prepare('SELECT * FROM qris_profiles WHERE (qris_id=? OR id=?) AND active=1 AND environment=?')
        .get(String(requestedQrisId), String(requestedQrisId), environment);
    } else {
      const activeProfiles = db.prepare('SELECT * FROM qris_profiles WHERE active=1 AND environment=? ORDER BY created_at DESC').all(environment);
      if (activeProfiles.length > 1) return res.status(400).json({ error: 'Pilih qris_id karena ada beberapa QRIS aktif' });
      profile = activeProfiles[0];
    }
    if (requestedQrisId && !profile) {
      return res.status(404).json({ error: 'QRIS aktif dengan qris_id tersebut tidak ditemukan di environment API key ini' });
    }
    const staticPayload = profile?.payload;
    if (!staticPayload) return res.status(503).json({ error: 'QRIS aktif belum dikonfigurasi' });

    const created = now();
    const ttl = Math.max(1, Math.min(Number(process.env.ORDER_TTL_MINUTES) || 30, 1440));
    const expiresAt = new Date(Date.now() + ttl * 60000).toISOString();
    const reservation = reserveUniqueAmount(environment, baseAmount, customCode, expiresAt);
    reservationId = reservation.id;
    let payload;
    try {
      payload = buildDynamicQrisPayload(staticPayload, reservation.amount);
    } catch (error) {
      if (error instanceof QrisPayloadError) {
        db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservation.id);
        reservationId = null;
        return res.status(422).json({ error: error.message });
      }
      throw error;
    }
    const qr = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 4, width: 512 });
    const order = {
      id: crypto.randomUUID(), invoice_id, amount: reservation.amount, base_amount: baseAmount,
      unique_code: reservation.code, qris_payload: payload, status: 'PENDING',
      expires_at: expiresAt, created_at: created, environment,
      qris_id: profile.qris_id, qris_name: profile.name
    };
    db.transaction(() => {
      db.prepare(`INSERT INTO orders
        (id,invoice_id,amount,base_amount,unique_code,qris_payload,status,expires_at,created_at,environment,qris_id,qris_name)
        VALUES (@id,@invoice_id,@amount,@base_amount,@unique_code,@qris_payload,@status,@expires_at,@created_at,@environment,@qris_id,@qris_name)`).run(order);
      const attached = db.prepare('UPDATE amount_reservations SET order_id=? WHERE id=? AND order_id IS NULL')
        .run(order.id, reservation.id);
      if (!attached.changes) throw new Error('Reservasi nominal order tidak dapat dikaitkan');
    })();
    reservationId = null;
    res.status(201).json({
      id: order.id, invoice_id: order.invoice_id, amount: order.amount,
      base_amount: order.base_amount, unique_code: order.unique_code, status: order.status,
      expires_at: order.expires_at, created_at: order.created_at, environment,
      qris_id: order.qris_id, qris_name: order.qris_name, qr_data_url: qr
    });
  } catch (e) {
    if (reservationId) db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservationId);
    if (e instanceof UniqueAmountAllocationError) return res.status(e.status).json({ error: e.message });
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      if (String(e.message).includes('amount_reservations')) {
        return res.status(409).json({ error: 'Nominal akhir baru saja dipakai order lain; coba lagi' });
      }
      return res.status(409).json({ error: 'invoice_id sudah dipakai pada environment ini' });
    }
    next(e);
  }
}

router.post('/orders', admin, createOrder);
router.post('/v1/orders', requireApiKey, requireQrisId, createOrder);

router.post('/orders/:invoice_id/mark-paid', admin, (req, res) => {
  const reason = 'Dikonfirmasi manual oleh admin setelah pemeriksaan pembayaran';
  const environment = req.environment;
  const result = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE invoice_id=? AND environment=?').get(req.params.invoice_id, environment);
    if (!order) return { error: 'not_found' };
    if (order.status !== 'PENDING') return { error: 'not_pending' };
    const paidAt = now();
    const updated = db.prepare("UPDATE orders SET status='PAID',paid_at=?,payment_source='admin_manual' WHERE id=? AND environment=? AND status='PENDING'")
      .run(paidAt, order.id, environment);
    if (!updated.changes) return { error: 'not_pending' };
    db.prepare('DELETE FROM amount_reservations WHERE order_id=?').run(order.id);
    db.prepare(`INSERT INTO payment_status_audits
      (id,environment,order_id,invoice_id,admin_id,admin_username,previous_status,new_status,reason,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`)
      .run(crypto.randomUUID(), environment, order.id, order.invoice_id, req.adminUser.id, req.adminUser.username, order.status, 'PAID', reason, paidAt);
    return { order, paidAt };
  })();
  if (result.error === 'not_found') return res.status(404).json({ error: 'Order tidak ditemukan' });
  if (result.error === 'not_pending') return res.status(409).json({ error: 'Order ini bukan lagi berstatus menunggu pembayaran' });
  const event = {
    id: crypto.randomUUID(), event: 'payment.succeeded', invoice_id: result.order.invoice_id,
    amount: result.order.amount, paid_at: result.paidAt, environment,
    payment_source: 'admin_manual',
    qris_id: result.order.qris_id, qris_name: result.order.qris_name,
    verification_method: 'admin_manual', confirmed_by: req.adminUser.username, reason
  };
  dispatchWebhooks(event, environment);
  res.json({ ok: true, invoice_id: result.order.invoice_id, status: 'PAID', payment_source: 'admin_manual' });
});

const ORDER_COLUMNS = 'invoice_id,amount,base_amount,unique_code,status,expires_at,paid_at,payment_source,qris_id,qris_name,created_at';

router.get('/orders/:invoice_id', admin, (req, res) => {
  const row = db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE invoice_id=? AND environment=?`).get(req.params.invoice_id, req.environment);
  if (!row) return res.status(404).json({ error: 'Order tidak ditemukan' });
  res.json(row);
});

router.get('/v1/orders/:invoice_id', requireApiKey, (req, res) => {
  const row = db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE invoice_id=? AND environment=?`).get(req.params.invoice_id, req.environment);
  if (!row) return res.status(404).json({ error: 'Order tidak ditemukan' });
  res.json(row);
});

module.exports = router;
