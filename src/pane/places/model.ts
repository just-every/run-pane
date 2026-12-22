import type {Site} from '../model'
import {normalizeForms,type FormField,type SiteForm} from '../forms'
import {supportedCurrencies,usDefaults} from '../locale'
import {localInstant,normalizeTimeZone} from '../schedule-time'

export const hour=3600000
/** What happens to a place when this payment is not confirmed in time. */
export const lateChoices=['keep','release','ask'] as const
export type IfLate=typeof lateChoices[number]
/** One payment as the event offers it. A place keeps its own copy once taken. */
export type Price={label:string;cents:number;link?:string;due?:string;dueAt:number|null;dueHours:number;ifLate:IfLate}
/** From when somebody with a place gets the joining link. The company chooses it for each event. */
export const linkChoices=['place','first_payment'] as const
export type LinkWhen=typeof linkChoices[number]
export type EventDate={start:string;end:string}
export type EventState='open'|'closed'|'cancelled'
export type PaneEvent={id:string;page:string;title:string;zone:string;dates:EventDate[];starts_at:number;ends_at:number;closes_at:number
 places:number;currency:string;payments:Price[];questions:FormField[];offer_hours:number;state:EventState;joining_link:string|null;link_when:LinkWhen;version:number;created_at:number;updated_at:number}
export type PlaceState='place'|'waiting'|'offered'|'cancelled'|'released'|'lapsed'
export type Place={id:string;event:string;token:string;name:string;email:string;answers:string;state:PlaceState;position:number;offer_until:number|null;offer_told:number|null
 attended:number|null;reason:string|null;version:number;created_at:number;changed_at:number}
export type Payment={id:string;place:string;part:number;label:string;cents:number;currency:string;link:string|null;due_at:number;if_late:IfLate
 waived_at:number|null;reference:string|null;received:number;refunded:number}

export const storedEvent=(row:Record<string,unknown>)=>({...row,dates:JSON.parse(String(row.dates)),payments:JSON.parse(String(row.payments)),questions:JSON.parse(String(row.questions))}) as PaneEvent

type Input=Record<string,unknown>
export function only(input:Input,fields:string[]){
 const extra=Object.keys(input).find(key=>!fields.includes(key))
 if(extra)throw Error(`Unknown field ${extra}. Use ${fields.join(', ')}.`)
}
export function line(value:unknown,what:string,most=200){
 if(typeof value!=='string'||!value.trim()||value.trim().length>most||/[\u0000-\u001f\u007f]/.test(value))throw Error(`${what} needs one line of text, up to ${most} characters.`)
 return value.trim()
}
export const reasonOf=(value:unknown)=>line(value,'reason',500)
export function whole(value:unknown,what:string,least:number,most:number){
 if(typeof value!=='number'||!Number.isInteger(value)||value<least||value>most)throw Error(`${what} needs a whole number from ${least} to ${most}.`)
 return value
}
export function httpsLink(value:unknown,what:string){
 let url:URL
 try{url=new URL(String(value).replace('{reference}','reference'))}catch{throw Error(`${what} needs a full HTTPS address.`)}
 if(typeof value!=='string'||url.protocol!=='https:'||url.username||url.password||value.length>2000||/[\s"<>]/.test(value))throw Error(`${what} needs a full HTTPS address without a sign-in.`)
 return value
}
export function emailOf(value:unknown){
 const email=typeof value==='string'?value.trim():''
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Enter a complete email address.')
 return email
}

function prices(value:unknown,zone:string):Price[]{
 if(!Array.isArray(value)||value.length>12)throw Error('payments needs a list of up to 12 payments. Send [] when a place costs nothing.')
 return value.map((item:Input,index)=>{
  if(!item||typeof item!=='object')throw Error('Each payment needs a label, cents, a due time and ifLate.')
  only(item,['label','cents','link','due','dueHours','ifLate','dueAt'])
  const name=`Payment ${index+1}`,due=item.due===undefined||item.due===''?undefined:String(item.due)
  if(due===undefined&&item.dueHours===undefined)throw Error(`${name} needs due (local time) or dueHours after the place is taken.`)
  if(due===undefined&&item.dueHours===0&&item.ifLate==='release')throw Error(`${name} would release each place before anybody can pay. Give at least 1 for dueHours, or choose keep or ask.`)
  if(!lateChoices.includes(item.ifLate as IfLate))throw Error(`${name} needs ifLate: keep, release or ask. It is the company’s choice.`)
  return {label:line(item.label,`${name} label`,120),cents:whole(item.cents,`${name} cents`,1,100000000),
   ...(item.link===undefined||item.link===''?{}:{link:httpsLink(item.link,`${name} link`)}),
   ...(due?{due}:{}),dueAt:due?localInstant(due,zone):null,
   // Somebody who takes a place after a fixed date still gets a day to pay.
   dueHours:whole(item.dueHours??24,`${name} dueHours`,0,8760),ifLate:item.ifLate as IfLate}
 })
}

const askable=['text','address','choice','date','consent','phone']
function questions(value:unknown):FormField[]{
 if(value===undefined||Array.isArray(value)&&!value.length)return []
 if(!Array.isArray(value)||value.length>20||value.some((field:Input)=>!field||!askable.includes(String(field.type))))throw Error('questions needs up to 20 questions of type '+askable.join(', ')+'.')
 return normalizeForms([{id:'place',name:'Place',submit:'Send',confirmation:'Thank you.',fields:value.map((field:Input,index)=>({help:'',placeholder:'',required:false,...field,key:'q'+(index+1)}))}])![0].fields
}
/** The visitor's form is an ordinary typed Pane form, checked and drawn by the same code. */
export const placeForm=(event:PaneEvent,waiting:boolean):SiteForm=>({id:'place-'+event.id,name:waiting?'Join the waiting list':'Take a place',submit:waiting?'Join the waiting list':'Take a place',confirmation:'Your place is recorded.',
 fields:[{key:'name',type:'text',label:'Name',help:'',placeholder:'',required:true},{key:'email',type:'email',label:'Email',help:'',placeholder:'',required:true},...event.questions]})

const fields=['id','version','page','title','zone','dates','places','currency','payments','closes','offerHours','questions','state','joiningLinkWhen']
/** A whole event from what was sent, over what is stored. Times are local to the event's own zone. */
export function eventFrom(input:Input,stored:PaneEvent|null,site:Site|undefined,now:number){
 only(input,fields)
 const given=(name:string,kept:unknown)=>input[name]===undefined?kept:input[name]
 for(const name of stored?[]:['page','title','zone','dates','places','payments'])if(input[name]===undefined)throw Error(`A new event needs ${name}.`)
 const zone=normalizeTimeZone(given('zone',stored?.zone)),rows=given('dates',stored?.dates)
 if(!Array.isArray(rows)||!rows.length||rows.length>60)throw Error('dates needs 1 to 60 dates, each with start and end as local times such as 2027-03-01T18:00.')
 const dates=rows.map((row:Input)=>{
  const start=localInstant(row?.start,zone),end=localInstant(row?.end,zone)
  if(end<=start)throw Error('Each date must end after it starts.')
  return {start:String(row.start),end:String(row.end),from:start,to:end}
 }).sort((a,b)=>a.from-b.from)
 const starts=dates[0].from,ends=Math.max(...dates.map(date=>date.to))
 const currency=String(given('currency',stored?.currency??site?.locale?.currency??usDefaults.currency))
 if(!supportedCurrencies.includes(currency))throw Error('currency needs one of '+supportedCurrencies.join(', ')+'.')
 // Without a closing time of its own, an event closes when it starts, also after it moves.
 const closes=input.closes!==undefined?localInstant(input.closes,zone):stored&&stored.closes_at!==stored.starts_at?stored.closes_at:starts
 if(closes>ends)throw Error('The event must close before it ends.')
 const state=String(given('state',stored?.state??'open'))
 if(!['open','closed','cancelled'].includes(state))throw Error('state is open, closed or cancelled.')
 const linkWhen=given('joiningLinkWhen',stored?.link_when??'place') as LinkWhen
 if(!linkChoices.includes(linkWhen))throw Error('joiningLinkWhen is place or first_payment.')
 if(!stored&&starts<=now)throw Error('A new event must start in the future.')
 return {page:String(given('page',stored?.page)).replace(/^\/?site\//,'').replace(/^\/+/,''),title:line(given('title',stored?.title),'title'),zone,dates:dates.map(({start,end})=>({start,end})),starts,ends,closes,
  places:whole(given('places',stored?.places),'places',1,10000),currency,payments:prices(given('payments',stored?.payments),zone),
  questions:input.questions===undefined?stored?.questions??[]:questions(input.questions),offerHours:whole(given('offerHours',stored?.offer_hours??48),'offerHours',1,720),state:state as EventState,linkWhen}
}
