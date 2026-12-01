CREATE TABLE pane_form_webhooks (
  form_id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  host TEXT NOT NULL,
  credentials TEXT NOT NULL,
  mapping TEXT NOT NULL,
  enabled_at INTEGER NOT NULL
);

ALTER TABLE pane_messages ADD COLUMN webhook_version TEXT;
ALTER TABLE pane_messages ADD COLUMN webhook_host TEXT;
ALTER TABLE pane_messages ADD COLUMN webhook_status TEXT CHECK (webhook_status IN ('pending','retrying','delivered','failed'));
ALTER TABLE pane_messages ADD COLUMN webhook_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pane_messages ADD COLUMN webhook_due_at INTEGER;

CREATE INDEX pane_webhook_due ON pane_messages(webhook_due_at,id) WHERE webhook_due_at IS NOT NULL;
