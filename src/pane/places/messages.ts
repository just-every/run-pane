import type {Bindings} from '../../auth.server'
import {mailOn} from '../followups'
import {businessFooter,notYetSent,throughBusiness} from '../company-mail'
import {hour,httpsLink,line,only,type PaneEvent,type Payment,type Place,type PlaceState} from './model'
import {late,linkWait,linkWaitWords,owed,owes,paymentsOf} from './money'
import {promised,reachable,readEvent} from './queue'
import {answerFirst,thenGoOn,unsettledAnswers} from '../inquiry-replies'
import {askRelay,stopsOf,stopWhy} from '../stops/stops'
import {aboutPlace,added,audiences,changedFacts,checkedText,endedDays,factsOf,groupWords,hasLeft,letter,linkFor,withoutLink,type EventFacts,type Who} from './message-text'

type Input=Record<string,unknown>
/** Mail cannot leave this installation. Said before anybody writes a text. */
export class MailOff extends Error{}
export type MailState={state:'on';from:string;note:string}|{state:'off'|'suppressed';note:string}
export function placeMail(env:Bindings,permitted=true):MailState{
 if(mailOn(env))return {state:'on',from:env.MAIL_FROM!.trim(),note:permitted?'Pane can write to the people on a list with pane.places.prepare_message. Answers go to this address.'
  :'Pane can write to the people on a list and keep the result for each person, but you do not have the permission for it yet: pane:places.message. You can ask for it. Tell the owner: “Please give me the permission pane:places.message for Pane in your Business, where you connected me, so that I can write to the people on a list from Pane.” If you came with a key the owner made in Pane under Your own agent, that key only looks: ask for a new one there that looks and works. Once you have it, tools/list shows pane.places.prepare_message and pane.places.send_message. Until then read pane.places.recipients and use the company’s own mail tool.'}
 if(env.RER_DEMO==='1'||env.AUTH_LOCAL==='true')return {state:'suppressed',note:'This is a demo or local installation. A message can be tried, but no mail leaves it.'}
 return {state:'off',note:'Mail is not set up here, so Pane can write to nobody. Read pane.places.recipients and send with the company’s own mail tool, or ask the owner to set up mail for this installation.'}
}

/** At most this many people in one message, so that one call can write to all of them. */
export const most=500
type Listed={place:Place&{reachable:number};payments:Payment[]}
export type Message={id:string;event:string;who:Who;chosen:number;subject:string;body:string;facts:EventFacts;written_at:number;written_with:string;started_at:number|null;actor:string|null;agent:string|null;own:number}
export type MailStatus='prepared'|'sending'|'accepted'|'refused'|'unknown'|'skipped'
type Mail={id:string;provider:string|null;message:string;place:string;name:string;email:string;status:MailStatus;why:string|null;receipt:string|null;at:number|null;earlier_address:number}

/** The same rule as `still` in message-send.ts, which decides again with each claim. */
export const canReach=reachable(endedDays*24*hour)
export const belongs=(who:Who,event:PaneEvent,{place,payments}:Listed,now:number)=>!!place.email&&(hasLeft(who)?place.state===who&&!!place.reachable:who==='owing'?owed(event,place,payments)>0:who==='late'?owes(event,place)&&payments.some(payment=>late(payment,now)):place.state===who&&(who!=='offered'||place.offer_until!>now))
async function listed(db:D1Database,event:string,now:number):Promise<Listed[]>{
 const [places,payments]=await db.batch([db.prepare(`SELECT p.*,${canReach} AS reachable FROM pane_places p WHERE p.event=?2 ORDER BY p.position,p.id`).bind(now,event),paymentsOf(db,'x.place IN (SELECT id FROM pane_places WHERE event=?)',event)])
 const by=new Map<string,Payment[]>()
 for(const payment of payments.results as Payment[])by.set(payment.place,[...by.get(payment.place)??[],payment])
 return (places.results as Listed['place'][]).map(place=>({place,payments:by.get(place.id)??[]}))
}
const named=({place}:Listed)=>({id:place.id,name:place.name,email:place.email})
const ours='(EXISTS(SELECT 1 FROM pane_api_tokens WHERE id=m.written_with) OR EXISTS(SELECT 1 FROM oa_sessions WHERE id=m.written_with))',own=ours+' AS own'
/** Mail that left, or may have left, for the address the person `x.place` has now. */
const wentOut=`x.earlier_address=0 AND (x.status NOT IN ('prepared','skipped') OR x.status='prepared' AND NOT (SELECT ${ours} FROM pane_place_messages m WHERE m.id=x.message))`
export const mailTo=async(db:D1Database,place:string)=>(await db.prepare(`SELECT m.id,m.subject,x.status,x.at FROM pane_place_mail x JOIN pane_place_messages m ON m.id=x.message WHERE x.place=? AND ${wentOut} ORDER BY m.written_at,x.id`).bind(place).all<{id:string;subject:string;status:MailStatus;at:number|null}>())
 .results.map(({id,subject,status,at})=>({message:id,subject,result:status==='prepared'?'unknown':results[status],...(at?{at:new Date(at).toISOString()}:{})}))
/** With a corrected address: what went out before was for the old one. The new token proves that the correction was made. */
export const leaveBehind=(db:D1Database,place:string,token:string)=>db.prepare(`UPDATE pane_place_mail AS x SET earlier_address=1 WHERE x.place=?1 AND ${wentOut} AND EXISTS(SELECT 1 FROM pane_places WHERE id=?1 AND token=?2)`).bind(place,token)
const stored=(row:Record<string,unknown>)=>{const facts=JSON.parse(String(row.facts)) as EventFacts;return {...row,facts,who:facts.who??row.who} as Message}
export async function readMessage(db:D1Database,id:unknown):Promise<Message|null>{
 const row=typeof id==='string'&&id?await db.prepare(`SELECT m.*,${own} FROM pane_place_messages m WHERE m.id=?`).bind(id).first():null
 return row?stored(row):null
}
/** People who belong to the message's group now and were not on it when it was written. Where the writer chose
 * the people, the others were left out on purpose, so only who came to that state since is named. */
export async function newSince(db:D1Database,message:Message,event:PaneEvent,now:number){
 const [mails,came]=await db.batch([db.prepare('SELECT place FROM pane_place_mail WHERE message=?').bind(message.id),
  db.prepare("SELECT DISTINCT place FROM pane_place_history WHERE event=? AND at>? AND what IN (?,'moved')").bind(event.id,message.written_at,['owing','late'].includes(message.who)?'place':message.who)])
 const ids=(rows:D1Result)=>new Set((rows.results as {place:string}[]).map(row=>row.place)),known=ids(mails),since=ids(came)
 const joined=(await listed(db,event.id,now)).filter(({place})=>!known.has(place.id)&&(!message.chosen||since.has(place.id))).filter(item=>belongs(message.who,event,item,now)).map(named)
 const stopped=aboutPlace(message.who)?new Map():await stopsOf(db,joined.map(person=>person.email))
 return joined.filter(person=>!stopped.has(person.email))
}

/** Writes the message down for exactly these people and sends nothing. */
export async function prepareMessage(env:Bindings,input:Input,now:number,id:string,writtenWith:string,checks:D1PreparedStatement[]){
 only(input,['event','who','people','subject','text','setJoiningLink'])
 const db=env.DB,mail=placeMail(env),who=input.who as Who
 if(mail.state==='off')throw new MailOff(mail.note)
 if(!audiences.includes(who))throw Error('who is one of '+audiences.join(', ')+'.')
 const event=await readEvent(db,input.event)
 if(!event)return null
 const subject=line(input.subject,'subject'),raw=typeof input.text==='string'?input.text.replace(/\r\n?/g,'\n').trim():''
 if(!raw||raw.length>10000||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(raw))throw Error('text needs plain text, up to 10,000 characters.')
 const facts:EventFacts={...factsOf(event,now),...(hasLeft(who)?{who}:{})}
 if(input.setJoiningLink!==undefined){
  const link=httpsLink(input.setJoiningLink,'setJoiningLink')
  if(who!=='place')throw Error('setJoiningLink goes with who place, because only people with a place get the link. For anybody else use pane.places.set_link.')
  if(facts.over||facts.state==='cancelled')throw Error(`This event is ${facts.over?'over':'cancelled'}, so it takes no new joining link.`)
  if(link!==facts.link)Object.assign(facts,{link,sets:{from:facts.link}})
 }
 const body=checkedText(subject,raw,who,facts)
 const all=await listed(db,event.id,now),group=all.filter(item=>belongs(who,event,item,now)),chosen=pick(input.people,all,group,who),asked=chosen??group
 if(!asked.length)throw Error(`Nobody on this list ${groupWords[who]}${hasLeft(who)?`, with an end in the last ${endedDays} days or money still to settle`:''}, so there is nobody to write to.`)
 const addresses=aboutPlace(who)?[]:asked.map(({place})=>place.email)
 // Nothing leaves here, so its problem holds nobody back yet: sending asks it again for each person.
 await askRelay(env,addresses)
 const stops=await stopsOf(db,addresses),people=asked.filter(({place})=>!stops.has(place.email))
 const saidStop=asked.flatMap(({place})=>{const stop=stops.get(place.email);return stop?[{id:place.id,name:place.name,why:stopWhy(stop)}]:[]})
 if(saidStop.length&&(chosen||!people.length))throw Error((chosen?'Leave out of people whoever said stop. ':'Everybody in this group said stop. ')+saidStop.slice(0,5).map(({id,why})=>`${id}: ${why}`).join(' ')+(saidStop.length>5?` And ${saidStop.length-5} more.`:''))
 if(people.length>most)throw Error(`One message goes to at most ${most} people and this group has ${people.length}. Write to them in parts: name the ids in people.`)
 const places=JSON.stringify(people.map(({place})=>place.id)),before=await readMessage(db,id)
 if(before){
  // A repeated key finds the message it wrote. It never previews one text and keeps another.
  const kept=(await db.prepare('SELECT place FROM pane_place_mail WHERE message=?').bind(id).all<{place:string}>()).results.map(row=>row.place)
  if(before.event!==event.id||before.who!==who||before.subject!==subject||before.body!==body||changedFacts(before.facts,facts).length||[...kept].sort().join()!==people.map(({place})=>place.id).sort().join())
   throw Error('This idempotency key already wrote another message. Write this one with a new key.')
 }
 const results=await db.batch([...checks,
  db.prepare(`INSERT OR IGNORE INTO pane_place_messages(id,event,who,chosen,subject,body,facts,written_at,written_with) VALUES(?,?,?,?,?,?,?,?,?)`)
   // The column takes the five groups of 0061. Any other one stands in facts, and every reader takes it from there.
   .bind(id,event.id,facts.who?'place':who,chosen?1:0,subject,body,JSON.stringify(facts),now,writtenWith),
  db.prepare(`INSERT OR IGNORE INTO pane_place_mail(id,message,place,status) SELECT ?1||'-'||j.key,?1,j.value,'prepared' FROM json_each(?2) j`).bind(id,places),
  // The same words once more are often a repeat by mistake. The writer decides, so it is said and not refused.
  db.prepare(`SELECT m.id,m.started_at,SUM(x.status='accepted') AS accepted,SUM(x.status IN ('sending','unknown')) AS unknown FROM pane_place_messages m JOIN pane_place_mail x ON x.message=m.id
   WHERE m.event=? AND m.id!=? AND m.started_at IS NOT NULL AND m.subject=? AND m.body=? AND x.earlier_address=0 AND x.place IN (SELECT value FROM json_each(?)) GROUP BY m.id HAVING accepted+unknown>0 ORDER BY m.started_at DESC LIMIT 1`)
   .bind(event.id,id,subject,body,places)])
 const same=results.at(-1)!.results[0] as {id:string;started_at:number;accepted:number;unknown:number}|undefined
 // An offer that nobody was told of gets its whole time with the mail, so the sample says that time.
 const show=({place,payments}:Listed)=>{const {to,subject:line,text}=letter({subject,body,who},facts,event,who==='offered'?{...place,offer_until:promised(place,event,now)}:place,payments,new URL(env.AUTH_ORIGIN).origin,now);return {to,subject:line,text}}
 const waits=linkFor(facts,who)?people.flatMap(item=>{const wait=linkWait(event,item.payments);return wait?[{item,wait}]:[]}):[],other=waits.length&&waits.length<people.length?people.find(item=>waits.some(wait=>wait.item===item)!==waits.some(wait=>wait.item===people[0])):undefined
 const left=new Set(people.map(({place})=>place.id)),others:Partial<Record<PlaceState,number>>={}
 for(const {place} of all)if(!left.has(place.id))others[place.state]=(others[place.state]??0)+1
 const lost=await unsettledAnswers(db,people.map(({place})=>place.email)),unsettled=people.flatMap(({place})=>{const [answer]=lost.get(place.email)??[];return answer?[{id:place.id,name:place.name,why:answerFirst(answer)}]:[]})
 const earlier=hasLeft(who)&&!chosen?all.filter(({place})=>place.state===who&&place.email&&!place.reachable):[]
 return {id,state:'prepared',event:{id:event.id,title:event.title},who,total:people.length,recipients:people.map(named),notIncluded:others,
  ...(saidStop.length?{saidStop}:{}),...(unsettled.length?{earlierAnswerUnknown:unsettled}:{}),
  ...(earlier.length?{leftOut:{people:earlier.map(({place})=>({id:place.id,name:place.name})),why:endedWhy}}:{}),
  ...(facts.sets?{setsJoiningLink:{now:facts.sets.from,to:facts.link,note:'Not set yet, and nobody sees it. pane.places.send_message sets it first and then sends this mail, with one approval for both. If it cannot be set, nothing is sent.'+(others.place?` ${others.place} more with a place see it on their own page and get no mail.`:'')}}:{}),
  sample:show(people[0]),...(waits.length?{withoutJoiningLink:waits.map(({item,wait})=>({id:item.place.id,name:item.place.name,why:linkWaitWords[wait]})),...(other?{otherSample:show(other)}:{})}:{}),added:added(body,facts,who),...(who==='place'&&!linkFor(facts,who)?{joiningLink:'Not in this mail: '+(event.joining_link?'the event is over or cancelled.':'none is set.')}:{}),mail:mail.state==='on'?{state:mail.state,from:mail.from,...(throughBusiness(env)?{footer:businessFooter}:{})}:mail,
  ...(same?{alreadySent:{message:same.id,startedAt:new Date(same.started_at).toISOString(),accepted:same.accepted,unknown:same.unknown,note:'The same words went to people in this group before, or may have where the result is unknown. Send this one only if they should get it again.'}}:{}),
  next:'Nothing is sent yet. Read recipients and sample. If both are right, call pane.places.send_message with this id. To change anything, prepare it again: this one then stays unsent.'+(unsettled.length?` earlierAnswerUnknown names who is held back until then. ${thenGoOn}`:'')}
}
const endedWhy=`On the list again under a later entry, or the place ended more than ${endedDays} days ago and no money is left to settle.`
function pick(ids:unknown,all:Listed[],group:Listed[],who:Who){
 if(ids===undefined)return null
 if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'))throw Error('people needs a list of person ids from pane.places.list. Leave it out to write to the whole group.')
 for(const id of ids)if(!group.some(({place})=>place.id===id)){
  const known=all.find(({place})=>place.id===id)
  // The name is what a stranger typed, and an agent reads a refusal as Pane's own words. So it says the id.
  if(hasLeft(who)&&known?.place.state===who)throw Error(known.place.email?`${id} is not in the group ${who}. ${endedWhy}`:'This person was erased.')
  throw Error(known?`${id} is not in the group ${who}: the state is ${known.place.state}.`:`${id} is not on the list of this event.`)
 }
 return group.filter(({place})=>ids.includes(place.id))
}

const askFirst='Ask this person, or look at the mail service, before you write the same to them again, from Pane or by hand. They may have it already.'
const results:Record<MailStatus,string>={prepared:'not tried',skipped:'not tried',sending:'unknown',unknown:'unknown',accepted:'accepted',refused:'refused'}
/** `answer`: one to this person's inquiry that nobody knows the outcome of now. It holds back only what has not been tried. */
function outcome(message:Message,mail:Mail,answer?:{created_at:string}):Outcome{
 // Whether a message from a backup went out after that backup was made cannot be known here.
 const lost=mail.status==='prepared'&&!message.own
 if(answer&&mail.status==='prepared'&&!lost&&!mail.earlier_address)return {id:mail.place,name:mail.name,email:mail.email,result:results.prepared,earlierAnswer:'unknown',why:answerFirst(answer),next:thenGoOn}
 const why=lost?'This message came back from a backup. It may have been sent after the backup was made.':mail.status==='sending'?'No answer is recorded. It is being sent right now, or the sending was cut off. Pane never sends it again.':mail.why??(mail.status==='prepared'&&!message.started_at?'The message has not been sent.':null)
 const result=lost?'unknown':results[mail.status]
 if(mail.earlier_address)return {id:mail.place,name:mail.name,email:null,result,why:'This was for an earlier email address of this person, which has been corrected since.'+(why?' '+why:''),...(mail.at?{at:new Date(mail.at).toISOString()}:{})}
 return {id:mail.place,name:mail.name,email:mail.email,result,...(why?{why}:{}),...(result==='unknown'?{next:askFirst}:{}),...(mail.at?{at:new Date(mail.at).toISOString()}:{}),...(mail.receipt?{receipt:mail.receipt}:{}),
  // The delivery id of message-send.ts, which the Business keeps with the mail.
  ...(mail.provider==='rer'&&['accepted','unknown'].includes(result)?{messageKey:'pane-place-mail:'+mail.id}:{})}
}
export type Outcome={id:string;name:string;email:string|null;result:string;earlierAnswer?:'unknown';why?:string;next?:string;at?:string;receipt?:string;messageKey?:string}
export const tally=(people:Outcome[])=>{const count=(result:string)=>people.filter(person=>person.result===result).length;return {accepted:count('accepted'),refused:count('refused'),unknown:count('unknown'),notTried:count('not tried')}}

/** Every message about an event with what became of it, the latest first. One message by id names everybody on it. */
export async function readMessages(db:D1Database,event:string,id?:string,everybody=!!id){
 if(!await readEvent(db,event))return null
 const [found,mails]=await db.batch([
  db.prepare(`SELECT m.*,${own},COALESCE(t.name,o.display_name) AS sender FROM pane_place_messages m LEFT JOIN oa_operators o ON o.id=m.actor LEFT JOIN pane_api_tokens t ON t.id=m.agent
   WHERE m.event=?1 AND (?2='' OR m.id=?2) ORDER BY m.written_at DESC,m.id LIMIT 51`).bind(event,id??''),
  db.prepare(`SELECT x.*,p.name,p.email FROM pane_place_mail x JOIN pane_places p ON p.id=x.place JOIN pane_place_messages m ON m.id=x.message
   WHERE m.id IN (SELECT id FROM pane_place_messages WHERE event=?1 AND (?2='' OR id=?2) ORDER BY written_at DESC,id LIMIT 50) ORDER BY p.position,p.id`).bind(event,id??'')])
 if(id&&!found.results.length)return null
 // Read now and not kept with the mail, so what somebody settled since holds nobody back here either.
 const by=new Map<string,Mail[]>(),answers=await unsettledAnswers(db,(mails.results as Mail[]).filter(mail=>mail.status==='prepared'&&mail.email).map(mail=>mail.email))
 for(const mail of mails.results as Mail[]){const list=by.get(mail.message);if(list)list.push(mail);else by.set(mail.message,[mail])}
 let waits=false
 return {messages:(found.results.slice(0,50) as Record<string,unknown>[]).map(row=>{
  const message=stored(row),mails=by.get(message.id)??[],people=mails.map(mail=>outcome(message,mail,answers.get(mail.email)?.[0])),pick=(test:(mail:Mail)=>unknown)=>mails.filter(test).map(({place,name})=>({id:place,name})),bare=pick(mail=>!mail.earlier_address&&mail.why?.includes(withoutLink)),old=pick(mail=>mail.earlier_address),rest=people.filter(person=>person.result!=='accepted')
  waits||=people.some(person=>person.earlierAnswer)
  return {id:message.id,state:message.started_at?'sent or tried':!message.own&&people.some(person=>person.result==='unknown')?'from a backup':'prepared, not sent',who:message.who,chosen:!!message.chosen,subject:message.subject,text:message.body,joiningLink:linkFor(message.facts,message.who),...(message.facts.sets?{setsJoiningLink:message.started_at?'set with this message':'not set'}:{}),preparedAt:new Date(message.written_at).toISOString(),
   ...(message.started_at?{startedAt:new Date(message.started_at).toISOString(),by:row.sender??'Former person'}:{}),total:people.length,...tally(people),
   ...(bare.length?{withoutJoiningLink:bare}:{}),...(old.length?{forEarlierAddress:old}:{}),
   // An unsent message has no result to look into, so only its size is said.
   ...((everybody?{people}:message.started_at||!message.own?{notAccepted:rest}:{}) as {people?:Outcome[];notAccepted?:Outcome[]})}
 }),...(found.results.length>50?{more:'Only the latest 50 messages are here. Read an earlier one by its id.'}:{}),
 meaning:'accepted: the mail service took it, which proves neither that it was sent nor that it was read. refused: it did not take it. unknown: nobody knows whether it went out, and Pane never sends it again by itself: ask before you write the same to that person again. not tried: nothing left for this person.'+(waits?' earlierAnswer unknown: nobody knows whether an answer to their inquiry went out, so this message waits for them until somebody settles that.':'')+((mails.results as Mail[]).some(mail=>mail.provider==='rer'&&['accepted','unknown'].includes(mail.status))?' '+notYetSent:'')}
}
