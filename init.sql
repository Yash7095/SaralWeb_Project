CREATE TABLE IF NOT EXISTS priority_queue_items (
  id TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  priority DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_priority_queue_items_priority
ON priority_queue_items(priority);
