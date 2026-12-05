const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const test = require('node:test');
const { migrateSensitiveData, encryptSensitive, decryptSensitive } = require('../src/lib/sensitive-data');
const { setDefaultRuntime } = require('../src/lib/runtime-context');

test('encrypts legacy account numbers and webhook secrets and keeps reads compatible', async () => {
  const database = new Database(':memory:');
  database.exec(`
    CREATE TABLE accounts (id TEXT PRIMARY KEY, account_number TEXT);
    CREATE TABLE orders (id TEXT PRIMARY KEY, account_number TEXT);
    CREATE TABLE webhook_configs (id TEXT PRIMARY KEY, secret TEXT);
  `);
  database.prepare('INSERT INTO accounts VALUES(?,?)').run('account-1', '1234567890');
  database.prepare('INSERT INTO orders VALUES(?,?)').run('order-1', '1234567890');
  database.prepare('INSERT INTO webhook_configs VALUES(?,?)').run('webhook-1', 's'.repeat(32));
  database.batch = statements => database.transaction(() => statements.map(({ sql, values = [] }) =>
    database.prepare(sql).run(...values)
  ))();
  setDefaultRuntime({
    database,
    environment: { DATA_ENCRYPTION_KEY: 'a'.repeat(64) }
  });

  await migrateSensitiveData();
  const encryptedAccount = database.prepare('SELECT account_number FROM accounts WHERE id=?').get('account-1').account_number;
  const encryptedOrder = database.prepare('SELECT account_number FROM orders WHERE id=?').get('order-1').account_number;
  const encryptedSecret = database.prepare('SELECT secret FROM webhook_configs WHERE id=?').get('webhook-1').secret;
  assert.match(encryptedAccount, /^enc:v1:/);
  assert.match(encryptedOrder, /^enc:v1:/);
  assert.match(encryptedSecret, /^enc:v1:/);
  assert.equal(decryptSensitive(encryptedAccount), '1234567890');
  assert.equal(decryptSensitive(encryptedOrder), '1234567890');
  assert.equal(decryptSensitive(encryptedSecret), 's'.repeat(32));
  await migrateSensitiveData();
  assert.equal(database.prepare('SELECT account_number FROM accounts WHERE id=?').get('account-1').account_number, encryptedAccount);
  database.close();
});

test('requires a valid key when encrypting and rejects ciphertext with a different key', async () => {
  setDefaultRuntime({ environment: { DATA_ENCRYPTION_KEY: '' } });
  assert.throws(() => encryptSensitive('account-number'), /DATA_ENCRYPTION_KEY/);
  await assert.rejects(migrateSensitiveData(), /DATA_ENCRYPTION_KEY/);

  setDefaultRuntime({ environment: { DATA_ENCRYPTION_KEY: 'b'.repeat(64) } });
  const ciphertext = encryptSensitive('account-number');
  setDefaultRuntime({ environment: { DATA_ENCRYPTION_KEY: 'c'.repeat(64) } });
  assert.throws(() => decryptSensitive(ciphertext));
});
