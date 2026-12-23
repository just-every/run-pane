import {stopAddress} from '../stops/company-stops'
import {agentErasureStatements,operatorPolicyRefs,type AgentArtifactMap} from '../../modules/agent-door/index.ts'

// The Business door keeps its own record of calls, approvals and reviews. Pane's
// ids are unguessable, so a row that names an erased inquiry or person is theirs.
const names=(...columns:string[])=>'EXISTS(SELECT 1 FROM json_each(?1) erased WHERE '+columns.map(column=>`instr(${column},erased.value)>0`).join(' OR ')+')'
const decision="json_extract(saved,'$.decision_id')"
const decisions=`SELECT decision_id FROM agent_door_calls WHERE ${names('key','outcome')}
 UNION SELECT ${decision} FROM agent_door_approvals WHERE ${names('saved','approvals','result')}
 UNION SELECT ${decision} FROM agent_door_reviews WHERE ${names('saved','marked_by')}
 UNION SELECT id FROM agent_door_audit WHERE ${names('row','evidence')}`
const match=(sql:string)=>({sql,params:['ids']})
export const agentArtifacts:AgentArtifactMap={artifacts:[
 {table:'agent_door_calls',columns:['agent','key','digest','decision_id','created_at','state','outcome','expires_at'],match:match(`decision_id IN (${decisions})`)},
 {table:'agent_door_audit',columns:['sequence','id','at','agent','classes','row','evidence'],match:match(`rowid IN (WITH selected(id) AS MATERIALIZED (${decisions})
  SELECT rowid FROM agent_door_audit WHERE id IN (SELECT id FROM selected) OR json_extract(row,'$.decision_id') IN (SELECT id FROM selected) OR json_extract(row,'$.replay_of') IN (SELECT id FROM selected))`)},
 {table:'agent_door_approvals',columns:['id','state','saved','approvals','result','version'],match:match(`${decision} IN (${decisions})`)},
 {table:'agent_door_reviews',columns:['id','state','saved','marked_by','marked_at','version'],match:match(`${decision} IN (${decisions})`)},
 {table:'agent_door_events',columns:['sequence','id','uri','event'],match:match(`${names('uri','event')} OR json_extract(event,'$.decision_id') IN (${decisions})`)},
 {table:'agent_door_usage',columns:['decision_id','at','seed','specialist','agent','classes'],match:match(`decision_id IN (${decisions})`)},
 {table:'agent_door_agents',columns:['id','name','specialist','sponsor','sponsor_name','revoked','window','requests','tombstone'],match:match('sponsor IN (SELECT value FROM json_each(?1))')},
 {table:'agent_door_state',columns:['id','envelope','local_document','local_revision','local_paused','decision_lock','decision_until'],retire:{refs:'policyRefs'}},
 {table:'agent_door_retired_refs',columns:['digest','marker'],unrelated:'Value-free erasure markers.'},
 {table:'agent_door_relay',columns:['sequence','decision_id','business'],unrelated:'Decision ids and the Business id only.'},
 {table:'agent_door_access_revocations',columns:['issuer','origin','business','installation_id','token_id','token_exp'],unrelated:'Retired signed tokens, without a person.'},
 {table:'agent_door_replay_aliases',columns:['agent','alias','call_id','tombstone'],unrelated:'Value-free replay aliases.'},
 {table:'agent_door_standing_approvals',columns:['id','business','installation','owner','native_owner','surface','rule','classes','granted_at','granted_by_approval','revoked_at','revoked_by'],unrelated:'The owner’s lasting yes to a kind of customer mail. It names no customer, and ends with an erased person who gave it.'},
 {table:'agent_door_installer_grants',columns:['id','token_hash','request_jti','kid','agent','agent_name','job','scopes','sponsor','issued_at','expires_at','revoked_at','revoked_by','revoked_person'],unrelated:'The owner’s own agent keys: a digest of each, the name the owner gave the agent and the owner’s id. A key ends when its maker is no longer an active owner.'},
]}

/** For the caller's own erasure batch, which already carries the archive checkpoint. */
export async function agentErasure(db:D1Database,secret:string,messages:string[],operators:string[]=[],person=messages.length>0,about:{email:string;names:string[]}={email:'',names:[]}){
 const policyRefs=(await Promise.all(operators.map(id=>operatorPolicyRefs(db,id)))).flat()
 // Some calls that waited for approval can name a person without Pane's ids: an import, in the words
 // of its export, a search, a person to add to an event, stops, a message to write to its people, and the lists
 // of an event, whose saved result holds names and private pages. The agent can prepare or read each again.
 const unnamed=person?(await db.prepare(`SELECT ${decision} AS id FROM agent_door_approvals WHERE json_extract(saved,'$.tool') IN ('pane.imports.apply','pane.places.add','pane.places.prepare_message','pane.places.export','pane.places.recipients','pane.stops.take')
  OR json_extract(saved,'$.tool')='pane.inquiries.list' AND json_extract(saved,'$.args.find') IS NOT NULL`).all<{id:string}>()).results.map(row=>row.id):[]
 // Any other call can name them in the words an agent wrote: a reason, an answer, a page. Only a full name says who is meant.
 const words=JSON.stringify([about.email,...new Set(about.names.map(name=>name.trim()).filter(name=>/\S\s+\S/.test(name)))].filter(Boolean).map(word=>JSON.stringify(word).slice(1,-1)))
 const written=(await db.prepare(`SELECT ${decision} AS id FROM agent_door_approvals WHERE EXISTS(SELECT 1 FROM json_each(?) word WHERE instr(lower(saved),lower(word.value))>0)`).bind(words).all<{id:string}>()).results.map(row=>row.id)
 // Stops that were read or taken name people by their address alone.
 const addresses=[...new Set([about.email,stopAddress(about.email)??''])].filter(Boolean)
 return agentErasureStatements({db,secret,map:agentArtifacts,subject:{ids:JSON.stringify([...messages,...operators,...unnamed,...written,...addresses]),policyRefs:JSON.stringify([...new Set(policyRefs)])},
  tombstone:{erasure_id:crypto.randomUUID(),at:new Date().toISOString()},checkpoint:async()=>[]})
}
