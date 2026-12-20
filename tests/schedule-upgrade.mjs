// Run with a saved pre-scheduling build (server/ and pane.mjs). Only the HTTP transport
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
assert.ok(previous,'Supply the saved pre-scheduling build directory')
const installation=await mkdtemp(join(tmpdir(),'pane-schedule-'))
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
 await migrate(app.db,name=>name<'0045')
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 const first=(await (await post('/api/pane/prepare',{site})).json()).id
 assert.equal((await post('/api/pane/publish',{revision:first})).status,200)
 const controls=async()=> (await read('/api/pane/publishers')).json()
 const {people,generation}=await controls()
 const grant={name:'Seasonal editor',operatorId:people[0].id,policy:'autonomous',generation,days:'until-revoked',rollback:true}
 const issue=async(name,input)=>{
  const response=await post('/api/pane/publishers/create',input)
  assert.equal(response.status,200,name)
  const created=await response.json()
  await save(name,created)
  assert.equal(created.expiresAt,null)
 }
 await issue('copy',grant)
 const base=Math.ceil(Date.now()/60000)*60000
 const at=minute=>new Date(base+minute*60000).toISOString()
 const tick=async minute=>assert.equal((await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(at(minute)),cron:'* * * * *'})).outcome,'ok')
 const prepare=async(name,title)=>{
  await writeFile(file,JSON.stringify({pages:[{slug:'home',title}]}))
  return run(name,'prepare',['--input',file,'--version',String((await run(name,'pages')).version)])
 }
 const edit=await prepare('copy','Before upgrade')
 const args=draft=>['--revision',draft.id,'--version',String(draft.version)]
 const unsupported=await promisify(execFile)(process.execPath,[helper,'schedule','--origin',origin,
  '--token-file',join(installation,'copy'),...args(edit),'--at',at(3)]).catch(error=>error)
 assert.equal(unsupported.code,1)
 assert.match(unsupported.stderr,/Usage: node scripts\/pane/)
 await run('copy','publish',args(edit))
 await run('copy','verify',['--revision',edit.id])
 assert.equal((await post('/api/pane/publishers/create',{...grant,schedule:true})).status,400)
 const request=await (await post('/api/pane/page-request-review',{base:edit.id,page:'about'})).json()
 assert.equal((await post('/api/pane/page-schedule-approve',{base:edit.id,page:'about',request:request.id,start:at(30).slice(0,16),timeZone:'UTC'})).status,200)
 const old=await run('copy','status')
 assert.ok(!old.publishing.commands.includes('schedule'))
 console.log('Previous Worker published immediately and saved a human schedule. No scheduling grant.')
 await open()
 await migrate(app.db,name=>name.startsWith('0045_'))
 await run('copy','schedules',[],1)
 assert.equal((await run('copy','status')).publishing.expiresAt,null)
 await issue('writer',{...grant,schedule:true,policy:'review'})
 const denied=await prepare('writer','Denied future copy')
 const pending=await run('writer','schedule',[...args(denied),'--at',at(2)],2)
 assert.equal((await post('/api/pane/publishers/schedule-deny',{id:pending.id,revision:pending.revision,at:pending.at})).status,200)
 assert.equal((await run('writer','schedules',['--id',pending.id])).schedules[0].state,'denied')
 await run('writer','schedule',[...args(denied),'--at',at(2)],1)
 const draft=await prepare('writer','Exact future copy')
 const plan=(minute,replace)=>run('writer','schedule',[...args(draft),'--at',at(minute),...(replace?['--replace',replace]:[])],2)
 const decide=({id,revision,at})=>post('/api/pane/publishers/schedule-approve',{id,revision,at})
 const firstPlan=await plan(3)
 assert.equal((await decide(firstPlan)).status,200)
 const next=await plan(6,firstPlan.id)
 assert.equal((await decide(firstPlan)).status,409)
 await tick(3)
 assert.equal((await run('writer','status')).live.id,edit.id)
 assert.equal((await decide(next)).status,200)
 await open()
 const inspect=async(name,id)=>(await run(name,'schedules',['--id',id])).schedules[0].state
 assert.equal(await inspect('writer',firstPlan.id),'replaced')
 assert.equal(await inspect('writer',next.id),'scheduled')
 await Promise.all([tick(6),tick(6)])
 assert.equal(await inspect('writer',next.id),'published')
 await run('writer','verify',['--revision',draft.id])
 assert.match(await (await read('/site')).text(),/Exact future copy/)
 const state=async()=> (await read('/api/pane')).json()
 assert.equal((await state()).approvals.filter(row=>row.revision===draft.id).length,1)
 await issue('auto',{...grant,schedule:true})
 const later=async minute=>run('auto','schedule',[...args(await prepare('auto','Autonomous '+minute)),'--at',at(minute)])
 const cancelled=await later(8)
 await run('auto','cancel-schedule',['--id',cancelled.id])
 await tick(8)
 assert.equal(await inspect('auto',cancelled.id),'cancelled')
 const ready=await later(10)
 await tick(10)
 await run('auto','verify',['--revision',ready.revision])
 const held=await later(35)
 const control=async verb=>assert.equal((await post('/api/pane/publishers/'+verb,{generation:(await controls()).generation})).status,200)
 await control('stop')
 await tick(30)
 assert.ok((await app.db.prepare("SELECT executed_revision FROM pane_page_schedules WHERE page='about'").first()).executed_revision)
 const live=(await state()).live.id
 console.log('Review, replacement, restart, concurrent ticks, verification, cancellation, autonomy and human publication passed.')
 await open(true)
 assert.equal((await controls()).stopped,1)
 const served=await(await app.request(origin+'/site')).text()
 assert.match(served,/Autonomous 10/)
 assert.doesNotMatch(served,/Autonomous 35|Denied future copy/)
 assert.equal((await state()).live.id,live)
 await tick(35)
 assert.equal((await state()).live.id,live)
 await open()
 await control('resume')
 assert.equal(await inspect('auto',held.id),'cancelled')
 await tick(36)
 assert.equal((await state()).live.id,live)
 assert.equal((await run('copy','status')).publishing.expiresAt,null)
 console.log('Retained D1 and live storage across reversal and return. Stop held and no work revived.')
}finally{
 await new Promise(resolve=>transport.close(resolve))
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
