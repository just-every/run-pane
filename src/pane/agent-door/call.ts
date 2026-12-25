import {prepareBearerWrite,ToolRefusal,type ToolContext} from '../../modules/agent-door/index.ts'
import type {Bindings} from '../../auth.server'
import {recordApi} from '../api-tokens'
import {auditedDatabase} from '../audit'
import {paneResponse} from '../handler'
import {doorIdentity,type Grant} from './grants'

export type Route={grant:Grant;method:'GET'|'POST';path:string}
const codes:Record<number,string>={400:'request_invalid',403:'not_permitted',404:'not_found',409:'changed',413:'too_large'}
const next:Record<number,string>={
 400:'Correct the arguments and call again. Nothing was changed.',
 403:'Nothing was changed. Ask the owner for the permission or do this step in Pane.',
 404:'Read the current list and use an id from it.',
 409:'Read the current state again before you decide what to do. Never resend the old version.',
 413:'Send a smaller request.',
}
/** A fault of the store or of Pane itself, unlike an answer Pane gives in its own words. 503 is such an answer: nothing was sent. */
const broke=(status:number,error:string)=>status>=500&&status!==503||/\bD1_[A-Z_]*ERROR\b|\bSQLITE_[A-Z]+\b/.test(error)
/** One call to the same route, checks and activity record as scripts/pane.mjs.
 * A refusal keeps Pane's own words. */
export async function callPane(env:Bindings,ctx:ToolContext,route:Route,input:Record<string,unknown>,writes:boolean,blog?:string):Promise<Record<string,unknown>>{
 const identity=await doorIdentity(env.DB,ctx,route.grant,blog),url=new URL('/api/pane'+route.path,env.AUTH_ORIGIN)
 const headers=new Headers({Origin:url.origin})
 let body:string|undefined
 if(route.method==='POST'){
  headers.set('content-type','application/json')
  body=JSON.stringify(input)
 }else for(const [key,value] of Object.entries(input))if(value!==undefined)url.searchParams.set(key,String(value))
 const request=new Request(url,{method:route.method,headers,body})
 // Pause, Stop, withdrawal and roles are read in each commit already. This adds
 // the one credential the Business retired while the call was running, and the
 // owner's lasting yes the call runs on: once it is taken back, no further mail leaves.
 if(writes)identity.fence=prepareBearerWrite(ctx,`UPDATE pane_audit_context SET valid=0 WHERE ${ctx.standing?`id=1 AND NOT (${ctx.standing.sql}) OR `:''}id=1 AND NOT`,...ctx.standing?.values??[])
 const response=await paneResponse(request,{...env,DB:auditedDatabase(env.DB,identity.operator.id,'workspace.change',identity)},identity)
 if(!response)throw Error('Unknown Pane route.')
 await recordApi(env.DB,identity,request,response.status)
 const result=await response.json() as Record<string,unknown>
 // The commit found access closed: a Pause, Stop, withdrawal or role change while the call ran.
 if(!response.ok&&/CHECK constraint failed: valid=1/.test(String(result.error)))throw new ToolRefusal('access_changed','Access ended or was paused while this call was running. Nothing was changed.',
  {next:'Read pane.site.status. If that is refused too, stop and tell the owner.'})
 // Something broke on the way. A read can be repeated. What a write did by then, a mail that left included, nobody knows:
 // the door then says so, keeps the key, and tells neither the agent nor the owner to ask again.
 if(!response.ok&&broke(response.status,String(result.error))){
  if(writes)throw Error('Pane could not finish this call: '+result.error)
  throw new ToolRefusal('refused','Pane could not read this right now.',{next:'Call again in a minute. If it goes on, tell the owner.'})
 }
 if(!response.ok)throw new ToolRefusal(codes[response.status]??'refused',String(result.error??'Pane refused this call.'),
  {next:next[response.status]??'Check the current state with the owner before trying again.'})
 return result
}
