import { agentErasureStatements, operatorPolicyRefs, type AgentArtifactMap, type Tombstone } from '../modules/agent-door/index.ts'

// Pane's MCP tools accept no record input and retain no enquiry payloads.
// Select decisions by the native sponsor and linked decision id.
const decisions = "SELECT id FROM agent_door_audit WHERE json_extract(row,'$.sponsor.id')=?1"
const linked = (column: string) => `(${column}) IN (${decisions})`
const match = (sql: string) => ({ sql, params: ['id'] })
const map: AgentArtifactMap = { artifacts: [
  { table: 'agent_door_retired_refs', columns: ['digest', 'marker'], unrelated: 'Suppression digests and erasure markers.' },
  { table: 'agent_door_relay', columns: ['sequence', 'decision_id', 'business'], unrelated: 'Decision and installation Business identifiers. Relayed projections use the current audit row.' },
  { table: 'agent_door_state', columns: ['id', 'envelope', 'local_document', 'local_revision', 'local_paused', 'decision_lock', 'decision_until'], retire: { refs: 'policyRefs' } },
  { table: 'agent_door_agents', columns: ['id', 'name', 'specialist', 'sponsor', 'sponsor_name', 'revoked', 'window', 'requests', 'tombstone'], match: match('sponsor=?1') },
  { table: 'agent_door_calls', columns: ['agent', 'key', 'digest', 'decision_id', 'created_at', 'state', 'outcome', 'expires_at'], match: match(linked('decision_id')) },
  { table: 'agent_door_audit', columns: ['sequence', 'id', 'at', 'agent', 'classes', 'row', 'evidence'],
    match: match(`json_extract(row,'$.sponsor.id')=?1 OR ${linked("json_extract(row,'$.decision_id')")} OR ${linked("json_extract(row,'$.replay_of')")}`) },
  { table: 'agent_door_approvals', columns: ['id', 'state', 'saved', 'approvals', 'result', 'version'], match: match(linked("json_extract(saved,'$.decision_id')")) },
  { table: 'agent_door_reviews', columns: ['id', 'state', 'saved', 'marked_by', 'marked_at'], match: match(linked("json_extract(saved,'$.decision_id')")) },
  { table: 'agent_door_events', columns: ['sequence', 'id', 'uri', 'event'], match: match(linked("json_extract(event,'$.decision_id')")) },
  { table: 'agent_door_usage', columns: ['decision_id', 'at', 'seed', 'specialist', 'agent', 'classes'], match: match(linked('decision_id')) },
  { table: 'agent_door_replay_aliases', columns: ['agent', 'alias', 'call_id', 'tombstone'], unrelated: 'Installation-private replay aliases excluded from archives.' },
] }

export async function eraseAgentEvidence(db: D1Database, id: string, secret: string, tombstone: Tombstone) {
  const policyRefs = JSON.stringify(await operatorPolicyRefs(db, id))
  // Pane's enclosing native erasure batch already records the archive checkpoint.
  return agentErasureStatements({ db, map, subject: { id, policyRefs }, secret, tombstone, checkpoint: async () => [] })
}
