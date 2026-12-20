// Run with a saved 0.1.14 build (server/ and pane.mjs). Only the HTTP transport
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
assert.ok(previous,'Supply the saved 0.1.14 build directory')
const installation=await mkdtemp(join(tmpdir(),'pane-dates-'))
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
 await migrate(app.db,name=>name<'0047')
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 const owner=async(path,input)=>{
  const response=await post('/api/pane/'+path,input)
  assert.equal(response.status,200,path)
  return response.json()
 }
 const controls=async()=> (await read('/api/pane/publishers')).json()
 const state=async()=> (await read('/api/pane')).json()
 const base=async()=> (await state()).draft.id
 const start=Math.ceil(Date.now()/60000)*60000
 const at=n=>new Date(start+n*60000).toISOString()
 const tick=async(n,outcome='ok')=>assert.equal((await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(at(n)),cron:'* * * * *'})).outcome,outcome)
 site.blogs=[{id:'news',title:'News',prefix:'news',comments:false,pageSize:10}]
 site.analyticsCampaigns=['winter']
 await owner('prepare',{site})
 await owner('collections/schema',{base:await base(),id:'offers',prefix:'offers',title:'Offers',fields:[{id:'description',label:'Description',type:'text'}]})
 await owner('publish',{revision:await base()})
 const item=async(id,title)=>owner('collections/items/save',{base:await base(),collection:'offers',id,slug:id,title,values:{description:title+' details'}})
 const story=async(slug,id,label=slug)=>{
  const saved=await owner('posts/save',{base:await base(),id,blog:'news',byline:'Workshop team',authorSlug:'team',content:{slug,title:slug,body:'Submitted '+label}})
  id=saved.posts.at(-1).id
  const submitted=await owner('posts/submit',{base:saved.base,id})
  return submitted.posts.find(p=>p.id===id)
 }
 const first=await story('first'),second=await story('second'),human=await story('native')
 for(const id of ['one','two','private','native'])await item(id,'Offer '+id)
 const nativePost=async(p,n)=>owner('posts/schedule',{base:await base(),id:p.id,review:p.review,occurrence:at(n).slice(0,16),timeZone:'UTC',approve:'yes'})
 const nativeItem=async(id,n)=>owner('collections/items/schedule',{base:await base(),collection:'offers',id,start:at(n).slice(0,16),timeZone:'UTC',approve:'yes'})
 await nativePost(human,35)
 await nativeItem('native',35)
 // Keep a signed form open across the migration and both partial publications.
 const render=async()=>{
  const html=await (await app.request(origin+'/site/contact?utm_campaign=winter')).text()
  const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,k,v])=>[k,v]))
  assert.ok(fields.idempotency&&fields['pane-render'])
  return fields
 }
 const book=async(fields,minute)=>{
  const body=new URLSearchParams({...fields,name:'Synthetic visitor',email:'visitor@example.test',message:'Private query','cf-turnstile-response':'synthetic-pane-3'})
  const response=await app.request(origin+'/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body})
  assert.equal(response.status,303)
  await tick(minute)
  await owner('messages/update',{id:fields.idempotency,status:'booked'})
 }
 const report=async()=>run('reports','outcomes',['--bookings','current'])
 await save('reports',await owner('tokens/create',{name:'Aggregate only',scopes:['reports:read']}))
 const original=(await state()).live.id
 await book(await render(),0)
 const earlier=await report()
 assert.equal(earlier.totals.booked,1)
 const delayed=await render()
 const {people,generation}=await controls()
 const grant={name:'Seasonal editor',operatorId:people[0].id,policy:'autonomous',generation,days:'until-revoked',schedule:true}
 const issue=async(name,options)=>{
  const created=await owner('publishers/create',{...grant,...options})
  await save(name,created)
  return created.id
 }
 const targets=['post:*','item:offers:*']
 const old=await owner('publishers/create',grant)
 await save('old',old)
 const {draft,version}=await run('old','status')
 const pair=['post:'+first.id,'item:offers:one']
 for(const target of pair){
  const refused=await app.request(origin+'/api/pane/schedules',{method:'POST',
   headers:{Authorization:'Bearer '+old.token,Origin:origin,'Content-Type':'application/json'},
   body:JSON.stringify({target,revision:draft.id,version,at:at(2)})})
  assert.equal(refused.status,400)
  const args=['date-copy','--origin',origin,'--token-file',join(installation,'old'),'--target',target]
  const unsupported=await promisify(execFile)(process.execPath,[helper,'schedule',...args.slice(1),'--revision',draft.id,'--version',String(version),'--at',at(2)]).catch(error=>error)
  assert.equal(unsupported.code,1)
  assert.match(unsupported.stderr,/Unexpected or repeated option/)
  const failure=await promisify(execFile)(process.execPath,[helper,...args]).catch(error=>error)
  assert.equal(failure.code,1)
  assert.match(failure.stderr,/Usage: node scripts\/pane/)
  const result=await promisify(execFile)(process.execPath,['scripts/pane.mjs',...args]).catch(error=>error)
  assert.equal(result.code,1)
  assert.equal(JSON.parse(result.stdout).error,'Token scope refused.')
 }
 assert.equal((await post('/api/pane/publishers/create',{...grant,dates:targets})).status,400)
 console.log('0.1.14 helper rejects date-copy and 0.1.14 Worker refuses both targets on populated D1.')
 await migrate(app.db,name=>name==='0047_publisher_dates.sql')
 await open()
 assert.deepEqual(await report(),earlier)
 await run('old','dates',[],1)
 assert.deepEqual((await run('old','status')).publishing.scopes,['site:publish','site:schedule'])
 const screen=async()=>{
  const response=await read('/app/publishers')
  assert.equal(response.status,200)
  return response.text()
 }
 const submit=(verb,fields)=>app.request(origin+'/app/publishers/'+verb,{method:'POST',
  headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields)})
 assert.match(await screen(),/Optional scheduled targets[^<]*<input name="dates">/)
 const fields={...grant,policy:'review',dates:targets.join('  ')}
 assert.equal((await submit('create',{...fields,schedule:'no'})).status,400)
 const download=await submit('create',{...fields,schedule:'yes'})
 assert.equal(download.status,200)
 assert.match(download.headers.get('content-disposition'),/attachment/)
 await save('review',{token:await download.text()})
 const reviewed=(await controls()).grants.find(g=>g.publication==='review').id
 assert.deepEqual((await run('review','status')).publishing.scopes,['site:publish','site:schedule',...targets.map(t=>'date:'+t)])
 const act=async(plan,verb)=>{
  const forms=[...(await screen()).matchAll(/<form method="post" action="\/app\/publishers\/date-(\w+)"[^>]*>(.*?)<\/form>/gs)]
  const fields=forms.filter(([,action])=>action===verb)
   .map(([, ,body])=>Object.fromEntries([...body.matchAll(/name="([^"]+)" value="([^"]+)"/g)].map(([,k,v])=>[k,v])))
   .find(f=>f.id===plan.id)
  assert.ok(fields,verb)
  for(const key of ['id','revision','target','hash','at'])assert.equal(fields[key],plan[key])
  const response=await submit('date-'+verb,fields)
  assert.equal(response.status,303)
  assert.match(response.headers.get('location'),/^\/app\/publishers\?notice=Date/)
 }

 await issue('auto',{dates:['post:*','item:*:*']})
 const copy=(name,target,code=0)=>run(name,'date-copy',['--target',target],code)
 const date=async(name,target,n,replace,code=name==='review'?2:0,input)=> {
  const {revision,version,hash}=input??await copy(name,target)
  return run(name,'date',['--target',target,'--revision',revision,'--version',String(version),'--hash',hash,'--at',at(n),...(replace?['--replace',replace]:[])],code)
 }
 const inspect=async(name,id)=>(await run(name,'dates',['--id',id])).dates[0]
 const decide=({id,revision,hash,target,at},verb='approve')=>post('/api/pane/publishers/date-'+verb,{id,revision,hash,target,at})
 const cancel=(name,id,code=0)=>run(name,'cancel-date',['--id',id],code)
 for(const target of ['post:'+human.id,'item:offers:native'])await date('auto',target,2,null,1)
 for(const target of pair){
  const plan=await date('review',target,2)
  assert.equal((await date('review',target,2)).id,plan.id)
  await date('auto',target,2,null,1)
  await cancel('auto',plan.id,1)
  assert.equal((await decide({...plan,target:'item:offers:private'})).status,409)
  assert.equal((await decide({...plan,at:at(3)})).status,409)
  assert.equal((await decide(plan)).status,200)
  const replacement=await date('review',target,4,plan.id)
  assert.equal((await inspect('review',plan.id)).state,'replaced')
  assert.equal((await decide(plan)).status,409)
  assert.equal((await inspect('review',replacement.id)).state,'pending')
  assert.equal((await decide(replacement)).status,200)
 }
 const plans=(await controls()).dates
 assert.equal(plans.length,2)
 assert.match(await (await read('/app/publishers')).text(),/Submitted first/)
 await tick(2)
 const before=(await state()).approvals.length
 await app.db.prepare("CREATE TRIGGER synthetic_interruption BEFORE INSERT ON pane_approvals BEGIN SELECT RAISE(ABORT,'storage interrupted'); END").run()
 try{
  await tick(4,'exception')
  for(const plan of plans)assert.match((await inspect('review',plan.id)).reason,/Retrying/)
  assert.equal((await state()).approvals.length,before)
 }finally{await app.db.prepare('DROP TRIGGER synthetic_interruption').run()}
 await open()
 await Promise.all([tick(5),tick(5)])
 for(const plan of plans){
  const result=await inspect('review',plan.id)
  assert.equal(result.state,'published')
  assert.equal((await state()).approvals.filter(a=>a.revision===result.resultRevision).length,1)
 }
 const activity=await (await read('/api/pane/activity')).json()
 assert.equal(activity.filter(row=>row.agent===reviewed&&row.action==='publish').length,2)
 const served=async path=> (await app.request(origin+'/site/'+path)).text()
 assert.match(await served('news/first'),/Submitted first/)
 assert.match(await served('offers/one'),/Offer one/)
 assert.equal((await app.request(origin+'/site/offers/private')).status,404)
 assert.equal((await state()).approvals.length,before+2)
 await book(delayed,5)
 await book(await render(),5)
 const bookings=await report()
 assert.deepEqual([bookings.totals.inquiries,bookings.totals.booked,bookings.totals.untracked],[3,3,0])
 for(const [revision,count] of [[original,2],[(await state()).live.id,1]]){
  const row=bookings.rows.find(r=>r.revisionId===revision&&r.campaign==='winter')
  assert.equal(row.booked,count)
  assert.equal(row.forms.find(f=>f.revisionId===revision).booked,count)
 }
 console.log('Three bookings stayed with their rendered forms across migration and partial publications.')
 assert.doesNotMatch(JSON.stringify(bookings),/Private query|visitor@example|receipt|bucket|idempotency/i)
 console.log('Post and item review, exact replacement, interruption, restart and concurrent ticks passed.')
 const next=['post:'+second.id,'item:offers:two']
 const refresh=async label=>{await story('second',second.id,label);await item('two',label)}
 const narrow=await issue('narrow',{dates:[next[0]]})
 await copy('narrow',next[1],1)
 await copy('narrow',pair[0],1)
 await copy('auto','post:*',1)
 await copy('auto','item:offers:*',1)
 const reduced=await date('narrow',next[0],6)
 await app.db.prepare('UPDATE pane_api_tokens SET scopes=? WHERE id=?').bind('["site:publish","site:schedule","date:item:offers:two"]',narrow).run()
 await run('narrow','dates',['--id',reduced.id],1)
 assert.equal((await app.db.prepare('SELECT state FROM pane_publisher_dates WHERE id=?').bind(reduced.id).first()).state,'cancelled')
 await refresh('Owner decision')
 const proposal=await date('review',next[0],6)
 await act(proposal,'approve')
 assert.equal((await inspect('review',proposal.id)).state,'scheduled')
 await act(proposal,'cancel')
 assert.equal((await inspect('review',proposal.id)).state,'cancelled')
 const declined=await date('review',next[1],6)
 await act(declined,'deny')
 assert.equal((await inspect('review',declined.id)).state,'denied')
 assert.doesNotMatch(await screen(),/action="\/app\/publishers\/date-/)
 console.log('Owner HTTP forms granted scoped access, approved, cancelled and denied exact dates.')
 await refresh('Denied')
 for(const target of next){
  const hold=await date('review',target,6)
  assert.equal((await decide(hold,'deny')).status,200)
  await date('review',target,7,hold.id,1)
  await date('auto',target,7,null,1)
  assert.equal((await inspect('review',hold.id)).state,'denied')
 }
 await refresh('Cancelled')
 for(const target of next){
  const hold=await date('auto',target,7)
  await cancel('auto',hold.id)
  assert.equal((await inspect('auto',hold.id)).state,'cancelled')
  await date('auto',target,7,null,1)
 }
 await refresh('Stale')
 const stale=await Promise.all(next.map(target=>date('auto',target,8)))
 await refresh('Pending')
 for(const hold of stale)assert.equal((await inspect('auto',hold.id)).state,'stale')
 const pending=await Promise.all(next.map(target=>date('review',target,9)))
 await tick(9)
 for(const hold of pending)assert.equal((await inspect('review',hold.id)).state,'missed')
 await refresh('Too late')
 const late=await Promise.all(next.map(target=>date('auto',target,10)))
 await tick(25)
 for(const hold of late)assert.equal((await inspect('auto',hold.id)).state,'missed')
 assert.equal((await state()).approvals.length,before+2)
 await refresh('Exact second')
 const livePlans=await Promise.all(next.map(target=>date('auto',target,26)))
 await tick(26)
 await tick(26)
 for(const hold of livePlans)assert.equal((await inspect('auto',hold.id)).state,'published')
 assert.equal((await state()).approvals.length,before+4)
 assert.match(await served('news/second'),/Submitted Exact second/)
 assert.match(await served('offers/two'),/Exact second/)
 await run('auto','verify',['--revision',(await state()).live.id])
 console.log('Narrowed and wildcard grants, denial, cancellation, edits, missed dates and autonomous publication passed.')
 await refresh('Before Stop')
 const stopped=await Promise.all(next.map(target=>date('auto',target,36)))
 const control=async verb=>owner('publishers/'+verb,{generation:(await controls()).generation})
 const held=await date('review','item:offers:private',36)
 await control('stop')
 const inventory=await controls()
 for(const kind of ['requests','schedules','dates'])assert.deepEqual(inventory[kind],[])
 await run('auto','dates',[],1)
 await open(true)
 assert.equal((await controls()).stopped,1)
 await tick(35)
 assert.match(await served('news/native'),/Submitted native/)
 assert.match(await served('offers/native'),/Offer native/)
 const reverted=(await state()).live.id
 const approvals=(await state()).approvals.length
 assert.deepEqual(await (await read('/api/pane/outcomes?bookings=current')).json(),bookings)
 await open()
 await control('resume')
 await tick(36)
 assert.deepEqual(await report(),bookings)
 assert.equal((await state()).live.id,reverted)
 assert.equal((await state()).approvals.length,approvals)
 assert.equal((await inspect('review',held.id)).state,'cancelled')
 for(const hold of stopped)assert.equal((await inspect('auto',hold.id)).state,'cancelled')
 assert.equal((await run('old','status')).publishing.expiresAt,null)
 await refresh('Withdrawn')
 const withdrawn=await Promise.all(next.map(target=>date('auto',target,37)))
 await owner('publication-revoke',{revision:reverted,confirm:'revoke-publication'})
 const withdrawnCount=(await state()).approvals.length
 await tick(37)
 assert.equal((await state()).approvals.length,withdrawnCount)
 for(const hold of withdrawn)assert.equal((await inspect('auto',hold.id)).state,'stale')
 assert.equal((await state()).live,null)
 assert.deepEqual(await report(),bookings)
 console.log('Stop, reversal and return preserved both human dates and live delivery. Withdrawal stayed offline.')
}finally{
 await new Promise(resolve=>transport.close(resolve))
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
