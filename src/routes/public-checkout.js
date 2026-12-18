const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const QRCode = require('qrcode/lib/server');
const { db } = require('../lib/runtime-context');
const { hash, now } = require('../middleware');
const { getFileStorage } = require('../lib/file-storage');
const { decryptSensitive, encryptSensitive } = require('../lib/sensitive-data');
const { getCheckoutMethods } = require('../lib/checkout-methods');
const { reserveUniqueAmount, reserveExactAmount } = require('../lib/reservations');
const { buildDynamicQrisPayload, QrisPayloadError } = require('../qris-payload');
const { UniqueAmountAllocationError } = require('../unique-amount');

const router = createRouter();

function protectCheckoutResponse(res) {
  res.set({
    'Cache-Control': 'no-store, private',
    'Pragma': 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow'
  });
}

async function findCheckout(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const orderCheckout = await db.prepare(`SELECT o.*,c.expires_at AS checkout_link_expires_at FROM checkout_links c
    JOIN orders o ON o.id=c.order_id AND o.environment=c.environment
    WHERE c.token_hash=? AND c.revoked_at IS NULL`)
    .get(hash(token));
  if (orderCheckout) return { order: orderCheckout, session: null };
  const session = await db.prepare(`SELECT * FROM checkout_sessions
    WHERE token_hash=? AND revoked_at IS NULL AND status IN ('PENDING','ORDER_CREATED','EXPIRED')`)
    .get(hash(token));
  if (!session) return null;
  const order = session.order_id
    ? await db.prepare('SELECT * FROM orders WHERE id=? AND environment=?').get(session.order_id, session.environment)
    : null;
  return { order: order || null, session };
}

function getPublicStatus(checkout) {
  const { order, session } = checkout;
  if (order) {
    const expired = Date.parse(order.expires_at) <= Date.now()
      || (order.checkout_link_expires_at && Date.parse(order.checkout_link_expires_at) <= Date.now());
    return order.status === 'PENDING' && expired ? 'EXPIRED' : order.status;
  }
  if (!session) return 'EXPIRED';
  if (session.status === 'REVOKED' || session.status === 'EXPIRED') return session.status;
  return Date.parse(session.expires_at) <= Date.now() ? 'EXPIRED' : 'PENDING';
}

function publicStatusPayload(checkout) {
  const { order, session } = checkout;
  const status = getPublicStatus(checkout);
  const result = {
    invoice_id: order?.invoice_id || session.invoice_id,
    status,
    expires_at: order?.expires_at || session.expires_at
  };
  if (status === 'PAID') {
    result.paid_at = order?.paid_at;
    result.return_url = order?.checkout_return_url || session?.return_url;
  }
  return result;
}

router.get('/brand-logo/:environment/:filename', async (req, res, next) => {
  try {
    const { environment, filename } = req.params;
    if (!['sandbox', 'production'].includes(environment) || !/^[a-f0-9-]{36}\.(?:png|jpg|webp)$/.test(filename)) {
      return res.status(404).json({ error: 'Logo tidak ditemukan' });
    }
    const key = `branding/${environment}/${filename}`;
    const profile = await db.prepare('SELECT 1 FROM checkout_brand_profiles WHERE environment=? AND logo_key=?').get(environment, key);
    if (!profile) return res.status(404).json({ error: 'Logo tidak ditemukan' });
    const image = await getFileStorage().get(key);
    if (!image) return res.status(404).json({ error: 'Logo tidak tersedia' });
    res.set({
      'Content-Type': image.contentType,
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff'
    });
    res.send(image.bytes);
  } catch (error) {
    next(error);
  }
});

router.get('/:token/status', async (req, res) => {
  protectCheckoutResponse(res);
  const checkout = await findCheckout(req.params.token);
  if (!checkout) return res.status(404).json({ error: 'Checkout tidak ditemukan atau link sudah tidak berlaku' });
  res.json(publicStatusPayload(checkout));
});

router.get('/:token', async (req, res, next) => {
  protectCheckoutResponse(res);
  const checkout = await findCheckout(req.params.token);
  if (!checkout) return res.status(404).json({ error: 'Checkout tidak ditemukan atau link sudah tidak berlaku' });

  const { order, session } = checkout;
  const status = getPublicStatus(checkout);
  const environment = order?.environment || session.environment;
  const brand = await db.prepare('SELECT merchant_name,accent_color,logo_key FROM checkout_brand_profiles WHERE environment=?')
    .get(environment);
  const result = {
    ...publicStatusPayload(checkout),
    amount: order?.amount ?? session.amount,
    base_amount: order?.base_amount ?? session.amount,
    unique_code: order?.unique_code ?? 0,
    description: session?.description || null,
    fixed_amount: session?.source === 'dashboard',
    created_at: order?.created_at || session?.created_at,
    payment_method: order?.payment_method || null,
    brand: (() => {
      if (!brand) return { merchant_name: 'AutoMutasi', accent_color: '#0f172a', logo_url: null };
      const filename = brand.logo_key?.split('/').pop();
      return {
        merchant_name: brand.merchant_name,
        accent_color: brand.accent_color,
        logo_url: filename ? `/api/public/checkout/brand-logo/${environment}/${filename}` : null
      };
    })()
  };
  if (status !== 'PENDING') return res.json(result);
  if (!order) {
    const methods = await getCheckoutMethods(environment, {
      qris_id: session.qris_id,
      account_id: session.account_id
    });
    result.available_methods = [
      ...(methods.qrisAvailable ? ['qris'] : []),
      ...(methods.accounts.length ? ['account'] : [])
    ];
    result.account_options = methods.accounts.map(account => ({
      id: account.id,
      name: account.name,
      bank: account.bank,
      account_number_masked: account.account_number_masked
    }));
    return res.json(result);
  }

  if (order.payment_method === 'account') {
    result.account_name = order.account_name;
    result.account_bank = order.account_bank;
    result.account_number = decryptSensitive(order.account_number);
  } else {
    try {
      result.qr_data_url = await QRCode.toDataURL(order.qris_payload, {
        errorCorrectionLevel: 'M',
        margin: 4,
        width: 512
      });
    } catch (error) {
      return next(error);
    }
  }
  res.json(result);
});

router.post('/:token/select-method', async (req, res) => {
  protectCheckoutResponse(res);
  const checkout = await findCheckout(req.params.token);
  if (!checkout?.session) return res.status(404).json({ error: 'Sesi checkout tidak ditemukan atau link sudah tidak berlaku' });
  const { session } = checkout;
  if (checkout.order) {
    const sameAccount = req.body?.payment_method !== 'account'
      || (req.body?.account_id || session.account_id || null) === checkout.order.account_id;
    if (checkout.order.payment_method === req.body?.payment_method && sameAccount) {
      return res.json({
        ok: true,
        invoice_id: session.invoice_id,
        payment_method: checkout.order.payment_method
      });
    }
    return res.status(409).json({ error: 'Metode pembayaran untuk sesi ini sudah dipilih' });
  }
  if (getPublicStatus(checkout) !== 'PENDING') {
    return res.status(409).json({ error: 'Sesi checkout sudah kedaluwarsa atau tidak dapat digunakan' });
  }

  const paymentMethod = req.body?.payment_method;
  if (!['qris', 'account'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'payment_method harus qris atau account' });
  }
  let reservation = null;
  try {
    const methods = await getCheckoutMethods(session.environment, {
      qris_id: session.qris_id,
      account_id: session.account_id
    });
    let profile = null;
    let account = null;
    if (paymentMethod === 'qris') {
      if (!methods.qrisProfile) return res.status(503).json({ error: 'QRIS aktif belum dikonfigurasi untuk checkout ini' });
      profile = methods.qrisProfile;
      reservation = session.source === 'api'
        ? await reserveUniqueAmount(session.environment, session.amount, undefined, session.expires_at)
        : await reserveExactAmount(session.environment, session.amount, session.expires_at);
    } else {
      const requestedAccountId = req.body?.account_id || session.account_id;
      if (session.account_id && req.body?.account_id && req.body.account_id !== session.account_id) {
        return res.status(400).json({ error: 'Rekening transfer sudah ditentukan untuk checkout ini' });
      }
      if (typeof requestedAccountId !== 'string' || !requestedAccountId) {
        return res.status(400).json({ error: 'Pilih rekening tujuan transfer' });
      }
      account = methods.accounts.find(item => item.id === requestedAccountId);
      if (!account) return res.status(404).json({ error: 'Rekening aktif tidak ditemukan pada environment ini' });
      account.account_number = decryptSensitive(account.account_number);
      reservation = await reserveUniqueAmount(session.environment, session.amount, undefined, session.expires_at);
    }

    let payload = null;
    if (paymentMethod === 'qris') {
      try {
        payload = buildDynamicQrisPayload(profile.payload, reservation.amount);
      } catch (error) {
        await db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservation.id);
        reservation = null;
        if (error instanceof QrisPayloadError) return res.status(422).json({ error: error.message });
        throw error;
      }
    }
    const timestamp = now();
    const orderId = crypto.randomUUID();
    const orderValues = [
      orderId, session.invoice_id, reservation.amount, session.amount, reservation.code,
      paymentMethod, account?.id || null, account?.name || null, account?.bank || null,
      encryptSensitive(account?.account_number || null), payload || '', 'PENDING', session.expires_at,
      timestamp, session.environment, profile?.qris_id || null, profile?.name || null, session.return_url,
      session.source === 'api' ? 'api' : 'dashboard', session.id, timestamp, session.environment, session.invoice_id, reservation.id
    ];
    const statements = [{
      sql: `INSERT INTO orders
        (id,invoice_id,amount,base_amount,unique_code,payment_method,account_id,account_name,account_bank,
         account_number,qris_payload,status,expires_at,created_at,environment,qris_id,qris_name,checkout_return_url,source)
           SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS (SELECT 1 FROM checkout_sessions WHERE id=? AND status='PENDING'
          AND expires_at>? AND revoked_at IS NULL AND order_id IS NULL)
          AND NOT EXISTS (SELECT 1 FROM orders WHERE environment=? AND invoice_id=?)
          AND EXISTS (SELECT 1 FROM amount_reservations WHERE id=? AND order_id IS NULL)`,
      values: orderValues
    }, {
      sql: `UPDATE checkout_sessions SET status='ORDER_CREATED',order_id=?
        WHERE id=? AND status='PENDING' AND order_id IS NULL
          AND EXISTS (SELECT 1 FROM orders WHERE id=? AND environment=?)`,
      values: [orderId, session.id, orderId, session.environment]
    }, {
      sql: 'UPDATE amount_reservations SET order_id=? WHERE id=? AND order_id IS NULL AND EXISTS (SELECT 1 FROM orders WHERE id=?)',
      values: [orderId, reservation.id, orderId]
    }];
    const results = await db.batch(statements);
    if (!results[0]?.changes || !results[1]?.changes || !results[2]?.changes) {
      await db.batch([
        { sql: "UPDATE orders SET status='EXPIRED' WHERE id=? AND status='PENDING'", values: [orderId] },
        { sql: "UPDATE checkout_sessions SET status='EXPIRED' WHERE id=? AND order_id=?", values: [session.id, orderId] },
        { sql: 'DELETE FROM amount_reservations WHERE id=?', values: [reservation.id] }
      ]);
      reservation = null;
      return res.status(409).json({ error: 'Sesi checkout sudah diproses atau nominal tidak lagi tersedia' });
    }
    reservation = null;
    res.json({ ok: true, invoice_id: session.invoice_id, payment_method: paymentMethod });
  } catch (error) {
    if (reservation) await db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservation.id);
    if (error instanceof UniqueAmountAllocationError) {
      return res.status(error.status).json({ error: error.message, ...(error.code ? { code: error.code } : {}) });
    }
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({
        error: 'Nominal pembayaran sudah dipakai order pending lain di environment ini',
        code: 'UNIQUE_AMOUNT_CONFLICT',
      });
    }
    throw error;
  }
});

module.exports = router;
