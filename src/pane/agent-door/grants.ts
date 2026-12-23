import {ToolRefusal,type ToolContext} from '../../modules/agent-door/index.ts'
import {newCredential,type ApiIdentity} from '../api-tokens'
import {auditedDatabase} from '../audit'
import {STOP_SCOPES} from '../stops/company-stops'

/** Which of Pane's own grants a tool works with. A site or post grant carries
 * publication rights, inbox access stays apart from site changes. */
export type Grant='site'|'post'|'inbox'|'places'|'workspace'
const native:Record<Grant,Record<string,string[]>>={
 site:{'pane:site.rollback':['site:rollback'],'pane:site.media':['site:media'],'pane:site.forms':['site:forms'],
  'pane:site.links':['site:upkeep'],'pane:site.pages':['site:pages'],'pane:site.measure':['site:measure'],'pane:site.schedule':['site:schedule'],
  'pane:dates.write':['site:schedule','date:post:*','date:item:*:*']},
 post:{'pane:posts.schedule':['posts:schedule']},
 inbox:{'pane:inquiries.read':['inquiries:read'],'pane:inquiries.triage':['inquiries:triage'],
  'pane:inquiries.reply':['inquiries:reply'],'pane:inquiries.send':['inquiries:send'],
  [STOP_SCOPES.read]:['stops:read'],[STOP_SCOPES.take]:['stops:write']},
 places:{'pane:places.read':['places:read'],'pane:places.write':['places:write'],'pane:places.offer':['places:offer'],'pane:places.message':['places:message']},
 workspace:{'pane:workspace.read':['status:read','pages:read','collections:read'],'pane:workspace.draft':['draft:write'],
  'pane:imports.write':['imports:write'],'pane:results.read':['reports:read'],'pane:analytics.read':['analytics:read']},
}
const always=(grant:Grant,blog?:string)=>grant==='site'?['site:publish']:grant==='post'?['posts:write','blog:'+blog]:[]
export const nativeScopes=(grant:Grant,scopes:readonly string[],blog?:string)=>
 [...new Set([...always(grant,blog),...scopes.flatMap(scope=>native[grant][scope]??[])])]

const writers={site:['pane_publishing_people','edit pages (an owner, admin or editor)'],post:['pane_post_writers','write posts (an owner, admin or author)']} as const
type Row={id:string;scopes:string;revoked_at:number|null;current:number}

type Control={stopped:number;generation:number}
async function control(db:D1Database):Promise<Control>{
 const row=await db.prepare('SELECT stopped,generation FROM pane_agent_control WHERE id=1').first<Control>()
 if(!row||row.stopped)throw new ToolRefusal('agents_stopped','The owner stopped all agents in Pane under Sites → Agent publishing.',
  {next:'Stop calling tools here and tell the owner. Agent schedules were cancelled. After the owner resumes agents, read pane.site.status and prepare again.'})
 return row
}
/** An agent the owner let in with a key from /agents/keys, not through a Business. */
export const ownAgent=(ctx:ToolContext)=>ctx.agent.id.startsWith('own:')
const revoked=(ctx:ToolContext)=>new ToolRefusal('grant_revoked','This agent’s access was revoked in Pane.',
 {next:'Tell the owner. Only '+(ownAgent(ctx)?'a new key, made in Pane at '+ctx.origin+'/agents/keys,':'connecting the agent again from the Business')+' gives it new access.'})
/** Refuse a call that access in Pane already ended, before anybody is asked for a yes. */
export async function refuseClosed(ctx:ToolContext,kind:Grant){
 await control(ctx.db)
 if(await ctx.db.prepare(`SELECT 1 FROM pane_door_grants g JOIN pane_api_tokens t ON t.id=g.token
   WHERE g.agent=? AND g.consent=? AND g.kind=? AND t.operator_id=? AND t.revoked_at IS NOT NULL`).bind(ctx.agent.id,ctx.consent??'',kind,ctx.person.id).first())throw revoked(ctx)
}

/** The person's current Pane grant for this agent, consent and exact permissions.
 * It is an ordinary row in the grants list, so revoking it there, Stop agents,
 * a role change and the activity record all work on it unchanged. */
export async function doorIdentity(db:D1Database,ctx:ToolContext,grant:Grant,blog?:string):Promise<ApiIdentity>{
 const {generation}=await control(db)
 const person=await db.prepare("SELECT id,display_name,role,version FROM oa_operators WHERE id=? AND status='active'").bind(ctx.person.id)
  .first<{id:string;display_name:string;role:string;version:number}>()
 if(!person)throw new ToolRefusal('sponsor_unavailable','The person this agent acts for is no longer active in Pane.')
 if(grant==='site'||grant==='post'){
  const [view,duty]=writers[grant]
  if(!await db.prepare(`SELECT 1 FROM ${view} WHERE id=?`).bind(person.id).first())
   throw new ToolRefusal('role_required',`The person this agent acts for cannot ${duty} in Pane.`,{next:'Ask the owner to assign that role under Team, or to connect the agent for someone who has it.'})
 }
 const kind=grant==='post'?'post:'+blog:grant,consent=ctx.consent??'',scopes=JSON.stringify(nativeScopes(grant,ctx.scopes,blog).sort())
 const rows=async()=>(await db.prepare(`SELECT t.id,t.scopes,t.revoked_at,
   o.version=t.operator_version AND EXISTS(SELECT 1 FROM oa_operators i WHERE i.id=t.issued_by AND i.role='owner' AND i.status='active' AND i.version=t.issuer_version) AS current
   FROM pane_door_grants g JOIN pane_api_tokens t ON t.id=g.token JOIN oa_operators o ON o.id=t.operator_id
   WHERE g.agent=? AND g.consent=? AND g.kind=? AND t.operator_id=? ORDER BY t.created_at DESC,t.id`).bind(ctx.agent.id,consent,kind,person.id).all<Row>()).results
 const usable=(all:Row[])=>{
  if(all.some(row=>row.revoked_at!==null))throw revoked(ctx)
  return all.find(row=>row.current&&row.scopes===scopes)
 }
 let row=usable(await rows())
 if(!row){
  const {id,hash}=await newCredential()
  await auditedDatabase(db,person.id,'workspace.change').batch([
   // The credential itself is discarded here, so the row works only through this door.
   db.prepare(`INSERT INTO pane_api_tokens(id,name,operator_id,operator_version,token_hash,scopes,created_at,expires_at,publication,issued_by,issuer_version)
    SELECT ?1,?2,p.id,p.version,?3,?4,?5,COALESCE((SELECT k.expires_at FROM agent_door_installer_grants k WHERE k.agent=?9 AND ?9 GLOB 'own:*'),0),?6,o.id,o.version
    FROM oa_operators p JOIN oa_operators o ON o.role='owner' AND o.status='active' JOIN pane_agent_control c ON c.id=1 AND c.stopped=0
    WHERE p.id=?7 AND p.version=?8 AND p.status='active' AND NOT EXISTS(SELECT 1 FROM pane_door_grants g JOIN pane_api_tokens t ON t.id=g.token
     WHERE g.agent=?9 AND g.consent=?10 AND g.kind=?11 AND t.operator_id=p.id AND t.operator_version=p.version
     AND t.issued_by=o.id AND t.issuer_version=o.version AND t.scopes=?4)`)
    .bind(id,ctx.agent.name.slice(0,54)+(ownAgent(ctx)?' · your own agent':' · through your Business'),hash,scopes,ctx.now(),grant==='site'||grant==='post'?'autonomous':null,person.id,person.version,ctx.agent.id,consent,kind),
   db.prepare('INSERT INTO pane_door_grants(token,agent,consent,kind) SELECT id,?,?,? FROM pane_api_tokens WHERE id=?').bind(ctx.agent.id,consent,kind,id),
  ])
  row=usable(await rows())
  if(!row)throw new ToolRefusal('access_changed','Access changed while this call was starting.',{next:'Read pane.site.status and try once more.'})
 }
 return {operator:{id:person.id,displayName:person.display_name,role:person.role,version:person.version},scopes:JSON.parse(row.scopes),tokenId:row.id,
  generation,...(ctx.approvers.length?{approvedBy:ctx.approvers.at(-1)!.id}:{})}
}
