-- Who gets an email when a form is sent. The owner chooses, per form. The
-- built-in contact form is 'native:contact'. No row means nobody is told.
CREATE TABLE pane_form_notices(
 form_id TEXT PRIMARY KEY,
 recipients TEXT NOT NULL CHECK(json_valid(recipients) AND json_type(recipients)='array'),
 changed_at TEXT NOT NULL
);

-- What became of that email. NULL: nobody was to be told, or it came before this.
ALTER TABLE pane_messages ADD COLUMN notice_status TEXT
 CHECK(notice_status IN ('pending','sending','accepted','suppressed','failed','uncertain'));

CREATE TRIGGER pane_form_notice_set AFTER INSERT ON pane_form_notices WHEN EXISTS(SELECT 1 FROM pane_audit_context) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at) VALUES((SELECT actor FROM pane_audit_context),'form.notice','form:'||NEW.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER pane_form_notice_changed AFTER UPDATE ON pane_form_notices WHEN EXISTS(SELECT 1 FROM pane_audit_context) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at) VALUES((SELECT actor FROM pane_audit_context),'form.notice','form:'||NEW.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER pane_form_notice_removed AFTER DELETE ON pane_form_notices WHEN EXISTS(SELECT 1 FROM pane_audit_context) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at) VALUES((SELECT actor FROM pane_audit_context),'form.notice','form:'||OLD.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
