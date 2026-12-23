import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { importedBody, importedBodyLimit, importedText } from './import-body'
import { htmlFidelity, squarespaceBody } from './import-html'
import { normalizeSite } from './content'
import { pagePath, cleanSlug } from './pages'
import { array, csvRows, formInventory, htmlReferences, originUrl, reasons, sourceUrl, text, wxrChannel, wxrInventory, xml } from './import-wxr'
import { wordpress } from './import-wordpress'
import { wordpressBundle, wordpressFormat } from './import-wordpress-source'
import { inquiriesFormat, inquiriesShape } from './import-inquiries-csv'
import { importKinds, sourcePageKey, squarespaceFormat, type ImportDocument, type InventoryItem, type ImportKind } from './import-report'
import type { Site, Page } from './model'

const maxSourceBytes=512000,maxWordpressBytes=1000000
function fillPage(item:InventoryItem,slug:string,body:string,pages:Page[],html?:string){
 try{cleanSlug(slug);if(pages.some(page=>page.slug===slug))throw Error('Duplicate page address.');if(!item.title.trim()||!body.trim())throw Error('A page needs a title and visible text.');if(item.title.length>120||body.length>20000)throw Error('Page exceeds native title/body limits.');pages.push({slug,title:item.title,body,...(html!==undefined?{importedHtml:html}:{})});item.targetSlug=slug}catch(error){item.reason=(error as Error).message}
}
function finish(format:string,name:string,description:string,pages:Page[],items:InventoryItem[],origin?:string):ImportDocument{
 const sourcePages=new Map(pages.map(page=>[page.slug,page]))
 const targets=new Map<string,InventoryItem>()
 for(const item of items)if(item.oldUrl&&item.targetSlug){const key=sourcePageKey(format,item.oldUrl);if(!targets.has(key))targets.set(key,item)}
 const home=format===squarespaceFormat&&origin?targets.get(sourcePageKey(format,origin))?.targetSlug:undefined
 let site=pages.length?normalizeSite({name,description,home,pages:pages.map(({importedHtml,...page})=>page)}):null
 if(site)for(const item of items.filter(item=>item.targetSlug)){
  const page=site.pages.find(page=>page.slug===item.targetSlug)!,source=sourcePages.get(item.targetSlug!)!
  if(source.importedHtml!==undefined){
   const html=importedBody(source.importedHtml,{base:item.oldUrl??origin,retainMedia:true,link:href=>{
    let url:URL;try{url=new URL(href)}catch{return undefined}
    if(origin&&url.origin===origin){const mapped=targets.get(sourcePageKey(format,url.href));return mapped?.targetSlug?pagePath(site!,mapped.targetSlug)+(format===squarespaceFormat?url.search:'')+url.hash:undefined}
    return href
   }})
   page.importedHtml=html;page.body=importedText(html)
   if(!page.body.trim()){delete item.targetSlug;item.reason='No supported visible body remains after inert source widgets are removed.';continue}
   const lost=[...(item.reason?[item.reason]:[]),...(item.fidelity?.images.length?['Original media has no native copy; images remain inert.']:[]),...(item.fidelity?.buttons.length?['Interactive source buttons are not activated.']:[]),...(item.fidelity?.unresolved??[])]
   item.reason='Imported headings, lists and inline links are preserved with Pane styling. Original visual layout and unsupported widgets are not recreated.'+(lost.length?' '+lost.join(' '):'')
  }
 }
 if(site){site.pages=site.pages.filter(page=>items.some(item=>item.targetSlug===page.slug));if(home&&!site.pages.some(page=>page.slug===home))delete site.home;if(!site.pages.length)site=null}
 if(format===squarespaceFormat){
  const unresolved:InventoryItem[]=[]
  for(const item of items){
   if(!item.targetSlug)continue
   for(const [index,href] of [...new Set(item.fidelity?.links)].entries()){
    const url=new URL(href)
    if(url.origin!==origin||targets.get(sourcePageKey(format,href))?.targetSlug)continue
    unresolved.push({id:item.id+'-link-'+index,kind:'unsupported',title:'Internal link on '+item.title,oldUrl:href,reason:'No imported page matches this internal link. The link label is kept in the draft.'})
   }
  }
  items.push(...unresolved)
 }
 return {site:site?normalizeSite(site):null,items,format,...(origin?{origin}:{})}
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
function sitemapUrls(value:unknown,origin:string):Set<string>{
 if(value===undefined)return new Set()
 if(typeof value!=='string')throw Error('Sitemap must be XML text.')
 const parsed=xml(value)
 if(parsed.sitemapindex)throw Error('Capture a flattened URL sitemap, including all child sitemaps.')
 if(!parsed.urlset)throw Error('Expected a URL sitemap.')
 const locations=array(parsed.urlset.url).flatMap(node=>node&&typeof node==='object'?array(node.loc).filter(v=>typeof v==='string'):[])
 return new Set(locations.map(value=>sourceUrl(value,origin)!))
}
type CapturedDocument={id:string;url:string;html:string;title:string;kind:ImportKind}
function capturedDocuments(raw:any,origin:string):CapturedDocument[]{
 const seen=new Set<string>()
 return raw.documents.map((doc:any,index:number)=>{
  const url=sourceUrl(doc?.url,origin)
  if(!url||new URL(url).origin!==origin||new URL(url).hash||typeof doc.html!=='string')throw Error('Each captured document needs unique same-origin URL and HTML text.')
  const key=sourcePageKey(raw.format,url)
  if(seen.has(key))throw Error('Each captured document needs unique same-origin URL and HTML text.')
  seen.add(key)
  if(doc.kind!==undefined&&!['page','post','collection-item','event','gallery'].includes(doc.kind))throw Error('Captured content kind must be page, post, collection-item, event or gallery.')
  return {id:'document-'+index,url,html:doc.html,title:text(doc.title)||'Imported page',kind:doc.kind??'page'}
 })
}
const pathSlug=(url:string)=>new URL(url).pathname.replace(/^\/+|\/+$/g,'')||'home'
const capturedBlockKinds=new Map<string,ImportKind>([['form','form'],['newsletter','form'],['gallery','gallery'],['product','product'],['menu','collection-item'],['calendar','event'],['events','event']])
const wxrPageFields=new Set(['title','link','wp:post_id','wp:post_type','wp:post_name','wp:status','content:encoded','wp:comment'])
const wxrChannelFields=new Set(['title','link','description','wp:wxr_version','wp:base_site_url','item','wp:author','wp:category','wp:tag','wp:term'])

function unmappedXmlFields(record:Record<string,unknown>,mapped:Set<string>):string[]{
 return Object.keys(record).filter(field=>!mapped.has(field)&&(field!=='#text'||text(record[field]).trim()))
}

function squarespaceReviewBody(item:InventoryItem,sourceHtml:string,url:string,captured:boolean){
 const body=squarespaceBody(sourceHtml,captured)
 const fidelity=htmlFidelity(body.html,url)
 const exceptions=[...htmlReferences({...item,fidelity},captured?'Source image':'Inline image')]
 for(const [n,block] of body.skipped.entries()){
  const kind=capturedBlockKinds.get(block.type)??'unsupported'
  const reason='Squarespace '+block.type+' block was skipped. '+(kind!=='collection-item'&&reasons[kind]||'This block has no native import mapping.')
  const blockItem={id:item.id+'-block-'+n,kind,title:block.type+' block on '+item.title,oldUrl:item.oldUrl,reason}
  const forms=formInventory(blockItem,block.html,url)
  const destination=kind==='form'?forms.shift()?.destination:undefined
  exceptions.push({...blockItem,...(destination?{destination}:{})},...forms,...htmlReferences({...blockItem,fidelity:htmlFidelity(block.html,url)},'Image in skipped block'))
 }
 return {html:body.html,fidelity,exceptions}
}

function addExportBodyExceptions(items:InventoryItem[],item:InventoryItem,html:string,base:string,capture:ReturnType<typeof squarespaceReviewBody>){
 const exported=squarespaceReviewBody({...item,id:item.id+'-xml'},html,base,false)
 const duplicateKey=(row:InventoryItem)=>JSON.stringify([row.kind,row.reason,row.destination,row.kind==='media'?row.oldUrl:undefined])
 const capturedExceptions=capture.exceptions.map(duplicateKey)
 for(const exception of exported.exceptions){
  const index=capturedExceptions.indexOf(duplicateKey(exception))
  if(index===-1)items.push(exception)
  else capturedExceptions.splice(index,1)
 }
 const differences:string[]=[]
 if(exported.fidelity.text&&exported.fidelity.text!==capture.fidelity.text)differences.push('visible text')
 for(const field of ['headings','links','lists','images','buttons','formatting','anchors'] as const){
  if(exported.fidelity[field]?.some(value=>!capture.fidelity[field]?.includes(value)))differences.push(field)
 }
 if(differences.length)items.push({id:item.id+'-xml-body',kind:'unsupported',title:'XML body on '+item.title,oldUrl:item.oldUrl,reason:'Captured HTML was used for this page. Different XML body content remains in the export: '+differences.join(', ')+'.'})
}

function squarespaceMarkup(html:string,base:string):{html:string;body:string}|{error:string}{
 try{
  const markup=importedBody(html,{base,retainMedia:true})
  if(markup.length>importedBodyLimit)return {error:'Imported body exceeds its structured-content limit.'}
  const body=importedText(markup)
  if(body.length>20000)return {error:'Page exceeds the native body limit.'}
  return body?{html:markup,body}:{error:'No supported visible body remains.'}
 }catch(error){return {error:(error as Error).message}}
}

function squarespace(raw:any,origin:string,documents:CapturedDocument[],sitemap:Set<string>):ImportDocument{
 if(typeof raw.exportXml!=='string'||typeof raw.sitemap!=='string')throw Error('A Squarespace import needs its XML export and published URL sitemap.')
 const channel=wxrChannel(raw.exportXml)
 const exportOrigin=originUrl(channel['wp:base_site_url']??channel.link)
 if(exportOrigin&&exportOrigin!==origin)throw Error('The Squarespace XML export and capture must use the same source origin.')
 if([...sitemap].some(url=>!url||new URL(url).origin!==origin||new URL(url).hash))throw Error('Squarespace sitemap URLs must belong to the capture origin and have no fragments.')

 const {items,pageSources}=wxrInventory(channel,origin,false),pages:Page[]=[]
 const xmlFields=unmappedXmlFields(channel,wxrChannelFields)
 if(xmlFields.length)items.push({id:'wxr-channel-fields',kind:'unsupported',title:'XML site fields',reason:'These fields remain in the XML export without a native mapping ('+xmlFields.join(', ')+').' })
 const name=text(channel.title).trim()||text(raw.name).trim()||'Imported Squarespace site'
 const description=text(channel.description)
 if(name.length>120||description.length>500)items.push({id:'wxr-channel-limits',kind:'unsupported',title:'XML site title and description',reason:'Site title or description exceeds Pane’s length limits. The full values remain in the retained export.'})
 const key=(url:string)=>sourcePageKey(squarespaceFormat,url)
 const captured=new Map(documents.map(doc=>[key(doc.url),doc]))
 const known=new Map<string,InventoryItem>()
 for(const item of items)if(item.oldUrl&&['page','post','unsupported'].includes(item.kind)){
  const address=key(item.oldUrl)
  if(!known.has(address)||item.kind==='page')known.set(address,item)
 }
 const rememberUrl=(item:InventoryItem,url:string)=>{
  if(url!==item.oldUrl&&!item.oldUrlAliases?.includes(url))(item.oldUrlAliases??=[]).push(url)
 }
 const occupied=new Set(documents.filter(doc=>key(doc.url)!==origin).map(doc=>pathSlug(doc.url)))
 for(const [item,{slug}] of pageSources)if(!item.oldUrl||key(item.oldUrl)!==origin)occupied.add(slug||(item.oldUrl?pathSlug(item.oldUrl):''))
 let homeSlug='home'
 for(let suffix=2;occupied.has(homeSlug);suffix++)homeSlug='home-'+suffix
 const exportPage=(item:InventoryItem,slug:string,html:string,reason:string)=>{
  const base=item.oldUrl??origin
  const body=squarespaceReviewBody(item,html,base,false)
  items.push(...body.exceptions)
  item.fidelity=body.fidelity
  const markup=squarespaceMarkup(body.html,base)
  if('error' in markup){item.reason=reason+' XML export body was skipped. '+markup.error;return}
  item.reason=reason+' This page uses its XML export body.'
  fillPage(item,slug,markup.body,pages,markup.html)
 }
 const capturePage=(item:InventoryItem,doc:CapturedDocument,slug:string,xmlBody?:string)=>{
  const body=squarespaceReviewBody({...item,id:doc.id,oldUrl:doc.url},doc.html,doc.url,true)
  items.push(...body.exceptions)
  const markup=squarespaceMarkup(body.html,doc.url)
  if('error' in markup){
   const reason='Captured HTML was skipped. '+markup.error
   if(xmlBody)exportPage(item,slug,xmlBody,reason)
   else item.reason=reason
   return
  }
  if(xmlBody)addExportBodyExceptions(items,item,xmlBody,item.oldUrl??origin,body)
  item.fidelity={...body.fidelity,documentText:htmlFidelity(doc.html,doc.url).text}
  fillPage(item,slug,markup.body,pages,markup.html)
 }
 const reviewedPages=new Set<string>()
 for(const [item,{slug,html,status,entry}] of pageSources){
  if(item.oldUrl&&(new URL(item.oldUrl).origin!==origin||new URL(item.oldUrl).hash))throw Error('Squarespace XML page URLs must belong to the capture origin and have no fragments.')
  const address=item.oldUrl?key(item.oldUrl):undefined,doc=address?captured.get(address):undefined
  if(address&&reviewedPages.has(address))throw Error('Duplicate page URL in the Squarespace XML export.')
  if(address)reviewedPages.add(address)
  if(status&&status!=='publish'){item.reason='The XML page is not published (source status: '+status+').';continue}
  if(doc&&doc.kind!=='page'){item.kind=doc.kind;item.reason=reasons[doc.kind];continue}
  const fields=unmappedXmlFields(entry,wxrPageFields)
  if(fields.length)items.push({id:item.id+'-fields',kind:'unsupported',title:'XML fields on '+item.title,oldUrl:item.oldUrl,reason:'These fields remain in the XML export without a native mapping ('+fields.join(', ')+').' })
  const target=address===origin?homeSlug:slug||(item.oldUrl?pathSlug(item.oldUrl):'')
  if(doc)capturePage(item,doc,target,html)
  else exportPage(item,target,html,'No published HTML was captured for this page.')
 }
 for(const doc of documents){
  const address=key(doc.url)
  const match=known.get(address)
  if(match){
   rememberUrl(match,doc.url)
   if(match.kind!=='page')items.push(...squarespaceReviewBody({...match,id:doc.id,oldUrl:doc.url},doc.html,doc.url,true).exceptions)
   continue
  }
  const item:InventoryItem={id:doc.id,kind:doc.kind,title:doc.title,oldUrl:doc.url}
  known.set(address,item)
  items.push(item)
  if(doc.kind==='page')capturePage(item,doc,address===origin?homeSlug:pathSlug(doc.url))
  else {
   item.reason=reasons[doc.kind]
   const body=squarespaceReviewBody(item,doc.html,doc.url,true)
   item.fidelity=body.fidelity
   items.push(...body.exceptions)
  }
 }
 for(const url of sitemap){
  const address=key(url)
  const match=known.get(address)
  if(match){rememberUrl(match,url);continue}
  const failure=typeof raw.captureFailures?.[url]==='string'?' '+raw.captureFailures[url]:''
  const item:InventoryItem={id:'missing-'+items.length,kind:'page',title:url,oldUrl:url,reason:'Sitemap URL has no captured HTML or XML page body.'+failure}
  items.push(item)
  known.set(address,item)
 }
 return finish(squarespaceFormat,name.slice(0,120),description.slice(0,500),pages,items,origin)
}

/** Exported HTML/sitemap/RSS captures are data, never authority to crawl a host. */
function snapshot(raw:any):ImportDocument {
 if(![squarespaceFormat,'wix-snapshot-v1','webflow-snapshot-v1','framer-snapshot-v1','durable-snapshot-v1'].includes(raw.format))throw Error('Unsupported import snapshot format. Pages come as static-site-json-v1, wordpress-export-v1 or a snapshot of Squarespace, Wix, Webflow, Framer or Durable. Answers that a form service exported as CSV come as '+inquiriesShape+'.')
 const origin=originUrl(raw.origin)
 if(!origin||!Array.isArray(raw.documents)||raw.documents.length>1000)throw Error('A snapshot needs its source origin and at most 1,000 captured documents.')
 const sitemap=sitemapUrls(raw.sitemap,origin),documents=capturedDocuments(raw,origin)
 if(raw.format===squarespaceFormat)return squarespace(raw,origin,documents,sitemap)
 const items:InventoryItem[]=[],pages:Page[]=[],posts=new Set<string>()
 if(raw.rss!==undefined){if(typeof raw.rss!=='string')throw Error('RSS must be XML text.');const channel=xml(raw.rss)?.rss?.channel;if(!channel)throw Error('Expected an RSS channel.');for(const post of array(channel.item)){const url=sourceUrl(post.link,origin);if(!url)throw Error('Each RSS item needs a URL.');posts.add(url)}}
 const seen=new Set(documents.map(doc=>doc.url))
 for(const doc of documents){
  const {url}=doc
  const fidelity=htmlFidelity(doc.html,url)
  const kind:ImportKind=posts.has(url)?'post':doc.kind
  const item:InventoryItem={id:doc.id,kind,title:doc.title,oldUrl:url,fidelity}
  if(kind!=='page')item.reason=reasons[kind]
  else fillPage(item,pathSlug(url),fidelity.text,pages,doc.html)
  items.push(item,...htmlReferences(item,'Source image'),...formInventory(item,doc.html,url))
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
export function parseImportDocument(source:string):ImportDocument{
 const bytes=typeof source==='string'?new TextEncoder().encode(source).byteLength:Infinity,wxr=typeof source==='string'&&source.trimStart().startsWith('<')
 if(bytes>(wxr?maxWordpressBytes:maxSourceBytes)&&!(bytes<=maxWordpressBytes&&wordpressBundle(source)))throw Error('Move-in accepts an export up to '+(wxr?'1,000,000 bytes of pages, posts and menus. Past enquiries and details that no import reads are already left out. Take unused library pictures or the oldest posts out of a copy of the file.':'512,000 bytes.'))
 if(wxr)return wordpress({xml:source})
 let raw:any;try{raw=JSON.parse(source)}catch{throw Error(exportAdvice(source))}
 assertNoCredentials(raw)
 if(raw?.format===wordpressFormat)return wordpress(raw)
 if(raw?.format===inquiriesFormat)return {site:null,items:[],format:inquiriesFormat,origin:originUrl(raw.site),enquiries:raw.enquiries}
 if(raw?.format)return snapshot(raw)
 if(raw?.schemaVersion!==1)throw Error('Expected static-site-json-v1 with schemaVersion 1.')
 return staticJson(raw)
}
/** Two spreadsheets WordPress owners hand over in good faith name their own next step. */
function exportAdvice(source:string):string{
 if(/^\uFEFF?"?source"?,"?target"?,"?regex/.test(source))return 'This is the Redirection plug-in’s CSV. Send it with the WordPress XML export: import-plan --input EXPORT.xml --redirects REDIRECTS.csv.'
 if(/^\uFEFF?"[^\r\n]*,"Date"\r?\n/.test(source))return 'This looks like Flamingo’s CSV of messages. It leaves out the answers given on older forms. In WordPress choose Tools, Export, All content or Flamingo Inbound Messages, and send that XML file.'
 const [head]=source.trimStart().split(/\r?\n/,1)
 if(!/^[{[]/.test(head)&&head.includes(','))return 'This looks like a CSV. If it holds the answers people gave on forms, send it as '+inquiriesShape+'. The guide is “Bring past form answers” in docs/MOVE-IN.md.'
 return 'Move-in expects the XML export of WordPress or Squarespace, a JSON site object, or past form answers as '+inquiriesShape+'. docs/MOVE-IN.md describes each.'
}

export async function squarespaceUpload(form:FormData):Promise<string>{
 const xml=form.get('squarespaceExport'),capture=form.get('squarespaceCapture')
 if(!(xml instanceof File)||!xml.size||!(capture instanceof File)||!capture.size)throw Error('Choose both a Squarespace XML export and a capture JSON file.')
 if(xml.size+capture.size>maxSourceBytes)throw Error('Move-in accepts an export up to 512,000 bytes.')
 const [exportXml,captureText]=await Promise.all([xml.text(),capture.text()])
 let raw:unknown
 try{raw=JSON.parse(captureText)}catch{throw Error('Expected a Squarespace capture JSON file.')}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('A Squarespace capture must be a JSON object.')
 return JSON.stringify({...raw,format:squarespaceFormat,exportXml})
}
