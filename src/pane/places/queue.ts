import {hour,storedEvent,type PaneEvent,type Place} from './model'

/** SQL for what one payment `x` has received, on evidence that still stands. */
export const received="(SELECT COALESCE(SUM(r.cents),0) FROM pane_place_receipts r WHERE r.payment=x.id AND r.kind='received' AND r.withdrawn_at IS NULL)"
export const refunded="(SELECT COALESCE(SUM(r.cents),0) FROM pane_place_receipts r WHERE r.payment=x.id AND r.kind='refunded' AND r.withdrawn_at IS NULL)"
/** Money that Stripe reported for one payment and that Pane does not count by itself: a person sees it and decides. */
export const undecided=['payment through another payment link','payment of another amount','payment in another currency'] as const
/** SQL for whether nobody has decided about the money in the note `h`: nobody recorded it, and nobody has since given that payment new time or waived it. */
export const unanswered=`NOT EXISTS(SELECT 1 FROM pane_place_receipts r JOIN pane_place_payments o ON o.id=r.payment WHERE o.place=h.place AND r.kind='received' AND r.withdrawn_at IS NULL AND (json_extract(h.detail,'$.reference') IN (r.reference,r.other_reference) OR json_extract(h.detail,'$.session')=r.reference))
 AND NOT EXISTS(SELECT 1 FROM pane_place_history d WHERE d.place=h.place AND d.sequence>h.sequence AND d.what IN ('payment due changed','payment waived') AND json_extract(d.detail,'$.payment')=json_extract(h.detail,'$.payment'))`
/** SQL for whether payment `x` gives its place away at ?1. While a person has yet to look at money for it, the place stays. */
const gone=`x.if_late='release' AND x.waived_at IS NULL AND x.due_at<=?1 AND ${received}<x.cents
 AND NOT EXISTS(SELECT 1 FROM pane_place_history h WHERE h.place=x.place AND h.what IN ('${undecided.join("','")}') AND json_extract(h.detail,'$.payment')=x.id AND json_extract(h.detail,'$.reference') IS NOT NULL AND ${unanswered})`
/** What of a refund total that Stripe reports for the payment intent `intent` is in the books already. A refund
 * recorded by hand counts, because it may be this one. A refund of a second, double payment does not. */
export const refundedOf=(payment:string,intent:string)=>`(SELECT COALESCE(SUM(f.cents),0) FROM pane_place_receipts f WHERE f.payment=${payment} AND f.kind='refunded' AND f.withdrawn_at IS NULL AND (f.source='recorded' OR f.other_reference=${intent}))`
/** A refund whose payment Stripe has not reported yet. It names no person and no event, and goes
 * once its payment arrives or after a week. Stripe repeats an event for three days at most. */
export const early='refund before payment',earlyKept=7*24*hour
/** Counts such a refund once a payment carries its intent, whether Stripe or a person recorded that payment.
 * Stripe reports totals, so the largest one says it all. Until then the report stays where it is. */
export function countEarlyRefund(db:D1Database,payment:string,intent:string,now:number){
 const carries="r.kind='received' AND r.withdrawn_at IS NULL AND (r.reference=?1 OR r.other_reference=?1)"
 return [db.prepare(`INSERT INTO pane_place_receipts(id,payment,kind,cents,reference,other_reference,source,at,recorded_at)
   SELECT ?2,x.id,'refunded',h.cents-${refundedOf('x.id','?1')},h.reference,?1,'stripe',h.at,?3
    FROM pane_place_payments x,(SELECT json_extract(detail,'$.cents') AS cents,json_extract(detail,'$.reference') AS reference,json_extract(detail,'$.at') AS at
     FROM pane_place_history WHERE event='' AND what='${early}' AND json_extract(detail,'$.intent')=?1 ORDER BY cents DESC LIMIT 1) h
    WHERE x.id=?4 AND ${refundedOf('x.id','?1')}<h.cents AND EXISTS(SELECT 1 FROM pane_place_receipts r WHERE r.payment=x.id AND ${carries})`)
   .bind(intent,crypto.randomUUID(),now,payment),
  db.prepare(`DELETE FROM pane_place_history WHERE event='' AND what='${early}' AND json_extract(detail,'$.intent')=?1
   AND EXISTS(SELECT 1 FROM pane_place_receipts r WHERE ${carries})`).bind(intent)]
}
/** SQL for whether somebody whose place, wait or offer `p` ended can still be written to about it at ?1: not once they are
 * on the list again, for their latest entry only, and for as long as it is news or money is theirs. */
export const reachable=(within:number)=>`(p.email!='' AND NOT EXISTS(SELECT 1 FROM pane_places o WHERE o.event=p.event AND o.id!=p.id AND lower(o.email)=lower(p.email) AND (o.state IN ('place','waiting','offered') OR o.position>p.position))
 AND (p.changed_at>?1-${within} OR EXISTS(SELECT 1 FROM pane_place_payments x WHERE x.place=p.id AND (${received}>${refunded} OR EXISTS(SELECT 1 FROM pane_place_receipts f WHERE f.payment=x.id AND f.kind='refunded' AND f.withdrawn_at IS NULL AND f.recorded_at>?1-${within})))))`
export const held="(SELECT COUNT(*) FROM pane_places h WHERE h.event=e.id AND h.state IN ('place','offered'))"

/** Brings the list up to this moment, first in every batch that reads or changes
 * a free place: offers run out, places not paid for in time go where the company
 * chose that, and every free place is offered to the next in line. */
export function advance(db:D1Database,now:number,events?:string[]):D1PreparedStatement[]{
 const scope=JSON.stringify(events??[]),within=(column:string)=>`(?2='[]' OR ${column} IN (SELECT value FROM json_each(?2)))`
 return [
  db.prepare(`UPDATE pane_places SET state='lapsed',offer_until=NULL,offer_told=COALESCE(offer_told,0),
    reason=CASE WHEN offer_told IS NULL THEN 'The offer ran out, and Pane does not know that anybody told this person.' ELSE 'The offer was not taken in time.' END,version=version+1,changed_at=?1
   WHERE state='offered' AND offer_until<=?1 AND ${within('event')}`).bind(now,scope),
  db.prepare(`UPDATE pane_places SET state='released',reason='Not paid for in time.',version=version+1,changed_at=?1
   WHERE state='place' AND ${within('event')} AND event IN (SELECT id FROM pane_events WHERE state!='cancelled' AND starts_at>?1)
   AND EXISTS(SELECT 1 FROM pane_place_payments x WHERE x.place=pane_places.id AND ${gone})`).bind(now,scope),
  db.prepare(`WITH free AS (SELECT e.id,e.places-${held} AS places FROM pane_events e WHERE e.state!='cancelled' AND e.starts_at>?1 AND ${within('e.id')}),
    line AS (SELECT id,event,ROW_NUMBER() OVER (PARTITION BY event ORDER BY position,id) AS turn FROM pane_places WHERE state='waiting')
   UPDATE pane_places SET state='offered',reason='A place came free.',version=version+1,changed_at=?1,
    offer_until=(SELECT MIN(?1+e.offer_hours*${hour},e.starts_at) FROM pane_events e WHERE e.id=pane_places.event)
   WHERE id IN (SELECT line.id FROM line JOIN free ON free.id=line.event WHERE line.turn<=free.places)`).bind(now,scope),
 ]
}

/** An offer stands for the promised hours from when the person hears of it. It never gets shorter by
 * that and never goes past the start. Until then it runs out as before, so no place is held for good unheard. */
export const promised=(place:Pick<Place,'offer_until'|'offer_told'>,event:Pick<PaneEvent,'offer_hours'|'starts_at'>,now:number)=>place.offer_told?place.offer_until!:Math.max(place.offer_until!,Math.min(now+event.offer_hours*hour,event.starts_at))
const wholeOffer=`offer_until=MAX(offer_until,(SELECT MIN(?1+e.offer_hours*${hour},e.starts_at) FROM pane_events e WHERE e.id=pane_places.event))`
/** Right before a mail about the offer leaves, so that the mail says the time that counts. */
export const wholeOffers=(db:D1Database,message:string,places:string,now:number)=>db.prepare(`UPDATE pane_places SET ${wholeOffer} WHERE state='offered' AND offer_told IS NULL
 AND id IN (SELECT place FROM pane_place_mail WHERE message=?2 AND status='sending' AND place IN (SELECT value FROM json_each(?3)))`).bind(now,message,places)
/** The person opened their own page while the offer stands, so now they know. */
export async function sawOffer(db:D1Database,place:Place,now:number):Promise<Place>{
 const [seen]=await db.batch([
  db.prepare(`UPDATE pane_places SET ${wholeOffer},offer_told=?1 WHERE id=?2 AND token=?3 AND state='offered' AND offer_told IS NULL AND offer_until>?1 RETURNING *`).bind(now,place.id,place.token),
  db.prepare("INSERT INTO pane_place_history(event,place,at,what,detail) SELECT event,id,?1,'offer opened',json_object('until',offer_until) FROM pane_places WHERE id=?2 AND changes()=1").bind(now,place.id)])
 return seen.results[0] as Place|undefined??place
}

/** What a person owes is fixed when the place becomes theirs. A later part is
 * never due before an earlier one. Repeating it adds nothing. */
export const agreePayments=(db:D1Database,place:string,now:number)=>db.prepare(`INSERT INTO pane_place_payments(id,place,part,label,cents,currency,link,due_at,if_late,reference)
 SELECT p.id||'-'||(j.key+1),p.id,j.key+1,json_extract(j.value,'$.label'),json_extract(j.value,'$.cents'),e.currency,json_extract(j.value,'$.link'),
  MAX(MAX(COALESCE(json_extract(j.value,'$.dueAt'),0),?2+json_extract(j.value,'$.dueHours')*${hour})) OVER (ORDER BY j.key),json_extract(j.value,'$.ifLate'),lower(hex(randomblob(16)))
 FROM pane_places p JOIN pane_events e ON e.id=p.event,json_each(e.payments) j
 WHERE p.id=?1 AND p.state='place' AND NOT EXISTS(SELECT 1 FROM pane_place_payments WHERE place=p.id)`).bind(place,now)

/** The unguessable part of a person's private page address. */
export const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),byte=>byte.toString(16).padStart(2,'0')).join('')

export type Ask={id:string;event:string;name:string;email:string;answers:{label:string;value:string}[];waiting:boolean;reason:string|null}
/** Takes a place when one is free, joins the line when that was asked for, and
 * otherwise changes nothing. One transaction decides, so the last place goes to
 * one person. Null means full, closed or already on the list: read which. */
export async function takePlace(db:D1Database,ask:Ask,now:number,checks:D1PreparedStatement[]=[],byHand=false):Promise<Place|null>{
 const results=await db.batch([...checks,...advance(db,now,[ask.event]),
  db.prepare(`INSERT INTO pane_places(id,event,token,name,email,answers,state,position,reason,created_at,changed_at)
   SELECT ?1,e.id,?3,?4,?5,?6,CASE WHEN ${held}<e.places THEN 'place' ELSE 'waiting' END,
    (SELECT COALESCE(MAX(position),0)+1 FROM pane_places WHERE event=e.id),?7,?8,?8
   FROM pane_events e WHERE e.id=?2 AND ${byHand?"e.state!='cancelled'":"e.state='open' AND e.closes_at>?8"} AND (${held}<e.places OR ?9=1 AND e.starts_at>?8)
   AND NOT EXISTS(SELECT 1 FROM pane_places WHERE id=?1)
   AND NOT EXISTS(SELECT 1 FROM pane_places WHERE event=e.id AND lower(email)=lower(?5) AND state IN ('place','waiting','offered'))`)
   .bind(ask.id,ask.event,newToken(),ask.name,ask.email,JSON.stringify(ask.answers),ask.reason,now,ask.waiting?1:0),
  agreePayments(db,ask.id,now),
  db.prepare('SELECT * FROM pane_places WHERE id=? AND event=? AND lower(email)=lower(?)').bind(ask.id,ask.event,ask.email)])
 return results.at(-1)!.results[0] as Place|undefined??null
}

export async function readEvent(db:D1Database,id:unknown):Promise<PaneEvent|null>{
 const row=typeof id==='string'&&id?await db.prepare('SELECT * FROM pane_events WHERE id=?').bind(id).first():null
 return row?storedEvent(row):null
}
export const onList=(db:D1Database,event:string,email:string,except='')=>db.prepare("SELECT state FROM pane_places WHERE event=? AND lower(email)=lower(?) AND id!=? AND state IN ('place','waiting','offered')").bind(event,email,except).first<{state:string}>()

/** Every minute. Reads first, so a company without events never writes. */
export async function runPlaces(db:D1Database,now:number){
 const due=(await db.prepare(`SELECT e.id FROM pane_events e WHERE e.state!='cancelled' AND EXISTS(SELECT 1 FROM pane_places p WHERE p.event=e.id AND (
   p.state='offered' AND p.offer_until<=?1
   OR p.state='waiting' AND e.starts_at>?1 AND ${held}<e.places
   OR p.state='place' AND e.starts_at>?1 AND EXISTS(SELECT 1 FROM pane_place_payments x WHERE x.place=p.id AND ${gone})))`)
  .bind(now).all<{id:string}>()).results.map(row=>row.id)
 if(due.length)await db.batch(advance(db,now,due))
 if(await db.prepare("SELECT 1 FROM pane_place_history WHERE event='' AND what=? AND at<=?").bind(early,now-earlyKept).first())
  await db.prepare("DELETE FROM pane_place_history WHERE event='' AND what=? AND at<=?").bind(early,now-earlyKept).run()
}
/** The pages that carry places, for the independent copy that serves the website. */
export const eventPages=async(db:D1Database,now:number)=>(await db.prepare('SELECT DISTINCT page FROM pane_events WHERE ends_at>?').bind(now).all<{page:string}>()).results.map(row=>row.page)
