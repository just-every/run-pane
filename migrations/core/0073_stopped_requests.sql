-- As in 0071 and 0072, for a request that ended without a no: agents were stopped, the access behind it ended, or the yes came when it
-- could no longer be carried out. It loses what it carried, and the owner and the agent must still read which days did not come.
CREATE TRIGGER pane_date_refused AFTER UPDATE OF state ON agent_door_approvals
WHEN NEW.state='refused' AND OLD.state IN ('pending','executing') AND json_extract(NEW.result,'$.code') IS NOT 'subject_erased'
 AND json_extract(OLD.saved,'$.tool') IN ('pane.site.schedule','pane.dates.date','pane.posts.date') BEGIN
 INSERT OR IGNORE INTO pane_unanswered_dates(id,target,revision,at)
 SELECT OLD.id,json_extract(OLD.saved,'$.args.target'),json_extract(OLD.saved,'$.args.revision'),json_extract(OLD.saved,'$.args.at')
 WHERE json_extract(OLD.saved,'$.args.revision') IS NOT NULL AND json_extract(OLD.saved,'$.args.at') IS NOT NULL
 UNION ALL SELECT OLD.id||':'||key,NULL,json_extract(value,'$.revision'),json_extract(value,'$.at') FROM json_each(OLD.saved,'$.args.before');
END;
