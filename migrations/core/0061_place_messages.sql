-- One message to the people on the list of an event. Facts are what the event was
-- when the message was written, so a later change of link or date stops it.
-- Written_with names the grant or session that wrote it. Archives leave both out,
-- so a restored message can be read and never be sent a second time.
CREATE TABLE pane_place_messages(
 id TEXT PRIMARY KEY, event TEXT NOT NULL REFERENCES pane_events(id),
 who TEXT NOT NULL CHECK(who IN ('place','waiting','offered','owing','late')), chosen INTEGER NOT NULL CHECK(chosen IN (0,1)),
 subject TEXT NOT NULL, body TEXT NOT NULL, facts TEXT NOT NULL CHECK(json_valid(facts)),
 written_at INTEGER NOT NULL, written_with TEXT NOT NULL, started_at INTEGER, actor TEXT, agent TEXT
);
CREATE INDEX pane_place_messages_event ON pane_place_messages(event,written_at);

-- One mail to one person. It names the place and never the person. Sending without
-- an answer means nobody knows whether it went out, so it is never sent again.
CREATE TABLE pane_place_mail(
 id TEXT PRIMARY KEY, message TEXT NOT NULL REFERENCES pane_place_messages(id), place TEXT NOT NULL REFERENCES pane_places(id),
 status TEXT NOT NULL CHECK(status IN ('prepared','sending','accepted','refused','unknown','skipped')),
 why TEXT, provider TEXT, receipt TEXT, at INTEGER, UNIQUE(message,place)
);
CREATE INDEX pane_place_mail_place ON pane_place_mail(place);

CREATE TRIGGER pane_place_message_started AFTER UPDATE OF started_at ON pane_place_messages
WHEN OLD.started_at IS NULL AND NEW.started_at IS NOT NULL AND EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_activity(actor,action,subject,created_at,agent)
  SELECT actor,'place.message','place-message:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),agent FROM pane_audit_context WHERE id=1;
END;
CREATE TRIGGER pane_place_mail_settled AFTER UPDATE OF status ON pane_place_mail
WHEN OLD.status!=NEW.status AND NEW.status IN ('accepted','refused','unknown','skipped') AND EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_place_history(event,place,at,what,reason,detail,actor,agent)
  SELECT m.event,NEW.place,NEW.at,CASE NEW.status WHEN 'skipped' THEN 'message not sent' WHEN 'unknown' THEN 'message result unknown' ELSE 'message '||NEW.status END,
   NEW.why,json_object('message',m.id),m.actor,m.agent FROM pane_place_messages m WHERE m.id=NEW.message;
END;
