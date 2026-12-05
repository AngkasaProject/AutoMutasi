const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin, now } = require('../middleware');
const { generateQrisId } = require('../lib/qris');
const { decodeImageData, getFileStorage, makeImageKey } = require('../lib/file-storage');

const router = createRouter();

router.get('/', admin, async (req, res) => {
  const profiles = await db.prepare('SELECT qris_id,name,active,created_at,source_image_key FROM qris_profiles WHERE environment=? ORDER BY created_at DESC')
    .all(req.environment);
  res.json(profiles.map(({ source_image_key, ...profile }) => ({
    ...profile,
    image_url: source_image_key ? `/api/qris-profiles/${profile.qris_id}/image` : null
  })));
});

router.get('/:id/image', admin, async (req, res, next) => {
  try {
    const profile = await db.prepare('SELECT source_image_key FROM qris_profiles WHERE (qris_id=? OR id=?) AND environment=?')
      .get(req.params.id, req.params.id, req.environment);
    if (!profile?.source_image_key) return res.status(404).json({ error: 'Gambar QRIS tidak ditemukan' });
    const image = await getFileStorage().get(profile.source_image_key);
    if (!image) return res.status(404).json({ error: 'File gambar QRIS tidak tersedia' });
    res.set({
      'Content-Type': image.contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.send(image.bytes);
  } catch (error) {
    next(error);
  }
});

router.post('/', admin, async (req, res, next) => {
  const { name, payload, image_data_url } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80
    || typeof payload !== 'string' || payload.length < 20 || payload.length > 4096) {
    return res.status(400).json({ error: 'Nama dan payload QRIS yang valid wajib diisi' });
  }
  let uploadedKey = null;
  try {
    let image = null;
    if (image_data_url !== undefined) {
      try {
        image = decodeImageData(image_data_url, 8 * 1024 * 1024);
      } catch (error) {
        return res.status(400).json({ error: error.message });
      }
      uploadedKey = makeImageKey('qris', req.environment, image.contentType);
      await getFileStorage().put(uploadedKey, image.bytes, image.contentType);
    }
    const qrisId = await generateQrisId(req.environment);
    const activeCount = (await db.prepare('SELECT COUNT(*) AS n FROM qris_profiles WHERE active=1 AND environment=?').get(req.environment)).n;
    const active = activeCount === 0 ? 1 : 0;
    await db.prepare(`INSERT INTO qris_profiles
        (id,name,payload,active,created_at,environment,qris_id,source_image_key)
        VALUES(?,?,?,?,?,?,?,?)`)
      .run(require('node:crypto').randomUUID(), name.trim(), payload.trim(), active, now(), req.environment, qrisId, uploadedKey);
    res.status(201).json({ qris_id: qrisId, active: Boolean(active), name: name.trim(), image_url: uploadedKey ? `/api/qris-profiles/${qrisId}/image` : null });
  } catch (error) {
    if (uploadedKey) {
      try {
        await getFileStorage().delete(uploadedKey);
      } catch (cleanupError) {
        console.error('Gagal menghapus gambar QRIS setelah penyimpanan profil gagal', cleanupError);
      }
    }
    next(error);
  }
});

router.patch('/:id', admin, async (req, res) => {
  const { name, payload, active } = req.body || {};
  const current = await db.prepare('SELECT * FROM qris_profiles WHERE (qris_id=? OR id=?) AND environment=?').get(req.params.id, req.params.id, req.environment);
  if (!current) return res.status(404).json({ error: 'QRIS tidak ditemukan' });
  if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)) {
    return res.status(400).json({ error: 'Nama QRIS tidak valid' });
  }
  if (payload !== undefined && (typeof payload !== 'string' || payload.trim().length < 20 || payload.trim().length > 4096)) {
    return res.status(400).json({ error: 'Payload QRIS tidak valid' });
  }
  if (active !== undefined && typeof active !== 'boolean') return res.status(400).json({ error: 'active harus boolean' });
  const statements = [];
  if (active === true) {
    statements.push({
      sql: 'UPDATE qris_profiles SET active=0 WHERE environment=? AND id<>?',
      values: [req.environment, current.id]
    });
  }
  statements.push({
    sql: 'UPDATE qris_profiles SET name=?,payload=?,active=? WHERE id=? AND environment=?',
    values: [name?.trim() || current.name, payload?.trim() || current.payload, active === undefined ? current.active : Number(active), current.id, req.environment]
  });
  await db.batch(statements);
  res.json({ qris_id: current.qris_id, ok: true });
});

router.delete('/:id', admin, async (req, res, next) => {
  try {
    const profile = await db.prepare('SELECT id,qris_id,source_image_key FROM qris_profiles WHERE environment=? AND (qris_id=? OR id=?)').get(req.environment, req.params.id, req.params.id);
    if (!profile) return res.status(404).json({ error: 'QRIS tidak ditemukan' });
    const pending = (await db.prepare("SELECT COUNT(*) AS n FROM orders WHERE environment=? AND qris_id=? AND status='PENDING'").get(req.environment, profile.qris_id)).n;
    if (pending > 0) {
      return res.status(409).json({ error: `Masih ada ${pending} order pending yang memakai QRIS ini; selesaikan atau tunggu kedaluwarsa` });
    }
    await db.prepare('DELETE FROM qris_profiles WHERE id=? AND environment=?').run(profile.id, req.environment);
    if (profile.source_image_key) await getFileStorage().delete(profile.source_image_key);
  res.status(204).end();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
