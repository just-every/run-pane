-- An owner's own agent brings a key made on /agents/keys and needs no Business.
-- Its grant is open while that key is, and Pause closes it like every other.
-- What a grant through a Business needs stays exactly as it was.
DROP VIEW pane_closed_door_grants;
CREATE VIEW pane_closed_door_grants AS
 WITH paired AS (SELECT COALESCE(json_extract(d.envelope,'$.paused'),0) AS paused,d.local_paused
   FROM bs_settings b JOIN agent_door_state d ON d.id=1
   WHERE b.singleton=1 AND b.stopped=0
   AND json_extract(b.document,'$.iss')=json_extract(d.envelope,'$.iss')
   AND json_extract(b.document,'$.aud')=json_extract(d.envelope,'$.aud')
   AND json_extract(b.document,'$.sub')=json_extract(d.envelope,'$.sub')
   AND json_extract(b.document,'$.business')=json_extract(d.envelope,'$.business'))
 SELECT g.token FROM pane_door_grants g
 WHERE EXISTS(SELECT 1 FROM agent_door_agents a WHERE a.id=g.agent AND a.revoked!=0)
 OR CASE WHEN g.agent GLOB 'own:*' THEN
   EXISTS(SELECT 1 FROM agent_door_state WHERE id=1 AND local_paused!=0)
   OR EXISTS(SELECT 1 FROM paired WHERE paused)
   OR NOT EXISTS(SELECT 1 FROM agent_door_installer_grants k WHERE k.agent=g.agent AND k.revoked_at IS NULL AND k.expires_at>unixepoch('subsec')*1000)
  ELSE NOT EXISTS(SELECT 1 FROM paired WHERE local_paused=0 AND NOT paused) END;

-- pane.outside.list looks every few minutes, so it starts at a time and not at the whole inbox.
CREATE INDEX pane_messages_arrived ON pane_messages(created_at);
CREATE INDEX pane_place_history_at ON pane_place_history(at);
CREATE INDEX pane_places_email ON pane_places(lower(email));
