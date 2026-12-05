const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin, now } = require('../middleware');
const { decodeImageData, getFileStorage, makeImageKey } = require('../lib/file-storage');

const router = createRouter();
const DEFAULT_BRAND = { merchant_name: 'QRIS Gateway', accent_color: '#0f172a', logo_key: null };
const MAX_LOGO_BYTES = 1024 * 1024;

async function readBrand(environment) {
  return await db.prepare('SELECT merchant_name,accent_color,logo_key FROM checkout_brand_profiles WHERE environment=?').get(environment)
    || DEFAULT_BRAND;
}

function publicBrand(profile, environment) {
  const { logo_key: _logoKey, ...brand } = profile;
  const filename = profile.logo_key?.split('/').pop();
  return {
    ...brand,
    logo_url: filename ? `/api/public/checkout/brand-logo/${environment}/${filename}` : null
  };
}

router.get('/', admin, async (req, res) => res.json(publicBrand(await readBrand(req.environment), req.environment)));

router.put('/', admin, async (req, res) => {
  const body = req.body || {};
  const current = await readBrand(req.environment);
  const merchantName = body.merchant_name === undefined ? current.merchant_name : body.merchant_name;
  const accentColor = body.accent_color === undefined ? current.accent_color : body.accent_color;
  if (typeof merchantName !== 'string' || merchantName.trim().length < 2 || merchantName.trim().length > 80) {
    return res.status(400).json({ error: 'Nama merchant harus berisi 2-80 karakter' });
  }
  if (typeof accentColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(accentColor)) {
    return res.status(400).json({ error: 'Warna brand harus berupa kode hex #RRGGBB' });
  }
  await db.prepare(`INSERT INTO checkout_brand_profiles(environment,merchant_name,accent_color,logo_key,updated_at)
    VALUES(?,?,?,?,?)
    ON CONFLICT(environment) DO UPDATE SET merchant_name=excluded.merchant_name,
      accent_color=excluded.accent_color,updated_at=excluded.updated_at`)
    .run(req.environment, merchantName.trim(), accentColor.toLowerCase(), current.logo_key, now());
  res.json(publicBrand({
    merchant_name: merchantName.trim(),
    accent_color: accentColor.toLowerCase(),
    logo_key: current.logo_key
  }, req.environment));
});

router.post('/logo', admin, async (req, res, next) => {
  const current = await readBrand(req.environment);
  let image;
  try {
    image = decodeImageData(req.body?.image_data_url, MAX_LOGO_BYTES);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const key = makeImageKey('branding', req.environment, image.contentType);
  try {
    await getFileStorage().put(key, image.bytes, image.contentType);
  } catch (error) {
    next(error);
    return;
  }
  try {
    await db.prepare(`INSERT INTO checkout_brand_profiles(environment,merchant_name,accent_color,logo_key,updated_at)
      VALUES(?,?,?,?,?)
      ON CONFLICT(environment) DO UPDATE SET logo_key=excluded.logo_key,updated_at=excluded.updated_at`)
      .run(req.environment, current.merchant_name, current.accent_color, key, now());
  } catch (error) {
    try {
      await getFileStorage().delete(key);
    } catch (cleanupError) {
      console.error('Gagal membersihkan logo checkout setelah penyimpanan profil gagal', cleanupError);
    }
    next(error);
    return;
  }
  let cleanupWarning;
  if (current.logo_key) {
    try {
      await getFileStorage().delete(current.logo_key);
    } catch (error) {
      console.error('Logo checkout baru aktif tetapi logo lama gagal dihapus', error);
      cleanupWarning = 'Logo baru aktif, tetapi file logo lama gagal dibersihkan.';
    }
  }
  res.json({ ...publicBrand({ ...current, logo_key: key }, req.environment), ...(cleanupWarning ? { cleanup_warning: cleanupWarning } : {}) });
});

router.delete('/logo', admin, async (req, res, next) => {
  try {
    const current = await readBrand(req.environment);
    await db.prepare(`INSERT INTO checkout_brand_profiles(environment,merchant_name,accent_color,logo_key,updated_at)
      VALUES(?,?,?,?,?)
      ON CONFLICT(environment) DO UPDATE SET logo_key=NULL,updated_at=excluded.updated_at`)
      .run(req.environment, current.merchant_name, current.accent_color, null, now());
    if (!current.logo_key) return res.json({ ok: true });
    try {
      await getFileStorage().delete(current.logo_key);
      res.json({ ok: true });
    } catch (error) {
      console.error('Logo dihapus dari konfigurasi tetapi file gagal dibersihkan', error);
      res.json({ ok: true, cleanup_warning: 'Logo dihapus dari konfigurasi, tetapi file lama gagal dibersihkan.' });
    }
  } catch (error) {
    next(error);
  }
});

module.exports = router;
