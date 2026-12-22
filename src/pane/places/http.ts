import type {Bindings} from '../../auth.server'
import type {ApiIdentity} from '../api-tokens'
import {inboxCheck} from '../agent-inquiries'
import {revision} from '../content'
import {dashboardData} from '../data'
import {liveCall} from '../outage'
import {ownerCheck} from '../publisher-control'
import {permittedDashboard,type Capability} from '../roles'
import {csvResponse} from '../submission-export'
import {shell} from '../ui/shell'
import {document} from '../views'
import {addPerson,changePlace,PlaceChanged,recordAttendance,saveEvent,setJoiningLink} from './change'
import {recordPayment} from './money'
import {eventPages} from './queue'
import {reads,writes} from './routes'
import {fromScreen} from './screen-input'
import {connectStripe,disconnectStripe,stripePath} from './stripe'
import {justOffered,listEvents,listPlaces,placesCsv,recipients} from './views'
import {placesScreen} from './screen'

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}})

async function sites(db:D1Database){
 const [live,draft]=await db.batch([db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1'),db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1')])
 return {live:live.results[0]?revision(live.results[0] as Record<string,unknown>).site:undefined,draft:draft.results[0]?revision(draft.results[0] as Record<string,unknown>).site:undefined}
}

export async function placesPrivateResponse(request:Request,env:Bindings,session:ApiIdentity,caps:Capability[]):Promise<Response|null>{
 const url=new URL(request.url),api=url.pathname.startsWith('/api/pane/places'),prefix=api?'/api/pane/places':'/app/places'
 if(url.pathname!==prefix&&!url.pathname.startsWith(prefix+'/'))return null
 const route=url.pathname.slice(prefix.length),db=env.DB,now=Date.now(),actor=session.operator,owner=actor.role==='owner'
 const reading=reads.includes(route),connecting=!api&&['/stripe','/stripe/disconnect'].includes(route)
 if(!reading&&!connecting&&!Object.hasOwn(writes,route))return json({error:'Not found.'},404)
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
   const {live}=await sites(db),event=query.get('event')??''
   if(route==='/events')return json(await listEvents(db,live,{id:query.get('id')??undefined,past:query.get('past')==='true'},now))
   if(route==='/export'){const file=await placesCsv(db,event,now);return file===null?json({error:'No event has this id.'},404):api?json({file:'places.csv',csv:file}):csvResponse(file,'pane-places.csv')}
   const found=route==='/recipients'?await recipients(db,new URL(env.AUTH_ORIGIN).origin,event,query.get('who')??'',now):await listPlaces(db,live,event,{state:query.get('state')??undefined,place:query.get('id')??undefined},now)
   return found?json(found):json({error:'No event or person has this id.'},404)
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
  let event=String(body.event??body.id??''),result:Record<string,unknown>,notice='Saved.'
  if(route==='/stripe'){result=await connectStripe(env,input,now,checks[0]);notice='Stripe connected. A payment counts when Stripe’s signed event arrives.';event=''}
  else if(route==='/stripe/disconnect'){result=await disconnectStripe(db,input,checks[0]);notice='Stripe disconnected. From now on somebody records each payment.';event=''}
  else if(route==='/events/save'){event=await saveEvent(env,input,await sites(db),now,create,checks)
   if(env.PANE_LIVE)await liveCall(env,'/event-pages',{pages:await eventPages(db,now)})
   result=(await listEvents(db,(await sites(db)).live,{id:event},now)).events[0];notice='Event saved.'
  }
  else if(route==='/joining-link'){event=await setJoiningLink(db,input,now,checks);result=(await listEvents(db,(await sites(db)).live,{id:event},now)).events[0];notice='Joining link saved. People with a place see it on their private page now. Pane wrote to nobody.'}
  else if(route==='/attendance')result=await recordAttendance(db,input,now,checks)
  else{
   const recorded=route==='/payment'?await recordPayment(db,input,now,checks):null
   const id=recorded?recorded.place:route==='/add'?await addPerson(db,input,now,create,checks):await changePlace(db,input,now,checks)
   event=(await db.prepare('SELECT event FROM pane_places WHERE id=?').bind(id).first<{event:string}>())!.event
   const {people,attention}=(await listPlaces(db,(await sites(db)).live,event,{place:id},now))!
   result={...people[0],...(recorded?{receipt:recorded.receipt,alreadyRecorded:recorded.alreadyRecorded}:{}),attention}
  }
  if(api&&['/events/save','/add','/change'].includes(route))result={...result,...await justOffered(db,now)}
  return api?json(result):new Response(null,{status:303,headers:{location:'/app/places?'+new URLSearchParams({...(event?{event}:{}),notice})}})
 }catch(error){
  if(error instanceof PlaceChanged)return json({error:error.message+' Read it again.'},409)
  throw error
 }
}

async function screen(env:Bindings,session:ApiIdentity,caps:Capability[],url:URL,now:number){
 const db=env.DB,actor=session.operator,data=permittedDashboard(await dashboardData(db,actor.displayName,actor.role,actor.id),caps,actor)
 data.notice=url.searchParams.get('notice')??undefined
 const known=await sites(db),events=await listEvents(db,known.live,{past:true},now),id=url.searchParams.get('event')
 return document('Places',shell(data,'places',placesScreen({events,selected:id?await listPlaces(db,known.live,id,{},now):null,owner:actor.role==='owner',canChange:caps.includes('inbox:write'),stripeAddress:new URL(stripePath,env.AUTH_ORIGIN).href})),'app',undefined,undefined,data.locale)
}
