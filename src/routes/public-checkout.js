const { createRouter } = require('../lib/express-router');
const QRCode = require('qrcode/lib/server');
const { db } = require('../lib/runtime-context');
const { hash } = require('../middleware');
const { getFileStorage } = require('../lib/file-storage');
const { decryptSensitive } = require('../lib/sensitive-data');

const router = createRouter();

function protectCheckoutResponse(res) {
  res.set({
    'Cache-Control': 'no-store, private',
    'Pragma': 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow'
  });
}

async function findOrder(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  return await db.prepare(`SELECT o.*,c.expires_at AS checkout_link_expires_at FROM checkout_links c
    JOIN orders o ON o.id=c.order_id AND o.environment=c.environment
    WHERE c.token_hash=? AND c.revoked_at IS NULL`)
    .get(hash(token));
}

function getPublicStatus(order) {
  const expired = order.status === 'PENDING'
    && (Date.parse(order.expires_at) <= Date.now() || Date.parse(order.checkout_link_expires_at) <= Date.now());
  return expired ? 'EXPIRED' : order.status;
}

function publicStatusPayload(order) {
  const status = getPublicStatus(order);
  const result = {
    invoice_id: order.invoice_id,
    status,
    expires_at: order.expires_at
  };
  if (status === 'PAID') {
    result.paid_at = order.paid_at;
    result.return_url = order.checkout_return_url;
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
  const order = await findOrder(req.params.token);
  if (!order) return res.status(404).json({ error: 'Checkout tidak ditemukan atau link sudah tidak berlaku' });
  res.json(publicStatusPayload(order));
});

router.get('/:token', async (req, res, next) => {
  protectCheckoutResponse(res);
  const order = await findOrder(req.params.token);
  if (!order) return res.status(404).json({ error: 'Checkout tidak ditemukan atau link sudah tidak berlaku' });

  const status = getPublicStatus(order);
  const brand = await db.prepare('SELECT merchant_name,accent_color,logo_key FROM checkout_brand_profiles WHERE environment=?')
    .get(order.environment);
  const result = {
    ...publicStatusPayload(order),
    amount: order.amount,
    created_at: order.created_at,
    payment_method: order.payment_method,
    brand: (() => {
      if (!brand) return { merchant_name: 'QRIS Gateway', accent_color: '#0f172a', logo_url: null };
      const filename = brand.logo_key?.split('/').pop();
      return {
        merchant_name: brand.merchant_name,
        accent_color: brand.accent_color,
        logo_url: filename ? `/api/public/checkout/brand-logo/${order.environment}/${filename}` : null
      };
    })()
  };
  if (status !== 'PENDING') return res.json(result);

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

module.exports = router;
