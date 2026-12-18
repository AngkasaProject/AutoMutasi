ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'dashboard';
ALTER TABLE webhook_deliveries ADD COLUMN invoice_id TEXT;
ALTER TABLE webhook_deliveries ADD COLUMN error_detail TEXT;
