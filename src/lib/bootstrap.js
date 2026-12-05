const crypto = require('node:crypto');
const { db } = require('../db');
const { generateQrisId, now } = require('./qris');

function bootstrapAdmin() {
  if (db.prepare('SELECT COUNT(*) AS n FROM admins').get().n > 0) return;
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME;
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!username || !password || password.length < 8) {
    throw new Error('Set BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD (minimum 8 characters) in .env');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const properHash = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64).toString('hex');
  db.prepare('INSERT INTO admins(id,username,password_hash,created_at,must_change_password) VALUES(?,?,?,?,1)')
    .run(crypto.randomUUID(), username, `${salt}:${properHash}`, now());
}

function bootstrapStaticQris() {
  if (!process.env.STATIC_QRIS) return;
  if (db.prepare("SELECT COUNT(*) AS n FROM qris_profiles WHERE environment='sandbox'").get().n > 0) return;
  db.prepare('INSERT INTO qris_profiles(id,name,payload,active,created_at,environment,qris_id) VALUES(?,?,?,?,?,?,?)')
    .run(crypto.randomUUID(), 'QRIS utama', process.env.STATIC_QRIS, 1, now(), 'sandbox', generateQrisId('sandbox'));
}

module.exports = { bootstrapAdmin, bootstrapStaticQris };
