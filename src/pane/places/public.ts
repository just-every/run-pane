import {createHash} from 'node:crypto'
import {runtimeBindings,type Bindings} from '../../auth.server'
import type {Page,Site} from '../model'
import {revision} from '../content'
import {isProtected} from '../access'
import {contactLimited,rejectForm,verifyForm,visitor} from '../form-protection'
import {boundedForm,formMarkup,validateForm,type FormState} from '../forms'
import {liveSnapshot} from '../outage'
import {pagePath} from '../pages'
import {publicPage} from '../public-view'
import {localInstant} from '../schedule-time'
import {styleResponse} from '../style-response'
import {escape,hidden,key} from '../ui/kit'
import {document} from '../views'
import {changePlace,pageExists,PlaceChanged} from './change'
import {placeForm,storedEvent,type PaneEvent,type Payment,type Place} from './model'
import {linkLater} from './message-text'
import {amount,linkWait,open,owes,payAddress,paymentsOf,paymentState} from './money'
import {readEvent,sawOffer,takePlace} from './queue'

const language=(site:Site)=>site.locale?.locale??'en-US'
const cost=(event:PaneEvent)=>event.payments.reduce((sum,payment)=>sum+payment.cents,0)
const when=(event:PaneEvent,locale:string)=>event.dates.map(date=>new Intl.DateTimeFormat(locale,{timeZone:event.zone,weekday:'short',year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
 .formatRange(localInstant(date.start,event.zone),localInstant(date.end,event.zone)))
const moment=(at:number,event:PaneEvent,locale:string)=>new Intl.DateTimeFormat(locale,{timeZone:event.zone,dateStyle:'long',timeStyle:'short'}).format(at)+' ('+event.zone+')'
const dates=(event:PaneEvent,locale:string)=>{const all=when(event,locale);return all.length===1?`<p>${escape(all[0])}</p>`:`<ul>${all.map(date=>`<li>${escape(date)}</li>`).join('')}</ul>`}

type Standing='open'|'waiting'|'closed'|'cancelled'
const standing=(event:PaneEvent,held:number,now:number):Standing=>event.state==='cancelled'?'cancelled':event.state==='closed'||event.closes_at<=now?'closed':held<event.places?'open':event.starts_at>now?'waiting':'closed'
const words=(event:PaneEvent,held:number,now:number)=>{const free=event.places-held;return {open:free<=3?`${free} ${free===1?'place':'places'} left`:'Places available',waiting:'Full. You can join the waiting list.',closed:'Closed for new places.',cancelled:'Cancelled.'}[standing(event,held,now)]}
const held=(db:D1Database,event:string)=>db.prepare("SELECT COUNT(*) AS held FROM pane_places WHERE event=? AND state IN ('place','offered')").bind(event).first<{held:number}>().then(row=>row!.held)

/** What a page shows for the events that stand on it. `known` lists such pages
 * where the website is served from its own copy, so every other page never needs the database. */
export async function placeCards(env:Bindings,site:Site,slug:string,known:string[]|undefined,now=Date.now()):Promise<string>{
 if(known&&!known.includes(slug))return ''
 const read=()=>env.DB.prepare(`SELECT e.*,(SELECT COUNT(*) FROM pane_places p WHERE p.event=e.id AND p.state IN ('place','offered')) AS held FROM pane_events e WHERE e.page=? AND e.ends_at>? ORDER BY e.starts_at,e.id LIMIT 50`).bind(slug,now).all<Record<string,unknown>&{held:number}>()
 let rows
 if(known)try{rows=(await read()).results}catch{return '<section class="contact-section" aria-label="Places"><p class="notice">Places cannot be shown right now. Please try again in a few minutes.</p></section>'}
 else rows=(await read()).results
 if(!rows.length)return ''
 const locale=language(site)
 return `<section class="contact-section" aria-label="Dates and places">${rows.map(row=>{
  const event=storedEvent(row),state=standing(event,row.held,now),total=cost(event)
  return `<article class="place-event"><h2>${escape(event.title)}</h2>${dates(event,locale)}<p>${total?escape(amount(total,event.currency,locale)):'Free'} · ${escape(words(event,row.held,now))}</p>${state==='open'||state==='waiting'?`<p><a class="button" href="${escape(pagePath(site,slug)+'?place='+event.id)}">${state==='open'?'Take a place':'Join the waiting list'}<span class="visually-hidden">: ${escape(event.title)}</span></a></p>`:''}</article>`
 }).join('')}</section>`
}

/** One private or one-event page, in the website's own look. It is never indexed or cached. */
async function page(env:Bindings,site:Site,styles:string,title:string,markup:string,status=200,form=false):Promise<Response>{
 // No page address may contain two hyphens, so this never stands in for a real page.
 const own:Page={id:'place--page',slug:'place--page',title,hidden:true,body:''}
 const response=await styleResponse(await document(title+' · '+site.name,publicPage({...site,pages:[...site.pages,own]},own.slug,'live',true,true,env.TURNSTILE_SITE_KEY,undefined,undefined,undefined,markup+(form?'<script src="/pane-turnstile.js" defer></script><script src="/pane-forms.js" defer></script>':'')),'site',undefined,undefined,language(site)),site,styles)
 const headers=new Headers(response.headers)
 headers.set('cache-control','private, no-store');headers.set('vary','Cookie');headers.set('x-robots-tag','noindex, nofollow')
 if(form)headers.set('content-security-policy',headers.get('content-security-policy')!.replace("script-src 'self'","script-src 'self' https://challenges.cloudflare.com").replace("connect-src 'self'","connect-src 'self' https://challenges.cloudflare.com")+'; frame-src https://challenges.cloudflare.com')
 return new Response(response.body,{status,headers})
}

/** Stands for the price and terms somebody was shown, so nobody agrees to others. */
const shown=(event:PaneEvent)=>createHash('sha256').update(JSON.stringify([event.currency,event.payments.map(({link:_,...payment})=>payment)])).digest('hex').slice(0,16)
const changedTerms='The price or the time to pay has changed. Please look at it again before you decide.'
const terms=(event:PaneEvent,locale:string)=>!event.payments.length?'<p>A place is free of charge.</p>':
 `<p>${escape(amount(cost(event),event.currency,locale))}${event.payments.length>1?` in ${event.payments.length} payments:`:'.'}</p>${event.payments.length>1?`<ul>${event.payments.map(payment=>`<li>${escape(payment.label)}: ${escape(amount(payment.cents,event.currency,locale))}, ${escape(payment.dueAt?'due '+moment(payment.dueAt,event,locale):payment.dueHours?`due within ${payment.dueHours} hours`:'due at once')}</li>`).join('')}</ul>`:''}${event.payments.some(payment=>payment.ifLate==='release')?'<p>A place that is not paid for in time is given to somebody else.</p>':''}`

/** Reached from the page the event stands on, after that page's own access check. */
export async function eventResponse(request:Request,env:Bindings,site:Site,slug:string,styles:string,now=Date.now()):Promise<Response|null>{
 const url=new URL(request.url),id=url.searchParams.get('place')
 // An address may carry a `place` of its own, from an advert or an older page.
 if(id===null||!/^[\w-]{16,80}$/.test(id)||!['GET','HEAD','POST'].includes(request.method))return null
 const event=await readEvent(env.DB,id),locale=language(site)
 // A page that is no longer on the website sells nothing: the address then answers like any missing page.
 if(!event||!pageExists(site,slug))return null
 if(event.page!==slug||event.ends_at<=now)return page(env,site,styles,'Not on offer','<section class="contact-section"><p>This event is not on offer any more.</p></section>',404)
 const show=async(state?:FormState,note='',status=200)=>{
  const taken=await held(env.DB,event.id),current=standing(event,taken,now),form=placeForm(event,current==='waiting')
  const action=pagePath(site,slug)+'?place='+event.id+(current==='waiting'?'&list=waiting':'')+'&terms='+shown(event)
  const body=`<section class="contact-section place-event" aria-label="About this event">${note?`<p class="notice" role="alert">${escape(note)}</p>`:''}${dates(event,locale)}${terms(event,locale)}<p>${escape(words(event,taken,now))}</p>${current==='waiting'?`<p>When a place comes free it is offered in order. An offer stands for ${event.offer_hours} hours.</p>`:''}</section>`
  const response=await page(env,site,styles,event.title,body+(current==='open'||current==='waiting'?formMarkup(form,action,'place:'+event.id,true,env.TURNSTILE_SITE_KEY,state):''),status,true)
  return request.method==='HEAD'?new Response(null,{status,headers:response.headers}):response
 }
 if(request.method!=='POST')return show()
 let fields:FormData
 try{fields=await boundedForm(request)}catch{return Response.json({error:'The form could not be read.'},{status:413})}
 const receipt=String(fields.get('idempotency')??''),binding='place:'+event.id
 if(!/^[a-f0-9-]{36}$/.test(receipt))return Response.json({error:'Invalid submission receipt.'},{status:400})
 const waiting=url.searchParams.get('list')==='waiting',form=placeForm(event,waiting),checked=await validateForm(form,fields,receipt)
 if(checked.state.values.name.length>120)checked.state.errors.name='Shorten this answer.'
 if(Object.keys(checked.state.errors).length)return show(checked.state,'',400)
 if((url.searchParams.get('terms')??shown(event))!==shown(event))return show(checked.state,changedTerms,409)
 if(String(fields.get('website')??''))return rejectForm(env,slug,'honeypot')
 if(await contactLimited(env.DB,binding,await visitor(request,env.SESSION_SECRET),receipt))return rejectForm(env,slug,'rate')
 const verification=await verifyForm(env,String(fields.get('cf-turnstile-response')??''),receipt,binding)
 if(verification!=='verified')return rejectForm(env,slug,verification)
 if(await contactLimited(env.DB,binding,undefined,receipt))return rejectForm(env,slug,'rate')
 const answers=event.questions.map(field=>({label:field.label,value:checked.state.values[field.key]??''}))
 const place=await takePlace(env.DB,{id:receipt,event:event.id,name:checked.name,email:checked.email,answers,waiting,reason:null},now)
 if(place)return new Response(null,{status:303,headers:{location:'/place/'+place.token,'cache-control':'private, no-store'}})
 // Whoever types an address may not be its owner, so nothing here says that it is on the list.
 const current=standing(event,await held(env.DB,event.id),now)
 return show(checked.state,current==='closed'||current==='cancelled'?'No place can be taken any more.':current==='waiting'&&!waiting?'The last place has just gone. Your answers are kept. You can join the waiting list.'
  :'We could not record this with these details. If you asked for a place before, use the private page you were given then. Otherwise please write to us.',409)
}

async function currentSite(env:Bindings):Promise<{site:Site;id:string}|null>{
 if(env.PANE_LIVE)return liveSnapshot(env)
 const row=await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 return row?revision(row):null
}
const button=(action:string,label:string,version:number,extra='')=>`<form method="post" class="contact-form">${key()}${extra}${hidden('action',action)}${hidden('version',String(version))}<button type="submit">${escape(label)}</button></form>`
function personal(event:PaneEvent,place:Place,payments:Payment[],locale:string,company:string,now:number,line:number){
 const over=event.ends_at<=now,off=event.state==='cancelled'
 const state=off?'This event is cancelled.':{place:over?'This event is over.':'You have a place.',waiting:`You are number ${line} on the waiting list. This page tells you when a place is offered to you.`,
  offered:`A place is yours if you accept it by ${moment(place.offer_until??now,event,locale)}.`,cancelled:'Your place is cancelled.',released:'You are not on the list for this event any more.',lapsed:'The offer ran out, and the place went to the next person.'}[place.state]
 const pay=owes(event,place)&&payments.length?`<h2>Payments</h2><ul>${payments.map(payment=>{
  const known=paymentState(payment),left=open(payment),address=left?payAddress(payment):null
  const said=known==='received'?'received':known==='waived'?'nothing more to pay':known==='refunded'||known==='part refunded'?`${amount(payment.refunded,payment.currency,locale)} refunded`:`${known==='part received'?amount(payment.received,payment.currency,locale)+' received, '+amount(left,payment.currency,locale)+' to come':'not confirmed yet'}, due ${moment(payment.due_at,event,locale)}`
  return `<li><p>${escape(payment.label)}: ${escape(amount(payment.cents,payment.currency,locale))}, ${escape(said)}.</p>${address?`<p><a class="button" href="${escape(address)}" rel="noopener">Pay ${escape(payment.label)}</a></p><p>You pay this on ${escape(company)}’s own payment page.</p>`
   :left?`<p>There is no payment link here for ${known==='part received'?'the rest':'this payment'}. If ${escape(company)} has not told you how to pay it, please ask them.</p>`:''}</li>`
 }).join('')}</ul>${payments.some(payment=>open(payment)>0)?`<p>A payment shows here once it is confirmed, which can take a while. If you have paid already, do not pay again.</p>`:''}`:''
 // Money for a place somebody does not have must never go unsaid on their page.
 const past=owes(event,place)?[]:payments.filter(payment=>payment.received>0)
 const settled=past.length?`<h2>Payments</h2><ul>${past.map(payment=>`<li>${escape(payment.label)}: ${escape(amount(payment.received,payment.currency,locale))} received${payment.refunded?`, ${escape(amount(payment.refunded,payment.currency,locale))} refunded`:''}.</li>`).join('')}</ul>${past.some(payment=>payment.received>payment.refunded)?`<p>Please write to ${escape(company)} about a refund.</p>`:''}`:''
 const wait=linkWait(event,payments)
 const join=place.state==='place'&&!off&&!over&&event.joining_link?`<h2>Joining</h2>${wait?`<p>${escape(linkLater(wait,payments[0]))}</p>`:`<p><a class="button" href="${escape(event.joining_link)}" rel="noopener noreferrer">Open the joining link</a></p><p>Everybody who takes part uses this link, so please do not pass it on. It can change, so come back to this page on the day.</p>`}`:''
 const active=!off&&event.starts_at>now
 return `<section class="contact-section place-event" aria-label="Your place"><p>${escape(place.name)}</p>${dates(event,locale)}<p class="notice" role="status">${escape(state)}</p>${place.state==='offered'&&active?terms(event,locale)+button('accept_offer','Accept the place',place.version,hidden('terms',shown(event))):''}${pay}${settled}${join}${active&&['place','waiting','offered'].includes(place.state)?`<details><summary>${place.state==='place'?'Cancel my place':place.state==='offered'?'Decline the place':'Leave the waiting list'}</summary><p>${payments.some(payment=>payment.received>payment.refunded)?`This page moves no money. ${escape(company)} decides about a refund.`:'The place goes to the next person.'}</p>${button('cancel',place.state==='place'?'Cancel my place now':place.state==='offered'?'Decline now':'Leave now',place.version)}</details>`:''}<p class="help">Keep the address of this page private. It opens your place without a sign-in.</p></section>`
}

/** The person's own page. Its address is the proof, so it answers the same to anybody who does not have it. */
export async function placeResponse(request:Request,original:Bindings,now=Date.now()):Promise<Response|null>{
 const url=new URL(request.url),token=/^\/place\/([a-f0-9]{48})$/.exec(url.pathname)?.[1]
 if(!url.pathname.startsWith('/place/'))return null
 const env=runtimeBindings(original),origin=new URL(env.AUTH_ORIGIN).origin
 if(!['GET','HEAD','POST'].includes(request.method))return new Response(null,{status:405})
 if(request.method==='POST'&&(url.origin!==origin||request.headers.get('Origin')!==origin))return Response.json({error:'Same-origin request required.'},{status:403})
 const live=await currentSite(env)
 if(!live)return null
 const styles='/site?pane-revision='+live.id,locale=language(live.site)
 const read=()=>token?env.DB.prepare('SELECT * FROM pane_places WHERE token=?').bind(token).first<Place>():null
 let place=await read(),note=''
 // While the website is closed, its menu stays closed too, and an address that proves nothing learns not even its name.
 const closed=isProtected(live.site),site=closed?{...live.site,pages:[],navigation:undefined}:live.site
 if(!place&&closed)return new Response('Page not found',{status:404,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'private, no-store','x-robots-tag':'noindex, nofollow'}})
 if(!place)return page(env,site,styles,'Page not found','<section class="contact-section"><p>No place has this address. Check that you copied all of it.</p></section>',404)
 if(request.method==='POST'){
  let fields:FormData
  try{fields=await boundedForm(request,20000)}catch{return Response.json({error:'The form could not be read.'},{status:413})}
  const action=String(fields.get('action')??'')
  if(!['accept_offer','cancel'].includes(action))return Response.json({error:'Unknown action.'},{status:400})
  const event=(await readEvent(env.DB,place.event))!,current=shown(event)
  // The page shows no button any more, and an old copy of it decides nothing about an event that is under way, over or called off.
  if(event.state==='cancelled'||event.starts_at<=now)note='That is not possible any more. This is how your place stands now.'
  else if(action==='accept_offer'&&(fields.get('terms')??current)!==current)note=changedTerms
  else try{
   await changePlace(env.DB,{id:place.id,version:Number(fields.get('version')),action,reason:action==='cancel'?'The person cancelled on their page.':'The person accepted on their page.'},now,[])
   return new Response(null,{status:303,headers:{location:url.pathname,'cache-control':'private, no-store'}})
  }catch(error){note=error instanceof PlaceChanged?'Your place changed in the meantime. This is how it stands now.':'That is not possible any more. This is how your place stands now.'}
  place=(await read())!
 }
 const event=(await readEvent(env.DB,place.event))!
 // A mail scanner that only asks whether the address answers has not read it.
 if(request.method==='GET'&&place.state==='offered'&&place.offer_told===null&&event.state!=='cancelled')place=await sawOffer(env.DB,place,now)
 const payments=(await paymentsOf(env.DB,'x.place=?',place.id).all<Payment>()).results
 const line=place.state==='waiting'?(await env.DB.prepare("SELECT COUNT(*) AS ahead FROM pane_places WHERE event=? AND state='waiting' AND (position,id)<=(?,?)").bind(event.id,place.position,place.id).first<{ahead:number}>())!.ahead:0
 const response=await page(env,site,styles,event.title,(note?`<section class="contact-section"><p class="notice" role="alert">${escape(note)}</p></section>`:'')+personal(event,place,payments,locale,live.site.name,now,line),note?409:200)
 return request.method==='HEAD'?new Response(null,{status:response.status,headers:response.headers}):response
}
