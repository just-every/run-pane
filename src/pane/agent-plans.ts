import {revision} from './content'
import {dropped,heldPlans,outAnyway,type HeldPlan} from './held-plans'
import type {Revision,Site} from './model'
import {changedParts,holds,obstacle,planTitle} from './plan-parts'
import {outOfScope} from './plan-scope'
import {draftChanges} from './ui/draft-changes'

/** What an agent planned, by its name: asked for and waiting for the owner's yes, still ahead, or dropped without going public. */
export type AgentPlan={id:string;title:string;target:string|null;due:number;state:'asked'|'pending'|'scheduled'|'dropped';why?:string;/** Why it would not go public if its time were now. */problem?:string;/** What the owner can do about it in time, where that leaves the plan as it was agreed. */cure?:string;/** Until when a yes still works, while it waits for one. */by?:number;/** A later day of a series, and the schedule or request it stands and falls with. */follows?:string
 /** What of the website it changes and is not public. */parts:string[];/** It had the yes it needed. */agreed:boolean}
type Row={id:string;target:string|null;due:number;by?:number;state:string;reason:string|null;revision:string;live:string|null;operator:string;/** Plans of pages in the order they were made. */nr?:number|null;follows?:string|null;/** What the grant behind it may publish. A grant that changes ends its plans, so these are the permissions it was made with. */scopes?:string[]|string}
const open=['asked','pending','scheduled']

const entry=(site:Site,target:string)=>{
 const [kind,parent,id]=target.split(':')
 return kind==='post'?site.posts?.find(post=>post.id===parent)?.content.title:site.collections?.find(list=>list.id===parent)?.items.find(item=>item.id===id)?.title
}
/** What the owner said no to in an agent's request and the draft still holds. The owner's own yes to the draft would publish it. */
export async function declinedChanges(db:D1Database,draft:Revision|null,live:Revision|null):Promise<string[]>{
 if(!draft||!live||draft.id===live.id)return []
 // A later yes to this very draft at a set time takes the no back.
 if(await db.prepare("SELECT 1 FROM pane_publisher_schedules WHERE revision=? AND state='scheduled'").bind(draft.id).first())return []
 // What a request changed is measured against the website of that day: a page that changed since was not part of it.
 const {results}=await db.prepare(`SELECT r.*,(SELECT l.site FROM pane_approvals a JOIN pane_revisions l ON l.id=a.revision WHERE a.created_at<=r.created_at ORDER BY a.created_at DESC LIMIT 1) AS before FROM pane_revisions r WHERE r.id IN (
   SELECT json_extract(saved,'$.summary.nativeTarget.id') FROM agent_door_approvals WHERE state='rejected' AND json_extract(saved,'$.summary.nativeTarget.kind')='revision'
   UNION SELECT revision FROM pane_publication_requests WHERE state='denied' AND action='publish'
   UNION SELECT revision FROM pane_publisher_schedules WHERE state='denied') ORDER BY r.created_at DESC,r.id DESC LIMIT 5`).all<Parameters<typeof revision>[0]&{before:string|null}>()
 const declined=new Set(results.flatMap(({before,...row})=>before?draftChanges(revision(row).site,JSON.parse(before) as Site):[]))
 // That a page changed at all says nothing of what was declined on it. Each line below that names its page itself.
 return declined.size?draftChanges(draft.site,live.site).filter(line=>declined.has(line)&&!line.startsWith('Changed page: ')):[]
}
async function sites(db:D1Database,ids:(string|null)[]){
 const {results}=await db.prepare('SELECT id,site,created_at FROM pane_revisions WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(ids.filter(id=>id))])).all<{id:string;site:string;created_at:string}>()
 return new Map(results.map(row=>[row.id,{site:JSON.parse(row.site) as Site,at:row.created_at}]))
}
const asRow=(plan:HeldPlan):Row=>({...plan,reason:null})
/** Plans of agents that are ahead, and those dropped in the last two weeks unless the same was planned anew or is public. Of a plan
 * with several pages only the pages are named that are neither.
 * With a person, only the posts and entries that this person's agents planned are named, and only with their plans what their permissions stop. */
export async function agentPlans(db:D1Database,live?:Site,now=Date.now(),person?:string):Promise<AgentPlan[]>{
 const since=now-14*86_400_000
 // Every plan is a whole website to read, so there is an end to them. Those that fell never take the place of one that is ahead.
 const {results}=await db.prepare(`SELECT * FROM (SELECT p.*,t.operator_id AS operator,t.scopes,ROW_NUMBER() OVER(PARTITION BY p.state IN ('pending','scheduled') ORDER BY p.due) AS place FROM (
   SELECT id,agent,target,revision,NULL AS live,due,state,reason,NULL AS nr,NULL AS follows FROM pane_publisher_dates d WHERE NOT EXISTS(SELECT 1 FROM pane_publisher_dates n WHERE n.target=d.target AND n.rowid>d.rowid)
   UNION ALL SELECT id,agent,NULL,revision,live,due,state,reason,nr,follows FROM pane_site_dates
  ) p JOIN pane_api_tokens t ON t.id=p.agent
  WHERE p.state IN ('pending','scheduled') OR p.due>?1 AND (p.state IN ('stale','missed','refused') OR p.state='cancelled' AND p.reason IS NOT NULL)
  ) WHERE place<=50 ORDER BY due`).bind(since).all<Row>()
 const held=(await heldPlans(db,now)).map(asRow)
 const rows=[...results,...held].filter(row=>!person||!row.target||row.operator===person),fell=rows.filter(row=>!row.target&&!open.includes(row.state))
 // What took the place of a dropped plan can be over by now: it went public, was called off, or fell and is named itself.
 const later=fell.length?(await db.prepare(`SELECT s.rowid AS nr,s.id,s.revision,s.live,s.due,s.state,s.reason FROM pane_publisher_schedules s JOIN pane_revisions r ON r.id=s.revision
   WHERE s.state NOT IN ('pending','scheduled') AND r.created_at>(SELECT MIN(created_at) FROM pane_revisions WHERE id IN (SELECT value FROM json_each(?1))) ORDER BY s.rowid DESC LIMIT 50`)
  .bind(JSON.stringify(fell.map(row=>row.revision))).all<Row>()).results.map(row=>({...row,target:null,operator:''})):[]
 const known=await sites(db,[...rows,...later].flatMap(row=>[row.revision,row.live])),read=(row:Row)=>{
  const {site,at=''}=known.get(row.revision)??{},before=row.live?known.get(row.live)?.site??null:null
  return site?[{row,site,at,before,parts:row.target?[row.target]:before?changedParts(site,before):[]}]:[]
 }
 const plans=rows.flatMap(read),ahead=plans.filter(({row})=>open.includes(row.state)),over=later.flatMap(read)
 type Read=typeof plans[number]
 const after=(a:Read,b:Read)=>a.row.nr&&b.row.nr?a.row.nr>b.row.nr:a.at>b.at
 /** What of a dropped plan is still missing: neither planned again since nor public in these words. Null when nothing is. */
 const missing=(plan:Read)=>{
  const {row,site,parts}=plan,again=row.reason==='Planned again'
  // A request takes the place of an earlier one, but not of a date that the owner had agreed to: that it fell is still news.
  const instead=[...ahead.filter(other=>other.row.state!=='asked'||['lapsed','unanswered','ended'].includes(row.state)),...over.filter(other=>after(other,plan))]
   // A later day of a series is still missing when what was planned instead comes before it, unless that is a series again.
   .filter(other=>!row.follows||other.row.due>=row.due||other.row.follows)
  const left=parts.filter(part=>!instead.some(other=>other.parts.includes(part))&&!(live&&(row.target?outAnyway(site,live,row.target):holds(live,site,[part]))))
  return left.length||!parts.length&&!again?left:null
 }
 return plans.flatMap(plan=>{
  const {row:{id,target,due,by,state,reason,follows},site,before,parts}=plan,isOpen=open.includes(state),left=isOpen?parts:missing(plan)
  if(!left)return []
  const problem=isOpen&&live&&before?obstacle(site,before,live):undefined,granted=plan.row.scopes
  const scope=isOpen&&live&&before&&!problem&&granted&&(!person||plan.row.operator===person)?outOfScope(site,before,live,typeof granted==='string'?JSON.parse(granted):granted,follows):undefined
  const rest=left.length<parts.length?parts.filter(part=>!left.includes(part)):[]
  return [{id,title:(target?entry(site,target):planTitle(site,before,left))??'A deleted entry',target,due,parts:left,agreed:!!plan.row.nr&&!['pending','missed'].includes(state),...(follows?{follows}:{}),...(problem?{problem}:{}),...scope,...(isOpen?{state:state as AgentPlan['state'],...(by===undefined?{}:{by})}
   :{state:'dropped' as const,why:rest.length?`It was planned together with ${planTitle(site,before,rest)}, which has changed, gone public or been planned again since. This part did not go public.`:dropped(state,reason,follows)})}]
 }).sort((a,b)=>a.due-b.due)
}
