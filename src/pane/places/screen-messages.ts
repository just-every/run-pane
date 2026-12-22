import {escape} from '../ui/kit'
import {toWhom} from './message-text'
import type {MailState,readMessages} from './messages'

type Messages=NonNullable<Awaited<ReturnType<typeof readMessages>>>['messages']
const moment=(iso:string)=>escape(iso.slice(0,16).replace('T',' ')+' UTC')
const numbers=(message:Messages[number])=>[[message.accepted,'accepted'],[message.refused,'refused'],[message.unknown,'unknown'],[message.notTried,'not tried']].filter(([count])=>count).map(([count,label])=>`${count} ${label}`).join(' · ')

/** What was written to the people of this event, and what became of each mail. Agents write; this only shows. */
export function messagesSection(messages:Messages,mail:MailState){
 return `<section class="card" aria-label="Messages"><h2>Messages</h2>${messages.length?`<ul>${messages.map(message=>`<li><details><summary>${escape(message.subject)} · ${numbers(message)}</summary><p>${message.startedAt?`${moment(message.startedAt)}, by ${escape(message.by)}`:message.state==='from a backup'?'From a backup':`Written ${moment(message.preparedAt)} and not sent`}. ${escape(toWhom(message.who,message.chosen?message.total:null))}.</p><p class="plain-text">${escape(message.text)}</p>${message.joiningLink?`<p>Joining link in this mail: ${escape(message.joiningLink)}${message.setsJoiningLink?` (${message.setsJoiningLink})`:''}</p>`:''}${message.people?`<ul>${message.people.map(person=>`<li><strong>${escape(person.name)}</strong>${person.email?' · '+escape(person.email):''}: ${escape(person.result)}${person.why?`. ${escape(person.why)}`:''}${person.next?` <strong>${escape(person.next)}</strong>`:''}</li>`).join('')}</ul>`:''}</details></li>`).join('')}</ul><p class="help">Accepted means the mail service took it, not that it was read. Unknown means nobody knows whether it went out. Pane never sends those again by itself.</p>`:'<p>Nobody was written to about this event.</p>'}${mail.state==='on'?`<p class="help">Your agent can write to the people on this list. Answers go to ${escape(mail.from)}.</p>`:`<p class="help">${mail.state==='off'?'Mail is not set up here, so nobody can be written to from Pane. Download the list and use your own mail tool.':'This is a demo or local installation, so no mail leaves it.'}</p>`}</section>`
}
