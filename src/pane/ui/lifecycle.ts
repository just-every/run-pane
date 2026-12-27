import type { Dashboard,Site } from '../model'
import {MenuPlacementConflict,pageMenuLocations,trashItems,type TrashEntry} from '../lifecycle'
import {activePages,pageId,pagePath} from '../pages'
import {draftPageLinks,type DraftPageLink} from '../page-link-references'
import {recoveryLinks} from './page-links'
import { escape, hidden, key, when } from './kit'
import { shell } from './shell'

export type ContentKind = 'page' | 'post' | 'item'
export type LifecycleTarget = { kind: ContentKind; id: string; title: string; collection?:string; folder?:string; hidden?:boolean }
export type TrashRow = LifecycleTarget & { deleted_at: string; actor: string; expires_at: string; body?:string }
export type HistoryRow = {
 revision: string; title: string; body: string; created_at: string; actor: string; state: 'draft' | 'published'
}

const collection = (kind: ContentKind, id?:string) => kind === 'item' ? {tab:'pages' as const,href:'/app/collections'+(id?'?collection='+encodeURIComponent(id):''),label:'Collections'} : kind === 'post' ? {tab:'posts' as const, href:'/app/posts', label:'Posts'} : {tab:'pages' as const, href:'/app', label:'Pages'}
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

function menuFields(site:Site,entry:TrashEntry,occupied:boolean){
 if(site.navigation&&!entry.placement.length)return '<p>No saved menu links to put back.</p>'
 const destination=occupied?'':entry.path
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
 return `${positions?`<div data-restore-menu="${escape(destination)}"><p><strong>Where saved links will go if you restore them</strong></p>${positions}</div>`:'<p>The menu follows the order in Pages and folders.</p>'}
  <label>Menu placement<select name="restoreMenu"><option value="saved">${site.navigation?'Restore saved links':'Use page order'}</option><option value="omit">Leave out of menus</option></select></label>
  <p class="help">Only missing links are added. Existing links keep their order and addresses. A page left out of menus still opens by address, including through typed links.</p>`
}

function addressBook(site:Site){
 const addresses=site.pages.map(page=>[page.slug,pageId(page)])
 return `<div data-restore-addresses hidden>${escape(JSON.stringify(addresses))}</div><script src="/pane-organization.js" defer></script>`
}

function restoreForm(data:Dashboard,base:string,target:LifecycleTarget,version?:HistoryRow,links?:DraftPageLink[]):string {
 const fields=key()+hidden('kind',target.kind)+hidden('id',target.id)+hidden('base',base)
  +(target.kind==='item'&&target.collection?hidden('collection',target.collection):'')+(version?hidden('revision',version.revision):'')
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
 return `${version?addressBook(site):''}<form method="post" action="/app/content/restore" class="edit-form page-recovery">${fields}
  <p>Original address <strong>${escape(entry.path)}</strong>${settings.folder?' · Folder '+escape(settings.folder):''}</p>
  ${taken?`<p>“${escape(taken.title)}” ${pagePath(site,taken.slug)===entry.path?'now uses this address':'holds this name as the home page'} and will keep it. Choose a different address for the restored page.</p>`:held?'<p>Another deleted page holds this address. Choose an unused address.</p>':''}
  <label>Page address after /site/<input name="restoreSlug" maxlength="240" autocapitalize="none" spellcheck="false" autocomplete="off"${occupied?' required':''} value="${occupied||entry.path==='/site'?'':escape(entry.path.slice(6))}"></label>
  <p class="help">Use lowercase letters, numbers, hyphens and slashes, for example workshops/spring.${occupied?'':' Leave blank to use the original address.'}</p>
  <p role="status" data-restore-status></p>
  ${settings.hidden?'<p>This page will stay hidden from menus.</p>':menuFields(site,entry,occupied)}
  ${recoveryLinks(links??draftPageLinks(site),target.id,entry.path)}
  <div class="actions">${submit}<button type="reset" class="secondary">Reset choices</button></div></form>`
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
  ${row.kind==='page'?restoreForm(data,base,row,undefined,links):''}</article></li>`).join('')
 const body = `<div class="screen-head"><div><h1>Trash</h1>${draftNotice}</div><a class="text-link" href="${back.href}">Back to ${back.label}</a></div>${rows.length ? `<section class="history" aria-label="Deleted content"><ol class="ribbon">${items}</ol></section>` : '<div class="empty"><strong>No deleted content to restore</strong><p>Deleted content appears here while it is still available to restore.</p></div>'}`
 const addresses=data.draft&&rows.some(row=>row.kind==='page')?addressBook(data.draft.site):''
 return shell(data,back.tab,`<section class="screen-sites">${body}${addresses}</section>`)
}

/** An explicit missing revision never silently previews a different version. */
export function historyScreen(data: Dashboard, base: string, target: LifecycleTarget, rows: HistoryRow[], selectedRevision?: string, before?: string, next?: string): string {
 const back = collection(target.kind,target.collection)
 const selected = selectedRevision === undefined ? rows[0] : rows.find(row => row.revision === selectedRevision)
 const versions = rows.map(row => `<li class="revision${row.state === 'published' ? ' is-live' : ''}"><span class="revision-dot" aria-hidden="true"></span><article class="revision-card"><div class="revision-head"><strong>${escape(row.title)}</strong><span class="pill ${row.state === 'published' ? 'pill-live-state' : 'pill-state'}">${row.state === 'published' ? 'Published version' : 'Draft version'}</span>${row === selected ? '<span class="pill">Selected</span>' : ''}</div><p>Saved by ${actorName(data,row.actor)} · ${timestamp(data,row.created_at)}</p>${target.kind==='page'&&row!==selected?`<p>Text · ${escape(row.body.slice(0,140))}${row.body.length>140?'…':''}</p>`:''}<a class="text-link" href="${escape(historyUrl(target,row.revision,before))}"${row === selected ? ' aria-current="page"' : ''}>Read version</a></article></li>`).join('')
 const preview = selected ? `<section class="card" aria-labelledby="version-preview-title"><h2 id="version-preview-title">${escape(selected.title)}</h2><p>${selected.state === 'published' ? 'Published version' : 'Draft version'} · Saved by ${actorName(data,selected.actor)} · ${timestamp(data,selected.created_at)}</p>${selected.body ? `<p class="plain-text">${escape(selected.body)}</p>` : '<p>This saved version has no body text.</p>'}${restoreForm(data,base,target,selected)}</section>` : rows.length ? '<p class="notice" role="status">This version is not available. Choose a saved version below.</p>' : ''
 const older=next?`<p><a class="text-link" href="${escape(historyUrl(target,undefined,next))}">Older versions</a></p>`:''
 const body = `<div class="screen-head"><div><h1>History</h1><p>${escape(target.title)}</p>${draftNotice}</div><a class="text-link" href="${back.href}">Back to ${back.label}</a></div>${rows.length ? `${preview}<section class="history" aria-labelledby="saved-versions-title"><h2 id="saved-versions-title">Saved versions</h2><ol class="ribbon">${versions}</ol></section>` : '<div class="empty"><strong>No saved versions available</strong><p>There are no draft or published versions available for this item.</p></div>'}${older}`
 return shell(data,back.tab,`<section class="screen-sites">${body}</section>`)
}
