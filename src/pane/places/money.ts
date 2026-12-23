import type {Payment,Place,PaneEvent,Price} from './model'
import {line,only,reasonOf,whole} from './model'
import {countEarlyRefund,received,refunded} from './queue'

/** `not confirmed` is all Pane can say without evidence. It is never `not paid`. */
export type PaymentState='received'|'part received'|'not confirmed'|'refunded'|'part refunded'|'waived'
export function paymentState(payment:Payment):PaymentState{
 if(payment.refunded)return payment.refunded>=payment.received?'refunded':'part refunded'
 if(payment.received>=payment.cents)return 'received'
 return payment.waived_at?'waived':payment.received?'part received':'not confirmed'
}
/** Still to come for this payment. A refund never opens the debt again. */
export const open=(payment:Payment)=>payment.waived_at||payment.refunded?0:Math.max(0,payment.cents-payment.received)
/** Only somebody who holds a place on an event that goes ahead owes anything. */
export const owes=(event:Pick<PaneEvent,'state'>,place:Pick<Place,'state'>)=>place.state==='place'&&event.state!=='cancelled'
export const owed=(event:Pick<PaneEvent,'state'>,place:Pick<Place,'state'>,payments:Payment[])=>owes(event,place)?payments.reduce((sum,payment)=>sum+open(payment),0):0
export const late=(payment:Payment,now:number)=>open(payment)>0&&payment.due_at<=now
/** Why somebody with a place does not get the joining link yet, or null when they do. Where the company
 * chose the first payment, all of it must be confirmed. A waived one counts as settled, and somebody who
 * agreed to no payment has nothing to wait for. A refund in full takes the link back, a refund in part does not. */
export type LinkWait='not confirmed'|'part received'|'refunded'
export function linkWait(event:Pick<PaneEvent,'link_when'>,[first]:Payment[]):LinkWait|null{
 if(event.link_when!=='first_payment'||!first||first.waived_at)return null
 if(first.refunded&&first.refunded>=first.received)return 'refunded'
 return first.received>=first.cents?null:first.received?'part received':'not confirmed'
}
export const linkWaitWords:Record<LinkWait,string>={'not confirmed':'The first payment is not confirmed.','part received':'Only a part of the first payment is confirmed.',refunded:'The first payment was refunded.'}
/** What was agreed moves with a person, so only an event in the same currency can take them. */
export function currencyClash(payments:Payment[],target:Pick<PaneEvent,'currency'>){
 const other=payments.find(payment=>payment.currency!==target.currency)
 return other?`This person’s payments are in ${other.currency} and that event sells in ${target.currency}. Cancel this place and add them to that event instead.`:null
}
export const amount=(cents:number,currency:string,locale='en-US')=>new Intl.NumberFormat(locale,{style:'currency',currency}).format(cents/100)

export const paymentsOf=(db:D1Database,where:string,...values:unknown[])=>
 db.prepare(`SELECT x.*,${received} AS received,${refunded} AS refunded FROM pane_place_payments x WHERE ${where} ORDER BY x.place,x.part`).bind(...values)

/** Stripe names a payment link by its id and never by its address, so a company writes that id behind the address: https://buy.stripe.com/…#plink_… */
const linkId=(link:string)=>link.match(/#(plink_[A-Za-z0-9]{1,200})$/)?.[1]
export const withoutId=(link:string)=>link.replace(/#plink_[A-Za-z0-9]{1,200}$/,'')
/** The id on record for a payment. The event may have learned it after somebody agreed to this same link, or had it corrected. */
export function linkOnRecord(link:string|null,offered:Pick<Price,'link'>[]){
 if(!link)return null
 return offered.flatMap(price=>price.link&&withoutId(price.link)===withoutId(link)?linkId(price.link)??[]:[])[0]??linkId(link)??null
}

/** The company's own address for this payment, with the reference the provider sends back. */
export function paymentAddress(payment:Pick<Payment,'link'|'reference'>){
 if(!payment.link)return null
 const own=withoutId(payment.link),link=own.replace('{reference}',payment.reference??'')
 if(link!==own||!payment.reference)return link
 const url=new URL(link)
 if(url.hostname==='stripe.com'||url.hostname.endsWith('.stripe.com'))url.searchParams.set('client_reference_id',payment.reference)
 return url.href
}

/** That address asks for the whole amount, so it is no way to pay what is left of a part. */
export const payAddress=(payment:Payment)=>payment.received?null:paymentAddress(payment)

type Input=Record<string,unknown>
/** What a person or permitted agent saw at the provider or the bank. The same reference counts once. */
export async function recordPayment(db:D1Database,input:Input,now:number,checks:D1PreparedStatement[]){
 const kind=input.kind
 if(kind==='withdrawn'){
  only(input,['kind','receipt','reason'])
  const reason=reasonOf(input.reason)
  const results=await db.batch([...checks,
   db.prepare("UPDATE pane_place_receipts SET withdrawn_at=?,reason=? WHERE id=? AND source='recorded' AND withdrawn_at IS NULL").bind(now,reason,String(input.receipt??''))])
  if(!results.at(-1)!.meta.changes)throw Error('Only a payment that was recorded by hand, and not yet withdrawn, can be withdrawn. Use the receipt id from this person’s history.')
  return placeOfReceipt(db,String(input.receipt))
 }
 only(input,['kind','payment','cents','reference','at','reason'])
 if(kind!=='received'&&kind!=='refunded')throw Error('kind is received, refunded or withdrawn.')
 const payment=String(input.payment??''),cents=whole(input.cents,'cents',1,100000000),reference=line(input.reference,'reference')
 const at=input.at===undefined?now:Date.parse(String(input.at)),reason=input.reason===undefined?null:reasonOf(input.reason)
 if(!Number.isFinite(at)||at>now+60000)throw Error('at needs the UTC time the money moved, not a future time.')
 const known=await paymentsOf(db,'x.id=?',payment).first<Payment>()
 if(!known)throw Error('No payment has this id. Use the payment id from pane.places.list.')
 const id=crypto.randomUUID()
 const [same]=(await db.batch([...checks,
  db.prepare(`INSERT INTO pane_place_receipts(id,payment,kind,cents,reference,source,at,recorded_at,reason)
   SELECT ?1,x.id,?3,?4,?5,'recorded',?6,?7,?8 FROM pane_place_payments x WHERE x.id=?2 AND (?3='received' OR ${received}-${refunded}>=?4)
   AND NOT EXISTS(SELECT 1 FROM pane_place_receipts r WHERE r.kind=?3 AND r.withdrawn_at IS NULL AND (r.payment=x.id AND r.reference=?5 OR r.other_reference=?5))`)
   .bind(id,payment,kind,cents,reference,at,now,reason),
  ...(kind==='received'?countEarlyRefund(db,payment,reference,now):[]),
  db.prepare(`SELECT r.id,r.payment,r.cents,r.source FROM pane_place_receipts r WHERE r.kind=? AND r.withdrawn_at IS NULL AND (r.payment=? AND r.reference=? OR r.other_reference=?)`)
   .bind(kind,payment,reference,reference)])).at(-1)!.results as {id:string;payment:string;cents:number;source:string}[]
 if(!same)throw Error(`Only ${amount(known.received-known.refunded,known.currency)} is recorded as received for this payment, so ${amount(cents,known.currency)} cannot be refunded from it. Record what was received first.`)
 if(same.payment!==payment||same.cents!==cents)throw Error(`This reference is already recorded with ${amount(same.cents,known.currency)}${same.payment===payment?'':' for another payment'}. Nothing was added.`)
 return {place:known.place,receipt:same.id,alreadyRecorded:same.id!==id}
}
async function placeOfReceipt(db:D1Database,receipt:string){
 const row=await db.prepare('SELECT x.place FROM pane_place_receipts r JOIN pane_place_payments x ON x.id=r.payment WHERE r.id=?').bind(receipt).first<{place:string}>()
 return {place:row!.place,receipt,alreadyRecorded:false}
}
