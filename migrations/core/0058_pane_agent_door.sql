-- An agent connected through the company's Business works with ordinary Pane
-- grants. Each names the person it acts for and the exact permissions of its
-- consent. No credential for one ever leaves the installation.
CREATE TABLE pane_door_grants(
 token TEXT PRIMARY KEY REFERENCES pane_api_tokens(id) ON DELETE CASCADE,
 agent TEXT NOT NULL, consent TEXT NOT NULL, kind TEXT NOT NULL
);
CREATE INDEX pane_door_grant ON pane_door_grants(agent,consent,kind);

-- Read inside every grant's own commit and scheduled run. Pause closes a grant
-- for as long as it lasts, like a missing or different Business.
CREATE VIEW pane_closed_door_grants AS
 SELECT g.token FROM pane_door_grants g
 WHERE NOT EXISTS(SELECT 1 FROM bs_settings b JOIN agent_door_state d ON d.id=1
   WHERE b.singleton=1 AND b.stopped=0 AND d.local_paused=0 AND NOT COALESCE(json_extract(d.envelope,'$.paused'),0)
   AND json_extract(b.document,'$.iss')=json_extract(d.envelope,'$.iss')
   AND json_extract(b.document,'$.aud')=json_extract(d.envelope,'$.aud')
   AND json_extract(b.document,'$.sub')=json_extract(d.envelope,'$.sub')
   AND json_extract(b.document,'$.business')=json_extract(d.envelope,'$.business'))
 OR EXISTS(SELECT 1 FROM agent_door_agents a WHERE a.id=g.agent AND a.revoked!=0);

-- Withdrawal and Stop end a grant for good and cancel what it had scheduled.
CREATE TRIGGER pane_door_withdrawn AFTER UPDATE OF envelope ON agent_door_state BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000 WHERE revoked_at IS NULL AND id IN (
  SELECT token FROM pane_door_grants
  WHERE agent IN (SELECT value FROM json_each(NEW.envelope,'$.revoked.agents'))
  OR consent IN (SELECT value FROM json_each(NEW.envelope,'$.revoked.consents')));
END;
CREATE TRIGGER pane_door_agent_withdrawn AFTER UPDATE OF revoked ON agent_door_agents WHEN NEW.revoked!=0 BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000
 WHERE revoked_at IS NULL AND id IN (SELECT token FROM pane_door_grants WHERE agent=NEW.id);
END;
-- Forget the link as well: a company that connects again starts with new grants.
CREATE TRIGGER pane_door_stopped AFTER UPDATE OF stopped,document ON bs_settings
WHEN NEW.stopped=1 OR json_extract(NEW.document,'$.business') IS NOT json_extract(OLD.document,'$.business') BEGIN
 UPDATE pane_api_tokens SET revoked_at=unixepoch('subsec')*1000
 WHERE revoked_at IS NULL AND id IN (SELECT token FROM pane_door_grants);
 DELETE FROM pane_door_grants;
END;

DROP VIEW pane_current_publishers;
CREATE VIEW pane_current_publishers AS
 SELECT * FROM pane_active_publishers WHERE id NOT IN (SELECT token FROM pane_closed_door_grants)
 UNION ALL
 SELECT t.id,t.operator_id,t.publication,NULL,NULL,t.expires_at,0
 FROM pane_api_tokens t
 JOIN pane_post_writers w ON w.id=t.operator_id AND w.version=t.operator_version
 JOIN pane_publishing_people issuer ON issuer.id=t.issued_by AND issuer.role='owner' AND issuer.version=t.issuer_version
 JOIN pane_agent_control c ON c.id=1 AND c.stopped=0
 WHERE t.publication IS NOT NULL AND t.revoked_at IS NULL
 AND (t.expires_at=0 OR t.expires_at>unixepoch('subsec')*1000)
 AND t.id NOT IN (SELECT token FROM pane_closed_door_grants)
 AND EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value='posts:write')
 AND NOT EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value LIKE 'site:%');

CREATE TRIGGER pane_door_erasure AFTER INSERT ON pane_anonymized_people BEGIN
 DELETE FROM pane_door_grants WHERE token IN (SELECT id FROM pane_api_tokens WHERE operator_id=NEW.id);
END;
