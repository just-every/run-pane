-- One yes can set several days for the same pages, each version made on top of the one before. Only the first day is a
-- schedule. The later ones wait here, and each becomes a schedule in the very write that publishes the one before it.
-- So one of them is open at a time, every rule that ends a schedule ends the whole rest, and nothing here publishes by itself.
CREATE TABLE pane_series_steps(
 id TEXT PRIMARY KEY, series TEXT NOT NULL REFERENCES pane_publisher_schedules(id) ON DELETE CASCADE, after TEXT NOT NULL UNIQUE,
 revision TEXT NOT NULL, hash TEXT NOT NULL, live TEXT NOT NULL, due INTEGER NOT NULL
);
CREATE INDEX pane_series_all ON pane_series_steps(series);
-- replaces names the day before only to keep the row unique: one agent, one version, one series.
CREATE TRIGGER pane_series_next AFTER UPDATE OF state ON pane_publisher_schedules WHEN NEW.state='published' AND OLD.state!='published' BEGIN
 INSERT INTO pane_publisher_schedules(id,agent,revision,hash,version,generation,policy,scopes,due,replaces,created_at,reviewer,reviewer_version,state,live)
 SELECT id,NEW.agent,revision,hash,NEW.version,NEW.generation,NEW.policy,NEW.scopes,due,NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NEW.reviewer,NEW.reviewer_version,'scheduled',live
 FROM pane_series_steps WHERE after=NEW.id;
END;
-- Every schedule, and every later day that is none yet. That one stands and falls with the latest schedule of its series, which follows names.
CREATE VIEW pane_site_dates AS
 SELECT id,agent,revision,version,due,CASE WHEN EXISTS(SELECT 1 FROM pane_series_steps t WHERE t.id=p.id) THEN '' ELSE replaces END AS replaces,
  state,reason,finished_at,live,result_revision,rowid AS nr,NULL AS follows FROM pane_publisher_schedules p
 UNION ALL SELECT t.id,p.agent,t.revision,p.version,t.due,'',iif(p.state='replaced','stale',p.state),iif(p.state='replaced','Planned again',p.reason),
  p.finished_at,t.live,NULL,p.rowid,p.id
 FROM pane_series_steps t JOIN pane_publisher_schedules p ON p.rowid=(SELECT MAX(s.rowid) FROM pane_publisher_schedules s
  WHERE s.id=t.series OR s.id IN (SELECT o.id FROM pane_series_steps o WHERE o.series=t.series))
 WHERE NOT EXISTS(SELECT 1 FROM pane_publisher_schedules s WHERE s.id=t.id);
-- As in 0071: a request that nobody answered loses what it carried, and the earlier days it asked for stay beside the last one.
CREATE TRIGGER pane_series_unanswered AFTER UPDATE OF saved ON agent_door_approvals
WHEN OLD.state IN ('pending','expired') AND NEW.state IN ('pending','expired') AND json_type(OLD.saved,'$.args.before')='array' AND json_type(NEW.saved,'$.args') IS NULL
 AND json_extract(OLD.saved,'$.withdrawn') IS NULL AND json_extract(OLD.saved,'$.tool')='pane.site.schedule' BEGIN
 INSERT OR IGNORE INTO pane_unanswered_dates(id,target,revision,at)
 SELECT OLD.id||':'||key,NULL,json_extract(value,'$.revision'),json_extract(value,'$.at') FROM json_each(OLD.saved,'$.args.before');
END;
