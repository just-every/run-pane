import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { importedBody, importedText } from './import-body'
import { htmlFidelity, htmlForms, squarespaceBody } from './import-html'
import { normalizeSite } from './content'
import { cleanSlug, pagePath } from './pages'
import { importKinds, mappedImportPage, mappedImportPath, squarespaceFormat, squarespacePageKey, type ImportDocument, type InventoryItem, type ImportKind } from './import-report'
import type { Site, Page } from './model'

const text=(v:unknown)=>typeof v==='string'?v:''
const array=(v:any):any[]=>v===undefined?[]:Array.isArray(v)?v:[v]
const reasons:Partial<Record<ImportKind,string>>={post:'Blog posts are not supported by this importer yet; the source post is retained.',comment:'Comments and their threading and moderation state remain in the source export; no comments were created.',media:'Media was not fetched. Image storage and responsive copies are not available in this importer.','collection-item':'Collection items are retained as source rows; no collection destination is available.',event:'Events are retained in the source inventory; no event destination is available.',gallery:'Gallery layouts and captions are retained in the source inventory only.',product:'Product handoff to Stall is not available; no product was created.',form:'Forms and notification delivery were not recreated; review the original destination before moving.',author:'Author profiles are retained in the source inventory only.',taxonomy:'Categories and tags are retained in the source inventory only.',menu:'Source menus require an explicit navigation mapping.'}
function xml(source:string):any {
 if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('XML declarations of document types or entities are not accepted.')
 if(XMLValidator.validate(source)!==true)throw Error('Invalid XML export.')
 const value=new XMLParser({ignoreAttributes:false,parseTagValue:false,trimValues:false,processEntities:true,htmlEntities:true}).parse(source)
 assertNoCredentials(value);return value
}
function sourceUrl(value:unknown,origin?:string):string|undefined{
 if(value===undefined||value==='')return undefined
 if(typeof value!=='string')throw Error('Source URLs must be text.')
 let u:URL;try{u=new URL(value,origin)}catch{throw Error('Invalid source URL.')}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('Source URLs need HTTP(S) without credentials.')
 return u.href
}
function originUrl(value:unknown):string|undefined{return sourceUrl(value)?new URL(String(value)).origin:undefined}
const capturePath = (url: string) => new URL(url).pathname.replace(/^\/+|\/+$/g,'') || 'home'

function fillPage(item:InventoryItem,slug:string,body:string,pages:Page[],html?:string){
 try{cleanSlug(slug);if(pages.some(page=>page.slug===slug))throw Error('Duplicate page address.');if(!item.title.trim()||!body.trim())throw Error('A page needs a title and visible text.');if(item.title.length>120||body.length>20000)throw Error('Page exceeds native title/body limits.');pages.push({slug,title:item.title,body,...(html!==undefined?{importedHtml:html}:{})});item.targetSlug=slug}catch(error){item.reason=(error as Error).message}
}
function finish(format:string,name:string,description:string,pages:Page[],items:InventoryItem[],origin?:string):ImportDocument{
 let site=pages.length?normalizeSite({name,description,pages:pages.map(({importedHtml,...page})=>page)}):null
 if(site)for(const item of items.filter(item=>item.targetSlug)){
  const page=site.pages.find(page=>page.slug===item.targetSlug)!,source=pages.find(page=>page.slug===item.targetSlug)!.importedHtml
  if(source!==undefined){
   const html=importedBody(source,{base:item.oldUrl??origin,retainMedia:true,link:href=>{
    let url:URL;try{url=new URL(href)}catch{return undefined}
    if(origin&&url.origin===origin){const mapped=mappedImportPage(items,url,format);return mapped?mappedImportPath(site!,mapped,url,format):undefined}
    return href
   }})
   page.importedHtml=html;page.body=importedText(html)
   if(!page.body.trim()){delete item.targetSlug;item.reason='No supported visible body remains after inert source widgets are removed.';continue}
   const lost=[...(item.fidelity?.images.length?['Original media has no native copy; images remain inert.']:[]),...(item.fidelity?.buttons.length?['Interactive source buttons are not activated.']:[]),...(item.fidelity?.unresolved??[])]
   item.reason='Imported headings, lists and inline links are preserved with Pane styling. Original visual layout and unsupported widgets are not recreated.'+(lost.length?' '+lost.join(' '):'')
  }
 }
 if(site){site.pages=site.pages.filter(page=>items.some(item=>item.targetSlug===page.slug));if(!site.pages.length)site=null}
 return {site:site?normalizeSite(site):null,items,format,...(origin?{origin}:{})}
}
function wxrChannel(source:string) {
 const channel=xml(source)?.rss?.channel
 if(!channel||!['1.2','1.1','1.0'].includes(text(channel['wp:wxr_version']).trim()))throw Error('Expected a WordPress WXR export.')
 return channel
}

type CapturedDocument = { url: string; title: string; html: string; kind: 'page'|'post'|'collection-item'|'event'|'gallery' }

function squarespacePage(item: InventoryItem, html: string, base: string, captured: boolean, items: InventoryItem[], pages: Page[], slug: string): string {
 if (!captured) item.bodyOnly = true
 try {
  if (html.length > 100000) throw Error('Captured HTML exceeds the structured page limit.')
  const body = squarespaceBody(html, captured)
  for (const [index, block] of body.blocks.entries()) {
   items.push({id:item.id+'-block-'+index,kind:'unsupported',title:`${block} block on ${item.title}`,oldUrl:item.oldUrl,
    reason:`Squarespace ${block} blocks have no supported page mapping. The original block stays in the retained source.`})
  }
  const bodyText = importedText(importedBody(body.html, {base, retainMedia:true}))
  item.fidelity = htmlFidelity(body.html, base)
  fillPage(item, slug, bodyText, pages, body.html)
  return body.sourceHtml
 } catch (error) {
  item.reason = (error as Error).message
  return ''
 }
}

function wxrInventory(channel: any, origin: string | undefined, capture?: Map<string,CapturedDocument>) {
 const items:InventoryItem[]=[],pages:Page[]=[]
 for(const [index,entry] of array(channel.item).entries()){
  const type=text(entry['wp:post_type']),kind:ImportKind=type==='page'?'page':type==='post'?'post':type==='attachment'?'media':type==='nav_menu_item'?'menu':'unsupported'
  const slug = text(entry['wp:post_name'])
  const oldUrl = sourceUrl(kind==='media'?(entry['wp:attachment_url']??entry.link):entry.link,origin)
  const key = capture && oldUrl && !['media','menu'].includes(kind) ? squarespacePageKey(new URL(oldUrl)) : undefined
  const published = key ? capture!.get(key) : undefined
  if (published) capture!.delete(key!)
  const base = published?.url ?? oldUrl ?? origin ?? 'https://source.invalid'
  const html = published?.html ?? text(entry['content:encoded'])
  const item:InventoryItem={id:'wxr-'+(text(entry['wp:post_id'])||index),kind,title:text(entry.title)||published?.title||type,...(oldUrl?{oldUrl}:{}),...(kind!=='page'?{reason:reasons[kind]??'Unsupported WordPress post type: '+type}:{})}
  if (published && published.url !== oldUrl) item.aliases = [published.url]
  let formHtml = html
  if (capture && kind === 'page' && oldUrl && new URL(oldUrl).origin !== origin) {
   item.reason = 'This XML page URL is outside the captured source origin.'
  } else if (capture && kind === 'page' && (!published || published.kind === 'page')) {
   formHtml = squarespacePage(item, html, base, Boolean(published), items, pages, oldUrl ? capturePath(oldUrl) : slug)
  } else {
   item.fidelity = htmlFidelity(html, base)
   if (published && kind === 'page') {
    item.kind = published.kind
    item.reason = reasons[published.kind]
   } else if (kind === 'page') fillPage(item,slug,item.fidelity.text,pages,html)
  }
  if(/\[[a-z][\w-]*(?:[\s\]]|\/)/i.test(html))items.push({id:item.id+'-shortcodes',kind:'unsupported',title:item.title,reason:'WordPress shortcodes/plugin blocks are retained as source text, not executed.'})
  items.push(item)
  for(const [n,action] of htmlForms(formHtml,base).entries())items.push({id:item.id+'-form-'+n,kind:'form',title:'Form on '+item.title,...(oldUrl?{oldUrl}:{}),destination:action,reason:reasons.form})
  for(const [n,comment] of array(entry['wp:comment']).entries()){
   const state=({'1':'approved','0':'pending',spam:'spam'} as Record<string,string>)[text(comment['wp:comment_approved'])]??'other'
   items.push({id:item.id+'-comment-'+(text(comment['wp:comment_id'])||n),kind:'comment',title:'Comment on '+item.title,state,reason:reasons.comment,fields:{id:text(comment['wp:comment_id']),key:text(comment['pane:comment_key']),parent:text(comment['wp:comment_parent'])||'0',post:item.id,date:text(comment['wp:comment_date_gmt']),name:text(comment['wp:comment_author']),email:text(comment['wp:comment_author_email']),website:text(comment['wp:comment_author_url']),body:text(comment['wp:comment_content'])}})
  }
  addReferences(item, items, 'Inline image')
 }
 for(const [n,author] of array(channel['wp:author']).entries())items.push({id:'author-'+n,kind:'author',title:text(author['wp:author_display_name'])||text(author['wp:author_login']),reason:reasons.author})
 for(const key of ['wp:category','wp:tag','wp:term'])for(const [n,term] of array(channel[key]).entries())items.push({id:key+'-'+n,kind:'taxonomy',title:text(term['wp:cat_name']??term['wp:tag_name']??term['wp:term_name']),reason:reasons.taxonomy})
 return {items, pages}
}

function wordpress(source:string):ImportDocument{
 const channel = wxrChannel(source)
 const origin = originUrl(channel['wp:base_site_url'] ?? channel.link)
 const {pages, items} = wxrInventory(channel, origin)
 return finish('wordpress-wxr',text(channel.title)||'Imported WordPress site',text(channel.description).slice(0,500),pages,items,origin)
}

function addReferences(item: InventoryItem, items: InventoryItem[], imageTitle: string) {
 for(const [n,reason] of (item.fidelity?.unresolved??[]).entries())items.push({id:item.id+'-reference-'+n,kind:reason.startsWith('Invalid image')||reason==='Image has no source URL.'?'media':'unsupported',title:'Unresolved reference on '+item.title,reason})
 for(const [n,image] of (item.fidelity?.images??[]).entries())items.push({id:item.id+'-image-'+n,kind:'media',title:imageTitle,oldUrl:image,reason:reasons.media})
}
function staticJson(raw:any):ImportDocument{
 const site=normalizeSite(raw),origin=originUrl(raw.migration?.origin),items:InventoryItem[]=site.pages.map((page,index)=>({id:'page-'+index,kind:'page',title:page.title,...(!page.deleted?{targetSlug:page.slug}:{reason:'Deleted source page is retained in trash, not an active page.'}),oldUrl:sourceUrl(raw.pages[index].oldUrl,origin)??pagePath(site,page.slug),fidelity:page.importedHtml?htmlFidelity(page.importedHtml,'https://source.invalid'):{text:page.body,links:page.links?.map(link=>link.url)??[],headings:[],lists:[],images:[],buttons:[],formatting:[]}}))
 if(raw.migration!==undefined&&(!raw.migration||typeof raw.migration!=='object'||Array.isArray(raw.migration)))throw Error('Migration inventory must be an object.')
 const inventory=raw.migration?.items??[]
 if(!Array.isArray(inventory)||inventory.length>2000)throw Error('Migration inventory needs at most 2,000 items.')
 for(const [index,entry] of inventory.entries()){
  if(!entry||!importKinds.includes(entry.kind)||typeof entry.title!=='string')throw Error('Each inventory item needs a supported kind and title.')
  const item:InventoryItem={id:'inventory-'+index,kind:entry.kind,title:entry.title,reason:reasons[entry.kind as ImportKind]??'Inventory-only item has no native mapping.',...(entry.oldUrl?{oldUrl:sourceUrl(entry.oldUrl,origin)}:{}),...(entry.state?{state:String(entry.state)}:{}),...(entry.destination?{destination:String(entry.destination)}:{})}
  if(entry.html!==undefined){if(typeof entry.html!=='string')throw Error('Inventory HTML must be text.');item.fidelity=htmlFidelity(entry.html,item.oldUrl??origin??'https://source.invalid')}
  items.push(item)
 }
 // Fields the native normalizer does not keep must be named, never silently lost.
 const known=new Set(['schemaVersion','migration',...Object.keys(site)])
 for(const key of Object.keys(raw))if(!known.has(key))items.push({id:'field-'+key,kind:'unsupported',title:key,reason:'No site-field mapping for '+key+'.'})
 for(const [index,page] of raw.pages.entries())for(const key of Object.keys(page))if(key!=='oldUrl'&&!(key in site.pages[index]))items.push({id:'page-'+index+'-'+key,kind:'unsupported',title:page.title+' / '+key,reason:'No active page-field mapping for '+key+'.'})
 return {site,items,format:'static-site-json-v1',...(origin?{origin}:{})}
}
/** Exported HTML/sitemap/RSS captures are data, never authority to crawl a host. */
function readSitemap(source: unknown, origin: string): Set<string> {
 if (typeof source !== 'string') throw Error('Sitemap must be XML text.')
 const parsed = xml(source)
 if (parsed.sitemapindex) throw Error('Capture a flattened URL sitemap, including all child sitemaps.')
 if (!parsed.urlset) throw Error('Expected a URL sitemap.')
 const locations = array(parsed.urlset.url).flatMap(node => node && typeof node === 'object' ? array(node.loc).filter(v => typeof v === 'string') : [])
 return new Set(locations.map(value => sourceUrl(value, origin)!))
}

function readCapturedDocument(doc: any, origin: string): CapturedDocument {
 const url = sourceUrl(doc?.url, origin)
 if (!url || new URL(url).origin !== origin || new URL(url).hash || typeof doc.html !== 'string') throw Error('Each captured document needs unique same-origin URL and HTML text.')
 if (doc.kind !== undefined && !['page','post','collection-item','event','gallery'].includes(doc.kind)) throw Error('Captured content kind must be page, post, collection-item, event or gallery.')
 return {url, title:text(doc.title), html:doc.html, kind:doc.kind ?? 'page'}
}

function squarespace(raw: any): ImportDocument {
 if (typeof raw.exportXml !== 'string') throw Error('A Squarespace move needs a WXR XML export and a published-site capture.')
 const channel = wxrChannel(raw.exportXml)
 const origin = originUrl(raw.origin)
 if (!origin || !Array.isArray(raw.documents) || raw.documents.length > 1000) throw Error('A Squarespace capture needs its source origin and at most 1,000 captured documents.')
 const exportOrigin = originUrl(channel['wp:base_site_url'] ?? channel.link)
 if (exportOrigin && exportOrigin !== origin) throw Error('The Squarespace export and capture must use the same source origin.')
 const sitemap = readSitemap(raw.sitemap, origin)
 const capture = new Map<string,CapturedDocument>()
 for (const rawDocument of raw.documents) {
  const document = readCapturedDocument(rawDocument, origin)
  const key = squarespacePageKey(new URL(document.url))
  if (capture.has(key)) throw Error('Each Squarespace capture needs a unique page URL.')
  capture.set(key, document)
 }
 const {items, pages} = wxrInventory(channel, origin, capture)
 for (const [index, document] of [...capture.values()].entries()) {
  const {url, html, kind} = document
  const item: InventoryItem = {id:'document-'+index, kind, title:document.title || capturePath(url), oldUrl:url}
  const formHtml = kind === 'page' ? squarespacePage(item, html, url, true, items, pages, capturePath(url)) : html
  if (kind !== 'page') {
   item.reason = reasons[kind]
   item.fidelity = htmlFidelity(html, url)
  }
  items.push(item)
  addReferences(item, items, 'Source image')
  for (const [n, action] of htmlForms(formHtml, url).entries()) items.push({id:item.id+'-form-'+n,kind:'form',title:'Form on '+item.title,oldUrl:url,destination:action,reason:reasons.form})
 }
 const pageAddresses = new Map<string,InventoryItem>()
 for (const item of items) if (['page','post','collection-item','event','gallery'].includes(item.kind)) {
  for (const url of [item.oldUrl, ...(item.aliases ?? [])]) if (url) {
   const key = squarespacePageKey(new URL(url))
   if (!pageAddresses.has(key) || item.targetSlug) pageAddresses.set(key, item)
  }
 }
 for (const url of sitemap) {
  const address = new URL(url)
  if (address.origin !== origin || address.hash) throw Error('Squarespace sitemap URLs must be on the capture origin and have no fragment.')
  const item = pageAddresses.get(squarespacePageKey(address))
  if (!item) items.push({id:'missing-'+items.length,kind:'page',title:url,oldUrl:url,reason:'Sitemap URL has no captured HTML or matching XML entry.'})
  else if (item.oldUrl !== url && !item.aliases?.includes(url)) (item.aliases ??= []).push(url)
 }
 items.push({id:'crawl-authority',kind:'unsupported',title:'Live crawl and domain-control proof',reason:'This upload is an offline capture. Ownership has not been verified, and the live site has not been crawled.'})
 return finish(squarespaceFormat,text(channel.title).trim().slice(0,120)||'Imported Squarespace site',text(channel.description).slice(0,500),pages,items,origin)
}

/** Exported HTML/sitemap/RSS captures are data, never authority to crawl a host. */
function snapshot(raw:any):ImportDocument {
 if(!['wix-snapshot-v1','webflow-snapshot-v1','framer-snapshot-v1','durable-snapshot-v1'].includes(raw.format))throw Error('Unsupported import snapshot format.')
 const origin=originUrl(raw.origin)
 if(!origin||!Array.isArray(raw.documents)||raw.documents.length>1000)throw Error('A snapshot needs its source origin and at most 1,000 captured documents.')
 const items:InventoryItem[]=[],pages:Page[]=[],sitemap=raw.sitemap===undefined?new Set<string>():readSitemap(raw.sitemap,origin),posts=new Set<string>()
 if(raw.rss!==undefined){if(typeof raw.rss!=='string')throw Error('RSS must be XML text.');const channel=xml(raw.rss)?.rss?.channel;if(!channel)throw Error('Expected an RSS channel.');for(const post of array(channel.item)){const url=sourceUrl(post.link,origin);if(!url)throw Error('Each RSS item needs a URL.');posts.add(url)}}
 const seen=new Set<string>()
 for(const [index,rawDocument] of raw.documents.entries()){
  const doc=readCapturedDocument(rawDocument,origin),url=doc.url
  if(seen.has(url))throw Error('Each captured document needs unique same-origin URL and HTML text.')
  seen.add(url)
  const fidelity=htmlFidelity(doc.html,url)
  const kind:ImportKind=posts.has(url)?'post':doc.kind
  const item:InventoryItem={id:'document-'+index,kind,title:doc.title||'Imported page',oldUrl:url,fidelity}
  if(kind!=='page')item.reason=reasons[kind]
  else {
   fillPage(item,capturePath(url),fidelity.text,pages,doc.html)
  }
  items.push(item)
  addReferences(item, items, 'Source image')
  for(const [n,action] of htmlForms(doc.html,url).entries())items.push({id:item.id+'-form-'+n,kind:'form',title:'Form on '+item.title,oldUrl:url,destination:action,reason:reasons.form})
 }
 for(const url of new Set([...sitemap,...posts]))if(!seen.has(url))items.push({id:'missing-'+items.length,kind:posts.has(url)?'post':'page',title:url,oldUrl:url,reason:(posts.has(url)?'RSS post has no captured HTML; '+reasons.post:'Sitemap URL has no captured HTML.')+(typeof raw.captureFailures?.[url]==='string'?' '+raw.captureFailures[url]:'')})
 if(raw.format==='wix-snapshot-v1'){
  if(raw.sitemap===undefined||raw.rss===undefined)throw Error('A Wix capture needs its published URL sitemap and blog RSS.')
  items.push({id:'crawl-authority',kind:'unsupported',title:'Live crawl and domain-control proof',reason:'This upload is an offline capture. Ownership has not been verified, and the live site has not been crawled.'})
 }
 if(raw.collections!==undefined&&!Array.isArray(raw.collections))throw Error('Collections must be a list of named CSV exports.')
 for(const [collectionIndex,collection] of (raw.collections??[]).entries()){
  if(!collection||typeof collection.name!=='string'||typeof collection.csv!=='string')throw Error('Each collection needs a name and CSV text.')
  const rows=csvRows(collection.csv),header=rows.shift()
  if(!header?.length||header.some(value=>!value)||new Set(header).size!==header.length)throw Error('Collection CSV needs unique, nonempty field names.')
  for(const [n,row] of rows.entries()){
   if(row.length!==header.length)throw Error('Collection CSV row '+(n+2)+' has the wrong field count.')
   const fields=Object.fromEntries(header.map((field,i)=>[field,row[i]])),urlField=header.find(field=>['url','link','source url'].includes(field.toLowerCase()))
   const oldUrl=urlField&&fields[urlField]?sourceUrl(fields[urlField],origin):undefined
   items.push({id:'collection-'+collectionIndex+'-row-'+(n+2),kind:'collection-item',title:collection.name+' / row '+(n+2),fields,...(oldUrl?{oldUrl}:{}),reason:reasons['collection-item']})
  }
 }
 return finish(raw.format,text(raw.name)||'Imported site',text(raw.description),pages,items,origin)
}
/** Quoted CSV fields retain commas, escaped quotes, CRLF and embedded newlines. */
function csvRows(source:string):string[][]{
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false,closed=false
 const cell=()=>{row.push(field);field='';closed=false},line=()=>{cell();if(row.some(value=>value!==''))rows.push(row);row=[]}
 source=source.replace(/^\uFEFF/,'')
 for(let i=0;i<source.length;i++){
  const c=source[i]
  if(quoted){if(c!=='"')field+=c;else if(source[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}
  else if(c===',')cell()
  else if(c==='\r'||c==='\n'){line();if(c==='\r'&&source[i+1]==='\n')i++}
  else if(closed){if(c!==' '&&c!=='\t')throw Error('Text after CSV closing quote.')}
  else if(c==='"'){if(field)throw Error('CSV quote must start a field.');quoted=true}
  else field+=c
 }
 if(quoted)throw Error('Unclosed CSV quote.');line();return rows
}
export function parseImportDocument(source:string):ImportDocument{
 if(typeof source!=='string'||new TextEncoder().encode(source).byteLength>512000)throw Error('Move-in accepts an export up to 512,000 bytes.')
 if(source.trimStart().startsWith('<'))return wordpress(source)
 let raw:any;try{raw=JSON.parse(source)}catch{throw Error('Move-in expects a JSON site object or a WordPress WXR XML export.')}
 assertNoCredentials(raw)
 if(raw?.format===squarespaceFormat)return squarespace(raw)
 if(raw?.format)return snapshot(raw)
 if(raw?.schemaVersion!==1)throw Error('Expected static-site-json-v1 with schemaVersion 1.')
 return staticJson(raw)
}
