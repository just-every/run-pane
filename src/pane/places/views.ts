import type {Site} from '../model'
import {csv} from '../submission-export'
import {localAt} from '../schedule-time'
import {pagePath} from '../pages'
import {pageExists} from './change'
import {hour,storedEvent,type PaneEvent,type Payment,type Place} from './model'
import {amount,late,linkOnRecord,linkWait,linkWaitWords,open,owed,owes,payAddress,paymentState,paymentsOf} from './money'
import {readEvent,unanswered,undecided} from './queue'
import {aboutPlace,type Who} from './message-text'
import {answerFirst,unsettledAnswers} from '../inquiry-replies'
import {stopsOf,stopWhy} from '../stops/stops'

const iso=(at:number|null)=>at===null?null:new Date(at).toISOString()
const local=(at:number,event:PaneEvent)=>localAt(at,event.zone)+' '+event.zone
export type Provider={name:'Stripe';connectedAt:string;lastEventAt:string|null}|null
export async function provider(db:D1Database):Promise<Provider>{
 const row=await db.prepare('SELECT connected_at,last_event_at FROM pane_payment_provider WHERE id=1').first<{connected_at:number;last_event_at:number|null}>()
 return row?{name:'Stripe',connectedAt:iso(row.connected_at)!,lastEventAt:iso(row.last_event_at)}:null
}

/** A signed event that could be this person’s payment but proves nothing by itself. */
type Hint={place:string;at:number;what:string;detail:string}
type Person={place:Place;payments:Payment[];hints:Hint[]
 /** What became of the mail about the offer that stands now. Undefined when there was none. */
 told?:string}
async function people(db:D1Database,event:string):Promise<Person[]>{
 const [places,payments,hints,told]=await db.batch([db.prepare('SELECT * FROM pane_places WHERE event=? ORDER BY position,id').bind(event),paymentsOf(db,'x.place IN (SELECT id FROM pane_places WHERE event=?)',event),
  db.prepare(`SELECT h.place,h.at,h.what,h.detail FROM pane_place_history h JOIN pane_places p ON p.id=h.place WHERE p.event=? AND h.what IN ('payment without reference','${undecided.join("','")}') AND ${unanswered} ORDER BY h.sequence`).bind(event),
  db.prepare(`SELECT x.place,MIN(x.status) AS status FROM pane_place_mail x JOIN pane_place_messages m ON m.id=x.message JOIN pane_places p ON p.id=x.place
   WHERE p.event=? AND p.state='offered' AND m.who='offered' AND x.earlier_address=0 AND x.status IN ('accepted','sending','unknown') AND x.at>=p.changed_at GROUP BY x.place`).bind(event)])
 const by=new Map((places.results as Place[]).map(place=>[place.id,{place,payments:[],hints:[]} as Person]))
 for(const payment of payments.results as Payment[])by.get(payment.place)!.payments.push(payment)
 for(const hint of hints.results as Hint[])by.get(hint.place)!.hints.push(hint)
 for(const {place,status} of told.results as {place:string;status:string}[])by.get(place)!.told=status
 return [...by.values()]
}
const sum=(list:Payment[],field:'received'|'refunded')=>list.reduce((total,payment)=>total+payment[field],0)

export const paymentView=(event:PaneEvent,place:Place,payment:Payment,now:number)=>({id:payment.id,label:payment.label,cents:payment.cents,currency:payment.currency,state:paymentState(payment),
 received:payment.received,...(payment.refunded?{refunded:payment.refunded}:{}),owed:owes(event,place)?open(payment):0,due:local(payment.due_at,event),late:owes(event,place)&&late(payment,now),ifLate:payment.if_late})
/** Said only where the company chose the first payment. Everywhere else everybody with a place has the link. */
const linkView=(event:PaneEvent,place:Place,payments:Payment[],now:number)=>{
 if(event.link_when!=='first_payment'||place.state!=='place'||event.state==='cancelled'||event.ends_at<=now)return {}
 const wait=linkWait(event,payments)
 return {joiningLink:wait?'not shown: '+linkWaitWords[wait]:event.joining_link?'shown':'shows once it is set'}
}
function personView(event:PaneEvent,{place,payments,told}:Person,now:number,line?:number){
 return {id:place.id,version:place.version,name:place.name,email:place.email,state:place.state,...(line?{line}:{}),...linkView(event,place,payments,now),...(place.state==='offered'?{offerUntil:local(place.offer_until!,event),offerTold:place.offer_told?iso(place.offer_told)!:told==='accepted'?'yes':'not known'}:{}),
  ...(place.reason?{reason:place.reason}:{}),since:iso(place.changed_at),askedAt:iso(place.created_at),attended:place.attended===null?'unknown':place.attended?'yes':'no',
  answers:JSON.parse(place.answers),owed:owed(event,place,payments),payments:payments.map(payment=>paymentView(event,place,payment,now))}
}

const wholeTime=(event:Pick<PaneEvent,'offer_hours'>)=>`Their whole ${event.offer_hours} hours start when Pane’s mail goes out or they first open their page, and end at the start of the event at the latest. If neither happens, the offer runs out at the time above.`
/** What needs somebody, in plain words with what can be done. Only what the records show. */
function attention(event:PaneEvent,list:Person[],site:Site|undefined,now:number){
 const items:{place?:string;name?:string;what:string;next:string}[]=[],over=event.ends_at<=now
 if(!over&&event.state==='open'&&!pageExists(site,event.page))items.push({what:'The page this event stands on is not public, so nobody can take a place.',next:'Publish the page, or put the event on a page that is live.'})
 for(const {place,payments,hints,told} of list){
  const say=(what:string,next:string)=>items.push({place:place.id,name:place.name,what,next}),kept=sum(payments,'received')-sum(payments,'refunded'),money=(cents:number)=>amount(cents,payments[0]?.currency??event.currency)
  if(event.state==='cancelled'){
   if(place.state==='place'||place.state==='offered'||place.state==='waiting')say('Is on the list of a cancelled event.','Tell this person, and move or cancel the place.')
   if(kept>0&&place.state==='place')say(`${money(kept)} was received for a cancelled event.`,'Refund it at the payment provider and record the refund, or move the person to another date.')
  }
  if(!owes(event,place)&&place.state!=='place'&&kept>0)say(`${money(kept)} was received, but this person has no place (${place.state}).`,place.email?`Refund it at the payment provider and record the refund, or restore the place if one is free. Tell this person with pane.places.prepare_message and who ${place.state}.`:'This person was erased, so find the payment at the payment provider by amount and date. Refund it there and record the refund.')
  if(place.state==='offered'&&!place.offer_told&&told!=='accepted')say(`Is offered a place until ${local(place.offer_until!,event)}.`,told?'Pane wrote to this person, and nobody knows whether the mail went out. Ask them, or look at the mail service.'
   :`Pane has told this person nothing. Write to them with pane.places.prepare_message and who offered, or send them the private page address from pane.places.recipients, unless you already did. ${wholeTime(event)}`)
  // 0 is written when an offer runs out unheard. Offers from before Pane kept this say nothing.
  if(place.state==='lapsed'&&place.offer_told===0&&place.email&&event.state!=='cancelled'&&event.starts_at>now&&!list.some(other=>other.place.email.toLowerCase()===place.email.toLowerCase()&&['place','waiting','offered'].includes(other.place.state)))
   say('Was offered a place, and the offer ran out before Pane knew that anybody told this person.','Ask them. Then give a free place with restore, or put them on the waiting list again with pane.places.add.')
  const waits=new Set<string>()
  for(const {at,what,detail} of hints){
   const seen=JSON.parse(detail) as {cents:number;currency:string;reference?:string;payment?:string;through?:string|null},own=payments.find(payment=>payment.id===seen.payment)
   // Where nothing is owed any more, or the place is gone, money that Pane did not count still needs somebody for a while.
   if(own&&place.state!=='place'||!payments.some(payment=>open(payment)>0))if(!(own&&seen.reference&&at>now-30*24*hour))continue
   if(own&&seen.reference)waits.add(own.id)
   const rest=own&&place.state==='place'&&own.if_late==='release'?open(own)-seen.cents:0
   // Erasure removes the reference and leaves the amount.
   say(`Stripe reported a ${what}: ${amount(seen.cents,seen.currency)}${seen.reference?', '+seen.reference:''}.${own?` ${own.label}: ${money(own.cents)} was asked, and ${money(open(own))} is still to come.${seen.through===undefined?'':` It was paid through ${seen.through??'no payment link'}. On record is ${linkOnRecord(own.link,event.payments)??own.link??'no payment link'}.`}`:''}`,
    !seen.reference?'Find it in Stripe by amount and date.':own&&place.state!=='place'?`Look at both in Stripe. This person has no place any more (${place.state}). If this money was for it, record it with that reference and refund it, or restore the place.`
     :own?`Look at both in Stripe. Record it with that reference only if this money is for this place. ${rest>0&&seen.currency===own.currency?`That leaves ${money(rest)} open, and the company releases places for this, so first set a new due time or waive the payment. `:''}If it is not, give the payment a new due time or release the place.`:'Look at it in Stripe. If it is this person’s, record it with that reference.')
  }
  for(const payment of payments){
   if(payment.received-payment.refunded>payment.cents)say(`${payment.label}: ${money(payment.received)} was received and ${money(payment.cents)} was asked.`,'Check for a double payment at the provider.')
   if(place.state==='place'&&payment.refunded)say(`${payment.label}: ${money(payment.refunded)} was refunded, and the person still has a place.`,'Decide whether to release the place.')
   if(owes(event,place)&&late(payment,now))say(`${payment.label}: ${money(open(payment))} was due ${local(payment.due_at,event)} and is not confirmed.`,
    payment.if_late==='ask'?'Look for the payment. Then record it, set a new due time, waive it or release the place.':payment.if_late==='keep'?'The company keeps the place. Remind the person or look for the payment.':waits.has(payment.id)?'The company releases places for this. Pane does not do it by itself while the money that Stripe reported waits for a decision. Record it, set a new due time, or release the place.':'The company releases places for this. The event has started, so Pane no longer does it by itself.')
  }
 }
 return items
}

const eventView=(event:PaneEvent,site:Site|undefined,now:number)=>({id:event.id,version:event.version,title:event.title,page:event.page,address:site?pagePath(site,event.page)+'?place='+event.id:null,pageLive:pageExists(site,event.page),
 // state is how the event stands now. stateSet is what the company chose, which a passed closing time does not change.
 state:event.ends_at<=now?'over':event.state==='open'&&event.closes_at<=now?'closed':event.state,stateSet:event.state,zone:event.zone,dates:event.dates,closes:local(event.closes_at,event),currency:event.currency,
 payments:event.payments.map(({dueAt:_,...payment})=>payment),questions:event.questions.map(({label,type,required,options,help})=>({label,type,required,...(options?{options}:{}),...(help?{help}:{})})),offerHours:event.offer_hours,joiningLinkWhen:event.link_when})
function counts(event:PaneEvent,list:Person[],now:number){
 const count=(state:string)=>list.filter(({place})=>place.state===state).length,taken=count('place'),offered=count('offered')
 const all=list.flatMap(({payments})=>payments)
 return {places:event.places,taken,offered,free:event.places-taken-offered,waiting:count('waiting'),cancelled:count('cancelled'),released:count('released'),offerNotTaken:count('lapsed'),
  money:{currency:event.currency,received:sum(all,'received'),refunded:sum(all,'refunded'),owed:list.reduce((total,{place,payments})=>total+owed(event,place,payments),0),
   late:list.reduce((total,{place,payments})=>total+(owes(event,place)?payments.filter(payment=>late(payment,now)).reduce((part,payment)=>part+open(payment),0):0),0)}}
}

export async function listEvents(db:D1Database,site:Site|undefined,query:{id?:string;past?:boolean},now:number){
 // What is still to come first, the soonest on top. Then the past, the latest on top.
 const rows=(await db.prepare("SELECT * FROM pane_events WHERE (?1='' OR id=?1) AND (?1!='' OR ?2=1 OR ends_at>?3) ORDER BY ends_at<=?3,CASE WHEN ends_at>?3 THEN starts_at ELSE -starts_at END,id LIMIT 101").bind(query.id??'',query.past?1:0,now).all()).results.map(storedEvent)
 const events=[]
 for(const event of rows.slice(0,100)){const list=await people(db,event.id);events.push({...eventView(event,site,now),joiningLink:event.joining_link?'set':'not set',...counts(event,list,now),attention:attention(event,list,site,now).length})}
 return {paymentProvider:await provider(db),events,...(rows.length>100?{more:'There are more than 100 events. These are the next ones, then the latest past ones. Read any other by its id.'}:{})}
}
/** Whom a change at this moment offered a place, on whichever event it freed one. */
export async function justOffered(db:D1Database,now:number){
 const rows=(await db.prepare("SELECT p.id,p.event,p.offer_until,e.zone FROM pane_places p JOIN pane_events e ON e.id=p.event WHERE p.state='offered' AND p.changed_at=? ORDER BY p.event,p.position,p.id").bind(now).all<{id:string;event:string;offer_until:number;zone:string}>()).results
 return rows.length?{justOffered:rows.map(row=>({place:row.id,event:row.event,offerUntil:localAt(row.offer_until,row.zone)+' '+row.zone})),
  justOfferedNext:'Pane has told these people nothing. Write to them with pane.places.prepare_message and who offered. Where mail is off, read pane.places.recipients with who offered and send each person their own private page. The whole time of the offer starts when Pane’s mail goes out or the person first opens that page. An offer that nobody hears of runs out at offerUntil.'}:{}
}
export async function listPlaces(db:D1Database,site:Site|undefined,id:string,filter:{state?:string;place?:string},now:number){
 const event=await readEvent(db,id)
 if(!event)return null
 const list=await people(db,id),lines=new Map(list.filter(({place})=>place.state==='waiting').map(({place},index)=>[place.id,index+1]))
 const chosen=list.filter(({place})=>(!filter.state||place.state===filter.state)&&(!filter.place||place.id===filter.place))
 if(filter.place&&!chosen.length)return null
 return {event:eventView(event,site,now),joiningLink:event.joining_link,paymentProvider:await provider(db),...counts(event,list,now),
  attention:attention(event,filter.place?chosen:list,site,now),people:chosen.map(person=>personView(event,person,now,lines.get(person.place.id))),
  ...(filter.place?{history:await history(db,event,filter.place)}:{})}
}
async function history(db:D1Database,event:PaneEvent,place:string){
 const [changes,receipts]=await db.batch([db.prepare(`SELECT h.at,h.what,h.reason,h.detail,h.agent IS NOT NULL AS agent,COALESCE(t.name,o.display_name) AS who FROM pane_place_history h
   LEFT JOIN oa_operators o ON o.id=h.actor LEFT JOIN pane_api_tokens t ON t.id=h.agent WHERE h.place=? ORDER BY h.sequence`).bind(place),
  db.prepare(`SELECT r.id AS receipt,r.payment,r.kind,r.cents,r.reference,r.source,r.at,r.withdrawn_at FROM pane_place_receipts r JOIN pane_place_payments x ON x.id=r.payment WHERE x.place=? ORDER BY r.recorded_at,r.id`).bind(place)])
 return {changes:(changes.results as {at:number;what:string;reason:string|null;detail:string|null;agent:number;who:string|null}[]).map(row=>({at:iso(row.at),what:row.what,by:row.who??'Pane, the visitor or the payment provider',...(row.reason?{reason:row.reason}:{}),...(row.detail?{detail:JSON.parse(row.detail)}:{})})),
  receipts:(receipts.results as {at:number;withdrawn_at:number|null}[]).map(({at,withdrawn_at,...row})=>({...row,at:iso(at),...(withdrawn_at?{withdrawnAt:iso(withdrawn_at)}:{})}))}
}
/** The whole list as a file. Amounts are plain decimals, so a spreadsheet can add them. */
export async function placesCsv(db:D1Database,id:string,now:number){
 const event=await readEvent(db,id)
 if(!event)return null
 const decimal=(cents:number)=>(cents/100).toFixed(2),list=await people(db,id)
 return csv([['Name','Email','State','Offer until','Currency','Agreed','Received','Refunded','Owed','Next due','Late','Attended','Asked at','Last change','Reason',...event.questions.map(field=>field.label)],
  ...list.map(({place,payments})=>{
   const next=owes(event,place)?payments.filter(payment=>open(payment)>0).sort((a,b)=>a.due_at-b.due_at)[0]:undefined,answers=new Map((JSON.parse(place.answers) as {label:string;value:string}[]).map(answer=>[answer.label,answer.value]))
   return [place.name,place.email,place.state,place.offer_until?local(place.offer_until,event):'',payments[0]?.currency??event.currency,decimal(payments.reduce((total,payment)=>total+payment.cents,0)),decimal(sum(payments,'received')),decimal(sum(payments,'refunded')),
    decimal(owed(event,place,payments)),next?local(next.due_at,event):'',owes(event,place)&&payments.some(payment=>late(payment,now))?'yes':'no',place.attended===null?'unknown':place.attended?'yes':'no',iso(place.created_at)!,iso(place.changed_at)!,place.reason??'',...event.questions.map(field=>answers.get(field.label)??'')]
  })])
}

export const groups=['place','waiting','offered','owing','late','cancelled','released','lapsed'] as const
/** Exactly the people one message is for. Pane sends nothing. The joining link goes only with people who have a place.
 * Whoever opens a private page can cancel that place, so its address is only for those who may change places. */
export async function recipients(db:D1Database,origin:string,id:string,who:string,now:number,mayChange:boolean){
 if(!groups.includes(who as typeof groups[number]))throw Error('who is one of '+groups.join(', ')+'.')
 const event=await readEvent(db,id)
 if(!event)return null
 const group=(await people(db,id)).filter(({place,payments})=>place.email&&(who==='owing'?owed(event,place,payments)>0:who==='late'?owes(event,place)&&payments.some(payment=>late(payment,now)):place.state===who))
 // Another mail tool would not know who told the company to stop, so they are named here without an address.
 const stops=aboutPlace(who as Who)?new Map():await stopsOf(db,group.map(({place})=>place.email)),list=group.filter(({place})=>!stops.has(place.email))
 const saidStop=group.flatMap(({place})=>{const stop=stops.get(place.email);return stop?[{name:place.name,why:stopWhy(stop)}]:[]})
 // Nor would it know that an answer to somebody here may have arrived. They stay in the list, because a person may decide to write.
 const answers=await unsettledAnswers(db,list.map(({place})=>place.email)),earlierAnswerUnknown=list.flatMap(({place})=>{const [answer]=answers.get(place.email)??[];return answer?[{name:place.name,email:place.email,why:answerFirst(answer)}]:[]})
 // Where the link waits for the first payment, each row says for itself whether it goes with the mail.
 const paid=who==='place'&&event.link_when==='first_payment'&&!!event.joining_link
 const rows=list.map(({place,payments})=>{
  const wait=paid?linkWait(event,payments):null
  const next=owes(event,place)?payments.filter(payment=>open(payment)>0&&(who!=='late'||late(payment,now))).sort((a,b)=>a.due_at-b.due_at)[0]:undefined
  return {name:place.name,email:place.email,...(mayChange?{privatePage:origin+'/place/'+place.token}:{}),...(place.state==='offered'?{offerUntil:local(place.offer_until!,event)}:{}),
   ...(next?{owed:amount(open(next),next.currency),for:next.label,due:local(next.due_at,event),payAt:payAddress(next)}:{}),...(wait?{withoutJoiningLink:linkWaitWords[wait]}:paid||who==='place'&&event.joining_link?{joiningLink:event.joining_link!}:{})}
 })
 const columns=['name','email','privatePage','offerUntil','owed','for','due','payAt','joiningLink','withoutJoiningLink'] as const
 const used=columns.filter(column=>rows.some(row=>row[column as keyof typeof row]))
 return {event:event.title,who,total:rows.length,...(saidStop.length?{saidStop}:{}),...(earlierAnswerUnknown.length?{earlierAnswerUnknown}:{}),...(paid?{joiningLinkNote:'Only for the rows that carry it: the first payment of these people is settled. Do not send it to the others. Their own page shows it as soon as their first payment is confirmed.'}:who==='place'?{joiningLink:event.joining_link}:{}),
  ...(who==='offered'?{offerNote:`offerUntil is when an unheard offer runs out. ${wholeTime(event)} Opening privatePage counts as the person having read it, so leave that to them.`}:{}),recipients:rows,
  csv:csv([[...used],...rows.map(row=>used.map(column=>String(row[column as keyof typeof row]??'')))])}
}
