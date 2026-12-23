import {outsideTool,ToolRefusal,type OutsideEvent} from '../../modules/agent-door/index.ts'
import {capabilities} from '../roles'
import {refuseClosed} from './grants'

type Written={id:string;created_at:string}
type Moved={sequence:number;place:string;event:string;at:number;what:string;state:string;accepted:number;known:number;owed:number;next:number}

// What a person did on a page of theirs has neither an operator nor an agent in the history. Pane's own clock has none
// either, so only the steps a person can take count: taking a place or a turn in line, accepting an offer, and leaving.
const byPerson="h.actor IS NULL AND h.agent IS NULL AND h.what IN ('place','waiting','cancelled')"
// Somebody in the company has looked after this person since, so nobody has to be woken for it.
const lookedAfter='EXISTS(SELECT 1 FROM pane_place_history l WHERE l.place=h.place AND l.sequence>h.sequence AND (l.actor IS NOT NULL OR l.agent IS NOT NULL))'

/** Who wrote through the website, who took a place and who gave one back. Ids and times only. */
export const outside=outsideTool('pane',['INBOX-001','CMS-009'],async({since,limit},ctx):Promise<OutsideEvent[]>=>{
 // The same two doors the reads behind `open` have: the owner's Stop, and the person's place in the inbox.
 await refuseClosed(ctx,'inbox')
 if(!(await capabilities(ctx.db,ctx.person as {id:string;role:string})).includes('inbox:read'))
  throw new ToolRefusal('role_required','The person this agent acts for has no access to inquiries and places in Pane.',{next:'Ask the owner to assign the inbox role under Team, or to connect the agent for someone who has it.'})
 const [written,moved]=await ctx.db.batch([
  ctx.db.prepare(`SELECT m.id,m.created_at FROM pane_messages m INDEXED BY pane_messages_arrived WHERE m.created_at>=?1 AND m.status='new'
   AND json_extract(m.submission,'$.imported') IS NULL AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=m.id)
   ORDER BY m.created_at,m.id LIMIT ?2`).bind(since,limit),
  ctx.db.prepare(`SELECT h.sequence,h.place,h.event,h.at,h.what,p.state,
    EXISTS(SELECT 1 FROM pane_place_history b WHERE b.place=h.place AND b.sequence<h.sequence AND b.what='offered') AS accepted,
    EXISTS(SELECT 1 FROM pane_places o WHERE lower(o.email)=lower(p.email) AND o.id!=p.id AND o.created_at<p.created_at) AS known,
    EXISTS(SELECT 1 FROM pane_place_payments x JOIN pane_place_receipts r ON r.payment=x.id AND r.withdrawn_at IS NULL WHERE x.place=p.id
     GROUP BY x.place HAVING SUM(CASE r.kind WHEN 'received' THEN r.cents ELSE -r.cents END)>0) AS owed,
    EXISTS(SELECT 1 FROM pane_places w WHERE w.event=h.event AND w.state='offered') AS next
   FROM pane_place_history h INDEXED BY pane_place_history_at JOIN pane_places p ON p.id=h.place
   WHERE h.at>=?1 AND ${byPerson} AND p.email!='' AND NOT ${lookedAfter}
    AND CASE h.what WHEN 'cancelled' THEN p.state='cancelled' ELSE p.state IN ('place','waiting','offered') END
   ORDER BY h.at,h.sequence LIMIT ?2`).bind(Date.parse(since),limit),
 ])
 return [
  ...(written.results as Written[]).map(row=>({id:row.id,kind:'wrote',at:row.created_at,waits:true,open:{tool:'pane.inquiries.list',args:{id:row.id}}})),
  ...(moved.results as Moved[]).map(row=>{
   const left=row.what==='cancelled',booked=!left&&!row.accepted
   return {id:row.place+':'+row.sequence,kind:booked?'booked':'changed',at:new Date(row.at).toISOString(),
    // Leaving is done with, unless money came in that nobody gave back or the next in line was offered the place.
    waits:left?!!(row.owed||row.next):booked&&!row.known,open:{tool:'pane.places.list',args:{event:row.event,id:row.place}}}
  }),
 ].sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0).slice(0,limit)
})
