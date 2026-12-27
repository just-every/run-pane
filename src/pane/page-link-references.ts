import {richText} from '../../public/pane-rich.mjs'
import type {Page,Site} from './model'
import type {RichNode} from './sections'
import {activePages,pageId,pagePath} from './pages'
/** References retain page identity; publication resolves the chosen revision's URL. */
export function pageReference(url:string):string|undefined{
 if(!url.startsWith('page:'))return undefined
 let id:string
 try{id=decodeURIComponent(url.slice(5))}catch{throw Error('Invalid page reference.')}
 if(!id||id.length>240||/[\u0000-\u001f]/.test(id))throw Error('Choose a page destination.')
 return id
}
export function referenceUrl(site:Site,url:string):string|null{
 const id=pageReference(url)
 if(id===undefined)return url
 const page=activePages(site).find(page=>pageId(page)===id)
 return page?pagePath(site,page.slug):null
}

/** Internal page links in the editor's desktop frame stay in the editor. */
export function editorPageUrl(site:Site,url:string){
 if(!/^\/site(?:[/?#]|$)/.test(url))return url
 const {pathname,hash}=new URL(url,'https://site.invalid')
 const page=activePages(site).find(page=>pagePath(site,page.slug)===pathname)
 if(page)return '/app?page='+encodeURIComponent(page.slug)+hash
 return site.trash?.some(entry=>entry.kind==='page'&&entry.path===pathname)?undefined:url
}

export type DraftPageLink={
 source:Page; label:string; canvas:boolean; reference?:string; path?:string; address?:string; target?:Page
}

/** Keep each occurrence. Two identical labels can follow different pages,
 * and a literal address belongs to whoever holds it in this draft. */
export function draftPageLinks(site:Site,sources=activePages(site)):DraftPageLink[]{
 const byId=new Map(site.pages.map(page=>[pageId(page),page]))
 const byPath=new Map(activePages(site).map(page=>[pagePath(site,page.slug),page]))
 const links:DraftPageLink[]=[]
 for(const source of sources){
  function add(label:string,href:string,canvas:boolean){
   const reference=pageReference(href)
   if(reference!==undefined){
    const target=byId.get(reference)
    links.push({source,label,canvas,reference,target,path:target&&!target.deleted?pagePath(site,target.slug):undefined})
   }else if(/^\/site(?:[/?#]|$)/.test(href)){
    const path=new URL(href,'https://site.invalid').pathname
    if(byPath.has(path)||site.trash?.some(entry=>entry.kind==='page'&&entry.path===path))
     links.push({source,label,canvas,path,address:href,target:byPath.get(path)})
   }
  }
  function walk(nodes:RichNode[]){
   for(const node of nodes){
    if(node.tag==='a')add(richText(node.children),node.href,true)
    else if('children' in node)walk(node.children)
   }
  }
  for(const section of source.sections??[])for(const block of section.blocks){
   if(block.link)add(block.text||block.caption||'Image',block.link.href,true)
   if(block.content)walk(block.content)
  }
  for(const link of source.links??[])add(link.label,link.url,false)
 }
 return links
}
