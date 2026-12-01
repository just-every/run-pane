-- Older receipts have no recoverable source or booking date.
ALTER TABLE pane_messages ADD COLUMN source TEXT;
ALTER TABLE pane_messages ADD COLUMN booked_at TEXT;
CREATE INDEX pane_messages_received ON pane_messages(created_at);
CREATE INDEX pane_messages_booked ON pane_messages(booked_at) WHERE booked_at IS NOT NULL;

-- A single durable claim per installation and month also holds the figures
-- used by both the owner dashboard and the mail transport.
CREATE TABLE pane_monthly_reports (
  month TEXT PRIMARY KEY,
  snapshot TEXT NOT NULL,
  delivery TEXT NOT NULL CHECK(delivery IN ('sending','accepted','suppressed','unavailable','failed','uncertain'))
);
