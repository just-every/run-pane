-- Existing tokens retain their scopes, deadlines and NULL publication authority.
-- Zero expiry is reserved for an explicitly indefinite publishing grant.
ALTER TABLE pane_api_tokens ADD COLUMN publication TEXT CHECK(publication IN ('review','autonomous'));
ALTER TABLE pane_api_tokens ADD COLUMN issued_by TEXT;
ALTER TABLE pane_api_tokens ADD COLUMN issuer_version INTEGER;
ALTER TABLE pane_api_tokens ADD COLUMN prepared TEXT;
ALTER TABLE pane_api_tokens ADD COLUMN prepared_version INTEGER;
ALTER TABLE pane_audit_context ADD COLUMN agent TEXT;
ALTER TABLE pane_audit_context ADD COLUMN decision TEXT;
ALTER TABLE pane_revisions ADD COLUMN via TEXT;
ALTER TABLE pane_approvals ADD COLUMN via TEXT;

-- Installation-local like credentials. No prior decision is reconstructed on restore.
CREATE TABLE pane_agent_control(
 id INTEGER PRIMARY KEY CHECK(id=1), stopped INTEGER NOT NULL CHECK(stopped IN (0,1)),
 version INTEGER NOT NULL, generation INTEGER NOT NULL
);
INSERT INTO pane_agent_control VALUES(1,0,1,1);
CREATE TABLE pane_publication_requests(
 id TEXT PRIMARY KEY, agent TEXT NOT NULL REFERENCES pane_api_tokens(id) ON DELETE CASCADE,
 action TEXT NOT NULL CHECK(action IN ('publish','rollback')), revision TEXT NOT NULL,
 version INTEGER NOT NULL, created_at TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','denied','approved','stale','cancelled')),
 UNIQUE(agent,version,action,revision)
);
CREATE INDEX pane_pending_publication ON pane_publication_requests(state);
CREATE VIEW pane_publishing_people AS
 SELECT o.id,o.display_name,o.version,o.role FROM oa_operators o
 WHERE o.status='active' AND NOT EXISTS(SELECT 1 FROM pane_anonymized_people a WHERE a.id=o.id)
 AND (o.role IN ('owner','admin') OR (o.role='member' AND EXISTS(
   SELECT 1 FROM pane_roles r,json_each(r.roles) j WHERE r.operator_id=o.id AND j.value='editor')));
CREATE VIEW pane_active_publishers AS
 SELECT t.id,t.operator_id,t.publication,t.prepared,t.prepared_version,t.expires_at,
  EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value='site:rollback') AS rollback_allowed
 FROM pane_api_tokens t
 JOIN pane_publishing_people p ON p.id=t.operator_id AND p.version=t.operator_version
 JOIN pane_publishing_people issuer ON issuer.id=t.issued_by AND issuer.role='owner' AND issuer.version=t.issuer_version
 JOIN pane_agent_control c ON c.id=1 AND c.stopped=0
 WHERE t.publication IS NOT NULL AND t.revoked_at IS NULL
 AND (t.expires_at=0 OR t.expires_at>unixepoch('subsec')*1000)
 AND EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value='site:publish');

-- Include native, scheduled and partial publications and ABA changes. A review
-- never carries over to a different draft or a later incarnation of live.
CREATE TRIGGER pane_agent_draft_insert AFTER INSERT ON pane_revisions BEGIN
 UPDATE pane_agent_control SET version=version+1;
END;
CREATE TRIGGER pane_agent_draft_delete AFTER DELETE ON pane_revisions BEGIN
 UPDATE pane_agent_control SET version=version+1;
END;
CREATE TRIGGER pane_agent_live_insert AFTER INSERT ON pane_state BEGIN
 UPDATE pane_agent_control SET version=version+1;
END;
CREATE TRIGGER pane_agent_live_change AFTER UPDATE OF live ON pane_state BEGIN
 UPDATE pane_agent_control SET version=version+1;
END;
CREATE TRIGGER pane_agent_live_delete AFTER DELETE ON pane_state BEGIN
 UPDATE pane_agent_control SET version=version+1;
END;
CREATE TRIGGER pane_agent_withdrawn AFTER INSERT ON pane_revoked_revisions BEGIN
 UPDATE pane_publication_requests SET state='cancelled' WHERE revision=NEW.revision AND state='pending';
END;
CREATE TRIGGER pane_agent_stale AFTER UPDATE OF version ON pane_agent_control BEGIN
 UPDATE pane_publication_requests SET state=iif(NEW.stopped,'cancelled','stale') WHERE state='pending';
END;
CREATE TRIGGER pane_agent_revoked AFTER UPDATE OF revoked_at ON pane_api_tokens WHEN NEW.revoked_at IS NOT NULL BEGIN
 UPDATE pane_publication_requests SET state='cancelled' WHERE agent=NEW.id AND state='pending';
END;
-- A later re-grant of a role must not revive the old agent.
CREATE TRIGGER pane_publisher_role_change AFTER UPDATE OF roles ON pane_roles
WHEN NOT EXISTS(SELECT 1 FROM json_each(NEW.roles) WHERE value='editor') BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000
 WHERE operator_id=NEW.operator_id AND publication IS NOT NULL AND revoked_at IS NULL;
END;
CREATE TRIGGER pane_publisher_role_delete AFTER DELETE ON pane_roles BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000
 WHERE operator_id=OLD.operator_id AND publication IS NOT NULL AND revoked_at IS NULL;
END;
CREATE TRIGGER pane_publisher_native_change AFTER UPDATE OF role,status ON oa_operators
WHEN NEW.role!=OLD.role OR NEW.status!=OLD.status BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000
 WHERE (operator_id=NEW.id OR issued_by=NEW.id) AND publication IS NOT NULL AND revoked_at IS NULL;
END;

-- Attach the requesting agent to the existing atomic revision/approval events.
-- For reviewed effects actor is the deciding person. No credential enters history.
CREATE TRIGGER pane_agent_activity AFTER INSERT ON pane_activity
WHEN NEW.action IN ('edit','publish','rollback') AND (SELECT agent FROM pane_audit_context) IS NOT NULL BEGIN
 UPDATE pane_activity SET agent=(SELECT agent FROM pane_audit_context),
  details=(SELECT decision FROM pane_audit_context) WHERE sequence=NEW.sequence;
END;
CREATE TRIGGER pane_agent_erasure AFTER INSERT ON pane_anonymized_people BEGIN
 DELETE FROM pane_publication_requests WHERE agent IN (SELECT id FROM pane_api_tokens WHERE operator_id=NEW.id OR issued_by=NEW.id);
 UPDATE pane_api_tokens SET revoked_at=COALESCE(revoked_at,unixepoch('subsec')*1000),name='Erased agent' WHERE operator_id=NEW.id;
 UPDATE pane_api_tokens SET revoked_at=COALESCE(revoked_at,unixepoch('subsec')*1000),issued_by=NULL,issuer_version=NULL WHERE issued_by=NEW.id;
 UPDATE pane_activity SET agent=NULL WHERE agent IN (SELECT id FROM pane_api_tokens WHERE operator_id=NEW.id);
 UPDATE pane_activity SET subject='erased-agent' WHERE subject IN (SELECT 'token'||':'||id FROM pane_api_tokens WHERE operator_id=NEW.id);
 DELETE FROM pane_api_tokens WHERE operator_id=NEW.id AND publication IS NOT NULL;
END;
