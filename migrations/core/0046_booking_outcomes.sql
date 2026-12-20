-- Keep the existing count inclusive of older Workers' writes. Only a new
-- measured receipt links to a bucket. Never reconstruct links from history.
ALTER TABLE pane_device_inquiries ADD COLUMN booking_bucket TEXT;
ALTER TABLE pane_device_inquiries ADD COLUMN tracked INTEGER NOT NULL DEFAULT 0 CHECK(tracked BETWEEN 0 AND count);
ALTER TABLE pane_device_inquiries ADD COLUMN booked INTEGER NOT NULL DEFAULT 0 CHECK(booked BETWEEN 0 AND tracked);
CREATE UNIQUE INDEX pane_booking_bucket ON pane_device_inquiries(booking_bucket);

-- Private, with the same lifetime as the message. The opaque bucket key
-- survives archive restore (unlike a rowid). Neither key is a report field.
CREATE TABLE pane_booking_links (
  message_id TEXT NOT NULL PRIMARY KEY REFERENCES pane_messages(id) ON DELETE CASCADE,
  booking_bucket TEXT NOT NULL REFERENCES pane_device_inquiries(booking_bucket)
);
CREATE INDEX pane_booking_links_bucket ON pane_booking_links(booking_bucket);

-- Follow committed transitions from every writer, including a retained
-- earlier Worker. No read-before-write race or separate conversion event.
CREATE TRIGGER pane_booking_status AFTER UPDATE OF status ON pane_messages
WHEN (NEW.status='booked') != (OLD.status='booked')
BEGIN
  UPDATE pane_device_inquiries SET booked=booked+(NEW.status='booked')-(OLD.status='booked')
  WHERE booking_bucket=(SELECT booking_bucket FROM pane_booking_links WHERE message_id=NEW.id);
END;

-- Before the link cascades away, remove current status coverage only.
CREATE TRIGGER pane_booking_erase BEFORE DELETE ON pane_messages
BEGIN
  UPDATE pane_device_inquiries SET tracked=tracked-1, booked=booked-(OLD.status='booked')
  WHERE booking_bucket=(SELECT booking_bucket FROM pane_booking_links WHERE message_id=OLD.id);
END;
