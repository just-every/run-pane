import {dateScopes,selectedCopy} from './date-targets'
import {cleanSlug} from './pages'
import {newCredential} from './api-tokens'
import {onlyFields,PublishingError,written} from './publisher-content'

export type OwnerProof={actor:string;session:string}
export type Policy='review'|'autonomous'
export type Action='publish'|'rollback'

// Repeat the session check in the same audited batch as the decision. In
// particular a queued approval cannot outlive sign-out or an ownership change.
export function ownerCheck(db:D1Database,owner:OwnerProof){
 return db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(
   SELECT 1 FROM oa_sessions s JOIN oa_operators o ON o.id=s.operator_id
   WHERE o.id=? AND o.role='owner' AND o.status='active' AND o.version=s.operator_version
   AND s.id=? AND s.kind NOT IN ('dev','review') AND s.revoked_at IS NULL
   AND s.expires_at>MAX(?,unixepoch('subsec')*1000)
   AND (s.kind!='oidc' OR EXISTS(SELECT 1 FROM oa_provider_sessions p JOIN oa_auth_settings a
    ON a.singleton=1 AND a.idp_sign_in=1 AND a.generation=p.generation WHERE p.session_id=s.id))
  ) WHERE id=1`).bind(owner.actor,owner.session,Date.now())
}

export async function publishingControls(db:D1Database){
 const [control,people,grants,requests,integrations,operators,schedules,dates,writers,blogs]=await db.batch([
  db.prepare('SELECT stopped,generation FROM pane_agent_control WHERE id=1'),
  db.prepare('SELECT id,display_name,role FROM pane_publishing_people ORDER BY display_name'),
  db.prepare(`SELECT t.id,t.name,t.operator_id,t.publication,t.scopes,t.expires_at,t.revoked_at,
   EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value='site:rollback') AS rollback_allowed,
   p.id IS NOT NULL AND (t.expires_at=0 OR t.expires_at>?) AS active,
   EXISTS(SELECT 1 FROM pane_door_grants WHERE token=t.id AND agent NOT GLOB 'own:*') AS business,
   (SELECT k.job FROM pane_door_grants g JOIN agent_door_installer_grants k ON k.agent=g.agent WHERE g.token=t.id AND g.agent GLOB 'own:*') AS own_key
   FROM pane_api_tokens t LEFT JOIN pane_current_publishers p ON p.id=t.id
   WHERE t.publication IS NOT NULL ORDER BY t.created_at DESC,t.id`).bind(Date.now()),
  db.prepare(`SELECT r.id,r.agent,r.action,r.revision,r.created_at
   FROM pane_publication_requests r JOIN pane_current_publishers p ON p.id=r.agent
   WHERE r.state='pending' AND (p.expires_at=0 OR p.expires_at>?) ORDER BY r.created_at`).bind(Date.now()),
  db.prepare(`SELECT t.id,t.name,o.display_name,t.scopes,t.expires_at,t.revoked_at
   FROM pane_api_tokens t JOIN oa_operators o ON o.id=t.operator_id
   WHERE t.publication IS NULL ORDER BY t.created_at DESC,t.id`),
  db.prepare(`SELECT o.id,o.display_name,o.role,r.roles FROM oa_operators o
   LEFT JOIN pane_roles r ON r.operator_id=o.id WHERE o.status='active' ORDER BY o.display_name`),
  db.prepare(`SELECT id,agent,revision,due,state,reason,(SELECT count(*) FROM pane_site_dates d WHERE d.follows=p.id) AS later FROM pane_publisher_schedules p
   WHERE state IN ('pending','scheduled') ORDER BY due`),
  db.prepare(`SELECT d.id,d.agent,d.target,d.revision,d.hash,d.due,d.state,d.reason,r.site
   FROM pane_publisher_dates d JOIN pane_revisions r ON r.id=d.revision
   WHERE d.state IN ('pending','scheduled') ORDER BY d.due`),
  db.prepare('SELECT id,display_name,role FROM pane_post_writers ORDER BY display_name'),
  db.prepare(`SELECT json_extract(b.value,'$.id') AS id,json_extract(b.value,'$.title') AS title
   FROM pane_state s JOIN pane_revisions r ON r.id=s.live,json_each(r.site,'$.blogs') b WHERE s.id=1`),
 ])
 return {
  postWriters:writers.results as {id:string;display_name:string;role:string}[],
  blogs:blogs.results as {id:string;title:string}[],
  dates:(dates.results as {id:string;agent:string;target:string;revision:string;hash:string;due:number;state:string;reason:string|null;site:string}[])
   .map(({site,...plan})=>({...plan,copy:selectedCopy(JSON.parse(site),plan.target),at:new Date(plan.due).toISOString()})),
  schedules:(schedules.results as {id:string;agent:string;revision:string;due:number;state:string;reason:string|null;/** Days that follow it in a series and end with it. */later:number}[])
   .map(plan=>({...plan,at:new Date(plan.due).toISOString()})),
  integrations:integrations.results as {id:string;name:string;display_name:string;scopes:string;expires_at:number;revoked_at:number|null}[],
  operators:operators.results as {id:string;display_name:string;role:string;roles:string|null}[],
  ...control.results[0] as {stopped:number;generation:number},
  people:people.results as {id:string;display_name:string;role:string}[],
  grants:grants.results as {id:string;name:string;operator_id:string;publication:Policy;scopes:string;expires_at:number;revoked_at:number|null;rollback_allowed:number;active:number;business:number;own_key:'look'|'work'|null}[],
  requests:requests.results as {id:string;agent:string;action:Action;revision:string;created_at:string}[],
 }
}

export async function issuePublisher(db:D1Database,owner:OwnerProof,input:Record<string,unknown>){
 const postGrant=input.postBlog!==undefined
 onlyFields(input,['name','operatorId','policy','days','generation','schedule',
  ...(postGrant?['postBlog']:['rollback','forms','media','upkeep','pages','measure','dates'])])
 const {name,operatorId,policy,generation,days=7,rollback=false}=input
 if(typeof name!=='string'||!name.trim()||name.length>80||typeof operatorId!=='string'||!Number.isSafeInteger(generation))
  throw new PublishingError('Name the agent, choose a current writer and supply the control generation.',400)
 if((policy!=='review'&&policy!=='autonomous')||typeof rollback!=='boolean')
  throw new PublishingError('Choose a review policy and whether to allow rollback.',400)
 if(days!=='until-revoked'&&(typeof days!=='number'||!Number.isInteger(days)||days<1||days>30))
  throw new PublishingError('Choose 1 to 30 days or until-revoked.',400)
 const extras=['forms','media','upkeep','pages','measure','schedule']
 if(extras.some(key=>input[key]!==undefined&&typeof input[key]!=='boolean'))throw new PublishingError('Choose each additional permission explicitly.',400)
 const {id,token,hash}=await newCredential(),now=Date.now()
 const expiresAt=days==='until-revoked'?null:now+days*86400000
 const scopes:string[]=[]
 if(postGrant){
  scopes.push('posts:write','blog:'+written(()=>cleanSlug(input.postBlog),'postBlog must be the id of a live blog. '))
  if(input.schedule)scopes.push('posts:schedule')
 }else{
  scopes.push('site:publish')
  if(rollback)scopes.push('site:rollback')
  for(const key of extras)if(input[key]===true)scopes.push('site:'+key)
  if(input.dates!==undefined&&input.schedule!==true)throw new PublishingError('Enable scheduling before choosing date targets.',400)
  scopes.push(...dateScopes(input.dates))
 }
 const [,created]=await db.batch([ownerCheck(db,owner),
  db.prepare(`INSERT INTO pane_api_tokens(id,name,operator_id,operator_version,token_hash,scopes,
    created_at,expires_at,publication,issued_by,issuer_version)
   SELECT ?,?,p.id,p.version,?,?,?,?,?,o.id,o.version FROM ${postGrant?'pane_post_writers':'pane_publishing_people'} p
   JOIN oa_operators o ON o.id=? JOIN pane_agent_control c ON c.stopped=0 AND c.generation=?
   WHERE p.id=? AND (? IS NULL OR EXISTS(
    SELECT 1 FROM pane_state s JOIN pane_revisions r ON r.id=s.live,json_each(r.site,'$.blogs') b
    WHERE s.id=1 AND json_extract(b.value,'$.id')=?))`)
   .bind(id,name.trim(),hash,JSON.stringify(scopes),now,expiresAt??0,policy,owner.actor,generation,operatorId,input.postBlog??null,input.postBlog??null),
  db.prepare(`INSERT INTO pane_activity(actor,action,agent,subject,created_at,details)
   SELECT ?, 'publisher.grant',id,'person:'||operator_id,?,? FROM pane_api_tokens WHERE id=?`)
   .bind(owner.actor,new Date(now).toISOString(),JSON.stringify({policy,rollback,expiresAt,scopes}),id),
 ])
 if(!created.meta.changes)throw new PublishingError('Check agent controls, the writer’s permissions and any selected live blog.')
 return {id,token,policy,rollback,expiresAt,scopes}
}

export async function changeAccess(db:D1Database,owner:OwnerProof,verb:string,input:Record<string,unknown>){
 if(verb==='revoke'){
  onlyFields(input,['id'])
  const [,changed]=await db.batch([ownerCheck(db,owner),db.prepare(`UPDATE pane_api_tokens SET revoked_at=?
   WHERE id=? AND publication IS NOT NULL AND revoked_at IS NULL`).bind(Date.now(),String(input.id))])
  if(!changed.meta.changes)throw new PublishingError('No such unrevoked publisher.')
  return {revoked:true}
 }
 onlyFields(input,['generation'])
 if(!Number.isSafeInteger(input.generation)||!['stop','resume'].includes(verb))throw new PublishingError('Reload agent controls.',400)
 const stopped=verb==='stop'?1:0
 await db.batch([ownerCheck(db,owner),
  db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(
    SELECT 1 FROM pane_agent_control WHERE stopped!=? AND generation=?) WHERE id=1`).bind(stopped,input.generation),
  db.prepare('UPDATE pane_agent_control SET stopped=?,version=version+1,generation=generation+1 WHERE id=1').bind(stopped),
  db.prepare("INSERT INTO pane_activity(actor,action,subject,created_at) VALUES(?,?,'agents',?)")
   .bind(owner.actor,'agents.'+verb,new Date().toISOString()),
  // A request can wait 30 days, so Stop closes what connected agents asked for: Resume must not let a later yes run it.
  // The door's withdrawal trigger refuses each waiting row. The rows are the ones a retired token would end.
  db.prepare(`UPDATE agent_door_approvals SET saved=json_set(saved,'$.withdrawn','approval_authority_lost')
   WHERE ?=1 AND (state='pending' OR state='executed' AND json_extract(saved,'$.key') IS NULL)
    AND json_extract(saved,'$.withdrawn') IS NULL AND json_extract(saved,'$.nativeCommitted') IS NULL
    AND (json_extract(saved,'$.businessAuthority') IS NOT NULL OR json_extract(saved,'$.principal.source')='local')`).bind(stopped),
 ])
 return {stopped:!!stopped}
}
