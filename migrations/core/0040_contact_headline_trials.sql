CREATE TABLE pane_contact_trials (
 id TEXT PRIMARY KEY,
 revision TEXT NOT NULL REFERENCES pane_revisions(id),
 page_id TEXT NOT NULL,
 control TEXT NOT NULL,
 challenger TEXT NOT NULL,
 hypothesis TEXT NOT NULL,
 challenger_share INTEGER NOT NULL CHECK(challenger_share BETWEEN 1 AND 99),
 started_at INTEGER NOT NULL,
 ends_at INTEGER NOT NULL CHECK(ends_at > started_at),
 stopped_at INTEGER,
 interrupted INTEGER NOT NULL DEFAULT 0,
 views_a INTEGER NOT NULL DEFAULT 0,
 views_b INTEGER NOT NULL DEFAULT 0,
 enquiries_a INTEGER NOT NULL DEFAULT 0,
 enquiries_b INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX pane_contact_trials_recent ON pane_contact_trials(started_at DESC);
CREATE INDEX pane_contact_trials_revision ON pane_contact_trials(revision, ends_at);

-- Publishing or unpublishing a different snapshot ends its comparison for good.
CREATE TRIGGER pane_contact_trials_revision_changed AFTER UPDATE OF live ON pane_state
WHEN OLD.live IS NOT NEW.live BEGIN
 UPDATE pane_contact_trials SET interrupted=1
 WHERE revision=OLD.live AND stopped_at IS NULL AND interrupted=0 AND ends_at>unixepoch('subsec')*1000;
END;
CREATE TRIGGER pane_contact_trials_unpublished AFTER DELETE ON pane_state BEGIN
 UPDATE pane_contact_trials SET interrupted=1
 WHERE revision=OLD.live AND stopped_at IS NULL AND interrupted=0 AND ends_at>unixepoch('subsec')*1000;
END;

CREATE TRIGGER pane_activity_contact_trial_start AFTER INSERT ON pane_contact_trials
WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at,details)
 VALUES((SELECT actor FROM pane_audit_context WHERE id=1),'contact-trial.approve','contact-trial:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),json_object('classes',json_array('live','external'),'decision','approved'));
END;
CREATE TRIGGER pane_activity_contact_trial_stop AFTER UPDATE OF stopped_at ON pane_contact_trials
WHEN OLD.stopped_at IS NULL AND NEW.stopped_at IS NOT NULL AND EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at,details)
 VALUES((SELECT actor FROM pane_audit_context WHERE id=1),'contact-trial.stop','contact-trial:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),json_object('classes',json_array('live','external'),'decision','stopped'));
END;
