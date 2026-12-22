import {approvalStatements,contentHash,publicationTarget} from './content'
import {checkPublicationScope,explained,onlyFields,publicationClasses,PublishingError} from './publisher-content'
import {ownerCheck,type OwnerProof,type Policy} from './publisher-control'
import {publisherCheck,publisherState,snapshot,type Publisher} from './publishing'

export const windowMs=15*60_000
type Plan={id:string;agent:string;revision:string;hash:string;version:number;generation:number;policy:Policy;scopes:string;due:number;state:string;replaces:string;reviewer:string|null;reason:string|null;finished_at:number|null}
export const future=`UPDATE pane_audit_context SET valid=? > MAX(unixepoch('subsec')*1000,
 COALESCE((SELECT scheduled_at FROM pane_schedule_clock WHERE id=1),0)) WHERE id=1`
const conflict=()=>new PublishingError('Schedule or authority changed. Check schedules and prepare again.')
const summary=({id,revision,version,due,state,replaces,reason,finished_at}:Plan)=>({
 id,revision,version,at:new Date(due).toISOString(),state,replaces:replaces||null,reason,finishedAt:finished_at,
})
async function authorized(db:D1Database,publisher:Publisher){
 const current=await publisherState(db,publisher)
 if(!JSON.parse(current.scopes).includes('site:schedule'))throw new PublishingError('Scheduling is outside this grant.',403)
 return current
}
export async function schedules(db:D1Database,publisher:Publisher,query:URLSearchParams){
 await authorized(db,publisher)
 const id=query.get('id')
 if(query.size&&(!id||query.size!==1))throw new PublishingError('Supply one schedule id.',400)
 const rows=await db.prepare(`SELECT * FROM pane_publisher_schedules WHERE agent=? AND (? IS NULL OR id=?)
  ORDER BY rowid DESC LIMIT 20`).bind(publisher.agent,id,id).all<Plan>()
 if(id&&!rows.results.length)throw new PublishingError('Schedule not found.',404)
 return {schedules:rows.results.map(summary)}
}

// Use the ordinary whole-revision checks at request, review and execution.
async function validate(db:D1Database,publisher:Publisher,version:number,id:string,due:number){
 const current=await authorized(db,publisher)
 if(current.version!==version||current.prepared_version!==version||current.prepared!==id||current.draft!==id||
  current.live===id||(!current.live&&current.was_live))throw conflict()
 if(current.expires_at&&due>=current.expires_at)throw new PublishingError('Choose a time before grant expiry.',403)
 if(await db.prepare("SELECT 1 FROM pane_publication_requests WHERE agent=? AND version=? AND action='publish'")
  .bind(publisher.agent,version).first())throw new PublishingError('This preparation already went to immediate review. Prepare again.')
 const target=await publicationTarget(db,id,'publish')
 if(target.via!=='agent'||target.actor!==publisher.actor||target.hash!==await contentHash(target.site))throw conflict()
 const live=await snapshot(db,current.live)
 checkPublicationScope(target.site,live?.site??null,JSON.parse(current.scopes))
 const classes=publicationClasses(target.site,live?.site)
 const checks=[publisherCheck(db,publisher,current,{classes,decision:current.publication,scheduled:true},'publish',id),
  db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(
   SELECT 1 FROM pane_revisions r JOIN pane_api_tokens t ON t.id=?
   WHERE r.id=? AND r.hash=? AND r.site=? AND (t.expires_at=0 OR t.expires_at>?)
   AND NOT EXISTS(SELECT 1 FROM pane_publication_requests WHERE agent=t.id AND version=? AND action='publish')
  ) WHERE id=1`).bind(publisher.agent,id,target.hash,JSON.stringify(target.site),due,version)]
 return {current,target,checks}
}
export function futureInstant(at:unknown){
 if(typeof at!=='string'||
  !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(at)||!Number.isFinite(Date.parse(at))||
  new Date(at).toISOString()!==(at.includes('.')?at:at.replace('Z','.000Z')))
  throw new PublishingError('Send version, revision and an exact UTC instant.',400)
 const due=Date.parse(at)
 if(due<=Date.now())throw new PublishingError('Choose a future publication time.',400)
 return due
}
export async function schedule(db:D1Database,publisher:Publisher,input:Record<string,unknown>){
 onlyFields(input,['revision','version','at','replace'])
 const {revision,version,at,replace=''}=input
 if(typeof revision!=='string'||!revision||typeof version!=='number'||!Number.isSafeInteger(version)||
  typeof replace!=='string'||(input.replace!==undefined&&!replace))
  throw new PublishingError('Send version, revision and an exact UTC instant.',400)
 const due=futureInstant(at)
 const {current,target,checks}=await validate(db,publisher,version,revision,due).catch(error=>{throw explained(error,409)})
 const prior=await db.prepare('SELECT * FROM pane_publisher_schedules WHERE agent=? AND version=? AND replaces=?')
  .bind(publisher.agent,version,replace).first<Plan>()
 if(prior){
  if(prior.due!==due||!['pending','scheduled'].includes(prior.state))throw conflict()
  return summary(prior)
 }
 const id=crypto.randomUUID(),state=current.publication==='review'?'pending':'scheduled'
 if(replace)checks.push(
  db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(SELECT 1 FROM pane_publisher_schedules
   WHERE id=? AND agent=? AND version=? AND state IN ('pending','scheduled') AND due!=?) WHERE id=1`)
   .bind(replace,publisher.agent,version,due),
  db.prepare("UPDATE pane_publisher_schedules SET state='replaced' WHERE id=?").bind(replace))
 await db.batch([...checks,
  db.prepare(future).bind(due),
  db.prepare(`INSERT INTO pane_publisher_schedules(id,agent,revision,hash,version,generation,policy,scopes,due,replaces,created_at,state)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,publisher.agent,revision,target.hash,version,publisher.generation,current.publication,
    current.scopes,due,replace,new Date().toISOString(),state)])
 return {id,revision,version,at:new Date(due).toISOString(),state,replaces:replace||null}
}

async function checkedPlan(db:D1Database,plan:Plan){
 const token=await db.prepare('SELECT operator_id FROM pane_api_tokens WHERE id=?').bind(plan.agent).first<{operator_id:string}>()
 if(!token)throw conflict()
 const publisher={agent:plan.agent,actor:token.operator_id,generation:plan.generation}
 const {checks,current,target}=await validate(db,publisher,plan.version,plan.revision,plan.due)
 if(current.publication!==plan.policy||current.scopes!==plan.scopes||target.hash!==plan.hash)throw conflict()
 return {checks,publisher,expiresAt:current.expires_at}
}

export async function changeSchedule(db:D1Database,principal:OwnerProof|Publisher,verb:string,input:Record<string,unknown>){
 const agent='agent' in principal
 const current=agent?await authorized(db,principal):null
 onlyFields(input,agent?['id']:['id','revision','at'])
 if(typeof input.id!=='string'||!input.id)throw new PublishingError('Choose an exact schedule.',400)
 const plan=await db.prepare('SELECT * FROM pane_publisher_schedules WHERE id=?').bind(input.id).first<Plan>()
 if(!plan||!['pending','scheduled'].includes(plan.state))throw conflict()
 const checks:D1PreparedStatement[]=[]
 if(agent){
  if(!current||verb!=='cancel'||plan.agent!==principal.agent)throw conflict()
  checks.push(publisherCheck(db,principal,current,{decision:'cancel'}))
 }else{
  if(plan.revision!==input.revision||new Date(plan.due).toISOString()!==input.at)throw conflict()
  checks.push(ownerCheck(db,principal))
  if(verb!=='cancel'&&(plan.state!=='pending'||plan.policy!=='review'))throw conflict()
  if(verb==='approve'){
   if(plan.due<=Date.now())throw conflict()
   checks.push(...(await checkedPlan(db,plan).catch(error=>{throw explained(error,409)})).checks,
    db.prepare(future).bind(plan.due))
  }
 }
 const state=verb==='approve'?'scheduled':verb==='deny'?'denied':'cancelled'
 await db.batch([...checks,
  db.prepare('UPDATE pane_audit_context SET valid=EXISTS(SELECT 1 FROM pane_publisher_schedules WHERE id=? AND state=?) WHERE id=1').bind(plan.id,plan.state),
  db.prepare(`UPDATE pane_publisher_schedules SET state=?,reviewer=?,reviewer_version=(SELECT version FROM oa_operators WHERE id=?) WHERE id=?`)
   .bind(state,verb==='approve'?principal.actor:null,principal.actor,plan.id)])
 return {id:plan.id,state}
}

// Never claim work in a separate transaction. A crash before commit leaves
// the plan retryable. A crash after commit only needs snapshot reconciliation.
export async function runPublisherSchedules(db:D1Database,now:number){
 const due=await db.prepare(`SELECT * FROM pane_publisher_schedules WHERE state IN ('pending','scheduled') AND due<=?
  ORDER BY due,id`).bind(now).all<Plan>()
 for(const plan of due.results){
  const finish=(state:string,reason:string)=>db.prepare(`UPDATE pane_publisher_schedules SET state=?,reason=?,finished_at=?
   WHERE id=? AND state=?`).bind(state,reason,now,plan.id,plan.state).run()
  const effective=Math.max(now,Date.now())
  if(plan.state==='pending'||effective>=plan.due+windowMs){
   await finish('missed',plan.state==='pending'?'Review was not completed in time':'Publication window passed')
   continue
  }
  try{
   const {checks,publisher,expiresAt}=await checkedPlan(db,plan)
   if(expiresAt&&expiresAt<=effective)throw conflict()
   await db.batch([...checks,
    db.prepare(`UPDATE pane_audit_context SET actor=?,valid=EXISTS(
     SELECT 1 FROM pane_publisher_schedules s JOIN pane_api_tokens t ON t.id=s.agent
     WHERE s.id=? AND s.state='scheduled' AND s.due=? AND s.revision=? AND s.hash=?
     AND (s.policy='autonomous' OR EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=s.reviewer
       AND o.status='active' AND o.role='owner' AND o.version=s.reviewer_version))
     AND (t.expires_at=0 OR t.expires_at>?) AND MAX(?,unixepoch('subsec')*1000)<s.due+?
    ) WHERE id=1`).bind(publisher.actor,plan.id,plan.due,plan.revision,plan.hash,effective,effective,windowMs),
    db.prepare("UPDATE pane_publisher_schedules SET state='published',finished_at=?,reason=NULL WHERE id=?").bind(effective,plan.id),
    ...approvalStatements(db,{id:crypto.randomUUID(),actor:publisher.actor,action:'publish',revision:plan.revision,
     created_at:new Date(effective).toISOString(),via:plan.policy})])
  }catch(error){
   if(error instanceof PublishingError)await finish('refused','Copy or publishing authority changed. Prepare again.')
   else{
    const changed=await db.prepare(`UPDATE pane_publisher_schedules SET reason='Interrupted. Retrying within publication window.'
     WHERE id=? AND state='scheduled'`).bind(plan.id).run()
    if(changed.meta.changes)throw error
   }
  }
 }
}
