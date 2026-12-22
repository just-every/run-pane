import type {ToolContext} from '../../modules/agent-door/index.ts'
import type {Args} from './summaries'
import type {Tool} from './tool'

type Held={id:string;tool:string;args:string;key:string|null;expires:string;asked:string|null}
const shown=20

/** The calls of this agent, for the person it acts for, that would change what is public and still wait
 * for a yes. Another agent's or person's requests are left out. A caller that lost its first answer
 * finds here everything it needs to repeat that call instead of asking a second time. */
export async function waiting(tools:readonly Tool[],version:unknown,ctx:ToolContext):Promise<Args>{
 const titles=new Map(tools.filter(tool=>!tool.readOnly&&tool.classes?.includes('live')).map(tool=>[tool.name,tool.title]))
 const {results}=await ctx.db.prepare(`SELECT a.id,json_extract(a.saved,'$.tool') AS tool,json_extract(a.saved,'$.args') AS args,
   json_extract(a.saved,'$.key') AS key,json_extract(a.saved,'$.expires_at') AS expires,log.at AS asked
  FROM agent_door_approvals a LEFT JOIN agent_door_audit log ON log.id=json_extract(a.saved,'$.decision_id')
  WHERE a.state='pending' AND json_extract(a.saved,'$.tool') IN (SELECT value FROM json_each(?1))
   AND json_extract(a.saved,'$.principal.agent.id')=?2 AND json_extract(a.saved,'$.principal.person.id')=?3
   AND json_type(a.saved,'$.args')='object' AND json_type(a.saved,'$.businessAuthority')='object' AND json_extract(a.saved,'$.withdrawn') IS NULL
   AND json_extract(a.saved,'$.expires_at')>?4
  ORDER BY expires DESC,a.id LIMIT ?5`).bind(JSON.stringify([...titles.keys()]),ctx.agent.id,ctx.person.id,new Date(ctx.now()).toISOString(),shown+1).all<Held>()
 return {
  waiting:results.slice(0,shown).map(row=>{
   const args:Args=JSON.parse(row.args)
   return {tool:row.tool,title:titles.get(row.tool),arguments:{...args,...(row.key===null?{}:{idempotency_key:row.key})},askedAt:row.asked,
    approval:{url:`${ctx.origin}/agents/approvals/${row.id}`,expires_at:row.expires},
    // Cancelling names no version, so nothing can overtake it.
    current:args.version===undefined||args.version===version}
  }),
  ...(results.length>shown?{moreWaiting:true}:{}),
 }
}
