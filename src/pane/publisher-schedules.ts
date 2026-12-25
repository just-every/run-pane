import {approvalStatements,contentHash,publicationTarget,revisionStatement} from './content'
import type {Revision,Site} from './model'
import {pageId} from './pages'
import {changedParts,holds,liveWhen,obstacle,onto,overtaken,planTitle,withParts} from './plan-parts'
import {checkPublicationScope,explained,onlyFields,publicationClasses,PublishingError} from './publisher-content'
import {ownerCheck,type OwnerProof,type Policy} from './publisher-control'
import {publisherCheck,publisherState,snapshot,type Publisher} from './publishing'

export const windowMs=15*60_000
type Plan={id:string;agent:string;revision:string;hash:string;version:number;generation:number;policy:Policy;scopes:string;due:number;state:string;replaces:string;reviewer:string|null;reason:string|null;finished_at:number|null;live:string|null;result_revision:string|null;/** The open schedule that a later day of a series waits for. */follows?:string|null}
export const future=`UPDATE pane_audit_context SET valid=? > MAX(unixepoch('subsec')*1000,
 COALESCE((SELECT scheduled_at FROM pane_schedule_clock WHERE id=1),0)) WHERE id=1`
const conflict=()=>new PublishingError('Schedule or authority changed. Check schedules and prepare again.')
const summary=({id,revision,version,due,state,replaces,reason,finished_at,result_revision,follows}:Plan)=>({
 id,revision,version,at:new Date(due).toISOString(),state,replaces:replaces||null,reason,finishedAt:finished_at,resultRevision:result_revision,...(follows?{follows}:{}),
})
/** The days one call asks for, in their order. Without before it is one. */
export const daysOf=({before,revision,at}:Record<string,any>):{revision:string;at:string}[]=>[...(Array.isArray(before)?before:[]),{revision,at}]
const followed='That schedule is a day of a series, so it cannot be replaced alone. Cancel the open day, which ends the later ones too, and ask for the whole series again.'
/** A schedule is replaced by its own draft with another date, and every draft of a series belongs to its other days too. */
export async function replaceable(db:D1Database,id:unknown){
 if(await db.prepare('SELECT 1 FROM pane_series_steps WHERE series=?1 OR id=?1').bind(id).first())throw new PublishingError(followed)
}
/** Which open day a later day of a series follows, for an agent, by its grant or its name at the door, that tries to cancel the later one. */
export async function followedDay(db:D1Database,id:unknown,agent:string){
 const day=await db.prepare("SELECT follows FROM pane_site_dates WHERE id=?1 AND agent IN (SELECT ?2 UNION SELECT token FROM pane_door_grants WHERE agent=?2) AND follows IS NOT NULL AND state IN ('pending','scheduled')").bind(id,agent).first<{follows:string}>()
 return day&&new PublishingError(`This day follows schedule ${day.follows}. Cancel that one: every day after it ends with it.`)
}
/** What can be said of the days before their versions are compared. */
export async function checkDays(db:D1Database,input:Record<string,any>,actor:string):Promise<number[]>{
 const {before,replace}=input,dues:number[]=[]
 if(!Array.isArray(before)||!before.length||before.length>5)throw new PublishingError('Send before as a list of one to five earlier versions, each with revision and at.',400)
 if(replace!==undefined)throw new PublishingError('A series replaces no schedule. Cancel the open one first, then ask for the series.',400)
 before.forEach((day,index)=>onlyFields(day,['revision','at'],`Day ${index+1} in before`))
 for(const [index,{revision,at}] of daysOf(input).entries()){
  const place=`Day ${index+1}`
  if(typeof revision!=='string'||!await db.prepare("SELECT 1 FROM pane_revisions WHERE id=? AND via='agent' AND actor=?").bind(revision,actor).first())
   throw new PublishingError(place+' names no version that you prepared. Send the id that prepare returned.')
  try{dues.push(futureInstant(at))}catch(error){throw error instanceof PublishingError?new PublishingError(place+': '+error.message,400):error}
  if(index&&dues[index]<=dues[index-1])throw new PublishingError(`${place} is not later than day ${index}. Send the days in their order, the last one as revision and at.`,400)
 }
 return dues
}
/** Every day of a series, with the version its own version was made from. All change the same pages, so whatever ends the day that is open
 * ends the later ones by the same rule, and nobody finds a page of theirs planned under another one. */
export async function series(db:D1Database,input:Record<string,any>,live:Site|undefined,actor:string):Promise<{due:number;target:Revision;before:Site;from:string|null}[]>{
 const dues=await checkDays(db,input,actor)
 if(!live)throw new PublishingError('Nothing is public yet. Publish the website first, then ask for a series.')
 const days:{due:number;target:Revision;before:Site;from:string|null}[]=[]
 let first:string[]=[]
 // The days cannot be cured from this draft: it holds what they do not share. So the next one starts from the live website, as after any request for a date.
 const apart=async(why:string)=>{
  // What the agent prepared on top of the last day holds all days too.
  await db.prepare(`INSERT OR IGNORE INTO pane_unanswered_dates(id,target,revision,at) SELECT 'apart:'||id,NULL,id,?2 FROM pane_revisions
   WHERE id=?1 OR via='agent' AND actor=?3 AND id=(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)`).bind(input.revision,input.at,actor).run()
  return new PublishingError(why+' Your next draft starts from the live website again, so prepare every day anew, and what you prepared since.',400)
 }
 for(const [index,{revision}] of daysOf(input).entries()){
  const last=days.at(-1),due=dues[index],target=(await snapshot(db,revision))!,made=last?last.target.site:live,changed=changedParts(target.site,made)
  const away=made.pages.filter(page=>!target.site.pages.some(other=>pageId(other)===pageId(page))).map(page=>page.title).join(', ')
  if(away)throw await apart(`Day ${index+1} takes ${away} off the website, and only the owner does that, in Sites. Give the page other words for that day, or tell the owner.`)
  if(!changed.length)throw new PublishingError(`Day ${index+1} changes nothing. Leave it out, or prepare its version again.`,400)
  if(!last)first=changed
  const more=changed.filter(part=>!first.includes(part)),less=first.filter(part=>!changed.includes(part)),[one,other]=more.length?[index+1,1]:[1,index+1]
  if(more.length||less.length)throw await apart(`Day ${one} changes ${more.length?planTitle(target.site,made,more):planTitle(days[0].target.site,days[0].before,less)}, and day ${other} does not. All days of a series must change the same pages and settings. Ask for the series with the pages they share, and after that prepare each other page on its own and give it its own date.`)
  days.push({due,target,before:made,from:last?.target.id??null})
 }
 return days
}
async function authorized(db:D1Database,publisher:Publisher){
 const current=await publisherState(db,publisher)
 if(!JSON.parse(current.scopes).includes('site:schedule'))throw new PublishingError('Scheduling is outside this grant.',403)
 return current
}
export async function schedules(db:D1Database,publisher:Publisher,query:URLSearchParams){
 await authorized(db,publisher)
 const id=query.get('id')
 if(query.size&&(!id||query.size!==1))throw new PublishingError('Supply one schedule id.',400)
 const rows=await db.prepare(`SELECT * FROM pane_site_dates WHERE agent=? AND (? IS NULL OR id=?)
  ORDER BY nr DESC,due DESC LIMIT 20`).bind(publisher.agent,id,id).all<Plan>()
 if(id&&!rows.results.length)throw new PublishingError('Schedule not found.',404)
 return {schedules:rows.results.map(summary)}
}

// Something else was saved or published after this was planned. The plan keeps its
// time and takes only its own pages and settings to the website as it is then.
async function moved(db:D1Database,publisher:Publisher,plan:Pick<Plan,'live'|'revision'|'due'>,current:Awaited<ReturnType<typeof authorized>>,last?:Site){
 if(!plan.live||!current.live||!current.draft||current.expires_at&&plan.due>=current.expires_at)throw conflict()
 const [target,before,live,draft]=await Promise.all([publicationTarget(db,plan.revision,'publish'),
  snapshot(db,plan.live),snapshot(db,current.live),snapshot(db,current.draft)])
 if(!before||!live||!draft||target.via!=='agent'||target.actor!==publisher.actor||target.hash!==await contentHash(target.site))throw conflict()
 // Somebody can have gone on from the last draft of a series before the yes. What it plans is still no change of theirs.
 const own=changedParts(target.site,before.site),rest=last&&holds(draft.site,last,own)?withParts(live.site,draft.site,own):draft.site
 const site=onto(target.site,before.site,live.site),kept=rest&&onto(target.site,before.site,rest)
 if(!site||!kept||obstacle(target.site,before.site,live.site))throw conflict()
 checkPublicationScope(site,live.site,JSON.parse(current.scopes))
 const checks=[publisherCheck(db,publisher,current,{classes:publicationClasses(site,live.site),decision:current.publication,scheduled:true},undefined,plan.revision),
  db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(SELECT 1 FROM pane_revisions r JOIN pane_state s ON s.id=1 AND s.live=?
   WHERE r.id=? AND r.hash=? AND r.site=?) WHERE id=1`).bind(live.id,target.id,target.hash,JSON.stringify(target.site))]
 return {current,target,checks,effect:{site,draft:draft.id===live.id?null:{...draft,site:kept},after:draft.created_at}}
}

/** Whether each preparation can still get its date. A yes can come days after the agent asked, and only
 * a change to the same pages or settings ends what was asked: the live version it was made against, or null.
 * A series is asked with its first version, and with the last one, to which its version number belongs. The website can have changed between
 * the two, so its first version is always held against the live version of its own time. */
export async function plannable(db:D1Database,asked:{revision:string;version:number;last?:string}[]):Promise<(string|null)[]>{
 const {results}=await db.prepare(`SELECT j.key AS nr,c.version,${liveWhen('p.id')} AS live,EXISTS(SELECT 1 FROM pane_publication_requests WHERE revision=p.id AND action='publish') AS used
  FROM json_each(?1) j JOIN pane_agent_control c ON c.id=1 JOIN pane_revisions p ON p.id=j.value AND p.via='agent'`).bind(JSON.stringify(asked.map(plan=>plan.revision))).all<{nr:number;version:number;live:string|null;used:number}>()
 const open=results.filter(row=>row.live&&row.version>=asked[row.nr].version+(asked[row.nr].last===undefined?1:0)&&!row.used),gone=await overtaken(db,open.map(row=>({revision:asked[row.nr].revision,before:row.live!,last:asked[row.nr].last})))
 const live=new Map(open.filter((_,index)=>!gone.has(index)).map(row=>[row.nr,row.live]))
 return asked.map((_,nr)=>live.get(nr)??null)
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
 onlyFields(input,['revision','version','at','replace','before'])
 const {revision:last,version,at,replace=''}=input
 if(typeof last!=='string'||!last||typeof version!=='number'||!Number.isSafeInteger(version)||
  typeof replace!=='string'||(input.replace!==undefined&&!replace))
  throw new PublishingError('Send version, revision and an exact UTC instant.',400)
 if(replace)await replaceable(db,replace)
 if(input.before!==undefined)await checkDays(db,input,publisher.actor)
 const [{revision,at:start}]=daysOf(input),until=futureInstant(at),due=futureInstant(start)
 // The same preparation, whatever else was saved or published since it was made.
 const [before]=await plannable(db,[{revision,version,...(input.before===undefined?{}:{last})}]),now=await authorized(db,publisher)
 const days=input.before===undefined?[]:await series(db,input,(await snapshot(db,before??now.live))?.site,publisher.actor),steps=days.slice(1)
 if(steps.length&&!before)throw conflict()
 const {current,target:checked,checks}=await (before&&now.version!==version?moved(db,publisher,{live:before,revision,due:until},now,days.at(-1)?.target.site):validate(db,publisher,version,last,until)).catch(error=>{throw explained(error,409)})
 if(steps.length&&current.publication==='review')throw new PublishingError('Every publication of this grant is reviewed on its own, so it takes no series. Ask for one date at a time.',403)
 for(const {target,before} of days){
  if(target.hash!==await contentHash(target.site))throw conflict()
  checkPublicationScope(target.site,before,JSON.parse(current.scopes))
 }
 const target=days[0]?.target??checked
 const prior=await db.prepare('SELECT * FROM pane_publisher_schedules WHERE agent=? AND version=? AND replaces=?')
  .bind(publisher.agent,version,replace).first<Plan>()
 if(prior){
  const {results}=await db.prepare('SELECT revision,due FROM pane_series_steps WHERE series=? ORDER BY due').bind(prior.id).all()
  if(prior.revision!==revision||prior.due!==due||!['pending','scheduled'].includes(prior.state)||JSON.stringify(results)!==JSON.stringify(steps.map(day=>({revision:day.target.id,due:day.due}))))throw conflict()
  return {...summary(prior),...later(steps)}
 }
 const id=crypto.randomUUID(),ids=[id,...steps.map(()=>crypto.randomUUID())],state=current.publication==='review'?'pending':'scheduled'
 if(replace)checks.push(
  db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(SELECT 1 FROM pane_publisher_schedules
   WHERE id=? AND agent=? AND version=? AND state IN ('pending','scheduled') AND due!=?) WHERE id=1`)
   .bind(replace,publisher.agent,version,due),
  db.prepare("UPDATE pane_publisher_schedules SET state='replaced' WHERE id=?").bind(replace))
 await db.batch([...checks,
  db.prepare(future).bind(due),
  db.prepare(`INSERT INTO pane_publisher_schedules(id,agent,revision,hash,version,generation,policy,scopes,due,replaces,created_at,state,live)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,publisher.agent,revision,target.hash,version,publisher.generation,current.publication,
    current.scopes,due,replace,new Date().toISOString(),state,before??current.live),
  ...steps.map((day,index)=>db.prepare('INSERT INTO pane_series_steps(id,series,after,revision,hash,live,due) VALUES(?,?,?,?,?,?,?)').bind(ids[index+1],id,ids[index],day.target.id,day.target.hash,day.from,day.due)),
  ...await withoutPlanned(db,publisher,target,current,before??current.live,last)])
 return {id,revision,version,at:new Date(due).toISOString(),state,replaces:replace||null,...later(steps)}
}
/** The days of a series after its first, for whoever asked for it. */
const later=(steps:{due:number;target:Revision}[])=>steps.length?{then:steps.map(day=>({revision:day.target.id,at:new Date(day.due).toISOString()}))}:{}

/** What has its own time leaves the draft, so that nobody publishes it early together with something else. Somebody can have
 * gone on from the planned draft before the yes: their work stays theirs, and only the planned parts say again what the website says. */
async function withoutPlanned(db:D1Database,publisher:Publisher,target:Revision,current:Awaited<ReturnType<typeof authorized>>,from:string|null,last:string){
 const live=await snapshot(db,current.live)
 if(!live)return []
 const own=current.draft===last,draft=await snapshot(db,current.draft),before=own?null:await snapshot(db,from)
 const site=own?{...live.site,...(draft!.site.posts?{posts:draft!.site.posts}:{})}:before&&draft&&withParts(live.site,draft.site,changedParts(target.site,before.site))
 if(!site||!draft)return []
 const hash=await contentHash(site)
 // The last day of a series often says what is public today. Its first day still needs a draft after it: only then is it merged into the website.
 return hash===draft.hash&&last===target.id?[]:[revisionStatement(db,{id:crypto.randomUUID(),site,actor:own?publisher.actor:draft.actor,hash,created_at:new Date(Math.max(Date.now(),Date.parse(draft.created_at)+1)).toISOString()},own||draft.via==='agent'?'agent':undefined)]
}

async function checkedPlan(db:D1Database,plan:Plan){
 const token=await db.prepare('SELECT operator_id FROM pane_api_tokens WHERE id=?').bind(plan.agent).first<{operator_id:string}>()
 if(!token)throw conflict()
 const publisher={agent:plan.agent,actor:token.operator_id,generation:plan.generation}
 const now=await authorized(db,publisher),later=now.version===plan.version?null:await moved(db,publisher,plan,now)
 const {checks,current,target}=later??await validate(db,publisher,plan.version,plan.revision,plan.due)
 if(current.publication!==plan.policy||current.scopes!==plan.scopes||target.hash!==plan.hash)throw conflict()
 return {checks,publisher,expiresAt:current.expires_at,effect:later?.effect}
}

export async function changeSchedule(db:D1Database,principal:OwnerProof|Publisher,verb:string,input:Record<string,unknown>){
 const agent='agent' in principal
 const current=agent?await authorized(db,principal):null
 onlyFields(input,agent?['id']:['id','revision','at'])
 if(typeof input.id!=='string'||!input.id)throw new PublishingError('Choose an exact schedule.',400)
 const plan=await db.prepare('SELECT * FROM pane_publisher_schedules WHERE id=?').bind(input.id).first<Plan>()
 if(!plan||!['pending','scheduled'].includes(plan.state))throw agent&&await followedDay(db,input.id,principal.agent)||conflict()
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
   const {checks,publisher,expiresAt,effect}=await checkedPlan(db,plan)
   if(expiresAt&&expiresAt<=effective)throw conflict()
   const at=Math.max(effective,effect?Date.parse(effect.after)+1:0)
   const version=async(site:Site,actor:string,time:number):Promise<Revision>=>
    ({id:crypto.randomUUID(),site,actor,hash:await contentHash(site),created_at:new Date(time).toISOString()})
   // Where nothing else went public meanwhile, this is the very version that was looked at. Only when a draft is
   // saved after it, though: the newest version is where the next change starts, and must hold what is public.
   const published=effect&&(!effect.draft||await contentHash(effect.site)!==plan.hash)&&await version(effect.site,publisher.actor,at)
   // Unfinished work stays the draft and now holds what went public too.
   const retained=effect?.draft&&await version(effect.draft.site,effect.draft.actor,at+1)
   const revision=published?published.id:plan.revision
   await db.batch([...checks,
    db.prepare(`UPDATE pane_audit_context SET actor=?,valid=EXISTS(
     SELECT 1 FROM pane_publisher_schedules s JOIN pane_api_tokens t ON t.id=s.agent
     WHERE s.id=? AND s.state='scheduled' AND s.due=? AND s.revision=? AND s.hash=?
     AND (s.policy='autonomous' OR EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=s.reviewer
       AND o.status='active' AND o.role='owner' AND o.version=s.reviewer_version))
     AND (t.expires_at=0 OR t.expires_at>?) AND MAX(?,unixepoch('subsec')*1000)<s.due+?
    ) WHERE id=1`).bind(publisher.actor,plan.id,plan.due,plan.revision,plan.hash,effective,effective,windowMs),
    db.prepare("UPDATE pane_publisher_schedules SET state='published',finished_at=?,result_revision=?,reason=NULL WHERE id=?").bind(effective,revision,plan.id),
    ...(published?[revisionStatement(db,published,'agent')]:[]),
    ...approvalStatements(db,{id:crypto.randomUUID(),actor:publisher.actor,action:'publish',revision,
     created_at:new Date(at).toISOString(),via:plan.policy}),
    ...(retained?[revisionStatement(db,retained,effect?.draft?.via==='agent'?'agent':undefined)]:[])])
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
