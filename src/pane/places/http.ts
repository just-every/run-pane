import type {Bindings} from '../../auth.server'
import type {ApiIdentity} from '../api-tokens'
import {inboxCheck} from '../agent-inquiries'
import {dashboardData} from '../data'
import {liveCall} from '../outage'
import {ownerCheck} from '../publisher-control'
import {permittedDashboard,type Capability} from '../roles'
import {csvResponse} from '../submission-export'
import {shell} from '../ui/shell'
import {document} from '../views'
import {addPerson,changePlace,PlaceChanged,recordAttendance,saveEvent,setJoiningLink,sites} from './change'
import {recordPayment} from './money'
import {AnswerUnsettled,ResultUnread,sendMessage} from './message-send'
import {MailOff,mailTo,placeMail,prepareMessage,readMessages} from './messages'
import {eventPages} from './queue'
import {reads,writes} from './routes'
import {fromScreen} from './screen-input'
import {connectStripe,disconnectStripe,stripePath} from './stripe'
import {justOffered,listEvents,listPlaces,placesCsv,recipients} from './views'
import {placesScreen} from './screen'

class LinkNotPermitted extends Error{}
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}})

export async function placesPrivateResponse(request:Request,env:Bindings,session:ApiIdentity,caps:Capability[]):Promise<Response|null>{
 const url=new URL(request.url),api=url.pathname.startsWith('/api/pane/places'),prefix=api?'/api/pane/places':'/app/places'
 if(url.pathname!==prefix&&!url.pathname.startsWith(prefix+'/'))return null
 const route=url.pathname.slice(prefix.length),db=env.DB,now=Date.now(),actor=session.operator,owner=actor.role==='owner'
 const reading=reads.includes(route),connecting=!api&&['/stripe','/stripe/disconnect'].includes(route)
 if(!reading&&!connecting&&!Object.hasOwn(writes,route)||!api&&route.startsWith('/messages/'))return json({error:'Not found.'},404)
 if(request.method!==(reading?'GET':'POST'))return json({error:'Method not allowed.'},405)
 const scope=reading?'places:read':writes[route]
 if(session.tokenId?!session.scopes?.includes(scope)||!caps.includes('inbox:write'):!caps.includes(reading?'inbox:read':'inbox:write'))
  return json({error:session.tokenId?'Requires a grant for places and a current inbox assignment.':'Your role cannot do this.'},403)
 const checks=session.tokenId?[inboxCheck(db,session,scope)]:[]
 try{
  if(reading){
   const query=url.searchParams
   if(session.tokenId)await db.batch(checks)
   if(!api&&route==='')return await screen(env,session,caps,url,now)
   if(!api&&route!=='/export')return json({error:'Not found.'},404)
   const {live}=await sites(db),event=query.get('event')??'',mail=placeMail(env,!session.tokenId||!!session.scopes?.includes(writes['/messages/send']))
   if(route==='/events')return json({mail,...await listEvents(db,live,{id:query.get('id')??undefined,past:query.get('past')==='true'},now)})
   if(route==='/export'){const file=await placesCsv(db,event,now);return file===null?json({error:'No event has this id.'},404):api?json({file:'places.csv',csv:file}):csvResponse(file,'pane-places.csv')}
   if(route==='/messages'){const found=await readMessages(db,event,query.get('id')??undefined);return found?json({mail,...found}):json({error:'No event or message has this id.'},404)}
   const found=route==='/recipients'?await recipients(db,new URL(env.AUTH_ORIGIN).origin,event,query.get('who')??'',now,caps.includes('inbox:write')):await listPlaces(db,live,event,{state:query.get('state')??undefined,place:query.get('id')??undefined},now)
   return found?json({mail,...found}):json({error:'No event or person has this id.'},404)
  }
  if(Number(request.headers.get('content-length')??0)>262144)return json({error:'Input too large.'},413)
  const sent=api?await request.json() as Record<string,unknown>:Object.fromEntries(await request.formData())
  if(!sent||typeof sent!=='object'||Array.isArray(sent))throw Error('Send an object.')
  const {idempotency,...body}=sent,create=String(idempotency??'')
  if(!/^[a-zA-Z0-9_-]{16,80}$/.test(create))throw Error('Send a new idempotency key.')
  const input=api?body:fromScreen(route,body)
  if(!session.tokenId&&(connecting||route==='/events/save')){
   if(!owner||!session.id||!session.kind||['dev','review'].includes(session.kind))return json({error:'Use a native owner sign-in for this.'},403)
   checks.push(ownerCheck(db,{actor:actor.id,session:session.id}))
  }else if(route==='/events/save'&&!owner&&!session.approvedBy)return json({error:'The owner decides what the public can buy.'},403)
  if(route.startsWith('/messages/')){
   // A message that also sets the joining link needs the permission for both.
   const linkCheck=()=>{
    if(!session.tokenId)return []
    if(!session.scopes?.includes(writes['/joining-link']))throw new LinkNotPermitted('This message also sets the joining link, and that needs the permission pane:places.write, which you do not have. Nothing was set and nothing was sent. Leave setJoiningLink out, or ask the owner for the permission.')
    return [inboxCheck(db,session,writes['/joining-link'])]
   }
   // Only the door says which lost answers a person read about before a yes. A key that says so itself is not heard.
   const made=route==='/messages/prepare'?await prepareMessage(env,input,now,create,session.tokenId??session.id??'',input.setJoiningLink===undefined?checks:[...checks,...linkCheck()]):await sendMessage(env,input.id,now,actor.id,session.tokenId??null,checks,linkCheck,!session.tokenId?null:session.approvedBy&&Array.isArray(input.read)?input.read.map(String):[])
   return made?json(made):json({error:'No event has this id.'},404)
  }
  let event=String(body.event??body.id??''),result:Record<string,unknown>,notice='Saved.'
  if(route==='/stripe'){result=await connectStripe(env,input,now,checks[0]);notice='Stripe connected. A payment counts when Stripe’s signed event arrives.';event=''}
  else if(route==='/stripe/disconnect'){result=await disconnectStripe(db,input,checks[0]);notice='Stripe disconnected. From now on somebody records each payment.';event=''}
  else if(route==='/events/save'){event=await saveEvent(env,input,now,create,checks)
   if(env.PANE_LIVE)await liveCall(env,'/event-pages',{pages:await eventPages(db,now)})
   result=(await listEvents(db,(await sites(db)).live,{id:event},now)).events[0];notice='Event saved.'
  }
  else if(route==='/joining-link'){event=await setJoiningLink(db,input,now,checks);const saved=(await listEvents(db,(await sites(db)).live,{id:event},now)).events[0];result=saved;notice=`Joining link saved. People with a place see it on their private page ${saved.joiningLinkWhen==='first_payment'?'once their first payment is settled':'now'}. Nobody was written to.`}
  else if(route==='/attendance')result=await recordAttendance(db,input,now,checks)
  else{
   const recorded=route==='/payment'?await recordPayment(db,input,now,checks):null
   const old=route==='/change'&&input.action==='correct_email'&&typeof input.id==='string'?await db.prepare('SELECT email FROM pane_places WHERE id=?').bind(input.id).first<{email:string}>():null
   const mails=old?await mailTo(db,String(input.id)):[]
   const id=recorded?recorded.place:route==='/add'?await addPerson(db,input,now,create,checks):await changePlace(db,input,now,checks)
   event=(await db.prepare('SELECT event FROM pane_places WHERE id=?').bind(id).first<{event:string}>())!.event
   const {people,attention}=(await listPlaces(db,(await sites(db)).live,event,{place:id},now))!
   result={...people[0],...(recorded?{receipt:recorded.receipt,alreadyRecorded:recorded.alreadyRecorded}:{}),attention}
   if(old){
    // The old address is said once and kept nowhere. It may belong to somebody else.
    const went=mails.filter(mail=>mail.result!=='refused').length
    result.oldAddress={email:old.email,mails,note:(went?'Mails from Pane went to the old address, or may have, except where the result is refused. ':'No mail from Pane reached the old address. ')+'Mail sent by hand is not known here. The private page address that was in them opens nothing any more, and this person has a new one.'+(went?' A joining link or payment address that they or that page showed still works: tell the owner, who can change the link.':''),
     next:'This person has not heard of the correction. Write to them again with pane.places.prepare_message and this id in people, or send the new privatePage from pane.places.recipients.'}
    notice=`Address corrected. ${went?`${went} ${went===1?'mail':'mails'} from Pane went to the old address, or may have.`:'No mail from Pane reached the old address.'} The private page has a new address. Nobody was written to.`
   }
  }
  if(api&&['/events/save','/add','/change'].includes(route))result={...result,...await justOffered(db,now)}
  return api?json(result):new Response(null,{status:303,headers:{location:'/app/places?'+new URLSearchParams({...(event?{event}:{}),notice})}})
 }catch(error){
  if(error instanceof PlaceChanged)return json({error:error.message+' Read it again.'},409)
  if(error instanceof AnswerUnsettled)return json({error:error.message},409)
  if(error instanceof LinkNotPermitted)return json({error:error.message},403)
  // Mails left, so this is an answer and no error: a caller that reads "failed" would send them again.
  if(error instanceof ResultUnread)return json({result:'unknown',next:error.message})
  if(error instanceof MailOff)return json({error:error.message},503)
  throw error
 }
}

async function screen(env:Bindings,session:ApiIdentity,caps:Capability[],url:URL,now:number){
 const db=env.DB,actor=session.operator,data=permittedDashboard(await dashboardData(db,actor.displayName,actor.role,actor.id),caps,actor)
 data.notice=url.searchParams.get('notice')??undefined
 const known=await sites(db),events=await listEvents(db,known.live,{past:true},now),id=url.searchParams.get('event')
 return document('Places',shell(data,'places',placesScreen({events,selected:id?await listPlaces(db,known.live,id,{},now):null,messages:id?(await readMessages(db,id,undefined,true))?.messages??[]:[],mail:placeMail(env),owner:actor.role==='owner',canChange:caps.includes('inbox:write'),stripeAddress:new URL(stripePath,env.AUTH_ORIGIN).href})),'app',undefined,undefined,data.locale)
}
