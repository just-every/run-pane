// Who told the company not to write to them, as Pane knows it. Only ever added to. A yes the
// person ticked on a form here after their stop counts for Pane alone, and is never passed on.
import type {Bindings} from '../../auth.server'
import {relayStops,stopAddress,stopTime,STOPS_AT_ONCE,type RelayProblem,type Stop} from './company-stops'

type Source='pane'|'taken'|'relay'
type Row=Stop&{seq:number;id:string;hash:string;source:Source|'erased';told:string|null}
type Kept=Omit<Row,'email'>&{email:string|null}
/** With noDay, `at` is when Pane was told. That holds letters back, and is never given out as the day the person said it. */
const relaySaid='The company’s mail relay',noDay='The company’s mail relay, which gives no day',inboxSaid='Pane, noted with their inquiry on the website'

const digest=async(value:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(byte=>byte.toString(16).padStart(2,'0')).join('')
/** Pane keeps an address as it was typed. Other tools and the relay know it by its one spelling. */
const spelled=(email:string)=>stopAddress(email)??email.trim().toLowerCase()
const hashed=<T extends {email:string}>(rows:readonly T[])=>Promise.all(rows.map(async row=>({...row,hash:await digest(spelled(row.email))})))

/** When each of these last ticked a box for email here. An address with other letters is compared by its one spelling. */
async function yeses(db:D1Database,emails:readonly string[]){
 const {results}=await db.prepare(`SELECT email,MAX(created_at) AS at FROM pane_messages m WHERE marketing_consent IS NOT NULL
  AND EXISTS(SELECT 1 FROM json_each(m.marketing_consent,'$.choices') j WHERE json_extract(j.value,'$.channel')='email' AND json_extract(j.value,'$.granted')=1)
  AND (lower(trim(email)) IN (SELECT value FROM json_each(?)) OR email GLOB '*[^ -~]*') GROUP BY email`).bind(JSON.stringify(emails)).all<{email:string;at:string}>()
 const latest=new Map<string,string>()
 for(const {email,at} of results)if(at>(latest.get(spelled(email))??''))latest.set(spelled(email),at)
 return latest
}
const rowsOf=async(db:D1Database,hashes:string[])=>new Map((await db.prepare('SELECT * FROM pane_stops WHERE hash IN (SELECT value FROM json_each(?))').bind(JSON.stringify(hashes)).all<Kept>()).results.map(row=>[row.hash,row]))
const stands=(row:Kept|undefined,yes=''):row is Kept=>!!row&&row.source!=='erased'&&row.at>=yes

/** The stop that holds for each of these addresses, by the address as it was asked. */
export async function stopsOf(db:D1Database,emails:readonly string[]):Promise<Map<string,Pick<Stop,'at'|'said_to'>>>{
 if(!emails.length)return new Map()
 const people=await hashed([...new Set(emails)].map(email=>({email}))),rows=await rowsOf(db,people.map(person=>person.hash))
 if(!rows.size)return new Map()
 const yes=await yeses(db,people.map(person=>spelled(person.email)))
 return new Map(people.flatMap(({email,hash})=>{const row=rows.get(hash);return stands(row,yes.get(spelled(email)))?[[email,{at:row.at,said_to:row.said_to}] as const]:[]}))
}
/** Who said stop, where and when. */
export const stopSaid=({at,said_to}:Pick<Stop,'at'|'said_to'>)=>(said_to===noDay?'This person told the company not to write to them. The company’s mail relay says so and gives no day.':`This person said on ${at.slice(0,10)} that the company should not write to them${said_to?`. Where they said it: ${said_to}`:''}.`)
/** For a letter that is held back. */
export const stopWhy=(stop:Pick<Stop,'at'|'said_to'>)=>stopSaid(stop)+' Nothing was sent. Do not send them the same from another mail tool.'

/** Record stops. The same stop again, also as a bare day, changes nothing. One from later takes its place, so that a yes or
 * an inquiry in between does not outlast it. A yes given here after `at` stays. */
export async function addStops(db:D1Database,stops:readonly (Stop&{/** `at` is the very time and not a bare day, whose hour nobody knows. */timed?:boolean})[],source:Source,checks:D1PreparedStatement[]=[]){
 const people=await hashed(stops),rows=await rowsOf(db,people.map(person=>person.hash)),yes=await yeses(db,people.map(person=>person.email))
 const newer_yes:{email:string;yes_at:string}[]=[],add:object[]=[]
 for(const {email,at,said_to,hash,timed} of people){
  const row=rows.get(hash),said=yes.get(email)
  if(stands(row,said)&&(said_to===noDay||row.said_to!==noDay&&(timed?at<=row.at:at.slice(0,10)<=row.at.slice(0,10))))continue
  if(said&&said>at){newer_yes.push({email,yes_at:said});continue}
  // An erased person's address is not written down again, unless they came back by their own hand.
  add.push({id:crypto.randomUUID(),hash,email:row&&row.email===null&&source!=='pane'&&!said?null:email,at,said_to})
 }
 const field=(name:string)=>`json_extract(j.value,'$.${name}')`
 const saved=await db.batch([...checks,db.prepare(`INSERT INTO pane_stops(seq,id,hash,email,at,said_to,source)
  SELECT (SELECT COALESCE(MAX(seq),0) FROM pane_stops)+j.key+1,${['id','hash','email','at','said_to'].map(field).join()},? FROM json_each(?) j WHERE 1
  ON CONFLICT(hash) DO UPDATE SET seq=excluded.seq,id=excluded.id,email=excluded.email,at=excluded.at,said_to=excluded.said_to,source=excluded.source,told=NULL
  WHERE pane_stops.source='erased' OR pane_stops.said_to=? OR excluded.at>pane_stops.at RETURNING hash`).bind(source,JSON.stringify(add),noDay)])
 const taken=saved.at(-1)!.results.length
 return {taken,already:people.length-taken-newer_yes.length,newer_yes}
}

/** The people who said stop, in the order Pane learned of them. A yes given here since does not take one off: it counts for Pane alone.
 * One without a day is not among them: no tool could tell whether a yes it holds is newer, and the relay holds that person's letters itself. */
export async function stopsSince(db:D1Database,since='',without:readonly string[]=[]){
 // The mark names one row. When that row is gone (an older backup, a later stop of the same person), start again: a repeat is safe, a gap is not.
 const [,seq,id]=/^(\d{1,15})\.(.+)$/.exec(since)??[null,'0','']
 const [found,newest,lost]=await db.batch([
  db.prepare(`SELECT * FROM pane_stops WHERE source!='erased' AND email IS NOT NULL AND said_to!=? AND seq>COALESCE((SELECT seq FROM pane_stops WHERE seq=? AND id=?),0) ORDER BY seq LIMIT ?`).bind(noDay,Number(seq),id,STOPS_AT_ONCE+1),
  db.prepare('SELECT seq,id FROM pane_stops ORDER BY seq DESC LIMIT 1'),
  db.prepare("SELECT COUNT(*) AS n FROM pane_stops WHERE source!='erased' AND email IS NULL")])
 const more=found.results.length>STOPS_AT_ONCE,rows=(found.results as Row[]).slice(0,STOPS_AT_ONCE),last=(more?rows.at(-1):newest.results[0]) as Row|undefined
 const given=new Set(without)
 return {stops:rows.filter(row=>!given.has(row.email)).map(({email,at,said_to})=>({email,at,said_to})),
  mark:last?`${last.seq}.${last.id}`:'',more,address_unknown:(lost.results[0] as {n:number}).n}
}

const companyRelay=(env:Bindings)=>env.AUTH_LOCAL==='true'?undefined:relayStops(env)
/** Whether the relay can carry stops. With other settings nothing can be asked, so letters wait and agents carry the stops. */
export const throughRelay=(env:Bindings)=>!!companyRelay(env)&&!!env.MAIL_API_KEY&&/^https:\/\/[^/]+\/api\/managed-mail\/send$/.test(env.MAIL_RELAY_URL??'')
/** Tell the company's mail relay each stop heard here. One counts as told only once the relay has answered. False while some wait,
 * else the addresses it cannot take: asking it again would change nothing, and the other tools do not hear of those from it. */
export async function tellStops(env:Bindings):Promise<Set<string>|false>{
 const relay=companyRelay(env),db=env.DB,rejected=new Set<string>()
 if(!relay)return rejected
 // Another relay key or another installation starts from the first stop again. The relay takes a repeat without a change.
 const to=await digest(`${env.SESSION_SECRET}\nrelay\n${env.MAIL_RELAY_URL}\n${env.MAIL_API_KEY}`)
 for(;;){
  const {results}=await db.prepare("SELECT id,email,at FROM pane_stops WHERE source IN ('pane','taken') AND email IS NOT NULL AND told IS NOT ? ORDER BY seq LIMIT ?").bind(to,STOPS_AT_ONCE).all<{id:string;email:string;at:string}>()
  if(!results.length)return rejected
  const answer=await relay.tell(results)
  if('problem' in answer)return false
  for(const email of answer.invalid)rejected.add(spelled(email))
  await db.prepare('UPDATE pane_stops SET told=? WHERE id IN (SELECT value FROM json_each(?))').bind(to,JSON.stringify(results.map(row=>row.id))).run()
 }
}
const relayWhy:Record<RelayProblem['problem'],string>={
 unreachable:'it does not answer just now. Nothing was sent. Try again in a few minutes.',
 wait:'it is too busy just now. Nothing was sent. Try again in a few minutes.',
 key:'it does not accept the mail key of this installation (MAIL_API_KEY). Nothing was sent. The owner has to renew the key, then try again.',
 absent:'it gives no answer that Pane can read. Nothing was sent. The owner has to check the mail settings (MAIL_RELAY_URL), then try again.'}
/** Keep what the relay knows of these people. Its problem, in words, when it did not say: then no letter to them may leave,
 * because nobody can tell whether they said stop to another tool. */
export async function askRelay(env:Bindings,emails:readonly string[]):Promise<string|undefined>{
 const relay=companyRelay(env),asked=[...new Set(emails.map(spelled))],now=Date.now()
 for(let i=0;i<asked.length&&relay;i+=STOPS_AT_ONCE){
  const answer=await relay.ask(asked.slice(i,i+STOPS_AT_ONCE))
  if('problem' in answer)return 'Pane could not ask the company’s mail relay who said stop: '+relayWhy[answer.problem]
  const stops=[...answer.stopped].map(([email,said])=>{const at=stopTime(said,now);return at?{email,at,said_to:relaySaid,timed:true}:{email,at:new Date(now).toISOString(),said_to:noDay}})
  if(stops.length)await addStops(env.DB,stops,'relay')
 }
}
/** Right before a letter leaves: what holds for these people now, or in words why nobody can tell. Never throws. */
export async function checkStops(env:Bindings,emails:readonly string[]):Promise<Awaited<ReturnType<typeof stopsOf>>|string>{
 try{return await askRelay(env,emails)??await stopsOf(env.DB,emails)}
 catch{return 'Pane could not read who said stop. Nothing was sent. Try again in a few minutes.'}
}
/** Somebody who inquired wrote that the mail must stop. Kept here first, then told. */
export async function hearStop(env:Bindings,email:string):Promise<'told'|'waits'|'rejected'>{
 await addStops(env.DB,[{email:spelled(email),at:new Date().toISOString(),said_to:inboxSaid,timed:true}],'pane')
 const rejected=await tellStops(env)
 return !rejected?'waits':rejected.has(spelled(email))?'rejected':'told'
}

/** The same from a person in the inbox, who then reads what is left to do. */
export async function stopFromInbox(env:Bindings,id:string):Promise<string>{
 const person=await env.DB.prepare('SELECT email FROM pane_messages WHERE id=?').bind(id).first<{email:string}>()
 if(!person)throw Error('Enquiry not found.')
 const heard=await hearStop(env,person.email)
 return ' Pane sends this person no more mail, unless they write again. Only what somebody needs to know about a place they hold on an event still goes out.'+(heard==='waits'?' The company’s mail service has not confirmed it yet. Pane tells it again by itself.':throughRelay(env)&&heard!=='rejected'?'':' If you also write to people with another tool, take this address off its list too.')
}

/** The address goes with an erasure, so the relay hears this person's stop first. In words why the erasure waits, when it can hear it soon. */
export async function tellBeforeErasure(env:Bindings,email:string):Promise<string|undefined>{
 const relay=companyRelay(env),row=(await rowsOf(env.DB,[await digest(spelled(email))])).values().next().value
 if(!relay||!row?.email||row.told||!['pane','taken'].includes(row.source))return
 const answer=await relay.tell([{email:row.email,at:row.at}])
 if('problem' in answer&&['unreachable','wait'].includes(answer.problem))return 'This person told the company to stop writing, and its mail relay has not heard it yet: it does not answer just now. Without the address nobody could tell it any more. Nothing was erased. Try again in a few minutes.'
}

/** The row for the person's own copy, and what the erasure leaves of it: a mark that holds the stop and names nobody. */
export async function personStop(db:D1Database,email:string){
 const row=(await rowsOf(db,[await digest(spelled(email))])).values().next().value
 return row&&row.source!=='erased'?{at:row.said_to===noDay?null:row.at,said_to:row.said_to}:null
}
/** Should the address come back with a later stop, the store itself keeps in erased_before that the person was erased. */
export const forgetStop=async(db:Pick<D1Database,'prepare'>,email:string)=>db.prepare(`INSERT INTO pane_stops(seq,id,hash,email,at,said_to,source) SELECT COALESCE(MAX(seq),0)+1,?,?,NULL,'','','erased' FROM pane_stops WHERE 1
 ON CONFLICT(hash) DO UPDATE SET email=NULL,said_to=''`).bind(crypto.randomUUID(),await digest(spelled(email)))
