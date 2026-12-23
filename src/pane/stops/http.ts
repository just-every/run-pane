import type {Bindings} from '../../auth.server'
import {inboxCheck} from '../agent-inquiries'
import type {ApiIdentity} from '../api-tokens'
import type {Capability} from '../roles'
import {readStops,stopTime,STOPS_AT_ONCE} from './company-stops'
import {addStops,stopsSince,tellStops} from './stops'

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}})

/** The two calls that carry stops between the tools of a company. Only an agent's grant opens them. */
export async function stopsResponse(request:Request,env:Bindings,session:ApiIdentity,caps:Capability[]):Promise<Response|null>{
 const url=new URL(request.url),reading=url.pathname==='/api/pane/stops'
 if(!reading&&url.pathname!=='/api/pane/stops/take')return null
 const scope=reading?'stops:read':'stops:write'
 if(!session.tokenId||!session.scopes?.includes(scope)||!caps.includes('inbox:write'))return json({error:'Requires a grant for stops and a current inbox assignment.'},403)
 if(request.method!==(reading?'GET':'POST'))return json({error:'Method not allowed.'},405)
 const check=inboxCheck(env.DB,session,scope)
 if(reading){await env.DB.batch([check]);return json(await stopsSince(env.DB,url.searchParams.get('since')??''))}
 if(Number(request.headers.get('content-length')??0)>1048576)return json({error:'Input too large.'},413)
 const {stops:rows,since}=await request.json() as Record<string,unknown>
 if(!Array.isArray(rows)||rows.length>STOPS_AT_ONCE||since!==undefined&&typeof since!=='string')throw Error(`Send stops, a list of at most ${STOPS_AT_ONCE}, each with email, at and said_to.`)
 const now=Date.now(),{stops,unreadable}=readStops(rows,now),times=new Set(rows.map(row=>/T/.test(String(row?.at))?stopTime(row.at,now):null))
 const answer=await addStops(env.DB,stops.map(stop=>({...stop,timed:times.has(stop.at)})),'taken',[check])
 // Kept here already. What the relay does not take now it is told with the next minute's sweep.
 await tellStops(env)
 return json({...answer,unreadable,...(since===undefined?{}:await stopsSince(env.DB,since,stops.map(stop=>stop.email)))})
}
