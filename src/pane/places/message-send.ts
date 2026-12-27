import type {Bindings} from '../../auth.server'
import {operatorMail,optedOut} from '../../mail.server.mjs'
import {recording} from '../audit'
import {linkStatements,PlaceChanged} from './change'
import type {PaneEvent,Payment,Place} from './model'
import {paymentsOf} from './money'
import {readEvent,received,refunded,wholeOffers} from './queue'
import {checkStops,stopWhy} from '../stops/stops'
import type {Stop} from '../stops/company-stops'
import {answerFirst,noOpenAnswer,thenGoOn,unsettledAnswers} from '../inquiry-replies'
import {changedFacts,ended,endedDays,factsOf,letter,sameWords,withoutLink,type Who} from './message-text'
import {notYetSent,optedOutWhy} from '../company-mail'
import {canReach,MailOff,newSince,placeMail,readMessage,readMessages,tally,type MailStatus,type Message} from './messages'

const together=5,longest=40000,pause=[1000,2000,4000]

/** Mails went out and what became of them cannot be told now. Never an answer that nothing happened. */
export class ResultUnread extends Error{}
/** Everybody left on this message may have got an answer that nobody has settled. Said before anything is set or sent. */
export class AnswerUnsettled extends Error{}
/** Who of these people is held back, because nobody knows whether an answer to an inquiry of theirs went out. `read` has the ids of
 * the answers that a person read about before saying yes to this message. The words of such an answer are held back all the same. */
export async function heldBack(db:D1Database,message:{subject:string;body:string},people:readonly {id:string;name:string;email:string}[],read:readonly string[]){
 const answers=await unsettledAnswers(db,people.map(person=>person.email))
 return people.flatMap(person=>{
  const own=answers.get(person.email)??[],same=own.find(answer=>sameWords(message,person.name,answer)),answer=same??own.find(({id})=>!read.includes(id))
  return answer?[{person,answer,same:!!same}]:[]
 })
}
/** What stops this message as a whole, before anybody is asked or written to. `sets` says that the event
 * still has the link this message replaces, so sending sets the new one first. */
export async function sendable(db:D1Database,id:unknown,now:number):Promise<{refusal:string}|{message:Message;event:PaneEvent;sets:boolean;waiting:{id:string;name:string;email:string}[]}>{
 const message=await readMessage(db,id)
 if(!message)return {refusal:'No message has this id. Write it with pane.places.prepare_message first.'}
 if(!message.own)return {refusal:'This message came back from a backup, and it may have been sent after the backup was made. Read who should still get it and prepare a new one.'}
 if(!message.body)return {refusal:'The text of this message went with a person who was erased. Prepare it again.'}
 const event=(await readEvent(db,message.event))!,{facts}=message,sets=!!facts.sets&&!message.started_at&&event.joining_link===facts.sets.from
 const changed=changedFacts(sets?{...facts,link:facts.sets!.from}:facts,factsOf(event,now))
 if(changed.length)return {refusal:`This event changed since the message was prepared: ${changed.join(', ')}. Nobody gets the old text. Prepare the message again so that it says what is true now.`}
 const waiting=(await db.prepare(`SELECT p.id,p.name,p.email FROM pane_place_mail x JOIN pane_places p ON p.id=x.place WHERE x.message=? AND x.status='prepared' ORDER BY p.position,p.id`).bind(message.id).all<{id:string;name:string;email:string}>()).results
 return {message,event,sets,waiting}
}

/** Whether the person `p` still belongs to the group, decided in the same transaction that claims the mail. */
const unpaid=(late:string)=>`p.state='place' AND e.state!='cancelled' AND EXISTS(SELECT 1 FROM pane_place_payments x WHERE x.place=p.id AND x.waived_at IS NULL AND ${refunded}=0 AND ${received}<x.cents${late})`
const still:Record<Who,string>={place:"p.state='place'",waiting:"p.state='waiting'",offered:"p.state='offered' AND p.offer_until>?1",owing:unpaid(''),late:unpaid(' AND x.due_at<=?1'),
 ...Object.fromEntries(ended.map(state=>[state,`p.state='${state}' AND ${canReach}`])) as Record<typeof ended[number],string>}
const needs:Record<Who,string>={place:'place',owing:'place',late:'place',waiting:'waiting',offered:'offered',cancelled:'cancelled',released:'released',lapsed:'lapsed'}
const current=(who:Who)=>`(SELECT p.event=e.id AND p.email!='' AND ${still[who]} FROM pane_places p JOIN pane_events e ON e.id=?2 WHERE p.id=pane_place_mail.place)`

/** For a refusal without a cause: an opt-out is likely and never certain. */
const maybeOptedOut='The mail service refused it and gives Pane no cause. Mail to this group does not pass an opt-out, so this person may have opted out of the company’s mail. The address may also be wrong.'
type Claimed=Place&{mail:string}
type Answer={status:MailStatus;why:string|null;provider:string|null;receipt:string|null}
async function deliver(env:Bindings,sender:NonNullable<ReturnType<typeof operatorMail>>,message:Message,event:PaneEvent,person:Claimed,payments:Payment[],stops:Map<string,Pick<Stop,'at'|'said_to'>>|string):Promise<Answer>{
 const {to,wait,...content}=letter(message,message.facts,event,person,payments,new URL(env.AUTH_ORIGIN).origin,Date.now()),bare=wait?withoutLink:null,lost=['The mail service gave no clear answer.',bare].filter(Boolean).join(' ')
 // Only mail about a place this person holds, or money owed for it, passes an opt-out. Any other goes as ordinary mail.
 const holds=person.state==='place',unknown=typeof stops==='string',stop=unknown?undefined:stops.get(person.email)
 if(!holds&&unknown)return {status:'prepared',why:stops,provider:null,receipt:null}
 if(!holds&&stop)return {status:'skipped',why:stopWhy(stop),provider:null,receipt:null}
 try{
  const sent=await sender.send({deliveryId:'pane-place-mail:'+person.mail,from:env.MAIL_FROM??'',to:[to],...content,headers:{},...(holds?{kind:'transactional' as const}:{})}),known={provider:sent.provider,receipt:sent.providerMessageId}
  if(sent.status==='accepted')return {status:'accepted',why:bare,...known}
  if(sent.status==='development')return {status:'skipped',why:'No mail leaves a demo or local installation.',provider:null,receipt:null}
  // The service took nothing, so this person can still be written to.
  if(sent.status==='rate_limited')return {status:'prepared',why:'The mail service was too busy to take it.',provider:null,receipt:null}
  if(sent.code===optedOut)return {status:'refused',why:optedOutWhy,...known}
  if(!holds&&sent.provider==='rer'&&sent.code==='provider_rejected')return {status:'refused',why:maybeOptedOut,...known}
  return sent.status==='rejected'?{status:'refused',why:`The mail service refused it${sent.code?` (${sent.code})`:''}.`,...known}:{status:'unknown',why:lost,...known}
 }catch(error){
  // Only a refusal of what Pane itself was about to send proves that nothing left.
  const code=error instanceof Error&&error.name==='MailValidationError'&&'code' in error?String(error.code):''
  return code&&!['invalid_send_result','invalid_provider_message_id','invalid_result_code','invalid_recipient_results','invalid_recipient_status'].includes(code)
   ?{status:'refused',why:`Pane could not send this mail (${code}).`,provider:null,receipt:null}:{status:'unknown',why:lost,provider:null,receipt:null}
 }
}

/** Sends a prepared message once. Each person is claimed before their mail leaves and is never claimed twice,
 * and the group, the event, the agent's access and any answer with an unknown outcome are checked again with every claim.
 * `read` is as in heldBack, and null when a person sends this by their own hand, as with an answer in the inbox. */
export async function sendMessage(env:Bindings,id:unknown,now:number,actor:string,agent:string|null,checks:D1PreparedStatement[],linkCheck:()=>D1PreparedStatement[],read:readonly string[]|null){
 const db=env.DB,state=placeMail(env)
 if(state.state==='off')throw new MailOff(state.note)
 const ready=await sendable(db,id,now)
 if('refusal' in ready)throw new PlaceChanged(ready.refusal)
 const {message}=ready,sender=operatorMail(env),book=recording(db),until=Date.now()+longest
 if(!sender)throw new MailOff('Mail is not set up here.')
 const held=read?await heldBack(db,message,ready.waiting,read):[]
 if(held.length&&held.length===ready.waiting.length)throw new AnswerUnsettled(answerFirst(held[0].answer)+' '+thenGoOn)
 // An answer that gets lost from here on is not among these, so the claim itself finds it.
 const same=new Set(held.filter(item=>item.same).map(item=>item.answer.id)),known=read&&JSON.stringify(read.filter(answer=>!same.has(answer)))
 const settled=known===null?'1':noOpenAnswer('(SELECT p.email FROM pane_places p WHERE p.id=pane_place_mail.place)','?6')
 // The link first, on the same event that was approved. If it cannot be set, this throws and nobody is written to.
 // The message counts as started in the same step, so a repeat goes on from here and never sets it again.
 let event=ready.event
 if(ready.sets&&ready.waiting.length){
  const at=Date.now(),results=await db.batch([...checks,...linkCheck(),...linkStatements(db,event.id,event.version,message.facts.link,'Set together with the message about it.',at,"EXISTS(SELECT 1 FROM pane_place_messages WHERE id=?5 AND body!='' AND started_at IS NULL)",message.id),
   db.prepare('UPDATE pane_place_messages SET started_at=?1,actor=?2,agent=?3 WHERE id=?4 AND started_at IS NULL AND EXISTS(SELECT 1 FROM pane_events WHERE id=?5 AND version=?6+1 AND updated_at=?1)').bind(at,actor,agent,message.id,event.id,event.version)])
  if(!results.at(-1)!.meta.changes)throw new PlaceChanged('This event or the message changed at this moment. This call set no link and wrote to nobody.')
  // Not read again: only the event that was checked above may carry these mails.
  event={...event,joining_link:message.facts.link,version:event.version+1,updated_at:at}
 }
 // From here on something may have changed for people, so a failure is told and never answered as if nothing happened.
 let queue=ready.waiting.map(person=>person.id),stopped='',waits=0,without=0,left=ready.sets&&!!queue.length,closed=false,outdated=false
 while(queue.length&&!stopped)try{
  if(Date.now()>until){stopped='This call has run as long as it may.';break}
  // The text is read with every claim: an erasure on the way can take it back.
  const ids=JSON.stringify(queue.slice(0,together)),at=Date.now(),mine="message=?3 AND status='prepared' AND place IN (SELECT value FROM json_each(?4)) AND EXISTS(SELECT 1 FROM pane_events WHERE id=?2 AND version=?5) AND EXISTS(SELECT 1 FROM pane_place_messages WHERE id=?3 AND body!='')"
  const answers=await db.batch([...checks,
    db.prepare('UPDATE pane_place_messages SET started_at=COALESCE(started_at,?),actor=?,agent=? WHERE id=?').bind(at,actor,agent,message.id),
    db.prepare(`UPDATE pane_place_mail SET status='skipped',at=?1,why=(SELECT CASE WHEN p.email='' THEN 'This person was erased.' WHEN p.event!=?2 THEN 'Moved to another event since.' WHEN p.state!='${needs[message.who]}' THEN 'Not in this group any more: the state is '||p.state||'.' WHEN p.state='offered' THEN 'The offer has run out.' WHEN p.state IN ('cancelled','released','lapsed') THEN 'On the list again, or the place ended more than ${endedDays} days ago and no money is left to settle.' ELSE 'Has nothing ${message.who==='late'?'overdue':'left'} to pay any more.' END FROM pane_places p WHERE p.id=pane_place_mail.place)
     WHERE ${mine} AND ${current(message.who)}=0 RETURNING place`).bind(at,event.id,message.id,ids,event.version),
    db.prepare(`UPDATE pane_place_mail SET status='sending',at=?1,why=NULL,earlier_address=0 WHERE ${mine} AND ${current(message.who)}=1 AND ${settled} RETURNING id,place`).bind(at,event.id,message.id,ids,event.version,...(known===null?[]:[known])),
    db.prepare('SELECT id,offer_until FROM pane_places WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
    // Nothing is marked for any other group.
    wholeOffers(db,message.id,message.who==='offered'?ids:'[]',at),
    db.prepare('SELECT * FROM pane_places WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
    paymentsOf(db,'x.place IN (SELECT value FROM json_each(?))',ids)])
  const [,skipped,taken,offers,,people,owed]=answers.slice(checks.length),before=new Map((offers.results as Pick<Place,'id'|'offer_until'>[]).map(place=>[place.id,place.offer_until])),mails=new Map((taken.results as {id:string;place:string}[]).map(mail=>[mail.place,mail.id])),payments=owed.results as Payment[]
  const claimed:Claimed[]=(people.results as Place[]).filter(place=>mails.has(place.id)).map(place=>({...place,mail:mails.get(place.id)!}))
  if(!skipped.results.length&&!claimed.length){
   const again=await sendable(db,message.id,Date.now())
   if('refusal' in again){outdated=true;stopped=again.refusal;break}
   // Something else about the event changed, or another call took these people.
   if(again.event.version===event.version)queue=queue.slice(together)
   event=again.event
   continue
  }
  if(claimed.length)left=true
  // Asked after the claim, so that a stop said anywhere since the message was written or approved holds the mail back.
  const asked=await checkStops(env,claimed.filter(person=>person.state!=='place').map(person=>person.email))
  // Asking the mail relay takes a while, and a person can be erased meanwhile.
  const kept=await db.prepare("SELECT id FROM pane_places WHERE id IN (SELECT value FROM json_each(?)) AND email!=''").bind(ids).all<{id:string}>().then(({results})=>new Set(results.map(row=>row.id)),()=>null)
  const stops=kept?asked:'Pane could not read its own list. Nothing was sent. Try again in a few minutes.'
  const sent=await Promise.all(claimed.map(async person=>({person,answer:kept&&!kept.has(person.id)?{status:'skipped' as const,why:'This person was erased.',provider:null,receipt:null}:await deliver(env,sender,message,event,person,payments.filter(payment=>payment.place===person.id),stops)})))
  // These mails have left or failed by now, whatever happened to the access meanwhile.
  if(sent.length)await book.batch(sent.flatMap(({person,answer})=>[book.prepare("UPDATE pane_place_mail SET status=?1,why=?2,provider=?3,receipt=(SELECT CASE WHEN email!='' THEN ?4 END FROM pane_places WHERE id=place),at=?5 WHERE id=?6 AND status='sending'")
   .bind(answer.status,answer.why,answer.provider,answer.receipt,answer.status==='prepared'?null:Date.now(),person.mail),
   // The token changes with a corrected address: then this mail told somebody else.
   ...(message.who==='offered'&&answer.status==='accepted'?[book.prepare("UPDATE pane_places SET offer_told=COALESCE(offer_told,?) WHERE id=? AND token=? AND state='offered'").bind(Date.now(),person.id,person.token)]:[]),
   // Nothing left, so nobody heard of the offer and it gets no more time.
   ...(message.who==='offered'&&['refused','skipped','prepared'].includes(answer.status)?[book.prepare("UPDATE pane_places SET offer_until=? WHERE id=? AND token=? AND state='offered' AND offer_told IS NULL AND offer_until=?").bind(before.get(person.id)!,person.id,person.token,person.offer_until)]:[])]))
  const busy=sent.filter(({answer})=>answer.status==='prepared').map(({person})=>person.id)
  queue=[...busy,...queue.slice(together)]
  // A service that takes some of each round is slow and not full.
  if(sent.some(({answer})=>answer.status==='accepted'))waits=0
  if(typeof stops==='string')stopped=stops
  else if(busy.length){
   if(waits===pause.length)stopped='The mail service takes no more for now. Go on in a few minutes.'
   else await new Promise(resolve=>setTimeout(resolve,pause[waits++]))
  }
  // One lost answer stops nobody. A service that takes nothing twice in a row would lose the whole list.
  if(sent.length&&!busy.length)without=sent.some(({answer})=>['accepted','skipped'].includes(answer.status))?0:without+1
  if(without===2&&queue.length)stopped='The mail service took none of the last mails, so Pane stopped before more were lost.'
 }catch(error){
  // Mails have left, so this is no refusal: the answer names them and what stopped the rest.
  if(!left)throw error
  // Pause, Stop, withdrawal or a lost role.
  closed=/CHECK constraint failed: valid=1/.test(String(error))
  stopped=closed?'Access ended or was paused while the message was going out.'+(ready.sets?' The joining link is set.':''):'Pane’s own records could not be read or written for a moment.'
 }
 const told=await Promise.all([readMessages(book,event.id,message.id),newSince(book,message,event,Date.now())]).catch(()=>null)
 if(!told)throw new ResultUnread((ready.sets?'The joining link is set. ':'')+'Mails of this message went out or were about to, and the result for each person cannot be read right now. Read it with pane.places.messages.')
 const [found,joined]=told,people=found!.messages[0].people!
 // Whoever was left out has the moment of it. Whoever has none is still to be tried, by this call or another.
 const untried=people.filter(person=>person.result==='not tried'),unsettled=untried.filter(person=>person.earlierAnswer).length,rest=untried.filter(person=>!person.at&&!person.earlierAnswer).length,gone=untried.filter(person=>person.at)
 return {id:message.id,event:event.id,subject:found!.messages[0].subject,...(message.facts.sets&&event.joining_link===message.facts.link?{joiningLinkSet:message.facts.link}:{}),total:people.length,...tally(people),
  ...(stopped?{stopped}:{}),changedSincePrepared:{notWrittenTo:gone.map(({id,name,why})=>({id,name,why})),joinedSince:joined},people,
  next:[...(unsettled?[`${unsettled} ${unsettled===1?'person':'people'} got nothing, because nobody knows whether an answer to their inquiry went out: earlierAnswer in people marks them. ${thenGoOn}`]:[]),...(closed?['Stop and tell the owner how far this message got. After the owner gives access again, the same id goes on with the people not tried.']:outdated?['Prepare the message again for the people not tried, with their ids in people.']:rest?[`${rest} not tried yet. Call pane.places.send_message again with the same id and a new idempotency_key: nobody gets it twice.`]:[]),
   ...(people.some(person=>person.result==='unknown')?['Nobody knows whether the unknown ones went out. Pane does not send them again. Ask the person or look at the mail service before you write the same to them once more. A message that says something new can go to them.']:[]),
   ...(people.some(person=>person.result==='refused')?[people.some(person=>person.why===maybeOptedOut||person.why===optedOutWhy)?'Read why for each refused person. Whoever opted out of the company’s mail, or may have, gets no copy from another mail tool either: somebody at the company can phone them. Where the cause is not known, check the address too.':'Check the address of each refused person, or reach them another way.']:[]),
   ...(people.some(person=>person.messageKey)?[notYetSent]:[]),
   ...(joined.length?['joinedSince are in this group now and got nothing. '+(message.chosen?'You chose the people of this message yourself: if it is for these too, prepare it':'Prepare the message')+' for them with their ids in people.']:[]),
   'Read this again with pane.places.messages.'].join(' ')}
}
