import { tokenAuthority } from './api-tokens'
import { agentErasure } from './agent-door/erasure'
import { forgetRecipient } from './form-notices'
import { wireDatabase } from '@runeditrun/rer/internal/modules/d1-transport/index.mjs'
import { erasureStatements,invalidateTransfersStatements } from '@runeditrun/rer/internal/modules/portability/journal.mjs'
const recorders = new WeakMap<object, () => D1Database>()
/** The same attribution for writing down what an authorized call already did.
 * Stop, expiry or revocation during the call cannot unsend it, so its result is kept. */
export const recording = (db: D1Database) => recorders.get(db)?.() ?? db
/** Request-local attribution is installed and removed inside each D1 transaction.
 * Triggers therefore record the successful change atomically, without modifying
 * Base copies or allowing concurrent requests to borrow another actor. */
export function auditedDatabase(db: D1Database, actor: string | null, action: string, principal?: import('./api-tokens').ApiIdentity | null): D1Database {
 const originals = new WeakMap<object, D1PreparedStatement>()
 const transact = async (statements: D1PreparedStatement[]) => {
  const results = await db.batch<Record<string, unknown>>([
   principal?.tokenId ? db.prepare(`INSERT INTO pane_audit_context(id,actor,action,agent,valid)
    SELECT 1,?,?,?,EXISTS(SELECT 1 FROM pane_api_tokens t JOIN oa_operators o ON o.id=t.operator_id
     JOIN pane_agent_control c ON c.stopped=0 AND c.generation=?
     WHERE t.id=? AND t.operator_id=? AND o.version=t.operator_version AND o.status='active' AND t.revoked_at IS NULL
     AND ${tokenAuthority}
     AND NOT EXISTS(SELECT 1 FROM pane_anonymized_people WHERE id=o.id))`)
    .bind(actor,action,principal.tokenId,principal.generation,principal.tokenId,actor,Date.now())
    : db.prepare('INSERT INTO pane_audit_context(id,actor,action) VALUES(1,?,?)').bind(actor,action),
   ...(principal?.fence?[principal.fence]:[]),
   ...statements.map(s=>originals.get(s)??s),
   db.prepare('DELETE FROM pane_audit_context WHERE id=1'),
  ])
  return results.slice(principal?.fence?2:1,-1)
 }
 const wrap = (statement: D1PreparedStatement, sql: string): D1PreparedStatement => {
  const mutation = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)
  const proxy = new Proxy(statement, {get(target,key) {
   if(key==='bind')return (...values: unknown[])=>wrap(target.bind(...values),sql)
   if(mutation && ['run','all','first','raw'].includes(String(key)))return async (option?: string | {columnNames?: boolean})=>{
    const [result]=await transact([target])
    if(key==='first')return typeof option==='string' ? result.results[0]?.[option]??null : result.results[0]??null
    if(key==='raw') { const rows=result.results.map(row=>Object.values(row)); return typeof option==='object'&&option.columnNames ? [Object.keys(result.results[0]??{}),...rows] : rows }
    return result
   }
   const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value
  }})
  originals.set(proxy,statement);return proxy
 }
 const audited = new Proxy(db,{get(target,key){
  if(key==='prepare')return (sql:string)=>wrap(target.prepare(sql),sql)
  if(key==='batch')return transact
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value
 }})
 if(principal?.tokenId)recorders.set(audited,()=>auditedDatabase(db,actor,action))
 return audited
}
export type Activity = {sequence:number;action:string;subject:string;created_at:string;actor:string;agent:string|null;details?:string|null}
export async function activity(db:D1Database) {
 return (await db.prepare(`SELECT a.sequence,a.action,a.subject,a.created_at,a.agent,a.details,
  CASE WHEN a.actor IS NULL THEN 'Former person or system' ELSE COALESCE(o.display_name,'Former person') END AS actor
  FROM pane_activity a LEFT JOIN oa_operators o ON o.id=a.actor ORDER BY a.sequence`).all<Activity>()).results
}
/** Erase an inactive/non-owner person's identifying account data and history attribution.
 * Native last-owner protection and the shared old-archive erasure checkpoint remain intact. */
export async function erasePerson(db:D1Database,id:string,confirm:unknown,secret:string) {
 if(confirm!=='erase-person')throw Error('Explicit erase-person confirmation required.')
 const person=await db.prepare("SELECT id,email FROM oa_operators WHERE id=? AND role!='owner'").bind(id).first<{id:string;email:string}>()
 if(!person)throw Error('Choose a non-owner person.')
 const wire=wireDatabase(db)
 await db.batch([
  ...await erasureStatements(wire,'rer_portability_state',{id:1}),...await invalidateTransfersStatements(wire),
  db.prepare(`UPDATE pane_audit_context SET valid=CASE WHEN EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND role!='owner')
   AND EXISTS(SELECT 1 FROM oa_operators WHERE id=pane_audit_context.actor AND role='owner' AND status='active') THEN 1 ELSE 0 END WHERE id=1`).bind(id),
  db.prepare('INSERT OR IGNORE INTO pane_anonymized_people(id) VALUES(?)').bind(id),
  db.prepare('UPDATE pane_activity SET actor=NULL,agent=NULL WHERE actor=? OR agent IN (SELECT id FROM pane_api_tokens WHERE operator_id=?)').bind(id,id),
  db.prepare("UPDATE pane_activity SET subject='erased-person' WHERE subject=?").bind('person:'+id),
  forgetRecipient(db,person.email),
  db.prepare("UPDATE oa_operators SET email=?,display_name='Former person',status='inactive' WHERE id=? AND role!='owner'").bind(id+'@erased.invalid',id),
  // What they answered on a post stays, without their address.
  db.prepare('UPDATE pane_comments SET email=? WHERE actor=?').bind(id+'@erased.invalid',id),
  db.prepare('UPDATE pane_api_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id=?').bind(Date.now(),id),
  // Rows of other people keep the placeholder's id in changed_by, as revisions do in actor.
  db.prepare('DELETE FROM pane_roles WHERE operator_id=?').bind(id),
  db.prepare('DELETE FROM oa_external_identities WHERE operator_id=?').bind(id),
  db.prepare('UPDATE oa_sessions SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id=?').bind(Date.now(),id),
  db.prepare('UPDATE oa_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id=? OR issuer_id=?').bind(Date.now(),id,id),
  ...await agentErasure(db,secret,[],[id]),
 ])
 return {erased:true}
}
