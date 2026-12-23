import {revision} from './content'
import type {Revision,Site} from './model'
import {draftChanges} from './ui/draft-changes'

/** What an agent planned, by its name: still ahead, or dropped without going public. */
export type AgentPlan={title:string;target:string|null;due:number;state:'pending'|'scheduled'|'dropped';why?:string}
const why:Record<string,string>={
 stale:'The same page or entry was changed after this was planned, so it was dropped.',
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
const outAnyway=(site:Site,live:Site|undefined,target:string|null)=>{
 const id=target?.startsWith('post:')?target.slice(5):undefined,planned=site.posts?.find(post=>post.id===id)?.content,now=live?.blogPosts?.find(post=>post.id===id)?.content
 return !!planned&&!!now&&planned.title===now.title&&planned.body===now.body
}
/** Plans of agents that are ahead, and those dropped in the last two weeks unless the same was planned anew or is public. */
export async function agentPlans(db:D1Database,live?:Site,now=Date.now()):Promise<AgentPlan[]>{
 const {results}=await db.prepare(`SELECT p.target,p.due,p.state,p.reason,r.site FROM (
   SELECT target,revision,due,state,reason FROM pane_publisher_dates d WHERE state IN ('pending','scheduled','stale','missed','refused')
    AND NOT EXISTS(SELECT 1 FROM pane_publisher_dates n WHERE n.target=d.target AND n.rowid>d.rowid)
   UNION ALL SELECT NULL,revision,due,state,reason FROM pane_publisher_schedules s WHERE state IN ('pending','scheduled','stale','missed','refused')
    AND (state IN ('pending','scheduled') OR NOT EXISTS(SELECT 1 FROM pane_publisher_schedules n WHERE n.rowid>s.rowid))
  ) p JOIN pane_revisions r ON r.id=p.revision WHERE p.state IN ('pending','scheduled') OR p.due>? ORDER BY p.due LIMIT 50`)
  .bind(now-14*86_400_000).all<{target:string|null;due:number;state:string;reason:string|null;site:string}>()
 return results.map(({site,...plan})=>({...plan,site:JSON.parse(site) as Site})).filter(({state,site,target})=>state==='pending'||state==='scheduled'||!outAnyway(site,live,target))
  .map(({target,due,state,reason,site})=>({title:name(site,target)??'A deleted entry',target,due,
  ...(state==='pending'||state==='scheduled'?{state}:{state:'dropped' as const,why:state==='missed'&&reason==='Publication window passed'?'The website could not publish it at its time.':why[state]})}))
}
