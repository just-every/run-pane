-- People who told the company not to write to them, once for each address. Pane heard it
-- itself, took it from another tool, or read it from the company's mail relay. Hash is the
-- SHA-256 of the address in its one spelling. An erased person keeps only that: a stop then
-- still holds, and one that comes later does not bring the address back. Source 'erased' is
-- such a mark without any stop. Told names the relay that has heard of the stop.
CREATE TABLE pane_stops(
 seq INTEGER NOT NULL UNIQUE, id TEXT NOT NULL UNIQUE, hash TEXT PRIMARY KEY,
 email TEXT, at TEXT NOT NULL, said_to TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('pane','taken','relay','erased')), told TEXT
);
