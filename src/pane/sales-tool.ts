import type { Bindings } from '../auth.server'
import type { ApiIdentity } from './api-tokens'
import type { MarketingConsent } from './marketing-consent'
import type { Submission } from './submission-export'
import { inboxCheck,origin,version } from './agent-inquiries'
import { dns,limitedText,publicAddress,publicHost } from './import-crawl'

const minute=60000,day=86400000,timeLimit=10000
/** Minutes to wait after each unsuccessful attempt. Twelve attempts span three days. */
const waits=[1,2,5,15,30,60,180,360,720,1440,1440]

type Tool={connection:string;address:string;secret:string|null;connected_at:string;outcomes:string|null;outcomes_next:number}
/** 'held' once a receiver accepted the inquiry, 'possible' when an attempt ended without a clear refusal. */
type Copies=Record<string,'held'|'possible'>
export type DeliveryRow={connection:string;state:'waiting'|'delivered'|'retrying'|'failed';attempts:number;next_at:number
 cause:string|null;http_status:number|null;attempted_at:number|null;delivered_at:number|null;copies:string;outcome:string|null;outcome_at:string|null}
export type DeliveryView={state:'waiting'|'delivered'|'retrying'|'failed'|'not sent';attempts:number;at?:string;nextAttempt?:string;reason?:string;next?:string
 copies?:Copies;outcome:{state:string;at:string|null}|null}
export type SalesToolStatus={receiver:string;address?:string;connectedAt:string;outcomes:string;undelivered:{waiting:number;retrying:number;failed:number;notSent:number}}

const utf8=new TextEncoder()
const base64=(bytes:ArrayBuffer|Uint8Array)=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const unbase64=(value:string)=>Uint8Array.from(atob(value),char=>char.charCodeAt(0))
const label='rer-at-rest-v1:pane-sales-tool'

// The same custody as the installation's other stored keys: HKDF from
// INSTALLATION_KEY, then AES-GCM bound to this one purpose.
async function sealingKey(root:string|undefined){
 if(!root||!/^[a-f0-9]{64}$/.test(root))return null
 const key=await crypto.subtle.importKey('raw',utf8.encode(root),'HKDF',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf8.encode('rer-at-rest-v1'),info:utf8.encode(label)},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function seal(env:Bindings,secret:string){
 const key=await sealingKey(env.INSTALLATION_KEY)
 if(!key)throw Error('This installation has no usable installation key, so Pane cannot store the secret. Nothing was saved.')
 const iv=crypto.getRandomValues(new Uint8Array(12))
 return JSON.stringify({version:1,iv:base64(iv),ciphertext:base64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(label)},key,utf8.encode(secret)))})
}
/** Null when no tool is connected. A null secret means neither installation key opens it. */
async function openTool(env:Bindings):Promise<Tool|null>{
 const tool=await env.DB.prepare('SELECT * FROM pane_sales_tool WHERE id=1').first<Tool>()
 if(!tool)return null
 const stored=tool.secret!,{iv,ciphertext}=JSON.parse(stored) as {iv:string;ciphertext:string}
 tool.secret=null
 for(const root of [env.INSTALLATION_KEY,env.INSTALLATION_KEY_PREVIOUS]){
  const key=await sealingKey(root)
  if(!key)continue
  try{tool.secret=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(iv),additionalData:utf8.encode(label)},key,unbase64(ciphertext)))}catch{continue}
  if(root!==env.INSTALLATION_KEY)await env.DB.prepare('UPDATE pane_sales_tool SET secret=? WHERE id=1 AND secret=?').bind(await seal(env,tool.secret),stored).run()
  break
 }
 return tool
}

type Received={id:string;name:string;email:string;message:string;created_at:string;submission:string|null;marketing_consent:string|null;came_from:string|null}
/** The signed event. Leave out whatever the inquiry does not say. */
export function eventBody(row:Received){
 const submission=row.submission?JSON.parse(row.submission) as Submission:null
 const from=row.came_from?JSON.parse(row.came_from) as Record<string,string|null>:null
 const consent=row.marketing_consent?JSON.parse(row.marketing_consent) as MarketingConsent:null
 // A form without a name field is filed in the inbox as Website visitor.
 const name=submission?submission.fields.find(field=>field.key==='name')?.value:row.name==='Website visitor'?'':row.name
 // One text carries every kind of agreement and receivers read it line by line, so each has exactly one line.
 // The help below a box is part of its wording. On a line of its own it could pass for another agreement.
 const oneLine=(text:string)=>text.replace(/\s+/g,' ').trim()
 const agreed=[...(submission?.agreed?['Reply to this enquiry, not marketing: '+submission.agreed.text]:[]),
  ...(consent?.choices.filter(choice=>choice.granted).map(choice=>(choice.channel==='sms'?'SMS':'Email')+' marketing: '+choice.wording)??[])].map(oneLine)
 const known=<T extends Record<string,unknown>>(values:T)=>Object.fromEntries(Object.entries(values).filter(([,value])=>value))
 return JSON.stringify({eventId:row.id,type:'form.submitted',
  subject:oneLine('Website inquiry'+(name?' from '+name:'')).slice(0,200),
  occurredAt:row.created_at,
  ...known({email:row.email}),
  // A name field takes 2,000 characters here and 300 there. The message repeats the whole answer.
  data:known({name:name&&oneLine(name).slice(0,300),phone:submission?.fields.find(field=>field.type==='phone'&&field.value)?.value,message:row.message,
   page:from?.page??submission?.page,revision:from?.revision,
   source:from?.campaignSource??(from?.source==='Unknown'?null:from?.source),medium:from?.medium,
   campaign:from?.campaign==='Unapproved campaign tag'?null:from?.campaign,
   consent:agreed.length?{text:agreed.join('\n'),at:submission?.agreed?.at??consent!.receivedAt}:null})})
}

type Answer={status:number;response:Response}|{cause:'timeout'|'unreachable'|'unresolved'|'private'|'secret'}
/** One signed POST to the configured address. Never follows a redirect. */
async function signedPost(tool:Tool,address:string,body:string):Promise<Answer>{
 if(!tool.secret)return {cause:'secret'}
 const {hostname}=new URL(address)
 const found=(await Promise.all([dns(hostname,'A'),dns(hostname,'AAAA')]).catch(()=>[])).flat().filter(answer=>answer.type===1||answer.type===28)
 if(!found.length)return {cause:'unresolved'}
 if(found.some(answer=>!publicAddress(answer.data)))return {cause:'private'}
 try{
  const timestamp=String(Math.floor(Date.now()/1000))
  const key=await crypto.subtle.importKey('raw',utf8.encode(tool.secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,utf8.encode(timestamp+'.'+body))),byte=>byte.toString(16).padStart(2,'0')).join('')
  const response=await fetch(address,{method:'POST',headers:{'content-type':'application/json','x-orbit-timestamp':timestamp,'x-orbit-signature':signature},body,redirect:'manual',signal:AbortSignal.timeout(timeLimit)})
  return {status:response.status,response}
 }catch(error){return {cause:error instanceof Error&&error.name==='TimeoutError'?'timeout':'unreachable'}}
}
const passing=(status:number)=>status>=500||[408,425,429].includes(status)

/** Claim one inquiry, send it and record what came back. Each attempt signs the
 * same saved bytes again, so a receiver that already took it sees no second one.
 * Returns null when nothing could be claimed. */
async function attempt(env:Bindings,tool:Tool,id:string,now:number,manual?:{checks:D1PreparedStatement[];agent?:string}){
 const db=env.DB
 const row=await db.prepare(`SELECT m.id,m.name,m.email,m.message,m.created_at,m.submission,m.marketing_consent,${origin} AS came_from,d.body,d.copies
  FROM pane_messages m JOIN pane_enquiry_deliveries d ON d.message_id=m.id WHERE m.id=?`).bind(id).first<Received&{body:string|null;copies:string}>()
 if(!row)return null
 const host=new URL(tool.address).hostname,until=now+minute,before=JSON.parse(row.copies) as Copies
 const copies=JSON.stringify({...before,[host]:before[host]??'possible'})
 // A person's or agent's send joins the retry schedule before anything leaves,
 // so the minute sweep finishes it if this request is cut short.
 const claimed=await db.batch([...(manual?.checks??[]),
  db.prepare(`UPDATE pane_enquiry_deliveries SET sending_until=?,attempted_at=?,body=COALESCE(body,?),copies=?,
   ${manual?"state='retrying',attempts=1,next_at=?1":'attempts=attempts+1'}
   WHERE message_id=? AND connection=? AND state${manual?"!='delivered'":" IN ('waiting','retrying') AND next_at<=?2"}
   AND (sending_until IS NULL OR sending_until<=?2)
   AND EXISTS(SELECT 1 FROM pane_messages m WHERE m.id=message_id AND m.status!='spam')
   AND EXISTS(SELECT 1 FROM pane_sales_tool t WHERE t.connection=pane_enquiry_deliveries.connection)
   RETURNING body,attempts`).bind(until,now,eventBody(row),copies,id,tool.connection),
  ...(manual?[db.prepare(`INSERT INTO pane_activity(actor,action,subject,created_at,agent,details)
   SELECT actor,'enquiry.send','enquiry:'||?,?,agent,? FROM pane_audit_context WHERE id=1 AND changes()=1`)
   .bind(id,new Date(now).toISOString(),manual.agent?JSON.stringify({classes:['external','sensitive'],decision:'authorized',items:1}):null)]:[])])
 const claim=claimed[manual?.checks.length??0].results[0] as {body:string;attempts:number}|undefined
 if(!claim)return null
 const answer=await signedPost(tool,tool.address,claim.body),status='status' in answer?answer.status:null
 const cause='cause' in answer?answer.cause:answer.status>=200&&answer.status<300?null:'http'
 let state:DeliveryRow['state']='delivered',next=0
 if(cause){
  const wait=waits[claim.attempts-1]
  state=(cause==='http'?passing(status!):cause!=='private'&&cause!=='secret')&&wait?'retrying':'failed'
  const asked='response' in answer?Number(answer.response.headers.get('retry-after')):0
  next=now+Math.max((wait??0)*minute,asked>0?Math.min(asked*1000,day):0)
 }
 // Accepted is accepted, whatever the answer says. It can still say that no lead came of it.
 let unlinked=false
 if('response' in answer){
  if(cause)await answer.response.body?.cancel()
  else try{const said=JSON.parse(await limitedText(answer.response,65536));unlinked=said?.linked===false&&!said.held}catch{ /* Not this format. */ }
 }
 // A clear refusal leaves only what earlier attempts may have left there.
 const refused=cause==='private'||cause==='secret'||cause==='unresolved'||cause==='http'&&!passing(status!)&&status!==409
 const kept=refused?row.copies:JSON.stringify({...before,[host]:state==='delivered'||before[host]==='held'?'held':'possible'})
 await db.prepare(`UPDATE pane_enquiry_deliveries SET state=?,cause=?,http_status=?,next_at=?,copies=?,sending_until=NULL,
  delivered_at=CASE WHEN ?1='delivered' THEN ? END,body=CASE WHEN ?1='delivered' THEN NULL ELSE body END
  WHERE message_id=? AND sending_until=? AND attempts=?`).bind(state,cause??(unlinked?'unlinked':null),status,next,kept,now,id,until,claim.attempts).run()
 return state
}

/** Trusted-clock sweep. Newest first, so a backlog never delays a new inquiry. */
export async function deliverEnquiries(env:Bindings,now:number){
 const tool=await openTool(env)
 if(!tool)return
 const due=(await env.DB.prepare(`SELECT d.message_id FROM pane_enquiry_deliveries d JOIN pane_messages m ON m.id=d.message_id
  WHERE d.connection=? AND d.state IN ('waiting','retrying') AND d.next_at<=? AND (d.sending_until IS NULL OR d.sending_until<=?) AND m.status!='spam'
  ORDER BY m.created_at DESC LIMIT 30`).bind(tool.connection,now,now).all<{message_id:string}>()).results
 for(let start=0;start<due.length;start+=5){
  const states=await Promise.all(due.slice(start,start+5).map(row=>attempt(env,tool,row.message_id,now)))
  // Nothing got through. Leave the rest for the next minute.
  if(states.every(state=>state==='retrying'))break
 }
}

const outcomeStates=['received','held','answered','booked','won','lost','unknown']
// What an outcome may change. It never reopens, and never touches booked, closed or spam.
const decides:Record<string,{status:string;from:string[]}>={answered:{status:'replied',from:['new']},booked:{status:'booked',from:['new','replied']},
 won:{status:'closed',from:['new','replied']},lost:{status:'closed',from:['new','replied']}}
/** Ask what became of delivered inquiries: every five minutes for two weeks or until
 * won or lost, then daily, since a person can reopen a deal there. Always ask just
 * before Pane would send a reminder. */
export async function collectOutcomes(env:Bindings,now:number){
 const tool=await openTool(env)
 if(!tool||tool.outcomes_next>now)return
 const db=env.DB
 const ids=(await db.prepare(`SELECT d.message_id FROM pane_enquiry_deliveries d JOIN pane_messages m ON m.id=d.message_id
  WHERE d.connection=?1 AND d.state='delivered'
  AND (d.outcome_checked IS NULL OR d.outcome_checked<=?2-CASE WHEN d.delivered_at>?2-?3 AND COALESCE(d.outcome,'') NOT IN ('won','lost') THEN ?4 ELSE ?5 END
   OR m.status='new' AND m.follow_up_at<=?2 AND m.reminded_at IS NULL)
  ORDER BY m.status='new' AND m.follow_up_at<=?2 AND m.reminded_at IS NULL DESC,d.outcome_checked LIMIT 50`)
  .bind(tool.connection,now,14*day,5*minute,day).all<{message_id:string}>()).results.map(row=>row.message_id)
 if(!ids.length)return
 const url=new URL(tool.address)
 url.pathname=url.pathname.replace(/\/$/,'')+'/outcomes'
 const answer=await signedPost(tool,url.href,JSON.stringify({eventIds:ids}))
 let result='not answering',next=now+5*minute,found:unknown[]=[]
 if('response' in answer){
  const {status,response}=answer
  if(status===200){
   let body:{outcomes?:unknown}|null=null
   try{body=JSON.parse(await limitedText(response,65536))}catch{ /* Not this format. */ }
   if(Array.isArray(body?.outcomes)){result='available';next=0;found=body.outcomes}
   else{result='not available';next=now+day}
  }else{
   await response.body?.cancel()
   if(status===401||status===403)result='refused'
   else if(!passing(status)){result='not available';next=now+60*minute}
  }
 }else if(answer.cause==='secret')result='refused'
 const statements=[db.prepare('UPDATE pane_sales_tool SET outcomes=?,outcomes_next=? WHERE id=1 AND connection=? AND secret IS NOT NULL').bind(result,next,tool.connection)]
 if(result==='available')statements.push(db.prepare('UPDATE pane_enquiry_deliveries SET outcome_checked=? WHERE connection=? AND message_id IN (SELECT value FROM json_each(?))').bind(now,tool.connection,JSON.stringify(ids)))
 for(const item of found.slice(0,50)){
  const {eventId,state,at}=(item&&typeof item==='object'?item:{}) as Record<string,unknown>
  if(typeof eventId!=='string'||!ids.includes(eventId)||typeof state!=='string'||!outcomeStates.includes(state))continue
  const time=typeof at==='string'?Date.parse(at):NaN,known=time<=now+5*minute?time:null
  // "unknown" says nothing new about an inquiry whose outcome was reported before.
  statements.push(db.prepare(`UPDATE pane_enquiry_deliveries SET outcome=?1,outcome_at=? WHERE message_id=? AND connection=? AND (?1!='unknown' OR outcome IS NULL)`)
   .bind(state,known===null?null:new Date(known).toISOString(),eventId,tool.connection))
  const change=decides[state]
  // A choice made in Pane after the reported time stands. So does any choice when the time is not known.
  if(change)statements.push(db.prepare(`UPDATE pane_messages SET status=? WHERE id=? AND status IN (SELECT value FROM json_each(?)) AND (COALESCE(decided_at,0)=0 OR decided_at<=?)
   AND EXISTS(SELECT 1 FROM pane_enquiry_deliveries d WHERE d.message_id=pane_messages.id AND d.connection=?)`)
   .bind(change.status,eventId,JSON.stringify(change.from),known,tool.connection))
 }
 await db.batch(statements)
}

function salesAddress(value:unknown,installation:string){
 let url:URL
 try{url=new URL(String(value??'').trim())}catch{throw Error('Enter the full HTTPS address your sales tool gives you.')}
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||url.href.length>2000||!publicHost(url.hostname,installation))
  throw Error('Enter a public HTTPS address on another host, without a sign-in, port or # part.')
 return url.href
}
const changed=(db:D1Database)=>db.prepare("INSERT INTO pane_activity(actor,action,subject,created_at) SELECT actor,'connection.change','sales-tool',? FROM pane_audit_context WHERE id=1").bind(new Date().toISOString())
/** Owner only: `check` repeats the native session proof in the same transaction. */
export async function connectSalesTool(env:Bindings,input:Record<string,unknown>,check:D1PreparedStatement){
 const address=salesAddress(input.address,env.AUTH_ORIGIN),secret=typeof input.secret==='string'?input.secret.trim():''
 if(!/^[\x21-\x7e]{8,500}$/.test(secret))throw Error('Paste the signing secret from your sales tool (8 to 500 characters without spaces).')
 const db=env.DB
 const result=await db.batch([check,
  db.prepare(`INSERT INTO pane_sales_tool(id,connection,address,secret,connected_at) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
   connection=CASE WHEN address=excluded.address THEN connection ELSE excluded.connection END,
   connected_at=CASE WHEN address=excluded.address THEN connected_at ELSE excluded.connected_at END,
   address=excluded.address,secret=excluded.secret,outcomes=NULL,outcomes_next=0`)
   .bind(crypto.randomUUID(),address,await seal(env,secret),new Date().toISOString()),
  // A corrected secret also releases what this same address had refused.
  db.prepare(`UPDATE pane_enquiry_deliveries SET state='waiting',attempts=0,next_at=0,cause=NULL,http_status=NULL
   WHERE state IN ('failed','retrying') AND connection=(SELECT connection FROM pane_sales_tool WHERE id=1)
   AND EXISTS(SELECT 1 FROM pane_messages m WHERE m.id=message_id AND m.status!='spam')`),
  changed(db)])
 return {connected:new URL(address).hostname,sendingAgain:result[2].meta.changes}
}
export async function disconnectSalesTool(db:D1Database,input:Record<string,unknown>,check:D1PreparedStatement){
 if(input.confirm!=='disconnect')throw Error('Confirm disconnect explicitly.')
 await db.batch([check,db.prepare('DELETE FROM pane_sales_tool WHERE id=1'),changed(db)])
 return {disconnected:true}
}
/** History of the old website. It never becomes a new lead in another system. */
const importedMessage="json_type(m.submission,'$.imported') IS NOT NULL"
/** The owner asks for inquiries that the current connection never started. */
export async function sendEarlier(db:D1Database,input:Record<string,unknown>,check:D1PreparedStatement){
 const since=String(input.since??'')
 if(!/^\d{4}-\d{2}-\d{2}$/.test(since)||Number.isNaN(Date.parse(since)))throw Error('Choose the first day to send, as a UTC date.')
 const [,result]=await db.batch([check,
  db.prepare(`INSERT INTO pane_enquiry_deliveries(message_id,connection,state) SELECT m.id,t.connection,'waiting'
   FROM pane_messages m JOIN pane_sales_tool t ON t.id=1 WHERE m.status!='spam' AND m.created_at>=? AND NOT ${importedMessage}
   ON CONFLICT(message_id) DO UPDATE SET connection=excluded.connection,state='waiting',attempts=0,next_at=0,cause=NULL,http_status=NULL
   WHERE state='failed' OR state!='delivered' AND connection!=excluded.connection`).bind(since),
  changed(db)])
 return {queued:result.meta.changes}
}

/** Send one inquiry again now. Null when it is gone, spam, or not this connection's to send. */
export async function sendAgain(env:Bindings,id:unknown,session?:ApiIdentity){
 if(typeof id!=='string'||!id)throw Error('Send the inquiry id.')
 const db=env.DB,tool=await openTool(env)
 if(!tool)throw Error('No sales tool is connected. Ask the owner to connect one under Inquiries → Sales tool.')
 await attempt(env,tool,id,Date.now(),{checks:session?[inboxCheck(db,session,'inquiries:send')]:[],agent:session?.tokenId})
 const row=await db.prepare(`SELECT d.*,m.status,m.created_at,${version} AS version FROM pane_messages m JOIN pane_enquiry_deliveries d ON d.message_id=m.id WHERE m.id=?`)
  .bind(id).first<DeliveryRow&{status:string;created_at:string;version:number}>()
 if(!row||row.status==='spam'||row.state!=='delivered'&&row.connection!==tool.connection)return null
 return {id,salesTool:deliveryView(row,tool.connection,row.status),version:row.version}
}

const ownerSends='Only the owner can send it, under Inquiries → Sales tool → Send earlier inquiries.'
function explain(row:DeliveryRow):{reason:string;next:string}{
 const {cause,http_status:status}=row,again='Send it again once that is done. The same inquiry ID never adds a second one.'
 const over=row.state==='failed'&&waits.length<row.attempts?` Pane stopped after ${row.attempts} attempts.`:''
 const wait=over?'Check that the sales tool is running. '+again:'Nothing yet. Pane tries again with the same inquiry ID, which never adds a second one.'
 if(cause==='timeout')return {reason:`The sales tool did not answer within ${timeLimit/1000} seconds. It may already have this inquiry.${over}`,next:wait}
 if(cause==='unreachable')return {reason:'The sales tool could not be reached.'+over,next:wait}
 if(cause==='unresolved')return {reason:'The host name of the sales tool could not be found, so nothing was sent.'+over,next:over?'The owner checks the address under Inquiries → Sales tool. '+again:wait}
 if(cause==='private')return {reason:'The address does not lead to a public internet host, so nothing was sent.',next:'The owner corrects the address under Inquiries → Sales tool.'}
 if(cause==='secret')return {reason:'Pane can no longer open the stored signing secret, so nothing was sent.',next:'The owner enters the secret again under Inquiries → Sales tool. Saving it sends refused inquiries again.'}
 const reason=`The sales tool answered HTTP ${status}`
 if(passing(status!))return {reason:reason+'.'+over,next:wait}
 if(status===401||status===403)return {reason:reason+': it refused the signature or the source is switched off.',next:'The owner checks that the source is on, copies its current signing secret and saves it under Inquiries → Sales tool. Saving it sends refused inquiries again.'}
 if(status===409)return {reason:reason+': it already holds this inquiry ID with other content.',next:'Look the inquiry up in the sales tool. Do not enter it a second time.'}
 if(status!>=300&&status!<400)return {reason:reason+': the address redirects, and Pane follows no redirects.',next:'The owner enters the final address under Inquiries → Sales tool.'}
 if(status===404||status===410)return {reason:reason+': nothing receives inquiries at this address.',next:'The owner corrects the address under Inquiries → Sales tool.'}
 return {reason:reason+': it did not accept this inquiry.',next:'Enter it in the sales tool by hand, or have the tool corrected. '+again}
}
/** One inquiry's row as JSON, without the saved body. */
export const delivery=`(SELECT json_object('connection',d.connection,'state',d.state,'attempts',d.attempts,'next_at',d.next_at,'cause',d.cause,'http_status',d.http_status,
 'attempted_at',d.attempted_at,'delivered_at',d.delivered_at,'copies',d.copies,'outcome',d.outcome,'outcome_at',d.outcome_at)
 FROM pane_enquiry_deliveries d WHERE d.message_id=m.id)`
/** What people and agents see. Null when Pane has nothing to say about this inquiry. */
export function deliveryView(row:DeliveryRow|null|undefined,connection:string|null,status?:string,imported=false):DeliveryView|null{
 if(!row&&!connection)return null
 const attempts=row?.attempts??0,copies=row?JSON.parse(row.copies) as Copies:{}
 const common={attempts,...(Object.keys(copies).length?{copies}:{}),outcome:row?.outcome?{state:row.outcome,at:row.outcome_at}:null}
 if(row?.state==='delivered')return {state:'delivered',at:new Date(row.delivered_at!).toISOString(),...(row.cause==='unlinked'?{
  reason:'The sales tool kept it as an event and made no lead of it.',
  next:'The owner sets the source there to send website enquiries. That covers later inquiries. Look this one up there and add the person by hand.'}:{}),...common}
 if(status==='spam')return {state:'not sent',reason:'Marked as spam in Pane.',...common}
 if(imported)return {state:'not sent',reason:'It came with the import from the old website. Pane sends no imported inquiry.',...common}
 if(!row)return {state:'not sent',reason:'Received before the sales tool was connected.',next:ownerSends,...common}
 const at=row.attempted_at?{at:new Date(row.attempted_at).toISOString()}:{}
 if(row.connection!==connection)return {state:'failed',...at,reason:'The sales tool was changed or disconnected before it accepted this inquiry.',next:ownerSends,...common}
 if(row.state==='waiting'||!row.cause)return {state:row.state,...at,...(row.state==='waiting'?{next:'Nothing. Pane sends it within a minute.'}:{}),...common}
 return {state:row.state,...at,...(row.state==='retrying'?{nextAttempt:new Date(row.next_at).toISOString()}:{}),...explain(row),...common}
}
const outcomeWords:Record<string,string>={available:'available','not available':'not available from this sales tool','not answering':'not answering at the last check',refused:'refused at the last check. The owner checks there that the source is on and set to send website enquiries, and that its current signing secret is saved here'}
/** Statements and reader for the connection's own state. Never selects the secret. */
export const statusStatement=(db:D1Database)=>db.prepare(`SELECT t.connection,t.address,t.connected_at,t.outcomes,
 COUNT(*) FILTER(WHERE d.connection=t.connection AND d.state='waiting') AS waiting,
 COUNT(*) FILTER(WHERE d.connection=t.connection AND d.state='retrying') AS retrying,
 COUNT(*) FILTER(WHERE d.connection=t.connection AND d.state='failed') AS failed,
 COUNT(*) FILTER(WHERE m.id IS NOT NULL AND (d.message_id IS NULL OR d.connection!=t.connection AND d.state!='delivered')) AS earlier
 FROM pane_sales_tool t LEFT JOIN pane_messages m ON m.status!='spam' AND NOT ${importedMessage} AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=m.id)
 LEFT JOIN pane_enquiry_deliveries d ON d.message_id=m.id GROUP BY t.id`)
export function salesToolStatus(result:D1Result,owner=false):{connection:string|null;status:SalesToolStatus|null}{
 const row=result.results[0] as {connection:string;address:string;connected_at:string;outcomes:string|null;waiting:number;retrying:number;failed:number;earlier:number}|undefined
 if(!row)return {connection:null,status:null}
 // A webhook path can act as a credential. Only the owner sees more than the host.
 return {connection:row.connection,status:{receiver:new URL(row.address).hostname,...(owner?{address:row.address}:{}),connectedAt:row.connected_at,
  outcomes:row.outcomes?outcomeWords[row.outcomes]:'not checked yet',undelivered:{waiting:row.waiting,retrying:row.retrying,failed:row.failed,notSent:row.earlier}}}
}
/** Who else holds this inquiry, in words for the person erasing it here. */
export function copiesElsewhere(rows:{message_id:string;copies:string}[]){
 return rows.flatMap(row=>Object.entries(JSON.parse(row.copies) as Copies).map(([service,held])=>({service,messageId:row.message_id,status:held==='held'?'holds a copy':'may hold a copy'})))
}
export function copiesNotice(copies:{service:string;messageId:string;status:string}[]){
 if(!copies.length)return ''
 const [first]=copies
 return ` ${[...new Set(copies.map(copy=>copy.service+' '+copy.status))].join('. ')}. Pane cannot erase it there. Ask for its erasure in that tool${copies.length===1?` (inquiry ID ${first.messageId})`:''}.`
}
