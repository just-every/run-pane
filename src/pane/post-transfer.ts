import {contentHash,revisionStatement} from './content'
import {ownerCheck,type OwnerProof,type publishingControls} from './publisher-control'
import {onlyFields,PublishingError} from './publisher-content'
import {digest,matchingBlog,newPostWriter,owned,workspace} from './publisher-posts'
import {publisherCheck,snapshot} from './publishing'

// Inserting any revision would stale these decisions. Never displace one
// (even for a different target) as a side effect of moving a draft.
const clear=`NOT EXISTS(SELECT 1 FROM pane_publication_requests WHERE state='pending')
 AND NOT EXISTS(SELECT 1 FROM pane_publisher_dates WHERE state IN ('pending','scheduled'))
 AND NOT EXISTS(SELECT 1 FROM pane_publisher_schedules WHERE state IN ('pending','scheduled'))`
const undated=(id:'?'|'w.post_id')=>`NOT EXISTS(SELECT 1 FROM pane_post_schedules WHERE post_id=${id}
 AND cancelled_at IS NULL AND expired_at IS NULL AND (executed_at IS NULL OR end_at IS NOT NULL))`
type Choice={base:string;version:number;blog:string;id:string;from:string;hash:string;title:string;successors:string[]}
type Controls=Awaited<ReturnType<typeof publishingControls>>

export async function transferChoices(db:D1Database,controls:Controls):Promise<Choice[]>{
 if(controls.stopped)return []
 const state=await db.prepare(`SELECT c.version,s.live,
  (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1) AS draft
  FROM pane_agent_control c JOIN pane_state s ON s.id=1 WHERE c.generation=? AND c.stopped=0 AND ${clear}`)
  .bind(controls.generation).first<{version:number;draft:string;live:string}>()
 if(!state)return []
 const [draft,live]=await Promise.all([snapshot(db,state.draft),snapshot(db,state.live)])
 if(!draft||!live)return []
 const {results}=await db.prepare(`SELECT agent,post_id,copy_hash FROM
  (SELECT agent,post_id,copy_hash,state,MAX(version) FROM pane_post_writes GROUP BY agent,post_id) w
  WHERE state='draft' AND copy_hash!='released' AND ${undated('w.post_id')}`).all<{agent:string;post_id:string;copy_hash:string}>()
 const sources=new Map(results.map(r=>[r.copy_hash,r]))
 const choices:Choice[]=[]
 for(const post of draft.site.posts??[]){
  if(post.state!=='draft'||post.review||live.site.blogPosts?.some(p=>p.id===post.id))continue
  const hash=digest(post),source=sources.get(hash)
  if(!source||source.post_id!==post.id||!owned(post,post.blog,hash))continue
  if(!matchingBlog(post.blog,draft.site,live.site))continue
  const successors=controls.grants.filter(g=>{
   const scopes:string[]=JSON.parse(g.scopes)
   return g.active&&g.id!==source.agent&&scopes.includes('posts:write')&&scopes.includes('blog:'+post.blog)
  }).map(g=>g.id)
  if(successors.length)choices.push({base:draft.id,version:state.version,blog:post.blog,id:post.id,
   from:source.agent,hash,title:post.content.title,successors})
 }
 return choices
}

export async function transferPost(db:D1Database,owner:OwnerProof,input:Record<string,any>){
 onlyFields(input,['generation','version','base','blog','id','hash','from','to','idempotency'])
 const {generation,version,base,blog,id,hash,from,to,idempotency}=input
 if(!Number.isSafeInteger(generation)||!Number.isSafeInteger(version)||
    [base,blog,id,hash,from,to,idempotency].some(v=>typeof v!=='string'||!v)||
    !/^[\w-]{1,100}$/.test(idempotency)||from===to)
  throw new PublishingError('Choose one exact draft, a different writer and a unique request key.',400)
 const target=await db.prepare('SELECT operator_id FROM pane_current_publishers WHERE id=?').bind(to).first<{operator_id:string}>()
 if(!target)throw new PublishingError('Choose an active post grant.',403)
 const publisher={agent:to,actor:target.operator_id,generation}
 const {current,draft,live,blog:allowed}=await workspace(db,publisher)
 if(allowed!==blog)throw new PublishingError('Choose a writer for this blog.',403)
 // These request namespaces are disjoint from the helper's hex digests.
 const request='transfer:'+digest([owner.actor,idempotency])
 const fingerprint=digest([generation,version,base,blog,id,hash,from,to])
 const prior=await db.prepare('SELECT fingerprint,revision FROM pane_post_writes WHERE request=?')
  .bind(request).first<{fingerprint:string;revision:string}>()
 const receipt=(revision:string)=>({base:revision,version:version+1,id,blog,from,to,state:'draft'})
 if(prior){
  if(prior.fingerprint!==fingerprint)throw new PublishingError('Request key already used for another transfer.')
  return receipt(prior.revision)
 }
 const post=draft.site.posts?.find(p=>p.id===id)
 if(version!==current.version||base!==draft.id||!post||!owned(post,blog,hash)||post.state!=='draft'||post.review||
    live.site.blogPosts?.some(p=>p.id===id))
  throw new PublishingError('Reload and select an exact unpublished working draft.')
 // Rotate only the private writer identity. Append a nonmatching receipt
 // for the old grant so restoring old bytes cannot restore its access on .21.
 post.author=newPostWriter()
 const created_at=new Date(Math.max(Date.now(),Date.parse(draft.created_at)+1)).toISOString()
 const row={id:crypto.randomUUID(),actor:owner.actor,site:draft.site,hash:await contentHash(draft.site),created_at}
 const details={decision:'post.transfer',post:id,blog,from,to,base,version}
 await db.batch([
  ownerCheck(db,owner),
  publisherCheck(db,publisher,current,details,undefined,base),
  db.prepare(`UPDATE pane_audit_context SET valid=(${clear} AND ${undated('?')} AND
   EXISTS(SELECT 1 FROM (SELECT copy_hash,state FROM pane_post_writes
    WHERE agent=? AND post_id=? ORDER BY version DESC LIMIT 1) WHERE state='draft' AND copy_hash=?))
   WHERE id=1`).bind(id,from,id,hash),
  revisionStatement(db,row),
  db.prepare(`INSERT INTO pane_post_writes(agent,request,fingerprint,post_id,copy_hash,revision,version,state)
   VALUES(?,?,?,?,'released',?,?,'draft'),(?,?,?,?,?,?,?,'draft')`)
   .bind(from,'release:'+request,fingerprint,id,row.id,version+1,to,request,fingerprint,id,digest(post),row.id,version+1),
 ])
 return receipt(row.id)
}
