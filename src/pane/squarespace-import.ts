import { importSitePeople, sitePerson, type PeopleKind, type SitePerson } from './site-people'
import { assertNoCredentials, sha256 } from '../modules/import-kit/src/provenance/identity'
import { CredentialError } from '../modules/import-kit/src/provenance/credentials'
import { csvRows } from './import-csv'
import { importedEnquiryPrefix, type Submission } from './submission-export'

const peopleKinds = {
 subscribed: 'Mango owns newsletter subscriptions. Choose the Pane destination to carry this subscription locally.',
 unsubscribed: 'Mango owns opt-outs. This contact remains suppressed in the source until moved. Choose the Pane destination to carry this suppression.',
 cleaned: 'Mango owns bounce suppression. Choose the Pane destination to carry this suppression.',
 members: 'Nectar or Stall owns member access and billing. Choose the Pane destination to carry site member access.',
 contacts: 'Orbit owns customer contacts. A contact profile is not a form submission or a Pane staff operator.',
}

type Enquiry = { id: string; name: string; email: string; message: string; createdAt: string; submission: Submission }
type RecordReceipt = { id: string; row: number; reason?: string; warnings: string[]; enquiry?: Enquiry; person?: SitePerson }
type Observation = {
 id: string; present: string|null; name: string|null; email: string|null; message: string|null
 created_at: string|null; form_id: string|null; submission: string|null; erased: number; authorized: number
}
const columnName = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
const timestampColumns = ['submittedat', 'submittedon', 'datesubmitted', 'submissiondate', 'submissiontime', 'timestamp']

/** Convert an unambiguous source timestamp to UTC while keeping the original cell. */
function submittedAt(value: string): string | undefined {
 const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(\.\d{1,3})?)?\s*(Z|[+-]\d{2}:?\d{2})$/i.exec(value.trim())
 if (!match) return
 const [,day,minute,second='00',fraction='',offset] = match
 const calendar = new Date(day+'T00:00:00Z')
 if (!Number.isFinite(+calendar) || calendar.toISOString().slice(0,10)!==day || minute>='24:00') return
 const instant = new Date(`${day}T${minute}:${second}${fraction}${offset.toUpperCase()}`)
 if (Number.isFinite(+instant)) return instant.toISOString()
}

function matchingColumns(header: string[], labels: string[], explicit: unknown, option: string): number[] {
 if (explicit !== undefined) {
  const index = typeof explicit==='string'?header.indexOf(explicit):-1
  if (index<0) throw Error(`The ${option} column must match a header in the CSV.`)
  return [index]
 }
 return header.flatMap((label,index)=>labels.includes(columnName(label))?[index]:[])
}

function mappedColumn(header: string[], labels: string[], explicit: unknown, option: string): number {
 const matches = matchingColumns(header,labels,explicit,option)
 if (matches.length>1) throw Error(`Multiple ${option} columns match. Select one with --${option}-column.`)
 return matches[0]??-1
}

function parseFile(input: Record<string, unknown>, actor: string) {
 const {source, kind, sourceId, form, dateColumn, emailColumn, uploadColumn} = input
 if (typeof source!=='string' || new TextEncoder().encode(source).byteLength>512000) throw Error('Choose a CSV file up to 512,000 UTF-8 bytes.')
 if (kind!=='form' && (typeof kind!=='string' || !Object.hasOwn(peopleKinds,kind))) throw Error('Choose form, subscribed, unsubscribed, cleaned, members, or contacts.')
 if (typeof sourceId!=='string' || !sourceId.trim() || sourceId.length>240) throw Error('Supply a stable source ID for this form, list, or segment.')
 const [header, ...rows] = csvRows(source,true)
 if (rows.length>5000) throw Error('Move-in accepts at most 5,000 CSV records per file.')
 if (!header?.length || header.some(label=>!label.trim()) || new Set(header).size!==header.length) throw Error('CSV requires unique, nonempty column headers.')
 const destination=input.destination
 if(destination!==undefined && (destination!=='pane'||kind==='form'||kind==='contacts'))throw Error('The Pane people destination accepts mailing-list segments and member exports.')
 if(destination) assertNoCredentials({source:sourceId})
 const fingerprint = sha256(JSON.stringify(['squarespace-csv-v1', actor, kind, sourceId, form??null, dateColumn??null, emailColumn??null, uploadColumn??null, ...(destination?[destination]:[]), source]))
 const formKind = kind==='form'
 if (formKind && (typeof form!=='string' || !form.trim() || form.length>120)) throw Error('Supply the original form name.')
 const date = formKind?mappedColumn(header,timestampColumns,dateColumn,'date'):-1
 const uploads = formKind?matchingColumns(header,['fileupload','attachment','uploadedfile'],uploadColumn,'upload'):[]
 const email = formKind||destination?mappedColumn(header,['email','emailaddress','customeremail','youremail'],emailColumn,'email'):-1
 const columns = header.map(columnName)
 const area=destination && kind==='members'?mappedColumn(header,['memberareas'],undefined,'member areas'):-1
 const name = columns.findIndex(label=>['name','fullname'].includes(label))
 const first = columns.findIndex(label=>['firstname','givenname','namefirst','namefirstname'].includes(label))
 const last = columns.findIndex(label=>['lastname','familyname','namelast','namelastname'].includes(label))
 const message = columns.findIndex(label=>['message','yourmessage','comments','enquiry','inquiry'].includes(label))
 const formId = importedEnquiryPrefix+sha256(sourceId)

 // The export has no durable submission ID. Use the row and its occurrence
 // within this source so identical submissions survive, including on replay.
 const occurrences = new Map<string,number>()
 const records = rows.map((row,index): RecordReceipt=>{
  const values = Object.fromEntries(header.map((label,column)=>[label,row[column]??'']))
  const identity = sha256(JSON.stringify(row.length===header.length?Object.entries(values).sort(([left],[right])=>left<right?-1:left>right?1:0):[header,row]))
  const occurrence = (occurrences.get(identity)??0)+1
  occurrences.set(identity,occurrence)
  const id = importedEnquiryPrefix+sha256(JSON.stringify([kind,sourceId,identity,occurrence]))
  const warnings = uploads.filter(column=>row[column]?.trim()).map(column=>
   `Column ${column+1} contains an upload reference. Squarespace excludes its file bytes from this export.`)
  const receipt = {id,row:index+2,warnings}
  if (row.length!==header.length) return {...receipt,reason:'Row has a different number of values than the header.'}
  if (!row.some(value=>value.trim())) return {...receipt,reason:'Row is empty.'}
  if (!formKind && !destination) return {...receipt,reason:peopleKinds[kind as keyof typeof peopleKinds]}
  try { assertNoCredentials(values) } catch (error) {
   if (error instanceof CredentialError) return {...receipt,reason:'The source row contains a credential field or URL and cannot be stored.'}
   if (error instanceof TypeError || (error instanceof Error && error.message==='CREDENTIAL_ENCODING_DEPTH_LIMIT')) {
    return {...receipt,reason:'The row contains an invalid or excessively encoded URL.'}
   }
   throw error
  }
  if (destination) return {...receipt,...sitePerson(kind as PeopleKind,sourceId,id,values,row[email]??'',columns,row[area]??'')}
  const createdAt = submittedAt(row[date]??'')
  if (!createdAt) return {...receipt,reason:date<0?'The source has no submission date column.':'The date is missing or needs a valid date, time, and UTC offset.'}
  const address = (row[email]??'').trim()
  if (address.length>254 || (address && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) return {...receipt,reason:'The source email address is invalid.'}
  const fields = header.map((label,column)=>({key:label,label,type:column===email?'email':'text',value:row[column]}))
  const displayName = row[name]||[row[first],row[last]].filter(Boolean).join(' ')||address||'Unnamed submitter'
  const enquiry: Enquiry = {id,name:displayName,email:address,message:row[message]??'',createdAt,
   submission:{formId,formName:form as string,page:'',fields}}
  return {...receipt,enquiry}
 })
 return {kind,fingerprint,formId,records}
}

const activeOwner = "EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND role='owner' AND status='active' AND version=?)"
const observe = `SELECT source.value AS id,m.id AS present,m.name,m.email,m.message,m.created_at,m.form_id,m.submission,
 EXISTS(SELECT 1 FROM pane_erased_messages WHERE id=source.value) AS erased,
 ${activeOwner} AS authorized FROM json_each(?) AS source LEFT JOIN pane_messages m ON m.id=source.value`

function differsFromSource(observed: Observation, source: Enquiry): boolean {
 if (observed.name!==source.name || observed.email!==source.email || observed.message!==source.message ||
     observed.created_at!==source.createdAt || observed.form_id!==source.submission.formId || !observed.submission) return true
 // The first export owns presentation order. Later exports may reorder the same columns.
 const stored: Submission = JSON.parse(observed.submission)
 const incoming = source.submission
 if (stored.formId!==incoming.formId || stored.formName!==incoming.formName || stored.page!==incoming.page ||
     !Array.isArray(stored.fields) || stored.fields.length!==incoming.fields.length) return true
 const byKey = new Map(stored.fields.map(field=>[field.key,field]))
 return incoming.fields.some(field=>{
  const previous = byKey.get(field.key)
  return !previous || previous.label!==field.label || previous.type!==field.type || previous.value!==field.value
 })
}

export async function squarespaceImport(db: D1Database, actor: {id:string;version:number}, input: Record<string, unknown>, apply: boolean) {
 const {kind,fingerprint,formId,records} = parseFile(input,actor.id)
 if (apply && input.fingerprint!==fingerprint) throw Error('Review this exact CSV, source ID and field mapping before applying.')
 if(input.destination==='pane')return {kind,destination:'pane',phase:apply?'applied':'preflight',fingerprint,
  ...await importSitePeople(db,actor,records,kind as PeopleKind,input.sourceId as string,apply)}
 const enquiries = records.flatMap(row=>row.enquiry?[row.enquiry]:[])
 const read = db.prepare(observe).bind(actor.id,actor.version,JSON.stringify(enquiries.map(row=>row.id)))
 let observed: Observation[] = [], written = 0
 if (apply && enquiries.length) {
  const insert = db.prepare(`INSERT INTO pane_messages(id,name,email,message,created_at,form_id,submission)
   SELECT source.value->>'id',source.value->>'name',source.value->>'email',source.value->>'message',source.value->>'createdAt',?,source.value->>'submission'
   FROM json_each(?) AS source
   WHERE ${activeOwner} AND NOT EXISTS (SELECT 1 FROM pane_erased_messages WHERE id=source.value->>'id')
   ON CONFLICT(id) DO NOTHING`).bind(formId,JSON.stringify(enquiries),actor.id,actor.version)
  const [write,result] = await db.batch<Observation>([insert,read])
  written = write.meta.changes
  observed = result.results
 } else if (enquiries.length) {
  observed = (await read.all<Observation>()).results
 }
 if (observed.some(row=>!row.authorized)) throw Error('The reviewed owner session is no longer active.')
 const destination = new Map(observed.map(row=>[row.id,row]))
 const inventory = records.map(({id,row,enquiry,reason,warnings})=>{
  const found = destination.get(id)
  let exception=reason
  if (found?.erased) exception='This submission was erased in Pane. Its replay fence prevents restoring it.'
  else if (found?.present && enquiry && differsFromSource(found,enquiry)) exception='An inbox record uses this source identity with different fields. Review it before attempting a correction.'
  if (apply && enquiry && !exception && !found?.present) throw Error('An expected enquiry is missing from the inbox.')
  return {id,row,state:exception?'not-carried':found?.present?'carried':'planned',...(exception?{reason:exception}:{}),...(warnings.length?{warnings}:{})}
 })
 const notCarried = inventory.filter(row=>row.state==='not-carried').length
 const carried = inventory.filter(row=>row.state==='carried').length
 return {kind,phase:apply?'applied':'preflight',fingerprint,...(kind==='form'?{formId}:{}),
  counts:{source:records.length,planned:records.length-notCarried,carried,notCarried,written},inventory,
  ...(kind==='form'?{notes:['Form exports contain answers, without Pane inbox workflow. Imported enquiries start as needing review with no acknowledgment or automatic reminder.']}: {})}
}
