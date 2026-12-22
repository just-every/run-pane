import type {Place} from './model'
import {advance} from './queue'

/** Everything held about one person's places, for the person and for the erasure that follows. */
export async function personPlaces(db:D1Database,email:string){
 const places=(await db.prepare('SELECT p.*,e.title AS event_title FROM pane_places p JOIN pane_events e ON e.id=p.event WHERE lower(p.email)=? ORDER BY p.created_at,p.id').bind(email).all<Place&{event_title:string}>()).results
 const ids=JSON.stringify(places.map(place=>place.id)),own='(SELECT value FROM json_each(?))'
 const [payments,receipts,history]=await db.batch([db.prepare(`SELECT * FROM pane_place_payments WHERE place IN ${own} ORDER BY id`).bind(ids),
  db.prepare(`SELECT r.* FROM pane_place_receipts r JOIN pane_place_payments x ON x.id=r.payment WHERE x.place IN ${own} ORDER BY r.recorded_at,r.id`).bind(ids),
  db.prepare(`SELECT at,place,what,reason,detail FROM pane_place_history WHERE place IN ${own} ORDER BY sequence`).bind(ids)])
 return {places,payments:payments.results,receipts:receipts.results as {id:string}[],history:history.results}
}
/** The counts and amounts stay, because the company's numbers must stay right. Who it was goes.
 * A place still to come is freed for the next person, since nobody could be told about it any more. */
export function erasePlaces(db:D1Database,places:Place[],now:number):D1PreparedStatement[]{
 if(!places.length)return []
 const ids=JSON.stringify(places.map(place=>place.id)),own='(SELECT value FROM json_each(?1))',payments=`(SELECT id FROM pane_place_payments WHERE place IN ${own})`
 return [
  db.prepare(`UPDATE pane_places SET state=CASE WHEN state IN ('place','waiting','offered') AND (state!='place' OR event IN (SELECT id FROM pane_events WHERE starts_at>?2)) THEN 'cancelled' ELSE state END,
   name='Erased person',email='',answers='[]',reason=NULL,offer_until=NULL,token=lower(hex(randomblob(24))),version=version+1,changed_at=?2 WHERE id IN ${own}`).bind(ids,now),
  db.prepare(`UPDATE pane_place_receipts SET reference='erased:'||id,other_reference=NULL,reason=NULL WHERE payment IN ${payments}`).bind(ids),
  db.prepare(`UPDATE pane_place_payments SET reference=NULL WHERE place IN ${own}`).bind(ids),
  db.prepare(`UPDATE pane_place_history SET reason=NULL,detail=json_remove(detail,'$.reference') WHERE place IN ${own}`).bind(ids),
  ...advance(db,now,[...new Set(places.map(place=>place.event))]),
 ]
}
