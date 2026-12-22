// Forward the packaged helper's loopback HTTP unchanged to the built Worker.
// Only the transport can drop a response. All decisions and writes are real.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {checkPrevious,checkReleased,knownTools,postTools as tools,surface,withChanges} from './agent-discovery.test.mjs'
import {migrate,runtime,settings} from './runtime.mjs'

const exec=promisify(execFile)
const read=path=>readFile(path,'utf8')
export async function postClient(previous,version='0.1.19'){
 assert.ok(previous,'Supply the built '+version+' checkout root')
 assert.equal(JSON.parse(await read(join(previous,'package.json'))).version,version)
 if(version==='0.1.19')await checkPrevious(previous)
 else if(['0.1.24','0.1.25','0.1.26'].includes(version))await checkReleased(previous)
 else{
  assert.equal(version,'0.1.21')
  const prior=JSON.parse((await exec('node',['scripts/pane.mjs','--surface'],{cwd:previous})).stdout)
  const rights=list=>list.map(({effect,...tool})=>tool)
  assert.deepEqual(rights(knownTools),rights(withChanges(prior.tools)))
 }
 const {argv}=surface.transport
 assert.equal(tools.length,9)
 const installation=await mkdtemp(join(tmpdir(),'pane-posts-'))
 let app,cookie,drop=false,old=false
 const calls=[],values=[],seen=new Set()
 const server=createServer(async(req,res)=>{
  const chunks=[]
  for await(const chunk of req)chunks.push(chunk)
  const {host,...headers}=req.headers
  const response=await app.request(origin+req.url,{method:req.method,headers,body:Buffer.concat(chunks).toString()||undefined})
  calls.push([req.method,new URL(req.url,origin).pathname,response.status])
  const bytes=Buffer.from(await response.arrayBuffer())
  if(drop){drop=false;res.destroy();return}
  res.writeHead(response.status).end(bytes)
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 async function open(rollback=false){
  await app?.mf.dispose()
  old=rollback
  app=await runtime({installation,isolatedLive:true,server:join(old?previous:'.','dist/server'),bindings:{AUTH_ORIGIN:origin}})
 }
 async function close(){
  server.close()
  await app?.mf.dispose()
  await rm(installation,{recursive:true,force:true})
 }
 const request=(path,body,headers={})=>app.request(origin+path,{
  headers:{Origin:origin,'Content-Type':'application/json',...headers},
  ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
 const submitForm=(path,fields)=>app.request(origin+path,{method:'POST',body:new URLSearchParams(fields).toString(),
  headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'}})
 const asOwner=(path,body,headers={})=>request(path,body,{Cookie:cookie,...headers})
 async function owner(path='',body,status=200){
  const res=await asOwner('/api/pane'+(path?'/'+path:''),body)
  assert.equal(res.status,status,path)
  return res.json()
 }
 async function grant(file,body,route='publishers/create'){
  const {token,id}=await owner(route,body)
  assert.ok(token)
  values.push(token)
  await writeFile(join(installation,file),token,{mode:0o600})
  return id
 }
 const bearer=async file=>({Authorization:'Bearer '+await read(join(installation,file))})
 const safe=text=>assert.ok(!values.some(value=>text.includes(value)),'Unexpected credential in output')
 async function run(file,command,args={},status=200,lose=false){
  const tool=tools.find(t=>t.command===command)
  assert.ok(tool,command)
  const flags=[]
  for(const [key,value] of Object.entries(args)){
   assert.ok(tool.usage.includes('--'+key),key)
   if(key==='input')await writeFile(join(installation,'post.json'),JSON.stringify(value),{mode:0o600})
   flags.push('--'+key,key==='input'?join(installation,'post.json'):String(value))
  }
  drop=lose
  const result=await exec(argv[0],[...argv.slice(1),command,'--origin',origin,'--token-file',join(installation,file),...flags],
   {cwd:old?previous:'.'}).catch(error=>error)
  safe(result.stdout+result.stderr)
  assert.deepEqual(calls.splice(0),[[tool.method,tool.path,status]],file+' '+command)
  assert.equal(result.code??0,lose||status>=400?1:status===202?2:0,command)
  if(lose){assert.equal(result.stdout,'');return}
  if(!old&&status<400)seen.add(command)
  return JSON.parse(result.stdout)
 }
 async function tick(at){
  const result=await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(at),cron:'* * * * *'})
  assert.equal(result.outcome,'ok')
 }
 const member=crypto.randomUUID()
 try{
  await open(true)
  await migrate(app.db,name=>version!=='0.1.19'||name<'0048')
  const start=await request('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})
  cookie=start.headers.get('set-cookie').split(';')[0]
  values.push(cookie)
  // Synthetic pre-existing member. No invitation or mail transport.
  await app.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,?,?,'member','active',1,?)")
   .bind(member,'writer@example.test','Synthetic writer',Date.now()).run()
 }catch(error){await close();throw error}
 async function loseOwner(path,body){
  drop=true
  await assert.rejects(fetch(origin+'/api/pane/'+path,{method:'POST',body:JSON.stringify(body),
   headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'}}),/fetch failed/)
  assert.deepEqual(calls.splice(0),[['POST','/api/pane/'+path,200]])
 }
 return {loseOwner,submitForm,origin,member,request,asOwner,owner,grant,bearer,run,tick,safe,open,close,tools,seen,
  upgrade:async()=>{await migrate(app.db,name=>name>='0048');await open()}}
}
