import type {Args} from './summaries'

/** What the owner reads under their yes to a mail, so that a refused or lost one never passes for a sent one. */
export const answered=({delivery,why,unrecorded}:Args)=>unrecorded&&(delivery==='failed'||delivery==='suppressed')?'This answer was not sent, and Pane could not write that down. It holds another try by an agent back, so a person sends it in Pane under Inquiries.'+(why??'')
 :delivery==='accepted'?`The mail service took this answer.${unrecorded?' Pane could not write that down, so the inquiry still looks unanswered. Do not send it again.':''}`
 :delivery==='suppressed'?'No mail leaves a demo or local installation, so this answer was not sent.'
 :delivery==='failed'?'This answer was not sent. '+(why??'')
 :'Nobody knows whether this answer went out. It is not sent again. Ask the person, or look in the mail service.'

const mails=(count:number)=>count===1?'1 mail':count+' mails'
/** The same for a message to the people of an event. Its counts are those of the message, over every call. */
export const messaged=({result,accepted=0,refused=0,unknown=0,notTried=0,people=[],next}:Args)=>result==='unknown'?String(next)
 :[`The mail service took ${mails(accepted)}.`,...(refused?[`${mails(refused)} not sent, because it was refused.`]:[]),...(unknown?[`For ${mails(unknown)} nobody knows whether it went out. Pane does not send it again.`]:[]),
  ...(notTried?[`${mails(notTried)} not tried.`]:[]),...waits(people.filter((person:Args)=>person.earlierAnswer).length)].join(' ')
const waits=(count:number)=>count?[`${count} of these, because nobody knows whether an earlier answer went out: settle that under Inquiries.`]:[]
