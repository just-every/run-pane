import type {Place} from './model'
import {advance} from './queue'

/** SQLite puts only A to Z in small letters. This does the same for the other letters of one address that is
 * already in small letters, so that JOSÉ@ and josé@ are one person here. The text holds no part of the address but numbers. */
export function lowered(email:string,column:string){
 const written=(text:string)=>`char(${[...text].map(letter=>letter.codePointAt(0)).join()})`
 const pairs=[...new Set(email)].filter(letter=>letter>'\x7f').slice(0,60).map(letter=>[letter.toUpperCase(),letter]).filter(([capital,letter])=>capital!==letter&&capital.toLowerCase()===letter)
 // Two letters go another way: Σ is ς at the end of a word, and İ becomes an i and a dot.
 const ends=[...new Set(email.match(/ς[^\p{L}]/gu)??[])]
 if(ends.length)pairs.push(['Σ','σ'],...ends.map(end=>['σ'+end.slice(1),end]))
 if(email.includes('i\u0307'))pairs.push(['İ','i\u0307'])
 return pairs.reduce((sql,[from,to])=>`replace(${sql},${written(from)},${written(to)})`,`lower(${column})`)
}
/** Everything held about one person's places, for the person and for the erasure that follows. */
export async function personPlaces(db:D1Database,email:string){
 const places=(await db.prepare(`SELECT p.*,e.title AS event_title FROM pane_places p JOIN pane_events e ON e.id=p.event WHERE ${lowered(email,'p.email')}=? ORDER BY p.created_at,p.id`).bind(email).all<Place&{event_title:string}>()).results
 const ids=JSON.stringify(places.map(place=>place.id)),own='(SELECT value FROM json_each(?))'
 const [payments,receipts,history,messages]=await db.batch([db.prepare(`SELECT * FROM pane_place_payments WHERE place IN ${own} ORDER BY id`).bind(ids),
  db.prepare(`SELECT r.* FROM pane_place_receipts r JOIN pane_place_payments x ON x.id=r.payment WHERE x.place IN ${own} ORDER BY r.recorded_at,r.id`).bind(ids),
  db.prepare(`SELECT at,place,what,reason,detail FROM pane_place_history WHERE place IN ${own} ORDER BY sequence`).bind(ids),
  db.prepare(`SELECT x.message,x.place,x.status,x.why,x.provider,x.receipt,x.at,m.event,COALESCE(json_extract(m.facts,'$.who'),m.who) AS who,m.subject,m.body FROM pane_place_mail x JOIN pane_place_messages m ON m.id=x.message WHERE x.place IN ${own} ORDER BY m.written_at,x.id`).bind(ids)])
 return {places,payments:payments.results,receipts:receipts.results as {id:string}[],history:history.results,
  messages:messages.results as {message:string;place:string;status:string;provider:string|null;receipt:string|null}[]}
}
/** The messages that go with a person: those only they got, those about their events that hold their full
 * name, and every one that holds their address. A name counts as a whole word, so Ed is not found in moved. */
export async function textsAbout(db:D1Database,places:Place[],email:string):Promise<string[]>{
 if(!places.length)return []
 const ids=JSON.stringify(places.map(place=>place.id)),names=[...new Set(places.map(place=>place.name.trim()).filter(Boolean))].map(name=>new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![\\p{L}\\p{N}])`,'iu'))
 const rows=(await db.prepare(`SELECT m.id,m.subject||char(10)||m.body AS words,(SELECT COUNT(*) FROM pane_place_mail WHERE message=m.id AND place NOT IN (SELECT value FROM json_each(?1))) AS others FROM pane_place_messages m
  WHERE m.event IN (SELECT event FROM pane_places WHERE id IN (SELECT value FROM json_each(?1))) OR m.id IN (SELECT message FROM pane_place_mail WHERE place IN (SELECT value FROM json_each(?1))) OR instr(${lowered(email,'m.subject||char(10)||m.body')},?2)>0`).bind(ids,email).all<{id:string;words:string;others:number}>()).results
 return rows.filter(row=>!row.others||row.words.toLowerCase().includes(email)||names.some(name=>name.test(row.words))).map(row=>row.id)
}
/** What an erased person's agent wrote and did not send stays unsent, for that reason. */
export const stopWriting=(db:D1Database,people:string,now:number)=>db.prepare(`UPDATE pane_place_mail SET status='skipped',at=?,why='The person whose agent wrote this message was erased.' WHERE status='prepared'
 AND message IN (SELECT id FROM pane_place_messages WHERE written_with IN (SELECT id FROM pane_api_tokens WHERE operator_id IN (SELECT value FROM json_each(?))))`).bind(now,people)
/** The counts and amounts stay, because the company's numbers must stay right. Who it was goes.
 * A place still to come is freed for the next person, since nobody could be told about it any more. */
export function erasePlaces(db:D1Database,places:Place[],texts:string[],now:number):D1PreparedStatement[]{
 if(!places.length)return []
 const ids=JSON.stringify(places.map(place=>place.id)),own='(SELECT value FROM json_each(?1))',payments=`(SELECT id FROM pane_place_payments WHERE place IN ${own})`
 return [
  db.prepare(`UPDATE pane_place_messages SET subject='Erased',body='' WHERE id IN ${own}`).bind(JSON.stringify(texts)),
  db.prepare(`UPDATE pane_place_mail SET status=CASE status WHEN 'prepared' THEN 'skipped' ELSE status END,why=CASE WHEN status='prepared' THEN 'This person was erased.' WHEN instr(why,'Where they said it: ') THEN 'This person had told the company to stop writing. Nothing was sent.' ELSE why END,receipt=NULL,at=COALESCE(at,?2) WHERE place IN ${own}`).bind(ids,now),
  db.prepare(`UPDATE pane_places SET state=CASE WHEN state IN ('place','waiting','offered') AND (state!='place' OR event IN (SELECT id FROM pane_events WHERE starts_at>?2)) THEN 'cancelled' ELSE state END,
   name='Erased person',email='',answers='[]',reason=NULL,offer_until=NULL,token=lower(hex(randomblob(24))),version=version+1,changed_at=?2 WHERE id IN ${own}`).bind(ids,now),
  db.prepare(`UPDATE pane_place_receipts SET reference='erased:'||id,other_reference=NULL,reason=NULL WHERE payment IN ${payments}`).bind(ids),
  db.prepare(`UPDATE pane_place_payments SET reference=NULL WHERE place IN ${own}`).bind(ids),
  db.prepare(`UPDATE pane_place_history SET reason=NULL,detail=json_remove(detail,'$.reference','$.session') WHERE place IN ${own}`).bind(ids),
  ...advance(db,now,[...new Set(places.map(place=>place.event))]),
 ]
}
