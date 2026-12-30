import {cleanSlug,pageId,pagePath} from './pages'
import {lifecycleItemPath,restoreItemVersion} from './lifecycle-items'
import {blogPostPath} from './post-links'
import type {MenuItem,Navigation} from './navigation'
import type {LifecycleContext,LifecycleDeletionContext,LifecycleEvent,LifecyclePost,LifecycleSite,LifecycleTarget,LifecycleTransition,MenuFrame,MenuPlacement,TrashEntry} from './lifecycle-types'
export type {LifecycleContext,LifecycleDeletionContext,LifecycleEvent,LifecyclePost,LifecycleSite,LifecycleTarget,LifecycleTransition,MenuFrame,MenuPlacement,TrashEntry} from './lifecycle-types'

const retention=30*24*60*60*1000
function clock(at:string):number{
 const value=Date.parse(at)
 if(!Number.isFinite(value)||new Date(value).toISOString()!==at)throw Error('Use the server clock as a canonical ISO timestamp.')
 return value
}
function context(value:LifecycleContext):LifecycleContext{
 clock(value.at)
 if(typeof value.actor!=='string'||!value.actor.trim()||value.actor.length>240)throw Error('Record the authenticated actor.')
 return {actor:value.actor,at:value.at}
}
const key=(item:MenuItem)=>item.page?'page:'+item.page:item.url?'url:'+item.url:'group:'+item.label
const menuAddress=(site:LifecycleSite,item:MenuItem)=>item.page?pagePath(site,item.page):item.url
const shell=({children,...item}:MenuItem)=>item
function frame(items:MenuItem[],index:number):MenuFrame{
 return {item:shell(items[index]),anchors:(items[index].children??[]).map(key),index,...(index?{before:key(items[index-1])}:{}),...(index+1<items.length?{after:key(items[index+1])}:{})}
}
const targets=(item:MenuItem,slug:string,path:string)=>item.page===slug||item.url===path
function placements(navigation:Navigation|undefined,slug:string,path:string):MenuPlacement[]{
 const result:MenuPlacement[]=[]
 if(!navigation)return result
 for(const menu of ['main','footer'] as const){
  function walk(items:MenuItem[],parents:MenuFrame[]){
   items.forEach((item,index)=>{
    const current=frame(items,index)
    if(targets(item,slug,path))result.push({menu,parents:structuredClone(parents),frame:current})
    if(item.children)walk(item.children,[...parents,current])
   })
  }
  walk(navigation[menu],[])
 }
 return result
}
function removeLinks(items:MenuItem[],slug:string,path:string):MenuItem[]{
 return items.flatMap(item=>{
  const children=item.children?removeLinks(item.children,slug,path):undefined
  if(targets(item,slug,path))return children?.length?[{label:item.label,children}]:[]
  return [{...item,...(children?{children}:{})}]
 })
}
function insert(items:MenuItem[],item:MenuItem,where:MenuFrame){
 const next=where.after?items.findIndex(candidate=>key(candidate)===where.after):-1
 const previous=where.before?items.findIndex(candidate=>key(candidate)===where.before):-1
 items.splice(next>=0?next:previous>=0?previous+1:Math.min(where.index,items.length),0,item)
}
function findParent(items:MenuItem[],where:MenuFrame):MenuItem|undefined{
 let matches=items.filter(item=>key(item)===key(where.item))
 if(!matches.length&&where.anchors.length)matches=items.filter(item=>item.children?.some(child=>where.anchors.includes(key(child))))
 if(matches.length>1)throw Error('The original menu location is ambiguous; review the menu before restoring.')
 return matches[0]
}

export class MenuPlacementConflict extends Error {}

function pageIndex(items:MenuItem[],where:MenuFrame){
 // A destination can appear more than once. Prefer the neighbor at its
 // recorded position before looking for it elsewhere in a reordered menu.
 function neighbor(destination:string|undefined,index:number){
  if(!destination)return -1
  if(items[index]&&key(items[index])===destination)return index
  return items.findIndex(candidate=>key(candidate)===destination)
 }
 const next=neighbor(where.after,where.index),previous=neighbor(where.before,where.index-1)
 return next>=0?next:previous>=0?previous+1:Math.min(where.index,items.length)
}

// A dropdown can keep its children and get a new name while its page is
// missing. A name alone must never turn a colleague's group into a link.
function pageGroup(items:MenuItem[],frame:MenuFrame,role:'parent'|'target'){
 let matches=items.filter(item=>(role==='parent'||!item.page&&!item.url)
  &&item.children?.some(child=>frame.anchors.includes(key(child))))
 if(role==='parent'){
  const same=items.filter(item=>key(item)===key(frame.item))
  if(!matches.length||same.length&&(frame.item.page||frame.item.url))matches=same
 }
 if(matches.length>1){
  // Two menus may share a destination. Look for the group that kept
  // the complete set of neighbors, then use its name to break a tie.
  const intact=matches.filter(item=>frame.anchors.every(anchor=>item.children?.some(child=>key(child)===anchor)))
  if(intact.length===1)return intact[0]
  const named=intact.filter(item=>item.label===frame.item.label)
  if(named.length===1)return named[0]
  throw new MenuPlacementConflict('The original dropdown may have split. Leave the page out of menus or review the menu first.')
 }
 return matches[0]
}

/** The review runs this merge on a copy. 'new' means the editor
 * hasn't chosen an address with an existing link to reuse. */
function mergePageLinks(site:LifecycleSite,entry:TrashEntry,restored:{slug:string;path:string}|'new',dropdowns?:Set<string>){
 const {navigation}=site
 if(!navigation)return []
 // A reused address can be in a different dropdown today. Match groups
 // by their other destinations, never by a link to the replacement.
 const old=new Set(entry.placement.map(({frame})=>key(frame.item)))
 const neighbors=(frame:MenuFrame)=>({...frame,anchors:frame.anchors.filter(anchor=>!old.has(anchor)),
  before:frame.before&&!old.has(frame.before)?frame.before:undefined,
  after:frame.after&&!old.has(frame.after)?frame.after:undefined})
 // Treat a newer button style as an edit unless the same menu deliberately
 // had both a button and a plain link with this name and destination.
 const variant=({menu,parents,frame}:MenuPlacement,button=!!frame.item.cta)=>
  JSON.stringify([menu,parents.map(parent=>parent.index),frame.item.label,key(frame.item),button])
 const variants=new Set(entry.placement.map(placement=>variant(placement)))
 const groups=new Map<string,MenuItem>(),placed=new Set<MenuItem>()
 const added=new Set<MenuItem>() // Exclude trial insertions from the list of today's links.
 return entry.placement.map(placement=>{
  const {menu,parents,frame}=placement
  let items=navigation[menu],position:string=menu
  const labels=[menu==='main'?'Main menu':'Footer']
  for(const saved of parents){
   position+='/'+saved.index
   const ancestor=neighbors(saved)
   let parent=groups.get(position)??pageGroup(items,ancestor,'parent')
   if(!parent){
    parent={label:ancestor.item.label,children:[]}
    items.splice(pageIndex(items,ancestor),0,parent)
   }
   groups.set(position,parent)
   labels.push(parent.label)
   parent.children??=[];items=parent.children
  }
  const item={...frame.item}
  if(restored!=='new'){
   if(item.page)item.page=restored.slug
   else if(item.url===entry.path)item.url=restored.path
  }
  // A later save can bring back a typed link. Match in this dropdown only,
  // after choosing the destination, and keep the current link and its children.
  const separate=variants.has(variant(placement,!item.cta))
  const matches=items.filter(link=>!placed.has(link)&&link.label===item.label&&(!separate||!!link.cta===!!item.cta))
  // A reused dropdown can have different children. Remember alternatives
  // before a split in the current group can interrupt the review.
  if(dropdowns&&item.url&&frame.anchors.length)for(const match of matches)if(match.url)dropdowns.add(match.url)
  const existing=restored!=='new'&&matches.find(link=>key(link)===key(item))
  const where=neighbors(frame),group=pageGroup(items,where,'target'),index=pageIndex(items,where)
  const neighbor=items[index]??items.at(-1)
  let place=group?'in the existing dropdown':''
  if(!group&&neighbor){
   const address=menuAddress(site,neighbor)
   const relative=items[index]?'before ':'after '
   place=neighbor.label===item.label&&address&&!added.has(neighbor)
    ?'add a separate link '+relative+(neighbor.cta?'the button to ':'the link to ')+address
    :relative+'“'+neighbor.label+'”'
  }
  if(!existing){
   if(group)Object.assign(group,item,{label:group.label})
   else items.splice(index,0,item)
  }
  const link=existing||group||item
  groups.set(position+'/'+frame.index,link)
  placed.add(link)
  if(!existing)added.add(link)
  return {parents:labels,label:link.label,place,button:!!item.cta,items,added,matches:item.url?matches:[]}
 })
}

export function pageMenuLocations(site:LifecycleSite,entry:TrashEntry){
 const held=new Set(site.pages.filter(page=>pageId(page)!==entry.id).map(page=>'/site/'+page.slug))
 const available=(url?:string):url is string=>!!url?.startsWith('/site/')&&!/[?#]/.test(url)&&!held.has(url)
 const reuse=new Map<string,number[]>() // Saved placements that can reuse each typed address.
 const dropdowns=new Set<string>()
 let split:MenuPlacementConflict|undefined
 function review(path?:string){
  const copy={...site,navigation:structuredClone(site.navigation)}
  let locations
  try{
   locations=path?mergePageLinks(copy,entry,{slug:path.slice(6),path}):mergePageLinks(copy,entry,'new',dropdowns)
  }catch(error){
   if(!(error instanceof MenuPlacementConflict))throw error
   split=error
   return
  }
  const claimed=new Set<MenuItem>()
  return locations.map(({parents,label,place,button,items,added,matches},i)=>{
   // Like the merge, use each typed link only once for a given address.
   const choices=new Map<string,MenuItem>()
   for(const item of matches){
    const url=item.url
    if(!available(url)||added.has(item)||choices.has(url)||claimed.has(item))continue
    if(!path){
     const indices=reuse.get(url)??[]
     indices.push(i)
     reuse.set(url,indices)
    }
    choices.set(url,item)
    claimed.add(item)
   }
   const siblings=items.flatMap(item=>{
    if(added.has(item)||item.label!==label)return []
    const address=menuAddress(site,item)
    if(!address)return [] // A dropdown heading alone has no destination.
    return [{address,button:!!item.cta,reusable:choices.get(address)===item}]
   })
   return {parents,label,place,button,siblings}
  })
 }
 const rows=review()
 const placements=entry.placement.map((_,i)=>rows?[{...rows[i],addresses:[] as string[]}]:[])
 // Repeat the merge only where the chosen address can affect placement.
 const scenarios=new Map<string,string[]>()
 for(const url of dropdowns)if(available(url))scenarios.set(url,[url])
 // An earlier insertion can become a later placement's saved neighbor.
 entry.placement.forEach(({menu,frame},i)=>{
  if(entry.placement[i-1]?.menu!==menu)return
  for(const anchor of [frame.before,frame.after]){
   const url=anchor?.startsWith('page:')?'/site/'+anchor.slice(5):anchor?.startsWith('url:')?anchor.slice(4):undefined
   if(available(url)&&url!==entry.path)scenarios.set(url,[url])
  }
 })
 // Reusing ordinary links at the same positions has the same effect on later neighbors.
 for(const [url,indices] of reuse){
  if(scenarios.has(url)||indices.every(i=>entry.placement[i].menu!==entry.placement[i+1]?.menu))continue
  const group=indices.join(',')
  if(!scenarios.has(group))scenarios.set(group,[])
  scenarios.get(group)!.push(url)
 }
 const exceptions:string[]=[]
 for(const addresses of scenarios.values()){
  const alternative=review(addresses[0])
  if(!!rows!==!!alternative)exceptions.push(...addresses)
  alternative?.forEach((row,i)=>{
   if(!rows||JSON.stringify(row)!==JSON.stringify(rows[i]))placements[i].push({...row,addresses})
  })
 }
 if(!rows&&!exceptions.length)throw split
 return {placements,conflict:split&&{message:split.message,byDefault:!rows,exceptions}}
}
/** Merge just the missing target and necessary ancestor shells into today's menus.
 * On the live site an ancestor that links elsewhere is left out: whoever approves this page has not seen that address. */
export function restoreLinks(site:LifecycleSite,saved:MenuPlacement[],live=false){
 if(!site.navigation)return // Implicit navigation follows the restored page order.
 for(const placement of saved){
  let items=site.navigation[placement.menu]
  for(const ancestor of placement.parents){
   let parent=findParent(items,ancestor)
   if(!parent&&live&&ancestor.item.url)continue
   if(!parent){
    const destination=ancestor.item.page
    parent=destination&&!site.pages.some(page=>!page.deleted&&page.slug===destination)?{label:ancestor.item.label,children:[]}:{...ancestor.item,children:[]}
    insert(items,parent,ancestor)
   }
   parent.children??=[];items=parent.children
  }
  if(items.some(item=>key(item)===key(placement.frame.item)))continue
  const group=items.find(item=>!item.page&&!item.url&&item.label===placement.frame.item.label)
  if(group)Object.assign(group,placement.frame.item)
  else insert(items,{...placement.frame.item},placement.frame)
 }
}
function deletionTarget(site:LifecycleSite,path:string,otherwise:string):string{
 return site.redirectOffers?.find(offer=>offer.from===path&&offer.reason==='deleted')?.to??site.redirects?.find(redirect=>redirect.from===path)?.to??otherwise
}
function removeDeletionRedirect(site:LifecycleSite,path:string,to?:string){
 const matching=(site.redirectOffers??[]).filter(offer=>offer.from===path&&offer.reason==='deleted'&&(to===undefined||offer.to===to))
 const destinations=new Set([...matching.map(offer=>offer.to),...(to?[to]:[])])
 if(site.redirects)site.redirects=site.redirects.filter(redirect=>redirect.from!==path||!destinations.has(redirect.to))
 if(site.redirectOffers)site.redirectOffers=site.redirectOffers.filter(offer=>!matching.includes(offer))
 if(site.redirects?.some(redirect=>redirect.from===path)||site.redirectOffers?.some(offer=>offer.from===path))throw Error('A newer redirect uses the original URL; review it before restoring.')
}
function assertRoute(site:LifecycleSite,target:LifecycleTarget,path:string){
 const page=site.pages.find(page=>target.kind==='page'&&pageId(page)===target.id)
 if(page&&pagePath(site,page.slug)!==path)throw Error('The original URL now has another home-page assignment; review it before restoring.')
 for(const candidate of site.pages)if(!candidate.deleted&&!(target.kind==='page'&&pageId(candidate)===target.id)&&pagePath(site,candidate.slug)===path)throw Error('Another page uses the original URL; resolve that collision before restoring.')
 for(const post of site.posts??[])if(!post.deleted&&!(target.kind==='post'&&post.id===target.id)&&blogPostPath(site,post)===path)throw Error('Another post uses the original URL; resolve that collision before restoring.')
 for(const post of site.blogPosts??[])if(!(target.kind==='post'&&post.id===target.id)&&blogPostPath(site,post)===path)throw Error('An approved post uses the original URL; resolve that collision before restoring.')
 for(const blog of site.blogs??[])if('/site/'+blog.prefix===path)throw Error('A blog index uses the original URL; resolve that collision before restoring.')
 for(const collection of site.collections??[]){
  if('/site/'+collection.prefix===path)throw Error('A collection index uses the original URL; resolve that collision before restoring.')
  for(const item of collection.items)if(!(target.kind==='item'&&target.collection===collection.id&&target.id===item.id)&&lifecycleItemPath(collection,item)===path)throw Error('Another collection item uses the original URL; resolve that collision before restoring.')
 }
 if(['/site/search','/site/visit'].includes(path)||path.startsWith('/site/files/'))throw Error('A service uses the original URL; resolve that collision before restoring.')
}
const privateDraft=(post:LifecyclePost):LifecyclePost=>{
 const {review,deleted,...draft}=structuredClone(post)
 return {...draft,state:'draft',content:{...draft.content,hidden:true}}
}

/** Call before normalization drops removed menu links or deleted post fields. */
export function recordDeletions(before:LifecycleSite,after:LifecycleSite,supplied:LifecycleDeletionContext):LifecycleTransition{
 const ctx=context(supplied),site=structuredClone(after),events:LifecycleEvent[]=[]
 if(typeof supplied.sourceRevision!=='string'||!supplied.sourceRevision.trim()||supplied.sourceRevision.length>240)throw Error('Record the immutable source revision before deleting content.')
 // Lifecycle metadata is server-owned, not an editable part of an incoming site.
 site.trash=structuredClone(before.trash??[])
 site.postDeletions=[...(before.postDeletions??[])]
 const deletedPages=before.pages.filter(page=>!page.deleted&&!after.pages.some(next=>pageId(next)===pageId(page)&&!next.deleted))
 const deletedPosts=(before.posts??[]).filter(post=>!post.deleted&&!(after.posts??[]).some(next=>next.id===post.id&&!next.deleted))
 for(const page of deletedPages){
  const id=pageId(page),path=pagePath(before,page.slug),deletion='page:'+id+':'+ctx.at
  site.trash.push({kind:'page',id,deletion,sourceRevision:supplied.sourceRevision,actor:ctx.actor,deletedAt:ctx.at,path,deletionTarget:deletionTarget(after,path,'/site'),placement:placements(before.navigation,page.slug,path)})
  if(!site.pages.some(next=>pageId(next)===id)){
   const original=before.pages.findIndex(candidate=>pageId(candidate)===id),next=before.pages.slice(original+1).find(candidate=>site.pages.some(saved=>pageId(saved)===pageId(candidate)))
   const position=next?site.pages.findIndex(candidate=>pageId(candidate)===pageId(next)):site.pages.length
   site.pages.splice(position,0,{...structuredClone(page),deleted:true})
  }
  events.push({kind:'page',id,...ctx,action:'content.delete',sourceDeletion:deletion,sourceRevision:supplied.sourceRevision})
 }
 if(!site.pages.some(page=>!page.deleted))throw Error('Keep at least one active page.')
 for(const post of deletedPosts){
  const path=blogPostPath(before,post),deletion='post:'+post.id+':'+ctx.at
  site.trash.push({kind:'post',id:post.id,deletion,sourceRevision:supplied.sourceRevision,actor:ctx.actor,deletedAt:ctx.at,path,deletionTarget:deletionTarget(after,path,'/site/'+(before.blogs?.find(blog=>blog.id===post.blog)?.prefix??post.blog)),placement:placements(before.navigation,'\u0000',path)})
  site.posts??=[]
  const index=site.posts.findIndex(next=>next.id===post.id)
  const tombstone={...privateDraft(post),deleted:true}
  if(index<0)site.posts.push(tombstone);else site.posts[index]=tombstone
  if(!site.postDeletions.includes(post.id))site.postDeletions.push(post.id)
  events.push({kind:'post',id:post.id,...ctx,action:'content.delete',sourceDeletion:deletion,sourceRevision:supplied.sourceRevision})
 }
 for(const collection of before.collections??[])for(const item of collection.items){
  if(after.collections?.find(candidate=>candidate.id===collection.id)?.items.some(candidate=>candidate.id===item.id))continue
  const path=lifecycleItemPath(collection,item),deletion='item:'+collection.id+':'+item.id+':'+ctx.at
  const to=deletionTarget(after,path,'/site/'+collection.prefix)
  site.trash.push({kind:'item',id:item.id,collection:collection.id,deletion,sourceRevision:supplied.sourceRevision,actor:ctx.actor,deletedAt:ctx.at,path,deletionTarget:to,placement:placements(before.navigation,'\u0000',path)})
  if(!site.redirects?.some(redirect=>redirect.from===path)&&!site.redirectOffers?.some(offer=>offer.from===path)){site.redirectOffers??=[];site.redirectOffers.push({from:path,to,reason:'deleted'})}
  events.push({kind:'item',id:item.id,collection:collection.id,...ctx,action:'content.delete',sourceDeletion:deletion,sourceRevision:supplied.sourceRevision})
 }
 // A page in use can have taken this address back in the same save. The links are its own then.
 if(site.navigation)for(const entry of site.trash.slice((before.trash??[]).length)){
  const slug=entry.kind==='page'?before.pages.find(page=>pageId(page)===entry.id)!.slug:'\u0000'
  if(site.pages.some(page=>!page.deleted&&page.slug===slug))continue
  for(const menu of ['main','footer'] as const)site.navigation[menu]=removeLinks(site.navigation[menu],slug,entry.path)
 }
 return {site,events}
}

/** Expiration hides availability; it never mutates the retained revision history. */
export function trashItems(site:LifecycleSite,at:string):TrashEntry[]{
 const now=clock(at)
 // Older history restores could leave a deletion open. Only the latest
 // deletion of a page can describe the copy that is in the trash today.
 const latest=new Map((site.trash??[]).filter(entry=>entry.kind==='page').map(entry=>[entry.id,entry]))
 return structuredClone((site.trash??[]).filter(entry=>{
  if(entry.kind==='page'&&latest.get(entry.id)!==entry)return false
  const age=now-clock(entry.deletedAt)
  const deleted=entry.kind==='page'?!site.pages.some(page=>pageId(page)===entry.id&&!page.deleted):entry.kind==='post'?!(site.posts??[]).some(post=>post.id===entry.id&&!post.deleted):!site.collections?.find(collection=>collection.id===entry.collection)?.items.some(item=>item.id===entry.id)
  return !entry.restoredAt&&deleted&&age>=0&&age<=retention
 }))
}

/** An older version brings its content back, never its older password or folder. */
const whoMayRead=(page:LifecycleSite['pages'][number])=>({access:structuredClone(page.access),folder:page.folder})
type PageRestoreChoices={restoreSlug?:unknown;restoreMenu?:unknown}

export function pageAtDeletion(source:LifecycleSite,entry:TrashEntry){
 const page=source.pages.find(page=>pageId(page)===entry.id&&!page.deleted)
 return page&&pagePath(source,page.slug)===entry.path?page:undefined
}

export function restoreTrash(latest:LifecycleSite,source:LifecycleSite,target:LifecycleTarget,supplied:LifecycleContext,choices:PageRestoreChoices={}):LifecycleTransition{
 return restoreDeleted(latest,source,target,supplied,choices)
}

/** A version chosen in History supplies the body. The deletion still owns the
 * address, menu links and retention window, just as it does in Page trash. */
function restoreDeleted(latest:LifecycleSite,source:LifecycleSite,target:LifecycleTarget,supplied:LifecycleContext,choices:PageRestoreChoices,version?:string):LifecycleTransition{
 const ctx=context(supplied),entry=trashItems(latest,ctx.at).filter(entry=>entry.kind===target.kind&&entry.id===target.id&&(target.kind!=='item'||entry.kind==='item'&&entry.collection===target.collection)).at(-1)
 if(!entry)throw Error('This item is no longer available in the trash.')
 const site=structuredClone(latest)
 let requiresCodeApproval=false,path=entry.path
 if(entry.kind==='page'){
  const original=version?source.pages.find(page=>pageId(page)===entry.id&&!page.deleted):pageAtDeletion(source,entry)
  if(!original)throw Error('The retained deletion source does not contain this page at its original URL.')
  if(choices.restoreMenu!==undefined&&choices.restoreMenu!=='saved'&&choices.restoreMenu!=='omit')throw Error('Choose whether to restore the saved menu links.')
  const previousSlug=entry.path==='/site'?original.slug:entry.path.slice('/site/'.length)
  const slug=choices.restoreSlug===undefined||choices.restoreSlug===''?previousSlug:cleanSlug(choices.restoreSlug)
  const index=site.pages.findIndex(candidate=>pageId(candidate)===entry.id),page={...structuredClone(original),...(index<0?{}:whoMayRead(site.pages[index])),deleted:false}
  // A page saved before explicit IDs used its slug as its identity. Retain
  // that identity when giving the recovered page a different address.
  if(slug!==original.slug){page.id=entry.id;page.slug=slug}
  if(version&&index>=0)page.hidden=site.pages[index].hidden
  if(choices.restoreMenu==='omit')page.hidden=true
  if(slug!==previousSlug||entry.path==='/site'&&choices.restoreSlug)path='/site/'+slug
  const other=site.pages.find(candidate=>pageId(candidate)!==entry.id&&candidate.slug===slug)
  if(other?.deleted)throw Error('Another page in the trash holds this address. Choose an unused page address.')
  if(other&&path!==entry.path)throw Error('Another page uses this address. Choose an unused page address.')
  requiresCodeApproval=!!page.customCode
  if(index<0)site.pages.push(page);else site.pages[index]=page
  if(!page.hidden)mergePageLinks(site,entry,{slug,path})
 }else if(entry.kind==='item'){
  const path=restoreItemVersion(site,source,entry)
  if(path!==entry.path)throw Error('The retained item does not have its original URL.')
 }else{
  const original=source.posts?.find(post=>post.id===entry.id&&!post.deleted)
  if(!original||blogPostPath(source,original)!==entry.path)throw Error('The retained deletion source does not contain this post at its original URL.')
  const post=privateDraft(original),index=(site.posts??[]).findIndex(candidate=>candidate.id===entry.id)
  if(blogPostPath(site,post)!==entry.path)throw Error('The original blog URL has changed; review it before restoring.')
  const current=site.posts?.[index]
  if(current&&current.author!==post.author)throw Error('Trash restore cannot change the original post author.')
  if(current?.authorSlug)post.authorSlug=current.authorSlug
  site.posts??=[];if(index<0)site.posts.push(post);else site.posts[index]=post
  site.postDeletions=site.postDeletions?.filter(id=>id!==entry.id)
 }
 assertRoute(site,target,path)
 if(entry.kind!=='page')restoreLinks(site,entry.placement)
 if(path===entry.path)removeDeletionRedirect(site,entry.path,entry.deletionTarget)
 const saved=site.trash!.findLast(candidate=>candidate.deletion===entry.deletion)!
 saved.restoredAt=ctx.at;saved.restoredBy=ctx.actor
 return {site,events:[{...target,...ctx,action:version?'content.restore-version':'content.restore',sourceDeletion:entry.deletion,sourceRevision:version??entry.sourceRevision,...(requiresCodeApproval?{requiresCodeApproval:true}:{})}]}
}

/** A selected immutable source contributes only this target to the latest draft. */
export function restoreHistorical(latest:LifecycleSite,source:LifecycleSite,target:LifecycleTarget&{revision:string},supplied:LifecycleContext,choices:PageRestoreChoices={}):LifecycleTransition{
 const ctx=context(supplied),site=structuredClone(latest)
 if(typeof target.revision!=='string'||!target.revision)throw Error('Choose a retained source revision.')
 let requiresCodeApproval=false
 if(target.kind==='page'){
  const historical=source.pages.find(page=>pageId(page)===target.id&&!page.deleted),index=site.pages.findIndex(page=>pageId(page)===target.id)
  if(!historical||index<0)throw Error('Choose an active page and one of its retained versions.')
  if(site.pages[index].deleted)return restoreDeleted(latest,source,{kind:'page',id:target.id},ctx,choices,target.revision)
  const previous=site.pages[index],page={...structuredClone(historical),...whoMayRead(previous),deleted:false}
  if(choices.restoreMenu==='current'){
   page.id=target.id;page.slug=previous.slug;page.hidden=previous.hidden
  }
  site.pages[index]=page;assertRoute(site,target,pagePath(site,page.slug))
  const retarget=(items:MenuItem[]):MenuItem[]=>items.map(item=>({...item,...(item.page===previous.slug?{page:page.slug}:{}),...(item.children?{children:retarget(item.children)}:{})}))
  if(site.navigation)for(const menu of ['main','footer'] as const)site.navigation[menu]=retarget(site.navigation[menu])
  removeDeletionRedirect(site,pagePath(site,page.slug));requiresCodeApproval=!!page.customCode
 }else if(target.kind==='item'){
  const path=restoreItemVersion(site,source,target)
  const deletion=site.trash?.filter(entry=>entry.kind==='item'&&entry.collection===target.collection&&entry.id===target.id&&entry.path===path).at(-1)
  assertRoute(site,target,path);removeDeletionRedirect(site,path,deletion?.deletionTarget)
  if(deletion){deletion.restoredAt=ctx.at;deletion.restoredBy=ctx.actor}
 }else{
  const historical=source.posts?.find(post=>post.id===target.id&&!post.deleted),index=(site.posts??[]).findIndex(post=>post.id===target.id)
  if(!historical||index<0)throw Error('Choose an active private post and one of its retained versions.')
  if(site.posts![index].author!==historical.author)throw Error('Historical restore cannot change the original post author.')
  const restored=privateDraft(historical),current=site.posts![index]
  if(current.authorSlug)restored.authorSlug=current.authorSlug
  site.posts![index]=restored
  site.postDeletions=site.postDeletions?.filter(id=>id!==target.id)
  assertRoute(site,target,blogPostPath(site,historical));removeDeletionRedirect(site,blogPostPath(site,historical))
 }
 const identity:LifecycleTarget=target.kind==='item'?{kind:'item',id:target.id,collection:target.collection}:{kind:target.kind,id:target.id}
 return {site,events:[{...identity,...ctx,action:'content.restore-version',sourceRevision:target.revision,...(requiresCodeApproval?{requiresCodeApproval:true}:{})}]}
}
