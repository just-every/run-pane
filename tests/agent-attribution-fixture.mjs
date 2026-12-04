import { randomUUID } from 'node:crypto'

// Durable Base records from earlier agent activity. The native routes under
// test use current sessions, while the marks retain a person's past capacity.
export async function agentAttributionFixture(db, subject, peer) {
  const at = new Date().toISOString()
  const replayKey = randomUUID()
  const consentId = randomUUID()
  const trace = randomUUID()
  const agent = { id: randomUUID(), name: 'Synthetic steward' }
  const decisions = {
    sponsored: randomUUID(), approved: randomUUID(), reviewed: randomUUID(),
    execution: randomUUID(), eventOnly: randomUUID(), unrelated: randomUUID(),
  }
  const native = person => ({ id: person.id, name: person.name, email: person.email })
  const audit = (id, sponsor, extra = {}) => db.prepare(
    'INSERT INTO agent_door_audit(id,at,agent,classes,row) VALUES(?,?,?,\'["standard"]\',?)',
  ).bind(id, at, agent.id, JSON.stringify({
    id, at, door: 'mcp', agent, sponsor: native(sponsor), tool: 'pane.pages.list',
    decision: 'autonomous', outcome: 'done', consent: consentId, trace, ...extra,
  }))
  const approval = randomUUID(), review = randomUUID(), event = randomUUID()
  const receipt = { approved_by: [subject.id], prepared_by: { agent, for: native(peer) } }
  const saved = decision_id => JSON.stringify({ decision_id, tool: 'pane.pages.list', principal: { person: native(peer), agent } })
  await db.batch([
    audit(decisions.sponsored, subject),
    audit(decisions.approved, peer),
    audit(decisions.reviewed, peer),
    audit(decisions.eventOnly, peer),
    audit(decisions.execution, peer, { decision_id: decisions.approved, approval: { id: approval, by: [subject.id] } }),
    audit(decisions.unrelated, peer),
    db.prepare('INSERT INTO agent_door_agents(id,name,sponsor,sponsor_name) VALUES(?,?,?,?)').bind(randomUUID(), agent.name, subject.id, subject.name),
    db.prepare('INSERT INTO agent_door_approvals(id,state,saved,approvals,result) VALUES(?,?,?,?,?)').bind(
      approval, 'executed', saved(decisions.approved), JSON.stringify([{ ref: 'role:owner', person: subject.id, name: subject.name, at }]),
      JSON.stringify({ receipt, execution_id: decisions.execution }),
    ),
    db.prepare('INSERT INTO agent_door_reviews(id,state,saved,marked_by,marked_at) VALUES(?,?,?,?,?)').bind(
      review, 'flagged', saved(decisions.reviewed), subject.id, at,
    ),
    db.prepare('INSERT INTO agent_door_calls(agent,key,digest,decision_id,created_at,state,outcome,expires_at) VALUES(?,?,?,?,?,?,?,?)').bind(
      agent.id, replayKey, 'synthetic-digest', decisions.approved, Date.now(), 'done', JSON.stringify({ receipt }), Date.now() + 60000,
    ),
    db.prepare('INSERT INTO agent_door_events(id,uri,event) VALUES(?,?,?)').bind(event, '/agents/approvals/'+approval, JSON.stringify({
      id: event, at, type: 'approval.decided', decision_id: decisions.eventOnly, actor: { kind: 'person', person: native(subject) },
    })),
  ])
  return { decisions, approval, review, event, privateValues: [replayKey, consentId, trace, 'synthetic-digest'] }
}
