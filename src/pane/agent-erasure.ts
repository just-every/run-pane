import { agentErasureStatements, operatorPolicyRefs, type AgentArtifactMap, type Tombstone } from '../modules/agent-door/index.ts'

import { invalidateTransfersStatements, redactionStatements } from '@runeditrun/rer/internal/modules/portability/journal.mjs'
import { attributedDecisions, attributedEvent } from './agent-attribution'

const linked = (column: string) => `(${column}) IN (${attributedDecisions})`
const match = (sql: string) => ({ sql, params: ['ids'] })
const map: AgentArtifactMap = { artifacts: [
  { table: 'agent_door_retired_refs', columns: ['digest', 'marker'], unrelated: 'Suppression digests and erasure markers.' },
  { table: 'agent_door_relay', columns: ['sequence', 'decision_id', 'business'], unrelated: 'Decision and installation Business identifiers. Relayed projections use the current audit row.' },
  { table: 'agent_door_state', columns: ['id', 'envelope', 'local_document', 'local_revision', 'local_paused', 'decision_lock', 'decision_until'], retire: { refs: 'policyRefs' } },
  { table: 'agent_door_agents', columns: ['id', 'name', 'specialist', 'sponsor', 'sponsor_name', 'revoked', 'window', 'requests', 'tombstone'], match: match('sponsor IN (SELECT value FROM json_each(?1))') },
  { table: 'agent_door_calls', columns: ['agent', 'key', 'digest', 'decision_id', 'created_at', 'state', 'outcome', 'expires_at'], match: match(linked('decision_id')) },
  { table: 'agent_door_audit', columns: ['sequence', 'id', 'at', 'agent', 'classes', 'row', 'evidence'],
    match: match(`${linked('agent_door_audit.id')} OR ${linked("json_extract(agent_door_audit.row,'$.decision_id')")} OR ${linked("json_extract(agent_door_audit.row,'$.replay_of')")}`) },
  { table: 'agent_door_approvals', columns: ['id', 'state', 'saved', 'approvals', 'result', 'version'], match: match(linked("json_extract(saved,'$.decision_id')")) },
  { table: 'agent_door_reviews', columns: ['id', 'state', 'saved', 'marked_by', 'marked_at'], match: match(linked("json_extract(saved,'$.decision_id')")) },
  { table: 'agent_door_events', columns: ['sequence', 'id', 'uri', 'event'], match: match(`${attributedEvent('agent_door_events.event')} OR ${linked("json_extract(agent_door_events.event,'$.decision_id')")}`) },
  { table: 'agent_door_usage', columns: ['decision_id', 'at', 'seed', 'specialist', 'agent', 'classes'], match: match(linked('decision_id')) },
  { table: 'agent_door_replay_aliases', columns: ['agent', 'alias', 'call_id', 'tombstone'], unrelated: 'Installation-private replay aliases excluded from archives.' },
] }

// Both public native routes append this plan to their existing guarded batch.
export async function personAttributionErasure(db: D1Database, operatorIds: string[], secret: string, at: string) {
  const checkpoint = () => redactionStatements(db)
  const tombstone: Tombstone = { erasure_id: crypto.randomUUID(), at }
  const policyRefs = [...new Set((await Promise.all(operatorIds.map(id => operatorPolicyRefs(db, id)))).flat())]
  const statements = operatorIds.length
    ? await agentErasureStatements({
      db, map, subject: { ids: JSON.stringify(operatorIds), policyRefs: JSON.stringify(policyRefs) }, secret, tombstone, checkpoint,
    })
    : await checkpoint()
  return [...statements, ...await invalidateTransfersStatements(db)]
}
