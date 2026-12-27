import type {Page,Site} from '../model'
import {draftPageLinks,type DraftPageLink} from '../page-link-references'
import {activePages,pageId,pagePath} from '../pages'
import {escape} from './kit'

/** A replacement can have the same name as the page it replaced. */
export function pageLinkOptions(site:Site){
 const pages=activePages(site),seen=new Set<string>(),duplicates=new Set<string>()
 for(const page of pages){
  if(seen.has(page.title))duplicates.add(page.title)
  seen.add(page.title)
 }
 return pages.map(page=>({id:pageId(page),slug:page.slug,
  title:page.title+(duplicates.has(page.title)?' · '+pagePath(site,page.slug):'')}))
}

function description(link:DraftPageLink){
 const label='“'+escape(link.label)+'”',title=link.target?'“'+escape(link.target.title)+'”':''
 if(link.reference){
  if(!link.target)return label+' links to a missing page.'
  return label+' follows '+title+(link.target.deleted?' (in the trash).':' at '+escape(link.path)+'.')
 }
 return label+' stays at '+escape(link.address)+(title?', now '+title+'.':'. No draft page has that address.')
}

/** Read the draft's links, never infer identity from the old slug. */
export function recoveryLinks(links:DraftPageLink[],id:string,path:string){
 const matches=links.filter(link=>link.reference===id||(!link.reference&&link.path===path))
 if(!matches.length)return ''
 const items=matches.map(link=>{
  const href=(link.canvas?'/app/canvas':'/app')+'?page='+encodeURIComponent(link.source.slug)
  return `<li>On <a class="text-link" href="${escape(href)}">${escape(link.source.title)}</a>, ${description(link)}</li>`
 }).join('')
 return `<div><p><strong>Links in draft pages (${matches.length})</strong></p><ul>${items}</ul><p>Links that follow the page use its restored address. Typed addresses stay as written.</p></div>`
}

export function pageLinkReview(page:Page,site:Site){
 const restored=site.trash?.findLast(entry=>entry.kind==='page'&&entry.id===pageId(page)&&entry.restoredAt)
 const links=draftPageLinks(site,restored?undefined:[page])
 const outgoing=links.filter(link=>pageId(link.source)===pageId(page))
 const missing=outgoing.filter(link=>!link.target||link.target.deleted)
 const warning=missing.length?`<p class="help">${missing.length} unavailable page ${missing.length===1?'link':'links'}. Open Search box and links to review.</p>`:''
 const destinations=outgoing.length?`<p><strong>Saved draft destinations</strong></p><ul>${outgoing.map(link=>`<li>${description(link)}${link.canvas?' <a class="text-link" href="/app/canvas?page='+encodeURIComponent(page.slug)+'">Edit on canvas</a>':''}</li>`).join('')}</ul>`:''
 return {warning,details:destinations+(restored?recoveryLinks(links,restored.id,restored.path):'')}
}

export function canvasLinkWarnings(page:Page,site:Site){
 const missing=draftPageLinks(site,[page]).filter(link=>link.canvas&&(!link.target||link.target.deleted))
 if(!missing.length)return ''
 return `<div class="page-link-warning"><p><strong>Unavailable links in the saved draft</strong></p><ul>${missing.map(link=>`<li>${description(link)}</li>`).join('')}</ul>
  <p>Choose another destination in Links and body blocks or review <a href="/app/content/trash?kind=page">Page trash</a>.</p></div>`
}
