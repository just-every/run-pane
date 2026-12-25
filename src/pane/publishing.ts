import { blogPostPath } from './post-links'
import { approvalStatements, contentHash, publicationTarget, revision, revisionForDraft, revisionStatement } from './content'
import { usDefaults } from './locale'
import type { Page, Revision, Site } from './model'
import { withReplySentences } from './reply-sentence'
import { applyCopy, checkedCopy, earlierCopy, explained, firstClock, leftOutOfEarlier, onlyPostWork, publicGallery, checkPublicationScope, publicationClasses, publisherCopy, PublishingError, withoutDrafted, written } from './publisher-content'
import { namesMeasurement } from './publisher-measurement'
import { firstWebsite, setupDraft } from './starter'
import { ownerCheck, type Action, type OwnerProof, type Policy } from './publisher-control'

export type Publisher={agent:string;actor:string;generation:number}
type State={issued_by:string;scopes:string;publication:Policy;version:number;rollback_allowed:number;expires_at:number;prepared:string|null;prepared_version:number|null;draft:string|null;live:string|null;was_live:number}
type RequestRow={id:string;agent:string;action:Action;revision:string;version:number;state:string}
export type Publication=
 // approvedBy: the person who approved this exact call at the Business door.
 | {publisher:Publisher;action:Action;revision:string;version:number;approvedBy?:string}
 | {owner:OwnerProof;id:string;revision:string;decision:'approve'|'deny'}

const stale=()=>new PublishingError('The draft, live site or authority changed. Read status and prepare again.')
export async function publisherState(db:D1Database,publisher:Publisher){
 const row=await db.prepare(`SELECT p.*,t.issued_by,t.scopes,c.version,s.live,
  (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1) AS draft,
  EXISTS(SELECT 1 FROM pane_approvals) AS was_live
  FROM pane_current_publishers p JOIN pane_api_tokens t ON t.id=p.id JOIN pane_agent_control c ON c.generation=?
  LEFT JOIN pane_state s ON s.id=1 WHERE p.id=? AND p.operator_id=? AND (p.expires_at=0 OR p.expires_at>?)`)
  .bind(publisher.generation,publisher.agent,publisher.actor,Date.now()).first<State>()
 if(!row)throw new PublishingError('This publisher no longer has access.',403)
 return row
}

export async function publisherStatus(db:D1Database,publisher:Publisher,query:URLSearchParams){
 const offset=Number(query.get('offset')??0)
 if(!Number.isSafeInteger(offset)||offset<0||query.getAll('offset').length>1)throw new PublishingError('Use a nonnegative offset.',400)
 const current=await publisherState(db,publisher)
 const scopes:string[]=JSON.parse(current.scopes)
 if(scopes.includes('posts:write')){
  if(query.size)throw new PublishingError('Post status takes no filters. Use dates for history.',400)
  const commands=['posts','post-save','post-submit']
  if(scopes.includes('posts:schedule'))commands.push('date-copy','date','dates','cancel-date','verify')
  return {version:current.version,draft:current.draft?{id:current.draft}:null,live:current.live?{id:current.live}:null,
   publishing:{scopes,policy:current.publication,rollback:false,expiresAt:current.expires_at||null,commands}}
 }
 const requests=await db.prepare(`SELECT id,action,revision,state,created_at FROM pane_publication_requests
  WHERE agent=? ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET ?`).bind(publisher.agent,offset).all()
 const history=current.rollback_allowed?await db.prepare(`SELECT revision,MAX(created_at) AS lastLive
  FROM pane_approvals WHERE revision NOT IN (SELECT revision FROM pane_revoked_revisions)
  GROUP BY revision ORDER BY lastLive DESC,revision DESC LIMIT 51 OFFSET ?`).bind(offset).all():null
 const scheduled=current.prepared&&await db.prepare('SELECT 1 FROM pane_publisher_schedules WHERE agent=? AND version=?').bind(publisher.agent,current.version).first()
 const denied=current.prepared&&await db.prepare(`SELECT 1 FROM pane_publication_requests
  WHERE agent=? AND action='publish' AND revision=? AND state='denied'`).bind(publisher.agent,current.prepared).first()
 return {version:current.version,draft:current.draft?{id:current.draft}:null,live:current.live?{id:current.live}:null,
  publishing:{scopes,policy:current.publication,rollback:!!current.rollback_allowed,expiresAt:current.expires_at||null,
   publishable:!scheduled&&!denied&&current.prepared_version===current.version?current.prepared:null,
   commands:[
    ...(scopes.includes('site:schedule')&&scopes.some(s=>s.startsWith('date:'))?['date-copy','date','dates','cancel-date']:[]),
    ...(scopes.includes('site:schedule')?['schedules','schedule','cancel-schedule']:[]),
    ...(scopes.includes('site:media')?['library']:[]),'pages','prepare','preview','publish','verify',...(history?['rollback']:[])]},
  offset,requests:requests.results.slice(0,20),nextRequests:requests.results.length>20?offset+20:null,
  history:history?.results.slice(0,50),nextHistory:history&&history.results.length>50?offset+50:null}
}

export async function verifyPublication(db:D1Database,publisher:Publisher,id:string,served?:Revision|null){
 const current=await publisherState(db,publisher)
 if(current.live!==id)throw new PublishingError('The requested revision is not live.')
 if(served!==undefined){
  const row=await db.prepare('SELECT hash FROM pane_revisions WHERE id=?').bind(id).first<{hash:string}>()
  if(!row||served?.id!==id||served.hash!==row.hash)
   throw new PublishingError('The public snapshot differs from the live record. Ask the owner to verify Sites.')
 }
 const scopes:string[]=JSON.parse(current.scopes)
 if(scopes.includes('posts:write')){
  const plan=await db.prepare(`SELECT target,revision FROM pane_publisher_dates
   WHERE agent=? AND result_revision=? AND state='published'`).bind(publisher.agent,id).first<{target:string;revision:string}>()
  if(!plan||!scopes.includes('posts:schedule'))throw new PublishingError('Choose this grant’s published date result.',403)
  const live=served??await snapshot(db,id)
  const post=live?.site.blogPosts?.find(p=>'post:'+p.id===plan.target)
  const source=await snapshot(db,plan.revision)
  if(!live||!post||await contentHash(live.site)!==live.hash||!scopes.includes('blog:'+post.blog)||post.sourceReview!==source?.site.posts?.find(p=>p.id===post.id)?.review)
   throw new PublishingError('The published post differs from the scheduled copy.')
  return {verified:true,revision:id,target:plan.target,path:blogPostPath(live.site,post),version:current.version,liveSince:await liveSince(db,id)}
 }
 return {verified:true,revision:id,path:'/site',version:current.version,liveSince:await liveSince(db,id)}
}

// When this revision last became the live one. Approvals are the record of each
// change; without one the time is unknown, never guessed.
async function liveSince(db:D1Database,id:string){
 const row=await db.prepare(`SELECT MIN(created_at) AS at FROM pane_approvals WHERE revision=?1
  AND created_at>COALESCE((SELECT MAX(created_at) FROM pane_approvals WHERE revision!=?1),'')`).bind(id).first<{at:string|null}>()
 return row?.at??null
}

// The version changes even on native writes and Stop/resume. SQL evaluates this
// fence inside the same transaction as the edit, hold or live pointer change.
export function publisherCheck(db:D1Database,publisher:Publisher,current:State,details:object,action?:Action,id?:string){
 return db.prepare(`UPDATE pane_audit_context SET agent=?,decision=?,valid=EXISTS(
   SELECT 1 FROM pane_current_publishers p JOIN pane_api_tokens t ON t.id=p.id JOIN pane_agent_control c ON c.version=? AND c.generation=?
   WHERE p.id=? AND p.operator_id=? AND p.publication=? AND t.scopes=? AND (p.expires_at=0 OR p.expires_at>?)
   AND (?!='publish' OR (p.prepared=? AND p.prepared_version=c.version
     AND p.prepared=(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)))
   AND (?!='rollback' OR (p.rollback_allowed=1 AND EXISTS(SELECT 1 FROM pane_approvals WHERE revision=?)))
   AND NOT EXISTS(SELECT 1 FROM pane_revoked_revisions WHERE revision=?)
  ) WHERE id=1`).bind(publisher.agent,JSON.stringify(details),current.version,publisher.generation,
   publisher.agent,publisher.actor,current.publication,current.scopes,Date.now(),action??'',id??'',action??'',id??'',id??'')
}

export async function snapshot(db:D1Database,id:string|null){
 if(!id)return null
 const row=await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first()
 if(!row)throw stale()
 return revision(row)
}

async function copyBase(db:D1Database,current:State){
 if(current.was_live&&!current.live)throw new PublishingError('The site is offline. The owner must restore publication.',403)
 const live=await snapshot(db,current.live)
 if(!current.draft||current.draft===current.live)return {base:live,live}
 const draft=await snapshot(db,current.draft)
 // Private posts live in the newest draft. Carry them so a page preparation
 // never drops a writer's work, whichever copy it starts from.
 const fresh=live&&draft?.site.posts?{...live,site:{...live.site,posts:draft.site.posts}}:live
 // What was meant for its own day is no part of the next piece of work: that would go public with it, even after a no to that day or no answer.
 // A request that is over has lost its arguments and still names its version.
 const dated=live&&draft&&await db.prepare(`SELECT 1 FROM pane_publisher_schedules WHERE revision=?1 UNION ALL SELECT 1 FROM pane_unanswered_dates WHERE revision=?1 AND target IS NULL
  UNION ALL SELECT 1 FROM agent_door_approvals WHERE json_extract(saved,'$.tool')='pane.site.schedule' AND ?1 IN (json_extract(saved,'$.args.revision'),json_extract(saved,'$.summary.nativeTarget.id')) LIMIT 1`).bind(draft.id).first()
 if(!dated&&current.prepared_version===current.version&&current.prepared===draft?.id)return {base:draft,live}
 const setup=!live&&draft?await setupDraft(db,draft):null
 if(setup)return {base:null,live,setup}
 // Following rollback or a cancelled request, begin again from live. Never
 // silently make another editor's unfinished work part of an agent publication.
 // Post saves on top of live or of an agent preparation hold no page work.
 if(!draft?.via&&!await db.prepare('SELECT 1 FROM pane_approvals WHERE revision=?').bind(current.draft).first()){
  const prior=await db.prepare("SELECT id FROM pane_revisions WHERE via='agent' ORDER BY created_at DESC,id DESC LIMIT 1").first<{id:string}>()
  if(!draft||![live,await snapshot(db,prior?.id??null)].some(row=>row&&onlyPostWork(draft.site,row.site)))
   throw new PublishingError('A person saved changes in Pane that are not public yet, also when they only put a page in the trash. Until those are published you cannot prepare pages. Ask the owner to open Sites, read what the draft changes, take out under Pages what should not go out, and press Approve & publish. If none of it should go out, Throw this draft away on the same page makes the live website the draft again.')
 }
 return {base:fresh,live}
}

export async function publisherLibrary(db:D1Database,publisher:Publisher){
 const current=await publisherState(db,publisher)
 if(!JSON.parse(current.scopes).includes('site:media'))throw new PublishingError('This grant does not include media.',403)
 const live=await snapshot(db,current.live)
 return {version:current.version,revision:current.live,assets:live?[...publicGallery(live.site).values()]:[]}
}

const currency=(site:Site|undefined)=>site?.locale?.currency??usDefaults.currency
/** Null until somebody names it. Pane then shows every time in New York time. */
const zone=(site:Site|undefined)=>site?.automations?.timeZone??null

/** Current copy, or with a rollback grant the copy of an earlier live revision.
 * That copy goes back through prepare, so posts published since stay live. */
export async function publisherPages(db:D1Database,publisher:Publisher,revision:string|null=null){
 const current=await publisherState(db,publisher)
 const {base,setup}=await copyBase(db,current)
 if(setup&&revision===null)return {version:current.version,revision:setup.id,currency:currency(setup.site),timeZone:zone(setup.site),site:publisherCopy(setup.site,JSON.parse(current.scopes)),
  setup:'Setup saved this private draft from the company’s details. Nobody published it. Your first prepare replaces all of its pages, so send every page the website needs. Its language, currency and time zone stay.'}
 if(revision!==null){
  if(!current.rollback_allowed)throw new PublishingError('This grant does not include rollback.',403)
  const earlier=await publicationTarget(db,revision,'rollback').catch(error=>{
   throw explained(error,400,'Choose a revision from history in status. ')
  })
  if(!base)throw stale()
  return {version:current.version,revision:earlier.id,currency:currency(base.site),site:earlierCopy(earlier.site,base.site,JSON.parse(current.scopes)),leftOut:leftOutOfEarlier(earlier.site,base.site)}
 }
 return {version:current.version,revision:base?.id??null,currency:currency(base?.site),timeZone:zone(base?.site),site:base?publisherCopy(base.site,JSON.parse(current.scopes)):null}
}

export async function preparePublication(db:D1Database,publisher:Publisher,version:number,given:Site,website:string){
 const current=await publisherState(db,publisher)
 if(version!==current.version)throw stale()
 const {base:start,live,setup}=await copyBase(db,current),scopes:string[]=JSON.parse(current.scopes)
 // A page prepared for later must not hold back everything else. The agent takes it out and prepares it again when its time comes.
 const {leaveOut,timeZone,...rest}=(given??{}) as Site&{leaveOut?:unknown;timeZone?:unknown},leaving=leaveOut!==undefined
 const base=leaving?start&&{...start,site:withoutDrafted(start.site,live?.site??null,leaveOut,scopes)!}:start
 if(leaving&&!base)throw new PublishingError('There is no draft to take a page out of.',400)
 // What the website counts can change without naming a page, and so can the time zone and a page that leaves the draft.
 const alone=leaving||!!base&&timeZone!==undefined
 const input:Site=given&&(alone||rest.pages===undefined&&namesMeasurement(given))?{...rest,pages:rest.pages??[]}:given&&rest
 const clock=timeZone===undefined?{}:firstClock(base?.site??setup?.site,timeZone)
 const merged={...applyCopy(base?.site??null,input,scopes,website,alone),...clock}
 const copy=checkedCopy(setup?firstWebsite(setup.site,merged):merged,input)
 // The first site, or forms this grant manages and this copy names.
 const named=(page:Page)=>!base||scopes.includes('site:forms')&&(input.pages.some(edit=>edit.slug===page.slug)||!!input.forms?.some(form=>form.id===page.formId))
 const site=withReplySentences(copy,named)
 const head=await db.prepare('SELECT MAX(created_at) AS at FROM pane_revisions').first<{at:string|null}>()
 const at=new Date(Math.max(Date.now(),head?.at?Date.parse(head.at)+1:0)).toISOString()
 const draft=await revisionForDraft(db,publisher.actor,site,at).catch(error=>{throw explained(error)})
 checkPublicationScope(draft.site,live?.site??null,JSON.parse(current.scopes))
 const saved=written(()=>revisionStatement(db,draft,'agent'))
 await db.batch([
  publisherCheck(db,publisher,current,{classes:['standard'],decision:'draft'}),
  saved,
  db.prepare('UPDATE pane_api_tokens SET prepared=?,prepared_version=(SELECT version FROM pane_agent_control) WHERE id=?')
   .bind(draft.id,publisher.agent),
 ])
 return {id:draft.id,version:version+1,state:'draft',classes:['standard']}
}

async function pending(db:D1Database,input:Extract<Publication,{owner:OwnerProof}>){
 const row=await db.prepare(`SELECT r.*,t.operator_id,c.generation FROM pane_publication_requests r
  JOIN pane_api_tokens t ON t.id=r.agent JOIN pane_agent_control c ON c.id=1
  WHERE r.id=? AND r.revision=? AND r.state='pending'`).bind(input.id,input.revision)
  .first<RequestRow&{operator_id:string;generation:number}>()
 if(!row)throw new PublishingError('Review is no longer pending for this revision.')
 return {publisher:{agent:row.agent,actor:row.operator_id,generation:row.generation},action:row.action,version:row.version}
}

/** Shared D1/PaneLive entry. Only the owner can resolve a hold. Approval and
 * publication are one effect, so there is no reusable permission to redeem. */
export async function decidePublication(db:D1Database,input:Publication):Promise<{result:object;live?:Revision;status:number}>{
 const reviewing='owner' in input
 const {publisher,action,version}=reviewing?await pending(db,input):input
 const current=await publisherState(db,publisher),id=input.revision
 if(action==='publish'&&await db.prepare('SELECT 1 FROM pane_publisher_schedules WHERE agent=? AND version=?').bind(publisher.agent,version).first())
  throw new PublishingError('This preparation was used for scheduling. Inspect schedules or prepare again.')
 if(action==='rollback'&&!current.rollback_allowed)throw new PublishingError('This grant does not include rollback.',403)
 if(current.version!==version||current.live===id)throw stale()
 if(!current.live&&current.was_live)throw new PublishingError('The owner must restore the offline site.',403)
 if(action==='publish'&&(current.prepared!==id||current.prepared_version!==version||current.draft!==id))throw stale()
 const policy=current.publication
 if(reviewing&&policy!=='review')throw stale()
 const target=await publicationTarget(db,id,action).catch(error=>{throw explained(error)})
 const live=await snapshot(db,current.live)
 checkPublicationScope(target.site,live?.site??null,JSON.parse(current.scopes),action)
 const classes=publicationClasses(target.site,live?.site),now=new Date().toISOString()
 const checks=[publisherCheck(db,publisher,current,{classes,decision:policy},action,id)]
 if(action==='publish')checks.push(db.prepare(`UPDATE pane_audit_context SET valid=NOT EXISTS(
  SELECT 1 FROM pane_publisher_schedules WHERE agent=? AND version=?) WHERE id=1`).bind(publisher.agent,version))
 const approver=reviewing?input.owner.actor:input.approvedBy,actor=approver??publisher.actor
 const event=(decision:string)=>db.prepare(`INSERT INTO pane_activity(actor,agent,action,subject,created_at,details)
    VALUES(?,?,?,?,?,?)`).bind(actor,publisher.agent,action+'.'+decision,'revision:'+id,now,JSON.stringify({classes,decision}))
 if(policy==='review'&&!reviewing){
  const prior=await db.prepare('SELECT id,state FROM pane_publication_requests WHERE agent=? AND version=? AND action=? AND revision=?')
   .bind(publisher.agent,version,action,id).first<RequestRow>()
  if(prior?.state==='denied')throw new PublishingError('The owner denied this request.',403)
  const request=prior?.id??crypto.randomUUID()
  if(!prior)await db.batch([...checks,
   db.prepare(`INSERT INTO pane_publication_requests(id,agent,action,revision,version,state,created_at)
     VALUES(?,?,?,?,?,'pending',?)`).bind(request,publisher.agent,action,id,version,now),event('pending')])
  return {status:202,result:{state:'pending',action,request,revision:id,classes}}
 }
 if(reviewing){
  const decision=input.decision==='deny'?'denied':'approved'
  checks.push(ownerCheck(db,input.owner),
   db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(SELECT 1 FROM pane_publication_requests
     WHERE id=? AND agent=? AND action=? AND revision=? AND version=? AND state='pending') WHERE id=1`)
    .bind(input.id,publisher.agent,action,id,version),
   db.prepare('UPDATE pane_publication_requests SET state=? WHERE id=?').bind(decision,input.id),
   event(decision))
  if(decision==='denied'){
   await db.batch(checks)
   return {status:200,result:{state:decision,action,revision:id}}
  }
 }
 await db.batch([...checks,...approvalStatements(db,{id:crypto.randomUUID(),action,revision:id,actor,created_at:now,via:approver?'review':policy})])
 return {status:200,live:target,result:{state:'live',action,revision:id,version:version+1,classes}}
}
