import { operatorAuth, type Bindings } from '../auth.server'
import { placeRoutes } from './places/routes'
import { stopRoutes } from './stops/routes'
export const tokenScopes=['status:read','reports:read','analytics:read','pages:read','collections:read','draft:write','imports:write','inquiries:read','inquiries:triage','inquiries:reply','inquiries:send','stops:read','stops:write'] as const
/** Names people, so it needs the inbox role and never goes with changes to the site. */
const personal=(scope:string)=>/^(inquiries|stops):/.test(scope)
export type ApiIdentity={operator:{id:string;displayName:string;role:string;version:number};id?:string;kind?:string;scopes?:string[];tokenId?:string;generation?:number
 /** The person whose approval at the Business door released this exact call. */
 approvedBy?:string
 /** Runs first in every write of this call and ends it once the Business retired the credential. */
 fence?:D1PreparedStatement}
const digest=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('')
// An old integration has no issuer metadata and must keep its original deadline.
// Only a freshly issued grant may explicitly select ongoing access.
export const tokenAuthority=`(t.expires_at>MAX(?,unixepoch('subsec')*1000) OR (t.expires_at=0 AND t.issued_by IS NOT NULL))
 AND (t.issued_by IS NULL OR EXISTS(SELECT 1 FROM oa_operators issuer
  WHERE issuer.id=t.issued_by AND issuer.role='owner' AND issuer.status='active' AND issuer.version=t.issuer_version))
 AND t.id NOT IN (SELECT token FROM pane_closed_door_grants)`
export async function apiIdentity(request:Request,env:Bindings):Promise<ApiIdentity|null>{
 const header=request.headers.get('authorization')
 if(header===null)return operatorAuth(env).getSession(request)
 if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))return null
 const row=await env.DB.prepare(`SELECT t.id,t.scopes,c.generation,o.id AS operatorId,o.display_name,o.role,o.version
  FROM pane_api_tokens t JOIN oa_operators o ON o.id=t.operator_id
  JOIN pane_agent_control c ON c.id=1 AND c.stopped=0
  WHERE t.token_hash=? AND t.revoked_at IS NULL AND ${tokenAuthority}
  AND o.status='active' AND o.version=t.operator_version
  AND NOT EXISTS(SELECT 1 FROM pane_anonymized_people p WHERE p.id=o.id)`)
  .bind(await digest(header.slice(7)),Date.now()).first<{id:string;scopes:string;generation:number;operatorId:string;display_name:string;role:string;version:number}>()
 return row?{operator:{id:row.operatorId,displayName:row.display_name,role:row.role,version:row.version},scopes:JSON.parse(row.scopes),tokenId:row.id,generation:row.generation}:null
}
export async function newCredential(){
 const token=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
 return {id:crypto.randomUUID(),token,hash:await digest(token)}
}
export async function createToken(db:D1Database,actorId:string,input:Record<string,unknown>,check:D1PreparedStatement){
 if(Object.keys(input).some(key=>!['name','scopes','operatorId','days','generation','idempotency'].includes(key)))
  throw Error('Use explicit integration scopes. Publication policy belongs on a publishing grant.')
 if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80)throw Error('Name this agent or integration (up to 80 characters).')
 if(!Array.isArray(input.scopes)||!input.scopes.length||input.scopes.some(s=>!tokenScopes.includes(s)))throw Error('Choose explicit supported scopes.')
 if(input.scopes.some(personal)&&input.scopes.some(s=>s==='draft:write'||s==='imports:write'))
  throw Error('Keep inbox access separate from site changes.')
 if(input.generation!==undefined&&!Number.isSafeInteger(input.generation))throw Error('Reload agent controls.')
 const inbox=input.scopes.some(personal)
 const operatorId=typeof input.operatorId==='string'?input.operatorId:actorId
 const operator=await db.prepare("SELECT id,version FROM oa_operators WHERE id=? AND status='active'").bind(operatorId).first<{id:string;version:number}>()
 if(!operator)throw Error('Choose an active person.')
 const days=input.days===undefined?7:input.days
 if(days!=='until-revoked'&&(typeof days!=='number'||!Number.isInteger(days)||days<1||days>30))throw Error('Choose 1 to 30 days or until-revoked.')
 const {id,token,hash}=await newCredential(),now=Date.now(),expiresAt=days==='until-revoked'?null:now+days*86400000
 const scopes=[...new Set(input.scopes)]
 const [,issued]=await db.batch([check,db.prepare(`INSERT INTO pane_api_tokens(id,name,operator_id,operator_version,token_hash,scopes,created_at,expires_at,issued_by,issuer_version)
   SELECT ?,?,?,?,?,?,?,?,o.id,o.version FROM pane_agent_control c JOIN oa_operators o ON o.id=?
   JOIN oa_operators person ON person.id=? AND person.status='active' AND person.version=?
   WHERE c.id=1 AND c.stopped=0 AND c.generation=COALESCE(?,c.generation)
   AND (?=0 OR person.role IN ('owner','admin') OR EXISTS(
    SELECT 1 FROM pane_roles r,json_each(r.roles) j WHERE r.operator_id=person.id AND j.value='inbox'))`)
  .bind(id,input.name.trim(),operatorId,operator.version,hash,JSON.stringify(scopes),now,expiresAt??0,actorId,operatorId,operator.version,input.generation??null,inbox?1:0),
  db.prepare(`UPDATE pane_activity SET details=? WHERE action='token.create' AND subject='token'||':'||?`)
   .bind(JSON.stringify({classes:['access','security'],decision:'grant',scopes,expiresAt}),id)])
 if(!issued.meta.changes)throw Error('Check Stop, current controls and the assigned role before granting access.')
 return {id,token,expiresAt,scopes}
}
/** The stored token a refused call presents (expired, revoked or its person deactivated).
 * An erased person's tokens stay anonymous. */
async function presentedTokenId(db:D1Database,request:Request){
 const header=request.headers.get('authorization')
 if(header===null||!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))return null
 const row=await db.prepare('SELECT id FROM pane_api_tokens WHERE token_hash=? AND operator_id NOT IN (SELECT id FROM pane_anonymized_people)').bind(await digest(header.slice(7))).first<{id:string}>()
 return row?.id??null
}
export async function recordApi(db:D1Database,identity:ApiIdentity|null,request:Request,status:number){
 const known=['','prepare','autosave','publish','draft-discard','publication-revoke','rollback','review','messages/update','messages/reply','messages/erase','people/erase','import/dry-run','import/apply','import/undo','import/files','import/place-files','import/crawl-challenge','import/crawl','activity','activity/export','submissions/export','tokens','tokens/create','tokens/revoke','pages','collections','roles','roles/set','roles/invite']
 known.push(...['/collections/template','/collections/schema','/collections/items/save','/collections/body','/collections/items/publish','/collections/starters','/content/trash','/content/history','/content/delete','/content/restore'].map(path=>path.slice(1)),'posts','posts/publish','posts/schedule','blogs/save',...['/posts/save','/posts/submit','/ai/propose','/ai/decide','/ai/undo','/ai/history'].map(path=>path.slice(1)))
 const path=new URL(request.url).pathname,method=request.method
 known.push('date-copy','dates','dates/cancel','publishers/date-approve','publishers/date-deny','publishers/date-cancel','schedules','schedules/cancel','publishers/schedule-approve','publishers/schedule-deny','publishers/schedule-cancel','analytics','inquiries','inquiries/triage','inquiries/reply','inquiries/send','messages/send','form-notices','sales-tool','sales-tool/disconnect','sales-tool/send','library','outcomes','verify','preview','publishers',...['create','approve','deny','revoke','stop','resume'].map(verb=>'publishers/'+verb))
 const route=path==='/api/pane'?'':path.slice('/api/pane/'.length)
 const actor=identity?.operator.id??null,agent=identity?.tokenId??await presentedTokenId(db,request)
 // A caller with neither a session nor a stored token has nothing to attribute, so it never grows the log.
 if(!actor&&!agent)return
 known.push(...placeRoutes,...stopRoutes)
 const classes=route==='places/events/save'?['external','live']:route==='places/joining-link'?['live']:route==='inquiries'||stopRoutes.includes(route)||placeRoutes.includes(route)&&!['places/events','places/messages/send'].includes(route)?['standard','sensitive']:['inquiries/reply','inquiries/send','places/messages/send'].includes(route)?['external','sensitive']:route==='dates'&&method==='POST'?['external','live']:
  route==='dates/cancel'?['live']:['standard']
 const details=agent&&['posts','posts/save','posts/submit','date-copy','dates','dates/cancel','verify','preview',
  'inquiries','inquiries/triage','inquiries/reply','inquiries/send','library','analytics','outcomes',...placeRoutes,...stopRoutes].includes(route)
  ?JSON.stringify({classes,decision:status===202?'pending':status<400?'allowed':'refused'}):null
 await db.prepare(`INSERT INTO pane_activity(actor,action,subject,created_at,agent,details) VALUES(
  CASE WHEN ? IN (SELECT id FROM pane_anonymized_people) THEN NULL ELSE ? END,?,?,?,
  (SELECT id FROM pane_api_tokens WHERE id=? AND operator_id NOT IN (SELECT id FROM pane_anonymized_people)),?)`)
  .bind(actor,actor,'api.'+(method==='GET'?'GET':method==='POST'?'POST':'OTHER')+'.'+status,'api:'+(known.includes(route)?route||'status':'unknown'),new Date().toISOString(),agent,details).run()
}
