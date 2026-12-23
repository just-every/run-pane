import {createHash} from 'node:crypto'
import {isProtected} from './access'
import {contentHash,revisionStatement} from './content'
import type {Revision,Site} from './model'
import {postChange,PostDenied,type Post} from './posts'
import {explained,onlyFields,PublishingError,written} from './publisher-content'
import {publisherCheck,publisherState,snapshot,type Publisher} from './publishing'

const denied=()=>new PublishingError('Choose a post and blog within this writing grant.',403)
const stale=()=>new PublishingError('Copy or authority changed. Read posts again before editing.')
export const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const author='post-agent:'
export const newPostWriter=()=>author+crypto.randomUUID()
type Receipt={post_id:string;copy_hash:string;fingerprint:string;revision:string;version:number;state:string}

function grantBlog(scopes:string[]){
 const blog=scopes.find(s=>s.startsWith('blog:'))?.slice(5)
 if(!blog||!scopes.includes('posts:write'))throw denied()
 return blog
}

// A token never inherits the sponsor's posts, even when the sponsor is the owner.
// If a native manager takes over a draft, keep their new work private too.
export function owned(post:Post,blog:string,hash?:string){
 return hash!==undefined&&!post.deleted&&post.blog===blog&&post.author.startsWith(author)&&digest(post)===hash
}
export async function lastPostHash(db:D1Database,agent:string,id:string){
 const receipt=await db.prepare('SELECT copy_hash FROM pane_post_writes WHERE agent=? AND post_id=? ORDER BY version DESC LIMIT 1')
  .bind(agent,id).first<{copy_hash:string}>()
 if(!receipt)throw denied()
 return receipt.copy_hash
}
export function matchingBlog(blog:string,draft:Site,live:Site){
 const settings=live.blogs?.find(b=>b.id===blog)
 if(!settings||isProtected(live)||isProtected(draft)||JSON.stringify(settings)!==JSON.stringify(draft.blogs?.find(b=>b.id===blog)))
  return
 return settings
}
function liveBlog(scopes:string[],draft:Site,live:Site){
 const settings=matchingBlog(grantBlog(scopes),draft,live)
 if(!settings)throw new PublishingError('The owner must confirm an open site and matching live blog settings.')
 return settings
}

export function checkSubmission(scopes:string[],target:string,hash:string,draft:Site,live:Site){
 const post=draft.posts?.find(p=>'post:'+p.id===target)
 if(!post||!owned(post,liveBlog(scopes,draft,live).id,hash))throw denied()
 if(post.state!=='review')throw new PublishingError('Submit this post first. Only submitted copy can get a time.')
}

export async function workspace(db:D1Database,publisher:Publisher){
 const current=await publisherState(db,publisher)
 const [draft,live]=await Promise.all([snapshot(db,current.draft),snapshot(db,current.live)])
 if(!draft||!live)throw new PublishingError('The owner must first publish the site and blog.')
 const settings=liveBlog(JSON.parse(current.scopes),draft.site,live.site)
 return {current,blog:settings.id,settings,draft,live}
}

export async function publisherPosts(db:D1Database,publisher:Publisher){
 const {current,blog,settings,draft}=await workspace(db,publisher)
 const [,writes]=await db.batch([
  publisherCheck(db,publisher,current,{decision:'read'},undefined,draft.id),
  db.prepare(`SELECT post_id,copy_hash,MAX(version) FROM pane_post_writes WHERE agent=? GROUP BY post_id`).bind(publisher.agent),
 ])
 const hashes=new Map((writes.results as Receipt[]).map(r=>[r.post_id,r.copy_hash]))
 const posts=(draft.site.posts??[]).filter(p=>owned(p,blog,hashes.get(p.id))).map(p=>{
  const {id,state,excerpt,categories,tags,byline,authorSlug,content:{slug,title,body}}=p
  return {id,state,excerpt,categories,tags,byline,authorSlug,content:{slug,title,body}}
 })
 return {base:draft.id,version:current.version,blog:settings,posts}
}

const result=(r:Receipt)=>({id:r.post_id,base:r.revision,version:r.version,state:r.state})
// Redirect offers belong to the revision, not to the copy, so validation leaves them out.
function outsidePost(site:Site,id:string){
 const {posts,redirectOffers,...rest}=site
 return JSON.stringify([rest,(posts??[]).filter(p=>p.id!==id)])
}

export async function writePost(db:D1Database,publisher:Publisher,input:Record<string,any>,submit:boolean){
 onlyFields(input,['base','version','blog','id','idempotency',
  ...(submit?[]:['content','byline','authorSlug','excerpt','categories','tags'])])
 const {base,version,id,idempotency}=input
 if(typeof base!=='string'||!base||!Number.isSafeInteger(version)||typeof input.blog!=='string'||
    (submit||id!==undefined)&&(typeof id!=='string'||!id)||
    typeof idempotency!=='string'||!/^[\w-]{1,100}$/.test(idempotency))
  throw new PublishingError('Supply base, version, blog, a unique idempotency key and the post id for edits or submission.',400)
 if(!submit){
  onlyFields(input.content,['slug','title','body'],'content')
  if(['slug','title','body'].some(key=>typeof input.content[key]!=='string'||!input.content[key].trim()))
   throw new PublishingError('Save a complete text post with a URL slug, title and body.',400)
 }
 const {current,blog,draft}=await workspace(db,publisher)
 if(blog!==input.blog)throw denied()
 const request=digest(idempotency),fingerprint=digest([submit,input])
 const prior=await db.prepare('SELECT * FROM pane_post_writes WHERE agent=? AND request=?').bind(publisher.agent,request).first<Receipt>()
 if(prior){
  if(prior.fingerprint!==fingerprint)throw new PublishingError('This request key already identifies a different post operation.')
  return result(prior)
 }
 if(base!==draft.id||version!==current.version)throw stale()
 const existing=draft.site.posts?.find(post=>post.id===id)
 if(id){
  if(!existing||!owned(existing,blog,await lastPostHash(db,publisher.agent,id)))throw denied()
 }
 const writer=existing?.author??newPostWriter()
 const {site,saved,unchanged}=await postChange(draft,writer,input,false,submit).catch(error=>{throw explained(error,error instanceof PostDenied?403:400)})
 if(unchanged)throw new PublishingError('Already submitted. Check posts and dates.')
 if(submit&&!saved.byline)throw new PublishingError('Save an explicit public byline before submitting.',400)
 if(outsidePost(site,saved.id)!==outsidePost(draft.site,saved.id))throw stale()
 // Addresses a person still has to decide about, such as a deleted post's, stay open.
 if(draft.site.redirectOffers)site.redirectOffers=draft.site.redirectOffers
 const created_at=new Date(Math.max(Date.now(),Date.parse(draft.created_at)+1)).toISOString()
 // Keep this a private workspace revision. A whole-site publisher must never
 // discard it as a disposable page preparation or redeem it for publication.
 const row:Revision={site,id:crypto.randomUUID(),actor:writer,created_at,hash:await contentHash(site)}
 const receipt={post_id:saved.id,copy_hash:digest(saved),fingerprint,revision:row.id,version:version+1,state:saved.state}
 const revision=written(()=>revisionStatement(db,row))
 await db.batch([
  publisherCheck(db,publisher,current,{classes:['standard'],decision:submit?'post.submit':'post.save',post:saved.id},undefined,base),
  revision,
  db.prepare(`INSERT INTO pane_post_writes(agent,request,fingerprint,post_id,copy_hash,revision,version,state)
   VALUES(?,?,?,?,?,?,?,?)`).bind(publisher.agent,request,fingerprint,saved.id,receipt.copy_hash,row.id,receipt.version,saved.state),
 ])
 return result(receipt)
}
