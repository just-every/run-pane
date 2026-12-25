import {revision} from './content'
import {dropped,heldPlans,type HeldPlan} from './held-plans'
import type {Revision,Site} from './model'
import {changedParts,holds,planTitle} from './plan-parts'
import {draftChanges} from './ui/draft-changes'

/** What an agent planned, by its name: asked for and waiting for the owner's yes, still ahead, or dropped without going public. */
export type AgentPlan={id:string;title:string;target:string|null;due:number;state:'asked'|'pending'|'scheduled'|'dropped';why?:string;/** Until when a yes still works, while it waits for one. */by?:number}
type Row={id:string;target:string|null;due:number;by?:number;state:string;reason:string|null;revision:string;live:string|null;operator:string}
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
/** Whether the post of a dropped plan is public after all, because somebody published these words another way. */
const outAnyway=(site:Site,live:Site|undefined,target:string)=>{
 const id=target.startsWith('post:')?target.slice(5):undefined,planned=site.posts?.find(post=>post.id===id)?.content,now=live?.blogPosts?.find(post=>post.id===id)?.content
 return !!planned&&!!now&&planned.title===now.title&&planned.body===now.body
}
async function sites(db:D1Database,ids:(string|null)[]){
 const {results}=await db.prepare('SELECT id,site FROM pane_revisions WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...new Set(ids.filter(id=>id))])).all<{id:string;site:string}>()
 return new Map(results.map(row=>[row.id,JSON.parse(row.site) as Site]))
}
const asRow=(plan:HeldPlan):Row=>({...plan,reason:null})
/** Plans of agents that are ahead, and those dropped in the last two weeks unless the same was planned anew or is public.
 * With a person, only the posts and entries that this person's agents planned are named. */
export async function agentPlans(db:D1Database,live?:Site,now=Date.now(),person?:string):Promise<AgentPlan[]>{
 const since=now-14*86_400_000
 const {results}=await db.prepare(`SELECT p.*,t.operator_id AS operator FROM (
   SELECT id,agent,target,revision,NULL AS live,due,state,reason FROM pane_publisher_dates d WHERE NOT EXISTS(SELECT 1 FROM pane_publisher_dates n WHERE n.target=d.target AND n.rowid>d.rowid)
   UNION ALL SELECT id,agent,NULL,revision,live,due,state,reason FROM pane_publisher_schedules
  ) p JOIN pane_api_tokens t ON t.id=p.agent
  WHERE p.state IN ('pending','scheduled') OR p.due>?1 AND (p.state IN ('stale','missed','refused') AND p.reason IS NOT 'Planned again' OR p.state='cancelled' AND p.reason IS NOT NULL)
  ORDER BY p.due LIMIT 50`).bind(since).all<Row>()
 const held=(await heldPlans(db,now)).map(asRow)
 const rows=[...results,...held].filter(row=>!person||!row.target||row.operator===person)
 const known=await sites(db,rows.flatMap(row=>[row.revision,row.live]))
 const plans=rows.flatMap(row=>{
  const site=known.get(row.revision),before=row.live?known.get(row.live)??null:null
  return site?[{row,site,before,parts:row.target?[row.target]:before?changedParts(site,before):[]}]:[]
 })
 // A request takes the place of an earlier one, but not of a date that the owner had agreed to: that it fell is still news.
 const ahead=plans.filter(({row})=>open.includes(row.state)),instead=(state:string)=>ahead.filter(plan=>plan.row.state!=='asked'||state==='lapsed'||state==='unanswered')
 return plans.filter(({row,site,parts})=>open.includes(row.state)||
   !instead(row.state).some(plan=>plan.parts.some(part=>parts.includes(part)))&&!(row.target?outAnyway(site,live,row.target):!!live&&parts.length>0&&holds(live,site,parts)))
  .sort((a,b)=>a.row.due-b.row.due)
  .map(({row:{id,target,due,by,state,reason},site,before})=>({id,title:(target?entry(site,target):planTitle(site,before))??'A deleted entry',target,due,
   ...(open.includes(state)?{state:state as AgentPlan['state'],...(by===undefined?{}:{by})}:{state:'dropped' as const,why:dropped(state,reason)})}))
}
