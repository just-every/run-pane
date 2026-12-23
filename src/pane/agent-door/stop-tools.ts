import {STOP_CALLS,STOP_SCOPES,STOPS_AT_ONCE} from '../stops/company-stops'
import type {Facts,Tool} from './tool'

const clauses=['INBOX-001','API-001'],{read,take}=STOP_CALLS
const standard:Facts[number]={class:'standard',facts:{measure:1}},people=(measure:number):Facts[number]=>({class:'sensitive',facts:{measure:Math.max(1,measure),kind:'stops'}})
/** Who said stop, in the two calls that every tool of a company has. */
export const stopTools:Tool[]=[
 {name:'pane.stops.read',title:read.title,description:read.description,scope:STOP_SCOPES.read,route:{grant:'inbox',method:'GET',path:'/stops'},schemas:read,readOnly:true,untrusted:true,clauses,classes:['standard','sensitive'],
  facts:async(_,ctx)=>[standard,people(Math.min(STOPS_AT_ONCE,(await ctx.db.prepare('SELECT COUNT(*) AS total FROM pane_stops WHERE email IS NOT NULL').first<{total:number}>())!.total))]},
 // Taking stops shows nobody's address. With since the answer does, so it counts as reading them too.
 {name:'pane.stops.take',title:take.title,description:take.description,scope:STOP_SCOPES.take,route:{grant:'inbox',method:'POST',path:'/stops/take'},schemas:take,untrusted:true,clauses,classes:['standard','sensitive'],kind:'stops',
  facts:args=>args.since===undefined?[standard]:[standard,people(STOPS_AT_ONCE)],
  summary:args=>({items:[`Take ${args.stops.length} ${args.stops.length===1?'stop':'stops'} said to the company or to another tool. Pane then sends these people no letter. It sends nothing now and lifts no stop.`,...(args.since===undefined?[]:['Also read the stops Pane learned of since the last time'])]})},
]
