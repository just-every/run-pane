-- Who gets an email when a form is sent, as the owner chose. The built-in contact
-- form is 'native:contact' and '*' is every form without a row of its own. The
-- list ["owner"] is the site owner, told without the answers. An empty one is
-- nobody. While '*' has no row, the published site's own setting counts.
CREATE TABLE pane_form_notices(
 form_id TEXT PRIMARY KEY,
 recipients TEXT NOT NULL CHECK(json_valid(recipients) AND json_type(recipients)='array'),
 changed_at TEXT NOT NULL
);

CREATE TRIGGER pane_form_notice_set AFTER INSERT ON pane_form_notices WHEN EXISTS(SELECT 1 FROM pane_audit_context) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at) VALUES((SELECT actor FROM pane_audit_context),'form.notice','form:'||NEW.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER pane_form_notice_changed AFTER UPDATE ON pane_form_notices WHEN EXISTS(SELECT 1 FROM pane_audit_context) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at) VALUES((SELECT actor FROM pane_audit_context),'form.notice','form:'||NEW.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER pane_form_notice_removed AFTER DELETE ON pane_form_notices WHEN EXISTS(SELECT 1 FROM pane_audit_context) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at) VALUES((SELECT actor FROM pane_audit_context),'form.notice','form:'||OLD.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
