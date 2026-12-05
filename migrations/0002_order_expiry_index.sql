CREATE INDEX IF NOT EXISTS idx_orders_pending_expiry
 ON orders(expires_at) WHERE status = 'PENDING';
