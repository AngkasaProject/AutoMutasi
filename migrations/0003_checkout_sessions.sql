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
