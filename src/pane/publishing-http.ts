import {transferChoices,transferPost} from './post-transfer'
import {publisherPosts,writePost} from './publisher-posts'
import {dateCopy,dates,proposeDate,changeDate} from './publisher-dates'
import {schedule,schedules,changeSchedule} from './publisher-schedules'
import type { Bindings } from '../auth.server'
import type { ApiIdentity } from './api-tokens'
import { visitCounting } from './analytics'
import { dashboardData } from './data'
import { formStatus } from './form-status'
import { liveSnapshot, liveStore } from './outage'
import { onlyFields, PublishingError } from './publisher-content'
import { changeAccess, issuePublisher, publishingControls } from './publisher-control'
import { publisherPreview } from './preview'
import { decidePublication, preparePublication, publisherLibrary, publisherPages, publisherStatus, verifyPublication, type Publication } from './publishing'
import { publishers } from './ui/publishers'
import { shell } from './ui/shell'
import { document } from './views'

const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}})
const refused=()=>json({error:'This action requires a native owner sign-in.'},403)

async function body(request:Request,api:boolean){
 if(Number(request.headers.get('content-length')??0)>1800000)throw new PublishingError('Input exceeds 1.8 MB.',413)
 if(api){
  if(!request.headers.get('content-type')?.includes('application/json'))throw new PublishingError('Send JSON with the header Content-Type: application/json.',400)
  const text=await request.text()
  let value:unknown
  try{value=JSON.parse(text)}catch{throw new PublishingError(text.trim()?'The request body is not valid JSON. Check its quotes, commas and brackets.':'The request body is empty. Send a JSON object.',400)}
  if(!value||typeof value!=='object'||Array.isArray(value))throw new PublishingError('The request body must be a JSON object, such as {"version":1}.',400)
  return value as Record<string,any>
 }
 const fields:Record<string,any>=Object.fromEntries(await request.formData().catch(()=>{throw new PublishingError('This form could not be read. Reload the page and send it again.',400)}))
 if(new URL(request.url).pathname==='/app/publishers/transfer'){
  fields.version=Number(fields.version)
 }else delete fields.idempotency
 if(fields.dates)fields.dates=fields.dates.trim().split(/\s+/)
 else delete fields.dates
 if(fields.generation!==undefined)fields.generation=Number(fields.generation)
 if(fields.days!==undefined&&fields.days!=='until-revoked')fields.days=Number(fields.days)
 for(const key of ['rollback','forms','media','upkeep','pages','measure','schedule'])if(fields[key]!==undefined)fields[key]=fields[key]==='yes'
 return fields
}

async function decision(env:Bindings,input:Publication){
 if(!env.PANE_LIVE){
  const {result,status}=await decidePublication(env.DB,input)
  return json(result,status)
 }
 const response=await liveStore(env).fetch('https://pane.internal/agent-publication',{method:'POST',body:JSON.stringify(input)})
 return json(await response.json(),response.status)
}

async function publisherCall(request:Request,env:Bindings,session:ApiIdentity,url:URL){
 const publisher={agent:session.tokenId!,actor:session.operator.id,generation:session.generation!}
 const path=url.pathname
 if(session.scopes?.includes('posts:write')){
  if(path==='/api/pane/posts'&&request.method==='GET'&&!url.search)return json(await publisherPosts(env.DB,publisher))
  if(request.method==='POST'&&!url.search&&['/api/pane/posts/save','/api/pane/posts/submit'].includes(path))
   return json(await writePost(env.DB,publisher,await body(request,true),path.endsWith('/submit')))
  const calendar=['/api/pane/date-copy','/api/pane/dates','/api/pane/dates/cancel','/api/pane/verify']
  if(path!=='/api/pane'&&(!calendar.includes(path)||!session.scopes.includes('posts:schedule')))
   throw new PublishingError('Outside this post grant.',403)
 }
 if(request.method==='GET'){
  if(path==='/api/pane/date-copy')return json(await dateCopy(env.DB,publisher,url.searchParams))
  if(path==='/api/pane/dates')return json(await dates(env.DB,publisher,url.searchParams,env.SESSION_SECRET))
  if(path==='/api/pane/schedules')return json(await schedules(env.DB,publisher,url.searchParams))
  if(path==='/api/pane'){
   const status=await publisherStatus(env.DB,publisher,url.searchParams)
   return json(session.scopes?.includes('site:publish')?{...status,formStatus:await formStatus(env),visitCounting:await visitCounting(env.DB)}:status)
  }
  if(path==='/api/pane/library')return json(await publisherLibrary(env.DB,publisher))
  if(path==='/api/pane/pages')return json(await publisherPages(env.DB,publisher,url.searchParams.get('revision')))
  if(path==='/api/pane/preview'){
   const id=url.searchParams.get('revision')
   if(!id||url.searchParams.size!==1)throw new PublishingError('Supply one revision to preview.',400)
   return json(await publisherPreview(env,publisher,id))
  }
  if(path==='/api/pane/verify'){
   const id=url.searchParams.get('revision')
   if(!id||url.searchParams.getAll('revision').length!==1)throw new PublishingError('Supply one revision to verify.',400)
   const verified=await verifyPublication(env.DB,publisher,id,env.PANE_LIVE?await liveSnapshot(env):undefined)
   return json(session.scopes?.includes('site:publish')?{...verified,formStatus:await formStatus(env)}:verified)
  }
 }
 if(request.method==='POST'&&path==='/api/pane/dates'){
  const result=await proposeDate(env.DB,publisher,await body(request,true))
  return json(result,result.state==='pending'?202:200)
 }
 if(request.method==='POST'&&path==='/api/pane/dates/cancel')
  return json(await changeDate(env.DB,publisher,'cancel',await body(request,true)))
 if(request.method==='POST'&&path==='/api/pane/schedules'){
  const result=await schedule(env.DB,publisher,await body(request,true))
  return json(result,result.state==='pending'?202:200)
 }
 if(request.method==='POST'&&path==='/api/pane/schedules/cancel')
  return json(await changeSchedule(env.DB,publisher,'cancel',await body(request,true)))
 if(request.method==='POST'&&['/api/pane/prepare','/api/pane/publish','/api/pane/rollback'].includes(path)){
  const input=await body(request,true)
  const prepare=path.endsWith('/prepare')
  onlyFields(input,['version',prepare?'site':'revision'])
  if(!Number.isSafeInteger(input.version))throw new PublishingError('Read status and send its version.',400)
  if(prepare)return json(await preparePublication(env.DB,publisher,input.version,input.site,env.AUTH_ORIGIN))
  if(typeof input.revision!=='string'||!input.revision)throw new PublishingError('Choose an exact revision.',400)
  // The live site commits in its own object, which this fence cannot reach. Look a last time before handing over.
  if(session.fence)await env.DB.batch([])
  const response=await decision(env,{publisher,action:path.endsWith('/rollback')?'rollback':'publish',version:input.version,revision:input.revision,approvedBy:session.approvedBy})
  return response.ok?json({...await response.json() as object,formStatus:await formStatus(env)},response.status):response
 }
 return json({error:'Token scope refused.'},403)
}

export async function publishingResponse(request:Request,env:Bindings,session:ApiIdentity,url:URL,api:boolean){
 try{
  if(session.tokenId)return await publisherCall(request,env,session,url)
  if(session.operator.role!=='owner'||!session.id||!session.kind||['review','dev'].includes(session.kind))return refused()
  const owner={actor:session.operator.id,session:session.id}
  const base=api?'/api/pane/publishers':'/app/publishers'
  if(request.method==='GET'&&url.pathname===base){
   const state=await publishingControls(env.DB)
   const controls={...state,transfers:await transferChoices(env.DB,state)}
   if(api)return json(controls)
   const data=await dashboardData(env.DB,session.operator.displayName,'owner',owner.actor)
   data.notice=url.searchParams.get('notice')??undefined
   return document('Agent publishing',shell(data,'sites',publishers(controls,data.timeZone??data.replyWindow.zone,data.locale)))
  }
  if(request.method!=='POST')return json({error:'Method not allowed.'},405)
  const verb=url.pathname.slice(base.length+1),input=await body(request,api)
  if(verb==='create'){
   const result=await issuePublisher(env.DB,owner,input)
   return api?json(result):new Response(result.token,{headers:{
    'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="pane-publisher"',
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
  }
  let result:Response
  if(verb==='transfer'){
   result=json(await transferPost(env.DB,owner,input))
  }else if(['date-approve','date-deny','date-cancel'].includes(verb)){
   result=json(await changeDate(env.DB,owner,verb.slice(5),input))
  }else if(['schedule-approve','schedule-deny','schedule-cancel'].includes(verb)){
   result=json(await changeSchedule(env.DB,owner,verb.slice(9),input))
  }else if(verb==='approve'||verb==='deny'){
   onlyFields(input,['id','revision'])
   result=await decision(env,{owner,decision:verb,id:String(input.id),revision:String(input.revision)})
  }else if(['revoke','stop','resume'].includes(verb)){
   result=json(await changeAccess(env.DB,owner,verb,input))
  }else return json({error:'Unknown publishing action.'},404)
  if(api||!result.ok)return result
  const notices:Record<string,string>={transfer:'Private draft transferred. Check the new writer’s posts.', 'date-approve':'Date approved.','date-deny':'Date denied.','date-cancel':'Date cancelled.','schedule-approve':'Scheduled for publication.','schedule-deny':'Schedule denied.','schedule-cancel':'Schedule cancelled.',approve:'Approved revision is live.',deny:'Request denied.',stop:'Agents stopped. Agent schedules and pending reviews cancelled.',resume:'Agent access resumed.',revoke:'Publishing grant revoked.'}
  return new Response(null,{status:303,headers:{location:base+'?notice='+encodeURIComponent(notices[verb])}})
 }catch(error){
  if(error instanceof PublishingError)return json({error:error.message},error.status)
  if(error instanceof Error&&error.message.includes('D1_'))return json({error:'Could not commit this change. Check access and read current status.'},409)
  // The checks above put every refusal of the caller's input in words. What is left is a fault here, so its details go to the log only.
  console.error('Publishing request failed.',error)
  return json({error:'Something went wrong inside Pane. Read the current status before you try again.'},500)
 }
}
