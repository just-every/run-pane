-- Classes, workshops and events that sell places. The page they stand on keeps
-- its own copy in the published site. Only what changes hands lives here.
CREATE TABLE pane_events(
 id TEXT PRIMARY KEY, page TEXT NOT NULL, title TEXT NOT NULL, zone TEXT NOT NULL,
 dates TEXT NOT NULL CHECK(json_valid(dates)),
 starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, closes_at INTEGER NOT NULL,
 places INTEGER NOT NULL CHECK(places BETWEEN 1 AND 10000), currency TEXT NOT NULL,
 payments TEXT NOT NULL CHECK(json_valid(payments)), questions TEXT NOT NULL CHECK(json_valid(questions)),
 offer_hours INTEGER NOT NULL CHECK(offer_hours BETWEEN 1 AND 720),
 state TEXT NOT NULL CHECK(state IN ('open','closed','cancelled')),
 joining_link TEXT, version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX pane_events_page ON pane_events(page,ends_at);

-- One person on one event. Place and offered hold one of its places. The token
-- opens that person's private page. Attended is NULL until somebody records it.
CREATE TABLE pane_places(
 id TEXT PRIMARY KEY, event TEXT NOT NULL REFERENCES pane_events(id), token TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL, email TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(answers)),
 state TEXT NOT NULL CHECK(state IN ('place','waiting','offered','cancelled','released','lapsed')),
 position INTEGER NOT NULL, offer_until INTEGER, attended INTEGER CHECK(attended IN (0,1)), reason TEXT,
 version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, changed_at INTEGER NOT NULL
);
CREATE INDEX pane_places_event ON pane_places(event,state,position);
CREATE UNIQUE INDEX pane_places_person ON pane_places(event,lower(email))
 WHERE email!='' AND state IN ('place','waiting','offered');

-- What each person agreed to pay, one row per payment, fixed when they took the
-- place. The reference travels to the provider with the payment link.
CREATE TABLE pane_place_payments(
 id TEXT PRIMARY KEY, place TEXT NOT NULL REFERENCES pane_places(id), part INTEGER NOT NULL,
 label TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>0), currency TEXT NOT NULL, link TEXT,
 due_at INTEGER NOT NULL, if_late TEXT NOT NULL CHECK(if_late IN ('keep','release','ask')), waived_at INTEGER,
 reference TEXT UNIQUE, UNIQUE(place,part)
);

-- Evidence only: the provider's signed event, or a reference somebody recorded.
CREATE TABLE pane_place_receipts(
 id TEXT PRIMARY KEY, payment TEXT NOT NULL REFERENCES pane_place_payments(id),
 kind TEXT NOT NULL CHECK(kind IN ('received','refunded')), cents INTEGER NOT NULL CHECK(cents>0),
 reference TEXT NOT NULL, other_reference TEXT, source TEXT NOT NULL CHECK(source IN ('stripe','recorded')),
 at INTEGER NOT NULL, recorded_at INTEGER NOT NULL, reason TEXT, withdrawn_at INTEGER
);
CREATE UNIQUE INDEX pane_place_receipts_once ON pane_place_receipts(payment,kind,reference) WHERE withdrawn_at IS NULL;
CREATE INDEX pane_place_receipts_other ON pane_place_receipts(other_reference);

CREATE TABLE pane_place_history(
 sequence INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT NOT NULL, place TEXT, at INTEGER NOT NULL,
 what TEXT NOT NULL, reason TEXT, detail TEXT CHECK(detail IS NULL OR json_valid(detail)), actor TEXT, agent TEXT
);
CREATE INDEX pane_place_history_place ON pane_place_history(place,sequence);
CREATE INDEX pane_place_history_event ON pane_place_history(event,sequence);

-- The one payment provider whose signed events count. The secret is sealed with
-- the installation key, and archives leave it out.
CREATE TABLE pane_payment_provider(
 id INTEGER PRIMARY KEY CHECK(id=1), secret TEXT NOT NULL CHECK(json_valid(secret)),
 connected_at INTEGER NOT NULL, last_event_at INTEGER
);

-- The database itself refuses one place too many, whichever door it came through.
CREATE TRIGGER pane_places_full_insert AFTER INSERT ON pane_places
WHEN NEW.state IN ('place','offered') AND (SELECT COUNT(*) FROM pane_places WHERE event=NEW.event AND state IN ('place','offered'))
 >(SELECT places FROM pane_events WHERE id=NEW.event)
BEGIN SELECT RAISE(ABORT,'This event has no free place.'); END;
CREATE TRIGGER pane_places_full_update AFTER UPDATE OF state,event ON pane_places
WHEN NEW.state IN ('place','offered') AND (SELECT COUNT(*) FROM pane_places WHERE event=NEW.event AND state IN ('place','offered'))
 >(SELECT places FROM pane_events WHERE id=NEW.event)
BEGIN SELECT RAISE(ABORT,'This event has no free place.'); END;

-- Every change is written down with who made it. Restoring an archive runs
-- outside an audited change, so it brings its own history and adds none.
CREATE TRIGGER pane_place_added AFTER INSERT ON pane_places WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_place_history(event,place,at,what,reason,actor,agent)
  SELECT NEW.event,NEW.id,NEW.changed_at,NEW.state,NEW.reason,actor,agent FROM pane_audit_context WHERE id=1;
 INSERT INTO pane_activity(actor,action,subject,created_at,agent)
  SELECT actor,'place.'||NEW.state,'place:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),agent FROM pane_audit_context WHERE id=1;
END;
CREATE TRIGGER pane_place_changed AFTER UPDATE OF state,event,attended ON pane_places
WHEN (OLD.state IS NOT NEW.state OR OLD.event IS NOT NEW.event OR OLD.attended IS NOT NEW.attended) AND EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_place_history(event,place,at,what,reason,detail,actor,agent)
  SELECT NEW.event,NEW.id,NEW.changed_at,
   CASE WHEN OLD.event!=NEW.event THEN 'moved' WHEN OLD.state!=NEW.state THEN NEW.state
    WHEN NEW.attended=1 THEN 'attended' WHEN NEW.attended=0 THEN 'absent' ELSE 'attendance unknown' END,
   NEW.reason,CASE WHEN OLD.event!=NEW.event THEN json_object('from',OLD.event) WHEN NEW.state='offered' THEN json_object('until',NEW.offer_until) END,
   actor,agent FROM pane_audit_context WHERE id=1;
 INSERT INTO pane_activity(actor,action,subject,created_at,agent)
  SELECT actor,CASE WHEN OLD.event!=NEW.event THEN 'place.moved' WHEN OLD.state!=NEW.state THEN 'place.'||NEW.state ELSE 'place.attendance' END,
   'place:'||NEW.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),agent FROM pane_audit_context WHERE id=1;
END;
CREATE TRIGGER pane_place_receipt_added AFTER INSERT ON pane_place_receipts WHEN EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_place_history(event,place,at,what,reason,detail,actor,agent)
  SELECT p.event,p.id,NEW.recorded_at,'payment '||NEW.kind,NEW.reason,
   json_object('payment',NEW.payment,'cents',NEW.cents,'source',NEW.source,'reference',NEW.reference,'at',NEW.at),c.actor,c.agent
  FROM pane_audit_context c JOIN pane_place_payments x ON x.id=NEW.payment JOIN pane_places p ON p.id=x.place WHERE c.id=1;
 INSERT INTO pane_activity(actor,action,subject,created_at,agent)
  SELECT actor,'place.payment.'||NEW.kind,'payment:'||NEW.payment,strftime('%Y-%m-%dT%H:%M:%fZ','now'),agent FROM pane_audit_context WHERE id=1;
END;
CREATE TRIGGER pane_place_receipt_withdrawn AFTER UPDATE OF withdrawn_at ON pane_place_receipts
WHEN OLD.withdrawn_at IS NULL AND NEW.withdrawn_at IS NOT NULL AND EXISTS(SELECT 1 FROM pane_audit_context WHERE id=1) BEGIN
 INSERT INTO pane_place_history(event,place,at,what,reason,detail,actor,agent)
  SELECT p.event,p.id,NEW.withdrawn_at,'record withdrawn',NEW.reason,
   json_object('payment',NEW.payment,'cents',NEW.cents,'source',NEW.source,'reference',NEW.reference),c.actor,c.agent
  FROM pane_audit_context c JOIN pane_place_payments x ON x.id=NEW.payment JOIN pane_places p ON p.id=x.place WHERE c.id=1;
END;
