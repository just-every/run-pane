// Run with a saved 0043 build (server/ and pane.mjs). Only the HTTP transport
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
assert.ok(previous,'Supply the saved 0043 build directory')
const installation=await mkdtemp(join(tmpdir(),'pane-publishing-'))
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
 await migrate(app.db,name=>name<'0044')
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 const first=(await (await post('/api/pane/prepare',{site})).json()).id
 assert.equal((await post('/api/pane/publish',{revision:first})).status,200)
 const prior=await (await post('/api/pane/tokens/create',{name:'Draft writer',scopes:['draft:write','status:read'],days:1})).json()
 await save('writer',prior)
 site.pages[0].title='First winter opening'
 await writeFile(file,JSON.stringify(site))
 const draft=await run('writer','prepare',['--input',file])
 for(const verb of ['publish','rollback'])assert.match((await run('writer',verb,['--revision',draft.id],1)).error,/scope refused/)
 assert.equal((await run('writer','status')).live.id,first)
 assert.doesNotMatch(await (await read('/site')).text(),/First winter opening/)
 console.log('0043 prepared a draft, refused helper publish and rollback and kept the initial site live.')
 await migrate(app.db,name=>name.startsWith('0044'))
 await open()
 const controls=async()=> (await read('/api/pane/publishers')).json()
 const ownerId=(await controls()).people.find(person=>person.role==='owner').id
 const grant=async(name,policy,days=7)=>{
  const response=await post('/api/pane/publishers/create',{name,policy,days,operatorId:ownerId,rollback:true,generation:(await controls()).generation})
  assert.equal(response.status,200)
  const created=await response.json()
  await save(name,created)
  return created.id
 }
 const stop=async verb=>assert.equal((await post('/api/pane/publishers/'+verb,{generation:(await controls()).generation})).status,200)
 const revoke=async id=>assert.equal((await post('/api/pane/publishers/revoke',{id})).status,200)
 const version=value=>['--version',String(value.version)]
 const exact=(id,value)=>['--revision',id,...version(value)]
 const verify=async(name,id)=>assert.equal((await run(name,'verify',['--revision',id])).revision,id)
 const check=async title=>assert.ok((await (await app.request(origin+'/site')).text()).includes(title))
 const prepare=async(name,title)=>{
  const current=await run(name,'pages')
  current.site.pages[0].title=title
  await writeFile(file,JSON.stringify(current.site))
  return run(name,'prepare',['--input',file,...version(current)])
 }
 const decide=(verb,request)=>post('/api/pane/publishers/'+verb,{id:request.request,revision:request.revision})
 const listing=async()=> (await read('/api/pane/tokens')).json()
 const original=(await listing()).find(item=>item.id===prior.id)
 assert.equal(original.expires_at,prior.expiresAt)
 assert.deepEqual(JSON.parse(original.scopes),prior.scopes)
 await run('writer','publish',['--revision',draft.id],1)
 assert.equal((await post('/api/pane/publish',{revision:draft.id})).status,200)
 const reviewed=await grant('reviewed','review')
 const denied=await prepare('reviewed','Denied change')
 const request=await run('reviewed','publish',exact(denied.id,denied),2)
 assert.equal(request.state,'pending')
 assert.equal((await decide('deny',request)).status,200)
 assert.equal((await decide('approve',request)).status,409)
 assert.equal((await run('reviewed','status')).requests[0].state,'denied')
 await check('First winter opening')
 const fresh=await prepare('reviewed','Approved edition')
 await run('reviewed','publish',exact(denied.id,denied),1)
 const accepted=await run('reviewed','publish',exact(fresh.id,fresh),2)
 await open()
 assert.equal((await decide('approve',accepted)).status,200)
 await verify('reviewed',fresh.id)
 await check('Approved edition')
 const restore=await run('reviewed','rollback',exact(draft.id,await run('reviewed','status')),2)
 await stop('stop')
 await run('reviewed','status',[],1)
 await stop('resume')
 assert.equal((await decide('approve',restore)).status,409)
 const held=await run('reviewed','rollback',exact(draft.id,await run('reviewed','status')),2)
 await revoke(reviewed)
 assert.equal((await decide('approve',held)).status,409)
 await run('reviewed','status',[],1)
 await check('Approved edition')
 console.log('0044 refused the old scope, held review across restart, preserved denial, and cancelled holds on Stop and revocation.')
 const automatic=await grant('automatic','autonomous','until-revoked')
 const ready=await prepare('automatic','Autonomous edition')
 await open()
 assert.equal((await run('automatic','status')).publishing.expiresAt,null)
 const live=await run('automatic','publish',exact(ready.id,ready))
 assert.equal(live.state,'live')
 await verify('automatic',ready.id)
 await check('Autonomous edition')
 await run('automatic','rollback',exact(draft.id,ready),1)
 await run('automatic','rollback',exact(fresh.id,live))
 await run('automatic','verify',['--revision',ready.id],1)
 await verify('automatic',fresh.id)
 await check('Approved edition')
 await stop('stop')
 await run('writer','status',[],1)
 await open()
 assert.equal((await controls()).stopped,1)
 await run('automatic','status',[],1)
 assert.equal((await controls()).requests.length,0)
 await revoke(automatic)
 assert.equal((await post('/api/pane/tokens/revoke',{id:prior.id})).status,200)
 await open(true)
 await run('writer','status',[],1)
 await check('Approved edition')
 await run('automatic','status',[],1)
 assert.equal((await post('/api/pane/rollback',{revision:first})).status,200)
 await check('Made to last')
 await open()
 assert.equal((await controls()).stopped,1)
 await stop('resume')
 await run('automatic','status',[],1)
 await run('writer','status',[],1)
 const retained=await (await read('/api/pane')).json()
 assert.equal(retained.live.id,first)
 assert.ok(retained.approvals.some(item=>item.action==='rollback'&&item.via==='autonomous'&&item.revision===fresh.id))
 assert.equal((await listing()).find(item=>item.id===prior.id).expires_at,prior.expiresAt)
 await check('Made to last')
 console.log('Autonomy and exact rollback verified. 0044 → 0043 → 0044 retained the native reversal, Stop, expiry and revocations.')
}finally{
 await new Promise(resolve=>transport.close(resolve))
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
