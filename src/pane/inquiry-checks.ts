import type { Bindings } from '../auth.server'
import { sendAcknowledgment, type DeliveryStatus } from './acknowledgment'
import { unauditedDatabase } from './audit'
import { revision } from './content'
import { acceptsInquiry, checkAnswers, typedForm, uploadStatements, validContact, validInquiryReceipt, type SiteForm } from './forms'
import type { Page, Site } from './model'
import { liveSnapshot } from './outage'
import { activePages, pageId, pagePath } from './pages'
import { localInstant } from './schedule-time'
import { enquiryStatement, submissionRecord } from './submission-export'

type Step = 'passed' | 'failed' | null
type Notice = DeliveryStatus | 'sending' | 'unconfigured' | null
type Target = {page_id:string;form_id:string;path:string}
type Definition = Target & {id:string;label:string}
type Schedule = Definition & {due_at:number;repeat_daily:0|1}
type Outcome = {validation:Step;storage:Step;notification:Notice;detail?:string}
type Run = Definition & Outcome & {schedule_id:string|null;retry_of:string|null;started_at:number;finished_at:number|null}
const day = 86_400_000
const interruptedAfter = 10 * 60_000

async function publishedSite(env:Bindings) {
 if(env.PANE_LIVE)return (await liveSnapshot(env))?.site
 const row=await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 return row ? revision(row).site : undefined
}

function placements(site:Site|undefined) {
 if(!site)return []
 return activePages(site).flatMap(page=>{
  const form=typedForm(site,page.slug)
  if(!acceptsInquiry(page,form))return []
  const page_id=pageId(page),form_id=form?.id??'native:contact'
  return [{page_id,form_id,path:pagePath(site,page.slug),name:form?.name??page.title,page,form,selection:JSON.stringify([page_id,form_id])}]
 })
}

export async function inquiryChecks(env:Bindings) {
 const [site,schedules,runs]=await Promise.all([
  publishedSite(env),
  env.DB.prepare('SELECT * FROM pane_inquiry_check_schedules WHERE due_at IS NOT NULL ORDER BY due_at,id').all<Schedule>(),
  env.DB.prepare(`SELECT r.*,EXISTS(SELECT 1 FROM pane_inquiry_check_runs next WHERE next.retry_of=r.id) AS retried
   FROM pane_inquiry_check_runs r ORDER BY started_at DESC,id DESC LIMIT 30`).all<Run & {retried:0|1}>(),
 ])
 const forms=placements(site)
 const paths=new Map(forms.map(({selection,path})=>[selection,path]))
 return {
  forms:forms.map(({selection,path,name})=>({selection,path,name})),
  schedules:schedules.results.map(schedule=>({...schedule,path:paths.get(JSON.stringify([schedule.page_id,schedule.form_id]))??schedule.path})),
  runs:runs.results,
 }
}

async function finish(db:D1Database,run:Run,outcome:Outcome) {
 await db.prepare(`UPDATE pane_inquiry_check_runs SET path=?,finished_at=?,validation=?,storage=?,notification=?,detail=?
  WHERE id=? AND finished_at IS NULL`).bind(run.path,Date.now(),outcome.validation,outcome.storage,outcome.notification,outcome.detail??null,run.id).run()
}

async function exerciseStorage(env:Bindings,run:Run,page:Page,form:SiteForm|undefined,answers:Awaited<ReturnType<typeof checkAnswers>>) {
 // The synthetic receipt ID is outside the range accepted by public forms. The
 // entire write/read/delete batch commits as one transaction, without a customer erasure event.
 const db=unauditedDatabase(env.DB), id='inquiry-check:'+run.id
 const submission=submissionRecord(form,page.slug,answers.state.values,answers.uploads)
 const {name,email,message,uploads}=answers
 const acknowledgment=page.acknowledgment,received=new Date(run.started_at).toISOString()
 const insert=enquiryStatement(db,{id,name,email,message,submission,acknowledgment,received,followUp:run.started_at})
 const writeFiles=uploadStatements(db,id,message,uploads)
 const read=db.prepare(`SELECT 1 FROM pane_messages WHERE id=? AND name=? AND email=? AND message=? AND created_at=?
  AND follow_up_at=? AND form_id=? AND submission=? AND acknowledgment IS ? AND acknowledgment_status=?`)
  .bind(id,name,email,message,received,run.started_at,submission.formId,JSON.stringify(submission),
   acknowledgment?JSON.stringify(acknowledgment):null,acknowledgment?'pending':'not_requested')
 const readFiles=uploads.flatMap(file=>[
  db.prepare('SELECT 1 FROM pane_files WHERE id=? AND message_id=? AND name=? AND type=? AND size=? AND hash=?')
   .bind(file.id,id,file.name,file.type,file.size,file.hash),
  ...file.chunks.map((data,index)=>db.prepare('SELECT 1 FROM pane_file_chunks WHERE file_id=? AND position=? AND data=?')
   .bind(file.id,index,data)),
 ])
 const cleanup=db.prepare('DELETE FROM pane_messages WHERE id=? RETURNING id').bind(id)
 const results=await db.batch([insert,...writeFiles,read,...readFiles,cleanup])
 return results[0].meta.changes>0&&results.slice(1+writeFiles.length).every(result=>result.results.length===1)
}

async function execute(env:Bindings,run:Run,site?:Site) {
 const failedValidation=(detail:string)=>finish(env.DB,run,{validation:'failed',storage:null,notification:null,detail})
 if(!site){
  try { site=await publishedSite(env) } catch { return failedValidation('The published site could not be loaded.') }
 }
 const target=placements(site).find(target=>target.page_id===run.page_id&&target.form_id===run.form_id)
 if(!target)return failedValidation('This form placement is no longer published.')
 const {page,form,path}=target
 run.path=path
 const name='Inquiry check',email='inquiry-check@example.invalid',message='Synthetic form submission'
 let answers:Awaited<ReturnType<typeof checkAnswers>>
 try {
  if(!form&&!validContact(name,email,message))return failedValidation('The built-in contact form rejected the test answers.')
  answers=form ? await checkAnswers(form,'inquiry-check:'+run.id) : {name,email,message,uploads:[],state:{values:{name,email,message},errors:{}}}
 } catch { return failedValidation('The form could not validate the test answers.') }
 const errors=Object.values(answers.state.errors)
 if(errors.length)return failedValidation(errors.join(' ').slice(0,500))

 let stored=false
 try { stored=await exerciseStorage(env,run,page,form,answers) } catch {}
 const result:Outcome={validation:'passed',storage:stored?'passed':'failed',notification:null}
 if(!stored)return finish(env.DB,run,{...result,detail:'D1 could not write and read back the test receipt.'})
 if(!page.acknowledgment)return finish(env.DB,run,{...result,notification:'unconfigured'})
 if(!answers.email)return finish(env.DB,run,{...result,notification:'failed',detail:'The published form does not collect an email address.'})

 const claimed=await env.DB.prepare(`UPDATE pane_inquiry_check_runs SET path=?,validation='passed',storage='passed',notification='sending'
  WHERE id=? AND finished_at IS NULL AND notification IS NULL
  RETURNING (SELECT email FROM oa_operators WHERE role='owner' AND status='active' ORDER BY created_at,id LIMIT 1) AS email`)
  .bind(run.path,run.id).first<{email:string|null}>()
 if(!claimed)return
 if(!claimed.email)return finish(env.DB,run,{...result,notification:'failed',detail:'An active owner mailbox is required.'})
 const delivery=await sendAcknowledgment(env,{id:'inquiry-check:'+run.id,email:claimed.email,acknowledgment:page.acknowledgment,testLabel:run.label})
 await finish(env.DB,run,{...result,notification:delivery.status})
}

export async function changeInquiryCheck(env:Bindings,action:string,input:Record<string,unknown>) {
 const now=Date.now(), db=env.DB
 if(action==='cancel'){
  await db.prepare('UPDATE pane_inquiry_check_schedules SET due_at=NULL,cancelled_at=? WHERE id=? AND due_at IS NOT NULL').bind(now,String(input.id??'')).run()
  return
 }
 if(action==='retry'){
  const row=await db.prepare(`INSERT OR IGNORE INTO pane_inquiry_check_runs(id,page_id,form_id,path,label,retry_of,started_at)
   SELECT ?,page_id,form_id,path,label,id,? FROM pane_inquiry_check_runs WHERE id=? AND finished_at IS NOT NULL
   AND (detail IS NOT NULL OR notification IN ('failed','uncertain')) RETURNING *`)
   .bind(crypto.randomUUID(),now,String(input.id??'')).first<Run>()
  if(row)await execute(env,row)
  return
 }
 const label=typeof input.label==='string'?input.label.trim():'', id=String(input.idempotency??'')
 if(!label||label.length>80||/[\x00-\x1f\x7f\u2028\u2029]/.test(label))throw Error('Enter a check label of up to 80 characters.')
 if(!validInquiryReceipt(id))throw Error('Reload Inquiries to start a check.')
 const site=await publishedSite(env),target=placements(site).find(placement=>placement.selection===input.placement)
 if(!target)throw Error('Choose a form on a currently published page.')
 const {page_id,form_id,path}=target
 if(action==='schedule'){
  const due=localInstant(input.at,'UTC')
  if(due<=now)throw Error('Choose a future check time in UTC.')
  await db.prepare('INSERT OR IGNORE INTO pane_inquiry_check_schedules(id,page_id,form_id,path,label,due_at,repeat_daily) VALUES(?,?,?,?,?,?,?)')
   .bind(id,page_id,form_id,path,label,due,input.repeat==='daily'?1:0).run()
  return
 }
 const row=await db.prepare('INSERT OR IGNORE INTO pane_inquiry_check_runs(id,page_id,form_id,path,label,started_at) VALUES(?,?,?,?,?,?) RETURNING *')
  .bind(id,page_id,form_id,path,label,now).first<Run>()
 if(row)await execute(env,row,site)
}

export async function runInquiryChecks(env:Bindings,scheduledTime:number) {
 const db=env.DB, now=Date.now()
 // An interrupted attempt is visible and may be retried explicitly. A provider
 // request with an unknown outcome must never be replayed by cron.
 await db.prepare(`UPDATE pane_inquiry_check_runs SET finished_at=?,detail='The check was interrupted.',
  notification=CASE WHEN notification='sending' THEN 'uncertain' ELSE notification END
  WHERE finished_at IS NULL AND started_at<?`).bind(now,now-interruptedAfter).run()
 const due=(await db.prepare('SELECT * FROM pane_inquiry_check_schedules WHERE due_at<=? ORDER BY due_at,id LIMIT 5').bind(scheduledTime).all<Schedule>()).results
 const results=await Promise.allSettled(due.map(async schedule=>{
  const id=crypto.randomUUID()
  // Advance past missed days, preserving the selected UTC time.
  const next=schedule.repeat_daily?schedule.due_at+(Math.floor((scheduledTime-schedule.due_at)/day)+1)*day:null
  const [claim]=await db.batch([
   db.prepare(`INSERT INTO pane_inquiry_check_runs(id,page_id,form_id,path,label,schedule_id,started_at)
    SELECT ?,page_id,form_id,path,label,id,? FROM pane_inquiry_check_schedules WHERE id=? AND due_at=? RETURNING *`)
    .bind(id,now,schedule.id,schedule.due_at),
   db.prepare(`UPDATE pane_inquiry_check_schedules SET due_at=? WHERE id=? AND due_at=?
    AND EXISTS(SELECT 1 FROM pane_inquiry_check_runs WHERE id=?)`).bind(next,schedule.id,schedule.due_at,id),
  ])
  const run=claim.results[0] as Run|undefined
  if(run)await execute(env,run)
 }))
 for(const result of results)if(result.status==='rejected')throw result.reason
}
