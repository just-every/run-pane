-- The one sales tool an owner connects. A new address starts a new connection.
-- The signing secret is sealed with the installation key. Archives leave this
-- table out, so a restored installation sends nothing until its owner connects.
CREATE TABLE pane_sales_tool(
 id INTEGER PRIMARY KEY CHECK(id=1),
 connection TEXT NOT NULL, address TEXT NOT NULL,
 secret TEXT NOT NULL CHECK(json_valid(secret)), connected_at TEXT NOT NULL,
 outcomes TEXT CHECK(outcomes IN ('available','not available','refused','not answering')),
 outcomes_next INTEGER NOT NULL DEFAULT 0
);

-- One delivery per inquiry, with the lifetime of its message. The body is fixed
-- at the first attempt so that every attempt sends the same bytes, and dropped
-- once accepted. Copies names each receiver that holds or may hold the inquiry.
CREATE TABLE pane_enquiry_deliveries(
 message_id TEXT NOT NULL PRIMARY KEY REFERENCES pane_messages(id) ON DELETE CASCADE,
 connection TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('waiting','delivered','retrying','failed')),
 attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, sending_until INTEGER,
 body TEXT, cause TEXT, http_status INTEGER, attempted_at INTEGER, delivered_at INTEGER,
 copies TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(copies)),
 outcome TEXT, outcome_at TEXT, outcome_checked INTEGER
);
CREATE INDEX pane_deliveries_due ON pane_enquiry_deliveries(connection,state,next_at);

-- Queue in the transaction that accepts the inquiry, whichever door it came
-- through. Refused submissions never reach this table, and older inquiries wait
-- for the owner to ask.
CREATE TRIGGER pane_enquiry_delivery AFTER INSERT ON pane_messages
WHEN NEW.status!='spam' AND EXISTS(SELECT 1 FROM pane_sales_tool WHERE connected_at<=NEW.created_at)
BEGIN
 INSERT INTO pane_enquiry_deliveries(message_id,connection,state) SELECT NEW.id,connection,'waiting' FROM pane_sales_tool;
END;

-- When a person, or an agent acting for one, last chose a status or another
-- follow-up time. A form saved unchanged only drops the seconds. Recording that
-- an answer went out is no such choice: it sets decided_at itself, one
-- millisecond on from the choice before it, or 0 when there was none.
ALTER TABLE pane_messages ADD COLUMN decided_at INTEGER;
CREATE TRIGGER pane_enquiry_decided AFTER UPDATE OF status,follow_up_at ON pane_messages
WHEN (OLD.status IS NOT NEW.status OR ABS(COALESCE(OLD.follow_up_at,0)-COALESCE(NEW.follow_up_at,0))>=60000)
 AND NEW.decided_at IS OLD.decided_at
 AND (SELECT actor FROM pane_audit_context WHERE id=1) IS NOT NULL
BEGIN
 UPDATE pane_messages SET decided_at=CAST(unixepoch('subsec')*1000 AS INTEGER) WHERE id=NEW.id;
END;
