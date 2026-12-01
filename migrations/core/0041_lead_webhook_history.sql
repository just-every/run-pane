CREATE TABLE pane_form_webhook_history (
  version TEXT PRIMARY KEY,
  form_id TEXT NOT NULL,
  host TEXT NOT NULL,
  enabled_at INTEGER NOT NULL,
  retired_at INTEGER
);

CREATE INDEX pane_webhook_history_form ON pane_form_webhook_history(form_id, enabled_at DESC);

INSERT INTO pane_form_webhook_history(version,form_id,host,enabled_at)
SELECT version,form_id,host,enabled_at FROM pane_form_webhooks;

CREATE TRIGGER pane_webhook_connected AFTER INSERT ON pane_form_webhooks BEGIN
  INSERT INTO pane_form_webhook_history(version,form_id,host,enabled_at)
  VALUES(NEW.version,NEW.form_id,NEW.host,NEW.enabled_at);
  INSERT INTO pane_activity(actor,action,subject,created_at)
  SELECT actor,'webhook.connect','form:'||NEW.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM pane_audit_context WHERE id=1;
END;

CREATE TRIGGER pane_webhook_changed AFTER UPDATE OF version ON pane_form_webhooks
WHEN OLD.version<>NEW.version BEGIN
  UPDATE pane_form_webhook_history SET retired_at=NEW.enabled_at WHERE version=OLD.version;
  INSERT INTO pane_form_webhook_history(version,form_id,host,enabled_at)
  VALUES(NEW.version,NEW.form_id,NEW.host,NEW.enabled_at);
  INSERT INTO pane_activity(actor,action,subject,created_at)
  SELECT actor,'webhook.change','form:'||NEW.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM pane_audit_context WHERE id=1;
END;

CREATE TRIGGER pane_webhook_disconnected AFTER DELETE ON pane_form_webhooks BEGIN
  INSERT INTO pane_activity(actor,action,subject,created_at)
  SELECT actor,'webhook.disconnect','form:'||OLD.form_id,strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM pane_audit_context WHERE id=1;
END;
