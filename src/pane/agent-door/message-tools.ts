import {ToolRefusal,type ToolContext} from '../../modules/agent-door/index.ts'
import {sendable} from '../places/message-send'
import {stopsOf,stopWhy} from '../stops/stops'
import {aboutPlace,added,audiences,endedDays,groupWords,hasLeft,linkFor,toWhom,type Who} from '../places/message-text'
import {messaged} from './outcomes'
import {dateLines,forInbox,typed} from './place-summaries'
import {asked,type Args,type Summary} from './summaries'
import {messages} from './standing'
import {live,text,type Facts,type Tool} from './tool'
import {waiting} from './waiting'

const clauses=['CMS-009','LINK-002'],scope='pane:places.message'
const people=(measure:number):Facts[number]=>({class:'sensitive',facts:{measure:Math.max(1,measure),kind:'attendees'}})
const onList=async(ctx:ToolContext,event:unknown)=>(await ctx.db.prepare('SELECT COUNT(*) AS total FROM pane_places WHERE event=?').bind(String(event??'')).first<{total:number}>())!.total

/** Refuse a message that can no longer go out before anybody is asked for a yes. */
async function open(args:Args,ctx:ToolContext){
 const found=await sendable(ctx.db,args.id,ctx.now())
 if('refusal' in found)throw new ToolRefusal('changed',found.refusal,{next:'Read pane.places.messages, or prepare the message again.'})
 if(!found.waiting.length)throw new ToolRefusal('already_sent','Nobody on this message is left to write to.',{next:'Read the result for each person with pane.places.messages. Nothing was sent now.'})
 const stops=aboutPlace(found.message.who)?new Map():await stopsOf(ctx.db,found.waiting.map(person=>person.email))
 if(found.waiting.every(person=>stops.has(person.email)))throw new ToolRefusal('said_stop',found.waiting.slice(0,5).map(person=>`${person.id}: ${stopWhy(stops.get(person.email)!)}`).join(' '),{next:'Nobody else is left on this message. Do not write to these people about it from any tool.'})
 return found
}
const stopped=' Whoever told the company to stop writing gets nothing either.'
/** The whole message and everybody on it. A yes covers exactly these people and this text. */
const summary:Summary=async(args,ctx)=>{
 await forInbox(ctx)
 const {message,event,sets,waiting:left}=await open(args,ctx),link=linkFor(message.facts,message.who),extra=added(message.body,message.facts,message.who),paid=message.facts.paid
 // It holds for every one of these mails. A request from before it was said here is held to what it showed.
 const shown=aboutPlace(message.who)?null:await asked(args,ctx),stops=!aboutPlace(message.who)&&(!shown||shown.some(line=>line.endsWith(stopped)))
 return {target:{id:message.id,name:event.title},recipients:left.map(person=>`${typed(person.name)}, ${person.email}`),text:message.body,
  items:[...(sets?[`First set the new joining link: ${link}`,event.joining_link?`It replaces: ${event.joining_link}`:'The event has none yet.',
   `Everybody with a place then sees it on their own page${paid?', once their first payment is settled':''}, also somebody who gets no mail. If it cannot be set, no mail is sent.`]:[]),
   `${sets?'Then send':'Send'} this mail once to each of ${left.length} ${left.length===1?'person':'people'}. ${hasLeft(message.who)?`Each one ${groupWords[message.who]}. Whoever this is not true for at that moment gets nothing.`:`At that moment each one still ${groupWords[message.who]}, or gets nothing.`}${stops?stopped:''}`,`Event: ${event.title}`,...dateLines(event),...(message.facts.state==='cancelled'?['This event is cancelled.']:[]),
   `Subject: ${message.subject}`,...(link?[...(sets?[]:[`Joining link: ${link}`]),...(paid?['Only people whose first payment is settled get the link. The others read when their page shows it.']:[])]:[]),...(extra.length?[`Pane adds for each person: ${extra.join('. ')}.`]:[])]}
}

const send:Tool={name:'pane.places.send_message',title:'Send a message to people on a list',scope,route:{grant:'places',method:'POST',path:'/places/messages/send'},clauses,classes:['external','sensitive','live'],
 // Counts only. The summary refuses, because only its reason reaches the agent after a yes.
 // A message that sets the joining link also counts as the change that pane.places.set_link is.
 facts:async(args,ctx)=>{const {total,sets}=(await ctx.db.prepare("SELECT (SELECT COUNT(*) FROM pane_place_mail WHERE message=?1 AND status='prepared') AS total,EXISTS(SELECT 1 FROM pane_place_messages WHERE id=?1 AND started_at IS NULL AND json_extract(facts,'$.sets') IS NOT NULL) AS sets").bind(String(args.id??'')).first<{total:number;sets:number}>())!;return [{class:'external',facts:{measure:Math.max(1,total),counterparty:'known'}},people(total),...(sets?[live]:[])]},
 input:(args,ctx)=>({...args,idempotency:ctx.operationId}),summary,did:messaged,kind:'message',standing:messages,untrusted:true,properties:{id:text('Message id from pane.places.prepare_message.')},required:['id'],
 description:'Email a prepared message, once to each person on it, each with their own private page. Where the message carries setJoiningLink, this first sets that link on the event and then sends: one call and one approval for both, and joiningLinkSet in the answer says that it is set. If the link cannot be set, nobody is written to. Before each mail Pane checks again that the person is still in the group: changedSincePrepared says who was left out for that and who joined since and got nothing. When the date, the joining link or the state of the event changed, nobody is written to and you prepare it again. '+
  'people gives the result for each person. accepted: the mail service took it, which proves neither that it was sent nor that it was read. Where a person has a messageKey, next says where to read the outcome. refused: it did not take it. Mail to place, owing and late also reaches people who opted out of the company’s mail. Mail to any other group does not, so somebody there who opted out is refused, and why says so, or that this may be the cause where the mail service names none. unknown: nobody knows whether it went out, and Pane never sends it again by itself: ask that person before you write the same to them again. not tried: nothing left, with the reason. result unknown in place of the counts: mails left and Pane cannot read what became of them. Read them with pane.places.messages. stopped says why the call ended early: call again with the same id and a new idempotency_key, and nobody gets it twice.'}

export const messageTools:Tool[]=[
 {name:'pane.places.prepare_message',title:'Write a message to people on a list',scope,route:{grant:'places',method:'POST',path:'/places/messages/prepare'},clauses,classes:['standard','sensitive'],
  facts:async(args,ctx)=>[{class:'standard',facts:{measure:1}},people(await onList(ctx,args.event))],input:(args,ctx)=>({...args,idempotency:ctx.operationId}),kind:'event',untrusted:true,
  summary:async(args,ctx)=>{await forInbox(ctx);return {target:{id:args.event},items:['Write a private message and send nothing',toWhom(args.who as Who,Array.isArray(args.people)?args.people.length:null),...(args.setJoiningLink?['With a new joining link, which this does not set yet: '+args.setJoiningLink]:[]),'Subject: '+args.subject]}},
  properties:{event:text('Event id from pane.places.events.'),who:{type:'string',enum:[...audiences],description:`place has a place, whether paid or not. owing has a place and an open payment. late has one that is overdue. waiting is on the waiting list. offered must be told that a place is theirs. cancelled, released (the company gave the place away, or it was not paid for in time) and lapsed (an offer not taken in time) are people who lost that place: tell them about it, such as a refund on its way. They never get the joining link. Whoever is on the list again is left out, and so is an end more than ${endedDays} days ago once no money is left to settle: leftOut names them.`},
   setJoiningLink:text('With who place: the new HTTPS joining link this message is about. Nothing is set now. pane.places.send_message sets it and then sends the message, with one approval for both. Leave it out when the link stays. Needs pane:places.write as well.'),
   people:{type:'array',minItems:1,maxItems:500,items:{type:'string'},description:'Only these person ids of that group, such as people who joined after the last message. Leave it out for the whole group.'},
   subject:text('One line.',{maxLength:200}),text:text('Plain text, the same for everybody. Pane fills in {name} as it is on the list, {page} for the person’s own private page, {joiningLink} with who place, {payments} with who owing or late (what is open, when it is due and where to pay), and {offerUntil} with who offered. Leave one out and Pane adds it below the text, except {name}. With who place Pane also adds what is still open to pay, for each person who has something open.',{maxLength:10000})},required:['event','who','subject','text'],
  description:'Write one message to people about the place they have, owe for, wait for, were offered or lost on one event: the joining link, a new time, a class called off, a payment still open, a refund. It is not for newsletters or offers of other things: nobody on this list asked for those. A message to place, owing or late also reaches people who opted out of the company’s mail, because it is about a place they hold or money they owe for it. So it carries no offer and no news, not even one line. A message to waiting, offered, cancelled, released or lapsed goes as ordinary mail and does not reach them: saidStop names whoever Pane leaves out for that, with when and where they said it. Write no footer, postal address or unsubscribe link: mail through the company’s Business gets them there, and mail.footer in the answer says so. Sends nothing. It returns recipients, exactly who would get it, and sample, exactly what the first of them would see. Read both, then call pane.places.send_message. '+
   'When the joining link is new or changes, send it here as setJoiningLink instead of calling pane.places.set_link first: the owner then decides about the link and the message together, once. The joining link goes only to people with a place, so never write it for others. Where the event shows it after the first payment (joiningLinkWhen), write {joiningLink}: Pane fills it in for people whose first payment is settled and tells the others when their page shows it. withoutJoiningLink names those and why. pane.places.events says under mail whether mail is set up here: when it is off, this tool refuses and you use pane.places.recipients with the company’s mail tool.'},
 send,
 {name:'pane.places.messages',title:'Read messages and their results',scope:'pane:places.read',route:{grant:'places',method:'GET',path:'/places/messages'},readOnly:true,untrusted:true,clauses,classes:['standard','sensitive'],
  facts:async(args,ctx)=>[{class:'standard',facts:{measure:1}},people(await onList(ctx,args.event))],output:async(result,_,ctx)=>({...result,...await waiting([send],()=>true,ctx)}),
  properties:{event:text('Event id from pane.places.events.'),id:text('One message id, to read the result for everybody on it.')},required:['event'],
  description:'Read the messages Pane sent to the people of one event, the latest first, with how many mails were accepted, refused, unknown or not tried. accepted is not yet sent: meaning says where to read the outcome of mail through the company’s Business. notAccepted names everybody without an accepted mail and why. Where the result is unknown, ask the person before you write the same to them again. withoutJoiningLink names who got the mail without the link. waiting lists messages you asked to send that a person has not approved yet, with the arguments to repeat: the same idempotency_key reads the result after the yes, and a new one would ask the person a second time.'},
]
