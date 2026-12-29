import type { Dashboard,Site } from '../model'
import type {contentHistory,postOrItemRestoreReview} from '../lifecycle-store'
import type {PostOrItem} from '../lifecycle-preview'
import {restorePreview} from './restore-preview'
import {MenuPlacementConflict,pageMenuLocations,trashItems,type TrashEntry} from '../lifecycle'
import {activePages,cleanSlug,pageId,pagePath} from '../pages'
import {draftPageLinks,type DraftPageLink} from '../page-link-references'
import {recoveryLinks} from './page-links'
import { escape, hidden, key, when } from './kit'
import { shell } from './shell'

export type ContentKind = 'page' | 'post' | 'item'
export type LifecycleTarget = { kind: ContentKind; id: string; title: string; collection?:string; folder?:string; hidden?:boolean }
export type TrashRow = LifecycleTarget & { deleted_at: string; actor: string; expires_at: string; body?:string }
const collection = (kind: ContentKind, id?:string) => kind === 'item' ? {tab:'collections' as const,href:'/app/collections'+(id?'?collection='+encodeURIComponent(id):''),label:'Collections'} : kind === 'post' ? {tab:'posts' as const, href:'/app/posts', label:'Posts'} : {tab:'pages' as const, href:'/app', label:'Pages'}
const historyUrl = (target: Pick<LifecycleTarget, 'kind' | 'id' | 'collection'>, revision?: string, before?: string) => '/app/content/history?kind=' + encodeURIComponent(target.kind) + '&id=' + encodeURIComponent(target.id) + (target.kind==='item'&&target.collection?'&collection='+encodeURIComponent(target.collection):'') + (revision === undefined ? '' : '&revision=' + encodeURIComponent(revision)) + (before === undefined ? '' : '&before=' + encodeURIComponent(before))
const actorName = (data: Dashboard, actor: string) => escape(actor)
const timestamp = (data: Dashboard, value: string) => when(value, 'full', data.timeZone, data.locale)
const draftNotice = '<p>Restored content stays a draft until the owner publishes it.</p>'

function menuPosition(choices:ReturnType<typeof pageMenuLocations>['placements'][number],destination:string){
 const selected=choices.find(row=>row.addresses.includes(destination))??choices[0]
 const rows=choices.map(row=>{
  const {addresses,parents,label,place,button,siblings}=row
  const variant=choices.length>1?` data-restore-at="${escape(addresses.join(' '))}"${row===selected?'':' hidden'}`:''
  const line=(position:string)=>[...parents,label].join(' → ')+(position?', '+position:'')
  if(!siblings.length)return `<span${variant}>${escape(line(place))}</span>`
  const keep=({address,button}:typeof siblings[number])=>line('already here at '+address+'. This '+(button?'button':'link')+' stays in place.')
  const current=siblings.find(item=>item.reusable&&item.address===destination)
  const others=siblings.map(item=>{
   const match=item.reusable?` data-restore-match="${escape(item.address)}" data-restore-keep="${escape(keep(item))}"`:''
   return `<p${match}${item===current?' hidden':''}>The existing “${escape(label)}” ${item.button?'button':'link'} stays at <bdi>${escape(item.address)}</bdi>.</p>`
  }).join('')
  return `<div${variant} data-restore-placement="${escape(line(place))}"><span>${escape(current?keep(current):line(place))}</span>
   <p data-restore-new${current?' hidden':''}>The restored ${button?'button':'link'} opens <bdi>${escape(destination)||'the address you choose'}</bdi>.</p>${others}</div>`
 })
 return `<li${choices.length>1?' data-restore-variants':''}>${rows.join('')}</li>`
}

function menuFields(site:Site,entry:TrashEntry,fallback:string,reviewedSlug?:string){
 if(site.navigation&&!entry.placement.length)return '<p>No saved menu links to put back.</p>'
 // Clearing the field uses the original address only when it is free.
 const destination=reviewedSlug?'/site/'+reviewedSlug:fallback,recheck=reviewedSlug!==undefined
 let positions=''
 if(site.navigation){
  try{
   const {placements,conflict}=pageMenuLocations(site,entry)
   const blocked=conflict&&conflict.byDefault!==conflict.exceptions.includes(destination)
   const warning=conflict?`<p data-restore-split="${escape(conflict.exceptions.join(' '))}" data-default="${conflict.byDefault}"${blocked?'':' hidden'}>${escape(conflict.message)}</p>`:''
   positions=warning+`<ul${blocked?' hidden':''}>${placements.map(choices=>menuPosition(choices,destination)).join('')}</ul>`
  }catch(error){
   if(!(error instanceof MenuPlacementConflict))throw error
   return `<p>${escape(error.message)}</p><label>Menu placement<select name="restoreMenu" required><option value="">Choose a placement</option><option value="omit">Leave out of menus</option></select></label>`
  }
 }
 return `${positions?`<div data-restore-menu="${escape(fallback)}"><p><strong>Where saved links will go if you restore them</strong></p>${positions}</div>`:'<p>The menu follows the order in Pages and folders.</p>'}
  <label>Menu placement<select name="restoreMenu"${recheck?' required':''}>${recheck?'<option value="">Choose a placement</option>':''}<option value="saved">${site.navigation?'Restore saved links':'Use page order'}</option><option value="omit">Leave out of menus</option></select></label>
  <p class="help">Only missing links are added. Existing links keep their order and addresses. A page left out of menus still opens by address, including through typed links.</p>`
}

function addressBook(site:Site){
 const addresses=site.pages.map(page=>[page.slug,pageId(page)])
 return `<div data-restore-addresses hidden>${escape(JSON.stringify(addresses))}</div><script src="/pane-organization.js" defer></script>`
}

type RestoreOptions={version?:string;links?:DraftPageLink[];retry?:{slug:unknown}}
function restoreForm(data:Dashboard,base:string,target:LifecycleTarget,{version,links,retry}:RestoreOptions={}):string {
 const fields=key()+hidden('kind',target.kind)+hidden('id',target.id)+hidden('base',base)
  +(target.kind==='item'&&target.collection?hidden('collection',target.collection):'')+(version?hidden('revision',version):'')
 const submit=`<button type="submit" class="secondary">${version?'Restore this version':'Restore draft'}</button>`
 const simple=`<form method="post" action="/app/content/restore" class="action-form">${fields}${submit}</form>`
 if(target.kind!=='page')return simple
 if(!data.draft||data.draft.id!==base)return '<p>Reload to review the latest draft before restoring this page.</p>'
 const site=data.draft.site,page=site.pages.find(candidate=>pageId(candidate)===target.id)
 const entry=site.trash?.findLast(item=>item.kind==='page'&&item.id===target.id)
 if(page&&!page.deleted){
  if(!version)return '<p>This page is no longer available in Page trash.</p>'
  if(!entry?.restoredAt)return simple
  return `<form method="post" action="/app/content/restore" class="edit-form">${fields}${hidden('restoreMenu','current')}
   <p>Keep the restored page at ${escape(pagePath(site,page.slug))} with its current folder and menus.</p>${submit}</form>`
 }
 if(!entry||entry.restoredAt||version&&!trashItems(site,new Date().toISOString()).some(item=>item.deletion===entry.deletion))
  return '<p>This page is no longer available in Page trash.</p>'
 const taken=activePages(site).find(candidate=>pagePath(site,candidate.slug)===entry.path||'/site/'+candidate.slug===entry.path)
 const held=site.pages.some(candidate=>candidate!==page&&candidate.deleted&&'/site/'+candidate.slug===entry.path)
 const occupied=!!taken||held,settings=page??target
 let slug=occupied||entry.path==='/site'?'':entry.path.slice(6),problem=''
 if(retry?.slug){
  try{
   slug=cleanSlug(retry.slug)
   const other=site.pages.find(candidate=>pageId(candidate)!==target.id&&candidate.slug===slug)
   if(other&&'/site/'+slug!==entry.path)problem=`“${other.title}” now holds /site/${slug}. Choose another address.`
   if(other)slug=''
  }catch{slug='';problem='The address you entered is not valid. Choose a new address.'}
 }
 const required=occupied||!!problem,kept=retry&&slug
 const holder=taken?`“${escape(taken.title)}” ${pagePath(site,taken.slug)===entry.path?'now uses this address':'holds this name as the home page'} and will keep it.`
  :held?'Another deleted page holds this address.':''
 return `${version||retry?addressBook(site):''}<form method="post" action="/app/content/restore" class="edit-form page-recovery">${fields}
  <p>Original address <strong>${escape(entry.path)}</strong>${settings.folder?' · Folder '+escape(settings.folder):''}</p>
  ${holder?`<p>${holder}${kept?'':taken?' Choose a different address for the restored page.':' Choose an unused address.'}</p>`:''}
  <label>Page address after /site/<input name="restoreSlug" maxlength="240" autocapitalize="none" spellcheck="false" autocomplete="off"${required?' required':''} value="${escape(slug)}"></label>
  <p class="help">Use lowercase letters, numbers, hyphens and slashes, for example workshops/spring.${required?'':' Leave blank to use the original address.'}</p>
  <p role="status" data-restore-status>${escape(problem||(kept?'The page will use /site/'+slug:''))}</p>
  ${settings.hidden?'<p>This page will stay hidden from menus.</p>':menuFields(site,entry,required?'':entry.path,retry?slug:undefined)}
  ${recoveryLinks(links??draftPageLinks(site),target.id,entry.path)}
  <div class="actions">${submit}<button type="reset" class="secondary">Reset choices</button></div></form>`
}

type PageReview={copy?:LifecycleTarget&{body:string;actor:string;at:string;revision?:string};before?:string}

export function pageRestoreConflict(data:Dashboard,input:Record<string,unknown>,{copy,before}:PageReview={}){
 const draft=data.draft,page=draft&&activePages(draft.site).find(candidate=>pageId(candidate)===input.id)
 const preview=draft?`<p><a class="text-link" href="/preview/${encodeURIComponent(draft.id)}${page?'/'+escape(page.slug):''}" target="_blank" rel="noopener">Preview current draft (new tab)</a> · Saved ${timestamp(data,draft.created_at)}</p>`:''
 let choice='<p>This copy is no longer available to restore here. Open Page trash to check the latest deletion.</p>'
 if(page&&draft){
  const version=typeof input.revision==='string'?input.revision:undefined
  const history=historyUrl({kind:'page',id:pageId(page)},version,before)
  choice=`<p>“${escape(page.title)}” is already in the draft at ${escape(pagePath(draft.site,page.slug))}. Check the current page before choosing a version in History.</p>
   <p><a class="text-link" href="/app?page=${encodeURIComponent(page.slug)}">Open current page</a> · <a class="text-link" href="${escape(history)}">${version?'Review this version in History':'View history'}</a></p>`
 }else if(copy&&draft){
  const source=copy.revision?'Version you chose in History · Saved':'Text saved at deletion · Deleted'
  choice=`<p>Check the address and menu links, then choose again. Restoring saves a draft. Only the owner can publish it.</p>
   <article class="card edit-form"><h2>${escape(copy.title)}</h2>
   <p>${source} by ${actorName(data,copy.actor)} · ${timestamp(data,copy.at)} · <a class="text-link" href="${escape(historyUrl(copy))}">View history</a></p>
   <p class="plain-text">${escape(copy.body)}</p>
   ${restoreForm(data,draft.id,copy,{version:copy.revision,retry:{slug:input.restoreSlug}})}</article>`
 }
 return shell(data,'pages',`<section class="screen-sites page-recovery">
  <div class="screen-head"><div><h1>Page not restored</h1><p role="alert">Another editor saved a newer draft. Nothing was saved or published by this attempt.</p>${preview}</div></div>
  <div class="edit-form">${choice}<p><a class="text-link" href="/app/content/trash?kind=page">Page trash</a> · <a class="text-link" href="/app">Back to Pages</a></p></div></section>`)
}

export function postOrItemRestoreConflict(data:Dashboard,target:PostOrItem,review:Awaited<ReturnType<typeof postOrItemRestoreReview>>){
 const post=target.kind==='post',noun=post?'post':'item',trash=post?'Post trash':'Item trash'
 const title=post?'Post not restored':'Collection item not restored'
 const back=collection(target.kind,post?undefined:target.collection)
 const trashUrl=post?'/app/content/trash?kind=post':'/app/content/trash?kind=item&collection='+encodeURIComponent(target.collection)
 const copy=review?.copy,history=historyUrl(target,copy?.revision,review?.before)
 const historyLink=`<a class="text-link" href="${escape(history)}">${copy?.revision?'Review this version in History':'View history'}</a>`
 const comparison=review?restorePreview(target,review,{
  current:'Saved '+timestamp(data,review.at),
  heading:review.fromHistory?'Version you chose in History':'Text saved at deletion',
  selected:copy?`${review.fromHistory?'Saved':'Deleted'} by ${actorName(data,copy.actor)} · ${timestamp(data,copy.at)}`:'',
 }):''
 let choice=`<p>This copy is no longer available to restore here. Open ${trash} to check the latest deletion.</p>`
 if(review?.current){
  const unavailable=copy?'':' The version you chose is no longer available. Check the current text before choosing a version in History.'
  choice=`<p>This ${noun} is already in the draft.${unavailable}</p>${comparison}<p>${historyLink}</p>`
 }else if(review?.base&&copy){
  choice=`<p>This ${noun} is still in ${trash}. Other draft edits stay in place. Only the owner can publish it.</p>
   ${comparison}<div class="actions">${restoreForm(data,review.base,{...target,title:copy.title},{version:review.fromHistory?copy.revision:undefined})}${historyLink}</div>`
 }
 return {title,body:shell(data,post?'posts':'collections',`<section class="screen-sites page-recovery">
  <div class="screen-head"><div><h1>${title}</h1><p role="alert">Another editor saved a newer draft. Nothing was saved or published by this attempt.</p></div></div>
  <div class="edit-form">${choice}<p><a class="text-link" href="${escape(trashUrl)}">${trash}</a> · <a class="text-link" href="${escape(back.href)}">Back to ${back.label}</a></p></div></section>`)}
}

/** Rows are already permission-filtered and exclude expired trash. */
export function trashScreen(data: Dashboard, base: string, rows: TrashRow[], kind: ContentKind = 'page', collectionId?:string): string {
 const back = collection(kind,collectionId)
 const links=data.draft&&rows.some(row=>row.kind==='page')?draftPageLinks(data.draft.site):[]
 const items = rows.map(row => `<li class="revision"><span class="revision-dot" aria-hidden="true"></span><article class="revision-card"${row.kind==='page'?' id="restore-page-'+escape(row.id)+'"':''}>
  <div class="revision-head"><strong>${escape(row.title)}</strong><span class="pill">${row.kind === 'post' ? 'Post' : row.kind==='item'?'Collection item':'Page'}</span></div>
  <p>Deleted by ${actorName(data,row.actor)} · ${timestamp(data,row.deleted_at)}</p><p>Available to restore until ${timestamp(data,row.expires_at)}</p>
  ${row.body!==undefined?`<details><summary class="text-link">Read the text saved at deletion</summary><p class="plain-text">${escape(row.body)||'This page had no body text at deletion.'}</p></details>`:''}
  <div class="actions"><a class="text-link" href="${escape(historyUrl(row))}">View history</a>${row.kind==='page'?' to choose another version.':restoreForm(data,base,row)}</div>
  ${row.kind==='page'?restoreForm(data,base,row,{links}):''}</article></li>`).join('')
 const body = `<div class="screen-head"><div><h1>Trash</h1>${draftNotice}</div><a class="text-link" href="${back.href}">Back to ${back.label}</a></div>${rows.length ? `<section class="history" aria-label="Deleted content"><ol class="ribbon">${items}</ol></section>` : '<div class="empty"><strong>No deleted content to restore</strong><p>Deleted content appears here while it is still available to restore.</p></div>'}`
 const addresses=data.draft&&rows.some(row=>row.kind==='page')?addressBook(data.draft.site):''
 return shell(data,back.tab,`<section class="screen-sites">${body}${addresses}</section>`)
}

/** An explicit missing revision never silently previews a different version. */
export function historyScreen(data:Dashboard,history:Awaited<ReturnType<typeof contentHistory>>,before?:string):string {
 const {base,target,rows,selected,next,preview:review}=history
 const back=collection(target.kind,target.kind==='item'?target.collection:undefined)
 const versions = rows.map(row => `<li class="revision${row.state === 'published' ? ' is-live' : ''}"><span class="revision-dot" aria-hidden="true"></span><article class="revision-card"><div class="revision-head"><strong>${escape(row.title)}</strong><span class="pill ${row.state === 'published' ? 'pill-live-state' : 'pill-state'}">${row.state === 'published' ? 'Published version' : 'Draft version'}</span>${row === selected ? '<span class="pill">Selected</span>' : ''}</div><p>Saved by ${actorName(data,row.actor)} · ${timestamp(data,row.created_at)}</p>${target.kind==='page'&&row!==selected?`<p>Text · ${escape(row.body.slice(0,140))}${row.body.length>140?'…':''}</p>`:''}<a class="text-link" href="${escape(historyUrl(target,row.revision,before))}"${row === selected ? ' aria-current="page"' : ''}>Read version</a></article></li>`).join('')
 let preview=rows.length?'<p class="notice" role="status">This version is not available. Choose a saved version below.</p>':''
 if(selected){
  const stamp=`${selected.state==='published'?'Published version':'Draft version'} · Saved by ${actorName(data,selected.actor)} · ${timestamp(data,selected.created_at)}`
  const form=restoreForm(data,base,target,{version:selected.revision})
  if(target.kind==='page'){
   preview=`<section class="card" aria-labelledby="version-preview-title"><h2 id="version-preview-title">${escape(selected.title)}</h2><p>${stamp}</p>${selected.body?`<p class="plain-text">${escape(selected.body)}</p>`:'<p>This saved version has no body text.</p>'}${form}</section>`
  }else if(review){
   const comparison=restorePreview(target,review,{current:'Saved '+timestamp(data,review.at),heading:'Version you chose in History',selected:stamp})
   preview=`<section class="edit-form page-recovery" aria-label="Review before restoring">${comparison}${form}</section>`
  }
 }
 const browse=review?'<p><a class="text-link" href="#saved-versions-title">Browse saved versions</a></p>':''
 const older=next?`<p><a class="text-link" href="${escape(historyUrl(target,undefined,next))}">Older versions</a></p>`:''
 const body = `<div class="screen-head"><div><h1>History</h1><p>${escape(target.title)}</p>${draftNotice}${browse}</div><a class="text-link" href="${back.href}">Back to ${back.label}</a></div>${rows.length ? `${preview}<section class="history" aria-labelledby="saved-versions-title"><h2 id="saved-versions-title">Saved versions</h2><ol class="ribbon">${versions}</ol></section>` : '<div class="empty"><strong>No saved versions available</strong><p>There are no draft or published versions available for this item.</p></div>'}${older}`
 return shell(data,back.tab,`<section class="screen-sites">${body}</section>`)
}
