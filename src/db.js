const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');

const dbFile = path.resolve(process.env.DATABASE_FILE || './data/gateway.sqlite');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const db = new Database(dbFile);
db.pragma('journal_mode = WAL');
db.batch = (statements) => db.transaction(() => statements.map(({ sql, values = [] }) =>
  db.prepare(sql).run(...values)
))();

const ordersSchema = `
CREATE TABLE orders (
 id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, amount INTEGER NOT NULL,
 base_amount INTEGER NOT NULL DEFAULT 0, unique_code INTEGER NOT NULL DEFAULT 0,
 qris_payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING',
 expires_at TEXT NOT NULL, paid_at TEXT, created_at TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'sandbox', payment_source TEXT, qris_id TEXT, qris_name TEXT,
 source TEXT NOT NULL DEFAULT 'dashboard',
 UNIQUE(environment, invoice_id)
)`;
const mutationsSchema = `
CREATE TABLE mutations (
 id TEXT PRIMARY KEY, source TEXT NOT NULL, reference TEXT NOT NULL,
 amount INTEGER NOT NULL, occurred_at TEXT, received_at TEXT NOT NULL,
 matched_order_id TEXT, raw_hash TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'sandbox',
 UNIQUE(environment, reference)
)`;

db.exec(`
${ordersSchema.replace('CREATE TABLE orders', 'CREATE TABLE IF NOT EXISTS orders')};
${mutationsSchema.replace('CREATE TABLE mutations', 'CREATE TABLE IF NOT EXISTS mutations')};
CREATE TABLE IF NOT EXISTS webhook_configs (
 id TEXT PRIMARY KEY, url TEXT NOT NULL, secret TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
 environment TEXT NOT NULL DEFAULT 'sandbox'
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
 id TEXT PRIMARY KEY, event_id TEXT NOT NULL, url TEXT NOT NULL,
 status TEXT NOT NULL, attempted_at TEXT NOT NULL, environment TEXT NOT NULL DEFAULT 'sandbox',
 invoice_id TEXT, error_detail TEXT
);
CREATE TABLE IF NOT EXISTS admins (
 id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
 token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL, expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL, FOREIGN KEY(admin_id) REFERENCES admins(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS api_keys (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, prefix TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL,
 created_at TEXT NOT NULL, last_used_at TEXT, environment TEXT NOT NULL DEFAULT 'sandbox'
);
CREATE TABLE IF NOT EXISTS listener_api_keys (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, prefix TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL,
 created_at TEXT NOT NULL, last_used_at TEXT, environment TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS amount_reservations (
 id TEXT PRIMARY KEY, environment TEXT NOT NULL, amount INTEGER NOT NULL,
 expires_at TEXT NOT NULL, order_id TEXT UNIQUE,
 UNIQUE(environment, amount)
);
CREATE TABLE IF NOT EXISTS qris_profiles (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, payload TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, environment TEXT NOT NULL DEFAULT 'sandbox', qris_id TEXT
);
CREATE TABLE IF NOT EXISTS payment_status_audits (
 id TEXT PRIMARY KEY, environment TEXT NOT NULL, order_id TEXT NOT NULL, invoice_id TEXT NOT NULL,
 admin_id TEXT NOT NULL, admin_username TEXT NOT NULL, previous_status TEXT NOT NULL,
 new_status TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL
);
`);

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(row => row.name === column);
}
function ensureColumn(table, column, definition) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
function migrateLegacyOrders() {
  if (hasColumn('orders', 'environment')) return;
  db.transaction(() => {
    db.exec('ALTER TABLE orders RENAME TO orders_legacy');
    db.exec(ordersSchema);
    db.exec(`INSERT INTO orders (id,invoice_id,amount,qris_payload,status,expires_at,paid_at,created_at,environment,payment_source,source)
      SELECT id,invoice_id,amount,qris_payload,status,expires_at,paid_at,created_at,'sandbox',NULL,'dashboard' FROM orders_legacy`);
    db.exec('DROP TABLE orders_legacy');
  })();
}
function migrateLegacyMutations() {
  if (hasColumn('mutations', 'environment')) return;
  db.transaction(() => {
    db.exec('ALTER TABLE mutations RENAME TO mutations_legacy');
    db.exec(mutationsSchema);
    db.exec(`INSERT INTO mutations (id,source,reference,amount,occurred_at,received_at,matched_order_id,raw_hash,environment)
      SELECT id,source,reference,amount,occurred_at,received_at,matched_order_id,raw_hash,'sandbox' FROM mutations_legacy`);
    db.exec('DROP TABLE mutations_legacy');
  })();
}

const migrations = [
  // 1: environment columns, unique-code columns and QRIS profile IDs introduced after the first release.
  () => {
    migrateLegacyOrders();
    migrateLegacyMutations();
    ensureColumn('orders', 'payment_source', 'TEXT');
    ensureColumn('orders', 'base_amount', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn('orders', 'unique_code', 'INTEGER NOT NULL DEFAULT 0');
    ensureColumn('webhook_configs', 'environment', "TEXT NOT NULL DEFAULT 'sandbox'");
    ensureColumn('webhook_deliveries', 'environment', "TEXT NOT NULL DEFAULT 'sandbox'");
    ensureColumn('api_keys', 'environment', "TEXT NOT NULL DEFAULT 'sandbox'");
    ensureColumn('qris_profiles', 'environment', "TEXT NOT NULL DEFAULT 'sandbox'");
    ensureColumn('qris_profiles', 'qris_id', 'TEXT');
    ensureColumn('orders', 'qris_id', 'TEXT');
    ensureColumn('orders', 'qris_name', 'TEXT');
    db.prepare('UPDATE orders SET base_amount=amount WHERE base_amount=0 AND unique_code=0').run();
  },
  // 2: the NotLis webintercept flow was removed; drop its credential table.
  () => {
    db.exec('DROP TABLE IF EXISTS notlis_listeners');
  },
  // 3: force password change after bootstrap login.
  () => {
    ensureColumn('admins', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
    // Existing admins were created from BOOTSTRAP_ADMIN_* credentials, so require a change on next login.
    db.exec('UPDATE admins SET must_change_password=1');
  },
  // 4: bank accounts plus incoming-mutation ledger fields.
  () => {
    db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 name TEXT NOT NULL,
 bank TEXT,
 account_number_masked TEXT,
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 UNIQUE(environment, name)
);
`);
    ensureColumn('mutations', 'account_id', 'TEXT');
    ensureColumn('mutations', 'direction', "TEXT NOT NULL DEFAULT 'credit'");
    ensureColumn('mutations', 'balance_after', 'INTEGER');
  },
  // 5: short-lived, single-use Android listener pairing tokens.
  () => {
    db.exec(`
CREATE TABLE IF NOT EXISTS listener_pairings (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 name TEXT NOT NULL,
 token_hash TEXT UNIQUE NOT NULL,
 expires_at TEXT NOT NULL,
 used_at TEXT,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listener_pairings_expiry ON listener_pairings(expires_at);
`);
  },
  // 6: account-transfer orders with reviewable account snapshots.
  () => {
    ensureColumn('accounts', 'account_number', 'TEXT');
    ensureColumn('orders', 'payment_method', "TEXT NOT NULL DEFAULT 'qris'");
    ensureColumn('orders', 'account_id', 'TEXT');
    ensureColumn('orders', 'account_name', 'TEXT');
    ensureColumn('orders', 'account_bank', 'TEXT');
    ensureColumn('orders', 'account_number', 'TEXT');
  },
  // 7: recover legacy account numbers stored unmasked in the display-only field.
  () => {
    const legacyAccounts = db.prepare(`SELECT id,account_number_masked FROM accounts
      WHERE (account_number IS NULL OR TRIM(account_number)='')
        AND account_number_masked IS NOT NULL`).all();
    const updateAccountNumber = db.prepare(`UPDATE accounts
      SET account_number=?,account_number_masked=? WHERE id=?`);
    for (const account of legacyAccounts) {
      const number = account.account_number_masked.trim();
      if (!/^[\d -]+$/.test(number) || !/\d/.test(number)) continue;
      const compactNumber = number.replace(/[\s-]/g, '');
      updateAccountNumber.run(number, `****${compactNumber.slice(-4)}`, account.id);
    }
  },
  // 8: optional hosted checkout links and allowlisted return origins.
  () => {
    ensureColumn('orders', 'checkout_return_url', 'TEXT');
    db.exec(`
CREATE TABLE IF NOT EXISTS checkout_links (
 id TEXT PRIMARY KEY,
 order_id TEXT NOT NULL,
 environment TEXT NOT NULL,
 token_hash TEXT UNIQUE NOT NULL,
 expires_at TEXT NOT NULL,
 revoked_at TEXT,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS checkout_return_origins (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 origin TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(environment, origin)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_checkout_links_active_order
 ON checkout_links(order_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_checkout_links_expiry ON checkout_links(expires_at);
`);
  },
  // 9: retained QRIS source images and hosted-checkout brand profiles.
  () => {
    ensureColumn('qris_profiles', 'source_image_key', 'TEXT');
    db.exec(`
CREATE TABLE IF NOT EXISTS checkout_brand_profiles (
 environment TEXT PRIMARY KEY,
 merchant_name TEXT NOT NULL DEFAULT 'Merchant',
 accent_color TEXT NOT NULL DEFAULT '#0f172a',
 logo_key TEXT,
 updated_at TEXT NOT NULL
);
`);
  },
  // 10: one-time checkout sessions where the customer chooses a payment method.
  () => {
    db.exec(`
CREATE TABLE IF NOT EXISTS checkout_sessions (
 id TEXT PRIMARY KEY,
 invoice_id TEXT NOT NULL,
 amount INTEGER NOT NULL,
 description TEXT,
 environment TEXT NOT NULL,
 source TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING',
 token_hash TEXT UNIQUE NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL,
 return_url TEXT,
 account_id TEXT,
 qris_id TEXT,
 order_id TEXT UNIQUE,
 revoked_at TEXT,
 UNIQUE(environment, invoice_id)
);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_expiry
 ON checkout_sessions(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_environment_created
 ON checkout_sessions(environment, source, created_at DESC);
`);
  },
  // 11: distinguish API-created orders from manually created dashboard orders.
  () => {
    ensureColumn('orders', 'source', "TEXT NOT NULL DEFAULT 'dashboard'");
  },
  // 12: retain webhook invoice and safe failure context for delivery history.
  () => {
    ensureColumn('webhook_deliveries', 'invoice_id', 'TEXT');
    ensureColumn('webhook_deliveries', 'error_detail', 'TEXT');
  },
  // 13: capture Android listener stages, including notifications rejected before mutation delivery.
  () => {
    db.exec(`
CREATE TABLE IF NOT EXISTS listener_events (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 device_id TEXT NOT NULL,
 stage TEXT NOT NULL,
 source TEXT,
 reference TEXT,
 amount INTEGER,
 detail TEXT,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listener_events_environment_created
 ON listener_events(environment, created_at DESC);
`);
  }
];

function runMigrations() {
  const schemaVersion = db.pragma('user_version', { simple: true });
  for (let version = schemaVersion; version < migrations.length; version += 1) {
    db.transaction(() => {
      migrations[version]();
      db.pragma(`user_version = ${version + 1}`);
    })();
  }
}

function ensureIndexes() {
  db.exec(`
CREATE INDEX IF NOT EXISTS idx_orders_environment_created ON orders(environment,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_pending_expiry ON orders(expires_at) WHERE status='PENDING';
CREATE INDEX IF NOT EXISTS idx_amount_reservations_expiry ON amount_reservations(environment,expires_at);
CREATE INDEX IF NOT EXISTS idx_mutations_environment_received ON mutations(environment,received_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_qris_profiles_environment_qris_id ON qris_profiles(environment,qris_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_qris_profiles_single_active ON qris_profiles(environment) WHERE active=1;
`);
}

module.exports = { db, dbFile, runMigrations, ensureIndexes, hasColumn, ensureColumn };
