CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY,
 invoice_id TEXT NOT NULL,
 amount INTEGER NOT NULL,
 base_amount INTEGER NOT NULL DEFAULT 0,
 unique_code INTEGER NOT NULL DEFAULT 0,
 qris_payload TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING',
 expires_at TEXT NOT NULL,
 paid_at TEXT,
 created_at TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'sandbox',
 payment_source TEXT,
 qris_id TEXT,
 qris_name TEXT,
 payment_method TEXT NOT NULL DEFAULT 'qris',
 account_id TEXT,
 account_name TEXT,
 account_bank TEXT,
 account_number TEXT,
 checkout_return_url TEXT,
 source TEXT NOT NULL DEFAULT 'dashboard',
 UNIQUE(environment, invoice_id)
);

CREATE TABLE IF NOT EXISTS mutations (
 id TEXT PRIMARY KEY,
 source TEXT NOT NULL,
 reference TEXT NOT NULL,
 amount INTEGER NOT NULL,
 occurred_at TEXT,
 received_at TEXT NOT NULL,
 matched_order_id TEXT,
 raw_hash TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'sandbox',
 account_id TEXT,
 direction TEXT NOT NULL DEFAULT 'credit',
 balance_after INTEGER,
 UNIQUE(environment, reference)
);

CREATE TABLE IF NOT EXISTS webhook_configs (
 id TEXT PRIMARY KEY,
 url TEXT NOT NULL,
 secret TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1,
 environment TEXT NOT NULL DEFAULT 'sandbox'
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
 id TEXT PRIMARY KEY,
 event_id TEXT NOT NULL,
 url TEXT NOT NULL,
 status TEXT NOT NULL,
 attempted_at TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'sandbox',
 invoice_id TEXT,
 error_detail TEXT
);

CREATE TABLE IF NOT EXISTS admins (
 id TEXT PRIMARY KEY,
 username TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL,
 created_at TEXT NOT NULL,
 must_change_password INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admin_sessions (
 token_hash TEXT PRIMARY KEY,
 admin_id TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL,
 FOREIGN KEY(admin_id) REFERENCES admins(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS api_keys (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 prefix TEXT NOT NULL,
 key_hash TEXT UNIQUE NOT NULL,
 created_at TEXT NOT NULL,
 last_used_at TEXT,
 environment TEXT NOT NULL DEFAULT 'sandbox'
);

CREATE TABLE IF NOT EXISTS listener_api_keys (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 prefix TEXT NOT NULL,
 key_hash TEXT UNIQUE NOT NULL,
 created_at TEXT NOT NULL,
 last_used_at TEXT,
 environment TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS amount_reservations (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 amount INTEGER NOT NULL,
 expires_at TEXT NOT NULL,
 order_id TEXT UNIQUE,
 UNIQUE(environment, amount)
);

CREATE TABLE IF NOT EXISTS qris_profiles (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 payload TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'sandbox',
 qris_id TEXT,
 source_image_key TEXT
);

CREATE TABLE IF NOT EXISTS payment_status_audits (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 order_id TEXT NOT NULL,
 invoice_id TEXT NOT NULL,
 admin_id TEXT NOT NULL,
 admin_username TEXT NOT NULL,
 previous_status TEXT NOT NULL,
 new_status TEXT NOT NULL,
 reason TEXT NOT NULL,
 created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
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

CREATE TABLE IF NOT EXISTS listener_pairings (
 id TEXT PRIMARY KEY,
 environment TEXT NOT NULL,
 name TEXT NOT NULL,
 token_hash TEXT UNIQUE NOT NULL,
 expires_at TEXT NOT NULL,
 used_at TEXT,
 created_at TEXT NOT NULL
);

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

CREATE TABLE IF NOT EXISTS checkout_brand_profiles (
 environment TEXT PRIMARY KEY,
 merchant_name TEXT NOT NULL DEFAULT 'Merchant',
 accent_color TEXT NOT NULL DEFAULT '#0f172a',
 logo_key TEXT,
 updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_environment_created ON orders(environment, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_amount_reservations_expiry ON amount_reservations(environment, expires_at);
CREATE INDEX IF NOT EXISTS idx_mutations_environment_received ON mutations(environment, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_listener_pairings_expiry ON listener_pairings(expires_at);
CREATE INDEX IF NOT EXISTS idx_checkout_links_expiry ON checkout_links(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_checkout_links_active_order
 ON checkout_links(order_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_qris_profiles_environment_qris_id ON qris_profiles(environment, qris_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_qris_profiles_single_active ON qris_profiles(environment) WHERE active = 1;
