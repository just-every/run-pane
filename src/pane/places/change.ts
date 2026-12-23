import type {Bindings} from '../../auth.server'
import type {Site} from '../model'
import {collectionPages} from '../collection-page'
import {revision} from '../content'
import {activePages} from '../pages'
import {localInstant} from '../schedule-time'
import {emailOf,eventFrom,hour,httpsLink,line,only,reasonOf,type PaneEvent,type Payment,type Place} from './model'
import {currencyClash,late,linkOnRecord,paymentsOf,withoutId} from './money'
import {leaveBehind} from './messages'
import {advance,agreePayments,held,newToken,onList,readEvent,received,takePlace} from './queue'

type Input=Record<string,unknown>
/** Someone else changed it first, or it is gone. The caller reads again. */
export class PlaceChanged extends Error{}
export const pageExists=(site:Site|undefined,page:string)=>!!site&&(activePages(site).some(item=>item.slug===page)||collectionPages(site).some(item=>item.slug===page))

/** The live website and the newest draft. */
export async function sites(db:D1Database){
 const [live,draft]=await db.batch([db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1'),db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1')])
 return {live:live.results[0]?revision(live.results[0] as Record<string,unknown>).site:undefined,draft:draft.results[0]?revision(draft.results[0] as Record<string,unknown>).site:undefined}
}

/** The event as it would be saved. A person is asked to approve exactly this, so
 * every check that the save makes before it writes is made here. */
export async function nextEvent(db:D1Database,input:Input,stored:PaneEvent|null,now:number){
 const {live,draft}=await sites(db),next=eventFrom(input,stored,live??draft,now)
 if(next.page!==stored?.page&&!pageExists(live,next.page)&&!pageExists(draft,next.page))throw Error(`The website has no page "${next.page}". Use the slug of a page, or COLLECTION/ITEM for a collection item.`)
 // Amounts in two currencies cannot be added up, so an event keeps the one people owe in.
 if(stored&&next.currency!==stored.currency&&await db.prepare('SELECT 1 FROM pane_place_payments x JOIN pane_places p ON p.id=x.place WHERE p.event=? LIMIT 1').bind(stored.id).first())
  throw Error(`People already owe or paid in ${stored.currency} for this event, so its currency stays. Create a new event for ${next.currency}.`)
 return next
}

/** Create an event, or change one. The joining link has its own door, because this one is about public facts. */
export async function saveEvent(env:Bindings,input:Input,now:number,create:string,checks:D1PreparedStatement[]){
 const db=env.DB,stored=input.id===undefined?await readEvent(db,create):await readEvent(db,input.id)
 if(input.id!==undefined&&!stored)throw new PlaceChanged('No event has this id.')
 if(input.id===undefined&&stored)return stored.id
 const next=await nextEvent(db,input,stored,now),id=stored?.id??create
 if(stored&&!Number.isSafeInteger(input.version))throw Error('Send the version of this event from the latest list.')
 const values=[next.page,next.title,next.zone,JSON.stringify(next.dates),next.starts,next.ends,next.closes,next.places,next.currency,JSON.stringify(next.payments),JSON.stringify(next.questions),next.offerHours,next.state,now,next.linkWhen]
 const results=await db.batch([...checks,
  stored?db.prepare(`UPDATE pane_events AS e SET page=?1,title=?2,zone=?3,dates=?4,starts_at=?5,ends_at=?6,closes_at=?7,places=?8,currency=?9,payments=?10,questions=?11,offer_hours=?12,state=?13,updated_at=?14,link_when=?15,version=version+1
    WHERE id=?16 AND version=?17 AND ${held}<=?8`).bind(...values,id,input.version)
   :db.prepare(`INSERT INTO pane_events(page,title,zone,dates,starts_at,ends_at,closes_at,places,currency,payments,questions,offer_hours,state,created_at,updated_at,link_when,id)
    VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?14,?15,?16)`).bind(...values,id),
  eventNote(db,id,stored?'event changed':'event created',null,Object.keys(input).filter(key=>!['id','version'].includes(key)),now),
  // No offer outlives an event that was moved to an earlier start.
  ...(stored&&next.starts<stored.starts_at?[db.prepare("UPDATE pane_places SET offer_until=?1 WHERE event=?2 AND state='offered' AND offer_until>?1 AND EXISTS(SELECT 1 FROM pane_events WHERE id=?2 AND version=?3+1 AND updated_at=?4)").bind(next.starts,id,input.version,now)]:[]),
  // Nobody was asked to pay while the event was cancelled, so what fell due then gets time again.
  ...(stored?.state==='cancelled'&&next.state!=='cancelled'?[db.prepare(`UPDATE pane_place_payments AS x SET due_at=?1+${hour}*MAX(24,COALESCE((SELECT json_extract(payments,'$['||(x.part-1)||'].dueHours') FROM pane_events WHERE id=?2),24))
   WHERE x.due_at<=?1 AND x.if_late='release' AND x.waived_at IS NULL AND ${received}<x.cents AND x.place IN (SELECT id FROM pane_places WHERE event=?2 AND state='place')
   AND EXISTS(SELECT 1 FROM pane_events WHERE id=?2 AND version=?3+1 AND updated_at=?1)`).bind(now,id,input.version)]:[]),
  ...advance(db,now,[id])])
 if(!results[checks.length].meta.changes){
  const current=await readEvent(db,id)
  if(current?.version===input.version)throw Error(`More than ${next.places} places are already taken or offered. Release or move people first.`)
  throw new PlaceChanged('This event changed since it was read.')
 }
 return id
}
const eventNote=(db:D1Database,event:string,what:string,reason:string|null,fields:string[],now:number)=>db.prepare(`INSERT INTO pane_place_history(event,at,what,reason,detail,actor,agent)
 SELECT ?,?,?,?,?,actor,agent FROM pane_audit_context WHERE id=1 AND changes()=1`).bind(event,now,what,reason,JSON.stringify({fields}))

/** Sets the link on exactly this version of the event and notes who did it. `extra` is one more condition, with its value as ?5. */
export const linkStatements=(db:D1Database,event:string,version:number,link:string|null,reason:string,now:number,extra='?5 IS NULL',value:string|null=null)=>[
 db.prepare(`UPDATE pane_events SET joining_link=?1,version=version+1,updated_at=?2 WHERE id=?3 AND version=?4 AND ${extra}`).bind(link,now,event,version,value),
 eventNote(db,event,link?'joining link changed':'joining link removed',reason,[],now)]
/** Only people with a place see it, on their private page: from this moment, or after their first payment where the event says so. */
export async function setJoiningLink(db:D1Database,input:Input,now:number,checks:D1PreparedStatement[]){
 only(input,['event','version','link','reason'])
 const link=input.link===null||input.link===''?null:httpsLink(input.link,'link'),reason=reasonOf(input.reason)
 const results=await db.batch([...checks,...linkStatements(db,String(input.event??''),Number(input.version),link,reason,now)])
 if(!results[checks.length].meta.changes)throw new PlaceChanged('This event changed since it was read.')
 return String(input.event)
}

const from:Record<string,string[]>={cancel:['place','waiting','offered'],release:['place','waiting','offered'],restore:['cancelled','released','lapsed'],accept_offer:['offered'],move:['place','waiting'],set_due:['place'],waive:['place'],
 correct_email:['place','waiting','offered','cancelled','released','lapsed']}
export const actions=Object.keys(from)
/** One decision about one person, with its reason. Everything it leads to for
 * others, such as the offer to the next in line, happens in the same transaction. */
export async function changePlace(db:D1Database,input:Input,now:number,checks:D1PreparedStatement[]){
 const action=String(input.action??''),states=Object.hasOwn(from,action)?from[action]:null
 if(!states)throw Error('action is one of '+actions.join(', ')+'.')
 only(input,['id','version','action','reason',...(action==='move'?['event','due']:action==='restore'?['due']:action==='set_due'?['payment','due']:action==='waive'?['payment']:action==='correct_email'?['email']:[])])
 const reason=reasonOf(input.reason),id=String(input.id??''),version=Number(input.version)
 const place=await db.prepare('SELECT * FROM pane_places WHERE id=?').bind(id).first<Place>()
 if(!place)throw new PlaceChanged('No person on a list has this id.')
 if(!states.includes(place.state))throw Error(`This person’s state is ${place.state}. ${action} works from ${states.join(' or ')}.`)
 const event=(await readEvent(db,place.event))!,target=action==='move'?await readEvent(db,input.event):event
 if(!target)throw Error('No event has the id to move to.')
 const set=(assign:string,extra='1',...values:unknown[])=>db.prepare(`UPDATE pane_places SET ${assign},reason=?4,version=version+1,changed_at=?3
  WHERE id=?1 AND version=?2 AND state IN (SELECT value FROM json_each(?5)) AND ${extra}`).bind(id,version,now,reason,JSON.stringify(states),...values)
 const room=(event:string)=>`EXISTS(SELECT 1 FROM pane_events e WHERE e.id=${event} AND e.state!='cancelled' AND e.ends_at>?3 AND ${held}<e.places)`
 const statements:D1PreparedStatement[]=[]
 // Coming to an event with a payment that is overdue there would lose the place in the same step.
 const overdue=action==='restore'||action==='move'&&place.state==='place'?(await paymentsOf(db,'x.place=?',id).all<Payment>()).results.filter(payment=>late(payment,now)&&payment.if_late==='release'):[]
 if(overdue.length&&!input.due)throw Error('A payment that releases the place is overdue, so the place would be released again. Send due with the new time to pay.')
 const until=overdue.length?future(input.due,target,now):0,given=JSON.stringify(overdue.map(payment=>payment.id))
 const moreTime=overdue.length?[db.prepare('UPDATE pane_place_payments SET due_at=? WHERE changes()=1 AND id IN (SELECT value FROM json_each(?))').bind(until,given),
  db.prepare(`INSERT INTO pane_place_history(event,place,at,what,reason,detail,actor,agent) SELECT ?1,?2,?3,'payment due changed',?4,json_object('payment',j.value,'due',?5),c.actor,c.agent
   FROM pane_audit_context c,json_each(?6) j WHERE c.id=1 AND changes()>0`).bind(target.id,id,now,reason,until,given)]:[]
 if(action==='cancel'||action==='release')statements.push(set(`state='${action==='cancel'?'cancelled':'released'}',offer_until=NULL`))
 else if(action==='accept_offer')statements.push(set("state='place',offer_until=NULL",'offer_until>?3'),agreePayments(db,id,now))
 else if(action==='restore'){
  await freeFor(db,place)
  statements.push(set("state='place',offer_until=NULL",room('pane_places.event')),...moreTime,agreePayments(db,id,now))
 }else if(action==='move'){
  if(target.id===event.id)throw Error('This person is already on that event.')
  if(await onList(db,target.id,place.email))throw Error('This email address is already on the list of the event to move to.')
  const agreed=(await paymentsOf(db,'x.place=?',id).all<Payment>()).results,clash=currencyClash(agreed,target)
  if(clash)throw Error(clash)
  statements.push(set("event=?6,position=(SELECT COALESCE(MAX(position),0)+1 FROM pane_places WHERE event=?6)",
   place.state==='place'?room('?6'):"EXISTS(SELECT 1 FROM pane_events e WHERE e.id=?6 AND e.state!='cancelled' AND e.starts_at>?3)",target.id),...moreTime,
   // The event they leave may have learned the id of their payment link since. It goes with them.
   ...agreed.flatMap(payment=>{
    const known=linkOnRecord(payment.link,event.payments)
    return known?[db.prepare('UPDATE pane_place_payments SET link=? WHERE id=? AND EXISTS(SELECT 1 FROM pane_places WHERE id=? AND event=? AND version=?)').bind(withoutId(payment.link!)+'#'+known,payment.id,id,target.id,version+1)]:[]
   }))
 }else if(action==='correct_email'){
  const email=emailOf(input.email),token=newToken()
  if(!place.email)throw Error('This person was erased.')
  if(email===place.email)throw Error('This person has this email address already.')
  if(await onList(db,event.id,email,id))throw Error('This email address is already on the list of this event, for another entry. Nothing was changed.')
  // Whoever has the old address may hold the private page, so its address changes too, and an offer is told again.
  statements.push(set("email=?6,token=?7,offer_told=CASE state WHEN 'offered' THEN NULL ELSE offer_told END",
    "NOT EXISTS(SELECT 1 FROM pane_places o WHERE o.event=pane_places.event AND o.id!=pane_places.id AND lower(o.email)=lower(?6) AND o.state IN ('place','waiting','offered'))",email,token),
   db.prepare('INSERT INTO pane_place_history(event,place,at,what,reason,actor,agent) SELECT ?,?,?,?,?,actor,agent FROM pane_audit_context WHERE id=1 AND changes()=1').bind(event.id,id,now,'email address corrected',reason),
   leaveBehind(db,id,token))
 }else{
  const payment=await paymentsOf(db,'x.id=? AND x.place=?',String(input.payment??''),id).first<Payment>()
  if(!payment)throw Error('payment needs the id of one of this person’s payments.')
  const due=action==='set_due'?future(input.due,event,now):null
  statements.push(set('position=position'),
   due?db.prepare('UPDATE pane_place_payments SET due_at=? WHERE id=? AND changes()=1').bind(due,payment.id):db.prepare('UPDATE pane_place_payments SET waived_at=? WHERE id=? AND changes()=1').bind(now,payment.id),
   db.prepare(`INSERT INTO pane_place_history(event,place,at,what,reason,detail,actor,agent) SELECT ?,?,?,?,?,?,actor,agent FROM pane_audit_context WHERE id=1 AND changes()=1`)
    .bind(event.id,id,now,due?'payment due changed':'payment waived',reason,JSON.stringify({payment:payment.id,...(due?{due}:{cents:payment.cents-payment.received})})))
 }
 // A person’s own new due time or payment decision must land before anything is released for being late.
 const events=[...new Set([event.id,target.id])],first=['set_due','waive'].includes(action)?[]:advance(db,now,events)
 const results=await db.batch([...checks,...first,...statements,...advance(db,now,events)])
 if(!results[checks.length+first.length].meta.changes){
  const current=await db.prepare('SELECT version FROM pane_places WHERE id=?').bind(id).first<{version:number}>()
  if(current?.version!==version)throw new PlaceChanged('This person’s place changed since it was read.')
  throw Error(action==='accept_offer'?'The offer has run out.':action==='correct_email'?'This email address is already on the list of this event, for another entry. Nothing was changed.':'No place is free there. A freed place is offered to the waiting list first. The company can raise the number of places.')
 }
 return id
}
/** An ended place can only come back while the same person is not on the list again. */
async function freeFor(db:D1Database,place:Place){
 if(!place.email)throw Error('This person was erased.')
 if(await onList(db,place.event,place.email))throw Error('This email address is on the list again already. Change that entry instead.')
}
function future(value:unknown,event:PaneEvent,now:number){
 const at=localInstant(value,event.zone)
 if(at<=now)throw Error('due needs a future local time in the event’s time zone.')
 return at
}

/** Somebody who took a place by phone, or was on a list the company kept elsewhere. */
export async function addPerson(db:D1Database,input:Input,now:number,create:string,checks:D1PreparedStatement[]){
 only(input,['event','name','email','waiting','reason'])
 const event=await readEvent(db,input.event),name=line(input.name,'name',120),email=emailOf(input.email),reason=reasonOf(input.reason)
 if(!event)throw Error('No event has this id.')
 if(input.waiting!==undefined&&typeof input.waiting!=='boolean')throw Error('waiting is true or false.')
 const place=await takePlace(db,{id:create,event:event.id,name,email,answers:[],waiting:input.waiting===true,reason},now,checks,true)
 if(place)return place.id
 const known=await onList(db,event.id,email)
 throw Error(known?`This email address is already on the list: ${known.state}.`:event.state==='cancelled'?'This event is cancelled.':'No place is free. Send waiting true to add this person to the waiting list.')
}

/** Who came. Null puts somebody back to unknown. */
export async function recordAttendance(db:D1Database,input:Input,now:number,checks:D1PreparedStatement[]){
 only(input,['event','people'])
 const people=input.people
 if(!Array.isArray(people)||!people.length||people.length>500||people.some(person=>!person||typeof person.id!=='string'||![true,false,null].includes(person.attended)))throw Error('people needs 1 to 500 entries of {id, attended} with attended true, false or null for unknown.')
 if(new Set(people.map(person=>person.id)).size!==people.length)throw Error('Name each person once.')
 const marks=JSON.stringify(people.map(person=>({id:person.id,attended:person.attended===null?null:person.attended?1:0})))
 const known=(await db.prepare("SELECT COUNT(*) AS total FROM pane_places WHERE event=? AND state='place' AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?))").bind(String(input.event??''),marks).first<{total:number}>())!.total
 if(known!==people.length)throw Error(`${people.length-known} of these ids hold no place on this event. Nothing was recorded.`)
 await db.batch([...checks,db.prepare(`UPDATE pane_places SET attended=(SELECT json_extract(value,'$.attended') FROM json_each(?1) WHERE json_extract(value,'$.id')=pane_places.id),reason=NULL,version=version+1,changed_at=?2
  WHERE event=?3 AND state='place' AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?1))`).bind(marks,now,String(input.event))])
 return {recorded:people.length}
}
