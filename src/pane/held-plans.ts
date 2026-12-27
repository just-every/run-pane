import {nativeScopes} from './agent-door/grants'
import {selectedCopy} from './date-targets'
import type {Site} from './model'
import {changedParts,holds,liveWhen,planTitle} from './plan-parts'
import {daysOf,plannable} from './publisher-schedules'
import {spokenTime} from './schedule-time'

/** A date an agent asked for that waits for a person's yes, needed by the end of the request or by the date itself, whichever comes first.
 * lapsed: the same page or entry changed since, so a yes no longer works. unanswered: that time passed without a yes.
 * ended: agents were stopped, or the access behind the request ended. refused: a yes came and could not be carried out for another reason. */
export type HeldPlan={id:string;target:string|null;due:number;by:number;revision:string;live:string|null;operator:string;state:'asked'|'lapsed'|'unanswered'|'ended'|'refused';/** A later day of a series. */follows?:string;/** What the request for these pages may publish, in the words of a grant. */scopes?:string[]}
const kept=14*86_400_000
const tools=['pane.site.schedule','pane.dates.date','pane.posts.date']

/** Whether a yes can still set this date, and for a plan of pages the live version it was made against. Other changes do not matter. */
export const settable=async(db:D1Database,args:Record<string,any>)=>(await settables(db,[args]))[0]
/** The same for many requests, read together: each later version of the website is then read once and not once for each request. */
export async function settables(db:D1Database,asked:Record<string,any>[]):Promise<({live:string|null}|null)[]>{
 const whole=asked.filter(args=>args.target===undefined)
 if(!whole.length)return Promise.all(asked.map(args=>dateable(db,args)))
 const now=await db.prepare('SELECT c.version,s.live FROM pane_agent_control c LEFT JOIN pane_state s ON s.id=1 WHERE c.id=1').first<{version:number;live:string|null}>()
 const later=whole.filter(args=>args.before||args.version!==now?.version),lives=later.length?await plannable(db,later.map(args=>({revision:String(daysOf(args)[0].revision),version:Number(args.version),...(args.before?{last:String(args.revision)}:{})}))):[]
 return Promise.all(asked.map(args=>{
  if(args.target!==undefined)return dateable(db,args)
  if(!args.before&&args.version===now?.version)return {live:now!.live}
  const live=lives[later.indexOf(args)]
  return live?{live}:null
 }))
}
async function dateable(db:D1Database,args:Record<string,any>):Promise<{live:null}|null>{
 const {results}=await db.prepare('SELECT site FROM pane_revisions WHERE id=?1 OR id=(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)').bind(String(args.revision)).all<{site:string}>()
 try{
  const copies=results.map(row=>JSON.stringify(selectedCopy(JSON.parse(row.site) as Site,args.target)))
  return copies.length&&copies.every(copy=>copy===copies[0])?{live:null}:null
 }catch{return null}
}
// Why a request without a no was refused, by its code. A time that has passed is the only thing about the call itself that can go wrong after it was asked.
const refusals:Record<string,'lapsed'|'unanswered'|'ended'>={changed:'lapsed',approval_evidence_changed:'lapsed',revision_conflict:'lapsed',request_invalid:'unanswered',approval_expired:'unanswered',
 approval_authority_lost:'ended',approval_unbound:'ended',sponsor_unavailable:'ended',consent_revoked:'ended',insufficient_scope:'ended',agents_stopped:'ended',grant_revoked:'ended',role_required:'ended'}
export async function heldPlans(db:D1Database,now=Date.now()):Promise<HeldPlan[]>{
 // An expired or ended request has lost its arguments, and pane_unanswered_dates keeps what it asked for.
 const {results}=await db.prepare(`SELECT *,${liveWhen("COALESCE(json_extract(held.before,'$[0].revision'),held.revision)")} AS live FROM (
   SELECT a.rowid AS nr,a.id,json_extract(a.saved,'$.args') AS args,json_extract(a.saved,'$.principal.person.id') AS operator,json_extract(a.saved,'$.expires_at') AS expires,json_extract(a.saved,'$.principal.scopes') AS scopes,
    a.state!='pending' OR json_extract(a.saved,'$.expires_at')<=?2 AS over,iif(a.state='refused',COALESCE(json_extract(a.result,'$.code'),''),NULL) AS code,
    COALESCE(json_extract(a.saved,'$.args.target'),d.target) AS target,COALESCE(json_extract(a.saved,'$.args.revision'),d.revision) AS revision,COALESCE(json_extract(a.saved,'$.args.at'),d.at) AS at,
    COALESCE(json_extract(a.saved,'$.args.before'),(SELECT json_group_array(json_object('revision',u.revision,'at',u.at)) FROM (SELECT * FROM pane_unanswered_dates WHERE substr(id,1,length(a.id)+1)=a.id||':' ORDER BY id) u)) AS before
   FROM agent_door_approvals a LEFT JOIN pane_unanswered_dates d ON d.id=a.id
   WHERE (a.state IN ('pending','expired') AND json_extract(a.saved,'$.withdrawn') IS NULL OR a.state='refused' AND d.id IS NOT NULL AND json_extract(a.result,'$.code') IS NOT 'subject_erased')
    AND json_extract(a.saved,'$.tool') IN (SELECT value FROM json_each(?1)) AND json_extract(a.saved,'$.expires_at')>?3
  ) held WHERE revision IS NOT NULL AND at IS NOT NULL ORDER BY over,nr DESC LIMIT 50`).bind(JSON.stringify(tools),new Date(now).toISOString(),new Date(now-kept).toISOString())
  .all<{id:string;args:string|null;scopes:string|null;operator:string;expires:string;over:number;code:string|null;target:string|null;revision:string;at:string;live:string|null;before:string}>()
 const waiting=results.filter(row=>!row.over),can=await settables(db,waiting.map(row=>JSON.parse(row.args!)))
 return results.flatMap(row=>{
  const {id,operator,scopes,expires,over,code,target,revision,at,live,before}=row,days=daysOf({before:JSON.parse(before),revision,at}),first=Date.parse(days[0].at),still=over||can[waiting.indexOf(row)]
  // One yes sets all days of a series, and it is needed before the first of them.
  return days.map((day,index)=>({id,target,due:Date.parse(day.at),by:Math.min(first,Date.parse(expires)),revision:day.revision,live:target?null:index?days[index-1].revision:live,operator,
   state:code!==null?refusals[code]??'refused' as const:!still?'lapsed' as const:over||first<=now?'unanswered' as const:'asked' as const,...(index?{follows:id}:{}),...(target||!scopes?{}:{scopes:nativeScopes('site',JSON.parse(scopes))})}))
 }).filter(plan=>plan.by>now-kept)
}

/** Why a date fell, for the owner and for the agent. A later day of a series falls with the one that was open. */
export function dropped(state:string,reason:string|null,follows?:string|null):string{
 if(follows&&!['lapsed','unanswered','ended'].includes(state))return 'It was to follow an earlier day of the same series, and that one ended: '+dropped(state,reason)
 if(reason==='Publication window passed')return 'The website could not publish it at its time.'
 if(state==='missed')return 'Nobody approved it in time.'
 if(state==='unanswered')return 'Nobody said yes in time.'
 if(state==='ended')return 'Agents were stopped, or the access behind the request ended, before a yes could count.'
 if(state==='lapsed')return 'The same page or entry, or something it needs such as a form or the currency, was changed before anybody said yes. A yes no longer works.'
 if(state==='refused')return 'What it would publish is no longer allowed or no longer there, or its prices were written in another currency.'
 if(state==='cancelled')return reason==='Agents stopped'?'Agents were stopped, which ends every date they had set.'
  :reason?.startsWith('Native ')?'A person set another date for the same entry.':'The agent’s access or the owner’s approval behind it ended.'
 return reason==='Planned again'?'The same page was planned again, and the newer date counts.':'The same page or entry was changed after this was planned, so it was dropped.'
}

/** Whether the post or entry of a dropped plan is public after all, because somebody published these words another way. */
export function outAnyway(site:Site,live:Site|undefined,target:string){
 const [kind,parent,id]=target.split(':')
 if(kind==='item'){
  const [planned,now]=[site,live].map(from=>JSON.stringify(from?.collections?.find(list=>list.id===parent)?.items.find(item=>item.id===id)))
  return !!planned&&planned===now
 }
 const planned=site.posts?.find(post=>post.id===parent)?.content,now=live?.blogPosts?.find(post=>post.id===parent)?.content
 return !!planned&&!!now&&planned.title===now.title&&planned.body===now.body
}

type Open={id:string;kind:'schedule'|'date'|'held'}
/** The dates that stand now, set or waiting for a yes. */
export async function openPlans(db:D1Database):Promise<Open[]>{
 const {results}=await db.prepare(`SELECT id,'schedule' AS kind FROM pane_site_dates WHERE state IN ('pending','scheduled')
  UNION ALL SELECT id,'date' FROM pane_publisher_dates WHERE state IN ('pending','scheduled')`).all<Open>()
 return [...results,...(await heldPlans(db)).filter(plan=>plan.state==='asked').map(({id})=>({id,kind:'held' as const}))]
}
/** Which of these dates a change ended, by name, with the time each had and why. One that somebody cancelled or replaced on purpose is not among them. */
export async function fallen(db:D1Database,before:Open[]){
 if(!before.length)return []
 const ids=(kind:Open['kind'])=>JSON.stringify(before.filter(plan=>plan.kind===kind).map(plan=>plan.id))
 const {results}=await db.prepare(`SELECT p.target,p.due,p.state,p.reason,p.follows,r.site,l.site AS live FROM (
   SELECT id,NULL AS target,due,state,reason,revision,live,follows FROM pane_site_dates WHERE id IN (SELECT value FROM json_each(?1))
   UNION ALL SELECT id,target,due,state,reason,revision,NULL,NULL FROM pane_publisher_dates WHERE id IN (SELECT value FROM json_each(?2))
  ) p JOIN pane_revisions r ON r.id=p.revision LEFT JOIN pane_revisions l ON l.id=p.live WHERE p.state='stale' OR p.state='cancelled' AND p.reason IS NOT NULL ORDER BY p.due`)
  .bind(ids('schedule'),ids('date')).all<{target:string|null;due:number;state:string;reason:string|null;follows?:string|null;site:string;live:string|null}>()
 const held=new Set(JSON.parse(ids('held')) as string[]),lapsed=held.size?(await heldPlans(db)).filter(plan=>plan.state==='lapsed'&&held.has(plan.id)):[]
 const asked=await Promise.all(lapsed.map(async plan=>({...plan,reason:null,
  ...(await db.prepare('SELECT site,(SELECT site FROM pane_revisions WHERE id=?2) AS live FROM pane_revisions WHERE id=?1').bind(plan.revision,plan.live).first<{site:string;live:string|null}>())!})))
 const ended=[...results,...asked]
 if(!ended.length)return []
 const now=await db.prepare('SELECT r.site FROM pane_state s JOIN pane_revisions r ON r.id=s.live WHERE s.id=1').first<{site:string}>(),website=now?JSON.parse(now.site) as Site:undefined
 return ended.flatMap(({target,due,state,reason,follows,site,live})=>{
  const planned=JSON.parse(site) as Site,before=live?JSON.parse(live) as Site:null,changed=before&&!target?changedParts(planned,before):[]
  // Words that somebody published early are no loss.
  const missing=changed.filter(part=>!website||!holds(website,planned,[part]))
  // The day that brings back today's words is lost all the same when the day before it was planned anew.
  const left=!missing.length&&follows&&reason==='Planned again'?changed:missing
  if(target?outAnyway(planned,website,target):changed.length&&!left.length)return []
  let what=target??''
  if(target)try{const copy:any=selectedCopy(planned,target);what=copy.content?.title??copy.title}catch{/* Its target names it. */}
  else what=planTitle(planned,before,left)
  return [{what,plannedFor:new Date(due).toISOString(),spoken:spokenTime(due,planned.automations?.timeZone),why:dropped(state,reason,follows)}]
 })
}
