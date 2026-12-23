import {runtimeBindings,type Bindings} from '../../auth.server'
import {boundedBody} from '../forms'
import {seal,unseal} from '../sealed'
import type {Payment} from './model'
import {linkOnRecord,open} from './money'
import {countEarlyRefund,early,earlyKept,received,refunded,refundedOf,type undecided} from './queue'

export const stripePath='/api/places/stripe'
const tolerance=5*60000,utf8=new TextEncoder()
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}})

/** Owner only: `check` repeats the native session proof in the same transaction. */
export async function connectStripe(env:Bindings,input:Record<string,unknown>,now:number,check:D1PreparedStatement){
 const secret=typeof input.secret==='string'?input.secret.trim():''
 if(!/^whsec_[A-Za-z0-9+/=_-]{16,200}$/.test(secret))throw Error('Paste the signing secret of the Stripe webhook. It starts with whsec_.')
 await env.DB.batch([check,env.DB.prepare('INSERT INTO pane_payment_provider(id,secret,connected_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET secret=excluded.secret,connected_at=excluded.connected_at,last_event_at=NULL')
  .bind(await seal(env,'pane-payment-provider',secret),now),changed(env.DB)])
 return {connected:'Stripe'}
}
export async function disconnectStripe(db:D1Database,input:Record<string,unknown>,check:D1PreparedStatement){
 if(input.confirm!=='disconnect')throw Error('Confirm disconnect explicitly.')
 await db.batch([check,db.prepare('DELETE FROM pane_payment_provider WHERE id=1'),changed(db)])
 return {disconnected:true}
}
const changed=(db:D1Database)=>db.prepare("INSERT INTO pane_activity(actor,action,subject,created_at) SELECT actor,'connection.change','payment-provider',? FROM pane_audit_context WHERE id=1").bind(new Date().toISOString())

async function signed(header:string,body:string,secret:string,now:number){
 const parts=header.split(',').map(part=>part.trim().split('=')),time=parts.find(([name])=>name==='t')?.[1]??''
 if(!/^\d{1,12}$/.test(time)||Math.abs(now-Number(time)*1000)>tolerance)return false
 const key=await crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']),data=utf8.encode(time+'.'+body)
 for(const [name,value] of parts)if(name==='v1'&&/^[a-f0-9]{64}$/.test(value??'')&&await crypto.subtle.verify('HMAC',key,Uint8Array.from(value.match(/../g)!,pair=>parseInt(pair,16)),data))return true
 return false
}

type Payload={id?:string;type?:string;created?:number;livemode?:boolean;data?:{object?:Record<string,any>}}
/** Stripe's own signed word that money moved. Everything else about the account is answered and ignored. */
export async function stripeResponse(request:Request,original:Bindings,now=Date.now()):Promise<Response|null>{
 if(new URL(request.url).pathname!==stripePath)return null
 if(request.method!=='POST')return json({error:'Method not allowed.'},405)
 const env=runtimeBindings(original),db=env.DB
 const stored=await db.prepare('SELECT secret FROM pane_payment_provider WHERE id=1').first<{secret:string}>()
 if(!stored)return json({error:'No payment provider is connected.'},404)
 // Nobody has signed anything yet, so what is read stops here also when no length was sent.
 let body:string
 try{body=new TextDecoder().decode(await boundedBody(request,262144))}catch{return json({error:'Event too large.'},413)}
 const opened=await unseal(env,'pane-payment-provider',stored.secret)
 if(!opened)return json({error:'The stored signing secret cannot be opened, because the installation key (INSTALLATION_KEY) is missing or was replaced. Put the earlier key back and deploy. Only if it is lost, the owner connects Stripe again after a deploy with a new key.'},503)
 if(!await signed(request.headers.get('Stripe-Signature')??'',body,opened.secret,now))return json({error:'The signature does not match.'},400)
 let event:Payload
 try{event=JSON.parse(body)}catch{return json({error:'Unreadable event.'},400)}
 const object=event.data?.object??{},at=Number.isSafeInteger(event.created)?event.created!*1000:now
 await db.batch([db.prepare('UPDATE pane_payment_provider SET last_event_at=?,secret=? WHERE id=1 AND secret=?').bind(now,opened.stale?await seal(env,'pane-payment-provider',opened.secret):stored.secret,stored.secret)])
 if(event.type==='checkout.session.completed'||event.type==='checkout.session.async_payment_succeeded')return json({result:await paid(db,object,event.livemode===true,at,now)})
 if(event.type==='charge.refunded'&&event.livemode===true)return json({result:await refund(db,object,at,now)})
 return json({result:'ignored'})
}

const note=(db:D1Database,payment:string,what:string,detail:object,now:number)=>db.prepare(`INSERT INTO pane_place_history(event,place,at,what,detail)
 SELECT p.event,p.id,?2,?3,?4 FROM pane_place_payments x JOIN pane_places p ON p.id=x.place WHERE x.id=?1
 AND NOT EXISTS(SELECT 1 FROM pane_place_history h WHERE h.place=p.id AND h.what=?3 AND h.detail=?4)`).bind(payment,now,what,JSON.stringify(detail))

async function paid(db:D1Database,session:Record<string,any>,live:boolean,at:number,now:number){
 const cents=session.amount_total,currency=String(session.currency??'').toUpperCase(),reference=String(session.id??''),intent=typeof session.payment_intent==='string'?session.payment_intent:null
 // Completed is not paid: a bank debit completes first and is confirmed days later by its own event.
 if(session.payment_status!=='paid'||!Number.isSafeInteger(cents)||cents<=0||!reference)return 'not paid yet'
 const known=typeof session.client_reference_id==='string'?await db.prepare(`SELECT x.*,${received} AS received,${refunded} AS refunded,(SELECT e.payments FROM pane_places p JOIN pane_events e ON e.id=p.event WHERE p.id=x.place) AS offered FROM pane_place_payments x WHERE x.reference=?`)
  .bind(session.client_reference_id).first<Payment&{offered:string}>():null
 // A person who records this by hand takes the intent id, which is the one Stripe's refunds name.
 const detail={cents,currency,reference:intent??reference,...(intent?{session:reference}:{})}
 if(!known){
  // Somebody opened the bare link. An equal amount and address is a hint for a person, never evidence.
  const email=String(session.customer_details?.email??'').trim()
  const near=live&&email?(await db.prepare(`SELECT x.id FROM pane_place_payments x JOIN pane_places p ON p.id=x.place WHERE lower(p.email)=lower(?) AND x.cents=? AND x.currency=? AND x.waived_at IS NULL AND ${received}=0 LIMIT 2`).bind(email,cents,currency).all<{id:string}>()).results:[]
  if(near.length!==1)return 'unknown reference'
  await db.batch([note(db,near[0].id,'payment without reference',detail,now)])
  return 'noted for a person'
 }
 if(!live||currency!==known.currency){
  await db.batch([note(db,known.id,live?'payment in another currency':'test payment',{...detail,payment:known.id},now)])
  return live?'another currency':'test payment'
 }
 // The same payment may arrive again, or may have been recorded by hand with one of its ids.
 const same="SELECT 1 FROM pane_place_receipts r WHERE r.payment=?1 AND r.kind='received' AND r.withdrawn_at IS NULL AND (r.reference IN (?2,?3) OR r.other_reference=?3)"
 // The reference stands in the customer's own address bar, so it says whose money this is and not what for.
 // The link does, where its id is on record. Without one the amount must be what is owed, or a second payment of the same.
 const through=typeof session.payment_link==='string'&&/^plink_[A-Za-z0-9]{1,200}$/.test(session.payment_link)?session.payment_link:null,recorded=linkOnRecord(known.link,JSON.parse(known.offered))
 const agreed=recorded?through===recorded:cents===open(known)||cents===known.cents&&known.received>=known.cents&&!known.refunded
 if(!agreed&&!await db.prepare(same).bind(known.id,reference,intent).first()){
  const what:typeof undecided[number]=recorded?'payment through another payment link':'payment of another amount'
  await db.batch([note(db,known.id,what,{...detail,payment:known.id,through},now)])
  return 'noted for a person'
 }
 const [result]=await db.batch([db.prepare(`INSERT INTO pane_place_receipts(id,payment,kind,cents,reference,other_reference,source,at,recorded_at)
  SELECT ?4,?1,'received',?5,?2,?3,'stripe',?6,?7 WHERE NOT EXISTS(${same})`).bind(known.id,reference,intent,crypto.randomUUID(),cents,at,now),
  // A record made by hand with the session id learns the intent id, so a refund finds it.
  db.prepare(`UPDATE pane_place_receipts SET other_reference=?3 WHERE payment=?1 AND kind='received' AND withdrawn_at IS NULL AND source='recorded' AND reference=?2 AND other_reference IS NULL`).bind(known.id,reference,intent),
  // A refund that Stripe reported first counts from here on.
  ...(intent?countEarlyRefund(db,known.id,intent,now):[])])
 return result.meta.changes?'received':'already received'
}

/** Stripe reports the total refunded so far, so an older report that arrives late adds nothing.
 * Its events come in any order: a refund whose payment is not here yet is kept for a while, and
 * only for a recent charge, because Stripe reports the refunds of everything else the company sells too. */
async function refund(db:D1Database,charge:Record<string,any>,at:number,now:number){
 const total=charge.amount_refunded,intent=String(charge.payment_intent??'')
 if(!Number.isSafeInteger(total)||total<=0||!intent)return 'ignored'
 const reference=String(charge.id??'')+':'+total,recent=!Number.isSafeInteger(charge.created)||charge.created*1000>now-earlyKept
 const [result,kept]=await db.batch([db.prepare(`INSERT INTO pane_place_receipts(id,payment,kind,cents,reference,other_reference,source,at,recorded_at)
  SELECT ?1,q.payment,'refunded',?2-q.refunded,?3,?4,'stripe',?5,?6 FROM (SELECT r.payment,${refundedOf('r.payment','?4')} AS refunded
   FROM pane_place_receipts r WHERE r.kind='received' AND r.withdrawn_at IS NULL AND (r.other_reference=?4 OR r.reference=?4) LIMIT 1) q WHERE q.refunded<?2`)
  .bind(crypto.randomUUID(),total,reference,intent,at,now),
  ...(recent?[db.prepare(`INSERT INTO pane_place_history(event,at,what,detail) SELECT '',?1,'${early}',?2 WHERE EXISTS(SELECT 1 FROM pane_place_payments)
   AND NOT EXISTS(SELECT 1 FROM pane_place_receipts r WHERE r.kind='received' AND r.withdrawn_at IS NULL AND (r.other_reference=?3 OR r.reference=?3))
   AND NOT EXISTS(SELECT 1 FROM pane_place_history WHERE event='' AND what='${early}' AND detail=?2)`).bind(now,JSON.stringify({intent,cents:total,reference,at}),intent)]:[])])
 return result.meta.changes?'refunded':kept?.meta.changes?'kept until its payment arrives':'nothing to add'
}
