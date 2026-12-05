const crypto = require('node:crypto');
const { db, getConfig } = require('./runtime-context');

const PREFIX = 'enc:v1:';
const ENCRYPTED_FIELDS = [
  { table: 'accounts', column: 'account_number' },
  { table: 'orders', column: 'account_number' },
  { table: 'webhook_configs', column: 'secret' }
];

function getEncryptionKey() {
  const value = getConfig('DATA_ENCRYPTION_KEY');
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error('DATA_ENCRYPTION_KEY wajib berupa 64 karakter hex untuk menyimpan data sensitif');
  }
  return Buffer.from(value, 'hex');
}

function encryptSensitive(value) {
  if (value === null || value === undefined) return value;
  const text = String(value);
  if (text.startsWith(PREFIX)) {
    decryptSensitive(text);
    return text;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ciphertext.toString('hex')}`;
}

function decryptSensitive(value) {
  if (value === null || value === undefined) return value;
  const text = String(value);
  if (!text.startsWith(PREFIX)) return text;
  const [ivHex, tagHex, ciphertextHex, extra] = text.slice(PREFIX.length).split(':');
  if (extra !== undefined || !/^[a-f0-9]{24}$/i.test(ivHex || '')
    || !/^[a-f0-9]{32}$/i.test(tagHex || '') || !/^(?:[a-f0-9]{2})*$/i.test(ciphertextHex || '')) {
    throw new Error('Format data sensitif terenkripsi tidak valid');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, 'hex')),
    decipher.final()
  ]).toString('utf8');
}

async function migrateSensitiveData() {
  getEncryptionKey();
  for (const { table, column } of ENCRYPTED_FIELDS) {
    const encrypted = await db.prepare(
      `SELECT ${column} AS value FROM ${table} WHERE ${column} LIKE ? LIMIT 1`
    ).get(`${PREFIX}%`);
    if (encrypted) decryptSensitive(encrypted.value);
    const rows = await db.prepare(
      `SELECT id,${column} AS value FROM ${table} WHERE ${column} IS NOT NULL AND ${column} NOT LIKE ?`
    ).all(`${PREFIX}%`);
    const statements = [];
    for (const row of rows) {
      statements.push({
        sql: `UPDATE ${table} SET ${column}=? WHERE id=? AND ${column}=?`,
        values: [encryptSensitive(row.value), row.id, row.value]
      });
    }
    for (let index = 0; index < statements.length; index += 50) {
      await db.batch(statements.slice(index, index + 50));
    }
  }
}

module.exports = { encryptSensitive, decryptSensitive, migrateSensitiveData };
