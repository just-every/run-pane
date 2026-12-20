-- Keep the 0044 page publisher view unchanged, including on Worker rollback.
CREATE VIEW pane_post_writers AS
 SELECT o.id,o.display_name,o.version,o.role FROM oa_operators o
 WHERE o.status='active' AND NOT EXISTS(SELECT 1 FROM pane_anonymized_people a WHERE a.id=o.id)
 AND (o.role IN ('owner','admin') OR (o.role='member' AND EXISTS(
   SELECT 1 FROM pane_roles r,json_each(r.roles) j WHERE r.operator_id=o.id AND j.value='author')));

CREATE VIEW pane_current_publishers AS
 SELECT * FROM pane_active_publishers
 UNION ALL
 SELECT t.id,t.operator_id,t.publication,NULL,NULL,t.expires_at,0
 FROM pane_api_tokens t
 JOIN pane_post_writers w ON w.id=t.operator_id AND w.version=t.operator_version
 JOIN pane_publishing_people issuer ON issuer.id=t.issued_by AND issuer.role='owner' AND issuer.version=t.issuer_version
 JOIN pane_agent_control c ON c.id=1 AND c.stopped=0
 WHERE t.publication IS NOT NULL AND t.revoked_at IS NULL
 AND (t.expires_at=0 OR t.expires_at>unixepoch('subsec')*1000)
 AND EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value='posts:write')
 AND NOT EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value LIKE 'site:%');

-- Loss of the required role permanently revokes only the affected grants.
-- Keep this protection installed even while running the previous Worker.
DROP TRIGGER pane_publisher_role_change;
CREATE TRIGGER pane_publisher_role_change AFTER UPDATE OF roles ON pane_roles BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000
 WHERE operator_id=NEW.operator_id AND publication IS NOT NULL AND revoked_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM json_each(NEW.roles) WHERE value=
   CASE WHEN EXISTS(SELECT 1 FROM json_each(pane_api_tokens.scopes) WHERE value='posts:write')
   THEN 'author' ELSE 'editor' END);
END;

-- Installation-local receipts bind each request and its exact saved copy to
-- one grant. Never retain post text or the caller's request key here.
CREATE TABLE pane_post_writes(
 agent TEXT NOT NULL REFERENCES pane_api_tokens(id) ON DELETE CASCADE,
 request TEXT NOT NULL, fingerprint TEXT NOT NULL, post_id TEXT NOT NULL, copy_hash TEXT NOT NULL,
 revision TEXT NOT NULL, version INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('draft','review')),
 PRIMARY KEY(agent,request)
);
CREATE INDEX pane_post_owner ON pane_post_writes(agent,post_id,version DESC);
