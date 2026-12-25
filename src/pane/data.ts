import { reviewRejected } from './rejected-content'
import { activity } from './audit'
import { agentPlans, declinedChanges } from './agent-plans'
import { scheduleOverview } from './schedules'
import { trafficBreakdowns } from './visit-data'
import { goalReports } from './goal-data'
import { responseWindow } from './followups'
import { deliveryView,salesToolStatus,statusStatement } from './sales-tool'
import { stopsOf,stopSaid } from './stops/stops'
import type { Dashboard } from './model'
import { revision } from './content'
import { matches,searched } from './inquiry-search'
export async function dashboardData(db:D1Database,name:string,role:string,operatorId?:string,offset=0,find=''):Promise<Dashboard> {
 const words=searched(find)
 const [revs, live, messages, visits, approvals, imports, operators, traffic, replies] = await Promise.all([
  db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 50').all(),
  db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first(),
  db.batch<Record<string,unknown>>([
   // Whoever waits comes first, however many newer messages are already dealt with.
   db.prepare(`SELECT * FROM pane_messages m WHERE ${matches} ORDER BY status='new' DESC,created_at DESC,id DESC LIMIT 100 OFFSET ?`).bind(words,words,offset),
   db.prepare(`SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE status='new') AS open,
    COUNT(*) FILTER(WHERE status='new' AND follow_up_at<?) AS overdue,
    COUNT(*) FILTER(WHERE created_at>? AND json_extract(submission,'$.imported') IS NULL) AS recent,
    COUNT(*) FILTER(WHERE ${matches}) AS found FROM pane_messages m`).bind(Date.now(),new Date(Date.now()-7*86400000).toISOString(),words,words),
   statusStatement(db),
  ]),
  db.prepare('SELECT path,SUM(count) AS count FROM pane_visits GROUP BY path ORDER BY path').all(),
  db.prepare('SELECT * FROM pane_approvals ORDER BY created_at DESC LIMIT 100').all(),
  db.prepare('SELECT id,state,created_at FROM ik_jobs ORDER BY created_at DESC LIMIT 30').all(),
  db.prepare('SELECT o.id,o.email,o.display_name,o.role,o.status,r.roles FROM oa_operators o LEFT JOIN pane_roles r ON r.operator_id=o.id ORDER BY o.created_at,o.id').all<{id:string;email:string;display_name:string;role:string;status:string;roles:string|null}>(),
  trafficBreakdowns(db),
  // The activity names the agent of a reply, one row for each reply in the same order.
  db.prepare(`SELECT r.id,r.message_id,r.subject,r.body,r.status,r.created_at,r.actor,a.agent IS NOT NULL AS by_agent
   FROM (SELECT *,ROW_NUMBER() OVER(PARTITION BY message_id ORDER BY created_at DESC,rowid DESC) AS n FROM pane_inquiry_replies) r
   LEFT JOIN (SELECT subject,agent,ROW_NUMBER() OVER(PARTITION BY subject ORDER BY sequence DESC) AS n FROM pane_activity WHERE action='enquiry.reply') a ON a.subject='enquiry:'||r.message_id AND a.n=r.n
   UNION ALL SELECT 'activity-'||sequence,substr(subject,9),'Answered in another tool','Message ID: '||json_extract(details,'$.reference'),'reported by agent',created_at,actor,1
    FROM pane_activity WHERE action='inquiry.replied' ORDER BY created_at,id`).all<import('./model').Dashboard['replies'][number]>(),
 ])
 const inbox={...messages[1].results[0],offset,find} as Dashboard['inbox']
 const files=await db.prepare('SELECT id,name,size,message_id FROM pane_files WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY id')
  .bind(JSON.stringify(messages[0].results.map(message=>message.id))).all()
 const {connection,status:salesTool}=salesToolStatus(messages[2],role==='owner')
 const deliveries=new Map((await db.prepare('SELECT * FROM pane_enquiry_deliveries WHERE message_id IN (SELECT value FROM json_each(?))')
  .bind(JSON.stringify(messages[0].results.map(message=>message.id))).all<import('./sales-tool').DeliveryRow&{message_id:string}>()).results.map(row=>[row.message_id,row]))
 for(const message of messages[0].results)message.salesTool=deliveryView(deliveries.get(message.id as string),connection,message.status as string,!!message.submission&&'imported' in JSON.parse(message.submission as string))
 const stops=await stopsOf(db,messages[0].results.map(message=>message.email as string).filter(Boolean))
 for(const message of messages[0].results){const stop=stops.get(message.email as string);if(stop)message.stop={why:stopSaid(stop),holds:stop.at>=(message.created_at as string)}}
 for(const message of messages[0].results)message.files=files.results.filter(file=>file.message_id===message.id).map(({id,name,size})=>({id,name,size}))
 const revisions = revs.results.map(revision)
 const liveRevision = live ? revision(live) : null
 const schedules = await scheduleOverview(db,revisions[0]??null,liveRevision)
 const goals = await goalReports(db,(liveRevision??revisions[0])?.site.goals)
 const roleLabel=(person:typeof operators.results[number])=>person.roles!==null&&person.role==='member'?(JSON.parse(person.roles).join(', ')||'No content permissions'):person.role
 const current=operators.results.find(person=>person.id===operatorId)
 const pageRequests=(await db.prepare('SELECT * FROM pane_page_requests ORDER BY created_at DESC,id DESC LIMIT 100').all<import('./page-review').PageRequest>()).results
 const rejectedContent=role==='owner'?await reviewRejected(db):undefined
 const spamRetention=role==='owner'?Boolean((await db.prepare('SELECT enabled FROM pane_spam_settings WHERE id=1').first<{enabled:number}>())?.enabled):undefined
 const formRejections=role==='owner'?(await db.prepare('SELECT * FROM pane_form_rejections ORDER BY created_at DESC,id DESC LIMIT 100').all<import('./form-protection').FormRejection>()).results:[]
 const formRejectionCount=(await db.prepare("SELECT COUNT(*)+COALESCE((SELECT count FROM pane_rate_limits WHERE bucket='rejections'),0) AS total FROM pane_form_rejections").first<{total:number}>())?.total??0
  return {agentPlans:role==='owner'?await agentPlans(db,liveRevision?.site):undefined,declined:role==='owner'?await declinedChanges(db,revisions[0]??null,liveRevision):undefined,rejectedContent,spamRetention,ownershipPeople:role==='owner'?operators.results.filter(o=>o.role!=='owner'&&o.status==='active').map(o=>({id:o.id,name:o.display_name,email:o.email})):undefined,pageRequests,formRejectionCount,formRejections,locale:(liveRevision??revisions[0])?.site.locale?.locale??'en-US',timeZone:responseWindow((liveRevision??revisions[0])?.site).zone,roleLabel:current?roleLabel(current):role,replies:replies.results,salesTool,activity:role==='owner'?await activity(db):undefined,name,role,traffic,goals,schedules,revisions,draft:revisions[0]??null,live:live?revision(live):null,inbox,messages:messages[0].results as any,visits:visits.results as any,approvals:approvals.results.map(({via,...approval})=>via?{...approval,via}:approval) as Dashboard['approvals'],imports:imports.results as any,people:Object.fromEntries(operators.results.map(o=>[o.id,o.display_name])),assignees:operators.results.filter(o=>o.status==='active'&&o.role!=='member').map(o=>({id:o.id,name:o.display_name,role:o.role})),replyWindow:responseWindow((liveRevision??revisions[0])?.site),team:operators.results.filter(o=>o.status==='active').map(o=>({name:o.display_name,role:roleLabel(o)}))}
}
