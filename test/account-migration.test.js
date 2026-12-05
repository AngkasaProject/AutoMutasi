const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const test = require('node:test');

test('migration backfills only legacy unmasked account numbers', t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-migration-test-'));
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));
  const databaseFile = path.join(tempDir, 'gateway.sqlite');
  const seed = new Database(databaseFile);
  seed.exec(`
    CREATE TABLE accounts (
      id TEXT PRIMARY KEY,
      environment TEXT NOT NULL,
      name TEXT NOT NULL,
      bank TEXT,
      account_number TEXT,
      account_number_masked TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE(environment, name)
    );
  `);
  const insert = seed.prepare(`INSERT INTO accounts
    (id,environment,name,account_number_masked,active,created_at)
    VALUES(?, 'sandbox', ?, ?, 1, '2026-01-01T00:00:00.000Z')`);
  insert.run('legacy-number', 'Legacy number', '024879621');
  insert.run('already-masked', 'Already masked', '****1234');
  seed.prepare(`INSERT INTO accounts
    (id,environment,name,account_number,account_number_masked,active,created_at)
    VALUES('existing-number','sandbox','Existing number','00112233','****2233',1,'2026-01-01T00:00:00.000Z')`).run();
  seed.pragma('user_version = 6');
  seed.close();

  const databaseModule = path.resolve(__dirname, '..', 'src', 'db.js');
  const script = `
    const { db, runMigrations } = require(${JSON.stringify(databaseModule)});
    runMigrations();
    const rows = db.prepare('SELECT id,account_number,account_number_masked FROM accounts ORDER BY id').all();
    db.close();
    process.stdout.write(JSON.stringify(rows));
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    env: { ...process.env, DATABASE_FILE: databaseFile },
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  const rows = JSON.parse(result.stdout);
  assert.deepEqual(rows, [
    { id: 'already-masked', account_number: null, account_number_masked: '****1234' },
    { id: 'existing-number', account_number: '00112233', account_number_masked: '****2233' },
    { id: 'legacy-number', account_number: '024879621', account_number_masked: '****9621' }
  ]);
});
