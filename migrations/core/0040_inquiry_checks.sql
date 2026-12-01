CREATE TABLE pane_inquiry_check_schedules (
 id TEXT PRIMARY KEY,
 page_id TEXT NOT NULL,
 form_id TEXT NOT NULL,
 path TEXT NOT NULL,
 label TEXT NOT NULL,
 due_at INTEGER,
 repeat_daily INTEGER NOT NULL CHECK(repeat_daily IN (0,1)),
 cancelled_at INTEGER
);
CREATE INDEX pane_inquiry_checks_due ON pane_inquiry_check_schedules(due_at) WHERE due_at IS NOT NULL;

CREATE TABLE pane_inquiry_check_runs (
 id TEXT PRIMARY KEY,
 page_id TEXT NOT NULL,
 form_id TEXT NOT NULL,
 path TEXT NOT NULL,
 label TEXT NOT NULL,
 schedule_id TEXT,
 retry_of TEXT UNIQUE,
 started_at INTEGER NOT NULL,
 finished_at INTEGER,
 validation TEXT,
 storage TEXT,
 notification TEXT,
 detail TEXT
);
CREATE INDEX pane_inquiry_checks_history ON pane_inquiry_check_runs(started_at DESC);
CREATE INDEX pane_inquiry_checks_running ON pane_inquiry_check_runs(started_at) WHERE finished_at IS NULL;

CREATE TRIGGER pane_activity_inquiry_check_schedule AFTER INSERT ON pane_inquiry_check_schedules
WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at)
 SELECT actor,'inquiry-check.schedule','check:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM pane_audit_context WHERE id=1;
END;
CREATE TRIGGER pane_activity_inquiry_check_cancel AFTER UPDATE OF cancelled_at ON pane_inquiry_check_schedules
WHEN OLD.cancelled_at IS NULL AND NEW.cancelled_at IS NOT NULL AND EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at)
 SELECT actor,'inquiry-check.cancel','check:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM pane_audit_context WHERE id=1;
END;
CREATE TRIGGER pane_activity_inquiry_check_run AFTER INSERT ON pane_inquiry_check_runs
WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at)
 SELECT actor,'inquiry-check.run','check:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM pane_audit_context WHERE id=1;
END;
