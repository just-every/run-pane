import type { Site } from './model'
import { uploadStatements, type SiteForm, type Upload } from './forms'
import { isUpload } from './form-uploads'
import type { MarketingConsent } from './marketing-consent'
import type { VisitDimensions } from './visit-dimensions'
import { isUtcDay, outcomeStatements, type Outcome } from './outcomes'
import type { Agreed } from './reply-sentence'
import { goalStatement, revisionGoals } from './goal-data'
import { noticeAtReceipt } from './form-notices'

/** `agreed` is absent when the visitor saw no reply sentence. */
export type Submission = {agreed?:Agreed;formId:string;formName:string;page:string;fields:{key:string;label:string;type:string;value:string}[]}
/** Capture the published schema and validated values before inbox text is flattened. */
export function submissionRecord(form:SiteForm|undefined,page:string,values:Record<string,string>,uploads:Upload[]=[],agreed?:Agreed):Submission {
 return {...(agreed?{agreed}:{}),formId:form?.id??'native:contact',formName:form?.name??'Contact',page,
  fields:form?form.fields.map(field=>({key:field.key,label:field.label,type:field.type,value:isUpload(field.type)?uploads.find(file=>file.id.endsWith('-'+field.key))?.name??'':values[field.key]??''})):
   ['name','email','message'].map(key=>({key,label:key,type:key==='email'?'email':'text',value:values[key]??''}))}
}
export type Enquiry = {
 id:string; name:string; email:string; message:string; received:string; acknowledgment:unknown; notice?:boolean; followUp:number
 submission?:Submission; consent?:MarketingConsent; goalRevision?:string; goals:{id:string;page:string}[]; dimensions?:VisitDimensions; outcome?:Outcome
}
/** Commit the immutable receipt, its anonymous counters and uploads together,
 * whether accepting directly or draining the durable outage queue. */
export async function storeEnquiry(db:D1Database,message:Enquiry,uploads:Upload[]) {
 const receipt=db.prepare(`INSERT OR IGNORE INTO pane_messages(id,name,email,message,created_at,acknowledgment,acknowledgment_status,notice_status,follow_up_at,form_id,submission,marketing_consent) SELECT ?,?,?,?,?,?,?,${noticeAtReceipt},?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM pane_erased_messages WHERE id=?)`)
  .bind(message.id,message.name,message.email,message.message,message.received,message.acknowledgment?JSON.stringify(message.acknowledgment):null,message.acknowledgment?'pending':'not_requested',message.submission?.formId??null,message.notice?1:0,message.followUp,message.submission?.formId??null,message.submission?JSON.stringify(message.submission):null,message.consent?JSON.stringify(message.consent):null,message.id)
 const statements=[receipt]
 if(message.dimensions){
  const day=message.received.slice(0,10)
  if(message.outcome && message.submission)statements.push(...outcomeStatements(db,message.id,message.outcome,message.submission,message.dimensions,day))
  const page=message.submission?.page??message.goals[0]?.page
  const ids=message.goalRevision
   ? (await revisionGoals(db,message.goalRevision)).filter(goal=>goal.type==='form'&&goal.page===page).map(goal=>goal.id)
   : message.goals.map(goal=>goal.id)
  if(ids.length)statements.push(goalStatement(db,ids,page,message.dimensions,day))
 }
 await db.batch([...statements,...uploadStatements(db,message.id,message.message,uploads)])
}
export async function submissionForms(db:D1Database,site?:Site) {
 const records=(await db.prepare(`SELECT form_id,MIN(json_extract(submission,'$.formName')) AS form_name FROM pane_messages WHERE submission IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=pane_messages.id) GROUP BY form_id ORDER BY form_id`).all<{form_id:string;form_name:string}>()).results
 const forms=new Map<string,string>([['native:contact','Contact (built in)'],...(site?.forms??[]).map(form=>[form.id,form.name] as [string,string])])
 for(const record of records)if(!forms.has(record.form_id))forms.set(record.form_id,record.form_name)
 return [...forms].map(([id,name])=>({id,name}))
}
// Quote every cell and neutralize spreadsheet formulas, retaining the original stored value. Signs nobody can see do
// not hide one: spreadsheets drop them.
const cell=(value:string)=>'"'+(/^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(value)?"'"+value:value).replaceAll('"','""')+'"'
export const csv=(lines:string[][])=>lines.map(line=>line.map(cell).join(',')).join('\r\n')+'\r\n'
export const csvResponse=(file:string,name:string)=>new Response(file,{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':`attachment; filename="${name}"`,'cache-control':'private, no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow','content-security-policy':"default-src 'none'; sandbox",'vary':'Cookie'}})
export async function submissionCsv(db:D1Database,query:URLSearchParams) {
 const form=query.get('form')??'',from=query.get('from')??'',to=query.get('to')??''
 if(!form||!(/^[a-zA-Z0-9-]{1,80}$/.test(form)||form==='native:contact')||from&&!isUtcDay(from)||to&&!isUtcDay(to)||from&&to&&from>to)throw Error('Choose a form and a valid date range. Dates include the entire day in UTC.')
 const start=from?from+'T00:00:00.000Z':'',end=to?to+'T23:59:59.999Z':''
 const records=(await db.prepare(`SELECT id,created_at,submission,marketing_consent FROM pane_messages m WHERE form_id=? AND submission IS NOT NULL
  AND (?='' OR created_at>=?) AND (?='' OR created_at<=?)
  AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=m.id) ORDER BY created_at,id`).bind(form,start,start,end,end).all<{id:string;created_at:string;submission:string;marketing_consent:string|null}>()).results
 const submissions=records.map(row=>({...row,values:JSON.parse(row.submission) as Submission}))
 const keys=[...new Set(submissions.flatMap(row=>row.values.fields.map(field=>field.key)))].sort()
 const lines=[['submission_id','form_id','form_name','submitted_at_utc','page',...keys.map(key=>'field:'+key),'marketing_consent'],...submissions.map(row=>[row.id,row.values.formId,row.values.formName,row.created_at,row.values.page,...keys.map(key=>row.values.fields.find(field=>field.key===key)?.value??''),row.marketing_consent??''])]
 return csvResponse(csv(lines),'pane-submissions.csv')
}
