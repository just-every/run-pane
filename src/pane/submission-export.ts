import type { Site } from './model'
import type { SiteForm, Upload } from './forms'
import type { MarketingConsent } from './marketing-consent'

export const importedEnquiryPrefix = 'squarespace-'
// Public submission IDs are UUIDs. Native form IDs can match the full imported form ID.
const sourceFormId = /^squarespace-[0-9a-f]{64}$/
const importedMessage = `id GLOB '${importedEnquiryPrefix}*'`
const formSelector = (id:string,imported:boolean) => sourceFormId.test(id)?(imported?'imported:':'native:')+id:id
export type Submission = {formId:string;formName:string;page:string;fields:{key:string;label:string;type:string;value:string}[]}
/** Capture the published schema and validated values before inbox text is flattened. */
export function submissionRecord(form:SiteForm|undefined,page:string,values:Record<string,string>,uploads:Upload[]=[]):Submission {
 return {formId:form?.id??'native:contact',formName:form?.name??'Contact',page,
  fields:form?form.fields.map(field=>({key:field.key,label:field.label,type:field.type,value:field.type==='file'?uploads.find(file=>file.id.endsWith('-'+field.key))?.name??'':values[field.key]??''})):
   ['name','email','message'].map(key=>({key,label:key,type:key==='email'?'email':'text',value:values[key]??''}))}
}
/** The original receipt, structured values and inbox copy commit atomically. */
export function enquiryStatement(db:D1Database,message:{id:string;name:string;email:string;message:string;received:string;acknowledgment:unknown;followUp:number;submission?:Submission;consent?:MarketingConsent}) {
 return db.prepare('INSERT OR IGNORE INTO pane_messages(id,name,email,message,created_at,acknowledgment,acknowledgment_status,follow_up_at,form_id,submission,marketing_consent) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM pane_erased_messages WHERE id=?)')
  .bind(message.id,message.name,message.email,message.message,message.received,message.acknowledgment?JSON.stringify(message.acknowledgment):null,message.acknowledgment?'pending':'not_requested',message.followUp,message.submission?.formId??null,message.submission?JSON.stringify(message.submission):null,message.consent?JSON.stringify(message.consent):null,message.id)
}
export async function submissionForms(db:D1Database,site?:Site) {
 const records=(await db.prepare(`SELECT form_id, MIN(json_extract(submission,'$.formName')) AS form_name,
  (${importedMessage}) AS imported FROM pane_messages WHERE submission IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=pane_messages.id)
  GROUP BY form_id,imported ORDER BY form_id,imported`).all<{form_id:string;form_name:string;imported:number}>()).results
 const forms=new Map<string,string>([['native:contact','Contact (built in)'],...(site?.forms??[]).map(form=>[formSelector(form.id,false),form.name] as [string,string])])
 for(const record of records){
  const selector=formSelector(record.form_id,!!record.imported)
  if(!forms.has(selector))forms.set(selector,record.form_name)
 }
 return [...forms].map(([id,name])=>({id,name}))
}
const day=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
// Quote every cell and neutralize spreadsheet formulas, retaining the original stored value.
const cell=(value:string)=>'"'+(/^[\s]*[=+@-]/.test(value)?"'"+value:value).replaceAll('"','""')+'"'
export async function submissionCsv(db:D1Database,query:URLSearchParams) {
 const selector=query.get('form')??''
 const qualified=/^(native|imported):(squarespace-[0-9a-f]{64})$/.exec(selector)
 const form=qualified?.[2]??selector,from=query.get('from')??'',to=query.get('to')??''
 if(!form||!(/^[a-zA-Z0-9-]{1,80}$/.test(form)||form==='native:contact')||from&&!day(from)||to&&!day(to)||from&&to&&from>to)throw Error('Choose a form and a valid date range. Dates include the entire day in UTC.')
 const start=from?from+'T00:00:00.000Z':'',end=to?to+'T23:59:59.999Z':''
 let imported=qualified?Number(qualified[1]==='imported'):null
 if(imported===null && sourceFormId.test(form)){
  // Older agents use the unqualified ID. Resolve once and fence the read to that source.
  const kinds=await db.prepare(`SELECT DISTINCT (${importedMessage}) AS imported FROM pane_messages WHERE form_id=?`).bind(form).all<{imported:number}>()
  if(kinds.results.length>1)throw Error('Choose imported: or native: before this form ID. Both sources have submissions.')
  imported=kinds.results[0]?.imported??1
 }
 const records=(await db.prepare(`SELECT id,created_at,submission,marketing_consent FROM pane_messages m WHERE form_id=? AND submission IS NOT NULL
  AND (? IS NULL OR (${importedMessage})=?)
  AND (?='' OR created_at>=?) AND (?='' OR created_at<=?)
  AND NOT EXISTS(SELECT 1 FROM pane_erased_messages e WHERE e.id=m.id) ORDER BY created_at,id`).bind(form,imported,imported,start,start,end,end).all<{id:string;created_at:string;submission:string;marketing_consent:string|null}>()).results
 const submissions=records.map(row=>({...row,values:JSON.parse(row.submission) as Submission}))
 const keys=[...new Set(submissions.flatMap(row=>row.values.fields.map(field=>field.key)))].sort()
 const lines=[['submission_id','form_id','form_name','submitted_at_utc','page',...keys.map(key=>'field:'+key),'marketing_consent'],...submissions.map(row=>[row.id,row.values.formId,row.values.formName,row.created_at,row.values.page,...keys.map(key=>row.values.fields.find(field=>field.key===key)?.value??''),row.marketing_consent??''])]
 return new Response(lines.map(line=>line.map(cell).join(',')).join('\r\n')+'\r\n',{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="pane-submissions.csv"','cache-control':'private, no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow','content-security-policy':"default-src 'none'; sandbox",'vary':'Cookie'}})
}
