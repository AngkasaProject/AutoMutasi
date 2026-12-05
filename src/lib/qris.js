const crypto = require('node:crypto');
const { db } = require('./runtime-context');

function now() {
  return new Date().toISOString();
}

async function generateQrisId(environment) {
  const count = (await db.prepare('SELECT COUNT(*) AS total FROM qris_profiles WHERE environment=? AND qris_id IS NOT NULL').get(environment)).total;
  if (count >= 9000) throw new Error(`Semua ID QR empat digit untuk ${environment} telah digunakan`);
  const start = crypto.randomInt(0, 9000);
  for (let offset = 0; offset < 9000; offset += 1) {
    const candidate = String(1000 + ((start + offset) % 9000));
    if (!await db.prepare('SELECT 1 FROM qris_profiles WHERE environment=? AND qris_id=?').get(environment, candidate)) return candidate;
  }
  throw new Error(`Tidak ada ID QR yang tersedia untuk ${environment}`);
}

async function backfillQrisIds() {
  const missing = await db.prepare("SELECT id,environment FROM qris_profiles WHERE qris_id IS NULL OR qris_id=''").all();
  if (!missing.length) return;
  for (const profile of missing) {
    await db.prepare('UPDATE qris_profiles SET qris_id=? WHERE id=?')
      .run(await generateQrisId(profile.environment), profile.id);
  }
}

// Older data may contain several active profiles per environment; keep only the newest active one.
async function normalizeActiveProfiles() {
  await db.prepare(`
UPDATE qris_profiles SET active=0
WHERE active=1 AND rowid NOT IN (
  SELECT MAX(rowid) FROM qris_profiles WHERE active=1 GROUP BY environment
);
`).run();
}

module.exports = { generateQrisId, backfillQrisIds, normalizeActiveProfiles, now };
