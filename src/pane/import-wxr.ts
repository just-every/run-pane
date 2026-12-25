import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { htmlFidelity, htmlForms } from './import-html'
import type { InventoryItem, ImportKind } from './import-report'

/** Readers shared by every import format: XML, CSV, source URLs and the WXR inventory. */
export type WxrSource={slug:string;html:string;status:string;entry:Record<string,unknown>}
export const text=(v:unknown)=>typeof v==='string'?v:''
export const array=(v:any):any[]=>v===undefined?[]:Array.isArray(v)?v:[v]
export const reasons:Partial<Record<ImportKind,string>>={post:'Blog posts are not supported by this importer yet; the source post is retained.',comment:'Comments and their threading and moderation state remain in the source export; no comments were created.',media:'Media was not fetched. Image storage and responsive copies are not available in this importer.','collection-item':'Collection items are retained as source rows; no collection destination is available.',event:'Events are retained in the source inventory; no event destination is available.',gallery:'Gallery layouts and captions are retained in the source inventory only.',product:'Product handoff to Stall is not available; no product was created.',form:'Forms and notification delivery were not recreated; review the original destination before moving.',author:'Author profiles are retained in the source inventory only.',taxonomy:'Categories and tags are retained in the source inventory only.',menu:'Source menus require an explicit navigation mapping.'}
/** Tags outside CDATA only: words a visitor or writer typed can never look like one. */
export function* tags(xml:string,pattern:RegExp){
 const next=new RegExp('<!\\[CDATA\\[|'+pattern.source,'g'+pattern.flags)
 for(let match=next.exec(xml);match;match=next.exec(xml)){
  if(match[0]!=='<![CDATA['){yield match;continue}
  const end=xml.indexOf(']]>',next.lastIndex)
  if(end<0)throw Error('Invalid XML export.')
  next.lastIndex=end+3
 }
}
export function xml(source:string):any {
 if(!tags(source,/<!DOCTYPE|<!ENTITY/i).next().done)throw Error('XML declarations of document types or entities are not accepted.')
 if(XMLValidator.validate(source)!==true)throw Error('Invalid XML export.')
 const value=new XMLParser({ignoreAttributes:false,parseTagValue:false,trimValues:false,processEntities:true,htmlEntities:true}).parse(source)
 assertNoCredentials(value);return value
}
export function sourceUrl(value:unknown,origin?:string):string|undefined{
 if(value===undefined||value==='')return undefined
 if(typeof value!=='string')throw Error('Source URLs must be text.')
 let u:URL;try{u=new URL(value,origin)}catch{throw Error('Invalid source URL.')}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('Source URLs need HTTP(S) without credentials.')
 return u.href
}
export function originUrl(value:unknown):string|undefined{return sourceUrl(value)?new URL(String(value)).origin:undefined}
/** The site the export came from. In a network the base site is another company's. */
export const wxrHome=(channel:any)=>text(channel['wp:base_blog_url'])||text(channel['wp:base_site_url'])||text(channel.link)
export function wxrChannel(source:string){
 const channel=xml(source)?.rss?.channel
 if(!channel||!['1.2','1.1','1.0'].includes(text(channel['wp:wxr_version']).trim()))throw Error('Expected a WordPress WXR export.')
 return channel
}
export function htmlReferences(item:InventoryItem,imageTitle:string):InventoryItem[]{
 const items:InventoryItem[]=[],{id,title,fidelity}=item
 for(const [n,reason] of (fidelity?.unresolved??[]).entries())items.push({id:id+'-reference-'+n,kind:reason.startsWith('Invalid image')||reason==='Image has no source URL.'?'media':'unsupported',title:'Unresolved reference on '+title,reason})
 for(const [n,url] of (fidelity?.images??[]).entries())items.push({id:id+'-image-'+n,kind:'media',title:imageTitle,oldUrl:url,reason:reasons.media})
 return items
}
export function formInventory(item:InventoryItem,html:string,base:string):InventoryItem[]{
 return htmlForms(html,base).map((destination,n)=>({id:item.id+'-form-'+n,kind:'form',title:'Form on '+item.title,...(item.oldUrl?{oldUrl:item.oldUrl}:{}),destination,reason:reasons.form}))
}
export function wxrInventory(channel:any,origin?:string,includePageMarkup=true){
 const items:InventoryItem[]=[],pageSources=new Map<InventoryItem,WxrSource>(),postSources=new Map<InventoryItem,WxrSource>()
 for(const [index,entry] of array(channel.item).entries()){
  const type=text(entry['wp:post_type']),kind:ImportKind=type==='page'?'page':type==='post'?'post':type==='attachment'?'media':type==='nav_menu_item'?'menu':'unsupported'
  const oldUrl=sourceUrl(kind==='media'?(entry['wp:attachment_url']??entry.link):entry.link,origin),html=text(entry['content:encoded'])
  const base=oldUrl??origin??'https://source.invalid'
  const fidelity=kind==='page'&&!includePageMarkup?undefined:htmlFidelity(html,base)
  const item:InventoryItem={id:'wxr-'+(text(entry['wp:post_id'])||index),kind,title:text(entry.title)||type,...(oldUrl?{oldUrl}:{}),...(fidelity?{fidelity}:{}),...(kind!=='page'?{reason:reasons[kind]??'Unsupported WordPress post type: '+type}:{})}
  if(kind==='page'||kind==='post')(kind==='page'?pageSources:postSources).set(item,{slug:text(entry['wp:post_name']),html,status:text(entry['wp:status']).trim(),entry})
  if(/\[[a-z][\w-]*(?:[\s\]]|\/)/i.test(html))items.push({id:item.id+'-shortcodes',kind:'unsupported',title:item.title,reason:'WordPress shortcodes/plugin blocks are retained as source text, not executed.'})
  items.push(item)
  if(fidelity)items.push(...formInventory(item,html,base))
  for(const [n,comment] of array(entry['wp:comment']).entries()){
   const state=({'1':'approved','0':'pending',spam:'spam'} as Record<string,string>)[text(comment['wp:comment_approved'])]??'other'
   items.push({id:item.id+'-comment-'+(text(comment['wp:comment_id'])||n),kind:'comment',title:'Comment on '+item.title,state,reason:reasons.comment,fields:{id:text(comment['wp:comment_id']),key:text(comment['pane:comment_key']),parent:text(comment['wp:comment_parent'])||'0',post:item.id,date:text(comment['wp:comment_date_gmt']),name:text(comment['wp:comment_author']),email:text(comment['wp:comment_author_email']),website:text(comment['wp:comment_author_url']),body:text(comment['wp:comment_content'])}})
  }
  items.push(...htmlReferences(item,'Inline image'))
 }
 for(const [n,author] of array(channel['wp:author']).entries())items.push({id:'author-'+n,kind:'author',title:text(author['wp:author_display_name'])||text(author['wp:author_login']),reason:reasons.author})
 for(const key of ['wp:category','wp:tag','wp:term'])for(const [n,term] of array(channel[key]).entries())items.push({id:key+'-'+n,kind:'taxonomy',title:text(term['wp:cat_name']??term['wp:tag_name']??term['wp:term_name']),reason:reasons.taxonomy})
 return {items,pageSources,postSources}
}
/** What stands between the columns. A spreadsheet in many countries saves a CSV with semicolons, because the comma is part of a number there. */
export function csvSeparator(source:string):string{
 const names=(source.replace(/^\uFEFF/,'').match(/^(?:"(?:[^"]|"")*"|[^"\r\n])*/)?.[0]??'').replace(/"(?:[^"]|"")*"/g,'')
 return [',',';','\t'].map(mark=>({mark,count:names.split(mark).length})).reduce((best,next)=>next.count>best.count?next:best).mark
}
/** Quoted CSV fields retain separators, escaped quotes, CRLF and embedded newlines. */
export function csvRows(source:string,separator=','):string[][]{
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false,closed=false
 const cell=()=>{row.push(field);field='';closed=false},line=()=>{cell();if(row.some(value=>value!==''))rows.push(row);row=[]}
 source=source.replace(/^\uFEFF/,'')
 for(let i=0;i<source.length;i++){
  const c=source[i]
  if(quoted){if(c!=='"')field+=c;else if(source[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}
  else if(c===separator)cell()
  else if(c==='\r'||c==='\n'){line();if(c==='\r'&&source[i+1]==='\n')i++}
  else if(closed){if(c!==' '&&c!=='\t')throw Error('Text after CSV closing quote.')}
  else if(c==='"'){if(field)throw Error('CSV quote must start a field.');quoted=true}
  else field+=c
 }
 if(quoted)throw Error('Unclosed CSV quote.');line();return rows
}
