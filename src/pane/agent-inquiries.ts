import type { ApiIdentity } from './api-tokens'

// Run inside the audited batch. Its transaction already checks token, native
// version, Stop generation and expiry. Require an explicit inbox assignment
// even for legacy members who can still view the read-only workspace.
function inboxCheck(db:D1Database,session:ApiIdentity,scope:string){
 return db.prepare(`UPDATE pane_audit_context SET valid=EXISTS(
  SELECT 1 FROM pane_api_tokens t JOIN oa_operators o ON o.id=t.operator_id
  WHERE t.id=? AND t.publication IS NULL
  AND EXISTS(SELECT 1 FROM json_each(t.scopes) WHERE value=?)
  AND (o.role IN ('owner','admin') OR EXISTS(
    SELECT 1 FROM pane_roles r,json_each(r.roles) j WHERE r.operator_id=o.id AND j.value='inbox'))
 ) WHERE id=1`).bind(session.tokenId,scope)
}

// The last recorded workflow change fences retries, including a native
// close/reopen between the agent's read and write.
const version="COALESCE((SELECT MAX(sequence) FROM pane_activity WHERE subject='enquiry:'||m.id),0)"
// The private link to the measured submission. Do Not Track, Global Privacy
// Control and receipts from older Workers have none and read as null.
const origin=`(SELECT json_object('page',b.path,'revision',NULLIF(b.revision_id,''),'campaign',NULLIF(b.campaign,''),
  'source',NULLIF(b.source,''),'campaignSource',NULLIF(b.campaign_source,''),'medium',NULLIF(b.medium,''),'formPage',b.form_path)
 FROM pane_booking_links l JOIN pane_device_inquiries b ON b.booking_bucket=l.booking_bucket WHERE l.message_id=m.id)`
const retained="NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=m.id)"

export async function inquiries(db:D1Database,session:ApiIdentity,query:URLSearchParams){
 const limit=Number(query.get('limit')??50)
 if(!Number.isInteger(limit)||limit<1||limit>100||[...query.keys()].some(k=>!['limit','cursor'].includes(k)||query.getAll(k).length!==1))
  throw Error('Use limit 1–100 and the returned cursor.')
 const cursor=query.get('cursor')
 let date='',id=''
 if(cursor!==null){
  const mark=JSON.parse(atob(cursor))
  if(!Array.isArray(mark)||mark.length!==2||mark.some(item=>typeof item!=='string'||!item))throw Error('Invalid cursor.')
  date=mark[0]
  id=mark[1]
 }
 const [,count,page]=await db.batch([inboxCheck(db,session,'inquiries:read'),
  db.prepare(`SELECT COUNT(*) AS total FROM pane_messages m WHERE ${retained}`),
  db.prepare(`WITH receipts AS MATERIALIZED (
    SELECT id,name,email,message,created_at,form_id,status,follow_up_at
    FROM pane_messages m WHERE ${retained} AND (?='' OR (created_at,id)<(?,?))
    ORDER BY created_at DESC,id DESC LIMIT ?)
   SELECT m.*,${version} AS version,${origin} AS cameFrom FROM receipts m ORDER BY created_at DESC,id DESC`).bind(date,date,id,limit+1)])
 const items=(page.results.slice(0,limit) as {created_at:string;id:string;cameFrom:string|null}[])
  .map(item=>({...item,cameFrom:item.cameFrom?JSON.parse(item.cameFrom):null}))
 const last=items.at(-1)
 return {total:(count.results[0] as {total:number}).total,items,next:last&&page.results.length>limit?btoa(JSON.stringify([last.created_at,last.id])):null}
}

export async function triage(db:D1Database,session:ApiIdentity,input:Record<string,unknown>){
 const {id,status,version:expected}=input
 if(Object.keys(input).some(key=>!['id','version','status'].includes(key))||typeof id!=='string'||!id||
    !Number.isSafeInteger(expected)||(status!=='booked'&&status!=='closed'))
  throw Error('Send the inquiry id, version and booked or closed status.')
 const [,result]=await db.batch([inboxCheck(db,session,'inquiries:triage'),
  db.prepare(`UPDATE pane_messages AS m SET status=? WHERE id=? AND status!=? AND status!='spam'
   AND ${retained} AND ${version}=?`).bind(status,id,status,expected),
  db.prepare(`UPDATE pane_activity SET agent=?,action='inquiry.'||?,details=?
   WHERE changes()=1 AND sequence=(SELECT MAX(sequence) FROM pane_activity)
   AND subject='enquiry:'||?`).bind(session.tokenId,status,JSON.stringify({classes:['standard'],decision:'authorized',items:1}),id)])
 return result.meta.changes?{id,status}:null
}
