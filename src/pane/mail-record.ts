/** A mail call takes seconds. A mail still marked sending after this was cut off, and nobody knows what became of it. */
const sendingFor=10*60_000
export const mailOutcome=(status:string,at:string|number,now=Date.now())=>status==='sending'&&now-new Date(at).getTime()>sendingFor?'uncertain':status

const pauses=[200,1000,3000]
/** Writes down what the mail service said. The mail has left by now, so a store that stumbles gets a few more tries
 * and its fault is never thrown at a caller who would take it for "not sent". False when it stayed closed. */
export async function recorded(write:()=>Promise<unknown>):Promise<boolean>{
 for(let round=0;;round++)try{await write();return true}catch{
  if(round===pauses.length)return false
  await new Promise(resolve=>setTimeout(resolve,pauses[round]))
 }
}
/** In place of a record: what is known now and stands nowhere else. */
export const unrecorded=(status:string)=>status==='failed'||status==='suppressed'
 // The record still says that it is being sent. Nobody can tell the two apart later, so the way on leads past a person.
 ?'Nothing was sent, but Pane could not write that down. So this answer looks as if it may have gone out, and Pane refuses it and any other answer to this inquiry that no person has read. Do not send it again yourself. Tell a person, who sends it in Pane under Inquiries.'
 :`${status==='accepted'?'The mail service took this answer, but Pane':'Pane'} could not write down what became of it, so the inquiry still looks unanswered. Do not send it again. Tell a person, who can look in the mail service.`
