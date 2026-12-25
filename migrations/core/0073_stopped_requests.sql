-- As in 0071 and 0072, for a request that ended because agents were stopped or the access behind it ended. It loses what it carried
-- soon after, and the owner and the agent must still read which days did not come.
CREATE TRIGGER pane_date_withdrawn AFTER UPDATE OF saved ON agent_door_approvals
WHEN NEW.state='pending' AND json_extract(OLD.saved,'$.withdrawn') IS NULL AND json_extract(NEW.saved,'$.withdrawn') IN ('approval_authority_lost','sponsor_unavailable')
 AND json_extract(NEW.saved,'$.tool') IN ('pane.site.schedule','pane.dates.date','pane.posts.date') BEGIN
 INSERT OR IGNORE INTO pane_unanswered_dates(id,target,revision,at)
 SELECT NEW.id,json_extract(NEW.saved,'$.args.target'),json_extract(NEW.saved,'$.args.revision'),json_extract(NEW.saved,'$.args.at')
 WHERE json_extract(NEW.saved,'$.args.revision') IS NOT NULL AND json_extract(NEW.saved,'$.args.at') IS NOT NULL
 UNION ALL SELECT NEW.id||':'||key,NULL,json_extract(value,'$.revision'),json_extract(value,'$.at') FROM json_each(NEW.saved,'$.args.before');
END;
