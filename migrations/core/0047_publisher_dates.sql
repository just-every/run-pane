-- Installation-local. Never put a publisher decision in a native owner's queue.
CREATE TABLE pane_publisher_dates(
 id TEXT PRIMARY KEY, agent TEXT NOT NULL REFERENCES pane_api_tokens(id) ON DELETE CASCADE,
 revision TEXT NOT NULL, hash TEXT NOT NULL, target TEXT NOT NULL,
 version INTEGER NOT NULL, generation INTEGER NOT NULL, policy TEXT NOT NULL CHECK(policy IN ('autonomous','review')), scopes TEXT NOT NULL,
 due INTEGER NOT NULL, replaces TEXT NOT NULL, reviewer TEXT, reviewer_version INTEGER,
 state TEXT NOT NULL CHECK(state IN ('pending','scheduled','replaced','cancelled','denied','stale','missed','refused','published')),
 reason TEXT, finished_at INTEGER, result_revision TEXT,
 UNIQUE(revision,target,replaces)
);
CREATE UNIQUE INDEX pane_date_open ON pane_publisher_dates(target) WHERE state IN ('pending','scheduled');
CREATE INDEX pane_date_due ON pane_publisher_dates(state,due);

CREATE TRIGGER pane_date_immutable BEFORE UPDATE OF id,agent,revision,hash,target,version,generation,policy,scopes,due,replaces
 ON pane_publisher_dates BEGIN
 SELECT RAISE(ABORT,'Replace the date to change its terms');
END;

-- Only sibling single-target commits keep the original source valid.
CREATE TRIGGER pane_date_version AFTER UPDATE OF version ON pane_agent_control
WHEN NEW.stopped OR json_extract((SELECT decision FROM pane_audit_context WHERE id=1),'$.dateEffect') IS NULL BEGIN
 UPDATE pane_publisher_dates SET state=iif(NEW.stopped,'cancelled','stale'),
 reason=iif(NEW.stopped,'Agents stopped','Draft or live selection changed') WHERE state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_date_grant AFTER UPDATE OF revoked_at,scopes,publication,operator_id,operator_version,
 issued_by,issuer_version,expires_at ON pane_api_tokens
WHEN NEW.revoked_at IS NOT NULL OR NEW.scopes IS NOT OLD.scopes OR NEW.publication IS NOT OLD.publication
 OR NEW.operator_id IS NOT OLD.operator_id OR NEW.operator_version IS NOT OLD.operator_version
 OR NEW.issued_by IS NOT OLD.issued_by OR NEW.issuer_version IS NOT OLD.issuer_version OR NEW.expires_at IS NOT OLD.expires_at BEGIN
 UPDATE pane_publisher_dates SET state='cancelled',reason='Grant changed or revoked'
 WHERE agent=NEW.id AND state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_date_authority AFTER UPDATE OF role,status,version ON oa_operators
WHEN NEW.role!=OLD.role OR NEW.status!=OLD.status OR NEW.version!=OLD.version BEGIN
 UPDATE pane_publisher_dates SET state='cancelled',reason='Publishing authority changed'
 WHERE state IN ('pending','scheduled') AND (reviewer=NEW.id OR agent IN
 (SELECT id FROM pane_api_tokens WHERE operator_id=NEW.id OR issued_by=NEW.id));
END;
CREATE TRIGGER pane_date_erasure AFTER INSERT ON pane_anonymized_people BEGIN
 UPDATE pane_publisher_dates SET reviewer=NULL,reviewer_version=NULL,
 state=iif(state='scheduled','cancelled',state) WHERE reviewer=NEW.id;
END;
CREATE TRIGGER pane_date_withdrawal AFTER INSERT ON pane_revoked_revisions BEGIN
 UPDATE pane_publisher_dates SET state='cancelled',reason='Revision withdrawn'
 WHERE revision=NEW.revision AND state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_date_native_post AFTER INSERT ON pane_post_schedules BEGIN
 UPDATE pane_publisher_dates SET state='cancelled',reason='Native post date takes priority'
 WHERE target='post:'||NEW.post_id AND state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_date_native_item AFTER INSERT ON pane_item_schedules BEGIN
 UPDATE pane_publisher_dates SET state='cancelled',reason='Native item date takes priority'
 WHERE target='item:'||NEW.collection_id||':'||NEW.item_id AND state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_date_request AFTER INSERT ON pane_publisher_dates BEGIN
 INSERT INTO pane_activity(actor,agent,action,subject,created_at,details)
 VALUES((SELECT actor FROM pane_audit_context),NEW.agent,'date.'||NEW.state,'date:'||NEW.id,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),json_object('target',NEW.target,'revision',NEW.revision,'hash',NEW.hash,'due',NEW.due,'policy',NEW.policy,'replaces',NEW.replaces));
END;
CREATE TRIGGER pane_date_result AFTER UPDATE OF state ON pane_publisher_dates WHEN NEW.state!=OLD.state BEGIN
 INSERT INTO pane_activity(actor,agent,action,subject,created_at,details)
 VALUES((SELECT actor FROM pane_audit_context),NEW.agent,'date.'||NEW.state,'date:'||NEW.id,
 strftime('%Y-%m-%dT%H:%M:%fZ','now'),json_object('target',NEW.target,'revision',NEW.revision,'due',NEW.due,'reason',NEW.reason,'result',NEW.result_revision));
END;
