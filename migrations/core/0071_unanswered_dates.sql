-- A request for a date that nobody answered loses what it carried once it has expired. What it asked for stays here,
-- so that the owner and the agent can still read that this did not go public. It names a version and a target, no person.
CREATE TABLE pane_unanswered_dates(id TEXT PRIMARY KEY, target TEXT, revision TEXT NOT NULL, at TEXT NOT NULL);
CREATE TRIGGER pane_date_unanswered AFTER UPDATE OF saved ON agent_door_approvals
WHEN OLD.state IN ('pending','expired') AND NEW.state IN ('pending','expired') AND json_type(OLD.saved,'$.args') IS NOT NULL AND json_type(NEW.saved,'$.args') IS NULL
 AND json_extract(OLD.saved,'$.withdrawn') IS NULL AND json_extract(OLD.saved,'$.tool') IN ('pane.site.schedule','pane.dates.date','pane.posts.date') BEGIN
 INSERT OR IGNORE INTO pane_unanswered_dates(id,target,revision,at)
 SELECT OLD.id,json_extract(OLD.saved,'$.args.target'),json_extract(OLD.saved,'$.args.revision'),json_extract(OLD.saved,'$.args.at')
 WHERE json_extract(OLD.saved,'$.args.revision') IS NOT NULL AND json_extract(OLD.saved,'$.args.at') IS NOT NULL;
END;
