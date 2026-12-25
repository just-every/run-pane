import {Buffer} from 'node:buffer'
import {createHmac,timingSafeEqual} from 'node:crypto'
import type {Site} from './model'
import {isProtected} from './access'
import {publishCollectionItem} from './collection-store'
import {approvalStatements,contentHash,normalizeSite,revisionStatement} from './content'
import {concreteTarget,permits,selectedCopy} from './date-targets'
import {postPreview} from './posts'
import {checkSubmission,lastPostHash} from './publisher-posts'
import {explained,onlyFields,PublishingError} from './publisher-content'
import {ownerCheck,type OwnerProof,type Policy} from './publisher-control'
import {future,futureInstant,windowMs} from './publisher-schedules'
import {publisherCheck,publisherState,snapshot,type Publisher} from './publishing'

type Plan={id:string;agent:string;reviewer:string|null;target:string;revision:string;hash:string;version:number;generation:number;policy:Policy;scopes:string;due:number;state:string;replaces:string;reason:string|null;finished_at:number|null;result_revision:string|null}
type DateRow=Omit<Plan,'reviewer'|'agent'|'generation'|'policy'|'scopes'>
const conflict=()=>new PublishingError('Date, copy or authority changed. Inspect dates and read the current copy.')
const summary=({id,target,revision,hash,version,due,state,replaces,reason,finished_at,result_revision}:DateRow)=>({
 id,target,revision,hash,version,at:new Date(due).toISOString(),state,replaces:replaces||null,reason,finishedAt:finished_at,resultRevision:result_revision,
})
async function authority(db:D1Database,publisher:Publisher,target?:string){
 const current=await publisherState(db,publisher)
 const scopes:string[]=JSON.parse(current.scopes)
 let postHash:string|undefined
 if(scopes.includes('posts:schedule')){
  if(target!==undefined){
   if(!concreteTarget(target)||!target.startsWith('post:'))throw new PublishingError('Choose this grant’s post.',403)
   postHash=await lastPostHash(db,publisher.agent,target.slice(5))
  }
 }else if(!scopes.includes('site:schedule')||!scopes.some(s=>s.startsWith('date:'))||target!==undefined&&!permits(scopes,target))
  throw new PublishingError('Date target outside this grant.',403)
 return {...current,postHash}
}
export async function dateCopy(db:D1Database,publisher:Publisher,query:URLSearchParams){
 const target=query.get('target')
 if(!target||query.size!==1)throw new PublishingError('Supply one target.',400)
 const current=await authority(db,publisher,target)
 const draft=await snapshot(db,current.draft)
 if(!draft||!current.live||isProtected(draft.site))throw conflict()
 if(current.postHash){
  const live=await snapshot(db,current.live)
  if(!live)throw conflict()
  checkSubmission(JSON.parse(current.scopes),target,current.postHash,draft.site,live.site)
  await db.batch([publisherCheck(db,publisher,current,{decision:'read'},undefined,draft.id)])
 }
 else if(target.startsWith('post:')&&draft.site.posts?.find(post=>post.id===target.slice(5))?.author!==publisher.actor&&await db.prepare(`SELECT 1 FROM pane_door_grants g
  JOIN pane_api_tokens t ON t.id=g.token JOIN oa_operators o ON o.id=t.operator_id WHERE g.token=? AND o.role NOT IN ('owner','admin')`).bind(publisher.agent).first())
  // Through the Business an agent reads what its person reads. A grant the owner issued for named posts says so itself.
  throw new PublishingError('The person this agent acts for cannot read this post. Ask its author, or an owner or admin.',403)
 return {target,revision:draft.id,version:current.version,hash:draft.hash,copy:selectedCopy(draft.site,target)}
}

const dateStates=['open','pending','scheduled','replaced','cancelled','denied','stale','missed','refused','published']
export async function dates(db:D1Database,publisher:Publisher,query:URLSearchParams,secret:string){
 const id=query.get('id'),target=query.get('target'),state=query.get('state'),cursor=query.get('cursor')
 const size=query.get('limit')??'20'
 if([...query.keys()].some(k=>!['id','target','state','cursor','limit'].includes(k)||query.getAll(k).length!==1)||
  id!==null&&(!id||query.size!==1)||target!==null&&!concreteTarget(target)||
  state!==null&&!dateStates.includes(state)||!/^([1-9]\d?|100)$/.test(size))
  throw new PublishingError('Use id alone or limit 1–100, state, exact target and the returned cursor.',400)
 const current=await authority(db,publisher,target??undefined)
 const scopes:string[]=JSON.parse(current.scopes)
 const limit=Number(size)
 // Keep the existing insertion order. Sign the last visible ID, never a global
 // sequence. The anchor still works after a decision removes it from the view.
 const sign=(anchor:string)=>createHmac('sha256',secret).update('pane-dates-v1\0'+JSON.stringify([
  publisher.agent,publisher.generation,current.scopes,state,target,anchor])).digest('base64url')
 const where=['agent=?'],args=[publisher.agent]
 if(cursor!==null){
  const parts=/^([a-f0-9-]{36})\.([\w-]{43})$/.exec(cursor)
  if(!parts||!timingSafeEqual(Buffer.from(parts[2]),Buffer.from(sign(parts[1]))))
   throw new PublishingError('Invalid dates cursor. Restart with the current grant and filters.',400)
  where.push('rowid < (SELECT rowid FROM pane_publisher_dates WHERE agent=? AND id=?)')
  args.push(publisher.agent,parts[1])
 }
 if(id){where.push('id=?');args.push(id)}
 if(target){where.push('target=?');args.push(target)}
 if(state==='open')where.push("state IN ('pending','scheduled')")
 else if(state){where.push('state=?');args.push(state)}
 // Only whole ID segments can be wildcards. Both forms have fixed arity
 // and IDs contain no glob metacharacters. Filter before the lookahead.
 const own=scopes.includes('posts:schedule')
 if(own){
  where.push("EXISTS(SELECT 1 FROM pane_post_writes w WHERE w.agent=pane_publisher_dates.agent AND target='post:'||w.post_id)")
 }else{
  where.push("EXISTS(SELECT 1 FROM json_each(?) WHERE ('date:'||target) GLOB value)")
  args.push(current.scopes)
 }
 // Recheck the grant in the same read transaction as both the rows and
 // the lookahead. A concurrent scope change must not expose either.
 const [access,page]=await db.batch([
  db.prepare(`SELECT 1 FROM pane_current_publishers p JOIN pane_api_tokens t ON t.id=p.id
   JOIN pane_agent_control c ON c.generation=? WHERE p.id=? AND p.operator_id=? AND t.scopes=?
   AND (p.expires_at=0 OR p.expires_at>?)`).bind(publisher.generation,publisher.agent,publisher.actor,current.scopes,Date.now()),
  db.prepare(`SELECT id,target,revision,hash,version,due,state,replaces,reason,finished_at,result_revision
   FROM pane_publisher_dates WHERE ${where.join(' AND ')} ORDER BY rowid DESC LIMIT ?`).bind(...args,limit+1)])
 if(!access.results.length)throw new PublishingError('This publisher no longer has access.',403)
 const rows=page.results as DateRow[]
 const dates=rows.slice(0,limit).filter(row=>own||permits(scopes,row.target)).map(summary)
 if(id){
  if(!dates.length)throw new PublishingError('Date not found.',404)
  return {dates}
 }
 const last=dates.at(-1)
 return {dates,limit,state,target,cursor,next:last&&rows.length>limit?last.id+'.'+sign(last.id):null}
}

// Native unapproved dates and pending expiries reserve the target too.
const available=`NOT EXISTS(SELECT 1 FROM pane_post_schedules WHERE 'post:'||post_id=?
 AND cancelled_at IS NULL AND expired_at IS NULL AND (executed_at IS NULL OR end_at IS NOT NULL))
 AND NOT EXISTS(SELECT 1 FROM pane_item_schedules WHERE 'item:'||collection_id||':'||item_id=?
 AND cancelled_at IS NULL AND expired_at IS NULL AND (executed_at IS NULL OR ends_at IS NOT NULL))`

// Ask the native publisher for its selective preview only. The sponsor must
// still be an owner. No human schedule is inserted, claimed or cancelled.
async function validate(db:D1Database,publisher:Publisher,plan:Plan,effect?:number){
 const current=await authority(db,publisher,plan.target)
 if(current.publication!==plan.policy||current.scopes!==plan.scopes)throw conflict()
 if(current.expires_at&&Math.max(plan.due,effect??0)>=current.expires_at)throw new PublishingError('Date outside grant lifetime.',403)
 const [source,draft,live]=await Promise.all([snapshot(db,plan.revision),snapshot(db,current.draft),snapshot(db,current.live)])
 if(!source||!draft||!live||isProtected(source.site)||isProtected(live.site)||source.hash!==plan.hash||
  await contentHash(source.site)!==plan.hash||await contentHash(live.site)!==live.hash)throw conflict()
 if(current.postHash){
  const scopes:string[]=JSON.parse(current.scopes)
  checkSubmission(scopes,plan.target,current.postHash,source.site,live.site)
  checkSubmission(scopes,plan.target,current.postHash,draft.site,live.site)
 }
 const copy=selectedCopy(source.site,plan.target)
 if(JSON.stringify(copy)!==JSON.stringify(selectedCopy(draft.site,plan.target)))throw conflict()
 const [kind,parent,id]=plan.target.split(':'),base=draft.id
 const options={source,preview:true,previewAt:effect}
 const preview=kind==='post'
  ?await postPreview(source,live,parent,source.site.posts!.find(p=>p.id===parent)!.review!,publisher.actor,
    Math.max(effect??Date.now(),Date.parse(draft.created_at)+1))
  :await publishCollectionItem(db,current.issued_by,{base,collection:parent,id},options)
 // Native publication can introduce the first post/item in its container.
 // Never change settings of an existing blog or collection as a side effect.
 const shared=(site:Site)=>JSON.stringify([
  site.collections?.filter(c=>live.site.collections?.some(old=>old.id===c.id)).map(({items,...fields})=>fields)??[],
  site.blogs?.filter(b=>live.site.blogs?.some(old=>old.id===b.id)).sort((a,b)=>a.id.localeCompare(b.id))??[],
  site.libraryFiles??[],site.redirects??[],site.navigation])
 if(shared(preview.site)!==shared(live.site))throw new PublishingError('Publish shared blog, collection, file or navigation changes separately.')
 const checks=[
  publisherCheck(db,publisher,current,{classes:['external','live'],decision:plan.policy,target:plan.target,revision:plan.revision,due:plan.due,dateEffect:effect===undefined?undefined:plan.id},undefined,plan.revision),
  db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(
   SELECT 1 FROM pane_api_tokens t JOIN pane_revisions r ON r.id=? JOIN pane_revisions l ON l.id=?
   JOIN pane_state s ON s.id=1 AND s.live=l.id
   WHERE EXISTS(SELECT 1 FROM pane_approvals WHERE revision=l.id)
   AND NOT EXISTS(SELECT 1 FROM pane_revoked_revisions WHERE revision=l.id)
   AND t.id=? AND t.issued_by=? AND r.hash=? AND r.site=? AND l.hash=? AND l.site=?
   AND (t.expires_at=0 OR t.expires_at>?) AND ${available}
  ) WHERE id=1`).bind(source.id,live.id,publisher.agent,current.issued_by,plan.hash,JSON.stringify(source.site),live.hash,JSON.stringify(live.site),
   Math.max(plan.due,effect??0),plan.target,plan.target)]
 return {checks,preview,draft,current}
}

export async function proposeDate(db:D1Database,publisher:Publisher,input:Record<string,unknown>){
 onlyFields(input,['target','revision','hash','version','at','replace'])
 const {target,revision,hash,version,at,replace=''}=input
 if(typeof target!=='string'||typeof revision!=='string'||typeof hash!=='string'||typeof version!=='number'||!Number.isSafeInteger(version)||
  typeof replace!=='string'||input.replace==='')
  throw new PublishingError('Send the exact target, version, revision, hash and future UTC instant.',400)
 const current=await authority(db,publisher,target)
 const due=futureInstant(at)
 const prior=await db.prepare('SELECT * FROM pane_publisher_dates WHERE revision=? AND target=? AND replaces=?')
  .bind(revision,target,replace).first<Plan>()
 if(prior){
  if(prior.agent!==publisher.agent||prior.hash!==hash||prior.version!==version||prior.due!==due||!['pending','scheduled'].includes(prior.state))throw conflict()
  return summary(prior)
 }
 // A yes can come days later. What else changed by then does not matter: validate compares this copy with the draft of now.
 if(!replace&&(version>current.version||version===current.version&&current.draft!==revision))throw conflict()
 if(!await db.prepare('SELECT 1 WHERE '+available).bind(target,target).first())
  throw new PublishingError('A human date or expiry reserves this target. Ask the owner to resolve it.')
 const plan:Plan={id:crypto.randomUUID(),reviewer:null,agent:publisher.agent,target,revision,hash,version,generation:publisher.generation,
  policy:current.publication,scopes:current.scopes,due,replaces:replace,state:current.publication==='review'?'pending':'scheduled',
  reason:null,finished_at:null,result_revision:null}
 const previous=replace?await db.prepare('SELECT * FROM pane_publisher_dates WHERE id=? AND agent=?')
  .bind(replace,publisher.agent).first<Plan>():null
 if(replace&&(!previous||previous.target!==target||previous.revision!==revision||previous.hash!==hash||
  previous.version!==version||previous.due===due||!['pending','scheduled'].includes(previous.state)))throw conflict()
 const validated=await validate(db,publisher,plan).catch(error=>{throw explained(error,409)})
 if(!replace&&validated.current.version!==current.version)throw conflict()
 const {checks}=validated
 if(previous)checks.push(unchanged(db,previous),db.prepare(future).bind(previous.due),
  db.prepare("UPDATE pane_publisher_dates SET state='replaced' WHERE id=?").bind(previous.id))
 await db.batch([...checks,db.prepare(future).bind(due),
  db.prepare(`INSERT INTO pane_publisher_dates(id,agent,target,revision,hash,version,generation,policy,scopes,due,replaces,state)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).bind(plan.id,plan.agent,target,revision,hash,version,plan.generation,plan.policy,plan.scopes,due,replace,plan.state)])
 return summary(plan)
}

async function checked(db:D1Database,plan:Plan,effect?:number){
 const token=await db.prepare('SELECT operator_id FROM pane_api_tokens WHERE id=?').bind(plan.agent).first<{operator_id:string}>()
 if(!token)throw conflict()
 const publisher={agent:plan.agent,actor:token.operator_id,generation:plan.generation}
 return {...await validate(db,publisher,plan,effect),actor:publisher.actor}
}
function unchanged(db:D1Database,plan:Plan){
 return db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(SELECT 1 FROM pane_publisher_dates
  WHERE id=? AND agent=? AND state=? AND target=? AND revision=? AND hash=? AND due=? AND policy=? AND scopes=? AND generation=? AND version=?) WHERE id=1`)
  .bind(plan.id,plan.agent,plan.state,plan.target,plan.revision,plan.hash,plan.due,plan.policy,plan.scopes,plan.generation,plan.version)
}
export async function changeDate(db:D1Database,principal:OwnerProof|Publisher,verb:string,input:Record<string,unknown>){
 const agent='agent' in principal
 onlyFields(input,agent?['id']:['id','target','revision','hash','at'])
 if(typeof input.id!=='string'||!input.id)throw new PublishingError('Choose an exact date.',400)
 const plan=await db.prepare('SELECT * FROM pane_publisher_dates WHERE id=?').bind(input.id).first<Plan>()
 if(!plan||!['pending','scheduled'].includes(plan.state))throw conflict()
 const checks=[unchanged(db,plan)]
 if(agent){
  if(verb!=='cancel'||plan.agent!==principal.agent)throw conflict()
  checks.push(publisherCheck(db,principal,await authority(db,principal,plan.target),{decision:'cancel'}))
 }else{
  if(plan.target!==input.target||plan.revision!==input.revision||plan.hash!==input.hash||new Date(plan.due).toISOString()!==input.at)throw conflict()
  checks.push(ownerCheck(db,principal))
  if(verb!=='cancel'&&(plan.state!=='pending'||plan.policy!=='review'))throw conflict()
  if(verb==='approve')checks.push(...(await checked(db,plan).catch(error=>{throw explained(error,409)})).checks,db.prepare(future).bind(plan.due))
 }
 const state=verb==='approve'?'scheduled':verb==='deny'?'denied':'cancelled'
 await db.batch([...checks,db.prepare(`UPDATE pane_publisher_dates SET state=?,reviewer=?,reviewer_version=(SELECT version FROM oa_operators WHERE id=?) WHERE id=?`)
  .bind(state,verb==='approve'?principal.actor:null,principal.actor,plan.id)])
 return {id:plan.id,state}
}

async function execute(db:D1Database,plan:Plan,now:number){
 const {checks,actor,preview,draft,current}=await checked(db,plan,now)
 const at=Math.max(now,Date.parse(draft.created_at)+1)
 const published={...preview,actor,created_at:new Date(at).toISOString()}
 const known=new Set(draft.site.media?.map(asset=>asset.id))
 const additions=preview.site.media?.filter(asset=>!known.has(asset.id))??[]
 const site=normalizeSite({...draft.site,...(plan.target.startsWith('post:')?{blogPosts:preview.site.blogPosts}:{}),
  ...(additions.length?{media:[...(draft.site.media??[]),...additions]}:{})})
 const writer=current.postHash?draft.site.posts!.find(p=>'post:'+p.id===plan.target)!.author:actor
 const retained={id:crypto.randomUUID(),site,actor:writer,hash:await contentHash(site),created_at:new Date(at+1).toISOString()}
 await db.batch([...checks,unchanged(db,plan),
  db.prepare(`UPDATE pane_audit_context SET actor=?,valid=EXISTS(
   SELECT 1 FROM pane_publisher_dates d WHERE d.id=? AND d.state='scheduled'
   AND (d.policy='autonomous' OR EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=d.reviewer
     AND o.status='active' AND o.role='owner' AND o.version=d.reviewer_version))
   AND MAX(?,unixepoch('subsec')*1000,COALESCE((SELECT scheduled_at FROM pane_schedule_clock WHERE id=1),0))<d.due+?
  ) WHERE id=1`).bind(actor,plan.id,now,windowMs),
  db.prepare("UPDATE pane_publisher_dates SET state='published',finished_at=?,result_revision=?,reason=NULL WHERE id=?").bind(now,published.id,plan.id),
  revisionStatement(db,published,'agent'),
  ...approvalStatements(db,{id:crypto.randomUUID(),actor:plan.reviewer??actor,action:'publish',revision:published.id,created_at:published.created_at,via:plan.policy}),
  revisionStatement(db,retained)])
}
export async function runDates(db:D1Database,now:number){
 const due=await db.prepare("SELECT * FROM pane_publisher_dates WHERE state IN ('pending','scheduled') AND due<=? ORDER BY due,id").bind(now).all<Plan>()
 const failures:unknown[]=[]
 for(const plan of due.results){
  const effective=Math.max(now,Date.now())
  const finish=(state:string,reason:string)=>db.prepare(`UPDATE pane_publisher_dates SET state=?,reason=?,finished_at=?
   WHERE id=? AND state=?`).bind(state,reason,effective,plan.id,plan.state).run()
  if(plan.state==='pending'||effective>=plan.due+windowMs){
   await finish('missed',plan.state==='pending'?'Review incomplete at deadline':'Publication window passed')
   continue
  }
  try{await execute(db,plan,effective)}
  catch(error){
   if(error instanceof PublishingError)await finish('refused','Copy or authority changed. Read the current copy.')
   else{
    const changed=await db.prepare("UPDATE pane_publisher_dates SET reason='Interrupted. Retrying within publication window.' WHERE id=? AND state='scheduled'").bind(plan.id).run()
    if(changed.meta.changes)failures.push(error)
   }
  }
 }
 if(failures.length)throw new AggregateError(failures,'Date sweep interrupted.')
}
