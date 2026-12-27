import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { array, text } from './import-wxr'
import { phpTexts, phpValue } from './php-values'
import { stopAddress } from './stops/company-stops'

/** An enquiry the old website received. It is history, unless the import says since when people still wait: those are new. */
export type PastEnquiry={id:string;name:string;email:string;message:string;received:string;status:'new'|'closed'|'spam';submission:string}
export type PastEnquirySummary={/** The form service whose CSV files these are. */from?:string;/** What was received from this moment on comes in as new. */openSince?:string;count:number;spam:number;unreadable:number;/** The first of those rows, by file and number and never by their words. */unreadableRows?:string[];/** Entries of Flamingo's address book and sent mail, left out. */people:number;sha256:string;first?:string;last?:string;forms:Record<string,number>}
/** `elsewhere`: in the export but not kept by this move. Reopening a report cannot
 * say which of them an earlier move brought and which were erased since. */
export type PastEnquiryCounts={inExport:number;stored:number;new?:number;fromEarlierMove?:number;erased?:number;elsewhere?:number;/** Here already with other answers, and kept as stored. */changed?:number;/** New, but the same words from the same sender are here under another date. */otherDate?:number;/** New, but the same sender's answer of the same minute is here with other words. */otherWords?:number;
 /** Of the erased: never here themselves, but whoever wrote them was erased as a person. When the newest was received tells whether it could be from after that. */personErased?:{count:number;newest:string};/** With openSince: those this import brings in as new, and who the newest are. */needsReply?:{count:number;newest?:ListedEnquiry[]};/** Without openSince: the newest that are not here yet. */newest?:ListedEnquiry[]}
/** The id is the one the enquiry has in the inbox, so erasing it there also finds an answer that lists it. */
export type ListedEnquiry={id:string;received:string;form:string;name:string}

const label=(key:string)=>key.replace(/^your[-_]/,'').replace(/[-_]+/g,' ').trim().replace(/^./,letter=>letter.toUpperCase())||key
/** One stable identity per old message, so a later export adds only what is new.
 * The site's address is left out: the old site gets another one when its domain moves. */
const identity=(id:string,received:string)=>enquiryId('flamingo:'+id+':'+received)
export const enquiryId=(record:string)=>sha256(record).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/,'$1-$2-$3-$4-$5')
export function enquirySummary(rows:PastEnquiry[],forms:Record<string,number>,unreadable:number,people:number,from?:string,unreadableRows?:string[]):PastEnquirySummary{
 const dates=rows.map(row=>row.received).sort()
 return {...(from?{from}:{}),count:rows.length,spam:rows.filter(row=>row.status==='spam').length,unreadable,...(unreadableRows?.length?{unreadableRows}:{}),people,sha256:sha256(JSON.stringify(rows)),...(dates.length?{first:dates[0],last:dates.at(-1)}:{}),forms}
}

export function pastEnquiries(items:string,origin:string,people:number):{rows:PastEnquiry[];summary:PastEnquirySummary}{
 const source='<items>'+items+'</items>'
 if(XMLValidator.validate(source)!==true)throw Error('Invalid XML export.')
 const entries=array(new XMLParser({ignoreAttributes:false,parseTagValue:false,trimValues:false}).parse(source).items?.item)
 const rows:PastEnquiry[]=[],forms:Record<string,number>={}
 let unreadable=0
 for(const entry of entries){
  const status=text(entry['wp:status']).trim(),id=text(entry['wp:post_id']).trim(),at=Date.parse(text(entry['wp:post_date_gmt']).trim().replace(' ','T')+'Z')
  const meta=new Map<string,string>(array(entry['wp:postmeta']).map(row=>[text(row['wp:meta_key']),text(row['wp:meta_value'])]))
  const fields=[...meta].filter(([key])=>key.startsWith('_field_')).map(([key,value])=>({key:key.slice(7),value:/^a:\d+:\{/.test(value)?phpTexts(phpValue(value)).join(', '):value}))
  if(!id||!Number.isFinite(at)||!fields.length&&!text(entry['content:encoded']).trim()||status==='trash'){unreadable++;continue}
  const channel=array(entry.category).find(row=>row?.['@_domain']==='flamingo_inbound_channel'),form=text(channel?.['#text'])||'Contact form'
  const slug=(text(channel?.['@_nicename']).toLowerCase().replace(/[^a-z0-9-]+/g,'-')||'form').slice(0,60)
  const shown=fields.length?fields:[{key:'message',value:text(entry['content:encoded'])}]
  forms[form]=(forms[form]??0)+1
  // Flamingo knows the sender only when the form named its fields as it expects.
  const answers=[...shown].sort((a,b)=>Number(/mail/i.test(b.key))-Number(/mail/i.test(a.key))),email=(meta.get('_from_email')??'').trim()||answers.map(field=>field.value.trim()).find(value=>/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(value))||''
  rows.push({id:identity(id,new Date(at).toISOString()),name:(meta.get('_from_name')??'').trim()||'No name given',email,received:new Date(at).toISOString(),status:status==='flamingo-spam'?'spam':'closed',
   message:form+' (from the old website)\n'+shown.map(field=>label(field.key)+': '+field.value).join('\n'),
   submission:JSON.stringify({formId:'imported-'+slug,formName:form+' (from the old website)',page:'',fields:shown.map(field=>({key:field.key,label:label(field.key),type:'text',value:field.value})),imported:{from:'WordPress, Contact Form 7 with Flamingo',site:origin,record:id}})})
 }
 return {rows,summary:enquirySummary(rows,forms,unreadable,people)}
}

const imported="json_extract(m.submission,'$.imported.import')"
export async function countPastEnquiries(db:D1Database,summary:PastEnquirySummary,importId:string,rows:PastEnquiry[]):Promise<PastEnquiryCounts>{
 const stored=(await db.prepare(`SELECT COUNT(*) AS n FROM pane_messages m WHERE ${imported}=?`).bind(importId).first<{n:number}>())!.n
 const opened=new Set(summary.openSince?(await db.prepare(`SELECT m.id FROM pane_messages m WHERE ${imported}=? AND m.created_at>=? AND m.status='new'`).bind(importId,summary.openSince).all<{id:string}>()).results.map(row=>row.id):[])
 if(!rows.length)return {inExport:summary.count,stored,elsewhere:summary.count-stored,...(summary.openSince?{needsReply:{count:opened.size}}:{})}
 const {fresh,ofErased}=await unknownEnquiries(db,rows),open=[...rows.filter(row=>row.status==='new'&&opened.has(row.id)),...fresh.filter(row=>row.status==='new')],newest=listed(fresh)
 const ids=JSON.stringify(rows.map(row=>row.id))
 const [here,erased]=(await db.batch<{n:number}>([
  db.prepare('SELECT COUNT(*) AS n FROM pane_messages WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
  db.prepare('SELECT COUNT(*) AS n FROM pane_erased_messages WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
 ])).map(result=>result.results[0].n)
 return {inExport:summary.count,new:rows.length-here-erased-ofErased.length,fromEarlierMove:here-stored,erased:erased+ofErased.length,...(ofErased.length?{personErased:{count:ofErased.length,newest:ofErased.map(row=>row.received).sort().at(-1)!}}:{}),stored,...(summary.openSince?{needsReply:{count:open.length,newest:listed(open)}}:newest.length?{newest}:{}),...(summary.from?await compared(db,rows,fresh):{})}
}
/** What erasing a person keeps of the address, as stops/stops.ts writes it. A later stop can put the address back, but keeps erased_before.
 * A person who only said stop still has it there, and one who had a single message erased has no row by that. The row has no
 * day of the erasure, so what the person wrote on the old website after it cannot be told from what they wrote before. */
const personMark=(email:string)=>sha256(stopAddress(email)??email.trim().toLowerCase())
const erasedPeople='SELECT s.hash FROM pane_stops s WHERE (s.email IS NULL OR s.erased_before=1)'
/** The rows that are neither here nor erased here by themselves: those that may come in, and those of people who were erased. */
async function unknownEnquiries(db:D1Database,rows:PastEnquiry[]){
 const [unknown,people]=await db.batch<{id:string;hash:string}>([db.prepare(`SELECT j.value AS id FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM pane_messages m WHERE m.id=j.value)
  AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=j.value)`).bind(JSON.stringify(rows.map(row=>row.id))),db.prepare(`${erasedPeople} AND s.hash IN (SELECT value FROM json_each(?))`)
   .bind(JSON.stringify([...new Set(rows.map(row=>personMark(row.email)))]))])
 const ids=new Set(unknown.results.map(row=>row.id)),marks=new Set(people.results.map(row=>row.hash)),fresh:PastEnquiry[]=[],ofErased:PastEnquiry[]=[]
 for(const row of rows)if(ids.has(row.id))(marks.size&&marks.has(personMark(row.email))?ofErased:fresh).push(row)
 return {fresh,ofErased}
}
/** The rows that are not here and that no erasure keeps out. */
export const newEnquiries=async(db:D1Database,rows:PastEnquiry[])=>(await unknownEnquiries(db,rows)).fresh
/** Who wrote, newest first and without spam. */
const listed=(rows:PastEnquiry[]):ListedEnquiry[]=>rows.filter(row=>row.status!=='spam').sort((a,b)=>a.received<b.received?1:a.received>b.received?-1:0).slice(0,50)
 .map(({id,received,name,submission})=>({id,received,form:JSON.parse(submission).formName.replace(/ \(from the old website\)$/,''),name:name.slice(0,200)}))
/** A CSV has no numbers of its own. Another time zone or order of day and month, or
 * a question with a new name, makes old answers look new, and a contact edited since
 * changes what is exported. An answer this file has too is no sign of that. */
async function compared(db:D1Database,rows:PastEnquiry[],fresh:PastEnquiry[]){
 const here=(await db.prepare("SELECT id,email,message,created_at FROM pane_messages WHERE json_extract(submission,'$.imported') IS NOT NULL").all<{id:string;email:string;message:string;created_at:string}>()).results
 const stored=new Map(here.map(row=>[row.id,row.message])),coming=new Set(rows.map(row=>row.id)),others=here.filter(row=>!coming.has(row.id))
 const words=(row:{email:string;message:string})=>row.email.toLowerCase()+'\n'+row.message,moment=(email:string,at:string)=>email.toLowerCase()+'\n'+at.slice(0,16)
 const said=new Set(others.map(words)),wrote=new Set(others.filter(row=>row.email).map(row=>moment(row.email,row.created_at)))
 return {changed:rows.filter(row=>stored.has(row.id)&&stored.get(row.id)!==row.message).length,otherDate:fresh.filter(row=>said.has(words(row))).length,otherWords:fresh.filter(row=>!said.has(words(row))&&wrote.has(moment(row.email,row.received))).length}
}
/** Stored closed (or as the spam it was), with no acknowledgment, reminder, goal
 * or outcome: nothing is sent to these people and nothing counts as earned here.
 * One that comes in as new differs only in its time to answer, which starts now
 * as when a person reopens it, and so in the reminder to the company after that.
 * The sales tool gets every new row within a minute, so history leaves its queue
 * in the same commit. An enquiry already here, or erased here, is left as it is,
 * and nothing comes in from a person erased here, also since the plan was read. */
export async function storePastEnquiries(db:D1Database,actor:string,rows:PastEnquiry[],importId:string,followUp:number){
 for(let at=0;at<rows.length;){
  const chunk:PastEnquiry[]=[]
  for(let size=0;at<rows.length&&chunk.length<500;at++){size+=JSON.stringify(rows[at]).length*3;if(chunk.length&&size>1500000)break;chunk.push(rows[at])}
  await db.batch([db.prepare(`INSERT OR IGNORE INTO pane_messages(id,name,email,message,created_at,acknowledgment_status,status,follow_up_at,form_id,submission)
   SELECT json_extract(j.value,'$.id'),json_extract(j.value,'$.name'),json_extract(j.value,'$.email'),json_extract(j.value,'$.message'),json_extract(j.value,'$.received'),'not_requested',
    json_extract(j.value,'$.status'),CASE json_extract(j.value,'$.status') WHEN 'new' THEN ? END,json_extract(j.value,'$.submission.formId'),json_set(json_extract(j.value,'$.submission'),'$.imported.import',?)
   FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=json_extract(j.value,'$.id'))
    AND NOT EXISTS(${erasedPeople} AND s.hash=json_extract(j.value,'$.mark'))
    AND EXISTS(SELECT 1 FROM oa_operators o WHERE o.id=? AND o.status='active' AND o.role IN ('owner','admin'))`)
   .bind(followUp,importId,JSON.stringify(chunk.map(row=>({...row,mark:personMark(row.email),submission:JSON.parse(row.submission)}))),actor),
   db.prepare(`DELETE FROM pane_enquiry_deliveries WHERE message_id IN (SELECT m.id FROM pane_messages m WHERE ${imported}=?)`).bind(importId)])
 }
}
/** Undo takes back untouched rows only. One that was answered, assigned or given
 * a status here is this company's work now and stays. An import with openSince gave
 * some their status and time itself, so there only a decision since tells. */
export async function removePastEnquiries(db:D1Database,importId:string,opened:boolean){
 const touched=`${opened?'':"m.status NOT IN ('closed','spam') OR m.follow_up_at IS NOT NULL OR "}m.decided_at IS NOT NULL OR m.assignee IS NOT NULL OR EXISTS(SELECT 1 FROM pane_inquiry_replies r WHERE r.message_id=m.id)`
 const count=()=>db.prepare(`SELECT COUNT(*) AS n FROM pane_messages m WHERE ${imported}=?`).bind(importId)
 const [before,,kept]=await db.batch<{n:number}>([count(),
  db.prepare(`DELETE FROM pane_messages AS m WHERE ${imported}=? AND NOT (${touched})`).bind(importId),
  count(),
 ])
 return {removed:before.results[0].n-kept.results[0].n,kept:kept.results[0].n}
}
