import { recording } from './audit'
import { escape } from './ui/kit'
import type { Bindings } from '../auth.server'
import { operatorMail,optedOut } from '../mail.server.mjs'
import { optedOutWhy,refusedMail,unsentReply } from './company-mail'
import { checkStops,stopsOf,stopWhy } from './stops/stops'
import { mailOutcome,recorded,unrecorded } from './mail-record'
const outcome=(id:string,status:string,why=refusedMail):{id:string;status:string;why?:string;unrecorded?:string}=>({id,status,...(status==='failed'?{why}:{})})
/** Set with a status that records an answer. Unlike a status someone chooses, it
 * never outranks what the sales tool reports about the time before it. */
export const answered='decided_at=COALESCE(decided_at,-1)+1'
/** read: a person read this very answer, and what is known of the one before it, and said yes to it. */
type Delegated={agent:string;read:boolean;checks:D1PreparedStatement[];condition:string;values:unknown[];after:D1PreparedStatement[]}
/** Every answer `r` to the person who sent the inquiry `m`, under whichever inquiry. Whoever presses send twice has two, and reads both answers. */
const toThem='pane_inquiry_replies r JOIN pane_messages o ON o.id=r.message_id AND lower(o.email)=lower(m.email)'
/** Nobody knows whether the answer `r` went out, and nothing has settled that. The person who wrote settles it by writing again, and
 * somebody in the inbox by an answer that the mail service took on any inquiry of this person, by setting one of them to replied or
 * booked, or by saying that this one needs a reply. Closing one, this one too, says only that nobody works on it.
 * `o` is the inquiry that `r` answered. */
const open=`(r.status IN ('sending','uncertain')
  AND NOT EXISTS(SELECT 1 FROM pane_inquiry_replies l JOIN pane_messages k ON k.id=l.message_id WHERE lower(k.email)=lower(o.email) AND l.status='accepted' AND (l.created_at,l.rowid)>(r.created_at,r.rowid))
  AND NOT EXISTS(SELECT 1 FROM pane_messages n WHERE lower(n.email)=lower(o.email) AND n.created_at>r.created_at)
  AND NOT EXISTS(SELECT 1 FROM pane_messages k JOIN pane_activity a ON a.subject='enquiry:'||k.id WHERE lower(k.email)=lower(o.email) AND a.action='workspace.change' AND a.agent IS NULL AND a.actor IS NOT NULL
   AND (json_extract(a.details,'$.status') IN ('replied','booked') OR k.id=r.message_id AND json_extract(a.details,'$.status')='new') AND a.sequence>(SELECT MAX(sequence) FROM pane_activity WHERE subject='enquiry:'||r.message_id AND action='enquiry.reply')))`
const unsettled=`(SELECT r.id FROM ${toThem} WHERE ${open} ORDER BY r.created_at DESC,r.rowid DESC LIMIT 1)`
/** An answer whose very words stay here: for its own inquiry always, and for another one of this person until it is settled. */
const mayRepeat=`(r.message_id=m.id AND r.status IN ('sending','uncertain') OR ${open})`
const openAnswers=`pane_inquiry_replies r CROSS JOIN pane_messages o ON o.id=r.message_id WHERE r.status IN ('sending','uncertain')`
/** SQL: no such answer went to the address `email`, apart from the ids in the JSON list `read`. For mail that is no answer, such
 * as a message about a place, in the very statement that lets it go. */
export const noOpenAnswer=(email:string,read:string)=>`lower(${email}) NOT IN (SELECT lower(o.email) FROM ${openAnswers} AND r.id NOT IN (SELECT value FROM json_each(${read})) AND ${open})`
/** Explicit, idempotent user send. A crash after provider acceptance remains
 * sending/uncertain and is never automatically replayed. */
/** Somebody who inquires asks for an answer. A stop they said since then ends that, and one from before does not. */
export async function stopSince(db:D1Database,id:string,read:(email:string)=>ReturnType<typeof checkStops>=email=>stopsOf(db,[email])){
 const written=()=>db.prepare('SELECT email,created_at FROM pane_messages WHERE id=?').bind(id).first<{email:string;created_at:string}>(),inquiry=(await written())!
 const stops=await read(inquiry.email)
 if(typeof stops==='string')return stops+' Send it as a new reply then: this one is not tried again.'
 // Asking the mail relay takes a while, and the person can be erased meanwhile.
 if(!await written())return 'This inquiry was erased. Nothing was sent.'
 const stop=stops.get(inquiry.email)
 return stop&&stop.at>=inquiry.created_at?stopWhy(stop):undefined
}
/** A repeated key reads what became of the reply. A stop that holds it is still known. */
const known=async(db:D1Database,message:string,id:string,status:string,at:string)=>outcome(id,mailOutcome(status,at),status==='failed'?await stopSince(db,message)??unsentReply:undefined)
export async function replyToInquiry(env:Bindings,actor:string,input:Record<string,unknown>,delegated?:Delegated){
 const id=String(input.id??''),replyId=String(input.idempotency??'')
 if(!/^[0-9a-f-]{36}$/i.test(replyId)||input.confirm!=='send-reply')throw Error('Confirm this reply explicitly with a unique idempotency key.')
 if(typeof input.subject!=='string'||!input.subject.trim()||input.subject.length>200||/[\r\n]/.test(input.subject)||typeof input.body!=='string'||!input.body.trim()||input.body.length>10000)throw Error('Provide a subject and reply text (up to 10,000 characters).')
 const message=await env.DB.prepare('SELECT email FROM pane_messages WHERE id=?').bind(id).first<{email:string}>()
 if(!message)throw Error('Enquiry not found.')
 const saidBefore=()=>env.DB.prepare('SELECT message_id,actor,subject,body,status,created_at FROM pane_inquiry_replies WHERE id=?').bind(replyId).first<{message_id:string;actor:string;subject:string;body:string;status:string;created_at:string}>()
 const existing=await saidBefore()
 if(existing){
  if(existing.message_id!==id||existing.actor!==actor||existing.subject!==input.subject.trim()||existing.body!==input.body.trim())throw Error('This reply key already belongs to a different reply.')
  return known(env.DB,id,replyId,existing.status,existing.created_at)
 }
 // An agent's authority, inquiry version and saved reply commit together,
 // before any mail leaves.
 const saved=await env.DB.batch([...(delegated?.checks??[]),
  env.DB.prepare(`INSERT INTO pane_inquiry_replies(id,message_id,actor,subject,body,status,created_at)
   SELECT ?,m.id,?,?,?,'sending',? FROM pane_messages m WHERE m.id=? ${delegated?`AND ${delegated.condition}${delegated.read?'':` AND ${unsettled} IS NULL`} AND NOT EXISTS(SELECT 1 FROM ${toThem} WHERE r.subject=? AND r.body=? AND ${mayRepeat})`:''}
   ON CONFLICT(id) DO NOTHING RETURNING id`).bind(replyId,actor,input.subject.trim(),input.body.trim(),new Date().toISOString(),id,...(delegated?[...delegated.values,input.subject.trim(),input.body.trim()]:[])),
  ...(delegated?.after??[])])
 const inserted=saved[delegated?.checks.length??0].results[0]
 if(!inserted){
  const winner=await saidBefore()
  if(delegated&&!winner){
   // Still as the agent read it, so what held this back is an answer before it that may have left.
   if(!await env.DB.prepare('SELECT 1 FROM pane_messages m WHERE m.id=? AND '+delegated.condition).bind(id,...delegated.values).first())return null
   const twice=await earlierAnswer(env.DB,id,{subject:input.subject,body:input.body}),open=twice||delegated.read?null:await unsettledAnswer(env.DB,id)
   if(twice||open)throw Error(twice?mayHaveGone(twice):notSettled(open!))
   return null
  }
  if(!winner||winner.message_id!==id||winner.actor!==actor||winner.subject!==input.subject.trim()||winner.body!==input.body.trim())throw Error('This reply key already belongs to a different reply.')
  return known(env.DB,id,replyId,winner.status,winner.created_at)
 }
 let status:'accepted'|'suppressed'|'failed'|'uncertain'='failed',refused=false,why=await stopSince(env.DB,id,email=>checkStops(env,[email])).catch(()=>'Pane could not read its own records at that moment, so it sent nothing. Send it as a new reply in a few minutes.')
 if(!why)try{
  const sender=operatorMail(env)
  if(!sender)throw Object.assign(Error('Mail is not configured.'),{name:'MailValidationError'})
  const sent=await sender.send({deliveryId:'pane-reply:'+replyId,from:env.MAIL_FROM??'',to:[message.email],subject:input.subject.trim(),text:input.body.trim(),html:'<p>'+escape(input.body.trim()).replaceAll('\n','<br>')+'</p>',headers:{}})
  status=sent.status==='accepted'?'accepted':sent.status==='development'?'suppressed':sent.status==='uncertain'?'uncertain':'failed'
  refused=sent.code===optedOut
 }catch(error){
  const uncertainResults=['invalid_send_result','invalid_provider_message_id','invalid_result_code','invalid_recipient_results','invalid_recipient_status']
  status=error instanceof Error&&error.name==='MailValidationError'&&(!('code' in error)||!uncertainResults.includes(String(error.code)))?'failed':'uncertain'
 }
 // The mail has left or failed by now, whatever happened to the grant or the store meanwhile.
 const db=recording(env.DB)
 const kept=await recorded(()=>db.batch([
  db.prepare('UPDATE pane_inquiry_replies SET status=? WHERE id=?').bind(status,replyId),
  db.prepare(`UPDATE pane_messages SET status='replied',${answered} WHERE id=? AND status NOT IN ('booked','replied') AND ?='accepted'`).bind(id,status),
  ...(delegated?[db.prepare(`UPDATE pane_activity SET agent=? WHERE changes()=1 AND agent IS NULL
   AND sequence=(SELECT MAX(sequence) FROM pane_activity) AND subject='enquiry:'||?`).bind(delegated.agent,id)]:[]),
 ]))
 if(refused){
  // The relay names no day with its refusal. It did when it was asked before the mail.
  why=await stopsOf(db,[message.email]).then(stops=>{const stop=stops.get(message.email);return stop&&stopWhy(stop)}).catch(()=>undefined)??optedOutWhy
 }
 return {...outcome(replyId,status,why),unrecorded:kept?undefined:unrecorded(status)}
}
export type EarlierAnswer={id:string;subject:string;status:string;created_at:string}
/** Why an agent's answer with the same words stays here. A person can still send it once more by hand. */
export const mayHaveGone=({created_at}:EarlierAnswer)=>`This very answer was on its way on ${created_at}, and nobody knows whether it went out. It is not sent twice. Tell a person: they can look in the mail service, ask the person who wrote, or send it once more by hand in Pane under Inquiries.`
const untilThen='Until that is settled, Pane sends no other answer and no message about a place to this person that nobody has read and said yes to.'
const howSettled='they can look in the mail service or ask the person who wrote. If it did not arrive, they send the answer in Pane under Inquiries. If it did, they set the status there to Replied.'
/** Why other words stay here too. Whoever got the first answer would read a second one that nobody meant to send. */
export const notSettled=({subject,created_at}:EarlierAnswer)=>`The answer “${subject}” was on its way to this person on ${created_at}, and nobody knows whether it went out. ${untilThen} Tell a person: ${howSettled}`
/** The same beside a message about a place. Whoever may write those may not read the inbox, so it names no word of the answer. */
export const answerFirst=({created_at}:Pick<EarlierAnswer,'created_at'>)=>`An answer to this person’s inquiry was on its way on ${created_at}, and nobody knows whether it went out. ${untilThen} Nothing was sent.`
export const thenGoOn=`Tell a person: ${howSettled} Then send this message again with the same id and a new idempotency_key: it goes only to people who have not got it.`
/** SQLite's lower() turns A to Z only. */
const lower=(email:string)=>email.replace(/[A-Z]/g,letter=>letter.toLowerCase())
/** The answers with an unsettled outcome for each of these addresses, by the address as it was asked. The latest comes first. */
export async function unsettledAnswers(db:D1Database,emails:readonly string[]){
 const found=new Map<string,(EarlierAnswer&{body:string})[]>()
 if(!emails.length)return found
 const {results}=await db.prepare(`SELECT r.id,r.subject,r.body,r.status,r.created_at,lower(o.email) AS address FROM ${openAnswers} AND lower(o.email) IN (SELECT value FROM json_each(?)) AND ${open} ORDER BY r.created_at DESC,r.rowid DESC`)
  .bind(JSON.stringify([...new Set(emails.map(lower))])).all<EarlierAnswer&{body:string;address:string}>()
 for(const email of new Set(emails)){const own=results.filter(({address})=>address===lower(email));if(own.length)found.set(email,own)}
 return found
}
export const unsettledAnswer=(db:D1Database,message:string)=>db.prepare(`SELECT id,subject,status,created_at FROM pane_inquiry_replies WHERE id=(SELECT ${unsettled} FROM pane_messages m WHERE m.id=?)`).bind(message).first<EarlierAnswer>()
/** The last answer Pane sent, or may have sent, for this inquiry, or may have sent this person for another one. With `same` only one with
 * exactly these words that nobody knows the outcome of. */
export const earlierAnswer=(db:D1Database,message:string,same?:{subject:string;body:string})=>db.prepare(`SELECT r.id,r.subject,r.status,r.created_at FROM pane_messages m JOIN ${toThem}
 WHERE m.id=?1 AND (${mayRepeat} AND (?2 IS NULL OR r.subject=?2 AND r.body=?3) OR r.message_id=m.id AND r.status='accepted' AND ?2 IS NULL) ORDER BY r.created_at DESC,r.rowid DESC LIMIT 1`)
 .bind(message,same?.subject.trim()??null,same?.body.trim()??null).first<EarlierAnswer>()
