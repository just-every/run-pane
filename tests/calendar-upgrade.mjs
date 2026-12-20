// Supply the saved 0.1.15 server/ and pane.mjs. Keep one installation across
// both builds. Drop one HTTP response only after the real Worker has committed.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {promisify} from 'node:util'
import {migrate,runtime,settings} from './runtime.mjs'

const parent=process.argv[2]
assert.ok(parent,'Supply the saved 0.1.15 directory')
const installation=await mkdtemp(join(tmpdir(),'pane-calendar-'))
let app,cookie,helper,loseResponse=false,dateRequests=0
const transport=createServer(async(req,res)=>{
 const chunks=[]
 for await(const chunk of req)chunks.push(chunk)
 const {host,...headers}=req.headers
 const response=await app.request(origin+req.url,{method:req.method,headers,body:Buffer.concat(chunks).toString()||undefined})
 const bytes=Buffer.from(await response.arrayBuffer())
 if(req.method==='POST'&&req.url==='/api/pane/dates'){
  dateRequests++
  if(loseResponse&&response.status===202){
   loseResponse=false
   return res.destroy()
  }
 }
 res.writeHead(response.status,{'Content-Type':'application/json'}).end(bytes)
})
await new Promise(resolve=>transport.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+transport.address().port
const candidate='scripts/pane.mjs'
async function open(old=false){
 await app?.mf.dispose()
 helper=old?join(parent,'pane.mjs'):candidate
 app=await runtime({installation,isolatedLive:true,server:old?join(parent,'server'):undefined,bindings:{AUTH_ORIGIN:origin}})
}
const request=(path,body,grant)=>app.request(origin+'/api/pane'+path,{headers:{Origin:origin,'Content-Type':'application/json',
 ...(grant?{Authorization:'Bearer '+grant.token}:{Cookie:cookie})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
async function api(path,body,grant,status=200){
 const response=await request(path,body,grant)
 assert.equal(response.status,status,path+' '+(response.ok?'':await response.clone().text()))
 return response.json()
}
async function save(grant){
 await writeFile(join(installation,grant.id),grant.token,{mode:0o600})
 return grant
}
async function run(grant,command,args=[],code=0,script=helper){
 const result=await promisify(execFile)(process.execPath,[script,command,'--origin',origin,'--token-file',join(installation,grant.id),...args],{timeout:15000}).catch(error=>error)
 assert.equal(result.code??0,code,command+' exit '+(result.stderr||''))
 return result.stdout?JSON.parse(result.stdout):null
}
const ids=dates=>dates.map(d=>d.id)
const start=Math.floor(Date.now()/60000)*60000
const at=n=>new Date(start+n*60000).toISOString()
const tick=async n=>assert.equal((await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(at(n)),cron:'* * * * *'})).outcome,'ok')
try{
 await open(true)
 await migrate(app.db)
 cookie=(await app.request(origin+'/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})})).headers.get('set-cookie').split(';')[0]
 const base=async()=> (await api('')).draft.id
 const edit=async(path,input)=>api(path,{base:await base(),...input})
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 site.blogs=[{id:'news',title:'News',prefix:'news',comments:false,pageSize:10}]
 await api('/prepare',{site})
 await edit('/collections/schema',{id:'offers',prefix:'offers',title:'Offers',fields:[{id:'description',label:'Description',type:'text'}]})
 const original=await base()
 await api('/publish',{revision:original})
 const {people,generation}=await api('/publishers')
 const issue=dates=>api('/publishers/create',{name:'Calendar',operatorId:people[0].id,policy:'review',generation,schedule:true,dates}).then(save)
 const agent=await issue(['post:*','item:offers:*']),other=await issue(['item:*:*']),whole=await issue()
 const prepared=await api('/prepare',{version:(await run(whole,'status')).version,site:{pages:[{slug:'home',title:'Whole site edit'}]}},whole)
 const wholePlan=await run(whole,'schedule',['--revision',prepared.id,'--version',String(prepared.version),'--at',at(45)],2)
 await run(whole,'cancel-schedule',['--id',wholePlan.id])
 const schedules=await run(whole,'schedules')
 assert.equal(schedules.schedules[0].state,'cancelled')
 const inbox=await save(await api('/tokens/create',{name:'Reader',scopes:['inquiries:read']}))
 for(let i=0;i<2;i++){
  const html=await (await app.request(origin+'/site/contact')).text()
  const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,k,v])=>[k,v]))
  const body=new URLSearchParams({...fields,name:'Synthetic visitor',email:'visitor@example.test',message:'Private inquiry '+i,'cf-turnstile-response':'synthetic-pane-3'})
  assert.equal((await app.request(origin+'/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body})).status,303)
 }
 await tick(0)
 const inboxPage=await run(inbox,'inquiries',['--limit','1'])
 assert.ok(inboxPage.next)
 const inboxRest=()=>run(inbox,'inquiries',['--cursor',inboxPage.next])
 const remaining=await inboxRest()
 assert.equal(remaining.items.length,1)
 const story=async slug=>{
  const saved=await edit('/posts/save',{blog:'news',byline:'Workshop team',authorSlug:'team',content:{slug,title:slug,body:'Submitted '+slug}})
  const id=saved.posts.at(-1).id
  await edit('/posts/submit',{id})
  return 'post:'+id
 }
 const first=await story('first'),post=await story('second'),lostPost=await story('lost')
 for(const id of ['early','steady','rotating','late','foreign','native','extra','last'])
  await edit('/collections/items/save',{collection:'offers',id,slug:id,title:'Offer '+id,values:{description:'Private draft '+id}})
 const item='item:offers:rotating',steady='item:offers:steady'
 await edit('/collections/items/schedule',{collection:'offers',id:'native',start:at(40).slice(0,16),timeZone:'UTC',approve:'yes'})
 const terms=async(target,at,grant=agent)=>{
  const {revision,hash,version}=await api('/date-copy?target='+target,undefined,grant)
  return {target,revision,hash,version,at}
 }
 const propose=(input,grant=agent)=>api('/dates',input,grant,202)
 const replace=({id,target,revision,hash,version},n)=>propose({target,revision,hash,version,replace:id,at:at(n)})
 const decide=({id,target,revision,hash,at},verb='approve')=>api('/publishers/date-'+verb,{id,target,revision,hash,at})
 const page=(args=[],code=0)=>run(agent,'dates',args,code)
 const inspect=async id=>(await page(['--id',id])).dates[0]
 const view=(query,grant=agent)=>api('/dates?'+new URLSearchParams(query),undefined,grant)
 const denied=async(path,grant,status)=>assert.equal((await request(path,undefined,grant)).status,status,path)
 const deadline=new Date(Date.now()+4000).toISOString()
 const early=[await propose(await terms(first,deadline)),await propose(await terms('item:offers:early',deadline))]
 const held=await propose(await terms(steady,at(8)))
 await decide(held)
 const late=await propose(await terms('item:offers:late',at(11)))
 await decide(late)
 const foreign=await propose(await terms('item:offers:foreign',at(30),other),other)
 const history=[...early,held,late]
 let storyPlan=await propose(await terms(post,at(30))),offer=await propose(await terms(item,at(30)))
 history.push(storyPlan,offer)
 for(let i=1;i<=12;i++){
  storyPlan=await replace(storyPlan,30+i%2)
  offer=await replace(offer,30+i%2)
  history.push(storyPlan,offer)
 }
 const old=await page()
 assert.deepEqual(ids(old.dates),ids(history).reverse().slice(0,20))
 assert.equal(old.next,undefined)
 await run(agent,'dates',['--state','open'],1,candidate)
 await denied('/dates?limit=1',agent,400)
 const status=await run(agent,'status')
 console.log('0.1.15 showed the last 20 only and rejected paging on populated storage.')

 await open()
 assert.deepEqual(await run(agent,'status'),status)
 assert.deepEqual(await inboxRest(),remaining)
 const head=await page()
 assert.deepEqual(head.dates,old.dates)
 assert.deepEqual(await run(agent,'dates',[],0,join(parent,'pane.mjs')),head)
 for(const args of [['--limit','101'],['--state','new'],['--cursor','bad'],['--limit','2','--limit','3'],['--id',held.id,'--state','open'],['--offset','1']])
  await page(args,1)
 assert.ok(head.next)
 const snapshot=ids(history).reverse()
 const firstOpen=await page(['--state','open','--limit','1'])
 assert.deepEqual(firstOpen.dates,[offer])
 assert.ok(firstOpen.next)
 const previousOffer=offer
 const concurrent=await terms('item:offers:last',at(32))
 const [replacement,addition]=await Promise.all([replace(offer,32),propose(concurrent)])
 offer=replacement
 await decide(addition,'deny')
 await decide(storyPlan,'deny')
 await open()
 const rest=await page(['--state','open','--cursor',firstOpen.next])
 assert.deepEqual(ids(rest.dates),[late.id,held.id,...ids(early).reverse()])
 assert.equal(rest.next,null)
 const tail=await view({cursor:head.next,limit:10})
 assert.deepEqual(ids(head.dates.concat(tail.dates)),snapshot)
 assert.equal(tail.next,null)
 assert.equal((await inspect(storyPlan.id)).state,'denied')
 assert.equal((await inspect(previousOffer.id)).state,'replaced')
 assert.equal(offer.replaces,previousOffer.id)
 // Reading after the deadline cannot sweep either queue or change live.
 await wait(Math.max(0,Date.parse(deadline)-Date.now()+10))
 const inventory=async()=>({
  dates:(await api('/publishers')).dates,
  live:(await api('')).live.id,
  approvals:(await api('')).approvals,
  clock:await app.db.prepare('SELECT * FROM pane_schedule_clock').first()
 })
 const before=await inventory()
 assert.equal(before.live,original)
 assert.deepEqual(ids((await page(['--state','pending'])).dates),[offer.id,...ids(early).reverse()])
 assert.deepEqual((await view({state:'missed'})).dates,[])
 assert.deepEqual(await inventory(),before)
 await tick(2)
 const misses=await page(['--state','missed','--limit','1'])
 const older=await page(['--state','missed','--cursor',misses.next])
 assert.equal(older.next,null)
 const missed=[...misses.dates,...older.dates]
 assert.deepEqual(ids(missed),ids(early).reverse())
 for(const result of missed){
  assert.deepEqual(result,await inspect(result.id))
  assert.equal(result.reason,'Review incomplete at deadline')
  assert.equal(result.at,deadline)
  assert.ok(result.finishedAt)
  assert.equal(result.resultRevision,null)
 }
 console.log('Tied dates, restart, replacement, owner denial and overdue reads preserved ordering and exact outcomes.')

 const lost=await terms(lostPost,at(9))
 const args=Object.entries(lost).flatMap(([key,value])=>['--'+key,String(value)])
 loseResponse=true
 assert.equal(await run(agent,'date',args,1),null)
 assert.equal(loseResponse,false)
 for(let i=0;i<22;i++)offer=await replace(offer,33+i%2)
 assert.ok((await page()).dates.every(d=>d.target===item))
 await open()
 const match=await page(['--target',lostPost,'--limit','1'])
 assert.equal(match.next,null)
 const [recovered]=match.dates
 assert.deepEqual(recovered,{...lost,id:recovered.id,state:'pending',replaces:null,reason:null,finishedAt:null,resultRevision:null})
 assert.deepEqual(await inspect(recovered.id),recovered)
 assert.equal(dateRequests,1)
 await decide(recovered)
 assert.deepEqual(ids((await page(['--state','scheduled','--target',lostPost])).dates),[recovered.id])
 const all=await view({limit:100})
 assert.equal(all.next,null)
 assert.equal(all.dates.length,history.length+2+1+22) // concurrent writes, lost response and later replacements
 assert.equal(new Set(ids(all.dates)).size,all.dates.length)
 assert.equal(all.dates.filter(d=>d.target===lostPost).length,1)
 assert.ok(!JSON.stringify(all).includes(foreign.id))
 assert.doesNotMatch(JSON.stringify(all),/Submitted |Private draft|Private inquiry|visitor@example|operator|reviewer|scopes|agent|rowid|token/i)
 const walk=async filters=>{
  const rows=[]
  let cursor
  do{
   const args=Object.entries({...filters,limit:7,...(cursor?{cursor}:{})}).flatMap(([k,v])=>['--'+k,String(v)])
   const result=await page(args)
   assert.ok(result.dates.length>0&&result.dates.length<=7)
   rows.push(...result.dates)
   cursor=result.next
   assert.ok(rows.length<=all.dates.length)
  }while(cursor)
  return rows
 }
 assert.deepEqual(await walk({}),all.dates)
 assert.deepEqual(await walk({target:item,state:'replaced'}),all.dates.filter(d=>d.target===item&&d.state==='replaced'))
 assert.deepEqual(ids((await view({state:'open'})).dates),[offer.id,recovered.id,late.id,held.id])
 await denied('/dates?id='+foreign.id,agent,404)
 await denied('/dates?id='+held.id,other,404)
 assert.deepEqual(ids((await view({},other)).dates),[foreign.id])
 await denied('/dates?cursor='+head.next,other,400)
 await denied('/dates?cursor='+head.next,whole,403)
 await denied('/dates?cursor='+head.next,inbox,403)
 await denied('/dates?cursor='+encodeURIComponent(inboxPage.next),agent,400)
 await denied('/inquiries?cursor='+head.next,inbox,400)
 await denied('/schedules?cursor='+head.next,agent,400)
 await denied('/inquiries',agent,403)
 assert.deepEqual(await run(whole,'schedules'),schedules)
 assert.deepEqual(await inboxRest(),remaining)
 console.log('Recovered one lost response without replay. Unrelated grants, inbox cursors and whole-site schedules stayed separate.')

 // The parent can still execute approved dates once and preserve a saved cursor.
 const checkpoint=await page(['--limit','3'])
 await open(true)
 assert.deepEqual((await page()).dates,all.dates.slice(0,20))
 assert.equal((await inspect(recovered.id)).state,'scheduled')
 await denied('/dates?cursor='+checkpoint.next,agent,400)
 await tick(9)
 const published=await inspect(recovered.id)
 assert.equal(published.state,'published')
 assert.equal((await inspect(held.id)).state,'published')
 assert.match(await (await app.request(origin+'/site/news/lost')).text(),/Submitted lost/)
 assert.match(await (await app.request(origin+'/site/offers/steady')).text(),/Offer steady/)
 const live=await inventory()
 await open()
 await tick(9)
 assert.deepEqual(await inspect(recovered.id),published)
 assert.deepEqual((await api('')).approvals,live.approvals)
 assert.equal(live.approvals.filter(a=>a.revision===published.resultRevision).length,1)
 assert.equal(live.approvals.length,before.approvals.length+2)
 assert.equal((await api('')).live.id,live.live)
 await run(agent,'verify',['--revision',live.live])
 assert.deepEqual(ids((await page(['--cursor',checkpoint.next,'--limit','100'])).dates),ids(all.dates.slice(3)))
 await tick(26)
 const expired=(await page(['--state','missed','--target',late.target])).dates
 assert.equal(expired[0].id,late.id)
 assert.equal(expired[0].reason,'Publication window passed')
 assert.deepEqual((await api('')).approvals,live.approvals)
 assert.deepEqual(await inboxRest(),remaining)
 console.log('Retained reversal and return preserved publication results, earlier cursors, delivery and overdue windows.')

 // Exercise the existing grant-change trigger. The visible rows are all
 // buried under more than one full default page of newly excluded work.
 await app.db.prepare('UPDATE pane_api_tokens SET scopes=? WHERE id=?')
  .bind(JSON.stringify(['site:publish','site:schedule','date:'+lostPost,'date:item:*:steady']),agent.id).run()
 await denied('/dates?cursor='+checkpoint.next,agent,400)
 await denied('/dates?id='+offer.id,agent,404)
 await denied('/dates?target='+item,agent,403)
 const narrowed=await page()
 assert.deepEqual(ids(narrowed.dates),[recovered.id,held.id])
 assert.equal(narrowed.next,null)
 const narrowPage=await page(['--limit','1'])
 assert.deepEqual(ids((await page(['--cursor',narrowPage.next])).dates),[held.id])
 await api('/publishers/revoke',{id:agent.id})
 await denied('/dates?cursor='+narrowPage.next,agent,401)
 const extra=await propose(await terms('item:offers:extra',at(35),other),other)
 const bookmark=(await view({limit:1},other)).next
 assert.ok(bookmark)
 const control=async verb=>api('/publishers/'+verb,{generation:(await api('/publishers')).generation})
 await control('stop')
 await denied('/dates?cursor='+bookmark,other,401)
 await open(true)
 assert.equal((await api('/publishers')).stopped,1)
 await run(other,'dates',[],1)
 await tick(40)
 assert.match(await (await app.request(origin+'/site/offers/native')).text(),/Offer native/)
 await open()
 await control('resume')
 await denied('/dates?cursor='+bookmark,other,400)
 await denied('/dates',agent,401)
 const stopped=await view({state:'cancelled'},other)
 assert.deepEqual(ids(stopped.dates),[extra.id,foreign.id])
 assert.ok(stopped.dates.every(d=>d.reason==='Agents stopped'))
 assert.deepEqual(await inboxRest(),remaining)
 console.log('Narrowing filtered before paging. Revocation, Stop, native publication and resume survived another switch.')
}finally{
 await new Promise(resolve=>transport.close(resolve))
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
