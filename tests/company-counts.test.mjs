import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {runtime,settings,origin} from './runtime.mjs'

const details={name:'Fernhollow Drains',about:'Drain repairs around Tucson.',timeZone:'America/Phoenix',phone:'+1 520 555 0147',email:'office@fernhollow.example'}
const company=async(t,given,options={})=>{
 const app=await runtime({company:{...details,...given},...options});t.after(()=>app.mf.dispose())
 const signed=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Fernhollow owner'})})
 const cookie=signed.headers.get('set-cookie').split(';')[0]
 const page=async(path,headers={})=>(await app.request(path,{headers})).text()
 return {app,cookie,page,report:async query=>(await app.request('/api/pane/outcomes'+query,{headers:{Cookie:cookie}})).json()}
}

test('the company’s own browser and people who ask not to be counted stay out of visits and inquiries',async t=>{
 const {app,cookie,page,report}=await company(t,{visits:true},{now:Date.parse('2026-12-21T03:30:00Z')})
 const open=async headers=>{
  const proof=(await page('/site/contact',headers)).match(/name="pane-render" value="([^"]+)"/)[1]
  return {proof,visit:async sent=>assert.equal((await app.request('/site/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Pane-Render':proof,...sent},body:JSON.stringify({path:'contact'})})).status,204)}
 }
 const send=async(proof,headers)=>{
  const body=new FormData()
  for(const [key,value] of Object.entries({'cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update('contact').digest('hex'),'pane-render':proof,idempotency:crypto.randomUUID(),
   name:'Avery Synthetic',email:'avery@example.test',phone:'+1 520 555 0199',address:'8 Test Lane, Tucson',message:'The kitchen drain is slow.'}))body.set(key,value)
  assert.equal((await app.request('/site/contact',{method:'POST',headers:{Origin:origin,...headers},body})).status,303)
 }

 // The page asks for its tracker without a cookie, so the signed view alone has to keep the owner out.
 const owner=await open({Cookie:cookie});await owner.visit({});await send(owner.proof,{Cookie:cookie})
 const quiet=await open({'Sec-GPC':'1'});await quiet.visit({'Sec-GPC':'1'});await send(quiet.proof,{'Sec-GPC':'1'})
 const none=await report('?from=2026-12-21&to=2026-12-21')
 assert.deepEqual([none.totals.visits,none.totals.inquiries,none.coverage.status],[0,0,'unavailable'],'Nothing was recorded, which is not the same as nobody came')
 const inbox=await app.db.prepare('SELECT COUNT(*) AS n FROM pane_messages').first()
 assert.equal(inbox.n,2,'Their messages still reach the inbox')

 const customer=await open({});await customer.visit({});await send(customer.proof,{})
 const day=await report('?from=2026-12-21&to=2026-12-21')
 assert.deepEqual([day.totals.visits,day.totals.inquiries],[1,1])
 // 03:30 UTC on Monday is still Sunday evening in Tucson. The report says so instead of hiding it.
 assert.equal(day.window.timeZone,'UTC')
 assert.deepEqual(day.localWindow,{timeZone:'America/Phoenix',begins:'2026-12-20T17:00',ends:'2026-12-21T17:00'})
})

test('a company that visits its customers starts with a form that asks where, and no website links to itself',async t=>{
 const visiting=await company(t,{visits:true,website:origin})
 const contact=await visiting.page('/site/contact')
 for(const field of ['name','email','phone','address','message'])assert.match(contact,new RegExp(`name="${field}"[^>]*required`),field)
 assert.match(contact,/Please reply to me by email about this inquiry\./)
 assert.doesNotMatch(await visiting.page('/site/about'),/>Website<\/a>|Website: /)

 const other=await company(t,{website:'https://fernhollow.example',locale:'en-GB'})
 const plain=await other.page('/site/contact')
 assert.match(plain,/Please reply to me by email about this enquiry\./)
 assert.match(plain,/name="message"/);assert.doesNotMatch(plain,/name="(?:phone|address)"/)
 assert.match(await other.page('/site/about'),/href="https:\/\/fernhollow\.example\/">Website<\/a>/)
})
