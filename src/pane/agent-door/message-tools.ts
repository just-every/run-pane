import {ToolRefusal,type ToolContext} from '../../modules/agent-door/index.ts'
import {sendable} from '../places/message-send'
import {added,audiences,groupWords,linkFor,toWhom,type Who} from '../places/message-text'
import {dateLines,forInbox} from './place-summaries'
import type {Args,Summary} from './summaries'
import {text,type Facts,type Tool} from './tool'
import {waiting} from './waiting'

const clauses=['CMS-009','LINK-002'],scope='pane:places.message'
const people=(measure:number):Facts[number]=>({class:'sensitive',facts:{measure:Math.max(1,measure),kind:'attendees'}})
const onList=async(ctx:ToolContext,event:unknown)=>(await ctx.db.prepare('SELECT COUNT(*) AS total FROM pane_places WHERE event=?').bind(String(event??'')).first<{total:number}>())!.total

/** Refuse a message that can no longer go out before anybody is asked for a yes. */
async function open(args:Args,ctx:ToolContext){
 const found=await sendable(ctx.db,args.id,ctx.now())
 if('refusal' in found)throw new ToolRefusal('changed',found.refusal,{next:'Read pane.places.messages, or prepare the message again.'})
 if(!found.waiting.length)throw new ToolRefusal('already_sent','Nobody on this message is left to write to.',{next:'Read the result for each person with pane.places.messages. Nothing was sent now.'})
 return found
}
/** The whole message and everybody on it. A yes covers exactly these people and this text. */
const summary:Summary=async(args,ctx)=>{
 await forInbox(ctx)
 const {message,event,waiting:left}=await open(args,ctx),link=linkFor(message.facts,message.who),extra=added(message.body,message.facts,message.who)
 return {target:{id:message.id,name:event.title},recipients:left.map(person=>`${person.name}, ${person.email}`),
  items:[`Send this mail once to each of ${left.length} ${left.length===1?'person':'people'}. At that moment each one still ${groupWords[message.who]}, or gets nothing.`,`Event: ${event.title}`,...dateLines(event),...(message.facts.state==='cancelled'?['This event is cancelled.']:[]),
   `Subject: ${message.subject}`,...message.body.split('\n').filter(line=>line.trim()),...(link?[`Joining link: ${link}`,...(message.facts.paid?['Only people whose first payment is settled get the link. The others read when their page shows it.']:[])]:[]),...(extra.length?[`Pane adds for each person: ${extra.join('. ')}.`]:[])]}
}

const send:Tool={name:'pane.places.send_message',title:'Send a message to people on a list',scope,route:{grant:'places',method:'POST',path:'/places/messages/send'},clauses,classes:['external','sensitive'],
 // Counts only. The summary refuses, because only its reason reaches the agent after a yes.
 facts:async(args,ctx)=>{const {total}=(await ctx.db.prepare("SELECT COUNT(*) AS total FROM pane_place_mail WHERE message=? AND status='prepared'").bind(String(args.id??'')).first<{total:number}>())!;return [{class:'external',facts:{measure:Math.max(1,total),counterparty:'known'}},people(total)]},
 input:(args,ctx)=>({...args,idempotency:ctx.operationId}),summary,kind:'message',properties:{id:text('Message id from pane.places.prepare_message.')},required:['id'],
 description:'Email a prepared message, once to each person on it, each with their own private page. Before each mail Pane checks again that the person is still in the group: changedSincePrepared says who was left out for that and who joined since and got nothing. When the date, the joining link or the state of the event changed, nobody is written to and you prepare it again. '+
  'people gives the result for each person. accepted: the mail service took it, which does not prove that it was read. refused: it did not. unknown: nobody knows whether it went out, and Pane never sends it again by itself: ask that person before you write the same to them again. not tried: nothing left, with the reason. stopped says why the call ended early: call again with the same id and a new idempotency_key, and nobody gets it twice.'}

export const messageTools:Tool[]=[
 {name:'pane.places.prepare_message',title:'Write a message to people on a list',scope,route:{grant:'places',method:'POST',path:'/places/messages/prepare'},clauses,classes:['standard','sensitive'],
  facts:async(args,ctx)=>[{class:'standard',facts:{measure:1}},people(await onList(ctx,args.event))],input:(args,ctx)=>({...args,idempotency:ctx.operationId}),kind:'event',untrusted:true,
  summary:async(args,ctx)=>{await forInbox(ctx);return {target:{id:args.event},items:['Write a private message and send nothing',toWhom(args.who as Who,Array.isArray(args.people)?args.people.length:null),'Subject: '+args.subject]}},
  properties:{event:text('Event id from pane.places.events.'),who:{type:'string',enum:[...audiences],description:'place has a place, whether paid or not. owing has a place and an open payment. late has one that is overdue. waiting is on the waiting list. offered must be told that a place is theirs. Nobody who cancelled or was released is in any of them.'},
   people:{type:'array',minItems:1,maxItems:500,items:{type:'string'},description:'Only these person ids of that group, such as people who joined after the last message. Leave it out for the whole group.'},
   subject:text('One line.',{maxLength:200}),text:text('Plain text, the same for everybody. Pane fills in {name} as it is on the list, {page} for the person’s own private page, {joiningLink} with who place, {payments} with who owing or late (what is open, when it is due and where to pay), and {offerUntil} with who offered. Leave one out and Pane adds it below the text, except {name}. With who place Pane also adds what is still open to pay, for each person who has something open.',{maxLength:10000})},required:['event','who','subject','text'],
  description:'Write one message to people about the place they have, owe for, wait for or were offered on one event: the joining link, a new time, a class called off, a payment still open. It is not for newsletters or offers of other things: nobody on this list asked for those. Sends nothing. It returns recipients, exactly who would get it, and sample, exactly what the first of them would see. Read both, then call pane.places.send_message. '+
   'The joining link goes only to people with a place, so never write it for others. Where the event shows it after the first payment (joiningLinkWhen), write {joiningLink}: Pane fills it in for people whose first payment is settled and tells the others when their page shows it. withoutJoiningLink names those and why. pane.places.events says under mail whether mail is set up here: when it is off, this tool refuses and you use pane.places.recipients with the company’s mail tool.'},
 send,
 {name:'pane.places.messages',title:'Read messages and their results',scope:'pane:places.read',route:{grant:'places',method:'GET',path:'/places/messages'},readOnly:true,untrusted:true,clauses,classes:['standard','sensitive'],
  facts:async(args,ctx)=>[{class:'standard',facts:{measure:1}},people(await onList(ctx,args.event))],output:async(result,_,ctx)=>({...result,...await waiting([send],undefined,ctx)}),
  properties:{event:text('Event id from pane.places.events.'),id:text('One message id, to read the result for everybody on it.')},required:['event'],
  description:'Read the messages Pane sent to the people of one event, the latest first, with how many mails were accepted, refused, unknown or not tried. notAccepted names everybody without an accepted mail and why. Where the result is unknown, ask the person before you write the same to them again. withoutJoiningLink names who got the mail without the link. waiting lists messages you asked to send that a person has not approved yet, with the arguments to repeat: the same idempotency_key reads the result after the yes, and a new one would ask the person a second time.'},
]
