// What a person is asked to approve about places. A yes can come weeks later, and the door
// runs a held call only while this reads as it did: so everything the decision rests on is
// written here. What another booking changes without touching the decision is left out.
import {ToolRefusal,type ToolContext} from '../../modules/agent-door/index.ts'
import type {PaneEvent,Payment,Place} from '../places/model'
import {amount,currencyClash,paymentsOf,paymentState} from '../places/money'
import {readEvent} from '../places/queue'
import {capabilities} from '../roles'
import {localAt} from '../schedule-time'
import type {Args,Summary} from './summaries'

/** Refuse before anybody is asked: a yes cannot give the person the agent acts for a role they lack. */
export async function forInbox(ctx:ToolContext){
 if(!(await capabilities(ctx.db,ctx.person as {id:string;role:string})).includes('inbox:write'))
  throw new ToolRefusal('role_required','The person this agent acts for cannot change events or their lists: that needs the inbox role in Pane.',{next:'Ask the owner to assign that role under Team, or to connect the agent for someone who has it.'})
}

const time=(at:number,zone:string)=>`${localAt(at,zone)} ${zone}`
/** The terms somebody gets who takes a place now. */
export const priceLines=(event:Pick<PaneEvent,'payments'|'currency'>)=>event.payments.length
 ?event.payments.map(item=>`Payment: ${item.label}, ${amount(item.cents,event.currency)}, due ${[item.due,`${item.dueHours} hours after taking the place`].filter(Boolean).join(' or ')}, if late: ${item.ifLate}, ${item.link?'paid at '+item.link:'without a payment link'}`)
 :['Free of charge']
export const dateLines=(event:Pick<PaneEvent,'dates'|'zone'>)=>event.dates.map(date=>`Date: ${date.start} to ${date.end} ${event.zone}`)
/** Said only when it is so. A request made before then no longer matches. */
function standing(event:PaneEvent,now:number){
 if(event.state==='cancelled')return ['This event is cancelled.']
 if(event.ends_at<=now)return ['This event is over.']
 return [...(event.starts_at<=now?['This event has started.']:[]),...(event.state==='closed'?['The page takes no new places.']:[])]
}
const eventLines=(event:PaneEvent,now:number)=>[`Event: ${event.title}`,...dateLines(event),...standing(event,now)]

const holds:Record<Place['state'],string>={place:'has a place',waiting:'is on the waiting list',offered:'is offered a place',cancelled:'cancelled',released:'was released',lapsed:'did not take the offer in time'}
const placeLine=(place:Place,zone:string)=>`Now: ${holds[place.state]}${place.state==='offered'&&place.offer_until?' until '+time(place.offer_until,zone):''}`
const paymentLine=(payment:Payment,zone:string)=>[`Now: ${payment.label}, ${amount(payment.cents,payment.currency)}, ${paymentState(payment)}`,
 ...(payment.received?[amount(payment.received,payment.currency)+' received']:[]),...(payment.refunded?[amount(payment.refunded,payment.currency)+' refunded']:[]),
 `due ${time(payment.due_at,zone)}${payment.if_late==='release'?', the place is released if not confirmed by then':''}`].join(', ')

/** The person a change names, directly or by one of their payments or receipts. */
const about=(args:Args,ctx:ToolContext)=>ctx.db.prepare('SELECT * FROM pane_places WHERE id=? OR id=(SELECT place FROM pane_place_payments WHERE id=?) OR id=(SELECT x.place FROM pane_place_payments x JOIN pane_place_receipts r ON r.payment=x.id WHERE r.id=?)')
 .bind(String(args.id??''),String(args.payment??''),String(args.receipt??'')).first<Place>()

export const personSummary=(verb:(args:Args)=>string):Summary=>async(args,ctx)=>{
 await forInbox(ctx)
 const place=await about(args,ctx),event=place&&await readEvent(ctx.db,place.event),state:string[]=[]
 if(place&&event){
  const moving=args.action==='move',target=moving?await readEvent(ctx.db,args.event):event
  const all=(await paymentsOf(ctx.db,'x.place=?',place.id).all<Payment>()).results
  const clash=moving&&target&&currencyClash(all,target)
  if(clash)throw new ToolRefusal('request_invalid',clash,{next:'Nothing was changed.'})
  // A recorded payment concerns one part. The other decisions concern what the whole place still owes.
  const payments=args.action===undefined&&args.payment?all.filter(payment=>payment.id===args.payment):all
  state.push(`Event: ${event.title}`,placeLine(place,event.zone),...payments.map(payment=>paymentLine(payment,event.zone)))
  if(args.action==='accept_offer')state.push(...dateLines(event),...priceLines(event),...standing(event,ctx.now()))
  if(args.action==='restore')state.push(...dateLines(event),...(payments.length?[]:priceLines(event)),...standing(event,ctx.now()))
  if(moving&&target)state.push('Move to:',...eventLines(target,ctx.now()))
 }
 return {target:{id:String(args.id??args.payment??args.receipt),...(place?{name:place.name,email:place.email}:{})},
  items:[verb(args),...state,...(args.action==='correct_email'?['New email address: '+args.email,'The private page gets a new address, and the old one stops working.']:[]),...(args.due?['Due: '+args.due]:[]),...(args.reference?['Reference: '+args.reference]:[]),...(args.reason?['Reason: '+args.reason]:[])]}
}

const came=(attended:unknown)=>attended===null?'unknown':attended?'came':'did not come'
/** Every entry, with what is recorded now: a yes must not write over a newer record.
 * The address in each line makes the record of a finished call drop it. */
export const attendanceSummary:Summary=async(args,ctx)=>{
 await forInbox(ctx)
 const event=await readEvent(ctx.db,args.event),people=(args.people??[]) as Args[]
 const rows=(await ctx.db.prepare("SELECT id,name,email,attended FROM pane_places WHERE event=? AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?))")
  .bind(String(args.event??''),JSON.stringify(people)).all<Pick<Place,'id'|'name'|'email'|'attended'>>()).results
 const known=new Map(rows.map(row=>[row.id,row]))
 return {target:{id:args.event,name:event?.title??args.event},items:[...(event?eventLines(event,ctx.now()):[]),...people.map(item=>{
  const place=known.get(item.id)
  return place?`${place.name}, ${place.email}: now ${came(place.attended)}, record ${came(item.attended)}`:`${item.id}: not on this event`
 })]}
}

export const addSummary:Summary=async(args,ctx)=>{
 await forInbox(ctx)
 const event=await readEvent(ctx.db,args.event)
 return {target:{id:args.event,name:event?.title??args.event},
  items:[`Add ${args.name}, ${args.email}`,...(args.waiting?['To the waiting list when it is full']:[]),...(event?[...eventLines(event,ctx.now()),...priceLines(event)]:[]),'Reason: '+args.reason]}
}
