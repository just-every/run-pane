import { normalizeEmail } from '../modules/operator-auth/index.mjs'
import { sha256 } from '../modules/import-kit/src/provenance/identity'

export type PeopleKind = 'subscribed'|'unsubscribed'|'cleaned'|'members'
export type SitePerson = { key:string; email:string; fence:string; fields:string; areas:string[] }
type SourceRow = { id:string; row:number; reason?:string; person?:SitePerson }
const supportedColumns = new Set(['email','emailaddress','firstname','lastname','name','fullname','memberareas','membersince','subscribersince','consentdate','consentsource','source','subscribedon','subscribedat','dateadded','mailinglist'])
export const emailFence = (email:string) => sha256(JSON.stringify(['pane-site-person',email]))

export function sitePerson(kind:PeopleKind, sourceId:string, rowId:string, values:Record<string,string>, address:string, columns:string[], areaCell:string): {reason:string}|{person:SitePerson} {
 let email:string
 try { email=normalizeEmail(address) } catch { return {reason:'A valid, unambiguous email address is required.'} }
 // These exports encode authority in the selected segment. An unfamiliar
 // column might qualify that authority (for example, a cancelled order).
 const restriction=kind==='unsubscribed'||kind==='cleaned'
 if(kind==='subscribed' && columns.some(label=>label==='memberareas'||label==='membersince'))return {reason:'A membership export cannot establish a newsletter subscription.'}
 if(!restriction && columns.some(label=>!supportedColumns.has(label)))return {reason:'Unrecognized people-export column. Review its meaning before moving this row.'}
 const areas=kind==='members'?[...new Set(areaCell.split(',').map(area=>area.trim()))]:[]
 if(areas.some(area=>!area||area.length>240))return {reason:'The membership row needs its original member area names.'}
 // Each opt-out/bounce observation applies even if two source rows have
 // different names or extra columns. Neither can grant email permission.
 const key=restriction?rowId:sha256(JSON.stringify([sourceId,kind,email]))
 const fields=JSON.stringify(Object.fromEntries(Object.entries(values).sort(([a],[b])=>a<b?-1:a>b?1:0)))
 return {person:{key,email,fence:emailFence(email),fields,areas}}
}

type Observation = { id:string; fields:string|null; email:string|null; areas:string|null; source_id:string|null; kind:string|null; erased:number; restricted:number }
const blocked = "EXISTS(SELECT 1 FROM pane_site_people r WHERE r.email=j.value->>'email' AND r.kind IN ('unsubscribed','cleaned'))"
const erased = "EXISTS(SELECT 1 FROM pane_erased_site_people WHERE id=j.value->>'fence')"

export async function importSitePeople(db:D1Database,actor:{id:string;version:number},rows:SourceRow[],kind:PeopleKind,sourceId:string,apply:boolean) {
 const people=new Map<string,SitePerson>(), firstRow=new Map<string,number>(), ambiguous=new Set<string>()
 for(const {person,row} of rows)if(person){
  const prior=people.get(person.key)
  if(prior && prior.fields!==person.fields)ambiguous.add(person.key)
  if(!prior)firstRow.set(person.key,row)
  people.set(person.key,person)
 }
 for(const key of ambiguous)people.delete(key)
 const input=JSON.stringify([...people.values()])
 const owner="EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND version=? AND role='owner' AND status='active')"
 const read=db.prepare(`SELECT j.value->>'key' AS id,p.fields,p.email,p.areas,p.kind,p.source_id,${erased} AS erased,${blocked} AS restricted
  FROM json_each(?) j LEFT JOIN pane_site_people p ON p.id=j.value->>'key'`).bind(input)
 const statements=[db.prepare(`SELECT ${owner} AS authorized`).bind(actor.id,actor.version)]
 if(apply)statements.push(db.prepare(`INSERT INTO pane_site_people(id,source_id,kind,email,fields,areas)
  SELECT j.value->>'key',?,?,j.value->>'email',j.value->>'fields',j.value->'areas' FROM json_each(?) j
  WHERE ${owner} AND NOT ${erased} AND (?!='subscribed' OR NOT ${blocked})
  ON CONFLICT(id) DO NOTHING`).bind(sourceId,kind,input,actor.id,actor.version,kind))
 const results=await db.batch<Observation & {authorized:number}>([...statements,read])
 if(!results[0].results[0]?.authorized)throw Error('The reviewed owner session is no longer active.')
 const observed=new Map(results.at(-1)!.results.map(row=>[row.id,row]))
 const inventory=rows.map(({id,row,person,reason})=>{
  const stored=person && observed.get(person.key)
  if(person && ambiguous.has(person.key))reason='Conflicting rows name the same destination identity.'
  else if(person && firstRow.get(person.key)!==row)reason='Duplicate destination identity and fields from row '+firstRow.get(person.key)+'.'
  else if(stored?.erased)reason='Person erasure prevents restoring this address.'
  else if(kind==='subscribed' && stored?.restricted)reason='An opt-out or bounce suppresses this address across mailing lists.'
  else if(stored?.fields && person && (stored.fields!==person.fields || stored.email!==person.email || stored.source_id!==sourceId || stored.kind!==kind || stored.areas!==JSON.stringify(person.areas)))reason='The destination identity already has different source fields.'
  if(apply && !reason && !stored?.fields)throw Error('An expected destination record is missing.')
  return {id,row,state:reason?'not-carried':stored?.fields?'carried':'planned',...(reason?{reason}:{})}
 })
 const notCarried=inventory.filter(row=>row.state==='not-carried').length
 return {inventory,counts:{source:rows.length,planned:rows.length-notCarried,carried:inventory.filter(row=>row.state==='carried').length,notCarried,written:apply?results[1].meta.changes:0}}
}

export async function audienceRecipients(db:D1Database, query:URLSearchParams) {
 const source=query.get('sourceId')
 if(!source)throw Error('Select the original mailing list source ID.')
 const rows=(await db.prepare('SELECT id,email,fields FROM pane_recipients WHERE source_id=? AND id>? ORDER BY id LIMIT 101')
  .bind(source,query.get('after')??'').all<{id:string;email:string;fields:string}>()).results
 const recipients=rows.slice(0,100).map(row=>({id:row.id,email:row.email,fields:JSON.parse(row.fields)}))
 return {recipients,next:rows.length>100?recipients[99].id:null}
}
