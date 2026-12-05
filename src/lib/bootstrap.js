const crypto = require('node:crypto');
const { db } = require('./runtime-context');
const { generateQrisId, now } = require('./qris');

async function bootstrapAdmin(environment = process.env) {
  if ((await db.prepare('SELECT COUNT(*) AS n FROM admins').get()).n > 0) return;
  const username = environment.BOOTSTRAP_ADMIN_USERNAME;
  const password = environment.BOOTSTRAP_ADMIN_PASSWORD;
  if (!username || !password || password.length < 8) {
    throw new Error('Set BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD (minimum 8 characters) in .env');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const properHash = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
  try {
    await db.prepare(`INSERT INTO admins(id,username,password_hash,created_at,must_change_password)
      VALUES(?,?,?,?,1)`)
      .run(crypto.randomUUID(), username, `${salt}:${properHash}`, now());
  } catch (error) {
    if (error.code !== 'SQLITE_CONSTRAINT_UNIQUE'
      || !(await db.prepare('SELECT 1 FROM admins LIMIT 1').get())) throw error;
  }
}

async function bootstrapStaticQris(environment = process.env) {
  if (!environment.STATIC_QRIS) return;
  if ((await db.prepare("SELECT COUNT(*) AS n FROM qris_profiles WHERE environment='sandbox'").get()).n > 0) return;
  await db.prepare('INSERT INTO qris_profiles(id,name,payload,active,created_at,environment,qris_id) VALUES(?,?,?,?,?,?,?)')
    .run(crypto.randomUUID(), 'QRIS utama', environment.STATIC_QRIS, 1, now(), 'sandbox', await generateQrisId('sandbox'));
}

module.exports = { bootstrapAdmin, bootstrapStaticQris };
