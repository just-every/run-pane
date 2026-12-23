-- A planned date falls when its own page, post or item changes, not with every other saved change.
-- Which live version a plan was made against, and what it published. Until now any
-- change of the live version ended a plan, so each open plan still has the one of now.
ALTER TABLE pane_publisher_schedules ADD COLUMN live TEXT;
ALTER TABLE pane_publisher_schedules ADD COLUMN result_revision TEXT;
UPDATE pane_publisher_schedules SET live=(SELECT live FROM pane_state WHERE id=1) WHERE state IN ('pending','scheduled');

-- One row for each page and each other setting of a version. Private posts have dates of their own.
CREATE VIEW pane_revision_parts AS
 SELECT r.id AS revision,'page:'||COALESCE(json_extract(p.value,'$.id'),json_extract(p.value,'$.slug')) AS part,p.value AS value
 FROM pane_revisions r,json_each(r.site,'$.pages') p
 UNION ALL SELECT r.id,'site:'||s.key,s.value FROM pane_revisions r,json_each(r.site) s WHERE s.key NOT IN ('pages','posts');
-- What a post or item says, without who wrote it.
CREATE VIEW pane_dated_copy AS
 SELECT r.id AS revision,'post:'||json_extract(p.value,'$.id') AS target,
  json_remove(p.value,'$.author','$.media')||COALESCE((SELECT b.value FROM json_each(r.site,'$.blogs') b WHERE json_extract(b.value,'$.id')=json_extract(p.value,'$.blog')),'') AS copy
 FROM pane_revisions r,json_each(r.site,'$.posts') p
 UNION ALL SELECT r.id,'item:'||json_extract(c.value,'$.id')||':'||json_extract(i.value,'$.id'),
  i.value||json_array(json_extract(c.value,'$.title'),json_extract(c.value,'$.prefix'))
 FROM pane_revisions r,json_each(r.site,'$.collections') c,json_each(c.value,'$.items') i;
CREATE VIEW pane_public_posts AS
 SELECT r.id AS revision,'post:'||json_extract(p.value,'$.id') AS target,p.value AS copy FROM pane_revisions r,json_each(r.site,'$.blogPosts') p;

DROP TRIGGER pane_schedule_version;
CREATE TRIGGER pane_schedule_version AFTER UPDATE OF version ON pane_agent_control WHEN NEW.stopped BEGIN
 UPDATE pane_publisher_schedules SET state='cancelled',reason='Agents stopped' WHERE state IN ('pending','scheduled');
END;
-- A draft that starts again from the live page leaves the plan alone. Other words on that page end it.
CREATE TRIGGER pane_schedule_draft AFTER INSERT ON pane_revisions
WHEN EXISTS(SELECT 1 FROM pane_publisher_schedules WHERE state IN ('pending','scheduled')) BEGIN
 UPDATE pane_publisher_schedules SET state='stale',reason='Its own page changed' WHERE state IN ('pending','scheduled') AND EXISTS(
  SELECT 1 FROM (SELECT part,value FROM pane_revision_parts WHERE revision=NEW.id
   EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.revision
   EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.live) changed
  WHERE changed.part IN (SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.revision
   EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.live)));
END;
-- The same part of the website went public another way, or the website went down.
CREATE TRIGGER pane_schedule_live AFTER UPDATE OF live ON pane_state WHEN NEW.live IS NOT OLD.live BEGIN
 UPDATE pane_publisher_schedules SET state='stale',reason='Its own page changed on the website' WHERE state IN ('pending','scheduled')
 AND (NEW.live IS NULL OR live IS NULL OR EXISTS(
  SELECT 1 FROM (SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=NEW.live
    EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.live)
   UNION SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.live
    EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=NEW.live)) changed
  WHERE changed.part IN (SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.revision
   EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.live))));
END;
-- The same part planned again takes the place of the earlier plan.
CREATE TRIGGER pane_schedule_again AFTER INSERT ON pane_publisher_schedules BEGIN
 UPDATE pane_publisher_schedules SET state='stale',reason='Planned again' WHERE state IN ('pending','scheduled') AND id!=NEW.id AND EXISTS(
  SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=NEW.revision
   EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=NEW.live)
  WHERE part IN (SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.revision
   EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=pane_publisher_schedules.live)));
END;
CREATE TRIGGER pane_schedule_first_live AFTER INSERT ON pane_state BEGIN
 UPDATE pane_publisher_schedules SET state='stale',reason='The website went public' WHERE state IN ('pending','scheduled');
END;

-- The dates of single posts and items follow the same rule. The run at the due time compares the copy once more.
DROP TRIGGER pane_date_version;
CREATE TRIGGER pane_date_version AFTER UPDATE OF version ON pane_agent_control WHEN NEW.stopped BEGIN
 UPDATE pane_publisher_dates SET state='cancelled',reason='Agents stopped' WHERE state IN ('pending','scheduled');
END;
CREATE TRIGGER pane_date_draft AFTER INSERT ON pane_revisions
WHEN EXISTS(SELECT 1 FROM pane_publisher_dates WHERE state IN ('pending','scheduled')) BEGIN
 UPDATE pane_publisher_dates SET state='stale',reason='Its own copy changed' WHERE state IN ('pending','scheduled') AND EXISTS(
  SELECT copy FROM pane_dated_copy WHERE revision=NEW.id AND target=pane_publisher_dates.target
  EXCEPT SELECT copy FROM pane_dated_copy WHERE revision=pane_publisher_dates.revision AND target=pane_publisher_dates.target
  EXCEPT SELECT copy FROM pane_dated_copy WHERE revision=(SELECT live FROM pane_state WHERE id=1) AND target=pane_publisher_dates.target);
END;
CREATE TRIGGER pane_date_live AFTER UPDATE OF live ON pane_state WHEN NEW.live IS NOT OLD.live BEGIN
 UPDATE pane_publisher_dates SET state='stale',reason='Its own copy changed on the website' WHERE state IN ('pending','scheduled')
 AND (NEW.live IS NULL
  OR (SELECT copy FROM pane_public_posts WHERE revision=NEW.live AND target=pane_publisher_dates.target)
   IS NOT (SELECT copy FROM pane_public_posts WHERE revision=OLD.live AND target=pane_publisher_dates.target)
  OR target GLOB 'item:*' AND (SELECT copy FROM pane_dated_copy WHERE revision=NEW.live AND target=pane_publisher_dates.target)
   IS NOT (SELECT copy FROM pane_dated_copy WHERE revision=OLD.live AND target=pane_publisher_dates.target));
END;
CREATE TRIGGER pane_plan_revision_gone AFTER DELETE ON pane_revisions BEGIN
 UPDATE pane_publisher_dates SET state='stale',reason='Draft or live selection changed' WHERE state IN ('pending','scheduled');
 UPDATE pane_publisher_schedules SET state='stale',reason='Draft or live selection changed' WHERE state IN ('pending','scheduled');
END;
