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
