import {selectedCopy} from './date-targets'
import type {Site} from './model'
import {liveWhen,planTitle} from './plan-parts'
import {plannable} from './publisher-schedules'
import {spokenTime} from './schedule-time'

/** A date an agent asked for that waits for a person's yes. lapsed: the same page or entry changed since, so a yes no longer works. */
export type HeldPlan={id:string;target:string|null;due:number;revision:string;live:string|null;operator:string;lapsed:boolean}
const tools=['pane.site.schedule','pane.dates.date','pane.posts.date']

/** Whether a yes can still set this date, and for a plan of pages the live version it was made against. Other changes do not matter. */
export async function settable(db:D1Database,args:Record<string,any>):Promise<{live:string|null}|null>{
 if(args.target===undefined){
  const now=await db.prepare('SELECT c.version,s.live FROM pane_agent_control c LEFT JOIN pane_state s ON s.id=1 WHERE c.id=1').first<{version:number;live:string|null}>()
  if(now?.version===args.version)return {live:now!.live}
  const live=await plannable(db,String(args.revision),Number(args.version))
  return live?{live}:null
 }
 const {results}=await db.prepare('SELECT site FROM pane_revisions WHERE id=?1 OR id=(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)').bind(String(args.revision)).all<{site:string}>()
 try{
  const copies=results.map(row=>JSON.stringify(selectedCopy(JSON.parse(row.site) as Site,args.target)))
  return copies.length&&copies.every(copy=>copy===copies[0])?{live:null}:null
 }catch{return null}
}
export async function heldPlans(db:D1Database,now=Date.now()):Promise<HeldPlan[]>{
 const {results}=await db.prepare(`SELECT id,json_extract(saved,'$.args') AS args,json_extract(saved,'$.principal.person.id') AS operator,${liveWhen("json_extract(saved,'$.args.revision')")} AS live FROM agent_door_approvals
  WHERE state='pending' AND json_extract(saved,'$.tool') IN (SELECT value FROM json_each(?1)) AND json_extract(saved,'$.withdrawn') IS NULL AND json_extract(saved,'$.expires_at')>?2
  ORDER BY rowid DESC LIMIT 50`).bind(JSON.stringify(tools),new Date(now).toISOString()).all<{id:string;args:string;operator:string;live:string|null}>()
 return Promise.all(results.map(async({id,args,operator,live})=>{
  const given=JSON.parse(args),due=Date.parse(given.at),still=await settable(db,given)
  return {id,target:given.target??null,due,revision:String(given.revision),live:given.target?null:live,operator,lapsed:!still||due<=now}
 }))
}

/** Why a date fell, for the owner and for the agent. */
export function dropped(state:string,reason:string|null):string{
 if(reason==='Publication window passed')return 'The website could not publish it at its time.'
 if(state==='missed')return 'Nobody approved it in time.'
 if(state==='lapsed')return 'The same page or entry was changed before anybody said yes, or its time has passed. A yes no longer works.'
 if(state==='refused')return 'What it would publish is no longer allowed or no longer there.'
 if(state==='cancelled')return reason==='Agents stopped'?'Agents were stopped, which ends every date they had set.'
  :reason?.startsWith('Native ')?'A person set another date for the same entry.':'The agent’s access or the owner’s approval behind it ended.'
 return reason==='Planned again'?'The same page was planned again, and the newer date counts.':'The same page or entry was changed after this was planned, so it was dropped.'
}

type Open={id:string;kind:'schedule'|'date'|'held'}
/** The dates that stand now, set or waiting for a yes. */
export async function openPlans(db:D1Database):Promise<Open[]>{
 const {results}=await db.prepare(`SELECT id,'schedule' AS kind FROM pane_publisher_schedules WHERE state IN ('pending','scheduled')
  UNION ALL SELECT id,'date' FROM pane_publisher_dates WHERE state IN ('pending','scheduled')`).all<Open>()
 return [...results,...(await heldPlans(db)).filter(plan=>!plan.lapsed).map(({id})=>({id,kind:'held' as const}))]
}
/** Which of these dates a change ended, by name, with the time each had and why. One that somebody cancelled or replaced on purpose is not among them. */
export async function fallen(db:D1Database,before:Open[]){
 if(!before.length)return []
 const ids=(kind:Open['kind'])=>JSON.stringify(before.filter(plan=>plan.kind===kind).map(plan=>plan.id))
 const {results}=await db.prepare(`SELECT p.target,p.due,p.state,p.reason,r.site,l.site AS live FROM (
   SELECT id,NULL AS target,due,state,reason,revision,live FROM pane_publisher_schedules WHERE id IN (SELECT value FROM json_each(?1))
   UNION ALL SELECT id,target,due,state,reason,revision,NULL FROM pane_publisher_dates WHERE id IN (SELECT value FROM json_each(?2))
  ) p JOIN pane_revisions r ON r.id=p.revision LEFT JOIN pane_revisions l ON l.id=p.live WHERE p.state='stale' OR p.state='cancelled' AND p.reason IS NOT NULL`)
  .bind(ids('schedule'),ids('date')).all<{target:string|null;due:number;state:string;reason:string|null;site:string;live:string|null}>()
 const held=new Set(JSON.parse(ids('held')) as string[]),lapsed=held.size?(await heldPlans(db)).filter(plan=>plan.lapsed&&held.has(plan.id)):[]
 const asked=await Promise.all(lapsed.map(async plan=>({...plan,state:'lapsed',reason:null,
  ...(await db.prepare('SELECT site,(SELECT site FROM pane_revisions WHERE id=?2) AS live FROM pane_revisions WHERE id=?1').bind(plan.revision,plan.live).first<{site:string;live:string|null}>())!})))
 return [...results,...asked].map(({target,due,state,reason,site,live})=>{
  const planned=JSON.parse(site) as Site
  let what=target??''
  if(target)try{const copy:any=selectedCopy(planned,target);what=copy.content?.title??copy.title}catch{/* Its target names it. */}
  else what=planTitle(planned,live?JSON.parse(live) as Site:null)
  return {what,plannedFor:new Date(due).toISOString(),spoken:spokenTime(due,planned.automations?.timeZone),why:dropped(state,reason)}
 })
}
