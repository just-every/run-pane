import {revision} from './content'
import type {Revision,Site} from './model'
import {draftChanges} from './ui/draft-changes'

/** What an agent planned, by its name: still ahead, or dropped without going public. */
export type AgentPlan={title:string;due:number;state:'pending'|'scheduled'|'dropped';why?:string}
const why:Record<string,string>={
 stale:'The website or its draft was changed after this was planned, so it was dropped.',
 missed:'Nobody approved it in time.',
 refused:'What it would publish is no longer allowed or no longer there.',
}
const name=(site:Site,target:string|null)=>{
 const [kind,parent,id]=(target??'').split(':')
 return kind==='post'?site.posts?.find(post=>post.id===parent)?.content.title:kind==='item'?site.collections?.find(list=>list.id===parent)?.items.find(item=>item.id===id)?.title:'The whole draft of the website'
}
/** What the owner said no to in an agent's request and the draft still holds. The owner's own yes to the draft would publish it. */
export async function declinedChanges(db:D1Database,draft:Revision|null,live:Revision|null):Promise<string[]>{
 if(!draft||!live||draft.id===live.id)return []
 const {results}=await db.prepare(`SELECT r.* FROM pane_revisions r WHERE r.id IN (
   SELECT json_extract(saved,'$.summary.nativeTarget.id') FROM agent_door_approvals WHERE state='rejected' AND json_extract(saved,'$.summary.nativeTarget.kind')='revision'
   UNION SELECT revision FROM pane_publication_requests WHERE state='denied' AND action='publish'
   UNION SELECT revision FROM pane_publisher_schedules WHERE state='denied') ORDER BY r.created_at DESC,r.id DESC LIMIT 5`).all()
 const declined=new Set(results.flatMap(row=>draftChanges(revision(row).site,live.site)))
 return declined.size?draftChanges(draft.site,live.site).filter(line=>declined.has(line)):[]
}
/** Plans of agents that are ahead, and those dropped in the last two weeks unless the same was planned anew. */
export async function agentPlans(db:D1Database,now=Date.now()):Promise<AgentPlan[]>{
 const {results}=await db.prepare(`SELECT p.target,p.due,p.state,p.reason,r.site FROM (
   SELECT target,revision,due,state,reason FROM pane_publisher_dates d WHERE state IN ('pending','scheduled','stale','missed','refused')
    AND NOT EXISTS(SELECT 1 FROM pane_publisher_dates n WHERE n.target=d.target AND n.rowid>d.rowid)
   UNION ALL SELECT NULL,revision,due,state,reason FROM pane_publisher_schedules s WHERE state IN ('pending','scheduled','stale','missed','refused')
    AND NOT EXISTS(SELECT 1 FROM pane_publisher_schedules n WHERE n.rowid>s.rowid)
  ) p JOIN pane_revisions r ON r.id=p.revision WHERE p.state IN ('pending','scheduled') OR p.due>? ORDER BY p.due LIMIT 50`)
  .bind(now-14*86_400_000).all<{target:string|null;due:number;state:string;reason:string|null;site:string}>()
 return results.map(({target,due,state,reason,site})=>({title:name(JSON.parse(site),target)??'A deleted entry',due,
  ...(state==='pending'||state==='scheduled'?{state}:{state:'dropped' as const,why:state==='missed'&&reason==='Publication window passed'?'The website could not publish it at its time.':why[state]})}))
}
