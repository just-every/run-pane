-- The audience and member-area register is separate from staff identities.
CREATE TABLE pane_site_people (
 id TEXT PRIMARY KEY,
 source_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('subscribed','unsubscribed','cleaned','members')),
 email TEXT NOT NULL,
 fields TEXT NOT NULL,
 areas TEXT NOT NULL
);
CREATE UNIQUE INDEX pane_site_people_active ON pane_site_people(source_id,kind,email)
 WHERE kind IN ('subscribed','members');
CREATE INDEX pane_site_people_email ON pane_site_people(email,kind);
CREATE INDEX pane_site_people_list ON pane_site_people(source_id,kind,id);
CREATE TABLE pane_erased_site_people (id TEXT PRIMARY KEY);
CREATE VIEW pane_recipients AS
 SELECT p.* FROM pane_site_people p WHERE p.kind='subscribed'
 AND NOT EXISTS (SELECT 1 FROM pane_site_people r WHERE r.email=p.email AND r.kind IN ('cleaned','unsubscribed'));

-- Sign-in is requested by a returning member. Only keyed digests are stored.
CREATE TABLE pane_member_proofs (
 digest TEXT PRIMARY KEY,
 email TEXT NOT NULL,
 purpose TEXT NOT NULL CHECK(purpose IN ('code','session')),
 expires INTEGER NOT NULL
);
CREATE INDEX pane_member_proofs_expiry ON pane_member_proofs(expires);
