// Use native operator ids and recorded attribution fields. Policy references
// describe who could act and are retired separately by Base.
const people = 'SELECT value FROM json_each(?1)'
const person = (value: string) => `coalesce((${value}) IN (${people}),0)`
const member = (array: string, field = 'value') =>
  `EXISTS (SELECT 1 FROM json_each(${array}) AS mark WHERE ${person(field)})`
const jsonPerson = (column: string, path: string) => person(`json_extract(${column},'${path}')`)

const auditSponsor = jsonPerson('a.row', '$.sponsor.id')
const auditApprover = member("json_extract(a.row,'$.approval.by')")
const auditReviewer = jsonPerson('a.row', '$.review.by')
const audit = `${auditSponsor} OR ${auditApprover} OR ${auditReviewer}`
const receiptSponsor = (column: string) => jsonPerson(column, '$.receipt.prepared_by.for.id')
const receiptApprover = (column: string) => member(`json_extract(${column},'$.receipt.approved_by')`)
const approvalSponsor = `${jsonPerson('p.saved', '$.principal.person.id')} OR ${receiptSponsor('p.result')}`
const approvalActor = `${member('p.approvals', "json_extract(mark.value,'$.person')")} OR ${receiptApprover('p.result')}`
const approval = `${approvalSponsor} OR ${approvalActor}`
const review = `${jsonPerson('r.saved', '$.principal.person.id')} OR ${person('r.marked_by')}`
const event = `${jsonPerson('e.event', '$.actor.person.id')} OR ${jsonPerson('e.event', '$.actor.for.id')}`

// Resolve the decision and its execution/replay links even if the subject
// acted on another sponsor's request or only appears in its receipt/event.
export const attributedDecisions = `
  WITH attributed(id) AS (
    SELECT a.id FROM agent_door_audit a WHERE ${audit}
    UNION SELECT refs.value FROM agent_door_approvals p
      CROSS JOIN json_each(json_array(json_extract(p.saved,'$.decision_id'),json_extract(p.result,'$.execution_id'))) refs
      WHERE ${approval}
    UNION SELECT json_extract(r.saved,'$.decision_id') FROM agent_door_reviews r WHERE ${review}
    UNION SELECT c.decision_id FROM agent_door_calls c WHERE ${receiptSponsor('c.outcome')} OR ${receiptApprover('c.outcome')}
    UNION SELECT json_extract(e.event,'$.decision_id') FROM agent_door_events e WHERE ${event}
  )
  SELECT id FROM attributed WHERE id IS NOT NULL
  UNION SELECT json_extract(a.row,'$.decision_id') FROM agent_door_audit a WHERE a.id IN (SELECT id FROM attributed)
  UNION SELECT json_extract(a.row,'$.replay_of') FROM agent_door_audit a WHERE a.id IN (SELECT id FROM attributed)
`

export const attributedEvent = (column: string) =>
  `${jsonPerson(column, '$.actor.person.id')} OR ${jsonPerson(column, '$.actor.for.id')}`

// Allowlist the portable attribution fields. Saved payloads, replay keys,
// policy envelopes, consent identifiers and credential material stay private.
export async function exportAgentAttribution(db: D1Database, operatorIds: string[]) {
  const ids = JSON.stringify(operatorIds)
  const [agents, decisions, approvals, reviews, events] = await db.batch([
    db.prepare(`SELECT id, revoked FROM agent_door_agents WHERE ${person('sponsor')} ORDER BY id`).bind(ids),
    db.prepare(`SELECT a.id, a.at, json_extract(a.row,'$.tool') AS tool, json_extract(a.row,'$.outcome') AS outcome,
      json_extract(a.row,'$.decision') AS disposition, json_extract(a.row,'$.decision_id') AS decision_id,
      ${auditSponsor} AS sponsored, ${auditApprover} AS approved, ${auditReviewer} AS reviewed
      FROM agent_door_audit a WHERE a.id IN (${attributedDecisions}) ORDER BY a.sequence`).bind(ids),
    db.prepare(`SELECT p.id, p.state, json_extract(p.saved,'$.decision_id') AS decision_id,
      (${approvalSponsor}) AS sponsored, (${approvalActor}) AS approved
      FROM agent_door_approvals p WHERE ${approval} ORDER BY p.rowid`).bind(ids),
    db.prepare(`SELECT r.id, r.state, r.marked_at, json_extract(r.saved,'$.decision_id') AS decision_id,
      ${jsonPerson('r.saved', '$.principal.person.id')} AS sponsored, ${person('r.marked_by')} AS reviewed
      FROM agent_door_reviews r WHERE ${review} ORDER BY r.rowid`).bind(ids),
    db.prepare(`SELECT e.id, json_extract(e.event,'$.at') AS at, json_extract(e.event,'$.type') AS type,
      json_extract(e.event,'$.decision_id') AS decision_id FROM agent_door_events e WHERE ${event} ORDER BY e.sequence`).bind(ids),
  ])
  return { agents: agents.results, decisions: decisions.results, approvals: approvals.results, reviews: reviews.results, events: events.results }
}
