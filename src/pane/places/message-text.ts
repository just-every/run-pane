import {localAt} from '../schedule-time'
import {escape} from '../ui/kit'
import type {PaneEvent,Payment,Place} from './model'
import {amount,late,linkWait,open,owes,payAddress,type LinkWait} from './money'

/** Whom a message can be for. People without a place, a wait or an offer have nothing here to be told about. */
export const audiences=['place','owing','late','waiting','offered'] as const
export type Who=typeof audiences[number]
export const groupWords:Record<Who,string>={place:'has a place',owing:'has a place and an open payment',late:'has a place and an overdue payment',waiting:'is on the waiting list',offered:'is offered a place'}
/** Who gets it, in words: the whole group, or how many the writer picked out of it. */
export const toWhom=(who:Who,chosen:number|null)=>chosen===null?`To everybody who ${groupWords[who]}`:`To ${chosen} chosen ${chosen===1?'person':'people'}, each one who ${groupWords[who]}`

/** What the text rests on. When one of these changes, the message is out of date. */
export type EventFacts={title:string;state:string;zone:string;dates:string;link:string|null;over:boolean
 /** The link goes only to people whose first payment is settled. Left out where everybody with a place gets it. */
 paid?:true}
export const factsOf=(event:PaneEvent,now:number):EventFacts=>({title:event.title,state:event.state==='cancelled'?'cancelled':'on',zone:event.zone,dates:JSON.stringify(event.dates),link:event.joining_link,over:event.ends_at<=now,...(event.link_when==='first_payment'?{paid:true as const}:{})})
export function changedFacts(before:EventFacts,after:EventFacts){
 const words:Record<keyof EventFacts,string>={title:'the title',state:'whether it is cancelled',zone:'the time zone',dates:'the dates',link:'the joining link',over:'it is over now',paid:'who gets the joining link'}
 return (Object.keys(words) as (keyof EventFacts)[]).filter(key=>before[key]!==after[key]).map(key=>words[key])
}
/** Only people with a place on an event that still takes place get the link. Each letter looks at the payment too. */
export const linkFor=(facts:EventFacts,who:Who)=>who==='place'&&facts.state!=='cancelled'&&!facts.over?facts.link:null
/** What somebody reads instead of the link, on their page and in a mail. */
export const linkLater=(wait:LinkWait,first:Payment)=>wait==='refunded'?`Your first payment (${first.label}) was refunded, so the joining link is not shown to you.`
 :`The joining link shows on your own page as soon as ${wait==='part received'?'all of ':''}your first payment (${first.label}) is confirmed.`
/** Kept with a mail that left without the link, and read back from there. */
export const withoutLink='Without the joining link: the first payment was not settled.'

const marks:Record<string,Who[]>={name:[...audiences],page:[...audiences],joiningLink:['place'],payments:['owing','late'],offerUntil:['offered']}
export const marksFor=(who:Who)=>Object.keys(marks).filter(mark=>marks[mark].includes(who)).map(mark=>`{${mark}}`)

/** The text as it is kept. A part that belongs to each person must come from Pane, never from the writer:
 * one private page in the text would open that person's place to everybody. */
export function checkedText(subject:string,text:string,who:Who,event:PaneEvent,facts:EventFacts){
 for(const [whole,mark] of (subject+'\n'+text).matchAll(/\{([^{}\n]{0,60})\}/g))
  if(!marks[mark]?.includes(who))throw Error(`${whole} cannot be filled in for people with who ${who}. Use ${marksFor(who).join(', ')}, or write the words themselves.`)
 for(const mark of ['page','joiningLink','payments'])if(subject.includes(`{${mark}}`))throw Error(`{${mark}} belongs in the text, not in the subject.`)
 if(/\/place\/[a-f0-9]{48}/.test(subject+text))throw Error('The text holds one person’s private page. Write {page}: Pane puts each person’s own page there.')
 const link=event.joining_link
 // The same address opens the class without its https:// too.
 const bare=link?.replace(/^https?:\/\//i,'')??'',known=(/[/?]/.test(bare)?bare:link??'').toLowerCase(),holds=(words:string)=>!!known&&words.toLowerCase().includes(known)
 if(holds(subject))throw Error('The joining link belongs in the text, not in the subject.')
 if(holds(text)||text.includes('{joiningLink}')){
  if(who!=='place')throw Error('The joining link goes only to people with a place, so it cannot be in this text.')
  if(!link)throw Error('This event has no joining link yet. Set it with pane.places.set_link first.')
  if(!linkFor(facts,who))throw Error(`This event is ${facts.over?'over':'cancelled'}, so its joining link is not sent any more.`)
 }
 const kept=link?text.replaceAll(link,'{joiningLink}'):text
 // Pane can hold back only the link that it fills in itself.
 if(facts.paid&&holds(kept))throw Error('On this event the joining link goes only to people whose first payment is settled. Write {joiningLink} where it belongs: Pane fills it in for them, and tells the others when their page shows it.')
 return kept
}
/** In plain words, what Pane puts below the text because the text does not place it itself. */
export function added(text:string,facts:EventFacts,who:Who){
 const on=facts.state!=='cancelled',missing=(mark:string)=>on&&!text.includes(`{${mark}}`)
 return [...(linkFor(facts,who)&&missing('joiningLink')?[facts.paid?'The joining link, or for somebody whose first payment is not settled when their page shows it':'The joining link']:[]),
  ...(['place','owing','late'].includes(who)&&missing('payments')?[who==='place'?'For somebody with an open payment what is still to pay, by when and where':'What this person still has to pay, by when and where']:[]),
  ...(who==='offered'&&missing('offerUntil')?['Until when the offered place can be accepted']:[]),
  ...(!text.includes('{page}')?['The person’s own private page']:[])]
}

// A visitor types this name with any email address. A name that carries an address of a website is not repeated to anybody.
const greeting=(name:string)=>/:\/\/|@|www\.|\.\p{L}{2,}(?![\p{L}\p{N}])/iu.test(name)?'there':name

/** Exactly the mail one person gets. */
export function letter(message:{subject:string;body:string;who:Who},facts:EventFacts,event:PaneEvent,place:Place,payments:Payment[],origin:string,now:number){
 const local=(at:number)=>localAt(at,event.zone).replace('T',' ')+' '+event.zone,link=linkFor(facts,message.who),wait=link?linkWait(event,payments):null,page=origin+'/place/'+place.token
 // A cancelled event asks nobody to pay and has no place to accept.
 const owing=!owes(event,place)?[]:payments.filter(payment=>open(payment)>0&&(message.who!=='late'||late(payment,now)))
 const values:Record<string,string>={name:greeting(place.name),page,joiningLink:wait?linkLater(wait,payments[0]):link??'',offerUntil:place.offer_until?local(place.offer_until):'',
  payments:owing.map(payment=>{const address=payAddress(payment);return `${payment.label}: ${amount(open(payment),payment.currency)}, due ${local(payment.due_at)}${address?`\nPay here: ${address}`:''}`}).join('\n')}
 const fill=(text:string)=>text.replace(/\{(\w+)\}/g,(whole,mark)=>Object.hasOwn(values,mark)?values[mark]:whole)
 const missing=(mark:string)=>!message.body.includes(`{${mark}}`)
 const text=[fill(message.body),
  ...(link&&missing('joiningLink')?[wait?values.joiningLink:'Joining link: '+link]:[]),
  ...(owing.length&&missing('payments')?['Not confirmed yet:\n'+values.payments+'\nIf you have paid already, do not pay again.']:[]),
  ...(message.who==='offered'&&facts.state!=='cancelled'&&missing('offerUntil')?['You can accept the place until '+values.offerUntil+'.']:[]),
  ...(missing('page')?['Your own page for this place: '+page]:[])].join('\n\n')
 return {to:place.email,subject:fill(message.subject),text,wait,html:'<p>'+escape(text).replaceAll('\n','<br>')+'</p>'}
}
