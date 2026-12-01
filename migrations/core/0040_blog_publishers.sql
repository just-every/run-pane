-- Grants are local to this installation and are reissued by the owner after an archive restore.
CREATE TABLE pane_blog_publishers (
 operator_id TEXT NOT NULL REFERENCES oa_operators(id) ON DELETE CASCADE,
 blog_id TEXT NOT NULL,
 PRIMARY KEY(operator_id,blog_id)
);

CREATE TRIGGER pane_blog_publishers_grant AFTER INSERT ON pane_blog_publishers
WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at)
 SELECT actor,'blog-publisher.grant','person:'||NEW.operator_id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM pane_audit_context WHERE id=1;
END;

CREATE TRIGGER pane_blog_publishers_revoke AFTER DELETE ON pane_blog_publishers
WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at)
 SELECT actor,'blog-publisher.revoke',CASE WHEN OLD.operator_id IN (SELECT id FROM pane_anonymized_people) THEN 'erased-person' ELSE 'person:'||OLD.operator_id END,
 strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM pane_audit_context WHERE id=1;
END;

CREATE TRIGGER pane_blog_publishers_access_loss AFTER UPDATE OF role,status ON oa_operators
WHEN OLD.role='admin' AND OLD.status='active' AND (NEW.role!='admin' OR NEW.status!='active') BEGIN
 DELETE FROM pane_blog_publishers WHERE operator_id=OLD.id;
END;
