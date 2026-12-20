// Run with a saved policy build (server/ and pane.mjs). Only the HTTP transport
// lives here. Both helpers talk to the real Worker on one disposable installation.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {migrate,runtime,settings} from './runtime.mjs'

const previous=process.argv[2]
assert.ok(previous,'Supply the saved policy build directory')
const installation=await mkdtemp(join(tmpdir(),'pane-delegation-'))
let app,cookie,helper
const transport=createServer(async(req,res)=>{
 const chunks=[]
 for await(const chunk of req)chunks.push(chunk)
 const {host,...headers}=req.headers
 const result=await app.request(origin+req.url,{method:req.method,headers,body:Buffer.concat(chunks).toString()||undefined})
 res.writeHead(result.status,{'Content-Type':'application/json'}).end(Buffer.from(await result.arrayBuffer()))
})
await new Promise(resolve=>transport.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+transport.address().port
async function open(old=false){
 await app?.mf.dispose()
 helper=old?join(previous,'pane.mjs'):'scripts/pane.mjs'
 app=await runtime({installation,isolatedLive:true,server:old?join(previous,'server'):undefined,bindings:{AUTH_ORIGIN:origin}})
}
const post=(path,body)=>app.request(origin+path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
const read=path=>app.request(origin+path,{headers:{Cookie:cookie}})
const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
const file=join(installation,'site.json')
async function save(name,grant){
 assert.ok(grant.token)
 await writeFile(join(installation,name),grant.token,{mode:0o600})
}
async function run(name,verb,args=[],code=0){
 const result=await promisify(execFile)(process.execPath,[helper,verb,'--origin',origin,'--token-file',join(installation,name),...args]).catch(error=>error)
 assert.equal(result.code??0,code,verb+' exit')
 return JSON.parse(result.stdout)
}
try{
 await open(true)
 await migrate(app.db)
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 site.goals=[{name:'Estimate requests',page:'contact',type:'form'}]
 const first=(await (await post('/api/pane/prepare',{site})).json()).id
 assert.equal((await post('/api/pane/publish',{revision:first})).status,200)
 const controls=async()=> (await read('/api/pane/publishers')).json()
 const {people,generation}=await controls()
 const grant={name:'Seasonal editor',operatorId:people[0].id,policy:'autonomous',generation,days:'until-revoked',rollback:true}
 const issue=async(name,path,input)=>{
  const response=await post('/api/pane/'+path+'/create',input)
  assert.equal(response.status,200,name)
  const created=await response.json()
  await save(name,created)
  return {id:created.id,expires:created.expiresAt}
 }
 const publisher=await issue('copy','publishers',grant)
 const prior=await issue('prior','tokens',{name:'Counting',scopes:['reports:read'],days:1})
 const reporting={name:'Reports',scopes:['reports:read'],days:'until-revoked'}
 const inbox={name:'Intake',scopes:['inquiries:read','inquiries:triage'],days:'until-revoked'}
 const extended={...grant,forms:true,media:true,upkeep:true}
 const prepare=async(name,edit,code=0)=>{
  const {version}=await run(name,'pages')
  await writeFile(file,JSON.stringify(edit))
  return run(name,'prepare',['--input',file,'--version',String(version)],code)
 }
 const form={id:'quote',name:'Quote',submit:'Request estimate',confirmation:'Received',fields:[
  {key:'email',type:'email',label:'Email',help:'',placeholder:'',required:true},
  {key:'message',type:'text',label:'Repairs',help:'',placeholder:'',required:true}]}
 const intake={forms:[form],pages:[{slug:'contact',formId:'quote'}]}
 const upkeep={pages:[{slug:'home',search:{title:'Winter repairs'},links:[{label:'Ask',url:'/site/contact'}]}]}
 const png=await readFile('public/brand/icon-192.png')
 const image={src:'data:image/png;base64,'+png.toString('base64'),width:192,height:192,decorative:false,alt:'Studio sign'}
 const media={pages:[{slug:'about',body:'Repairs\n\nStudio sign',sections:[{id:'work',blocks:[
  {id:'intro',kind:'text',text:'Repairs'},{id:'sign',kind:'image',text:image.alt,image,row:2}]}]}]}
 for(const edit of [intake,upkeep,media])assert.match((await prepare('copy',edit,1)).error,/Unsupported fields/)
 for(const spec of [inbox,reporting])assert.equal((await post('/api/pane/tokens/create',spec)).status,400)
 assert.equal((await post('/api/pane/publishers/create',extended)).status,400)
 console.log('Policy build refused form, search/link and image edits, extended publishing, inbox and ongoing reports.')
 await open()
 assert.equal((await run('copy','status')).publishing.scopes.join(','),'site:publish,site:rollback')
 await prepare('copy',intake,1)
 const report=await issue('report','tokens',{...reporting,scopes:['reports:read','analytics:read']})
 const reader=await issue('inbox','tokens',inbox)
 assert.equal(report.expires,null)
 assert.equal(reader.expires,null)
 const review=await issue('review','publishers',{...extended,policy:'review'})
 const publish=async(name,edit,code=0)=>run(name,'publish',['--revision',edit.id,'--version',String(edit.version)],code)
 const verify=async(name,id)=>assert.equal((await run(name,'verify',['--revision',id])).revision,id)
 const decide=(verb,hold)=>post('/api/pane/publishers/'+verb,{id:hold.request,revision:hold.revision})
 const denied=await publish('review',await prepare('review',intake),2)
 assert.equal((await decide('deny',denied)).status,200)
 await verify('copy',first)
 const pending=await publish('review',await prepare('review',intake),2)
 await open()
 assert.equal((await decide('approve',pending)).status,200)
 await verify('review',pending.revision)
 const editor=await issue('editor','publishers',extended)
 assert.deepEqual((await run('editor','library')).assets,[])
 await run('copy','library',[],1)
 const ready=await prepare('editor',{pages:[...media.pages,...upkeep.pages]})
 await open()
 const live=await publish('editor',ready)
 await verify('editor',live.revision)
 assert.match(await (await app.request(origin+'/site/about')).text(),/Studio sign/)
 const contact=await (await app.request(origin+'/site/contact')).text()
 assert.match(contact,/Request estimate/)
 const proof=contact.match(/name="pane-render" value="([^"]+)"/)[1]
 const visit=await app.request(origin+'/site/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Pane-Render':proof},body:JSON.stringify({path:'contact'})})
 assert.equal(visit.status,204)
 const fields=new FormData(),id=crypto.randomUUID()
 for(const [key,value] of Object.entries({email:'visitor@example.test',message:'Repair this desk',idempotency:id,'pane-render':proof,'cf-turnstile-response':'synthetic-pane-3'}))fields.set(key,value)
 const send=()=>app.request(origin+'/site/contact',{method:'POST',headers:{Origin:origin},body:fields})
 assert.equal((await send()).status,303)
 assert.equal((await send()).status,303)
 await open()
 assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:"* * * * *"})).outcome,"ok")
 const page=await run('inbox','inquiries',['--limit','1'])
 assert.equal(page.items[0].id,id)
 assert.equal(page.next,null)
 assert.match(page.items[0].message,/Repair this desk/)
 await writeFile(file,JSON.stringify({id,version:page.items[0].version,status:'booked'}))
 assert.equal((await run('inbox','triage',['--input',file])).status,'booked')
 await run('inbox','triage',['--input',file],1)
 await run('editor','inquiries',[],1)
 await run('inbox','pages',[],1)
 const measured=await run('report','outcomes',['--breakdown','device'])
 assert.equal(measured.totals.visits,1)
 assert.equal(measured.totals.inquiries,1)
 assert.equal(measured.rows.find(row=>row.inquiries).revisionId,ready.id)
 assert.doesNotMatch(JSON.stringify(measured),/visitor@example|Repair this desk/)
 const summary=await run('report','analytics')
 assert.equal(summary.goals[0].conversions,1)
 assert.equal(summary.goals[0].visits,1)
 assert.doesNotMatch(JSON.stringify(summary),/visitor@example|Repair this desk/)
 await run('prior','analytics',[],1)
 const next=await prepare('editor',{pages:[{slug:'home',title:'Desk repair estimates'}]})
 await publish('editor',next)
 await verify('editor',next.id)
 assert.match(await (await app.request(origin+'/site')).text(),/Desk repair estimates/)
 const history=await run('editor','status',['--offset','1'])
 assert.equal(history.history[0].revision,ready.id)
 const restored=await run('editor','rollback',['--revision',first,'--version',String((await run('editor','status')).version)])
 assert.equal(restored.revision,first)
 await verify('editor',first)
 assert.equal((await run('inbox','inquiries')).items[0].status,'booked')
 console.log('Reviewed denial and approval, autonomous edits, restart, exact verification, one visit and one deduplicated inquiry, triage, revision and restoration passed.')
 const control=async verb=>assert.equal((await post('/api/pane/publishers/'+verb,{generation:(await controls()).generation})).status,200)
 await control('stop')
 await run('inbox','inquiries',[],1)
 for(const {id} of [reader,report,review,editor,publisher])assert.equal((await post('/api/pane/tokens/revoke',{id})).status,200)
 await open(true)
 assert.equal((await controls()).stopped,1)
 await control('resume')
 assert.equal((await run('prior','outcomes')).totals.inquiries,1)
 await run('editor','status',[],1)
 assert.equal((await (await read('/api/pane')).json()).live.id,first)
 await open()
 await run('inbox','inquiries',[],1)
 await run('report','outcomes',[],1)
 assert.equal((await (await read('/api/pane/tokens')).json()).find(t=>t.id===prior.id).expires_at,prior.expires)
 assert.equal((await run('prior','outcomes')).totals.visits,1)
 console.log('Policy Worker and return retained reversal, Stop, prior reporting deadline, totals and revocations.')
}finally{
 await new Promise(resolve=>transport.close(resolve))
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
