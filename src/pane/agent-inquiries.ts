import type { Bindings } from '../auth.server'
import { hearStop,stopsOf,stopSaid,throughRelay } from './stops/stops'
import { inquiryStatuses,type InquiryStatus } from './followups'
import type { ApiIdentity } from './api-tokens'
import { answered,replyToInquiry } from './inquiry-replies'
import { notYetSent,throughBusiness } from './company-mail'
import { mailOutcome } from './mail-record'
import { delivery,deliveryView,salesToolStatus,statusStatement } from './sales-tool'

// Run inside the audited batch. Its transaction already checks token, native
// version, Stop generation and expiry. Require an explicit inbox assignment
// even for legacy members who can still view the read-only workspace.
export function inboxCheck(db:D1Database,session:ApiIdentity,scope:string){
 return db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(
  SELECT 1 FROM pane_api_tokens t JOIN oa_operators o ON o.id=t.operator_id
  WHERE t.id=? AND t.publication IS NULL
  AND EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value=?)
  AND (o.role IN ('owner','admin') OR EXISTS(
    SELECT 1 FROM pane_roles r,json_each(r.roles) j WHERE r.operator_id=o.id AND j.value='inbox'))
 ) WHERE id=1`).bind(session.tokenId,scope)
}

// The last recorded workflow change fences retries, including a native
// close/reopen between the agent's read and write.
export const version="COALESCE((SELECT MAX(sequence) FROM pane_activity WHERE subject='enquiry:'||m.id),0)"
// The private link to the measured submission. Do Not Track, Global Privacy
// Control and receipts from older Workers have none and read as null.
export const origin=`(SELECT json_object('page',b.path,'revision',NULLIF(b.revision_id,''),'campaign',NULLIF(b.campaign,''),
  'source',NULLIF(b.source,''),'campaignSource',NULLIF(b.campaign_source,''),'medium',NULLIF(b.medium,''),'formPage',b.form_path)
 FROM pane_booking_links l JOIN pane_device_inquiries b ON b.booking_bucket=l.booking_bucket WHERE l.message_id=m.id)`
// What is recorded as sent back: Pane's own replies with their mail result, and
// answers an agent reported from another tool. An empty list is not proof that
// nobody answered.
const answers=`(SELECT id,json_group_array(json(answer)) AS answers FROM (
  SELECT message_id AS id,json_object('from','Pane','id',id,'delivery',status,'at',created_at) AS answer,created_at AS at
  FROM pane_inquiry_replies WHERE message_id IN (SELECT id FROM receipts)
  UNION ALL
  SELECT substr(subject,9),json_object('from','elsewhere','delivery','reported','reference',json_extract(details,'$.reference'),'at',created_at),created_at
  FROM pane_activity WHERE action='inquiry.replied' AND substr(subject,9) IN (SELECT id FROM receipts)
  ORDER BY at) GROUP BY id)`
/** The first inquiry with the same address, form and words. People press send twice, and both are kept. */
const sameAs=`(SELECT w.id FROM writers w WHERE w.email=m.email AND w.message=m.message AND w.form_id IS m.form_id AND (w.created_at,w.id)<(m.created_at,m.id) ORDER BY w.created_at,w.id LIMIT 1)`
/** Where an enquiry was received before the company moved here. Null for this site's own. */
const importedFrom=(value:string|null,page:string|null)=>{if(!value)return null;const {from,site}=JSON.parse(value);return {from,site,page:page||null}}
const retained="NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=m.id)"
/** An agent's answer may go out: the inquiry `m` is still as the agent read it. */
export const takesReply=`m.status!='spam' AND ${retained} AND ${version}=?`

const matches="(?='[]' OR EXISTS(SELECT 1 FROM json_each(?) t WHERE instr(lower(m.name||char(10)||m.email||char(10)||m.message),t.value)>0))"
const one="(?='' OR m.id=?) AND (?='' OR m.status=?)"
/** SQLite folds A to Z only, so an accented letter is looked for in both cases. */
const folded=(text:string)=>[...new Set([text.toLowerCase(),...[/(?<![\p{L}\p{M}])[^\u0000-\u007f]/gu,/[^\u0000-\u007f]/gu].map(letters=>text.toLowerCase().replace(letters,letter=>letter.toUpperCase()))])]

/** Somebody who told the company not to write to them. Only an inquiry they sent after that may be answered by mail. */
const noMail=(stop:{at:string;said_to:string}|undefined,written:string)=>stop?{why:stopSaid(stop),reply:stop.at>=written?'Pane sends no reply to this inquiry.':'They wrote again since, so an answer to this inquiry can go out.'}:null

export async function inquiries(db:D1Database,session:ApiIdentity,query:URLSearchParams){
 const limit=Number(query.get('limit')??50)
 if(!Number.isInteger(limit)||limit<1||limit>100||[...query.keys()].some(k=>!['limit','cursor','find','id','status'].includes(k)||query.getAll(k).length!==1))
  throw Error('Use limit 1–100, find, id, status and the returned cursor.')
 const only=query.get('id')??'',state=query.get('status')??''
 if(state&&!inquiryStatuses.includes(state as InquiryStatus))throw Error('Choose the status new, replied, booked, closed or spam. new is everybody who still waits.')
 const words=(query.get('find')??'').trim(),find=JSON.stringify(words?folded(words):[])
 if(words.length>200||query.has('find')&&words.length<2)throw Error('Find needs 2 to 200 characters of a name, an email address or a message.')
 const cursor=query.get('cursor')
 let date='',id=''
 if(cursor!==null){
  const mark=JSON.parse(atob(cursor))
  if(!Array.isArray(mark)||mark.length!==2||mark.some(item=>typeof item!=='string'||!item))throw Error('Invalid cursor.')
  date=mark[0]
  id=mark[1]
 }
 const [,tool,count,page]=await db.batch([inboxCheck(db,session,'inquiries:read'),statusStatement(db),
  db.prepare(`SELECT COUNT(*) AS total FROM pane_messages m WHERE ${retained} AND ${matches} AND ${one}`).bind(find,find,only,only,state,state),
  db.prepare(`WITH receipts AS MATERIALIZED (
    SELECT id,name,email,message,created_at,form_id,status,follow_up_at,CASE acknowledgment_status WHEN 'not_requested' THEN 'off' ELSE acknowledgment_status END AS acknowledgment,CASE notice_status WHEN 'not_requested' THEN 'off' ELSE notice_status END AS noticeStatus,json_extract(submission,'$.agreed') AS agreed,json_extract(submission,'$.imported') AS imported,json_extract(submission,'$.page') AS oldPage
    FROM pane_messages m WHERE ${retained} AND ${matches} AND ${one} AND (?='' OR (created_at,id)<(?,?))
    ORDER BY created_at DESC,id DESC LIMIT ?),
   writers AS MATERIALIZED (SELECT id,email,message,form_id,created_at FROM pane_messages m WHERE ${retained} AND email IN (SELECT email FROM receipts))
   SELECT m.*,${version} AS version,${origin} AS cameFrom,a.answers,${sameAs} AS sameAs,${delivery} AS salesTool
   FROM receipts m LEFT JOIN ${answers} a ON a.id=m.id ORDER BY m.created_at DESC,m.id DESC`).bind(find,find,only,only,state,state,date,date,id,limit+1)])
 const {connection,status:salesTool}=salesToolStatus(tool)
 const stops=await stopsOf(db,(page.results as {email:string}[]).map(item=>item.email).filter(Boolean))
 const items=(page.results.slice(0,limit) as {email:string;created_at:string;id:string;status:string;acknowledgment:string;noticeStatus:string;agreed:string|null;imported:string|null;oldPage:string|null;cameFrom:string|null;answers:string|null;salesTool:string|null}[])
  .map(({oldPage,...item})=>({...item,acknowledgment:mailOutcome(item.acknowledgment,item.created_at),noticeStatus:mailOutcome(item.noticeStatus,item.created_at),agreed:item.agreed?JSON.parse(item.agreed):null,imported:importedFrom(item.imported,oldPage),cameFrom:item.cameFrom?JSON.parse(item.cameFrom):null,answers:(item.answers?JSON.parse(item.answers) as {delivery:string;at:string}[]:[]).map(answer=>({...answer,delivery:mailOutcome(answer.delivery,answer.at)})),
   salesTool:deliveryView(item.salesTool?JSON.parse(item.salesTool):null,connection,item.status,!!item.imported),noMail:noMail(stops.get(item.email),item.created_at)}))
 const last=items.at(-1)
 return {total:(count.results[0] as {total:number}).total,salesTool,items,next:last&&page.results.length>limit?btoa(JSON.stringify([last.created_at,last.id])):null}
}

// Statuses each decision may replace. An agent never turns a booked or answered
// inquiry into spam, and reports an answer only while one is still owed.
const replaces:Record<string,string[]>={booked:['new','replied','closed'],closed:['new','replied','booked'],
 replied:['new'],spam:['new','closed']}

export async function triage(env:Bindings,session:ApiIdentity,input:Record<string,unknown>){
 const db=env.DB,{id,status,version:expected,reference,stopMail:stop}=input
 if(Object.keys(input).some(key=>!['id','version','status','reference','stopMail'].includes(key))||typeof id!=='string'||!id||
    !Number.isSafeInteger(expected)||typeof status!=='string'||!Object.hasOwn(replaces,status))
  throw Error('Send the inquiry id, version and a status of replied, booked, closed or spam.')
 // The other tool's own ID for the accepted message. No spaces or @, so it
 // cannot carry an address or message text into the activity record.
 if(status==='replied'?typeof reference!=='string'||!/^[!-?A-~]{1,200}$/.test(reference):reference!==undefined)
  throw Error('Send reference with replied only: the ID of the accepted message in the tool that sent it, up to 200 characters without spaces or @.')
 let heard:Awaited<ReturnType<typeof hearStop>>|undefined
 if(stop!==undefined){
  if(stop!==true||status!=='closed')throw Error('Send stopMail true with status closed only: the person asked the company to stop mailing them.')
  const [,asked]=await db.batch([inboxCheck(db,session,'inquiries:triage'),
   db.prepare(`SELECT email FROM pane_messages m WHERE id=? AND status IN (SELECT value FROM json_each(?)) AND ${retained} AND ${version}=?`).bind(id,JSON.stringify(replaces.closed),expected)])
  const [person]=asked.results as {email:string}[]
  if(!person)return null
  // The stop goes first. A lost answer leaves the inquiry open, and giving the same stop again is safe.
  heard=await hearStop(env,person.email)
  if(heard==='waits')throw Error('Pane keeps the stop and sends this person no more letters. The company’s mail service did not confirm it yet, so the inquiry stays open. Try again. Pane also tells the mail service again by itself. If it still fails, take the stop to every tool that mails people and tell the owner.')
 }
 const [,result]=await db.batch([inboxCheck(db,session,'inquiries:triage'),
  db.prepare(`UPDATE pane_messages AS m SET status=?${status==='replied'?','+answered:''} WHERE id=? AND status IN (SELECT value FROM json_each(?))
   AND ${retained} AND ${version}=?`).bind(status,id,JSON.stringify(replaces[status]),expected),
  db.prepare(`UPDATE pane_activity SET agent=?,action='inquiry.'||?,details=?
   WHERE changes()=1 AND sequence=(SELECT MAX(sequence) FROM pane_activity)
   AND subject='enquiry:'||?`).bind(session.tokenId,status,JSON.stringify({classes:['standard'],decision:'authorized',items:1,...(reference?{reference}:{}),...(stop?{stopMail:true}:{})}),id)])
 return result.meta.changes?{id,status,...(stop?{stopMail:'recorded',...(throughRelay(env)&&heard!=='rejected'?{}:{next:`Pane sends this person no more letters. ${heard==='rejected'?'The company’s mail relay does not take this address':'This installation does not send through the company’s mail relay'}, so take the stop to every other tool that writes to people. pane.stops.read lists it.`})}:{})}:null
}

/** Email the person who inquired through the same sender as a native reply.
 * Only provider acceptance marks the inquiry replied. A repeated key returns
 * the first outcome and never sends again. */
export async function reply(env:Bindings,session:ApiIdentity,input:Record<string,unknown>){
 const {id,version:expected,...message}=input
 if(Object.keys(input).some(key=>!['id','version','idempotency','subject','body'].includes(key))||typeof id!=='string'||!id||!Number.isSafeInteger(expected)||
    typeof input.idempotency!=='string'||!/^[0-9a-f-]{36}$/i.test(input.idempotency))
  throw Error('Send the inquiry id, version, a UUID idempotency key, subject and body.')
 const db=env.DB
 const sent=await replyToInquiry(env,session.operator.id,{id,...message,confirm:'send-reply'},{agent:session.tokenId!,read:!!session.approvedBy,
  checks:[inboxCheck(db,session,'inquiries:reply')],
  condition:takesReply,values:[expected],
  after:[db.prepare(`UPDATE pane_activity SET agent=?,details=? WHERE sequence=(SELECT MAX(sequence) FROM pane_activity)
   AND action='enquiry.reply' AND agent IS NULL AND EXISTS(SELECT 1 FROM pane_inquiry_replies r WHERE r.id=? AND r.status='sending' AND pane_activity.subject='enquiry:'||r.message_id)`)
   .bind(session.tokenId,JSON.stringify({classes:['external','sensitive'],decision:'authorized',items:1}),input.idempotency)]})
 if(!sent)return null
 // The mail has left or failed by now. That the inquiry cannot be read, or was erased meanwhile, changes nothing about it.
 const row=await db.prepare(`SELECT m.status,${version} AS version FROM pane_messages m WHERE m.id=?`).bind(id).first<{status:string;version:number}>().catch(()=>undefined)
 if(row===null&&sent.status==='failed')return null
 return {id,reply:sent.id,delivery:sent.status,...(sent.why?{why:sent.why}:{}),...(sent.unrecorded?{unrecorded:sent.unrecorded}:{}),...(row?{status:row.status,version:row.version}:{}),
  ...(throughBusiness(env)&&['accepted','uncertain','sending'].includes(sent.status)?{messageKey:'pane-reply:'+sent.id,next:notYetSent}:{})}
}
