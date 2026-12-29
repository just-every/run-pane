import {capabilities} from './roles'
import {retainedLifecycleItem,collectionItemHistory} from './lifecycle-item-store'
import {restoreCopy,type PostOrItem} from './lifecycle-preview'
import {collectionId} from './collection-values'
import {DraftConflict,revision,revisionForDraft} from './content'
import {latestContent,PostDenied} from './posts'
import {pageAtDeletion,recordDeletions,restoreTrash,restoreHistorical,trashItems} from './lifecycle'
import type {LifecycleSite,LifecycleTarget,LifecycleTransition} from './lifecycle'
import {pageId} from './pages'
import type {Page,Revision} from './model'

type Actor={id:string;role:string}
const manages=(actor:Actor)=>['owner','admin'].includes(actor.role)
export function lifecycleTarget(input:Record<string,unknown>):LifecycleTarget{
 if(input.kind==='item')return {kind:'item',id:collectionId(input.id),collection:collectionId(input.collection)}
 if(!['page','post'].includes(String(input.kind))||typeof input.id!=='string'||!input.id||input.id.length>240)throw Error('Choose a page or post.')
 return {kind:input.kind as 'page'|'post',id:input.id}
}
async function requireCollectionAccess(db:D1Database,actor:Actor){
 if(!(await capabilities(db,actor)).includes('collections:write'))throw new PostDenied('Your role cannot restore collection items.')
}
async function authorize(db:D1Database,actor:Actor,site:LifecycleSite,target:LifecycleTarget){
 if(target.kind==='item'){
  await requireCollectionAccess(db,actor)
  const item=await retainedLifecycleItem(db,site,target)
  return {title:item.title,body:''}
 }
 const caps=await capabilities(db,actor)
 if(target.kind==='page'){
  if(!caps.includes('pages:write'))throw new PostDenied('Your role cannot restore pages.')
  // A full draft can omit the deleted row. Trash restore checks its retained
  // source directly. History also needs that source for the page's settings.
  return site.pages.find(page=>(page.id??page.slug)===target.id)
 }
 const post=site.posts?.find(post=>post.id===target.id)
 if(!caps.includes('posts:write')||!post||!manages(actor)&&post.author!==actor.id)throw new PostDenied('This post is outside your content permissions.')
 return post.content
}
async function retainedRevision(db:D1Database,id:string){
 const row=await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first()
 return row&&revision(row)
}
async function retainedPage(db:D1Database,site:LifecycleSite,id:string,at:string){
 const entry=trashItems(site,at).find(item=>item.kind==='page'&&item.id===id)
 if(!entry)throw Error('This page is not retained.')
 const source=await retainedRevision(db,entry.sourceRevision)
 const page=source&&pageAtDeletion(source.site,entry)
 if(!page)throw Error('This page is not retained.')
 return page
}
const pageSettings=(page:Pick<Page,'title'|'folder'|'hidden'>)=>({
 ...(page.folder?{folder:page.folder}:{}),...(page.hidden?{hidden:true}:{})
})
async function current(db:D1Database,base?:unknown){
 const row=await latestContent(db)
 if(!row||base!==undefined&&row.id!==base)throw new DraftConflict(row)
 return row
}
async function person(db:D1Database,id:string){
 if(id.startsWith('post-agent:'))return 'an agent'
 const row=await db.prepare('SELECT display_name FROM oa_operators WHERE id=? AND NOT EXISTS(SELECT 1 FROM pane_anonymized_people WHERE id=?)').bind(id,id).first<{display_name:string}>()
 return row?.display_name??'Former person'
}

// Start History just above the chosen version, even after identical saves
// have grouped it under a newer revision or moved it to another screen.
async function historyBefore(db:D1Database,revision:string){
 const next=await db.prepare(`SELECT created_at,id FROM pane_revisions
  WHERE (created_at,id)>(SELECT created_at,id FROM pane_revisions WHERE id=?)
  ORDER BY created_at,id LIMIT 1`).bind(revision).first<{created_at:string;id:string}>()
 return next?next.created_at+'|'+next.id:undefined
}

/** Reopen only the deletion the editor saw, even if the same page has since
 * been restored and deleted again. History may be many screens back. */
export async function pageRestoreReview(db:D1Database,actor:Actor,draft:Revision,input:Record<string,unknown>){
 const target=lifecycleTarget(input)
 if(target.kind!=='page'||typeof input.base!=='string')return
 const current=await authorize(db,actor,draft.site,target)
 const entry=trashItems(draft.site,new Date().toISOString()).find(item=>item.kind==='page'&&item.id===target.id)
 if(!entry&&current&&typeof input.revision==='string'){
  return {before:await historyBefore(db,input.revision)}
 }
 if(!entry)return
 const prior=await retainedRevision(db,input.base)
 const seen=prior?.site.trash?.findLast(item=>item.kind==='page'&&item.id===target.id)
 if(!seen||seen.restoredAt||seen.deletion!==entry.deletion||seen.sourceRevision!==entry.sourceRevision)return
 const source=await retainedRevision(db,entry.sourceRevision),deleted=source&&pageAtDeletion(source.site,entry)
 if(!deleted)return
 const version=typeof input.revision==='string'&&input.revision?await retainedRevision(db,input.revision):undefined
 const selected=input.revision?version?.site.pages.find(page=>pageId(page)===target.id&&!page.deleted):deleted
 if(!selected)return
 return {copy:{...target,...pageSettings(deleted),title:selected.title,body:selected.body,revision:version?.id,
  actor:await person(db,version?.actor??entry.actor),at:version?.created_at??entry.deletedAt}}
}

/** Authors need no page access. Check the latest grant and ownership before
 * reading an older snapshot, and return only the requested post or item. */
export async function postOrItemRestoreReview(db:D1Database,actor:Actor,draft:Revision,target:PostOrItem,input:Record<string,unknown>){
 if(target.kind==='item'){
  await requireCollectionAccess(db,actor)
  if(!draft.site.collections?.some(row=>row.id===target.collection))return
 }else await authorize(db,actor,draft.site,target)
 const read=(site:LifecycleSite)=>restoreCopy(draft.site,target,site)
 const current=read(draft.site),fromHistory=input.revision!==undefined
 let copy
 if(!current||!fromHistory){
  // The old Trash form identifies its text even if a colleague has put it
  // back. Only the same, still open deletion can offer another restore.
  const at=new Date().toISOString()
  const deletion=(site:LifecycleSite)=>trashItems(site,at).findLast(row=>row.kind===target.kind&&row.id===target.id&&
   (target.kind!=='item'||row.kind==='item'&&row.collection===target.collection))
  const prior=typeof input.base==='string'?await retainedRevision(db,input.base):undefined
  const seen=prior&&deletion(prior.site)
  if(!current){
   const entry=deletion(draft.site)
   if(!entry||!seen||seen.deletion!==entry.deletion||seen.sourceRevision!==entry.sourceRevision)return
  }
  const source=seen&&await retainedRevision(db,seen.sourceRevision),deleted=source&&read(source.site)
  if(!current&&!deleted)return
  if(!fromHistory&&seen&&source&&deleted)copy={...deleted,revision:source.id,actor:await person(db,seen.actor),at:seen.deletedAt}
 }
 if(typeof input.revision==='string'&&input.revision){
  const version=await retainedRevision(db,input.revision),selected=version&&read(version.site)
  if(version&&selected)copy={...selected,revision:version.id,actor:await person(db,version.actor),at:version.created_at}
 }
 if(!current&&!copy)return
 return {current,at:draft.created_at,base:current?undefined:draft.id,copy,fromHistory,before:copy&&await historyBefore(db,copy.revision)}
}

export async function contentTrash(db:D1Database,actor:Actor,kind?:string,collection?:string){
 const row=await current(db),site=row.site as LifecycleSite,caps=await capabilities(db,actor),rows=[]
 if(kind&&!['page','post','item'].includes(kind))throw Error('Choose page, post or collection item trash.')
 if(collection!==undefined)collectionId(collection)
 if(kind==='item'&&!caps.includes('collections:write'))throw new PostDenied('Your role cannot read collection item trash.')
 if(kind==='page'&&!caps.includes('pages:write')||kind==='post'&&!caps.includes('posts:write')||!caps.includes('pages:write')&&!caps.includes('posts:write'))throw new PostDenied('Your role cannot read the trash.')
 for(const entry of trashItems(site,new Date().toISOString())){
  if(kind&&entry.kind!==kind)continue
  if(entry.kind==='item'&&(!caps.includes('collections:write')||collection!==undefined&&entry.collection!==collection))continue
  if(entry.kind==='page'&&!caps.includes('pages:write'))continue
  if(entry.kind==='post'&&(!caps.includes('posts:write')||!manages(actor)&&site.posts?.find(post=>post.id===entry.id)?.author!==actor.id))continue
  const source=await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(entry.sourceRevision).first()
  if(entry.kind==='page'&&!source)continue
  if(!source)throw Error('The retained deletion source is unavailable.')
  const original=revision(source).site as LifecycleSite
  const page=entry.kind==='page'?pageAtDeletion(original,entry):undefined
  if(entry.kind==='page'&&!page)continue
  const content=entry.kind==='item'?original.collections?.find(collection=>collection.id===entry.collection)?.items.find(item=>item.id===entry.id)
   :entry.kind==='post'?original.posts?.find(post=>post.id===entry.id)?.content:page
  if(!content)throw Error('The retained deletion source does not contain this item.')
  rows.push({kind:entry.kind,id:entry.id,...(entry.kind==='item'?{collection:entry.collection}:{}),title:content.title,
   ...(page?{body:page.body,...pageSettings(page)}:{}),
   deleted_at:entry.deletedAt,actor:await person(db,entry.actor),expires_at:new Date(Date.parse(entry.deletedAt)+30*86400000).toISOString()})
 }
 return {base:row.id,rows}
}
export async function contentHistory(db:D1Database,actor:Actor,input:Record<string,unknown>,withPreview=false){
 const target=lifecycleTarget(input),row=await current(db)
 const page=await authorize(db,actor,row.site,target)??await retainedPage(db,row.site,target.id,new Date().toISOString())
 const cursor=typeof input.before==='string'?input.before.split('|'):undefined
 if(cursor&&(cursor.length!==2||!Number.isFinite(Date.parse(cursor[0]))||!cursor[1]))throw Error('Choose a retained history page.')
 const list=target.kind==='item'?await collectionItemHistory(db,target,cursor,id=>person(db,id)):await pageOrPostHistory(db,target,row,cursor)
 // Load pictures only for the displayed version and the exact draft behind
 // its form. The paged JSON history stays text-only.
 const selected=withPreview?(input.revision===undefined?list.rows[0]:list.rows.find(item=>item.revision===input.revision)):undefined
 let preview
 if(selected&&target.kind!=='page'){
  const source=selected.revision===row.id?row:await retainedRevision(db,selected.revision)
  const copy=source&&restoreCopy(row.site,target,source.site)
  if(copy)preview={current:restoreCopy(row.site,target,row.site),at:row.created_at,copy}
 }
 return {base:row.id,target:{...target,title:page.title,...(target.kind==='page'?pageSettings(page):{})},...list,selected,preview}
}
async function pageOrPostHistory(db:D1Database,target:Exclude<LifecycleTarget,{kind:'item'}>,row:Revision,cursor?:string[]){
 const field=target.kind==='page'?'pages':'posts',identity=target.kind==='page'?"COALESCE(json_extract(j.value,'$.id'),json_extract(j.value,'$.slug'))":"json_extract(j.value,'$.id')"
 const history=await db.prepare(`SELECT r.id,r.actor,r.created_at,j.value AS item,
  EXISTS(SELECT 1 FROM pane_approvals a WHERE a.revision=r.id) AS published
  FROM pane_revisions r JOIN json_each(r.site,'$.${field}') j
  WHERE ${identity}=? ${target.kind==='page'?"AND COALESCE(json_extract(j.value,'$.deleted'),0)=0":''}
   AND (? IS NULL OR r.created_at<? OR (r.created_at=? AND r.id<?))
  ORDER BY r.created_at DESC,r.id DESC LIMIT 21`).bind(target.id,cursor?.[0]??null,cursor?.[0]??null,cursor?.[0]??null,cursor?.[1]??null).all<{id:string;actor:string;created_at:string;item:string;published:number}>()
 const approvedPages=target.kind==='page'?(await db.prepare(`SELECT DISTINCT j.value AS item FROM pane_revisions r JOIN pane_approvals a ON a.revision=r.id JOIN json_each(r.site,'$.pages') j WHERE COALESCE(json_extract(j.value,'$.id'),json_extract(j.value,'$.slug'))=?`).bind(target.id).all<{item:string}>()).results.map(row=>row.item):[]
 const approved=target.kind==='post'?(await db.prepare(`SELECT DISTINCT json_extract(j.value,'$.sourceReview') AS review FROM pane_revisions r JOIN pane_approvals a ON a.revision=r.id JOIN json_each(r.site,'$.blogPosts') j WHERE json_extract(j.value,'$.id')=?`).bind(target.id).all<{review:string}>()).results.map(row=>row.review):[]
 const seen=new Set<string>(),rows=[]
 for(const version of history.results.slice(0,20)){
  const item=JSON.parse(version.item),content:Page=target.kind==='page'?item:item.content
  if(target.kind==='post'&&item.author!==row.site.posts?.find(post=>post.id===target.id)?.author||item.deleted||seen.has(version.item))continue
  seen.add(version.item)
  rows.push({revision:version.id,title:content.title,body:content.body,created_at:version.created_at,actor:await person(db,version.actor),state:(target.kind==='page'?version.published||approvedPages.includes(version.item):approved.includes(item.review))?'published' as const:'draft' as const})
 }
 const last=history.results[19]
 return {rows,...(history.results.length>20&&last?{next:last.created_at+'|'+last.id}:{})}
}
/** The conditional revision and metadata entries succeed together or leave no trace. */
async function persist(db:D1Database,actor:Actor,base:Revision,transition:LifecycleTransition){
 const created_at=new Date(Math.max(Date.now(),Date.parse(base.created_at)+1)).toISOString()
 const value={...transition.site,blogPosts:transition.site.blogPosts?.filter(post=>!transition.site.postDeletions?.includes(post.id))}
 const row=await revisionForDraft(db,actor.id,value,created_at)
 const results=await db.batch([
  db.prepare(`INSERT INTO pane_revisions(id,site,hash,actor,created_at) SELECT ?,?,?,?,? WHERE (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)=?`).bind(row.id,JSON.stringify(row.site),row.hash,row.actor,row.created_at,base.id),
  ...transition.events.map(event=>db.prepare(`INSERT INTO pane_activity(actor,action,subject,created_at,details) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM pane_revisions WHERE id=?)`).bind(actor.id,event.action,(event.kind==='item'?'item:'+event.collection+':'+event.id:event.kind+':'+event.id),event.at,JSON.stringify({kind:event.kind,id:event.id,...(event.kind==='item'?{collection:event.collection}:{}),...(event.sourceRevision?{sourceRevision:event.sourceRevision}:{}),...(event.sourceDeletion?{sourceDeletion:event.sourceDeletion}:{}),...(event.requiresCodeApproval?{requiresCodeApproval:true}:{})}),row.id)),
 ])
 if(!results[0].meta.changes)throw new DraftConflict(await latestContent(db))
 return row
}
export async function deleteContent(db:D1Database,actor:Actor,input:Record<string,unknown>){
 const target=lifecycleTarget(input),base=await current(db,input.base),site=structuredClone(base.site) as LifecycleSite
 await authorize(db,actor,site,target)
 if(target.kind==='item'){
  const collection=site.collections!.find(collection=>collection.id===target.collection)!
  if(!collection.items.some(item=>item.id===target.id))throw Error('This item is already in the trash.')
  collection.items=collection.items.filter(item=>item.id!==target.id)
 }else if(target.kind==='page'){
  const page=site.pages.find(page=>(page.id??page.slug)===target.id)
  if(!page)throw Error('This page is not retained.')
  if(page.deleted)throw Error('This page is already in the trash.')
  page.deleted=true
 }else{
  const post=site.posts!.find(post=>post.id===target.id)!
  if(post.deleted)throw Error('This post is already in the trash.')
  post.deleted=true
 }
 const transition=recordDeletions(base.site,site,{actor:actor.id,at:new Date().toISOString(),sourceRevision:base.id})
 return persist(db,actor,base,transition)
}
export async function restoreContent(db:D1Database,actor:Actor,input:Record<string,unknown>){
 const target=lifecycleTarget(input),base=await current(db,input.base),site=base.site as LifecycleSite
 const currentItem=await authorize(db,actor,site,target)
 const at=new Date().toISOString(),historical=typeof input.revision==='string'&&!!input.revision
 const entry=historical?undefined:trashItems(site,at).filter(entry=>entry.kind===target.kind&&entry.id===target.id&&(target.kind!=='item'||entry.kind==='item'&&entry.collection===target.collection)).at(-1)
 if(!historical&&!entry)throw Error('This item is no longer available in the trash.')
 const id=historical?String(input.revision):entry!.sourceRevision,source=await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first()
 if(!source)throw Error('Choose a retained source revision.')
 const original=revision(source).site as LifecycleSite
 if(target.kind==='post'&&original.posts?.find(post=>post.id===target.id)?.author!==site.posts?.find(post=>post.id===target.id)?.author)throw new PostDenied('Historical content cannot change post ownership.')
 // Only the owner authors custom code, so an older version brings back for others none that the page no longer has.
 if(target.kind==='page'&&actor.role!=='owner'){
  const now=site.pages.find(page=>(page.id??page.slug)===target.id),old=original.pages.find(page=>(page.id??page.slug)===target.id)
  if(old)old.customCode=now?.customCode
 }
 const ctx={actor:actor.id,at},choices={restoreSlug:input.restoreSlug,restoreMenu:input.restoreMenu}
 // A chosen older body must inherit the folder, access and visibility at
 // deletion even when the latest draft no longer carries the deleted row.
 let latest=site
 if(historical&&target.kind==='page'&&!currentItem){
  const deleted=await retainedPage(db,site,target.id,at)
  latest={...site,pages:[...site.pages,{...deleted,deleted:true}]}
 }
 const transition=historical?restoreHistorical(latest,original,{...target,revision:id},ctx,choices):restoreTrash(site,original,target,ctx,choices)
 return persist(db,actor,base,transition)
}
