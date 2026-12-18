const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const QRCode = require('qrcode/lib/server');
const { db, getConfig } = require('../lib/runtime-context');
const { admin, requireApiKey, requireApiPaymentMethod, now, parseAmount, hash } = require('../middleware');
const { reserveUniqueAmount } = require('../lib/reservations');
const { dispatchWebhooks } = require('../lib/webhooks');
const { encryptSensitive, decryptSensitive } = require('../lib/sensitive-data');
const { buildDynamicQrisPayload, QrisPayloadError } = require('../qris-payload');
const { UniqueAmountAllocationError } = require('../unique-amount');
const {
  CheckoutInputError,
  CheckoutConfigurationError,
  validateReturnUrl,
  getPublicBaseUrl,
  prepareCheckoutSession,
  prepareCheckoutLink,
  rotateCheckoutLink
} = require('../lib/checkout');
const { getCheckoutMethods } = require('../lib/checkout-methods');

const router = createRouter();

async function createHostedSelectionSession(req, res, { invoiceId, baseAmount, expiresAt, created, returnUrl, source }) {
  const environment = req.environment;
  const rawQrisId = req.body?.qris_id;
  const requestedQrisId = typeof rawQrisId === 'string'
    ? rawQrisId
    : Number.isSafeInteger(rawQrisId) ? String(rawQrisId) : rawQrisId;
  const accountId = req.body?.account_id;
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'unique_code')) {
    return res.status(400).json({ error: 'unique_code hanya dapat dikirim jika payment_method dipatok saat order dibuat' });
  }
  if (requestedQrisId !== undefined
    && (typeof requestedQrisId !== 'string' || !/^\d{4}$/.test(requestedQrisId))) {
    return res.status(400).json({ error: 'qris_id harus berisi ID QRIS empat digit' });
  }
  if (accountId !== undefined && (typeof accountId !== 'string' || !accountId || accountId.length > 80)) {
    return res.status(400).json({ error: 'account_id rekening tidak valid' });
  }
  const description = req.body?.description;
  if (description !== undefined && (typeof description !== 'string' || description.trim().length > 120)) {
    return res.status(400).json({ error: 'description maksimal 120 karakter' });
  }
  const methods = await getCheckoutMethods(environment, { qris_id: requestedQrisId, account_id: accountId });
  if (requestedQrisId && !methods.qrisAvailable) {
    return res.status(404).json({ error: 'QRIS aktif dengan qris_id tersebut tidak ditemukan di environment API key ini' });
  }
  if (accountId && !methods.accounts.length) {
    return res.status(404).json({ error: 'Rekening aktif tidak ditemukan pada environment ini' });
  }
  if (!methods.qrisAvailable && !methods.accounts.length) {
    return res.status(503).json({ error: 'QRIS atau rekening aktif belum dikonfigurasi untuk checkout ini' });
  }
  try {
    const checkoutSession = prepareCheckoutSession({
      invoice_id: invoiceId,
      amount: baseAmount,
      description: typeof description === 'string' ? description.trim() || null : null,
      environment,
      source,
      expires_at: expiresAt,
      created_at: created,
      return_url: returnUrl,
      account_id: accountId || null,
      qris_id: requestedQrisId || null
    });
    const result = await db.prepare(checkoutSession.statement.sql).run(...checkoutSession.statement.values);
    if (!result.changes) return res.status(409).json({ error: 'invoice_id sudah dipakai pada environment ini' });
    const sessionId = checkoutSession.statement.values[0];
    return res.status(201).json({
      id: sessionId,
      invoice_id: invoiceId,
      amount: baseAmount,
      base_amount: baseAmount,
      unique_code: 0,
      payment_method: null,
      account_id: null,
      account_name: null,
      account_bank: null,
      account_number: null,
      status: 'PENDING',
      expires_at: expiresAt,
      created_at: created,
      environment,
      qris_id: requestedQrisId || null,
      qris_name: null,
      qr_data_url: null,
      checkout_mode: 'hosted',
      checkout_url: checkoutSession.url
    });
  } catch (error) {
    if (error instanceof CheckoutConfigurationError) return res.status(error.status).json({ error: error.message });
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'invoice_id sudah dipakai pada environment ini' });
    }
    throw error;
  }
}

async function createOrder(req, res, next) {
  let reservationId = null;
  try {
    const { invoice_id, amount } = req.body || {};
    const environment = req.environment;
    const checkoutMode = req.body?.checkout_mode ?? 'embedded';
    const hasPaymentMethod = Object.prototype.hasOwnProperty.call(req.body || {}, 'payment_method');
    const paymentMethod = hasPaymentMethod ? req.body.payment_method : checkoutMode === 'hosted' ? null : 'qris';
    const baseAmount = parseAmount(amount);
    if (typeof invoice_id !== 'string' || !/^[\w.-]{1,80}$/.test(invoice_id) || !baseAmount) {
      return res.status(400).json({ error: 'invoice_id (1-80 karakter) dan amount integer positif wajib diisi' });
    }
    if (!['embedded', 'hosted'].includes(checkoutMode)) {
      return res.status(400).json({ error: 'checkout_mode harus embedded atau hosted' });
    }
    if (paymentMethod !== null && !['qris', 'account'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'payment_method harus qris atau account' });
    }

    let checkoutReturnUrl = null;
    if (checkoutMode === 'hosted') {
      try {
        getPublicBaseUrl(environment);
        checkoutReturnUrl = await validateReturnUrl(req.body?.return_url, environment);
      } catch (error) {
        if (error instanceof CheckoutInputError || error instanceof CheckoutConfigurationError) {
          return res.status(error.status).json({ error: error.message });
        }
        throw error;
      }
    } else if (req.body?.return_url !== undefined) {
      return res.status(400).json({ error: 'return_url hanya dapat digunakan dengan checkout_mode hosted' });
    }

    const created = now();
    const ttl = Math.max(1, Math.min(Number(getConfig('ORDER_TTL_MINUTES')) || 30, 1440));
    const expiresAt = new Date(Date.now() + ttl * 60000).toISOString();
    const orderSource = req.orderSource || (req.apiKey ? 'api' : 'dashboard');
    if (checkoutMode === 'hosted' && paymentMethod === null) {
      return await createHostedSelectionSession(req, res, {
        invoiceId: invoice_id, baseAmount, expiresAt, created, returnUrl: checkoutReturnUrl,
        source: orderSource
      });
    }
    let profile = null;
    let account = null;
    let reservation = null;
    const hasCustomCode = Object.prototype.hasOwnProperty.call(req.body || {}, 'unique_code');
    const customCode = hasCustomCode ? req.body.unique_code : undefined;
    if (paymentMethod === 'account') {
      const accountId = req.body?.account_id;
      if (typeof accountId !== 'string' || !accountId || accountId.length > 80) {
        return res.status(400).json({ error: 'account_id rekening wajib dipilih' });
      }
      account = await db.prepare(`SELECT id,name,bank,account_number FROM accounts
        WHERE id=? AND environment=? AND active=1`).get(accountId, environment);
      if (!account) return res.status(404).json({ error: 'Rekening aktif tidak ditemukan pada environment ini' });
      account.account_number = decryptSensitive(account.account_number);
      if (!account.account_number) return res.status(422).json({ error: 'Nomor rekening lengkap belum diatur' });
      reservation = await reserveUniqueAmount(environment, baseAmount, customCode, expiresAt);
      reservationId = reservation.id;
    } else {
      const requestedQrisId = req.body?.qris_id;
      if (requestedQrisId) {
        profile = await db.prepare('SELECT * FROM qris_profiles WHERE (qris_id=? OR id=?) AND active=1 AND environment=?')
          .get(String(requestedQrisId), String(requestedQrisId), environment);
      } else {
        const activeProfiles = await db.prepare('SELECT * FROM qris_profiles WHERE active=1 AND environment=? ORDER BY created_at DESC').all(environment);
        if (activeProfiles.length > 1) return res.status(400).json({ error: 'Pilih qris_id karena ada beberapa QRIS aktif' });
        profile = activeProfiles[0];
      }
      if (requestedQrisId && !profile) {
        return res.status(404).json({ error: 'QRIS aktif dengan qris_id tersebut tidak ditemukan di environment API key ini' });
      }
      if (!profile?.payload) return res.status(503).json({ error: 'QRIS aktif belum dikonfigurasi' });
      reservation = await reserveUniqueAmount(
        environment,
        baseAmount,
        customCode,
        expiresAt
      );
      reservationId = reservation.id;
    }
    let payload = null;
    let qr = null;
    if (paymentMethod === 'qris') {
      try {
        payload = buildDynamicQrisPayload(profile.payload, reservation.amount);
      } catch (error) {
        if (error instanceof QrisPayloadError) {
          await db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservation.id);
          reservationId = null;
          return res.status(422).json({ error: error.message });
        }
        throw error;
      }
      qr = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 4, width: 512 });
    }
    const orderAmount = reservation?.amount ?? baseAmount;
    const uniqueCode = reservation?.code ?? 0;
    const order = {
      id: crypto.randomUUID(), invoice_id, amount: orderAmount, base_amount: baseAmount,
      unique_code: uniqueCode, payment_method: paymentMethod, account_id: account?.id || null,
      account_name: account?.name || null, account_bank: account?.bank || null,
      account_number: account?.account_number || null, qris_payload: payload || '', status: 'PENDING',
      expires_at: expiresAt, created_at: created, environment,
      checkout_return_url: checkoutReturnUrl,
      qris_id: profile?.qris_id || null, qris_name: profile?.name || null,
      source: orderSource
    };
    const checkoutLink = checkoutMode === 'hosted'
      ? prepareCheckoutLink(order.id, environment, expiresAt, created)
      : null;
    const checkoutUrl = checkoutLink?.url || null;
    const orderColumns = `(id,invoice_id,amount,base_amount,unique_code,payment_method,account_id,account_name,account_bank,account_number,
      qris_payload,status,expires_at,created_at,environment,qris_id,qris_name,checkout_return_url,source)`;
    const orderValues = [
      order.id, order.invoice_id, order.amount, order.base_amount, order.unique_code, order.payment_method,
      order.account_id, order.account_name, order.account_bank, encryptSensitive(order.account_number), order.qris_payload,
      order.status, order.expires_at, order.created_at, order.environment, order.qris_id, order.qris_name,
      order.checkout_return_url, order.source, reservation?.id || null, reservation?.id || null, environment, invoice_id
    ];
    const statements = [{
      sql: `INSERT INTO orders ${orderColumns}
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
      WHERE (? IS NULL OR EXISTS (SELECT 1 FROM amount_reservations WHERE id=? AND order_id IS NULL))
        AND NOT EXISTS (
          SELECT 1 FROM checkout_sessions WHERE environment=? AND invoice_id=?
        )`,
      values: orderValues
    }];
    if (checkoutLink) {
      statements.push({
        sql: `${checkoutLink.statement.sql.replace('VALUES(?,?,?,?,?,?)', 'SELECT ?,?,?,?,?,?')}
          WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND environment=?)`,
        values: [...checkoutLink.statement.values, order.id, environment]
      });
    }
    if (reservation) {
      statements.push({
        sql: 'UPDATE amount_reservations SET order_id=? WHERE id=? AND order_id IS NULL AND EXISTS (SELECT 1 FROM orders WHERE id=?)',
        values: [order.id, reservation.id, order.id]
      });
    }
    const batchResults = await db.batch(statements);
    if (!batchResults[0]?.changes) {
      if (reservationId) {
        await db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservationId);
        reservationId = null;
      }
      const checkoutSession = await db.prepare('SELECT 1 FROM checkout_sessions WHERE environment=? AND invoice_id=?')
        .get(environment, invoice_id);
      if (checkoutSession) return res.status(409).json({ error: 'invoice_id sudah dipakai pada environment ini' });
      throw new Error('Order tidak dapat dibuat karena reservasi nominal tidak tersedia');
    }
    if (reservation && !batchResults[batchResults.length - 1]?.changes) {
      throw new Error('Reservasi nominal order tidak dapat dikaitkan');
    }
    reservationId = null;
    res.status(201).json({
      id: order.id, invoice_id: order.invoice_id, amount: order.amount,
      base_amount: order.base_amount, unique_code: order.unique_code, payment_method: order.payment_method,
      account_id: order.account_id, account_name: order.account_name, account_bank: order.account_bank,
      account_number: order.account_number, status: order.status,
      expires_at: order.expires_at, created_at: order.created_at, environment,
      qris_id: order.qris_id, qris_name: order.qris_name, qr_data_url: qr,
      checkout_mode: checkoutMode,
      ...(checkoutUrl ? { checkout_url: checkoutUrl } : {})
    });
  } catch (e) {
    if (reservationId) await db.prepare('DELETE FROM amount_reservations WHERE id=? AND order_id IS NULL').run(reservationId);
    if (e instanceof UniqueAmountAllocationError) {
      return res.status(e.status).json({ error: e.message, ...(e.code ? { code: e.code } : {}) });
    }
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      if (String(e.message).includes('amount_reservations')) {
        return res.status(409).json({
          error: 'Nominal akhir baru saja dipakai order lain; coba lagi',
          code: 'UNIQUE_AMOUNT_CONFLICT',
        });
      }
      return res.status(409).json({ error: 'invoice_id sudah dipakai pada environment ini' });
    }
    next(e);
  }
}

router.post('/orders', admin, createOrder);
router.post('/v1/orders', requireApiKey, (req, res, next) => { req.orderSource = 'api'; next(); }, createOrder);

router.post('/v1/orders/:invoice_id/cancel', requireApiKey, async (req, res) => {
  const order = await db.prepare(
    'SELECT id,status FROM orders WHERE invoice_id=? AND environment=?'
  ).get(req.params.invoice_id, req.environment);
  if (!order) return res.status(404).json({ error: 'ORDER_NOT_FOUND' });
  if (!['PENDING', 'EXPIRED'].includes(order.status)) {
    return res.status(409).json({ error: 'Order sudah diproses dan tidak dapat dibatalkan', status: order.status });
  }

  const results = await db.batch([
    {
      sql: "UPDATE orders SET status='EXPIRED' WHERE id=? AND environment=? AND status IN ('PENDING','EXPIRED')",
      values: [order.id, req.environment]
    },
    {
      sql: `DELETE FROM amount_reservations WHERE order_id=? AND EXISTS (
        SELECT 1 FROM orders WHERE id=? AND environment=? AND status='EXPIRED'
      )`,
      values: [order.id, order.id, req.environment]
    }
  ]);
  if (!results[0]?.changes && order.status !== 'EXPIRED') {
    const latest = await db.prepare(
      'SELECT status FROM orders WHERE id=? AND environment=?'
    ).get(order.id, req.environment);
    if (latest?.status === 'EXPIRED') {
      return res.json({ invoice_id: req.params.invoice_id, status: 'EXPIRED' });
    }
    return res.status(409).json({
      error: 'Order sudah diproses dan tidak dapat dibatalkan',
      status: latest?.status || order.status
    });
  }
  return res.json({ invoice_id: req.params.invoice_id, status: 'EXPIRED' });
});

async function renewCheckoutLink(req, res) {
  const order = await db.prepare('SELECT * FROM orders WHERE invoice_id=? AND environment=?')
    .get(req.params.invoice_id, req.environment);
  if (!order) {
    const session = await db.prepare(`SELECT s.*,o.status AS order_status,o.expires_at AS order_expires_at
      FROM checkout_sessions s LEFT JOIN orders o ON o.id=s.order_id AND o.environment=s.environment
      WHERE s.invoice_id=? AND s.environment=?`).get(req.params.invoice_id, req.environment);
    if (!session) return res.status(404).json({ error: 'Order tidak ditemukan' });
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
      WHERE id=? AND environment=? AND status IN ('PENDING','ORDER_CREATED') AND expires_at>?
        AND (order_id IS NULL OR EXISTS (
          SELECT 1 FROM orders WHERE id=checkout_sessions.order_id AND status='PENDING' AND expires_at>?
        ))`).run(hash(token), session.id, req.environment, now(), now());
    if (!result.changes) return res.status(409).json({ error: 'Link checkout tidak lagi dapat diterbitkan ulang' });
    return res.json({
      invoice_id: session.invoice_id,
      checkout_url: `${baseUrl}/#/pay/${token}`,
      expires_at: expiry
    });
  }
  if (!order.checkout_return_url) {
    return res.status(409).json({ error: 'Order ini dibuat dengan mode pembayaran langsung, bukan hosted' });
  }
  if (order.status !== 'PENDING' || Date.parse(order.expires_at) <= Date.now()) {
    return res.status(409).json({ error: 'Link hanya dapat diterbitkan ulang untuk order pending yang belum kedaluwarsa' });
  }
  try {
    const checkoutUrl = await rotateCheckoutLink(order);
    res.json({ invoice_id: order.invoice_id, checkout_url: checkoutUrl, expires_at: order.expires_at });
  } catch (error) {
    if (error instanceof CheckoutConfigurationError) return res.status(error.status).json({ error: error.message });
    throw error;
  }
}

router.post('/orders/:invoice_id/checkout-link', admin, renewCheckoutLink);
router.post('/v1/orders/:invoice_id/checkout-link', requireApiKey, renewCheckoutLink);

router.post('/orders/:invoice_id/mark-paid', admin, async (req, res) => {
  const reason = 'Dikonfirmasi manual oleh admin setelah pemeriksaan pembayaran';
  const environment = req.environment;
  const order = await db.prepare('SELECT * FROM orders WHERE invoice_id=? AND environment=?').get(req.params.invoice_id, environment);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan' });
  if (order.status === 'EXPIRED' || Date.parse(order.expires_at) <= Date.now()) {
    return res.status(409).json({ error: 'Order kedaluwarsa; konfirmasi lunas tidak diizinkan' });
  }
  if (order.status !== 'PENDING') return res.status(409).json({ error: 'Order ini bukan lagi berstatus menunggu pembayaran' });
  const paidAt = now();
  const results = await db.batch([
    {
      sql: "UPDATE orders SET status='PAID',paid_at=?,payment_source='admin_manual' WHERE id=? AND environment=? AND status='PENDING' AND expires_at>?",
      values: [paidAt, order.id, environment, paidAt]
    },
    { sql: 'DELETE FROM amount_reservations WHERE order_id=?', values: [order.id] },
    {
      sql: `INSERT INTO payment_status_audits
        (id,environment,order_id,invoice_id,admin_id,admin_username,previous_status,new_status,reason,created_at)
        SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (
          SELECT 1 FROM orders WHERE id=? AND status='PAID' AND paid_at=? AND payment_source='admin_manual'
        ) AND NOT EXISTS (
          SELECT 1 FROM payment_status_audits WHERE order_id=? AND created_at=?
        )`,
      values: [
        crypto.randomUUID(), environment, order.id, order.invoice_id, req.adminUser.id,
        req.adminUser.username, order.status, 'PAID', reason, paidAt, order.id, paidAt, order.id, paidAt
      ]
    }
  ]);
  if (!results[0]?.changes) return res.status(409).json({ error: 'Order ini bukan lagi berstatus menunggu pembayaran' });
  const event = {
    id: crypto.randomUUID(), event: 'payment.succeeded', invoice_id: order.invoice_id,
    amount: order.amount, paid_at: paidAt, environment,
    payment_source: 'admin_manual',
    payment_method: order.payment_method,
    qris_id: order.qris_id, qris_name: order.qris_name,
    account_id: order.account_id, account_name: order.account_name, account_bank: order.account_bank,
    verification_method: 'admin_manual', confirmed_by: req.adminUser.username, reason
  };
  if (order.source === 'api') await dispatchWebhooks(event, environment);
  res.json({ ok: true, invoice_id: order.invoice_id, status: 'PAID', payment_source: 'admin_manual' });
});

const ORDER_COLUMNS = 'invoice_id,amount,base_amount,unique_code,payment_method,account_id,account_name,account_bank,status,expires_at,paid_at,payment_source,qris_id,qris_name,created_at';
const ADMIN_ORDER_COLUMNS = `${ORDER_COLUMNS},account_number`;
const API_ORDER_COLUMNS = 'invoice_id,amount,base_amount,unique_code,payment_method,account_id,account_name,account_bank,account_number,status,expires_at,paid_at,payment_source,qris_id,qris_name,created_at';

router.get('/orders/:invoice_id', admin, async (req, res, next) => {
  try {
    const row = await db.prepare(`SELECT ${ADMIN_ORDER_COLUMNS},qris_payload FROM orders WHERE invoice_id=? AND environment=?`).get(req.params.invoice_id, req.environment);
    if (!row) {
      const session = await db.prepare(`SELECT id,invoice_id,amount,description,status,expires_at,created_at,order_id
        FROM checkout_sessions WHERE invoice_id=? AND environment=?`).get(req.params.invoice_id, req.environment);
      if (!session) return res.status(404).json({ error: 'Order tidak ditemukan' });
      if (session.order_id) return res.status(409).json({ error: 'Order checkout sedang disinkronkan; coba lagi' });
      res.json({
        id: session.id, invoice_id: session.invoice_id, amount: session.amount, base_amount: session.amount,
        unique_code: 0, payment_method: null, account_id: null, account_name: null, account_bank: null,
        account_number: null, description: session.description,
        status: session.status === 'PENDING' && Date.parse(session.expires_at) <= Date.now() ? 'EXPIRED' : session.status,
        expires_at: session.expires_at, created_at: session.created_at, qr_data_url: null
      });
      return;
    }
    const qr = row.qris_payload
      ? await QRCode.toDataURL(row.qris_payload, { errorCorrectionLevel: 'M', margin: 4, width: 512 })
      : null;
    const { qris_payload, ...details } = row;
    res.json({ ...details, account_number: decryptSensitive(details.account_number), qr_data_url: qr });
  } catch (error) {
    next(error);
  }
});

router.get('/v1/orders/:invoice_id', requireApiKey, async (req, res) => {
  const row = await db.prepare(`SELECT ${API_ORDER_COLUMNS} FROM orders WHERE invoice_id=? AND environment=?`).get(req.params.invoice_id, req.environment);
  if (!row) {
    const session = await db.prepare(`SELECT id,invoice_id,amount,description,status,expires_at,created_at,order_id
      FROM checkout_sessions WHERE invoice_id=? AND environment=?`).get(req.params.invoice_id, req.environment);
    if (!session) return res.status(404).json({ error: 'Order tidak ditemukan' });
    if (session.order_id) return res.status(409).json({ error: 'Order checkout sedang disinkronkan; coba lagi' });
    res.json({
      id: session.id, invoice_id: session.invoice_id, amount: session.amount, base_amount: session.amount,
      unique_code: 0, payment_method: null, account_id: null, account_name: null, account_bank: null,
      account_number: null, description: session.description,
      status: session.status === 'PENDING' && Date.parse(session.expires_at) <= Date.now() ? 'EXPIRED' : session.status,
      expires_at: session.expires_at, created_at: session.created_at, environment: req.environment,
      qris_id: null, qris_name: null
    });
    return;
  }
  res.json({ ...row, account_number: decryptSensitive(row.account_number) });
});

module.exports = router;
