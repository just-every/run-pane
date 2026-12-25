import { originUrl, tags } from './import-wxr'
import { enquirySummary, pastEnquiries, type PastEnquiry, type PastEnquirySummary } from './import-enquiries'
import { answerFiles, inquiriesBundle, inquiriesFromCsv, inquiriesShape, sinceInstant, type Answers } from './import-inquiries-csv'

export const wordpressFormat='wordpress-export-v1'
/** One WordPress or Squarespace move: its XML export, the old site's redirects when
 * it had some, the host where its pictures and files stay reachable, and the CSV
 * files of past form submissions. Submissions can also come alone. */
export type WordpressBundle={format?:string;xml?:string;redirects?:string;filesAt?:string;submissions?:Answers;enquiries?:PastEnquirySummary}
export const fullExportBytes=8000000

export function wordpressBundle(source:string):WordpressBundle|undefined{
 if(!source.trimStart().startsWith('{')||!source.includes(wordpressFormat))return undefined
 let raw:any;try{raw=JSON.parse(source)}catch{return undefined}
 if(raw?.format!==wordpressFormat)return undefined
 const alone=raw.xml===undefined&&(raw.submissions||raw.enquiries)&&raw.redirects===undefined&&raw.filesAt===undefined
 if(!alone&&typeof raw.xml!=='string'||raw.redirects!==undefined&&typeof raw.redirects!=='string'||Object.keys(raw).some(key=>!['format','xml','redirects','filesAt','submissions','enquiries'].includes(key)))throw Error('A WordPress or Squarespace move needs the export’s xml text and, if there are any, redirects text and submissions. Only submissions can come without xml.')
 if(raw.submissions!==undefined)answerFiles(raw.submissions)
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
 * source, so a person's words live only in the inbox where they can be erased.
 * openSince stays in it, so it is part of what a person reviews and approves. */
export function reviewedSource(received:string,openSince?:unknown):{source:string;enquiries:PastEnquiry[]}{
 const {source,enquiries,timeZone}=withoutAnswers(received)
 if(openSince===undefined)return {source,enquiries}
 if(!enquiries.length)throw Error('openSince is for past answers, and this source has none. Leave it out.')
 const since=sinceInstant(openSince,timeZone),kept=JSON.parse(source)
 return {source:JSON.stringify({...kept,enquiries:{...kept.enquiries,openSince:since}}),enquiries:enquiries.map(row=>row.status==='closed'&&row.received>=since?{...row,status:'new'}:row)}
}
function withoutAnswers(source:string):{source:string;enquiries:PastEnquiry[];timeZone?:string}{
 const answers=inquiriesBundle(source)
 if(answers){
  const {files,...kept}=answers
  if(!files)throw Error('Send past answers as '+inquiriesShape+'.')
  const {rows,summary}=inquiriesFromCsv({...kept,files},answers.site)
  return {enquiries:rows,source:JSON.stringify({...kept,enquiries:summary}),timeZone:answers.timeZone}
 }
 const wxr=source.trimStart().startsWith('<'),bundle:WordpressBundle|undefined=wxr?{xml:source}:wordpressBundle(source)
 if(!bundle)return {source,enquiries:[]}
 if(bundle.xml===undefined){
  const past=bundle.submissions&&inquiriesFromCsv(bundle.submissions)
  return past?{source:JSON.stringify({format:wordpressFormat,enquiries:past.summary}),enquiries:past.rows,timeZone:bundle.submissions?.timeZone}:{source,enquiries:[]}
 }
 if(new TextEncoder().encode(bundle.xml).byteLength>fullExportBytes)throw Error('Move-in accepts an export up to 8,000,000 bytes. Take entries that can stay behind, such as old spam in Flamingo, out of a copy of the file.')
 const {xml}=bundle,kept:string[]=[],messages:string[]=[];let from=0,trimmed=false,people=0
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
 if(!messages.length&&!people&&!trimmed&&bundle.redirects===undefined&&bundle.filesAt===undefined&&!bundle.submissions)return {source:wxr?source:JSON.stringify({format:wordpressFormat,xml:bundle.xml}),enquiries:[]}
 const base=['blog','site'].map(name=>xml.match(new RegExp('<wp:base_'+name+'_url>\\s*(?:<!\\[CDATA\\[)?\\s*([^<\\]\\s]+)'))?.[1]).find(Boolean)??bundle.xml.match(/<link>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/)?.[1]
 let past=messages.length||people?pastEnquiries(messages.join(''),originUrl(base)??'https://source.invalid',people):undefined
 if(bundle.submissions){
  const more=inquiriesFromCsv(bundle.submissions,base),rows=[...past?.rows??[],...more.rows]
  past={rows,summary:enquirySummary(rows,{...past?.summary.forms,...more.summary.forms},(past?.summary.unreadable??0)+more.summary.unreadable,people,more.summary.from,more.summary.unreadableRows)}
 }
 return {enquiries:past?.rows??[],timeZone:bundle.submissions?.timeZone,source:JSON.stringify({format:wordpressFormat,xml:kept.join('')+bundle.xml.slice(from),...(bundle.redirects!==undefined?{redirects:bundle.redirects}:{}),...(bundle.filesAt?{filesAt:bundle.filesAt}:{}),...(past?{enquiries:past.summary}:{})})}
}
