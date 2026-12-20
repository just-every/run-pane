// Save 8bf92776's built dist/server as server/ and scripts/pane.mjs as
// pane.mjs in the supplied directory. Only loopback HTTP transport lives here.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {migrate,runtime,settings} from './runtime.mjs'

// Optionally supply the 0.1.14 build too, to rehearse each migration separately.
const [previous,bookings]=process.argv.slice(2)
assert.ok(previous,'Supply the saved 0.1.13 build directory')
const installation=await mkdtemp(join(tmpdir(),'pane-bookings-'))
const transport=createServer(async(req,res)=>{
 const {host,...headers}=req.headers
 const result=await app.request(origin+req.url,{headers})
 res.writeHead(result.status,{'Content-Type':'application/json'}).end(Buffer.from(await result.arrayBuffer()))
})
await new Promise(resolve=>transport.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+transport.address().port
const midnight=Date.UTC(new Date().getUTCFullYear()+1,2,1)
const date=ms=>new Date(ms).toISOString()
const day=ms=>date(ms).slice(0,10)
let now=midnight-600000,app,cookie
let running
async function open(build){
 running=build
 await app?.mf.dispose()
 app=await runtime({installation,isolatedLive:true,now:()=>now,server:build?join(build,'server'):undefined,bindings:{AUTH_ORIGIN:origin}})
}
const request=(path,body,token)=>app.request(origin+path,{headers:{Origin:origin,'Content-Type':'application/json',
 ...(token?{Authorization:'Bearer '+token}:{Cookie:cookie??''})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
async function api(path,body,token){
 const result=await request('/api/pane/'+path,body,token)
 assert.equal(result.status,200,path)
 return result.json()
}
const tick=async()=>assert.equal((await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
const reportFile=join(installation,'reports')
const current=['--bookings','current']
async function helper(args=current,code=0,build=running){
 const script=build?join(build,'pane.mjs'):'scripts/pane.mjs'
 const result=await promisify(execFile)(process.execPath,[script,'outcomes','--origin',origin,'--token-file',reportFile,...args]).catch(error=>error)
 assert.equal(result.code??0,code,'outcomes exit')
 const data=JSON.parse(result.stdout)
 if(code)assert.deepEqual(Object.keys(data),['error'])
 else if(args.includes('--bookings'))assert.equal(data.bookings,'current')
 return data
}
async function view(url,slug){
 const html=await (await app.request(origin+url)).text()
 const proof=html.match(/data-render="([^"]+)"/)?.[1]
 assert.ok(proof)
 const beacon=await app.request(origin+'/site/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','User-Agent':'iPhone','X-Pane-Render':proof},body:JSON.stringify({path:slug})})
 assert.equal(beacon.status,204)
 return html
}
async function contact(url){
 const html=await view(url,'contact')
 const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,name,value])=>[name,value]))
 assert.ok(fields.idempotency&&fields['pane-render'])
 return fields
}
async function send(fields){
 const body=new URLSearchParams({...fields,name:'Synthetic visitor',email:'visitor@example.test',message:'Private query','cf-turnstile-response':'synthetic-pane-3'})
 assert.equal((await app.request(origin+'/site/contact',{method:'POST',headers:{Origin:origin,'User-Agent':'Macintosh','Content-Type':'application/x-www-form-urlencoded'},body})).status,303)
}
const mark=(fields,status)=>api('messages/update',{id:fields.idempotency,status})
const counts=({inquiries,booked,untracked})=>[inquiries,booked,untracked]
try{
 await open(previous)
 await migrate(app.db,name=>name<'0046')
 cookie=(await request('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 site.analyticsCampaigns=['winter','spring']
 site.goals=[{name:'Estimate',type:'form',page:'contact'}]
 const first=(await api('prepare',{site})).id
 await api('publish',{revision:first})
 const report=await api('tokens/create',{name:'Measurement',scopes:['reports:read']})
 await writeFile(reportFile,report.token,{mode:0o600})
 const winter=async()=>{
  const html=await view('/site/services?utm_campaign=winter&utm_source=google&utm_medium=cpc','services')
  const link=html.match(/href="(\/site\/contact\?pane-from=[^"]+)"/)?.[1]
  assert.ok(link)
  return link
 }
 const historic=await contact(await winter())
 await send(historic)
 await tick()
 await mark(historic,'booked')
 const prior=await helper([])
 assert.deepEqual(prior.totals,{visits:2,inquiries:1,rate:0.5})
 await helper(current,1,null)
 console.log('0.1.13 counted one inquiry from two visits. A booking request was refused.')
 await migrate(app.db,name=>name==='0046_booking_outcomes.sql')
 if(!bookings)await migrate(app.db,name=>name==='0047_publisher_dates.sql')
 await open(bookings)
 assert.deepEqual(await helper([]),prior)
 assert.deepEqual(counts((await helper()).totals),[1,null,1])
 const link=await winter()
 const delayed=await contact(link)
 const {people,generation}=await api('publishers')
 const {token}=await api('publishers/create',{name:'Scheduled copy',operatorId:people[0].id,generation,policy:'autonomous',days:1,schedule:true})
 const {version}=await api('pages',undefined,token)
 const edit=await api('prepare',{version,site:{pages:[{slug:'contact',title:'Spring workshop'}]}},token)
 const second=edit.id
 const at=date(midnight-120000)
 const plan=await api('schedules',{revision:second,version:edit.version,at},token)
 assert.equal(plan.state,'scheduled')
 now=Date.parse(at)
 await tick()
 assert.equal((await api('schedules?id='+plan.id,undefined,token)).schedules[0].state,'published')
 const referred=await contact(link)
 const spring=await contact('/site/contact?utm_campaign=spring')
 now=midnight-1
 await app.db.prepare('ALTER TABLE pane_messages RENAME TO unavailable_messages').run()
 await send(delayed)
 await send({...spring,idempotency:delayed.idempotency})
 await send(referred)
 assert.deepEqual(counts((await helper()).totals),[1,null,1])
 now=midnight
 await send(spring)
 await open(bookings)
 await app.db.prepare('ALTER TABLE unavailable_messages RENAME TO pane_messages').run()
 await tick()
 await send(delayed)
 now+=60000
 await tick()
 const before=await helper()
 assert.deepEqual(counts(before.totals),[4,0,1])
 await mark(delayed,'booked')
 await mark(spring,'booked')
 const after=await helper()
 assert.deepEqual(after.totals,{visits:6,inquiries:4,rate:4/6,booked:2,untracked:1})
 assert.equal((await api('analytics')).goals[0].conversions,4)
 const entry=after.rows.find(row=>row.path==='services')
 assert.deepEqual([entry.campaign,entry.revisionId,...counts(entry)],['winter',first,3,1,1])
 assert.deepEqual(counts(entry.forms.find(form=>form.revisionId===first)),[2,1,1])
 assert.deepEqual(counts(entry.forms.find(form=>form.revisionId===second)),[1,0,0])
 assert.deepEqual(counts(after.rows.find(row=>row.campaign==='spring'&&row.revisionId===second)),[1,1,0])
 const dated=day=>helper([...current,'--breakdown','device','--from',day,'--to',day])
 const yesterday=await dated(day(midnight-1)),today=await dated(day(midnight))
 assert.deepEqual(counts(yesterday.totals),[3,1,1])
 assert.deepEqual(counts(today.totals),[1,1,0])
 assert.equal(today.totals.visits,0)
 assert.equal(yesterday.rows.find(row=>row.booked).device,'desktop')
 for(const form of [historic,delayed,referred,spring])assert.ok(!JSON.stringify(after).includes(form.idempotency))
 assert.doesNotMatch(JSON.stringify(after),/example\.test|Private query|Synthetic visitor|receipt|bucket|pane-from|idempotency|revenue/i)
 console.log('After recovery, four inquiries and four goal conversions. Winter A and spring B each moved from zero to one booked. One historical inquiry untracked.')
 const raw=await helper([])
 assert.deepEqual(raw.totals,{visits:6,inquiries:4,rate:4/6})
 if(bookings){
  // The .14 installation already holds linked, untracked and delayed receipts.
  const unchanged=async()=>{
   assert.deepEqual(await helper([]),raw)
   assert.deepEqual(await helper(),after)
   assert.deepEqual(await dated(day(midnight-1)),yesterday)
   assert.deepEqual(await dated(day(midnight)),today)
  }
  await migrate(app.db,name=>name==='0047_publisher_dates.sql')
  await open()
  await unchanged()
  // Aggregate reads must still work when both private tables are unavailable.
  await app.db.prepare('ALTER TABLE pane_booking_links RENAME TO unavailable_links').run()
  await app.db.prepare('ALTER TABLE pane_messages RENAME TO unavailable_messages').run()
  try{await unchanged()}finally{
   await app.db.prepare('ALTER TABLE unavailable_messages RENAME TO pane_messages').run()
   await app.db.prepare('ALTER TABLE unavailable_links RENAME TO pane_booking_links').run()
  }
  await mark(delayed,'closed')
  const closed=await helper()
  assert.deepEqual(counts(closed.totals),[4,1,1])
  await open(bookings)
  assert.deepEqual(await helper(),closed)
  await mark(delayed,'booked')
  await unchanged()
  await open()
  await unchanged()
  console.log('0.1.13 → .14 → .15 → retained .14 → .15 preserved rendered bookings and UTC device windows, including reads without private tables.')
 }
 const control=async verb=>api('publishers/'+verb,{generation:(await api('publishers')).generation})
 await control('stop')
 await helper(current,1,null)
 await open(previous)
 assert.equal((await api('publishers')).stopped,1)
 await helper([],1)
 await control('resume')
 assert.deepEqual(await helper([]),raw)
 await helper(current,1,null)
 await mark(delayed,'closed')
 await api('messages/erase',{id:spring.idempotency})
 const reversal=await contact('/site/contact?utm_campaign=spring')
 await send(reversal)
 now+=60000
 await tick()
 await mark(reversal,'booked')
 const rolledBack=await helper([])
 assert.equal(rolledBack.totals.inquiries,5)
 await open()
 assert.deepEqual(await helper([]),rolledBack)
 assert.deepEqual(counts((await helper()).totals),[5,0,3])
 await mark(referred,'booked')
 const final=await helper()
 assert.deepEqual(counts(final.totals),[5,1,3])
 const credited=final.rows.find(row=>row.booked)
 assert.deepEqual([credited.revisionId,credited.forms.find(form=>form.booked).revisionId],[first,second])
 assert.deepEqual(counts((await dated(day(midnight))).totals),[2,null,2])
 assert.equal((await api('analytics')).goals[0].conversions,5)
 await api('tokens/revoke',{id:report.id})
 await helper(current,1,null)
 console.log('Retained reversal and return passed. Five inquiries, one current booking, three untracked. Revocation refused the helper.')
}finally{
 await new Promise(resolve=>transport.close(resolve))
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
