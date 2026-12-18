const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const test = require('node:test');

test('migration adds hosted checkout storage to existing databases', t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'checkout-migration-test-'));
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));
  const databaseFile = path.join(tempDir, 'gateway.sqlite');
  const seed = new Database(databaseFile);
  seed.exec(`
    CREATE TABLE orders (id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, environment TEXT NOT NULL);
    CREATE TABLE qris_profiles (id TEXT PRIMARY KEY);
  `);
  seed.pragma('user_version = 7');
  seed.close();

  const databaseModule = path.resolve(__dirname, '..', 'src', 'db.js');
  const script = `
    const { db, runMigrations } = require(${JSON.stringify(databaseModule)});
    runMigrations();
    const columns = db.prepare('PRAGMA table_info(orders)').all().map(row => row.name);
    const profileColumns = db.prepare('PRAGMA table_info(qris_profiles)').all().map(row => row.name);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name);
    db.close();
    process.stdout.write(JSON.stringify({ columns, profileColumns, tables }));
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    env: { ...process.env, DATABASE_FILE: databaseFile },
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  const migrated = JSON.parse(result.stdout);
  assert.ok(migrated.columns.includes('checkout_return_url'));
  assert.ok(migrated.tables.includes('checkout_links'));
  assert.ok(migrated.tables.includes('checkout_sessions'));
  assert.ok(migrated.tables.includes('checkout_return_origins'));
  assert.ok(migrated.tables.includes('checkout_brand_profiles'));
  assert.ok(migrated.tables.includes('listener_events'));
  assert.ok(migrated.columns.includes('checkout_return_url'));
  assert.ok(migrated.profileColumns.includes('source_image_key'));
});

test('D1 migration creates the same checkout session storage', () => {
  const migrationFile = path.resolve(__dirname, '..', 'migrations', '0003_checkout_sessions.sql');
  const migration = fs.readFileSync(migrationFile, 'utf8');
  const database = new Database(':memory:');
  try {
    database.exec(migration);
    const columns = database.prepare('PRAGMA table_info(checkout_sessions)').all().map(row => row.name);
    assert.ok(columns.includes('invoice_id'));
    assert.ok(columns.includes('token_hash'));
    assert.ok(columns.includes('order_id'));
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_checkout_sessions_expiry'").get());
  } finally {
    database.close();
  }
});
