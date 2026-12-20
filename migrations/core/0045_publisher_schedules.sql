-- Installation-local, like publisher credentials and pending reviews. A new
-- time always has a new identity. Approval never follows a replacement.
CREATE TABLE pane_publisher_schedules(
 id TEXT PRIMARY KEY, agent TEXT NOT NULL REFERENCES pane_api_tokens(id) ON DELETE CASCADE,
 revision TEXT NOT NULL, hash TEXT NOT NULL, version INTEGER NOT NULL, generation INTEGER NOT NULL,
 policy TEXT NOT NULL CHECK(policy IN ('review','autonomous')), scopes TEXT NOT NULL,
 due INTEGER NOT NULL, replaces TEXT NOT NULL, created_at TEXT NOT NULL,
 reviewer TEXT, reviewer_version INTEGER,
 state TEXT NOT NULL CHECK(state IN ('pending','scheduled','replaced','cancelled','denied','stale','missed','refused','published')),
 reason TEXT, finished_at INTEGER,
 UNIQUE(agent,version,replaces)
);
CREATE INDEX pane_publisher_due ON pane_publisher_schedules(state,due);

CREATE TRIGGER pane_schedule_version AFTER UPDATE OF version ON pane_agent_control BEGIN
 UPDATE pane_publisher_schedules SET state=iif(NEW.stopped,'cancelled','stale'),
 reason=iif(NEW.stopped,'Agents stopped','Draft or live selection changed')
 WHERE state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_schedule_grant AFTER UPDATE OF revoked_at,scopes,publication,operator_id,operator_version,
 issued_by,issuer_version,expires_at ON pane_api_tokens
WHEN NEW.revoked_at IS NOT NULL OR NEW.scopes IS NOT OLD.scopes OR NEW.publication IS NOT OLD.publication
 OR NEW.operator_id IS NOT OLD.operator_id OR NEW.operator_version IS NOT OLD.operator_version
 OR NEW.issued_by IS NOT OLD.issued_by OR NEW.issuer_version IS NOT OLD.issuer_version OR NEW.expires_at IS NOT OLD.expires_at BEGIN
 UPDATE pane_publisher_schedules SET state='cancelled',reason='Grant changed or revoked'
 WHERE agent=NEW.id AND state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_schedule_reviewer AFTER UPDATE OF role,status,version ON oa_operators
WHEN NEW.role!='owner' OR NEW.status!='active' OR NEW.version!=OLD.version BEGIN
 UPDATE pane_publisher_schedules SET state='cancelled',reason='Review authority changed'
 WHERE reviewer=NEW.id AND state='scheduled';
END;
CREATE TRIGGER pane_schedule_erasure AFTER INSERT ON pane_anonymized_people BEGIN
 UPDATE pane_publisher_schedules SET reviewer=NULL,reviewer_version=NULL,
 state=iif(state='scheduled','cancelled',state) WHERE reviewer=NEW.id;
END;
CREATE TRIGGER pane_schedule_withdrawal AFTER INSERT ON pane_revoked_revisions BEGIN
 UPDATE pane_publisher_schedules SET state='cancelled',reason='Revision withdrawn'
 WHERE revision=NEW.revision AND state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_schedule_requested AFTER INSERT ON pane_publisher_schedules BEGIN
 INSERT INTO pane_activity(actor,agent,action,subject,created_at,details)
 VALUES((SELECT actor FROM pane_audit_context),NEW.agent,'schedule.'||NEW.state,'schedule:'||NEW.id,NEW.created_at,
 json_object('revision',NEW.revision,'due',NEW.due,'policy',NEW.policy,'replaces',NEW.replaces));
END;
CREATE TRIGGER pane_schedule_result AFTER UPDATE OF state ON pane_publisher_schedules WHEN NEW.state!=OLD.state BEGIN
 INSERT INTO pane_activity(actor,agent,action,subject,created_at,details)
 VALUES((SELECT actor FROM pane_audit_context),NEW.agent,'schedule.'||NEW.state,'schedule:'||NEW.id,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),json_object('revision',NEW.revision,'due',NEW.due,'reason',NEW.reason));
END;
