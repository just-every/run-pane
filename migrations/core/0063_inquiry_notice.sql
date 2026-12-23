-- The notice that an inquiry arrived stays on the message row, so erasing a
-- message erases whom it was announced to.
ALTER TABLE pane_messages ADD COLUMN notice_status TEXT NOT NULL DEFAULT 'not_requested';
ALTER TABLE pane_messages ADD COLUMN notice_to TEXT;
ALTER TABLE pane_messages ADD COLUMN noticed_at INTEGER;
