import { activePages, pagePath } from './pages'
import { htmlFidelity } from './import-html'
import { publicPage } from './public-view'
import { oldAddressMap, oldAddressTarget, sameSite } from './redirects'
import type { PastEnquiryCounts, PastEnquirySummary } from './import-enquiries'
import type { Site } from './model'
import { siteSettings } from './site-settings'

export const importKinds = ['page','post','comment','collection-item','event','gallery','media','product','form','author','taxonomy','menu','redirect','enquiry','unsupported'] as const
export const squarespaceFormat = 'squarespace-snapshot-v1'
export type ImportKind = typeof importKinds[number]
export type Fidelity = { text: string; links: string[]; headings: string[]; lists: string[]; images: string[]; buttons: string[]; formatting: string[]; unresolved?: string[]; anchors?: string[]; documentText?: string }
export type InventoryItem = { id: string; kind: ImportKind; title: string; oldUrl?: string; oldUrlAliases?: string[]; targetSlug?: string; /** Where an item other than a page went. */ native?: string; state?: string; reason?: string; destination?: string; fidelity?: Fidelity; fields?: Record<string,string> }
export type ImportDocument = { site: Site | null; items: InventoryItem[]; format: string; origin?: string; crawl?: {origin:string;verifiedAt:string}; enquiries?: PastEnquirySummary }
export type ImportIssue = { id: string; check: string; reason: string }
export type MigrationReport = {
 phase: 'preflight'|'applied'|'undone'; format: string;
 counts: Record<string,{source:number;planned:number;applied:number|null;exceptions:number}>;
 inventory: (InventoryItem & { target: string|null })[]; failures: ImportIssue[];
 /** The same facts in a few lines: what has a place here, and what is left behind and why. */
 summary: MigrationSummary; enquiries?: PastEnquirySummary&PastEnquiryCounts;
 history: string[]; ok: boolean; revision?: string; crawl?: {origin:string;verifiedAt:string}
}
type SummaryRow={kind:ImportKind;count:number;reason?:string;examples:string[]}
export type MigrationSummary={replaces?:import('./import-replaces').Replaces;brought:SummaryRow[];left:SummaryRow[];/** What the file sets for the whole website. */ settings?:string[]}
const anchorName=(hash:string)=>{try{return decodeURIComponent(hash.slice(1))}catch{return ''}}
const normalizeText = (value: string) => value.normalize('NFC').replace(/\s+/g,' ').trim()

export function sourcePageKey(format:string,href:string):string{
 if(format!==squarespaceFormat)return href.split('#')[0]
 const url=new URL(href)
 return url.origin+url.pathname.replace(/\/+$/,'')
}

/** A report describes only observed writes. Unsupported source items stay in custody,
 * never become invented posts, media downloads or successful provider deliveries. */
export function migrationReport(input: ImportDocument, actual?: Site|null, phase: MigrationReport['phase']='preflight', revision?: string, enquiries?: PastEnquiryCounts): MigrationReport {
 const expected=input.site
 const planned=new Map(expected?activePages(expected).map(page=>[page.slug,page]):[])
 const observed=new Map(actual?activePages(actual).map(page=>[page.slug,page]):[])
 const renderedPages=new Map(actual?activePages(actual).map(page=>[page.slug,htmlFidelity(publicPage(actual,page.slug,'live',true,true),'https://destination.invalid',true,input.format==='static-site-json-v1'&&!page.importedHtml)]):[])
 const counts: MigrationReport['counts'] = Object.fromEntries([...importKinds,'comment:approved','comment:pending','comment:spam','comment:other'].map(kind=>[kind,{source:0,planned:0,applied:phase==='preflight'?null:0,exceptions:0}]))
 const failures: ImportIssue[]=[],stored=phase==='applied'&&JSON.stringify(expected)===JSON.stringify(actual)
 // WordPress pages and posts link by address, and the site answers those itself.
 const answers=oldAddressMap(input.format==='wordpress-wxr'?expected?.redirects:[])
 const answer=(url:URL)=>sameSite(url,input.origin)?oldAddressTarget(answers,url)?.to:undefined
 const inventory=input.items.map(item=>{
  const target=item.kind==='page'&&item.targetSlug&&planned.has(item.targetSlug)?pagePath(expected!,item.targetSlug):expected&&item.native||null
  const applied=!!target&&phase==='applied'&&(item.targetSlug?observed.has(item.targetSlug):stored)
  const buckets=[counts[item.kind],...(item.kind==='comment'?[counts['comment:'+(['approved','pending','spam'].includes(item.state??'')?item.state:'other')]]:[])]
  for(const count of buckets){count.source++;if(target)count.planned++;if(!target||item.reason)count.exceptions++;if(applied)count.applied=(count.applied??0)+1}
  if(phase==='applied'){
   const fail=(check:string,reason:string)=>failures.push({id:item.id,check,reason})
   if(target&&item.reason)fail('fidelity',item.reason)
   for(const reason of item.fidelity?.unresolved??[])fail('source-reference',reason)
   if(target&&!item.targetSlug){
    if(!applied)fail('inventory','The stored draft differs from the reviewed one.')
   }else if(target){
    const wanted=planned.get(item.targetSlug!)!, found=observed.get(item.targetSlug!)
    if(!found)fail('inventory','Planned page is absent from the imported draft.')
    else {
     if(normalizeText(found.body)!==normalizeText(wanted.body)||found.title!==wanted.title)fail('text','Stored text differs from the reviewed page.')
     if(JSON.stringify(found)!==JSON.stringify(wanted))fail('fields','Stored page fields differ from the reviewed snapshot.')
     // Use the production renderer, not the input snapshot, for DOM fidelity.
     // Native JSON bodies are plain text with separately declared page links;
     // captured HTML must retain its whole visible body, including link labels.
     const rendered=renderedPages.get(found.slug)!
     if(item.fidelity&&normalizeText(rendered.text)!==normalizeText(item.fidelity.text))fail('rendered-text','The rendered draft text differs from the source after whitespace normalization.')
     if(input.format!=='static-site-json-v1'){
      if(input.format==='wordpress-wxr'||input.format===squarespaceFormat&&item.fidelity?.documentText===undefined)fail('rendered-document-text','Full-page text cannot be compared: the export supplies body content without a published-page capture.')
      else if(item.fidelity&&normalizeText(htmlFidelity(publicPage(actual!,found.slug,'live',true,true),'https://destination.invalid').text)!==normalizeText(item.fidelity.documentText??item.fidelity.text))fail('rendered-document-text','The complete new page text differs from the captured page, including native navigation and page framing. Review the whole page before publishing.')
     }
     const sourceLinks=item.fidelity?.links??[]
     for(const href of sourceLinks){
      const sourceUrl=new URL(href,new URL(item.oldUrl??'/',input.origin??'https://source.invalid'))
      const mapped=input.items.find(candidate=>candidate.oldUrl&&candidate.targetSlug&&sourcePageKey(input.format,candidate.oldUrl)===sourcePageKey(input.format,sourceUrl.href))
      const suffix=(input.format===squarespaceFormat?sourceUrl.search:'')+sourceUrl.hash
      const answered=answer(sourceUrl)
      const expectedLink=answered?new URL(answered+(answered.includes('#')?'':sourceUrl.hash),'https://destination.invalid').href:input.origin&&sourceUrl.origin===input.origin&&mapped?new URL(pagePath(expected!,mapped.targetSlug!)+suffix,'https://destination.invalid').href:new URL(href,'https://destination.invalid').href
      if(!rendered.links.includes(expectedLink))fail('rendered-link','The rendered draft is missing the source destination: '+href)
     }
     if(item.fidelity?.headings.length&&JSON.stringify(rendered.headings)!==JSON.stringify(item.fidelity.headings))fail('rendered-heading','The rendered draft has different heading levels or text.')
     if(item.fidelity?.lists.length&&JSON.stringify(rendered.lists)!==JSON.stringify(item.fidelity.lists))fail('rendered-list','The rendered draft has different list types or items.')
     if(item.fidelity?.images.length&&JSON.stringify(rendered.images)!==JSON.stringify(item.fidelity.images))fail('rendered-image','The rendered draft is missing source inline images; their placement, captions and alt text cannot be preserved.')
     if(item.fidelity?.formatting.length&&JSON.stringify(rendered.formatting)!==JSON.stringify(item.fidelity.formatting))fail('rendered-formatting','The rendered draft has different inline formatting or unsupported rich elements.')
     if(item.fidelity?.buttons.length&&JSON.stringify(rendered.buttons)!==JSON.stringify(item.fidelity.buttons))fail('rendered-button','The rendered draft is missing the source button controls.')
     if(item.oldUrl&&/^https?:/.test(item.oldUrl)&&!answer(new URL(item.oldUrl)))fail('redirect','The old URL is mapped but its live redirect has not been verified; a separate cutover is required.')

    }
   } else fail('inventory',item.reason??'No native destination for this source item.')
   for(const link of item.fidelity?.links??[]){
    let url:URL
    try{url=new URL(link,new URL(item.oldUrl??'/',input.origin??'https://source.invalid'))}catch{fail('link','Invalid source destination: '+link);continue}
    const nativeLink=input.format==='static-site-json-v1'&&(/^\/site(?:[/?#]|$)/.test(link)||url.origin==='https://source.invalid'&&/^\/site(?:[/?#]|$)/.test(url.pathname))
    if(nativeLink){
     if(!actual||!activePages(actual).some(page=>pagePath(actual,page.slug)===url.pathname))fail('link','Dangling internal target: '+link)
     else if(url.hash&&!renderedPages.get(activePages(actual!).find(page=>pagePath(actual!,page.slug)===url.pathname)!.slug)?.anchors?.includes(anchorName(url.hash)))fail('anchor','The target section anchor could not be preserved: '+link)
     continue
    }
    const internal=input.origin?url.origin===input.origin:url.origin==='https://source.invalid'
    if(internal){
     const mapped=input.items.find(candidate=>candidate.oldUrl&&candidate.targetSlug&&sourcePageKey(input.format,new URL(candidate.oldUrl,input.origin??'https://source.invalid').href)===sourcePageKey(input.format,url.href))
     if(!mapped?.targetSlug&&stored&&answer(url))continue
     if(!mapped?.targetSlug||!observed.has(mapped.targetSlug))fail('link','Dangling internal target: '+url.href)
     else if(url.hash&&!renderedPages.get(mapped.targetSlug)?.anchors?.includes(anchorName(url.hash)))fail('anchor','The target section anchor could not be preserved: '+url.href)
    }
   }
   if(target&&item.targetSlug&&!observed.get(item.targetSlug)?.importedHtml){
    const found=observed.get(item.targetSlug!)
    for(const href of item.fidelity?.links??[]){
     const url=new URL(href,new URL(item.oldUrl??'/',input.origin??'https://source.invalid'))
     let expectedLink=href
     if(input.origin&&url.origin===input.origin){const mapped=input.items.find(candidate=>candidate.oldUrl===url.href.split('#')[0]&&candidate.targetSlug);if(mapped)expectedLink=pagePath(expected!,mapped.targetSlug!)+url.hash}
     if(!found?.links?.some(link=>link.url===expectedLink))fail('link','Source destination is not present in the stored page: '+href)
    }
   }
   if(target&&item.targetSlug&&!observed.get(item.targetSlug)?.importedHtml&&input.format!=='static-site-json-v1'&&item.fidelity?.links.length)fail('link-placement','Source links are separate page links; their original inline positions and labels could not be preserved.')
   if(item.fidelity?.buttons.length)fail('button','Source button controls could not be recreated in the plain-text draft.')
   if(!item.native&&!observed.get(item.targetSlug!)?.importedHtml&&item.fidelity?.formatting.length)fail('formatting','Inline formatting and rich layout could not be preserved in the plain-text draft.')
   if(!item.native&&!observed.get(item.targetSlug!)?.importedHtml&&item.fidelity?.headings.length)fail('heading','Heading levels could not be preserved in the plain-text draft.')
   if(!item.native&&!observed.get(item.targetSlug!)?.importedHtml&&item.fidelity?.lists.length)fail('list','List structure could not be preserved in the plain-text draft.')
   if(item.fidelity?.images.length)fail('inline-image','Inline image positions, captions and alt text could not be recreated in the draft.')
   if(item.kind==='media')fail('media','Media was not fetched. Image storage and responsive copies are not available in this importer.')
  }
  return {...item,target}
 })
 if(phase==='applied'&&JSON.stringify(expected)!==JSON.stringify(actual))failures.push({id:'site',check:'snapshot',reason:'Imported snapshot differs from the reviewed site.'})
 const past=input.enquiries&&enquiries?{...input.enquiries,...enquiries}:undefined
 if(past)counts.enquiry={source:past.count+past.unreadable,planned:past.new??past.stored,applied:phase==='preflight'?null:past.stored,exceptions:past.unreadable+(past.erased??0)}
 const settings=input.site?siteSettings(input.site):[]
 return {phase,format:input.format,counts,inventory,failures,summary:{...migrationSummary(inventory,past),...(settings.length?{settings}:{})},...(past?{enquiries:past}:{}),history:[
  'Traffic and sales analytics history stays with the old platform; no historical metrics are imported.',
  'Source forms and notification destinations are reported only. No recipient, subscriber or marketing permission is activated.',
  ...(past?[past.openSince?'Past enquiries are marked as imported. Those since the chosen date need a reply: their time to answer starts with the import, and the company gets its usual reminders about them. The others are kept closed. Nobody who wrote gets a message, and none of them is counted.':'Past enquiries are kept closed and marked as imported. Nobody is written to, reminded or counted because of them.']:[]),
  input.crawl?'The published source was explicitly crawled after DNS control proof. Applying this retained capture makes no further source request or cutover.':'Unsupported content and the original export stay in the import history. The old host is unchanged; no cutover or outbound fetch occurs.',
  answers.size?'Once published, this site answers '+answers.size+' addresses of the old one. That starts for visitors when the old domain points here; this import does not change DNS.':'Old URLs are a reviewed map only. Redirects on the old domain need a separate verified cutover; this import does not change DNS.'
 ],...(input.crawl?{crawl:input.crawl}:{}),ok:phase==='applied'&&failures.length===0,...(revision?{revision}:{})}
}

// Said of every page and post; the history says it once.
const carried='Imported headings, lists and inline links are preserved with Pane styling. Original visual layout and unsupported widgets are not recreated.'
/** One line for each kind and reason, so nobody reads hundreds of rows to learn what is missing. */
function migrationSummary(inventory:MigrationReport['inventory'],past?:PastEnquirySummary&PastEnquiryCounts):MigrationSummary{
 const groups={brought:new Map<string,SummaryRow>(),left:new Map<string,SummaryRow>()}
 for(const item of inventory){
  const side=item.target?'brought':'left',reason=item.target?item.reason?.replace(carried,'').trim():item.reason,key=item.kind+'\n'+(reason??''),row:SummaryRow=groups[side].get(key)??{kind:item.kind,count:0,...(reason?{reason}:{}),examples:[]}
  row.count++;if(row.examples.length<5)row.examples.push((item.title+(item.oldUrl?' '+item.oldUrl:'')).slice(0,200))
  groups[side].set(key,row)
 }
 const brought=[...groups.brought.values()],left=[...groups.left.values()]
 if(past){
  brought.push({kind:'enquiry',count:past.new||past.stored,reason:(past.needsReply?past.needsReply.count+' as Needs reply in the inbox, the others kept closed, all marked as imported':'Kept closed in the inbox, marked as imported')+(past.spam?', '+past.spam+' of them spam as on the old site':'')+(past.from&&past.first?', dated '+past.first.slice(0,10)+' to '+past.last?.slice(0,10):'')+'. '+(past.fromEarlierMove?past.fromEarlierMove+' more are here from an earlier move. ':past.elsewhere?past.elsewhere+' more came with an earlier move or were erased here. ':'')+(past.otherDate?past.otherDate+' of them have the words and sender of one that is here under another date. If that is most of them, the time zone or the order of day and month is not the one used before: do not apply. ':'')+(past.otherWords?past.otherWords+' of them have the sender and minute of one that is here with other words. If that is most of them, a question or its column has a new name since: do not apply, and give the column its old name in a copy of the file. ':'')+(past.changed?past.changed+' are here with other answers than this file has. They stay as they are. ':'')+'The export does not say which still wait for an answer; ask the people who answered them.',examples:Object.entries(past.forms).map(([form,count])=>form+': '+count)})
  const person=past.personErased,alone=(past.erased??0)-(person?.count??0)
  if(alone)left.push({kind:'enquiry',count:alone,reason:'These enquiries were erased here, so they are not brought back.',examples:[]})
  if(person)left.push({kind:'enquiry',count:person.count,reason:'Written by people who were erased here, so nothing of theirs comes in, also what was never here. The newest was received on '+person.newest.slice(0,10)+'. Pane does not keep the day of an erasure. If one of them can have written on the old website after it, look for that in the old service.',examples:[]})
  if(past.people)left.push({kind:'enquiry',count:past.people,reason:'Flamingo’s address book and sent mail. The people who wrote are on their own enquiries.',examples:[]})
  if(past.unreadable)left.push({kind:'enquiry',count:past.unreadable,reason:past.from&&!past.people&&!past.spam?'Rows without a date or without any answer. Row 1 has the column names. To bring one that has answers, write its date into a copy of the file.':'In the trash, or without a date or answers.',examples:past.unreadableRows?.slice(0,5)??[]})
 }
 return {brought,left}
}
