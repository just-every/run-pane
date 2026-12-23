import { originUrl, tags } from './import-wxr'
import { pastEnquiries, type PastEnquiry, type PastEnquirySummary } from './import-enquiries'
import { inquiriesBundle, inquiriesFromCsv, inquiriesShape } from './import-inquiries-csv'

export const wordpressFormat='wordpress-export-v1'
/** One WordPress move: its XML export, the Redirection plug-in's CSV when it had
 * one, and the host where the old site's pictures and files stay reachable. */
export type WordpressBundle={format?:string;xml:string;redirects?:string;filesAt?:string;enquiries?:PastEnquirySummary}
export const fullExportBytes=8000000

export function wordpressBundle(source:string):WordpressBundle|undefined{
 if(!source.trimStart().startsWith('{')||!source.includes(wordpressFormat))return undefined
 let raw:any;try{raw=JSON.parse(source)}catch{return undefined}
 if(raw?.format!==wordpressFormat)return undefined
 if(typeof raw.xml!=='string'||raw.redirects!==undefined&&typeof raw.redirects!=='string'||Object.keys(raw).some(key=>!['format','xml','redirects','filesAt','enquiries'].includes(key)))throw Error('A WordPress move needs xml text and, if there is one, redirects CSV text.')
 if(raw.filesAt!==undefined&&!/^https:\/\/(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(raw.filesAt))throw Error('Say where the old files stay reachable as a public https address without a path, such as https://old.example.com.')
 return raw
}
function exportItems(xml:string):{start:number;end:number}[]{
 const items:{start:number;end:number}[]=[];let start=-1
 for(const match of tags(xml,/<item>|<\/item>/)){
  if(match[0]==='<item>')start=match.index
  else if(start>=0){items.push({start,end:match.index+match[0].length});start=-1}
 }
 return items
}
const typeOf=(item:string)=>tags(item,/<wp:post_type>\s*(?:<!\[CDATA\[)?\s*([\w-]*)/).next().value?.[1]??''
const details=/<wp:postmeta>\s*<wp:meta_key>\s*(?:<!\[CDATA\[)?([^<\]]*)(?:\]\]>)?\s*<\/wp:meta_key>\s*<wp:meta_value>(?:<!\[CDATA\[(?:(?!\]\]>)[\s\S])*\]\]>|[^<])*<\/wp:meta_value>\s*<\/wp:postmeta>/g
/** The details this import reads. Others, such as camera data and a plug-in's own
 * keys, are large or private and have no place here. */
const read=/^(?:_yoast_wpseo_(?:title|metadesc|meta-robots-noindex)|_menu_item_\w+|_form|_messages|_hash)$/

/** What the import keeps and fingerprints. Past enquiries leave the retained
 * source, so a person's words live only in the inbox where they can be erased. */
export function reviewedSource(source:string):{source:string;enquiries:PastEnquiry[]}{
 const answers=inquiriesBundle(source)
 if(answers){
  if(!answers.files)throw Error('Send past inquiries as '+inquiriesShape+'.')
  const {rows,summary}=inquiriesFromCsv(answers),{files:_,...kept}=answers
  return {enquiries:rows,source:JSON.stringify({...kept,enquiries:summary})}
 }
 const wxr=source.trimStart().startsWith('<'),bundle=wxr?{xml:source}:wordpressBundle(source)
 if(!bundle)return {source,enquiries:[]}
 if(new TextEncoder().encode(bundle.xml).byteLength>fullExportBytes)throw Error('Move-in accepts a WordPress export up to 8,000,000 bytes. Take entries that can stay behind, such as old spam in Flamingo, out of a copy of the file.')
 const kept:string[]=[],messages:string[]=[];let from=0,trimmed=false,people=0
 for(const {start,end} of exportItems(bundle.xml)){
  const item=bundle.xml.slice(start,end),type=typeOf(item)
  kept.push(bundle.xml.slice(from,start));from=end
  if(type==='flamingo_inbound'){messages.push(item);continue}
  // Flamingo's address book and its copies of sent mail repeat people who wrote.
  if(type.startsWith('flamingo_')){people++;continue}
  const smaller=item.replace(details,(all,key)=>read.test(key)?all:'')
  trimmed||=smaller!==item
  kept.push(smaller)
 }
 if(!messages.length&&!people&&!trimmed&&bundle.redirects===undefined&&bundle.filesAt===undefined)return {source:wxr?source:JSON.stringify({format:wordpressFormat,xml:bundle.xml}),enquiries:[]}
 const base=['blog','site'].map(name=>bundle.xml.match(new RegExp('<wp:base_'+name+'_url>\\s*(?:<!\\[CDATA\\[)?\\s*([^<\\]\\s]+)'))?.[1]).find(Boolean)??bundle.xml.match(/<link>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/)?.[1]
 const past=messages.length||people?pastEnquiries(messages.join(''),originUrl(base)??'https://source.invalid',people):undefined
 return {enquiries:past?.rows??[],source:JSON.stringify({format:wordpressFormat,xml:kept.join('')+bundle.xml.slice(from),...(bundle.redirects!==undefined?{redirects:bundle.redirects}:{}),...(bundle.filesAt?{filesAt:bundle.filesAt}:{}),...(past?{enquiries:past.summary}:{})})}
}
