const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const test = require('node:test');
const { exportDatabase } = require('../scripts/export-sqlite-to-d1');
const { importData } = require('../scripts/import-d1-data-to-sqlite');

test('SQLite export and D1 data import preserve values in the current schema', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qris-db-transfer-'));
  const sourcePath = path.join(directory, 'source.sqlite');
  const destinationPath = path.join(directory, 'destination.sqlite');
  const sqlPath = path.join(directory, 'transfer.sql');
  const originalDatabaseFile = process.env.DATABASE_FILE;
  t.after(() => {
    if (originalDatabaseFile === undefined) delete process.env.DATABASE_FILE;
    else process.env.DATABASE_FILE = originalDatabaseFile;
    delete require.cache[require.resolve('../src/db')];
    fs.rmSync(directory, { recursive: true, force: true });
  });

  process.env.DATABASE_FILE = sourcePath;
  delete require.cache[require.resolve('../src/db')];
  const source = require('../src/db');
  source.runMigrations();
  source.ensureIndexes();
  source.db.prepare('INSERT INTO admins(id,username,password_hash,created_at,must_change_password) VALUES(?,?,?,?,?)')
    .run('admin-1', 'merchant-admin', 'salt:hash-with-quote\'', '2026-01-02T03:04:05.000Z', 0);
  source.db.prepare('INSERT INTO accounts(id,environment,name,bank,account_number,account_number_masked,active,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('account-1', 'production', 'Primary', 'Bank', '1234567890', '****7890', 1, '2026-01-02T03:04:05.000Z');
  source.db.prepare(`INSERT INTO checkout_sessions
    (id,invoice_id,amount,environment,source,token_hash,expires_at,created_at)
    VALUES(?,?,?,?,?,?,?,?)`)
    .run('checkout-1', 'PL-TRANSFER-1', 50000, 'production', 'dashboard', 'token-hash', '2026-01-02T04:04:05.000Z', '2026-01-02T03:04:05.000Z');
  source.db.close();

  await exportDatabase(sourcePath, sqlPath);
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert.match(sql, /INSERT INTO "admins"/);
  assert.match(sql, /hash-with-quote''/);
  assert.match(sql, /INSERT INTO "accounts"/);
  assert.match(sql, /INSERT INTO "checkout_sessions"/);
  await assert.rejects(exportDatabase(sourcePath, sqlPath));
  assert.equal(fs.readFileSync(sqlPath, 'utf8'), sql);

  importData(destinationPath, sqlPath);
  const destination = new Database(destinationPath, { readonly: true });
  try {
    assert.deepEqual(destination.prepare('SELECT username,password_hash,must_change_password FROM admins').get(), {
      username: 'merchant-admin',
      password_hash: "salt:hash-with-quote'",
      must_change_password: 0
    });
    assert.equal(destination.prepare('SELECT account_number FROM accounts WHERE id=?').get('account-1').account_number, '1234567890');
    assert.equal(destination.prepare('SELECT invoice_id FROM checkout_sessions WHERE id=?').get('checkout-1').invoice_id, 'PL-TRANSFER-1');
    assert.equal(destination.pragma('user_version', { simple: true }), 10);
  } finally {
    destination.close();
  }
});
