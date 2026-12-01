-- A one-way completion digest keeps repeated Calendly messages out of the aggregates.
CREATE TABLE pane_booking_receipts (digest TEXT PRIMARY KEY NOT NULL);
