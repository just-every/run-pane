import {createHash,createHmac} from 'node:crypto'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportBytes, exportData, migrate, productModule, restore, runtime, origin, settings, moveInSnapshot } from './runtime.mjs'
import { createOperatorAuth } from '../src/modules/operator-auth/index.mjs'
import { validateSmoke } from '@runeditrun/rer/internal/cli/smoke-declaration.mjs'
import { runSmokeSteps } from '@runeditrun/rer/internal/cli/smoke-steps.mjs'
import { buildFirstSite, safeHttpUrl } from '../src/pane/first-run-site.mjs'
let f,owner,admin,member,first,second,importJob,contactId,oldArchive,laterArchive
const fixture=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
const json=async (path,body,cookie=owner,headers={})=>f.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie??'',...headers},body:JSON.stringify(body),redirect:'manual'})
const data=async()=> (await f.request('/api/pane',{headers:{Cookie:owner}})).json()
before(async()=>{f=await runtime()})
after(async()=>{await f?.mf.dispose()})
test('native owner sign-in and role sessions protect direct handlers',async()=>{
 assert.equal((await f.request('/api/pane')).status,401)
 const r=await json('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Riverbend owner',returnTo:'/app'},'')
 assert.equal(r.status,303,await r.text());owner=r.headers.get('set-cookie').split(';')[0]
 assert.equal((await f.request('/auth/session',{headers:{Cookie:owner}})).status,200)
 const setup=await f.request('/setup',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes',redirect:'manual'});assert.equal(setup.status,303)
 let delivered
 const auth=createOperatorAuth({db:f.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async m=>{delivered=m;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 for(const role of ['admin','member']) {
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:owner}}),{email:role+'@example.test',displayName:'Riverbend '+role,role})
  const token=new URL(delivered.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const confirmed=await json('/auth/confirm',{token},'');assert.equal(confirmed.status,303,await confirmed.text())
  if(role==='admin')admin=confirmed.headers.get('set-cookie').split(';')[0];else member=confirmed.headers.get('set-cookie').split(';')[0]
  assert.equal((await json('/auth/confirm',{token},'')).status,400)
 }
 for(const cookie of [member]){
  for(const path of ['/api/pane/templates/start','/app/templates/start'])assert.equal((await json(path,{template:'restaurant-1',name:'synthetic-pane-1'},cookie)).status,403,'Read-only members cannot start a template')
  assert.equal((await f.request('/app/templates',{headers:{Cookie:cookie}})).status,403)
 }
 assert.equal((await f.request('/app/templates',{headers:{Cookie:admin}})).status,200,'Admins retain their existing draft preparation authority')
 assert.equal((await json('/api/pane/prepare',{site:fixture},member)).status,403)
 assert.equal((await json('/api/pane/review',{page:'home'},member)).status,403)
 assert.equal((await json('/api/pane/publish',{revision:'missing'},admin)).status,403)
 assert.equal((await json('/api/pane/prepare',{site:fixture},owner,{Origin:'https://elsewhere.invalid'})).status,403)
 assert.equal((await data()).revisions.length,0)
 for(const path of ['/site/contact','/site/visit']){
  assert.equal((await f.request(path,{method:'POST',headers:{Origin:'https://elsewhere.invalid'}})).status,403,'ACCESS-002: unpublished forms also refuse foreign origins')
 }
})
test('PRESENT-001: five pages preview with a draft banner and publish without product branding',async()=>{
 const r=await json('/api/pane/prepare',{site:fixture},admin);assert.equal(r.status,200,await r.clone().text());first=await r.json()
 assert.equal((await f.request('/preview/'+first.id+'/home',{redirect:'manual'})).status,303)
 assert.equal((await f.request('/preview/'+first.id+'/home',{headers:{Cookie:member}})).status,403)
 const preview=await f.request('/preview/'+first.id+'/home',{headers:{Cookie:admin}}),previewHtml=await preview.text();assert.match(previewHtml,new RegExp(fixture.name));assert.match(previewHtml,/class="preview-banner"/)
 assert.equal((await json('/api/pane/publish',{revision:first.id})).status,200)
 for(const page of fixture.pages){const p=await f.request(page.slug==='home'?'/site':'/site/'+page.slug);assert.equal(p.status,200);const html=await p.text();assert.ok(html.includes(page.title));assert.ok(html.includes(`<title>${fixture.name}</title>`));assert.doesNotMatch(html,/\bPane\b|\/brand\/|rel="(?:icon|apple-touch-icon|manifest)"|preview-banner/)}
 const d=await data();assert.equal(d.live.id,first.id);assert.equal(d.approvals[0].revision,first.id);assert.equal(d.approvals[0].actor,Object.keys(d.people).find(id=>d.people[id]==='Riverbend owner'),'Publication records the exact approving native owner')
})
test('private selected previews refuse visitors and members and keep ordinary and typed contact sending inert',async()=>{
 const origin='https://pane.example.test',outbound=[]
 const app=await runtime({bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-preview',MAIL_FROM:['synthetic-pane-preview','example.test'].join('@')},observeOutbound:request=>outbound.push(new URL(request.url).hostname),outboundService:async request=>{assert.equal(new URL(request.url).hostname,'api.sendgrid.com');return new Response(null,{status:202})}})
 const request=(path,options)=>app.request(origin+path,options)
 const post=(path,body,cookie='')=>request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const state=async cookie=>(await request('/api/pane',{headers:{Cookie:cookie}})).json()
 const stableHtml=html=>html.replace(/name="idempotency" value="[^"]*"/g,'name="idempotency"')
 try{
  const ownerCookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic preview owner'})).headers.get('set-cookie').split(';')[0]
  let invitation
  const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:false},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{invitation=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  const cookies={}
  for(const role of ['admin','member']){
   await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:ownerCookie}}),{email:['synthetic-pane-preview-'+role,'example.test'].join('@'),displayName:'Synthetic preview '+role,role})
   const token=new URL(invitation.text.match(/https?:\/\/[^\s]+/)[0]).searchParams.get('token')
   cookies[role]=(await post('/auth/confirm',{token})).headers.get('set-cookie').split(';')[0]
  }
  const source=structuredClone(fixture)
  source.forms=[{id:'synthetic-pane-preview',name:'Preview project request',submit:'Send project request',confirmation:'Request received.',fields:[
   {key:'name',type:'text',label:'Project name',help:'',placeholder:'',required:true},
   {key:'email',type:'email',label:'Reply address',help:'',placeholder:'',required:true},
   {key:'message',type:'text',label:'Project details',help:'',placeholder:'',required:true},
  ]}]
  source.pages.find(page=>page.slug==='about').formId=source.forms[0].id
  for(const page of source.pages.filter(page=>['about','contact'].includes(page.slug)))page.acknowledgment={subject:'Preview enquiry received',text:'We will review your request.',responseTime:'Two business days'}
  const prepared=await post('/api/pane/prepare',{site:source},ownerCookie);assert.equal(prepared.status,200,await prepared.clone().text());const selected=await prepared.json()
  assert.ok(selected.id)
  assert.equal(selected.hash,createHash('sha256').update(JSON.stringify(selected.site)).digest('hex'))
  assert.equal((await post('/api/pane/publish',{revision:selected.id},ownerCookie)).status,200)
  const livePages=await Promise.all(['about','contact'].map(async slug=>{
   const html=await(await request('/site/'+slug)).text();assert.match(html,/<fieldset>/);return stableHtml(html)
  }))
  const baseline=await state(ownerCookie),mailBefore=await app.db.prepare('SELECT COUNT(*) AS total FROM rer_mail_development_outbox').first(),requestsBefore=outbound.length
  for(const slug of ['about','contact']){
   const path='/preview/'+selected.id+'/'+slug
   const signedOut=await request(path),memberPage=await request(path,{headers:{Cookie:cookies.member}})
   assert.equal(signedOut.status,303);assert.equal(memberPage.status,403)
   for(const response of [signedOut,memberPage])assert.ok(!(await response.text()).includes(source.pages.find(page=>page.slug===slug).body),'Refusal contains no draft content')
   for(const cookie of [ownerCookie,cookies.admin]){
    const response=await request(path,{headers:{Cookie:cookie}}),html=await response.text()
    assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/private|no-store/);assert.match(response.headers.get('x-robots-tag'),/noindex/)
    assert.ok(html.includes(source.pages.find(page=>page.slug===slug).body));assert.match(html,/class="preview-banner"/)
    assert.match(html,/<fieldset disabled>[\s\S]*<button type="submit"/)
    assert.equal(html.includes('data-typed-form'),slug==='about')
    assert.doesNotMatch(html,/data-turnstile-key|pane-turnstile\.js|pane-forms\.js|pane-tracker\.js/)
   }
   // A direct submission to the private preview door is inert too.
   const response=await request(path,{method:'POST',headers:{Cookie:cookies.admin,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:crypto.randomUUID(),name:'Synthetic preview request',email:['synthetic-pane-preview','example.test'].join('@'),message:'Must remain unsent','cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update(slug).digest('hex')})})
   assert.equal(response.status,200)
  }
  assert.deepEqual(await state(ownerCookie),baseline,'Preview reads and attempted sends change no enquiries, approvals, visits or live state')
  assert.equal(outbound.length,requestsBefore,'No preview verification or notification request occurs')
  assert.deepEqual(await app.db.prepare('SELECT COUNT(*) AS total FROM rer_mail_development_outbox').first(),mailBefore)
  const changed=structuredClone(selected.site);changed.pages.find(page=>page.slug==='contact').body='Newer contact draft only.';changed.forms[0].name='Newer project request only.'
  const newer=await(await post('/api/pane/prepare',{site:changed,base:selected.id},ownerCookie)).json();assert.ok(newer.id);assert.notEqual(newer.id,selected.id)
  for(const slug of ['about','contact']){
   const html=await(await request('/preview/'+selected.id+'/'+slug,{headers:{Cookie:cookies.admin}})).text()
   assert.ok(html.includes(selected.site.pages.find(page=>page.slug===slug).body));assert.doesNotMatch(html,/Newer contact draft only|Newer project request only/)
  }
  const current=await state(ownerCookie);assert.deepEqual(current.revisions.find(row=>row.id===selected.id),selected);assert.deepEqual(current.live,baseline.live)
  assert.deepEqual(await Promise.all(['about','contact'].map(async slug=>stableHtml(await(await request('/site/'+slug)).text()))),livePages)
  // Positive control: the separately approved live forms still accept real native submissions.
  for(const slug of ['contact','about']){
   const response=await request('/site/'+slug,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:crypto.randomUUID(),name:'Synthetic live request',email:['synthetic-pane-preview','example.test'].join('@'),message:'A separately submitted live enquiry','cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update(slug).digest('hex')})})
   assert.equal(response.status,303,await response.text())
  }
  assert.equal((await state(ownerCookie)).messages.length,2)
  assert.equal(outbound.length,requestsBefore+4,'Only live submissions request verification and notifications')
  assert.equal(outbound.filter(host=>host==='api.sendgrid.com').length,2,'The live positive control exercises notification delivery')
  assert.ok((await state(ownerCookie)).messages.every(row=>row.acknowledgment_status==='accepted'),'Both live notification outcomes are retained')
  const operators=await(await request('/auth/operators',{headers:{Cookie:ownerCookie}})).json(),admin=operators.find(row=>row.role==='admin')
  assert.equal((await post('/api/pane/team/revoke',{operatorId:admin.id,confirm:'revoke-access'},ownerCookie)).status,200)
  for(const slug of ['contact','about']){
   const refused=await request('/preview/'+selected.id+'/'+slug,{headers:{Cookie:cookies.admin}})
   assert.equal(refused.status,303);assert.ok(!(await refused.text()).includes(selected.site.pages.find(row=>row.slug===slug).body),'A revoked session cannot reopen the private source')
  }
  assert.deepEqual((await state(ownerCookie)).live,baseline.live)
 }finally{await app.mf.dispose()}
})
test('ACCESS-002: mutations require the canonical origin; accepted contact is durable and visits respect privacy',async()=>{
 const before=await data(),foreign='https://elsewhere.invalid'
 for(const originHeader of [{},{Origin:foreign},{Origin:'null'}]){
  for(const prefix of ['/api/pane/','/app/'])for(const action of ['prepare','publish','rollback','review','page-request-review','page-publish','messages/erase','privacy/find','privacy/export','privacy/erase','ownership/transfer','team/revoke','policies/generate','import/dry-run','import/apply','import/undo']){
   const response=await f.request(prefix+action,{method:'POST',headers:{Cookie:owner,'Content-Type':'application/json',...originHeader},body:JSON.stringify({site:fixture,revision:first.id,id:crypto.randomUUID(),source:JSON.stringify(fixture)})})
   assert.equal(response.status,403,prefix+action)
  }
  assert.equal((await f.request('/site/contact',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',...originHeader},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:crypto.randomUUID(),name:'Avery',email:'avery@example.test',message:'A cross-origin enquiry'})})).status,403)
  assert.equal((await f.request('/site/visit',{method:'POST',headers:{'Content-Type':'application/json',...originHeader},body:JSON.stringify({path:'home'})})).status,403)
 }
 // A matching Origin on an alternate hostname must not redefine the installation.
 for(const headerOrigin of [foreign,origin]){
  assert.equal((await f.request(foreign+'/site/contact',{method:'POST',headers:{Origin:headerOrigin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:crypto.randomUUID(),name:'Avery',email:'avery@example.test',message:'An alternate-host enquiry'})})).status,403)
  assert.equal((await f.request(foreign+'/site/visit',{method:'POST',headers:{Origin:headerOrigin,'Content-Type':'application/json'},body:JSON.stringify({path:'home'})})).status,403)
 }
 assert.deepEqual(await data(),before,'Rejected mutations must not change revisions, approvals, imports, inbox or visits')
 contactId=crypto.randomUUID()
 const body=new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:contactId,name:'Avery <script>',email:'avery@example.test',message:'Can you cater our opening?',website:''})
 const send=()=>f.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body,redirect:'manual'})
 assert.equal((await send()).status,303);assert.equal((await send()).status,303)
 const d=await data();assert.equal(d.messages.length,1);assert.equal(d.messages[0].message,'Can you cater our opening?')
 const html=await (await f.request('/app/inquiries',{headers:{Cookie:owner}})).text();assert.ok(html.includes('Avery &lt;script&gt;'))
 assert.equal((await json('/site/visit',{path:'home'},'',{DNT:'1'})).status,204)
 assert.equal((await json('/site/visit',{path:'home'},'')).status,204)
 assert.equal((await data()).visits.find(v=>v.path==='home').count,1)
 oldArchive=await exportData(f.db)
})
test('later change and rollback restore the exact immutable site with recorded decisions',async()=>{
 const site=structuredClone(fixture);site.pages[0].body='Open late on Fridays. Freshly updated.'
 const original=structuredClone(first)
 second=await (await json('/api/pane/prepare',{site})).json()
 const changed=structuredClone(second)
 const retained=async()=>{const state=await data();for(const expected of [original,changed])assert.deepEqual(state.revisions.find(row=>row.id===expected.id),expected,'Later prepare, publication and rollback preserve each source snapshot and hash')}
 await retained()
 assert.equal((await json('/api/pane/publish',{revision:second.id})).status,200)
 await retained()
 assert.ok((await (await f.request('/site')).text()).includes('Open late on Fridays.'))
 assert.equal((await json('/api/pane/rollback',{revision:first.id})).status,200)
 await retained()
 assert.ok(!(await (await f.request('/site')).text()).includes('Open late on Fridays.'))
 assert.equal((await data()).approvals.filter(a=>a.action==='rollback').length,1)
 const never=await (await json('/api/pane/prepare',{site:{...fixture,name:'Riverbend never live'}})).json()
 await retained()
 const refused=await json('/api/pane/rollback',{revision:never.id});assert.equal(refused.status,400);assert.match((await refused.json()).error,/Approve and publish/)
 assert.equal((await data()).live.id,first.id)
})
test('the editor prepares one page over the revision it opened, and every screen opens',async()=>{
 const form=(path,body,cookie=admin)=>f.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',Cookie:cookie},body:new URLSearchParams(body),redirect:'manual'})
 const base=(await data()).draft
 const r=await form('/app/prepare',{idempotency:crypto.randomUUID(),base:base.id,slug:'hours','page.hours.title':'Hours and parking','page.hours.body':'Open daily from 7 AM.\r\n\r\nPark behind the building.'})
 assert.equal(r.status,303);assert.match(r.headers.get('location'),/^\/app\?page=hours&notice=/)
 const draft=(await data()).draft;assert.notEqual(draft.id,base.id);assert.equal(draft.site.name,base.site.name)
 assert.deepEqual(draft.site.pages.find(p=>p.slug==='hours'),{slug:'hours',title:'Hours and parking',body:'Open daily from 7 AM.\n\nPark behind the building.'})
 assert.deepEqual(draft.site.pages.filter(p=>p.slug!=='hours'),base.site.pages.filter(p=>p.slug!=='hours'))
 assert.equal((await form('/app/prepare',{idempotency:crypto.randomUUID(),base:base.id,slug:'hours','page.hours.title':'Hours','page.hours.body':''})).status,400)
 for(const path of ['/app','/app?page=hours','/app/sites','/app/inquiries','/app/moves']){const page=await f.request(path,{headers:{Cookie:member}});assert.equal(page.status,200,path);assert.match(await page.text(),/aria-current="page"/)}
 assert.equal((await f.request('/app/elsewhere',{headers:{Cookie:owner}})).status,404)
})
test('PAGE-006: autosave persists an immutable draft, rejects stale and simultaneous edits, and keeps publication separate',async()=>{
 const save=(base,body,cookie=admin,originHeader=origin)=>f.request('/app/autosave',{method:'POST',headers:{Origin:originHeader,'Content-Type':'application/x-www-form-urlencoded',Cookie:cookie??''},body:new URLSearchParams({base,slug:'services','page.services.body':body})})
 const before=await data(),base=before.draft,body='Repairs, refinishing and custom cabinets.'
 assert.equal((await save(base.id,body,'')).status,303)
 assert.equal((await save(base.id,body,member)).status,403)
 assert.equal((await save(base.id,body,admin,'https://elsewhere.invalid')).status,403)
 const result=await save(base.id,body);assert.equal(result.status,200);const draft=await result.json()
 assert.equal(draft.site.pages.find(p=>p.slug==='services').body,body)
 assert.deepEqual((await data()).live.site,before.live.site)
 assert.ok((await (await f.request('/app?page=services',{headers:{Cookie:admin}})).text()).includes(body),'Reopening the editor reads the saved draft')
 const stale=await save(base.id,'A conflicting edit');assert.equal(stale.status,409)
 assert.equal((await stale.json()).latest.site.pages.find(p=>p.slug==='services').body,body)
 assert.deepEqual((await data()).draft.site,draft.site)
 // Both requests saw the same base; exactly one compare-and-insert may succeed.
 const raced=await Promise.all([save(draft.id,'First concurrent draft'),save(draft.id,'Second concurrent draft',owner)])
 assert.deepEqual(raced.map(r=>r.status).sort(),[200,409])
 const winner=await raced.find(r=>r.status===200).json()
 assert.deepEqual((await data()).draft.site,winner.site)
 const merged=await save(winner.id,'First and second changes merged')
 assert.equal(merged.status,200)
 const after=await data()
 assert.equal(after.draft.site.pages.find(p=>p.slug==='services').body,'First and second changes merged')
 assert.deepEqual(after.revisions.find(r=>r.id===base.id).site,base.site,'Autosave never rewrites its base')
 assert.deepEqual(after.live.site,before.live.site)
})
test('move-in dry run requires reviewed fingerprint, applies inert draft and journals undo',async()=>{
 const source=JSON.stringify({...fixture,name:'Riverbend imported'})
 const before=await data(),custody=await moveInSnapshot(f.db)
 const plan=await json('/api/pane/import/dry-run',{source},admin);assert.equal(plan.status,200,await plan.clone().text());const p=await plan.json()
 assert.deepEqual(await moveInSnapshot(f.db),custody,'Dry run creates no native revision or import journal')
 assert.equal((await json('/api/pane/import/apply',{source,fingerprint:'wrong'},admin)).status,400)
 assert.deepEqual(await moveInSnapshot(f.db),custody,'Wrong fingerprint leaves content and custody unchanged')
 const applied=await json('/api/pane/import/apply',{source,fingerprint:p.fingerprint},admin);assert.equal(applied.status,200,await applied.clone().text());importJob=await applied.json();assert.equal(importJob.state,'completed')
 const imported=await data(),retained=await moveInSnapshot(f.db)
 assert.equal(imported.live.id,first.id);assert.equal(imported.draft.id,importJob.report.revision)
 const replay=await json('/api/pane/import/apply',{source,fingerprint:p.fingerprint},admin);assert.equal(replay.status,200);assert.equal((await replay.json()).id,importJob.id)
 assert.deepEqual((await data()).revisions,imported.revisions,'Reviewed replay creates no second revision')
 assert.equal((await json('/api/pane/import/undo',{job:importJob.id},member)).status,403)
 assert.deepEqual(await moveInSnapshot(f.db),retained,'Member refusal leaves the retained originals and journal unchanged')
 const undone=await json('/api/pane/import/undo',{job:importJob.id},admin);assert.equal(undone.status,200,await undone.clone().text());assert.equal((await undone.json()).state,'undone')
 assert.equal((await data()).draft.id,before.draft.id)
 assert.ok((await data()).imports.some(j=>j.id===importJob.id&&j.state==='undone'))
 const reversed=await moveInSnapshot(f.db)
 assert.deepEqual(reversed.ik_originals,retained.ik_originals,'Successful undo retains the exact source bytes')
 assert.ok(reversed.ik_batches.some(batch=>batch.job_id===importJob.id&&batch.action==='undo'),'Successful undo keeps its reversal journal')
 for(const mode of ['published','edited']){
  const source=JSON.stringify({...fixture,name:'synthetic-pane-'+mode})
  const plan=await (await json('/api/pane/import/dry-run',{source},admin)).json()
  const response=await json('/api/pane/import/apply',{source,fingerprint:plan.fingerprint},admin);assert.equal(response.status,200,await response.clone().text())
  const job=await response.json(),imported=(await data()).draft
  if(mode==='published')assert.equal((await json('/api/pane/publish',{revision:imported.id})).status,200)
  else {
   const save=await f.request('/app/autosave',{method:'POST',headers:{Origin:origin,Cookie:admin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:imported.id,slug:'home','page.home.body':'synthetic-pane-1 ordinary saved edit'})})
   assert.equal(save.status,200,await save.clone().text());assert.notEqual((await save.json()).id,imported.id)
  }
  const state=await data(),snapshot=await moveInSnapshot(f.db)
  assert.deepEqual(state.revisions.find(row=>row.id===imported.id),imported,'Publication and ordinary editing preserve the imported source revision and hash')
  const refused=await json('/api/pane/import/undo',{job:job.id},admin)
  assert.equal(refused.status,400,'Undo must refuse an import that is '+mode)
  assert.match((await refused.json()).error,mode==='published'?/published/:/newer draft/)
  const after=await data()
  for(const field of ['draft','live','revisions','approvals','imports'])assert.deepEqual(after[field],state[field],mode+' refusal preserves '+field)
  assert.deepEqual(await moveInSnapshot(f.db),snapshot,mode+' refusal preserves exact content, originals and every import journal')
  const report=await json('/api/pane/import/dry-run',{job:job.id},admin);assert.equal(report.status,200);assert.equal((await report.json()).report.phase,'applied')
  if(mode==='published'){
   assert.equal((await json('/api/pane/rollback',{revision:first.id})).status,200)
   assert.equal((await json('/api/pane/import/undo',{job:job.id},admin)).status,200,'An unchanged import becomes eligible after another revision is published')
  }
 }

})
test('owner erasure removes personal data and prevents submission replay',async()=>{
 assert.equal((await json('/api/pane/messages/erase',{id:contactId},admin)).status,403)
 assert.equal((await json('/api/pane/messages/erase',{id:contactId})).status,200)
 assert.equal((await data()).messages.length,0)
 await f.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:contactId,name:'Avery',email:'avery@example.test',message:'Replay'})})
 assert.equal((await data()).messages.length,0)
 laterArchive=await exportData(f.db)
})
test('archive transport restores data into empty D1 and rejects an erased older backup',async()=>{
 await (await import('../scripts/archive-transport-journey.mjs')).archiveTransportJourney()
 const destination=await runtime()
 try {
  const status=await restore(destination.db,laterArchive);assert.equal(status.phase,'complete')
  const live=await destination.db.prepare('SELECT r.site FROM pane_revisions r JOIN pane_state s ON s.live=r.id').first();assert.equal(JSON.parse(live.site).name,fixture.name)
  assert.equal((await destination.db.prepare('SELECT COUNT(*) AS n FROM pane_messages').first()).n,0)
  assert.ok((await destination.db.prepare('SELECT COUNT(*) AS n FROM ik_jobs').first()).n>0)
 }finally{await destination.mf.dispose()}
 const empty=await runtime()
 try{await assert.rejects(restore(empty.db,oldArchive,laterArchive),/erased_row|erasure_epoch/)}finally{await empty.mf.dispose()}
})
test('deactivated credentials lose access to direct product commands',async()=>{
 const operators=await (await f.request('/auth/operators',{headers:{Cookie:owner}})).json();const user=operators.find(o=>o.role==='admin')
 assert.equal((await json('/auth/operator/status',{operatorId:user.id,status:'inactive'})).status,200)
 assert.equal((await json('/api/pane/prepare',{site:fixture},admin)).status,401)
})

test('an approved form acknowledgment reaches the provider once with owner wording and durable independent status', async () => {
 const hosted = 'https://pane.example.test', deliveries = []
 let providerStatus = 202
 const app = await runtime({bindings: {AUTH_ORIGIN: hosted, AUTH_LOCAL: 'false', MAIL_PROVIDER: 'sendgrid', MAIL_API_KEY: 'synthetic-pane-1', MAIL_FROM: 'studio@example.test'}, outboundService: async request => {
  assert.equal(request.url, 'https://api.sendgrid.com/v3/mail/send')
  assert.equal(request.method, 'POST')
  deliveries.push(await request.json())
  return new Response(null, {status: providerStatus, headers: {'x-message-id': 'synthetic-pane-2'}})
 }})
 let cookie = ''
 const call = (path, body, extra = {}) => app.request(hosted + path, {method: 'POST', headers: {Cookie: cookie, Origin: hosted, 'Content-Type': 'application/json', ...extra}, body: JSON.stringify(body)})
 const dashboard = async () => (await app.request(hosted + '/api/pane', {headers: {Cookie: cookie}})).json()
 const submit = (id, email = 'avery@example.test') => app.request(hosted + '/site/contact', {method: 'POST', headers: {Origin: hosted, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency: id, name: 'Avery', email, message: 'Visitor text must stay in the inbox.'})})
 const prepare = async site => {const r = await call('/api/pane/prepare', {site}); assert.equal(r.status, 200); return r.json()}
 try {
  const signed = await call('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Acknowledgment owner'})
  assert.equal(signed.status, 303)
  cookie = signed.headers.get('set-cookie').split(';')[0]
  assert.equal((await app.request(hosted + '/setup', {method: 'POST', headers: {Cookie: cookie, Origin: hosted, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})).status, 303)
  const original = await prepare(fixture)
  await call('/api/pane/publish', {revision: original.id})
  const disabled = crypto.randomUUID()
  assert.equal((await submit(disabled)).status, 303)
  assert.equal(deliveries.length, 0)
  const site = structuredClone(fixture)
  const acknowledgment = {subject: 'Thank you from Cedar Street', text: 'We received your request and will review it with our workshop team.', responseTime: 'Within two business days'}
  site.pages.find(page => page.slug === 'contact').acknowledgment = acknowledgment
  const draft = await prepare(site)
  assert.equal((await submit(crypto.randomUUID())).status, 303)
  assert.equal(deliveries.length, 0, 'An unpublished acknowledgment never sends')
  await call('/api/pane/publish', {revision: draft.id})
  const id = crypto.randomUUID()
  const repeated = await Promise.all([submit(id), submit(id)])
  assert.deepEqual(repeated.map(response => response.status), [303, 303])
  assert.equal(deliveries.length, 1)
  assert.equal(deliveries[0].subject, acknowledgment.subject)
  assert.deepEqual(deliveries[0].personalizations[0].to, [{email: 'avery@example.test'}])
  assert.equal(deliveries[0].content.find(part => part.type === 'text/plain').value, acknowledgment.text + '\n\nExpected response time: ' + acknowledgment.responseTime)
  assert.doesNotMatch(JSON.stringify(deliveries[0]), /Visitor text must stay/)
  let stored = (await dashboard()).messages.filter(message => message.id === id)
  assert.equal(stored.length, 1)
  assert.equal(stored[0].acknowledgment_status, 'accepted')
  assert.equal(stored[0].acknowledgment_provider, 'sendgrid')
  assert.equal(stored[0].acknowledgment_provider_id, 'synthetic-pane-2')
  assert.equal((await submit(id, 'different@example.test')).status, 303)
  assert.equal(deliveries.length, 1, 'A replay cannot change the sender or send again')
  assert.equal((await dashboard()).messages.find(message => message.id === id).email, 'avery@example.test')
  for (const [status, expected] of [[400, 'failed'], [503, 'uncertain']]) {
   providerStatus = status
   const failed = crypto.randomUUID()
   assert.equal((await submit(failed)).status, 303)
   stored = (await dashboard()).messages.filter(message => message.id === failed)
   assert.equal(stored[0].acknowledgment_status, expected)
   assert.equal(stored[0].message, 'Visitor text must stay in the inbox.')
   const count = deliveries.length
   await submit(failed)
   assert.equal(deliveries.length, count, 'A failed or uncertain provider attempt is not automatically replayed')
  }
  const inbox = await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookie}})
  const html = await inbox.text()
  assert.match(html, /Accepted by provider/)
  assert.match(html, /uncertain/)
  assert.match(html, /failed/)
  const {generation, operators} = await (await app.request(hosted + '/api/pane/publishers', {headers: {Cookie: cookie}})).json()
  const {token} = await (await call('/api/pane/tokens/create', {name: 'Inbox', operatorId: operators[0].id, generation, scopes: ['inquiries:read']})).json()
  const {items} = await (await app.request(hosted + '/api/pane/inquiries', {headers: {Authorization: 'Bearer ' + token}})).json()
  assert.deepEqual(items.map(item => item.acknowledgment).sort(), ['accepted', 'failed', 'off', 'off', 'uncertain'], 'An agent can tell the owner who got the message')
  assert.equal((await call('/api/pane/messages/erase', {id})).status, 200)
  const count = deliveries.length
  await submit(id)
  assert.equal(deliveries.length, count)
  assert.equal((await dashboard()).messages.some(message => message.id === id), false)

  // The people the owner chose for this form each get the answers once, and can reply to the sender.
  providerStatus = 202
  const notice = async (recipients, form = 'native:contact') => call('/api/pane/form-notices', {form, recipients})
  assert.equal((await notice('not an address')).status, 400)
  assert.equal((await notice('joss@example.test', 'no-such-form')).status, 400)
  await prepare({...site, forms: [{id: 'quote', name: 'Quote', submit: 'Send', confirmation: 'Thanks.', fields: [{key: 'email', type: 'email', label: 'Email', help: '', placeholder: '', required: true}]}]})
  assert.equal((await notice('joss@example.test', 'quote')).status, 200, 'People can be chosen before the form is published')
  assert.equal((await notice('joss@example.test, meera@example.test')).status, 200)
  const told = crypto.randomUUID(), before = deliveries.length
  await Promise.all([submit(told), submit(told)])
  await submit(told)
  const mails = deliveries.slice(before).filter(mail => mail.personalizations[0].to[0].email !== 'avery@example.test')
  assert.deepEqual(mails.map(mail => mail.personalizations[0].to[0].email).sort(), ['joss@example.test', 'meera@example.test'])
  for (const mail of mails) {
   assert.deepEqual(mail.reply_to, {email: 'avery@example.test'})
   assert.match(mail.content.find(part => part.type === 'text/plain').value, /Visitor text must stay in the inbox\./)
  }
  const noticed = async key => (await dashboard()).messages.find(message => message.id === key).notice_status
  assert.equal(await noticed(told), 'accepted')
  providerStatus = 400
  const refused = crypto.randomUUID()
  assert.equal((await submit(refused)).status, 303, 'A refused email never costs the visitor or the inbox the message')
  assert.equal(await noticed(refused), 'pending', 'Nothing left, so Pane tries again later')
  assert.match(await (await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookie}})).text(), /Notice to the people chosen for this form refused by the mail service, Pane tries again/)
  providerStatus = 202
  assert.equal((await notice('')).status, 200)
  const quiet = crypto.randomUUID(), sent = deliveries.length
  await submit(quiet)
  assert.equal(await noticed(quiet), 'not_requested')
  assert.ok(deliveries.slice(sent).every(mail => mail.personalizations[0].to[0].email === 'avery@example.test'))
 } finally { await app.mf.dispose() }
 // Development exercises the same public door while the shared mail adapter suppresses sends.
 const localSite = structuredClone(fixture)
 localSite.pages.find(page => page.slug === 'contact').acknowledgment = {subject: 'Thanks', text: 'We have your message.', responseTime: 'Two days'}
 const localDraft = await (await json('/api/pane/prepare', {site: localSite})).json()
 await json('/api/pane/publish', {revision: localDraft.id})
 const localId = crypto.randomUUID()
 await f.request('/site/contact', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency: localId, name: 'Avery', email: 'avery@example.test', message: 'Local proof'})})
 assert.equal((await data()).messages.find(message => message.id === localId).acknowledgment_status, 'suppressed')
})

test('one visitor\'s burst of enquiries is refused without blocking other visitors, and retried enquiries are not charged again',async()=>{
 // Both intake doors: D1 directly, and the independent queue behind the published snapshot.
 for(const isolatedLive of [false,true]) {
  const app=await runtime({isolatedLive}),door=isolatedLive?' (queued intake)':' (direct intake)';let cookie
  const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const submit=(visitor,id=crypto.randomUUID())=>app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded','CF-Connecting-IP':visitor},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:id,name:'synthetic-pane-1',email:'synthetic-pane-1@example.test',message:'synthetic-pane-2'})})
  try {
   cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
   const draft=await (await call('/api/pane/prepare',{site:fixture})).json()
   assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
   // Addresses inside one IPv6 /64 are one visitor; 41 attempts exceed its limit even when a minute boundary splits them.
   const burst=[];for(let i=1;i<=41;i++)burst.push((await submit('2001:db8:1:2::'+i.toString(16))).status)
   assert.ok(burst.includes(429),'A burst from one visitor is refused'+door);assert.ok(burst.every(status=>status===303||status===429),door)
   for(const visitor of ['2001:db8:1:3::1','192.0.2.7'])assert.equal((await submit(visitor)).status,303,'Another visitor still reaches the inbox'+door)
   const retried=crypto.randomUUID()
   for(let i=0;i<21;i++)assert.equal((await submit('192.0.2.8',retried)).status,303,'A retried enquiry is answered again'+door)
   assert.equal((await submit('192.0.2.8')).status,303,'Retries do not spend the visitor\'s quota'+door)
   if(isolatedLive)assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:'* * * * *'})).outcome,'ok')
   const messages=(await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).messages
   assert.equal(messages.filter(message=>message.id===retried).length,1,door)
  } finally {await app.mf.dispose()}
 }
})

test('traffic groups real public visit events without retaining raw referrers or unapproved identifiers and excludes privacy opt-outs', async () => {
 const app = await runtime({cf: {country: 'US', regionCode: 'CO', city: 'Denver'}})
 let cookie = ''
 const post = (path, body) => app.request(path, {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
 const dashboard = async () => (await app.request('/api/pane', {headers: {Cookie: cookie}})).json()
 const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile'
 const desktop = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)'
 const visit = async (body, agent = desktop, headers = {}) => { const response = await app.request('/site/visit', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', 'User-Agent': agent, 'CF-Connecting-IP': '203.0.113.25', ...headers}, body: JSON.stringify({path: 'home', ...body})}); assert.equal(response.headers.get('set-cookie'), null, 'Public visit responses never set a cookie'); return response }
 const has = (traffic, dimension, label, count = 1) => assert.ok(traffic[dimension].some(row => row.label === label && row.count === count), `${dimension}: ${label} = ${count}`)
 try {
  cookie = (await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Traffic owner'})).headers.get('set-cookie').split(';')[0]
  await app.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})
  // Run the real upgrade against pre-attribution aggregates; merged channels
  // retain every count, without inventing domains or UTM attribution.
  await app.db.prepare('DROP TABLE pane_inquiry_outcomes').run()
  await app.db.prepare('DROP TABLE pane_rendered_visits').run()
  await app.db.prepare('DROP TABLE pane_visits').run()
  const legacy = (await readFile('migrations/core/0018_visit_dimensions.sql', 'utf8')).split('INSERT INTO')[0].replace('pane_visits_dimensions', 'pane_visits')
  await app.db.prepare(legacy).run()
  for (const [source, count] of [['Google', 2], ['Bing', 3], ['Facebook', 4], ['Instagram', 5]]) await app.db.prepare("INSERT INTO pane_visits(day,path,source,count) VALUES('2026-10-20','home',?,?)").bind(source, count).run()
  const migration = (await readFile('migrations/core/0020_visit_attribution.sql', 'utf8')).split(';').filter(sql => sql.trim())
  await app.db.batch(migration.map(sql => app.db.prepare(sql)))
  const historical = await dashboard()
  assert.deepEqual(historical.visits, [{path: 'home', count: 14}])
  assert.deepEqual(historical.traffic.source, [{label: 'Social', count: 9}, {label: 'Search', count: 5}])
  for (const dimension of ['referrer', 'medium', 'campaignSource']) assert.deepEqual(historical.traffic[dimension], [{label: '', count: 14}])
  const rendered=(await readFile('migrations/core/0041_rendered_outcomes.sql','utf8')).split(';').filter(sql=>sql.trim())
  await app.db.batch(rendered.map(sql=>app.db.prepare(sql)))
  const history=await (await app.request('/api/pane/outcomes',{headers:{Cookie:cookie}})).json()
  assert.equal(history.totals.visits,14)
  assert.ok(history.rows.every(row=>row.revisionId===null && row.pageId===null && row.campaign===null))
  await app.db.prepare('DELETE FROM pane_visits').run()
  const first = await (await post('/api/pane/prepare', {site: fixture})).json()
  await post('/api/pane/publish', {revision: first.id})
  const site = {...fixture, analyticsCampaigns: ['spring-open-house', 'summer-workshop']}
  const prepared = await (await post('/api/pane/prepare', {site})).json()
  await visit({campaign: 'spring-open-house', utm_source: 'spring-open-house'})
  assert.deepEqual((await dashboard()).traffic.campaign, [{label: 'Unapproved campaign tag', count: 1}], 'Draft labels cannot authorize retention')
  assert.deepEqual((await dashboard()).traffic.campaignSource, [{label: '', count: 1}], 'Draft source labels cannot authorize retention')
  await post('/api/pane/publish', {revision: prepared.id})
  const cases = [
   [{referrerHost: 'https://www.yelp.com:8443/biz/synthetic-pane-1?private=synthetic-pane-2', campaign: 'SPRING-OPEN-HOUSE'}, phone, 'Local and review', 'yelp.com'],
   [{path: 'about', referrerHost: 'https://chatgpt.com/c/synthetic-pane-3'}, desktop, 'AI assistants', 'chatgpt.com'],
   [{referrerHost: 'answers.perplexity.ai'}, desktop, 'AI assistants', 'perplexity.ai'],
   [{referrerHost: 'www.nextdoor.com'}, desktop, 'Local and review', 'nextdoor.com'],
   [{referrerHost: 'www.google.co.uk'}, desktop, 'Search', 'google.co.uk'],
   [{referrerHost: 'www.facebook.com', campaign: 'summer-workshop'}, desktop, 'Social', 'facebook.com'],
   [{referrerHost: 'https://mail.google.com/mail/u/0/#synthetic-pane-4'}, desktop, 'Email', 'google.com'],
   [{referrerHost: 'blog.mozilla.org'}, desktop, 'Other website', 'mozilla.org'],
   [{referrerHost: 'synthetic-pane-5.github.io'}, desktop, 'Other website', 'synthetic-pane-5.github.io'],
   [{utm_medium: 'EMAIL', utm_source: 'summer-WORKSHOP'}, desktop, 'Email', ''],
   [{utm_medium: 'cpc', utm_source: 'GOOGLE'}, desktop, 'Search', ''],
   // The names and hosts a company's own posts and newsletter arrive with.
   [{utm_source: 'bluesky', referrerHost: 'go.bsky.app'}, desktop, 'Social', 'bsky.app'],
   [{referrerHost: 't.co'}, desktop, 'Social', 't.co'],
   [{utm_medium: 'community', utm_source: 'mastodon'}, desktop, 'Social', ''],
   [{utm_source: 'mango'}, desktop, 'Email', ''],
   [{campaign: 'synthetic-pane-6', utm_source: 'synthetic-pane-7', utm_medium: 'synthetic-pane-8', utm_term: 'synthetic-pane-9', utm_content: 'synthetic-pane-10'}, desktop, 'Other website', ''],
   ...['social', 'display', 'referral', 'affiliate'].map(medium => [{utm_medium: medium}, desktop, medium === 'social' ? 'Social' : 'Other website', '']),
   [{}, desktop, 'Direct', ''],
   [{campaignTagged: true}, desktop, 'Direct', ''],
  ]
  for (const [body, agent, channel, domain] of cases) {
   assert.equal((await visit(body, agent)).status, 204)
   const row = (await app.db.prepare('SELECT * FROM pane_visits WHERE path=? AND source=? AND referrer=?').bind(body.path ?? 'home', channel, domain).all()).results
   assert.ok(row.length, JSON.stringify({channel, domain}))
  }
  for (const host of ['https://203.0.113.25/private', '192.168.1.1', '[::1]', 'http://[2001:db8::1]:8080/private', 'localhost', 'printer', 'router.local', 'workspace.internal', 'https://private.example/path', 'file:///etc/passwd', 'malformed host']) {
   assert.equal((await visit({referrerHost: host})).status, 204)
  }
  const data = await dashboard(), total = 1 + cases.length + 11
  assert.deepEqual(data.visits, [{path: 'about', count: 1}, {path: 'home', count: total - 1}])
  has(data.traffic, 'referrer', 'Unknown', 11)
  has(data.traffic, 'campaign', 'spring-open-house')
  has(data.traffic, 'campaign', 'summer-workshop')
  has(data.traffic, 'campaign', 'Unapproved campaign tag', 3)
  has(data.traffic, 'campaign', '', total - 5)
  for (const medium of ['email', 'paid search', 'social', 'display', 'referral', 'affiliate', 'other']) has(data.traffic, 'medium', medium)
  for (const name of ['summer-workshop', 'Google', 'Bluesky', 'Mastodon', 'Mango']) has(data.traffic, 'campaignSource', name)
  has(data.traffic, 'medium', 'community')
  has(data.traffic, 'device', 'phone'); has(data.traffic, 'device', 'desktop', total - 1)
  assert.deepEqual(data.traffic.location, [{label: 'US-CO', count: total}])
  assert.deepEqual(data.traffic.day, [{label: new Date().toISOString().slice(0, 10), count: total}])
  const tables = (await app.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.filter(({name}) => !name.startsWith('_cf_') && !name.startsWith('sqlite_'))
  const snapshot = async () => Promise.all(tables.map(async ({name}) => [name, (await app.db.prepare(`SELECT * FROM "${name}"`).all()).results]))
  const before = await snapshot()
  for (const privacy of [{'Sec-GPC': '1'}, {DNT: '1'}]) assert.equal((await visit({referrerHost: 'www.yelp.com', campaign: 'synthetic-pane-11'}, phone, privacy)).status, 204)
  assert.deepEqual(await snapshot(), before, 'GPC/DNT write zero rows to every application table, including rate limits')
  // Read the dashboard after the zero-write proof: API-001 logs this owner API call.
  assert.deepEqual(await dashboard(), data, 'Privacy opt-outs cause no counter write')
  assert.doesNotMatch(JSON.stringify(before), /synthetic-pane-(?:[1-4]|[6-9]|10)(?!\d)|203\.0\.113\.25|Mozilla|Denver|private\.example|www\.yelp|:8443|utm_term|utm_content/)
  const html = await (await app.request('/app/sites', {headers: {Cookie: cookie}})).text()
  for (const label of ['yelp.com', 'chatgpt.com', 'Local and review', 'AI assistants', 'Email', 'spring-open-house', 'Unapproved campaign tag', 'US-CO']) assert.ok(html.includes(label), label)
  assert.equal((await app.request('/api/pane')).status, 401)
 } finally { await app.mf.dispose() }
})

test('conversion goals count quote-form submissions and phone clicks by page, channel and campaign with a funnel, never for opt-outs or replays', async () => {
 const app = await runtime({cf: {country: 'US', regionCode: 'CO'}})
 let cookie = ''
 const post = (path, body, headers = {}) => app.request(path, {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)})
 const dashboard = async () => (await app.request('/api/pane', {headers: {Cookie: cookie}})).json()
 const visit = (body, headers = {}) => app.request('/site/visit', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', ...headers}, body: JSON.stringify({path: 'contact', ...body})})
 const tap = (body, headers = {}) => app.request('/site/visit/goal', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', ...headers}, body: JSON.stringify({path: 'home', goal: 'phone-calls', ...body})})
 const submit = (fields, headers = {}) => app.request('/site/contact', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', ...headers}, body: new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',name: 'Synthetic Pane', email: 'synthetic-pane@example.test', message: 'Quote please', website: '', ...fields}), redirect: 'manual'})
 const goal = (data, id) => data.goals.find(item => item.id === id)
 try {
  cookie = (await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Goal owner'})).headers.get('set-cookie').split(';')[0]
  await app.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})
  const site = structuredClone(fixture)
  site.analyticsCampaigns = ['spring-open-house']
  site.pages.find(page => page.slug === 'home').links = [{label: 'Call us', url: 'tel:+13035550100'}, {label: 'Email us', url: 'mailto:hello@example.test'}]
  for (const bad of [[{name: 'Quote', type: 'form', page: 'about'}], [{name: 'Quote', type: 'form'}], [{name: 'Calls', type: 'phone', page: 'nowhere'}], [{name: 'Calls', type: 'phone'}, {name: 'calls', type: 'email'}], [{name: 'Calls', type: 'phone', target: 'example.com'}], [{name: 'Visit', type: 'view'}]]) {
   assert.equal((await post('/api/pane/prepare', {site: {...site, goals: bad}})).status, 400, JSON.stringify(bad))
  }
  assert.equal((await post('/api/pane/prepare', {site: {...site, pages: site.pages.map(page => page.slug === 'about' ? {...page, links: [{label: 'Call', url: 'tel:javascript'}]} : page)}})).status, 400)
  site.goals = [{name: 'Quote request', type: 'form', page: 'contact'}, {name: 'Phone calls', type: 'phone'}, {name: 'Partner site', type: 'outbound', target: 'example.org'}]
  const prepared = await (await post('/api/pane/prepare', {site})).json()
  assert.deepEqual(prepared.site.goals.map(item => item.id), ['quote-request', 'phone-calls', 'partner-site'])
  await post('/api/pane/publish', {revision: prepared.id})
  const live = await (await app.request('/site')).text()
  assert.match(live, /data-goals="\[[^"]*phone-calls/)
  assert.doesNotMatch(live, /quote-request/, 'A page carries only the goals that can count on it')
  const contactPage = await (await app.request('/site/contact')).text()
  assert.match(contactPage, /name="attribution"/)
  assert.match(contactPage, /quote-request/)
  // Visits are the funnel's first step; three tagged contact views, one untagged and one opt-out.
  for (let index = 0; index < 3; index++) assert.equal((await visit({campaign: 'spring-open-house', utm_medium: 'email'})).status, 204)
  assert.equal((await visit({})).status, 204)
  assert.equal((await visit({campaign: 'spring-open-house'}, {'Sec-GPC': '1'})).status, 204)
  const attribution = JSON.stringify({campaign: 'spring-open-house', campaignTagged: true, utm_medium: 'email', utm_source: 'synthetic-pane-1', referrerHost: 'https://mail.google.com/mail/u/0/'})
  const first = crypto.randomUUID()
  for (const response of [await submit({idempotency: first, attribution}), await submit({idempotency: first, attribution})]) {
   assert.equal(response.status, 303)
   assert.equal(response.headers.get('set-cookie'), null, 'Goal counting sets no cookie')
  }
  assert.equal((await submit({idempotency: crypto.randomUUID(), attribution: JSON.stringify({campaign: 'synthetic-pane-2', campaignTagged: true})})).status, 303)
  assert.equal((await submit({idempotency: crypto.randomUUID(), attribution: '{broken'})).status, 303)
  assert.equal((await submit({idempotency: crypto.randomUUID(), website: 'synthetic-pane-3', attribution})).status, 403, 'Honeypot visits are explicitly refused')
  const private_ = await submit({idempotency: crypto.randomUUID(), attribution}, {'Sec-GPC': '1'})
  assert.equal(private_.status, 303)
  let data = await dashboard()
  assert.equal(data.messages.length, 4, 'Opt-out visitors still reach the inbox')
  const outcomes=await (await app.request('/api/pane/outcomes',{headers:{Cookie:cookie}})).json()
  assert.deepEqual(outcomes.totals,{visits:4,inquiries:3,rate:0.75},'Receipt retries, rejected forms and opt-outs add nothing')
  assert.ok(outcomes.rows.every(row=>row.revisionId===null && row.pageId===null),'Unsigned legacy calls cannot establish a render')
  assert.equal(outcomes.rows.find(row=>row.inquiries).campaign,null)
  let quote = goal(data, 'quote-request')
  assert.deepEqual([quote.visits, quote.conversions, quote.page], [4, 3, 'contact'])
  assert.equal(quote.rate, 0.75)
  assert.deepEqual(quote.byPage, [{label: 'contact', visits: 4, conversions: 3}])
  assert.deepEqual(quote.byCampaign.map(row => [row.label, row.visits, row.conversions]), [['spring-open-house', 3, 1], ['', 1, 1], ['Unapproved campaign tag', 0, 1]])
  assert.deepEqual(quote.bySource.find(row => row.label === 'Email'), {label: 'Email', visits: 3, conversions: 1})
  // Phone clicks come from any page, on the page view where they happen.
  const click = {campaign: 'spring-open-house', campaignTagged: true, referrerHost: 'www.yelp.com'}
  for (const body of [click, click, {path: 'about', ...click}]) {
   const response = await tap(body)
   assert.equal(response.status, 204)
   assert.equal(response.headers.get('set-cookie'), null)
  }
  assert.equal((await tap({campaign: 'synthetic-pane-4'}, {DNT: '1'})).status, 204)
  assert.equal((await tap({}, {'Sec-GPC': '1'})).status, 204)
  for (const bad of [{goal: 'quote-request'}, {goal: 'missing'}, {goal: 'partner-site', path: 'nowhere'}, {goal: ['phone-calls']}]) assert.equal((await tap(bad)).status, 400, JSON.stringify(bad))
  assert.equal((await app.request('/site/visit/goal', {method: 'POST', headers: {Origin: origin}, body: 'not json'})).status, 400)
  assert.equal((await app.request('/site/visit/goal', {method: 'POST', headers: {Origin: 'https://foreign.example'}, body: '{}'})).status, 403)
  data = await dashboard()
  const phone = goal(data, 'phone-calls')
  assert.deepEqual([phone.conversions, phone.visits], [3, 4])
  assert.deepEqual(phone.byCampaign.find(row => row.label === 'spring-open-house'), {label: 'spring-open-house', visits: 3, conversions: 3})
  assert.deepEqual(phone.bySource.find(row => row.label === 'Local and review'), {label: 'Local and review', visits: 0, conversions: 3})
  assert.deepEqual(phone.byPage.map(row => [row.label, row.conversions]).filter(([, count]) => count).sort(), [['about', 1], ['home', 2]])
  assert.equal(goal(data, 'partner-site').conversions, 0)
  assert.equal(goal(data, 'partner-site').rate, 0)
  const tables = (await app.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.filter(({name}) => !name.startsWith('_cf_') && !name.startsWith('sqlite_'))
  const snapshot = JSON.stringify(await Promise.all(tables.map(async ({name}) => name.startsWith('pane_goals') || name === 'pane_visits' ? (await app.db.prepare(`SELECT * FROM "${name}"`).all()).results : [])))
  assert.doesNotMatch(snapshot, /synthetic-pane|Quote please|example\.test|mail\.google|yelp\.com\/|u\/0/)
  const html = await (await app.request('/app/sites', {headers: {Cookie: cookie}})).text()
  for (const label of ['Conversion goals', 'Quote request', 'Phone calls', '75%', 'spring-open-house', 'Unapproved campaign tag', 'Funnel']) assert.ok(html.includes(label), label)
  assert.equal((await app.request('/api/pane')).status, 401)
  const quiet=await (await app.request('/site/contact?utm_campaign=spring-open-house',{headers:{DNT:'1'}})).text()
  assert.doesNotMatch(quiet,/pane-tracker|pane-from|spring-open-house/)
  const proof=html=>html.match(/name="pane-render" value="([^"]+)"/)[1]
  assert.equal((await submit({idempotency:crypto.randomUUID(),'pane-render':proof(quiet),attribution})).status,303)
  assert.equal((await submit({idempotency:crypto.randomUUID(),'pane-render':proof(contactPage)+'x',attribution,revisionId:prepared.id})).status,303)
  const later=await (await app.request('/api/pane/outcomes',{headers:{Cookie:cookie}})).json()
  assert.equal(later.totals.inquiries,4,'Only the unverified render adds an unattributed receipt, never the DNT render or phone clicks')
  assert.ok(later.rows.filter(row=>row.inquiries).every(row=>row.revisionId===null && row.campaign===null))
 } finally { await app.mf.dispose() }
})

test('published outbound goals and approved labels count across pages without leaking drafts or raw tags',async t=>{
 const {app,cookie,call,site,draft}=await formFixture()
 t.after(()=>app.mf.dispose())
 const owner=(path,body)=>call('/api/pane/'+path,body,cookie)
 const goals=Array.from({length:13},(_,i)=>({name:'Partner '+i,type:'outbound',target:'shop'+i+'.example.org',page:i%2?'home':'services'}))
 const labels=Array.from({length:33},(_,i)=>'Café Fair '+i)
 const prepare=(changes,base=draft.id)=>owner('prepare',{base,site:{...site,goals,analyticsCampaigns:labels,...changes}})
 for(const bad of [{...goals[0],name:'PARTNER-0'},{...goals[0],name:'More',target:'https://example.org/private'},
  {...goals[0],name:'More',page:'missing'},{name:'More',type:'form',page:'home'}])
  assert.equal((await prepare({goals:[...goals,bad]})).status,400)
 for(const bad of ['guest@example.test','Customer 1234567','Open\nHouse','https://example.org',null])
  assert.equal((await prepare({analyticsCampaigns:[...labels,bad]})).status,400)
 for(const page of site.pages)page.links=goals.filter(g=>g.page===page.slug).map(g=>({label:g.name,url:'https://'+g.target+'/'}))
 for(const bad of [{goals:'not a list'},{analyticsCampaigns:{}},{goals:null}])
  assert.equal((await prepare(bad)).status,400)
 const invalidLine=await owner('autosave',{base:draft.id,goals:'Partner | outbound | services | example.org | unexpected'})
 assert.equal(invalidLine.status,400)
 const saved=await (await prepare({analyticsCampaigns:[...labels,'  CAFE\u0301 FAIR 32 ']})).json()
 assert.deepEqual(saved.site.analyticsCampaigns,labels)
 const editor=await (await app.request('/app',{headers:{Cookie:cookie}})).text()
 for(const name of ['goals','analyticsCampaigns']){
  const field=editor.match(new RegExp('<textarea[^>]*name="'+name+'"[^>]*>'))[0]
  assert.doesNotMatch(field,/maxlength/)
 }
 const page=async(slug,tag,headers={})=>{
  const params=new URLSearchParams({utm_campaign:tag,utm_source:tag,utm_content:'discard-this'})
  const html=await (await app.request('/site/'+slug+'?'+params,{headers})).text()
  assert.doesNotMatch(html,/discard-this|unknown-text/)
  return html
 }
 const proof=html=>html.match(/data-render="([^"]+)"/)[1]
 const data=(html,key)=>JSON.parse(html.match(new RegExp('data-'+key+'="([^"]+)"'))[1].replaceAll('&quot;','"'))
 const event=async(path,html,goal,status=204,headers={})=>{
  const result=await app.request('/site/visit'+(goal?'/goal':''),{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Pane-Render':proof(html),...headers},
   body:JSON.stringify({path,goal,campaign:'unknown-text',utm_source:'unknown-text'})})
  assert.equal(result.status,status)
 }
 const before=await page('services',labels[32])
 assert.deepEqual(data(before,'campaigns'),[])
 assert.deepEqual(data(before,'goals'),[])
 assert.equal((await owner('publish',{revision:saved.id})).status,200)
 const {token}=await (await owner('tokens/create',{name:'Analytics',scopes:['analytics:read']})).json()
 const read=path=>app.request('/api/pane/'+path,{headers:{Authorization:'Bearer '+token}})
 const report=async()=> (await read('analytics')).json()
 assert.equal((await read('outcomes')).status,403)
 assert.equal((await read('inquiries')).status,403)
 for(const slug of ['home','services','about']){
  const html=await page(slug,labels[32])
  assert.deepEqual(data(html,'campaigns'),labels)
  assert.deepEqual(data(html,'goals'),saved.site.goals.filter(g=>g.page===slug).map(({page,...goal})=>goal))
  for(const goal of goals.filter(g=>g.page!==slug))assert.ok(!html.includes(goal.target))
 }
 for(let i=0;i<labels.length;i++){
  const slug=i%2?'home':'services',html=await page(slug,labels[i].toUpperCase().normalize('NFD'))
  await event(slug,html)
  if(i<13)await event(slug,html,'partner-'+i)
 }
 const last=await page('services',labels[32])
 await event('services',last,'partner-12')
 await event('services',last,'partner-11',400)
 await event('home',last,'partner-12',400)
 for(const headers of [{DNT:'1'},{'Sec-GPC':'1'}]){
  assert.doesNotMatch(await page('services',labels[32],headers),/pane-tracker|Café|data-goals/)
  await event('services',last,'partner-12',204,headers)
  await event('services',last,undefined,204,headers)
 }
 const full=await report()
 assert.deepEqual(full.goals.map(g=>[g.id,g.visits,g.conversions]),goals.map((g,i)=>['partner-'+i,i%2?16:17,i===12?2:1]))
 for(const dimension of ['campaign','campaignSource'])assert.deepEqual(full.traffic[dimension].map(r=>[r.label,r.count]).sort(),labels.map(label=>[label,1]).sort())
 assert.equal(full.goals[12].rate,2/17)
 assert.deepEqual(full.goals[12].byCampaign.find(r=>r.label===labels[32]),{label:labels[32],visits:1,conversions:1})
 assert.doesNotMatch(JSON.stringify(full),/example\.org|unknown-text|discard-this|Cedar Street|formId|receipt|email|target/)
 // Move the last goal and remove the last label. Its old hits stay on their original page.
 const changed=await (await prepare({goals:[...goals.slice(0,12),{...goals[12],page:'home'}],analyticsCampaigns:labels.slice(0,32)},saved.id)).json()
 assert.equal((await owner('publish',{revision:changed.id})).status,200)
 const removed=await page('home',labels[32])
 assert.ok(!removed.includes(labels[32]))
 await event('home',removed)
 await event('home',removed,'partner-12')
 await event('home',await page('home','unknown-text'))
 const corrected=await report()
 assert.deepEqual(corrected.goals[12].byPage,[{label:'home',visits:18,conversions:1}])
 assert.deepEqual(corrected.goals[12].byCampaign[0],{label:'Unapproved campaign tag',visits:2,conversions:1})
 assert.equal(corrected.traffic.campaign.find(r=>r.label===labels[32]).count,1)
 assert.deepEqual(corrected.traffic.campaignSource.find(r=>!r.label),{label:'',count:2})
 assert.doesNotMatch(JSON.stringify(corrected),/unknown-text|discard-this/)
 assert.equal((await owner('rollback',{revision:saved.id})).status,200)
 assert.deepEqual((await report()).goals[12],full.goals[12])
 assert.equal((await owner('publication-revoke',{revision:saved.id,confirm:'revoke-publication'})).status,200)
 assert.doesNotMatch(await page('services',labels[32]),/pane-tracker|Café|data-goals/)
 assert.deepEqual((await report()).goals,[])
 assert.equal((await owner('rollback',{revision:saved.id})).status,400)
})

test('connected Vane and Google Analytics 4 render only on live pages, widen the policy only for what is connected and stay absent for GPC and DNT visitors', async () => {
 const app = await runtime()
 let cookie = ''
 const post = (path, body) => app.request(path, {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
 const live = (headers = {}, path = '/site') => app.request(path, {headers})
 const policy = response => response.headers.get('content-security-policy')
 try {
  cookie = (await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Analytics owner'})).headers.get('set-cookie').split(';')[0]
  await app.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})
  for (const bad of [{vane: {origin: 'http://vane.example.test', site: 'site_1'}}, {vane: {origin: 'https://vane.example.test:8443', site: 'site_1'}}, {vane: {origin: 'https://vane.example.test/app', site: 'site_1'}}, {vane: {origin: 'https://192.168.1.1', site: 'site_1'}}, {vane: {origin: 'https://vane.example.test', site: 'bad id'}}, {vane: {origin: 'https://vane.example.test'}}, {ga4: 'UA-12345-1'}, {ga4: 'G-<script>'}, 'G-ABC123XYZ4']) {
   assert.equal((await post('/api/pane/prepare', {site: {...fixture, analytics: bad}})).status, 400, JSON.stringify(bad))
  }
  const prepared = await (await post('/api/pane/prepare', {site: {...fixture, analytics: {vane: {origin: 'https://vane.example.test/vane.js', site: 'synthetic-pane_1'}, ga4: 'g-synth12345'}}})).json()
  assert.deepEqual(prepared.site.analytics, {vane: {origin: 'https://vane.example.test', site: 'synthetic-pane_1'}, ga4: 'G-SYNTH12345'})
  const draft = (await app.request('/preview/' + prepared.id + '/home', {headers: {Cookie: cookie}})), draftHtml = await draft.text()
  assert.doesNotMatch(draftHtml + policy(draft), /vane\.example\.test|pane-analytics|G-SYNTH12345|googletagmanager/, 'Draft previews load no analytics')
  assert.doesNotMatch(await (await live()).text(), /vane\.example\.test|pane-analytics/, 'Nothing renders before publication')
  await post('/api/pane/publish', {revision: prepared.id})
  for (const path of ['/site', '/site/contact', '/site/about']) {
   const page = await live({}, path), html = await page.text()
   assert.match(html, /<script defer src="https:\/\/vane\.example\.test\/vane\.js" data-site="synthetic-pane_1"><\/script>/, path)
   assert.match(html, /<script src="\/pane-analytics\.js" data-ga4="G-SYNTH12345" defer><\/script>/, path)
   assert.match(html, /data-analytics-consent aria-label="Analytics choices" hidden>/, 'The choice starts hidden and nothing from Google is in the markup')
   assert.doesNotMatch(html, /googletagmanager|google-analytics/)
   assert.equal(policy(page).split('; ').find(part=>part.startsWith('script-src')),"script-src 'self' "+(path==='/site/contact'?'https://challenges.cloudflare.com ':'')+'https://vane.example.test https://www.googletagmanager.com')
   assert.equal(policy(page).split('; ').find(part=>part.startsWith('connect-src')),"connect-src 'self' "+(path==='/site/contact'?'https://challenges.cloudflare.com ':'')+'https://vane.example.test https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com')
   assert.match(policy(page), /img-src 'self' https:\/\/\*\.google-analytics\.com/)
   assert.equal(page.headers.get('set-cookie'), null)
  }
  for (const privacy of [{'Sec-GPC': '1'}, {DNT: '1'}]) {
   const page = await live(privacy), html = await page.text()
   assert.doesNotMatch(html + policy(page), /vane\.example\.test|pane-analytics|data-analytics|G-SYNTH12345|googletagmanager|google-analytics/, JSON.stringify(privacy))
   assert.match(policy(page), /script-src 'self'; connect-src 'self'; /)
  }
  const vaneOnly = await (await post('/api/pane/prepare', {site: {...fixture, analytics: {vane: {origin: 'https://vane.example.test', site: 'synthetic-pane_1'}}}})).json()
  await post('/api/pane/publish', {revision: vaneOnly.id})
  const only = await live(), onlyHtml = await only.text()
  assert.match(onlyHtml, /vane\.js/); assert.doesNotMatch(onlyHtml + policy(only), /data-analytics|data-ga4|googletagmanager|google-analytics/)
  const none = await (await post('/api/pane/prepare', {site: fixture})).json()
  await post('/api/pane/publish', {revision: none.id})
  const bare = await live(); assert.doesNotMatch(await bare.text() + policy(bare), /vane\.|pane-analytics|googletagmanager|google-analytics/, 'Disconnecting removes both')
 } finally { await app.mf.dispose() }
})

test('enquiries carry an owner, status and follow-up time; unanswered ones are reminded then escalated by business day and replied ones leave the queue', async () => {
 const hosted = 'https://pane.example.test', mails = []
 let mailStatus = 202
 const app = await runtime({bindings: {AUTH_ORIGIN: hosted, AUTH_LOCAL: 'false', MAIL_PROVIDER: 'sendgrid', MAIL_API_KEY: 'synthetic-pane-1', MAIL_FROM: 'studio@example.test'}, outboundService: async request => {
  mails.push(await request.json())
  return new Response(null, {status: mailStatus, headers: {'x-message-id': 'synthetic-pane-2'}})
 }})
 const cookies = {}
 const call = (path, body, who = 'owner') => app.request(hosted + path, {method: 'POST', headers: {Cookie: cookies[who] ?? '', Origin: hosted, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
 const state = async () => (await app.request(hosted + '/api/pane', {headers: {Cookie: cookies.owner}})).json()
 const tick = async time => assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime: new Date(time), cron: '* * * * *'})).outcome, 'ok')
 const submit = name => app.request(hosted + '/site/contact', {method: 'POST', headers: {Origin: hosted, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency: crypto.randomUUID(), name, email: 'synthetic-pane@example.test', message: 'Private visitor words for ' + name})})
 const find = async name => (await state()).messages.find(message => message.name === name)
 const memberId = async () => (await app.db.prepare("SELECT id FROM oa_operators WHERE role='member'").first()).id
 const recipients = () => mails.map(mail => mail.personalizations[0].to[0].email)
 try {
  cookies.owner = (await call('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Follow-up owner'}, '')).headers.get('set-cookie').split(';')[0]
  await app.request(hosted + '/setup', {method: 'POST', headers: {Cookie: cookies.owner, Origin: hosted, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})
  let delivered
  const auth = createOperatorAuth({db: app.db, config: {...settings, origin: hosted, local: false}, clientIp: () => '127.0.0.1', mailSender: {send: async mail => { delivered = mail; return {status: 'accepted', provider: 'test-network-edge', providerMessageId: 'synthetic-pane-3'} }}})
  for (const role of ['admin', 'member']) {
   await auth.invite(new Request(hosted + '/auth/invite', {method: 'POST', headers: {Host: new URL(hosted).host, Origin: hosted, Cookie: cookies.owner}}), {email: role + '@example.test', displayName: 'Follow-up ' + role, role})
   const token = new URL(delivered.text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')
   const confirmed = await call('/auth/confirm', {token}, '')
   assert.equal(confirmed.status, 303)
   cookies[role] = confirmed.headers.get('set-cookie').split(';')[0]
  }
  const site = {...structuredClone(fixture), automations: {timeZone: 'America/Denver', banners: []}}
  for (const days of [0, 11, 1.5, 'soon']) assert.equal((await call('/api/pane/prepare', {site: {...site, responseDays: days}})).status, 400, String(days))
  const prepared = await (await call('/api/pane/prepare', {site})).json()
  await call('/api/pane/publish', {revision: prepared.id})
  for (const name of ['Queue Alpha', 'Queue Bravo', 'Queue Charlie']) assert.equal((await submit(name)).status, 303)
  let data = await state()
  const people = Object.fromEntries(data.assignees.map(person => [person.role, person.id]))
  assert.deepEqual(data.replyWindow, {zone: 'America/Denver', days: 1})
  const [alpha, bravo, charlie] = await Promise.all(['Queue Alpha', 'Queue Bravo', 'Queue Charlie'].map(find))
  for (const message of [alpha, bravo, charlie]) {
   assert.equal(message.status, 'new')
   assert.ok(message.follow_up_at - Date.now() > 20 * 3_600_000 && message.follow_up_at - Date.now() < 4 * 86_400_000, 'One business day ahead')
   assert.ok(!['Sat', 'Sun'].includes(new Date(message.follow_up_at).toLocaleDateString('en-US', {timeZone: 'America/Denver', weekday: 'short'})), 'Follow-ups fall on weekdays')
  }
  // Roles: owners and admins manage enquiries and assign them to each other, never to a member.
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, status: 'closed'}, '')).status, 401)
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, status: 'closed'}, 'member')).status, 403)
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, assignee: await memberId()})).status, 400)
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, status: 'invented'})).status, 400)
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, assignee: 'nobody'})).status, 400)
  assert.equal((await call('/api/pane/messages/update', {id: 'missing', status: 'closed'})).status, 400)
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, assignee: people.admin}, 'admin')).status, 200)
  assert.equal((await call('/api/pane/messages/update', {id: charlie.id, assignee: people.owner})).status, 200)
  assert.equal((await call('/api/pane/messages/update', {id: charlie.id, status: 'replied'})).status, 200)
  const queue = html => html.slice(html.indexOf('id="queue-open"'), html.indexOf('id="queue-handled"'))
  let inbox = await (await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookies.owner}})).text()
  assert.ok(queue(inbox).includes('Queue Alpha') && queue(inbox).includes('Queue Bravo') && !queue(inbox).includes('Queue Charlie'), 'A replied enquiry leaves the queue')
  assert.match(inbox, /Owner Follow-up admin/)
  // The reminder goes to the assignee, or the site owner when unassigned, once.
  const due = alpha.follow_up_at
  await tick(due - 60_000)
  assert.equal(mails.length, 0, 'Nothing is sent before the window ends')
  await tick(due + 60_000); await tick(due + 60_000)
  assert.deepEqual(recipients().sort(), ['admin@example.test', 'owner@example.test'])
  assert.doesNotMatch(JSON.stringify(mails), /Private visitor words|synthetic-pane@example\.test/, 'Internal mail never carries the enquiry text or contact details')
  data = await state()
  assert.deepEqual([data.messages.find(m => m.id === alpha.id).reminder_to, data.messages.find(m => m.id === alpha.id).reminder_status], [people.admin, 'accepted'])
  assert.deepEqual([data.messages.find(m => m.id === bravo.id).reminder_to, data.messages.find(m => m.id === charlie.id).reminded_at], [people.owner, null])
  // The site owner hears of an unanswered assigned enquiry one business day after the reminder, once.
  await tick(due + 12 * 3_600_000); assert.equal(mails.length, 2)
  await tick(due + 4 * 86_400_000); await tick(due + 4 * 86_400_000)
  assert.deepEqual(recipients().sort(), ['admin@example.test', 'owner@example.test', 'owner@example.test'])
  data = await state()
  const escalated = data.messages.find(message => message.id === alpha.id)
  assert.deepEqual([escalated.escalated_to, escalated.escalation_status, data.messages.find(m => m.id === bravo.id).escalated_at], [people.owner, 'accepted', null])
  inbox = await (await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookies.owner}})).text()
  assert.match(inbox, /Reminder to Follow-up admin accepted by the mail service/); assert.match(inbox, /Escalated to Follow-up owner accepted by the mail service/); assert.match(inbox, /Overdue/)
  // Replying ends the chain and leaves the queue; reopening restarts the window.
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, status: 'replied'}, 'admin')).status, 200)
  assert.equal(queue(await (await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookies.owner}})).text()).includes('Queue Alpha'), false)
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, status: 'new'})).status, 200)
  const reopened = await find('Queue Alpha')
  assert.deepEqual([reopened.reminded_at, reopened.escalated_at], [null, null])
  assert.ok(reopened.follow_up_at > Date.now())
  assert.equal((await call('/api/pane/messages/update', {id: alpha.id, followUp: '2027-01-05T09:30'})).status, 200)
  assert.equal((await find('Queue Alpha')).follow_up_at, Date.parse('2027-01-05T16:30:00Z'), 'A follow-up time is read in the business zone')
  // Business-day arithmetic keeps the local clock across weekends and a daylight-saving change.
  for (const [name, created] of [['Friday', '2026-10-23T22:00:00.000Z'], ['Saturday', '2026-10-24T16:00:00.000Z'], ['Before the clocks change', '2026-10-30T22:00:00.000Z']]) {
   await app.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(), name, 'synthetic-pane@example.test', 'Older enquiry', created).run()
  }
  await tick('2026-10-24T00:00:00Z')
  for (const [name, expected] of [['Friday', '2026-10-26T22:00:00.000Z'], ['Saturday', '2026-10-26T16:00:00.000Z'], ['Before the clocks change', '2026-11-02T23:00:00.000Z']]) assert.equal(new Date((await find(name)).follow_up_at).toISOString(), expected, name)
  // A longer owner-chosen window applies to enquiries received after it is published.
  assert.equal((await call('/api/pane/prepare', {site: {...site, inquiryNotice: 'soon'}})).status, 400)
  const longer = await (await call('/api/pane/prepare', {site: {...site, responseDays: 3, inquiryNotice: true}})).json()
  await call('/api/pane/publish', {revision: longer.id})
  assert.equal((await state()).replyWindow.days, 3)
  const before = mails.length
  await submit('Queue Delta')
  const delta = await find('Queue Delta')
  assert.ok(delta.follow_up_at - Date.now() > 2.9 * 86_400_000)
  // A site that asks for it tells its owner the moment an enquiry arrives, once and without the visitor's words.
  assert.deepEqual([delta.notice_to, delta.notice_status, recipients().slice(before)], [people.owner, 'accepted', ['owner@example.test']])
  // One list decides for each message: the form's own, then the one for every other form, then what the site chose. Nobody is told twice.
  const choose = body => call('/api/pane/form-notices', body), told = async name => { const from = mails.length; await submit(name); return recipients().slice(from) }
  assert.equal((await choose({form: '*', who: 'people', recipients: 'desk@example.test, Desk@example.test, owner@example.test'})).status, 200)
  assert.deepEqual((await told('Queue List')).sort(), ['desk@example.test', 'owner@example.test'])
  assert.match(JSON.stringify(mails.at(-1)), /Private visitor words/)
  assert.equal((await choose({form: 'native:contact', who: 'nobody'})).status, 200)
  assert.deepEqual(await told('Queue Quiet'), [])
  assert.equal((await choose({form: 'native:contact', who: 'same'})).status, 200)
  assert.equal((await told('Queue Same')).length, 2)
  assert.equal((await choose({form: '*', who: 'owner'})).status, 200)
  assert.deepEqual(await told('Queue Owner'), ['owner@example.test'])
  assert.doesNotMatch(JSON.stringify(mails.at(-1)), /Private visitor words/)
  assert.equal((await choose({form: '*', who: 'same'})).status, 400)
  mails.splice(before + 1)
  const {token} = await (await call('/api/pane/tokens/create', {name: 'Reader', scopes: ['inquiries:read']})).json()
  const {reminders} = await (await app.request(hosted + '/api/pane/inquiries', {headers: {Authorization: 'Bearer ' + token}})).json()
  assert.deepEqual([reminders.email, reminders.onArrival], [true, true])
  // An agent reads the company's own number of days, not a usual one.
  assert.deepEqual([reminders.replyWindow.businessDays, reminders.replyWindow.companySet], [3, true])
  assert.match(reminders.replyWindow.note, /The company set 3 business days/); assert.match(reminders.note, /within 3 business days/)
  // A drafting key writes pages. It neither ends that email nor drops it by leaving it out.
  const drafting = await (await call('/api/pane/tokens/create', {name: 'Drafting', scopes: ['draft:write']})).json()
  const drafts = changes => app.request(hosted + '/api/pane/prepare', {method: 'POST', headers: {Origin: hosted, Authorization: 'Bearer ' + drafting.token, 'Content-Type': 'application/json'}, body: JSON.stringify({site: {...site, responseDays: 3, ...changes}})})
  assert.equal((await drafts({inquiryNotice: false})).status, 403)
  assert.equal((await drafts({})).status, 200)
  assert.equal((await state()).draft.site.inquiryNotice, true)
  assert.match(JSON.stringify(mails.at(-1)), /Queue Delta sent an enquiry/)
  assert.doesNotMatch(JSON.stringify(mails), /Private visitor words|synthetic-pane@example\.test/)
  assert.equal((await call('/api/pane/messages/erase', {id: alpha.id})).status, 200)
  assert.equal(await find('Queue Alpha'), undefined)
  // The mail service is down when an enquiry comes and still when its reminder is due. One window later the site owner hears of it after all, once.
  assert.equal((await choose({form: '*', who: 'people', recipients: 'desk@example.test'})).status, 200)
  mailStatus = 503
  await submit('Queue Echo')
  const echo = await find('Queue Echo'); assert.equal(echo.notice_status, 'uncertain')
  await tick(echo.follow_up_at + 60_000)
  assert.deepEqual([(await find('Queue Echo')).reminder_to, (await find('Queue Echo')).reminder_status], [people.owner, 'uncertain'])
  mailStatus = 202; const lost = mails.length
  await tick(echo.follow_up_at + 8 * 86_400_000); await tick(echo.follow_up_at + 8 * 86_400_000)
  const late = mails.slice(lost).filter(mail => /Queue Echo/.test(JSON.stringify(mail)))
  assert.deepEqual(late.map(mail => [mail.personalizations[0].to[0].email, mail.subject]), [['owner@example.test', 'Unanswered enquiry escalated']])
  assert.match(late[0].content[0].value, /may not have reached anybody/)
  // A plain refusal is known: nothing left. That email goes again later, until the mail service takes it, and then never more.
  mailStatus = 403; await submit('Queue Foxtrot')
  assert.equal((await find('Queue Foxtrot')).notice_status, 'pending')
  const refused = mails.length; mailStatus = 202
  await tick(Date.now()); assert.equal(mails.length, refused)
  await app.db.prepare("UPDATE pane_messages SET noticed_at=noticed_at-16*60000 WHERE name='Queue Foxtrot'").run()
  await tick(Date.now()); await tick(Date.now())
  assert.deepEqual([recipients().slice(refused), (await find('Queue Foxtrot')).notice_status], [['desk@example.test'], 'accepted'])
  // After an unclear answer it goes out once more, when the mail service has shown that it works again, and says so.
  mailStatus = 503; await submit('Queue Golf'); assert.equal((await find('Queue Golf')).notice_status, 'uncertain')
  const golf = () => mails.filter(mail => /Queue Golf/.test(mail.subject)), later = () => app.db.prepare("UPDATE pane_messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'-2 hours'),noticed_at=noticed_at-7200000 WHERE name='Queue Golf'").run()
  assert.match(await (await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookies.owner}})).text(), /did not clearly take the email about/)
  mailStatus = 202; await tick(Date.now()); assert.equal(golf().length, 1)
  await later(); await tick(Date.now()); await tick(Date.now())
  assert.deepEqual([golf().length, (await find('Queue Golf')).notice_status], [2, 'accepted']); assert.match(golf()[1].content[0].value, /Perhaps you know this one already/)
  // An outage longer than a day takes the email of a day later too. One last one follows when the mail service has taken another email.
  const india = () => mails.filter(mail => /Queue India/.test(mail.subject)), pass = hours => app.db.prepare("UPDATE pane_messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ',created_at,?1),noticed_at=noticed_at-?2 WHERE name='Queue India'").bind(`-${hours} hours`, hours * 3_600_000).run()
  mailStatus = 503; await submit('Queue India'); await pass(24); await tick(Date.now()); await tick(Date.now())
  assert.deepEqual([india().length, (await find('Queue India')).notice_status], [2, 'uncertain'])
  mailStatus = 202; await pass(2); await tick(Date.now()); await tick(Date.now())
  assert.deepEqual([india().length, (await find('Queue India')).notice_status], [3, 'accepted'])
  // In a quiet inbox a reminder that arrived shows as well that the mail service works again.
  // Every email above is put back behind this enquiry. For the reminders the clock ran ahead.
  await app.db.prepare('UPDATE pane_messages SET noticed_at=noticed_at-3*3600000,reminded_at=reminded_at-60*86400000,escalated_at=escalated_at-60*86400000').run()
  mailStatus = 503; await submit('Queue Juliet')
  const juliet = async () => [mails.filter(mail => /Queue Juliet/.test(mail.subject)).length, (await find('Queue Juliet')).notice_status]
  await app.db.prepare("UPDATE pane_messages SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'-2 hours'),noticed_at=noticed_at-7200000 WHERE name='Queue Juliet'").run()
  mailStatus = 202; await tick(Date.now()); assert.deepEqual(await juliet(), [1, 'uncertain'])
  await app.db.prepare("UPDATE pane_messages SET follow_up_at=? WHERE name='Queue Juliet'").bind(Date.now() - 1000).run(); await tick(Date.now()); await tick(Date.now())
  assert.deepEqual([await juliet(), (await find('Queue Juliet')).reminder_status], [[2, 'accepted'], 'accepted'])
  // A reminder that is due while the refused email still waits for another attempt says that perhaps nobody knows of the enquiry.
  mailStatus = 403; await submit('Queue Hotel'); mailStatus = 202
  const hotel = await find('Queue Hotel'); assert.equal(hotel.notice_status, 'pending')
  await app.db.prepare('UPDATE pane_messages SET follow_up_at=? WHERE id=?').bind(Date.now() - 1000, hotel.id).run(); await tick(Date.now())
  assert.match(mails.find(mail => mail.subject === 'Enquiry needs a reply' && /Queue Hotel/.test(JSON.stringify(mail))).content[0].value, /may not have reached anybody/)
  // Another attempt is promised only while one is ahead: not for an enquiry somebody dealt with, nor for one older than a day.
  const line = async () => (await (await app.request(hosted + '/app/inquiries', {headers: {Cookie: cookies.owner}})).text()).split('<li>Notice to').find(part => /refused by the mail service|could not be sent/.test(part)) ?? ''
  const read = async () => (await (await app.request(hosted + '/api/pane/inquiries?id=' + hotel.id, {headers: {Authorization: 'Bearer ' + token}})).json()).items[0].noticeStatus
  assert.match(await line(), /refused by the mail service, Pane tries again/); assert.equal(await read(), 'pending')
  await app.db.prepare("UPDATE pane_messages SET status='replied' WHERE id=?").bind(hotel.id).run()
  assert.match(await line(), /could not be sent/); assert.equal(await read(), 'failed')
  await app.db.prepare("UPDATE pane_messages SET status='new',created_at=strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'-25 hours') WHERE id=?").bind(hotel.id).run()
  assert.match(await line(), /could not be sent/); assert.equal(await read(), 'failed')
 } finally { await app.mf.dispose() }
})

test('published navigation keeps ordered dropdowns, links, CTA, footer and shared accessible social profiles with hidden pages excluded', async () => {
 const app = await runtime()
 let cookie
 const post = (path, body) => app.request(path, {method: 'POST', headers: {Origin: origin, Cookie: cookie ?? '', 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
 try {
  cookie = (await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Navigation owner'})).headers.get('set-cookie').split(';')[0]
  const site = structuredClone(fixture)
  site.pages.find(page => page.slug === 'about').hidden = true
  site.navigation = {main: [{label: 'Visit', children: [{label: 'Our hours', page: 'hours'}, {label: 'Hidden about', page: 'about'}]}, {label: 'Explore', children: [{label: 'Our services', page: 'services'}]}, {label: 'Journal', url: 'https://journal.example.test/'}, {label: 'Book', page: 'contact', cta: true}], footer: [{label: 'Get in touch', page: 'contact'}, {label: 'Hidden footer', page: 'about'}], details: '24 Cedar Street\nOpen Monday to Friday', headerSocials: true, footerSocials: true}
  site.socials = {instagram: 'https://www.instagram.com/cedarworkshop/', facebook: 'https://www.facebook.com/cedarworkshop/', yelp: 'https://www.yelp.com/biz/cedar-workshop', linkedin: 'https://www.linkedin.com/company/cedar/', x: 'https://x.com/cedar', youtube: 'https://www.youtube.com/@cedar', tiktok: 'https://www.tiktok.com/@cedar', google: 'https://maps.google.com/?cid=123'}
  const prepared = await post('/api/pane/prepare', {site}); assert.equal(prepared.status, 200)
  const draft = await prepared.json()
  assert.equal((await post('/api/pane/publish', {revision: draft.id})).status, 200)
  for (const path of ['/site', '/site/search?q=wood']) {
   const response = await app.request(path); assert.equal(response.status, 200)
   const html = await response.text(), header = html.match(/<header[\s\S]*?<\/header>/)[0], footer = html.match(/<footer[\s\S]*?<\/footer>/)[0]
   assert.ok(header.indexOf('Visit') < header.indexOf('Explore'))
   assert.match(header, /<summary>Visit/); assert.match(header, /<summary>Explore/)
   assert.match(header, /href="https:\/\/journal.example.test\/"/); assert.match(header, /class="public-menu-cta"/)
   assert.doesNotMatch(header + footer, /href="\/site\/about"|Hidden about|Hidden footer/)
   assert.match(footer, /24 Cedar Street/); assert.match(footer, /Get in touch/)
   for (const url of Object.values(site.socials)) for (const region of [header, footer]) assert.ok(region.includes(url.replace(/&/g, '&amp;')), url)
   for (const label of ['Instagram', 'Facebook', 'Yelp', 'LinkedIn', 'X', 'YouTube', 'TikTok', 'Google Business Profile']) for (const region of [header, footer]) assert.ok(region.includes(`aria-label="${label}"`), label)
  }
  assert.equal((await app.request('/site/about')).status, 200, 'Hiding from menus preserves the page URL')
  const changed = {...site, navigation: {...site.navigation, details: 'Unpublished footer'}}
  const next = await (await post('/api/pane/prepare', {site: changed})).json()
  assert.doesNotMatch(await (await app.request('/site')).text(), /Unpublished footer/)
  await post('/api/pane/publish', {revision: next.id})
  assert.match(await (await app.request('/site')).text(), /Unpublished footer/)
  await post('/api/pane/rollback', {revision: draft.id})
  assert.doesNotMatch(await (await app.request('/site')).text(), /Unpublished footer/)
  for (const invalid of [{...site, socials: {instagram: 'javascript:alert(1)'}}, {...site, navigation: {...site.navigation, main: [{label: 'Unsafe', url: 'data:text/html,unsafe'}]}}]) assert.equal((await post('/api/pane/prepare', {site: invalid})).status, 400)
 } finally {await app.mf.dispose()}
})

function restoreFields(html){
 const form=html.match(/<form [^>]*action="\/app\/content\/restore"[^>]*>(.*?)<\/form>/s)
 assert.ok(form,'The editor offers a restore for the reviewed copy')
 return new URLSearchParams([...form[1].matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(([,name,value])=>[name,value]))
}

async function postOrItemFixture(t,kind){
 const isPost=kind==='post',app=await runtime({isolatedLive:true})
 t.after(()=>app.mf.dispose())
 let writer='',owner=''
 const get=(path,cookie=writer)=>app.request(path,{headers:{Cookie:cookie}})
 const post=(path,body,cookie=writer,headers={})=>app.request(path,{method:'POST',headers:{Cookie:cookie,Origin:origin,
  'Content-Type':body instanceof URLSearchParams?'application/x-www-form-urlencoded':'application/json',...headers},
  body:body instanceof URLSearchParams?body:JSON.stringify(body)})
 const expect=async(pending,status=200)=>{const response=await pending;assert.equal(response.status,status);return response}
 const ok=async pending=>(await expect(pending)).json()
 const form=(path,fields,cookie)=>expect(post(path,new URLSearchParams(fields),cookie),303)
 const read=async path=>(await expect(get(path))).text()
 const state=async()=>{
  const {draft,live,revisions,approvals}=await ok(get('/api/pane',owner))
  const restores=(await ok(get('/api/pane/activity',owner))).filter(event=>event.action.startsWith('content.restore'))
  return {draft,live,revisions,approvals,restores}
 }
 const base=async()=>(await ok(get('/api/pane',owner))).draft.id
 owner=(await expect(post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Pottery owner'}),303)).headers.get('set-cookie').split(';')[0]
 await form('/setup',{confirm:'yes'},owner)
 let invitation
 const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{invitation=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:owner}}),{email:'wren@example.test',displayName:'Wren',role:'member'})
 const person=await app.db.prepare('SELECT id FROM oa_operators WHERE display_name=?').bind('Wren').first()
 const setRoles=roles=>ok(post('/api/pane/roles/set',{operatorId:person.id,roles},owner))
 await setRoles([isPost?'author':'editor'])
 writer=(await expect(post('/auth/confirm',{token:new URL(invitation.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')}),303)).headers.get('set-cookie').split(';')[0]

 return {isPost,app,writer,owner,get,post,expect,ok,form,read,state,base,person,setRoles}
}

for(const kind of ['post','item'])test(kind+' restore reviews a stale form without replacing a correction or publishing a draft',async t=>{
 const {isPost,writer,owner,get,post,expect,ok,form,read,state,base,person,setRoles}=await postOrItemFixture(t,kind)
 const item=body=>({id:'pair',slug:'pair',title:'Wheel offer',values:{details:{body},fee:0}})
 const liveText='Monday lessons.',chosen='Two seats <together> & clay.',corrected='Arrive at four.'
 const site={name:'Fern pottery',description:'An imaginary studio',pages:[{slug:'home',title:'Home',body:'Try the wheel.'}],
  blogs:[{id:'news',title:'News',prefix:'news',comments:false,pageSize:10}],
  collections:['offers','classes'].map(id=>({id,prefix:id,title:id,fields:[{id:'details',label:'Details',type:'richText'},{id:'fee',label:'Fee',type:'price'}],items:id==='offers'?[item(liveText)]:[]}))}
 const first=await ok(post('/api/pane/prepare',{site},owner))
 await ok(post('/api/pane/publish',{revision:first.id},owner))
 const saveItem=async(collection,body,cookie)=>form('/app/collections/items/save',{base:await base(),collection,...item(body),values:JSON.stringify(item(body).values)},cookie)
 const savePost=async(body,cookie,id,slug='pair')=>form('/app/posts/save',{base:await base(),blog:'news',...(id?{id}:{}),slug,title:'Wheel offer',body,byline:'Fern staff',authorSlug:'fern'},cookie)
 let target={kind,collection:'offers',id:'pair'}
 if(isPost){
  await savePost(liveText,writer)
  const id=(await ok(get('/api/pane/posts'))).posts[0].id
  const submitted=await ok(post('/api/pane/posts/submit',{base:await base(),id}))
  await ok(post('/api/pane/posts/publish',{base:submitted.base,id,review:submitted.posts[0].review},owner))
  target={kind,id}
 }
 const publicView=async()=>(await expect(get(isPost?'/site/news/pair':'/site/offers/pair',''))).text()
 const live=await publicView()
 assert.ok(live.includes(liveText))
 await savePost('Other private post',owner,undefined,'staff')
 const foreign=(await state()).draft.site.posts.find(row=>row.content.slug==='staff')
 const edit=(body,cookie)=>isPost?savePost(body,cookie,target.id):saveItem('offers',body,cookie)
 await edit(chosen,writer)
 const source=await base(),history='/app/content/history?'+new URLSearchParams(target)+'&revision='+source
 const stale=restoreFields(await read(history)),path='/app/content/restore'
 const conflict=async fields=>{
  const response=await expect(post(path,fields),409)
  assert.match(response.headers.get('content-type'),/text\/html/)
  assert.match(response.headers.get('cache-control'),/no-store/)
  const html=await response.text()
  assert.match(html,isPost?/Post not restored/:/Collection item not restored/)
  assert.match(html,/Nothing was saved or published/)
  assert.doesNotMatch(html,/Other private post|Other collection|<together>|\/app\/publish|\/preview\//)
  return html
 }
 // A save of another item with the same ID groups the chosen text under a newer revision.
 await saveItem('classes','Other collection',owner)
 await edit(corrected,owner)
 const active=await state(),comparison=await conflict(stale)
 assert.match(comparison,/Current draft.*Arrive at four\..*Version you chose in History.*Two seats &lt;together&gt; &amp; clay\./s)
 assert.doesNotMatch(comparison,/<form/)
 const historyLink=html=>html.match(/href="([^"]+)">Review this version in History/)[1].replaceAll('&amp;','&')
 const link=historyLink(comparison)
 const reviewed=restoreFields(await read(link))
 assert.equal(reviewed.get('revision'),source)
 assert.equal(reviewed.get('base'),active.draft.id)
 const unavailable=await conflict(new URLSearchParams({...target,base:source,revision:'missing'}))
 assert.match(unavailable,/version you chose is no longer available/)
 assert.doesNotMatch(unavailable,/<form|Review this version in History|Two seats/)
 assert.deepEqual(await state(),active)
 assert.equal(await publicView(),live)

 await form('/app/content/delete',{...target,base:active.draft.id})
 const trash='/app/content/trash?kind='+kind+(isPost?'':'&collection=offers')
 const atDeletion=restoreFields(await read(trash)),earlier=restoreFields(await read(link))
 await saveItem('classes','Other collection correction',owner)
 const latest=await state(),visible=isPost?await ok(get('/api/pane/posts')):(await ok(get('/api/pane'))).draft
 for(const [route,body,headers] of [['/api/pane/content/restore',Object.fromEntries(earlier)],['/api/pane/content/restore',earlier],[path,Object.fromEntries(earlier)],[path,earlier,{Accept:'application/json'}]]){
  const response=await expect(post(route,body,writer,headers),409)
  assert.deepEqual(await response.json(),{error:'Another editor saved a newer draft. Compare their changes before saving yours.',latest:visible})
 }
 await expect(post(path,earlier,''),303)
 await expect(post(path,earlier,writer,{Origin:'https://elsewhere.invalid'}),403)
 await expect(post(path,new URLSearchParams({kind:'post',id:foreign.id,base:source})),403)
 const deleted=await conflict(atDeletion),selected=await conflict(earlier)
 assert.match(deleted,/Text saved at deletion.*Arrive at four\./s)
 assert.match(selected,/Version you chose in History.*Two seats &lt;together&gt; &amp; clay\./s)
 assert.doesNotMatch(selected,/Arrive at four/)
 assert.equal(restoreFields(await read(historyLink(selected))).get('revision'),source)
 if(!isPost)assert.match(selected,/Details: Two seats.*Fee: 0/s)
 assert.equal(restoreFields(deleted).has('revision'),false)
 const retry=restoreFields(selected)
 for(const [name,value] of Object.entries({...target,base:latest.draft.id,revision:source}))assert.equal(retry.get(name),value)
 const missing=new URLSearchParams(earlier)
 missing.set('revision',earlier.get('base'))
 assert.doesNotMatch(await conflict(missing),/<form|Two seats|Arrive at four/)
 assert.deepEqual(await state(),latest)
 assert.equal(await publicView(),live)

 // A second save during the review must interrupt the new form too.
 await saveItem('classes','Other collection final correction',owner)
 const second=await state(),again=restoreFields(await conflict(retry))
 assert.equal(again.get('revision'),source)
 assert.equal(again.get('base'),second.draft.id)
 assert.deepEqual(await state(),second)
 await expect(post(path,again),303)
 const saved=await state()
 assert.deepEqual(saved.revisions.slice(1),second.revisions)
 assert.deepEqual(saved.live,second.live)
 assert.deepEqual(saved.approvals,second.approvals)
 assert.deepEqual(saved.draft.site.collections.find(row=>row.id==='classes'),second.draft.site.collections.find(row=>row.id==='classes'))
 assert.deepEqual(saved.draft.site.posts.find(row=>row.id===foreign.id),foreign)
 if(isPost){
  const restored=saved.draft.site.posts.find(row=>row.id===target.id)
  assert.equal(restored.content.body,chosen)
  assert.equal(restored.author,person.id)
  assert.equal(restored.state,'draft')
  assert.equal(restored.review,undefined)
 }else assert.deepEqual(saved.draft.site.collections.find(row=>row.id==='offers').items,[item(chosen)])
 assert.deepEqual(saved.restores.map(event=>[event.actor,event.action,JSON.parse(event.details).sourceRevision]),[['Wren','content.restore-version',source]])
 assert.equal(await publicView(),live)
 // A tab left on Trash still identifies the deleted text, even after another version came back.
 const back=await conflict(atDeletion)
 assert.doesNotMatch(back,/<form/,'Already restored')
 assert.match(back,/Current draft.*Two seats &lt;together&gt; &amp; clay\..*Text saved at deletion.*Arrive at four\./s)
 assert.equal(restoreFields(await read(historyLink(back))).get('revision'),active.draft.id)
 assert.deepEqual(await state(),saved)
 await form('/app/content/delete',{...target,base:saved.draft.id})
 assert.doesNotMatch(await conflict(earlier),/<form|Two seats|Arrive at four/,'Another deletion is a different choice')
 assert.doesNotMatch(await conflict(atDeletion),/<form|Two seats|Arrive at four/)

 // An explicit Trash restore must still use the deletion, not a History restore.
 const fresh=restoreFields(await read(trash))
 await saveItem('classes','Later class time',owner)
 const before=await state(),check=await conflict(fresh),restore=restoreFields(check)
 assert.match(check,/Text saved at deletion.*Two seats &lt;together&gt; &amp; clay\./s)
 assert.equal(restore.has('revision'),false)
 assert.equal(restore.get('base'),before.draft.id)
 assert.deepEqual(await state(),before)
 const result=await expect(post(path,restore),303)
 assert.match(decodeURIComponent(result.headers.get('location')),isPost?/Submit a restored post/:/Collection item restored as a draft/)
 const after=await state()
 assert.deepEqual(after.revisions.slice(1),before.revisions)
 assert.deepEqual(after.draft.site.collections.find(row=>row.id==='classes'),before.draft.site.collections.find(row=>row.id==='classes'))
 assert.deepEqual(after.approvals,before.approvals)
 assert.deepEqual(after.live,before.live)
 assert.equal(JSON.parse(after.restores.find(event=>event.action==='content.restore').details).sourceRevision,saved.draft.id)
 assert.equal(await publicView(),live)
 await setRoles([])
 await expect(post(path,earlier),403)
})

for(const kind of ['post','item'])test(kind+' history compares picture-only edits and whole restores before a separate publication',async t=>{
 const {isPost,app,owner,writer,get,post,expect,ok,read,state,base}=await postOrItemFixture(t,kind)
 // Different one-pixel PNGs with exactly the same dimensions and description.
 const red='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM46asHAAMnAUXg4l2cAAAAAElFTkSuQmCC'
 const blue='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPgSpkHAAGIAQ1UKfHdAAAAAElFTkSuQmCC'
 const original='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQbo8GAAG+AP4LrS8wAAAAAElFTkSuQmCC'
 const picture=src=>({src,width:1,height:1,alt:'Glaze <swatch> & clay',decorative:false,original})
 const title='Saturday offer',slug='pair',body='Two seats and clay.'
 const fields=[{id:'words',label:'Details',type:'richText'},{id:'fee',label:'Fee',type:'price'},
  {id:'photo',label:'Glaze & finish',type:'image'},{id:'extra',label:'Detail shot',type:'image'}]
 const site={name:'Fern pottery',description:'An imaginary studio',pages:[{slug:'home',title:'Home',body:'Try the wheel.'}],
  blogs:[{id:'news',title:'News',prefix:'news',comments:false,pageSize:10}],
  collections:['offers','classes'].map(id=>({id,prefix:id,title:id,fields,items:id==='offers'?[]:[
   {id:slug,slug,title:'Other collection',values:{photo:{...picture(original),alt:'Unrelated picture'}}}]}))}
 const first=await ok(post('/api/pane/prepare',{site},owner))
 await ok(post('/api/pane/publish',{revision:first.id},owner))
 const earlier={excerpt:'Clay <included>',byline:'Lida & Jo',categories:['Wheelwork'],tags:['Winter']}
 const later={excerpt:'Bring gloves',byline:'Niko',categories:['Couples'],tags:['Spring']}
 let id=isPost?undefined:slug
 const save=async(src,meta,who,{inline,upload=original}={})=>{
  const photo={...picture(src),original:upload}
  const sections=inline?[{id:'body',kind:'text',blocks:[{id:'copy',kind:'text',text:body},
   {id:'mark',kind:'image',text:'',image:{...picture(inline),alt:'',decorative:true}}]}]:undefined
  const common={base:await base(),id}
  if(isPost){
   const saved=await ok(post('/api/pane/posts/save',{...common,...meta,blog:'news',authorSlug:'fern',content:{title,slug,body,sections},featuredImage:photo},who))
   id=saved.posts.find(row=>row.content.slug===slug).id
  }else await ok(post('/api/pane/collections/items/save',{...common,collection:'offers',slug,title,
   values:{words:{body,sections},fee:inline?16:0,photo,...(inline?{extra:{...picture(blue),alt:''}}:{})}},who))
  return base()
 }
 const source=await save(red,earlier,writer)
 const target=isPost?{kind,id}:{kind,id,collection:'offers'},query=new URLSearchParams({...target,revision:source})
 const history='/app/content/history?'+query,path='/app/content/restore'
 const stale=restoreFields(await read(history))
 const correction=await save(blue,earlier,owner)
 const before=await state()
 const compare=html=>{
  assert.ok(html.includes('src="'+blue+'"')&&html.includes('src="'+red+'"'),'The editor shows both same-size pictures with matching descriptions')
  assert.match(html,/Restoring replaces the whole/)
  assert.match(html,/Current draft.*Version you chose in History/s)
  assert.match(html,/Glaze &lt;swatch&gt; &amp; clay/)
  assert.doesNotMatch(html,/Unrelated picture|Other collection|<swatch>|<included>/)
  assert.ok(!html.includes(original),'No original upload or sibling picture')
  const [current,chosen]=html.split('Version you chose in History')
  assert.ok(current.includes('src="'+blue+'"')&&!current.includes(red))
  assert.ok(chosen.includes('src="'+red+'"'))
  assert.match(chosen,/Different picture/)
  assert.match(html,/This comparison leaves out.*original image files.*Restoring replaces these details too/s)
 }
 const unavailable=await read(history.replace(source,'missing'))
 assert.match(unavailable,/This version is not available/)
 assert.doesNotMatch(unavailable,/data:image|Restore this version|Current draft/)
 const view=await read(history)
 compare(view)
 assert.match(view,isPost?/<li>Featured image<\/li>/:/<li>Glaze &amp; finish<\/li>/)
 assert.match(view,isPost?/Open current post \(new tab\)/:/Open current item \(new tab\)/)
 const open=view.match(/href="([^"]+)" target="_blank" rel="noopener">Open current/)[1].replaceAll('&amp;','&')
 assert.equal(open,isPost?'/app/posts?id='+id:'/app/collections?collection=offers&item=pair')
 await read(open)
 const list=await ok(get('/api/pane/content/history?'+query))
 assert.deepEqual(list.rows.map(row=>row.revision),[correction,source])
 assert.doesNotMatch(JSON.stringify(list),/data:image|byline|Glaze|preview|selected/,'The JSON history remains a text list')
 const conflict=async form=>{
  const refusal=await expect(post(path,form),409),html=await refusal.text()
  compare(html)
  assert.doesNotMatch(html,/<form/)
  return read(html.match(/href="([^"]+)">Review this version in History/)[1].replaceAll('&amp;','&'))
 }
 const review=await conflict(stale)
 compare(review)
 assert.equal(restoreFields(review).get('base'),correction)
 assert.deepEqual(await state(),before,'Reading, keeping the draft and a refused restore save nothing')

 // The just-reviewed form must also refuse a new correction to the same record.
 const final=await save(blue,later,owner,{inline:blue}),latest=await state()
 const reviewed=await conflict(restoreFields(review))
 compare(reviewed)
 assert.match(reviewed,/Decorative image/)
 assert.match(reviewed,/layout, text formatting, links/)
 if(isPost){
  assert.match(reviewed,/Bring gloves.*Niko.*Couples.*Spring.*Clay &lt;included&gt;.*Lida &amp; Jo.*Wheelwork.*Winter/s)
  assert.match(reviewed,/Excerpt.*Public byline.*Categories.*Tags.*Featured image/s)
 }else{
  assert.match(reviewed,/Fee: 16.*Fee: 0/s)
  assert.match(reviewed,/Detail shot \(cleared\).*Current draft.*Detail shot.*No alternative text.*Version you chose in History.*Detail shot.*No image/s)
 }
 const chosen=restoreFields(reviewed)
 assert.equal(chosen.get('base'),final)
 assert.equal(chosen.get('revision'),source)
 assert.deepEqual(await state(),latest)
 const url=isPost?'/site/news/pair':'/site/offers/pair'
 assert.equal((await app.request(url)).status,404)
 await expect(post(path,chosen),303)
 const restored=await state()
 assert.deepEqual(restored.revisions.slice(1),latest.revisions)
 assert.deepEqual(restored.approvals,latest.approvals)
 assert.deepEqual(restored.live,latest.live)
 assert.equal((await app.request(url)).status,404)
 if(isPost){
  const current=restored.draft.site.posts.find(row=>row.id===id)
  assert.equal(current.state,'draft')
  assert.equal(current.featuredImage.src,red)
  for(const [field,value] of Object.entries(earlier))assert.deepEqual(current[field],value)
  const submitted=await ok(post('/api/pane/posts/submit',{base:restored.draft.id,id}))
  await ok(post('/api/pane/posts/publish',{base:submitted.base,id,review:submitted.posts[0].review},owner))
 }else{
  const item=restored.draft.site.collections.find(row=>row.id==='offers').items[0]
  assert.equal(item.values.photo.src,red)
  assert.equal(item.values.extra,undefined)
  assert.equal(item.values.fee,0)
  await ok(post('/api/pane/collections/items/publish',{base:restored.draft.id,collection:'offers',id},owner))
 }
 const live=await (await expect(app.request(url))).text()
 assert.ok(live.includes(body))
 if(isPost)assert.match(live,/Lida &amp; Jo.*Wheelwork.*Winter/s)
 const image=await expect(app.request(url+(isPost?'?featured=1&width=0':'?pane-image=cf2image&width=0')))
 assert.equal(image.headers.get('content-type'),'image/png')
 assert.deepEqual(Buffer.from(await image.arrayBuffer()),Buffer.from(red.split(',')[1],'base64'))

 // Same prepared photo, different original. The decorative body image alone changed visibly.
 await save(blue,later,owner,{inline:red,upload:red})
 // A colleague can swap the two picture labels without moving either field's values.
 const renamed=[fields[0],fields[1],{...fields[2],label:fields[3].label},{...fields[3],label:fields[2].label}]
 if(!isPost)await ok(post('/api/pane/collections/schema',{base:await base(),id:'offers',prefix:'offers',title:'offers',fields:renamed},owner))
 const images=await read(history.replace(source,final))
 const saved=images.split('Version you chose in History')[1]
 assert.ok(/Different picture<\/strong> · Decorative image/.test(saved),'The inline image change is explicit even without alt text')
 assert.ok(saved.includes('Different original image file'),'The prepared photos match but the original files differ')
 assert.ok(!images.includes(original))
 if(!isPost){
  assert.ok(saved.includes('Glaze &amp; finish (now Detail shot)')&&saved.includes('Detail shot (now Glaze &amp; finish)'),'Show where each saved picture will go')
  await expect(post(path,restoreFields(images)),303)
  const restored=(await state()).draft.site.collections.find(row=>row.id==='offers')
  assert.deepEqual(restored.fields,renamed)
  assert.deepEqual(restored.items,latest.draft.site.collections.find(row=>row.id==='offers').items)
 }
})

async function pageTrashFixture(t){
 const app=await runtime()
 t.after(()=>app.mf.dispose())
 let cookie=''
 const get=path=>app.request(path,{headers:{Cookie:cookie}})
 const post=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie,Origin:origin,
  'Content-Type':body instanceof URLSearchParams?'application/x-www-form-urlencoded':'application/json'},
  body:body instanceof URLSearchParams?body:JSON.stringify(body)})
 const ok=async pending=>{
  const response=await pending
  assert.equal(response.status,200,await response.clone().text())
  return response.json()
 }
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Clock hall desk'})).headers.get('set-cookie').split(';')[0]
 assert.equal((await post('/setup',new URLSearchParams({confirm:'yes'}))).status,303)
 const initial=await ok(post('/api/pane/prepare',{site:{name:'Clock hall',description:'An imaginary museum',home:'home',pages:[
  {slug:'home',title:'Start',body:'Try the sundial.',links:[{label:'Follow the page',url:'page:hours'},{label:'Today',url:'/site/hours'}]},
  {slug:'hours',title:'Hours',body:'Open at noon.',folder:'Visits'},
  {slug:'tours',title:'Tours',body:'Meet by the door.'},
 ]}}))
 // Seed a visitor snapshot in this isolated store. The entire journey is draft-only.
 await app.db.prepare('INSERT INTO pane_state(id,live) VALUES(1,?)').bind(initial.id).run()
 const live=await (await app.request('/site/hours')).text()
 assert.match(live,/Open at noon/)
 const state=()=>ok(get('/api/pane')),trash=()=>get('/app/content/trash?kind=page').then(response=>response.text())
 const target={kind:'page',id:'hours'}
 async function reopened(base){
  const saved=await state()
  assert.deepEqual((await ok(get('/api/pane/content/trash?kind=page'))).rows,[])
  assert.equal((await post('/api/pane/content/restore',{...target,base})).status,409)
  assert.equal((await post('/api/pane/content/restore',{...target,base:saved.draft.id})).status,400)
  assert.deepEqual((await state()).draft,saved.draft)
  const restores=(await ok(get('/api/pane/activity'))).filter(row=>row.action.startsWith('content.restore'))
  assert.deepEqual(restores.map(row=>row.subject),['page:hours'])
  assert.deepEqual(saved.live,initial)
  assert.deepEqual(saved.approvals,[])
  assert.equal(await (await app.request('/site/hours')).text(),live)
  return saved.draft
 }
 return {get,post,ok,trash,initial,target,reopened,state}
}

test('page trash refuses a stale form and reviews only that page against the latest draft',async t=>{
 const {post,ok,initial,target,reopened,state}=await pageTrashFixture(t)
 const deleted=await ok(post('/api/pane/content/delete',{...target,base:initial.id}))
 const site=deleted.site
 site.pages[2].body='Meet by the fountain.'
 site.pages.push({slug:'museum/noon',title:'Noon tours',body:'A later page.'})
 const latest=await ok(post('/api/pane/prepare',{site,base:deleted.id}))
 const stale={...target,base:deleted.id,restoreSlug:'museum/noon',restoreMenu:'omit'}
 for(const [path,body] of [['/api/pane/content/restore',stale],['/api/pane/content/restore',new URLSearchParams(stale)],['/app/content/restore',stale]]){
  const api=await post(path,body)
  assert.equal(api.status,409)
  assert.deepEqual(await api.json(),{error:'Another editor saved a newer draft. Compare their changes before saving yours.',latest})
 }
 const conflict=await post('/app/content/restore',new URLSearchParams(stale))
 assert.equal(conflict.status,409)
 assert.match(conflict.headers.get('content-type'),/text\/html/)
 assert.match(conflict.headers.get('cache-control'),/no-store/)
 const html=await conflict.text()
 assert.match(html,/Page not restored/)
 assert.match(html,/Nothing was saved or published/)
 assert.ok(html.includes('href="/preview/'+latest.id+'"'))
 assert.match(html,/Open at noon\./)
 assert.match(html,/Noon tours.*\/site\/museum\/noon/)
 assert.match(html,/name="restoreSlug"[^>]* required value=""/)
 assert.match(html,/name="restoreMenu" required><option value="">Choose a placement/)
 assert.ok(html.includes('name="base" value="'+latest.id+'"'))
 assert.doesNotMatch(html,/A later page\.|Meet by the fountain\.|\/app\/publish/)
 const invalid=await post('/app/content/restore',new URLSearchParams({...stale,restoreSlug:'visit/reserved'}))
 assert.equal(invalid.status,409)
 assert.doesNotMatch(await invalid.text(),/visit\/reserved/,'An invalid address is not offered on the new form')
 assert.deepEqual((await state()).draft,latest)
 const restored=await post('/app/content/restore',new URLSearchParams({...stale,base:latest.id,restoreSlug:'museum/day'}))
 assert.equal(restored.status,303)
 const draft=await reopened(latest.id)
 assert.equal(draft.site.pages[1].slug,'museum/day')
 assert.ok(draft.site.pages[1].hidden)
 assert.deepEqual(draft.site.pages.slice(2),latest.site.pages.slice(2))
 const again=await post('/app/content/restore',new URLSearchParams(stale))
 assert.equal(again.status,409)
 const already=await again.text()
 assert.match(already,/already.*\/site\/museum\/day/)
 assert.doesNotMatch(already,/<form/)
 assert.deepEqual((await state()).draft,draft)
 const second=await ok(post('/api/pane/content/delete',{...target,base:draft.id}))
 const outOfDate=await post('/app/content/restore',new URLSearchParams({...stale,restoreSlug:'museum/fresh'}))
 assert.equal(outOfDate.status,409)
 const replaced=await outOfDate.text()
 assert.match(replaced,/no longer available/)
 assert.doesNotMatch(replaced,/<form|museum\/fresh/,'A new deletion is a different choice, even with the same page ID')
 assert.deepEqual((await state()).draft,second)
})

test('page history reopens the exact version after a newer save groups identical page text',async t=>{
 const {get,post,ok,initial,target,state}=await pageTrashFixture(t)
 const site=structuredClone(initial.site)
 site.pages[2].body='New meeting place.'
 const later=await ok(post('/api/pane/prepare',{site,base:initial.id}))
 const stale=await post('/app/content/restore',new URLSearchParams({...target,base:initial.id,revision:initial.id}))
 assert.equal(stale.status,409)
 const html=await stale.text()
 assert.doesNotMatch(html,/<form/,'Read the current page first when it is already in the draft')
 const link=html.match(/href="([^"]+)">Review this version in History/)[1].replaceAll('&amp;','&')
 const review=await (await get(link)).text()
 assert.ok(review.includes('name="revision" value="'+initial.id+'"'))
 assert.ok(review.includes('name="base" value="'+later.id+'"'))
 assert.deepEqual((await state()).draft,later)
})

test('page trash keeps the typed footer link already saved by a later organizer edit',async t=>{
 const {get,post,ok,trash,initial,target,reopened}=await pageTrashFixture(t)
 const structure={home:'home',folders:['Visits'],pages:initial.site.pages.map(page=>({...page,id:page.slug}))}
 const save=base=>ok(post('/app/autosave',new URLSearchParams({base,structure:JSON.stringify(structure),'navigation.footer':'Opening times | /site/hours'})))
 const typed=await save(initial.id)
 structure.pages[1].deleted=true
 const deleted=await save(typed.id)
 assert.deepEqual(deleted.site.navigation.footer,[])
 // The same tab still sends the footer textarea on the next autosave.
 structure.pages.push({id:'evening',title:'Evening tour',slug:'evening'})
 const later=await save(deleted.id),review=await trash()
 assert.deepEqual(later.site.navigation.footer,[{label:'Opening times',url:'/site/hours'}])
 const restore=await post('/app/content/restore',new URLSearchParams({...target,base:later.id,restoreSlug:'hours',restoreMenu:'saved'}))
 assert.equal(restore.status,303,await restore.text())
 const draft=await reopened(later.id)
 assert.deepEqual(draft.site.navigation.footer,later.site.navigation.footer)
 assert.deepEqual(draft.site.pages.at(-1),later.site.pages.at(-1))
 assert.doesNotMatch(review,/before “Opening times”/)
 assert.match(review,/>Footer → Opening times, already here at \/site\/hours/)
 const preview=await (await get('/preview/'+draft.id+'/home')).text()
 assert.equal(preview.match(/>Opening times<\/a>/g)?.length,1)
})

test('page trash and history show the other destinations in the renamed dropdown before restoring',async t=>{
 const {get,post,ok,trash,initial,target,reopened}=await pageTrashFixture(t)
 const label='Opening times',tours={label:'Tours',page:'tours'}
 const navigation={main:[{label:'Visit',children:[{label,page:'hours'},tours]}],footer:[{label:'Guide',url:'/site/hours'}]}
 const before=structuredClone(initial.site)
 before.pages[1].body='Open at one.'
 const source=await ok(post('/api/pane/prepare',{base:initial.id,site:{...before,navigation}}))
 const deleted=await ok(post('/api/pane/content/delete',{...target,base:source.id}))
 const site=deleted.site
 Object.assign(site.pages[1],{id:'hours',slug:'hours-old'})
 site.pages.push({id:'winter',slug:'hours',title:'Winter hours',body:'Open at six.'})
 site.pages[2].body='Meet by the fountain.'
 site.navigation.main=[
  {label:'Elsewhere',children:[{label,url:'/site/tours?from=elsewhere'}]},
  {label:'Plan a visit',children:[{label,page:'home'},tours,{label:'Map',page:'tours'},{label,url:'/site/hours',cta:true}]}
 ]
 // A later footer button already points to the address the editor will choose.
 site.navigation.footer=[{label,url:'/site/tours?from=footer'},{label:'Guide',url:'/site/visit-guide/noon',cta:true,children:[tours]}]
 const later=await ok(post('/api/pane/prepare',{base:deleted.id,site}))
 const history=await (await get('/app/content/history?kind=page&id=hours&revision='+initial.id)).text()
 assert.match(history,/Open at noon\./)
 for(const html of [await trash(),history]){
  const review=html.match(/Where saved links will go if you restore them(.*?)Menu placement/s)?.[1].replace(/<[^>]+>/g,'')
  assert.ok(review,'The menu review is present for both versions')
  assert.match(review,/Main menu → Plan a visit → Opening times, before “Tours”/)
  assert.match(review,/The restored link opens the address you choose/)
  assert.match(review,/The existing “Opening times” link stays at \/site\./)
  assert.match(review,/The existing “Opening times” button stays at \/site\/hours\./)
  assert.doesNotMatch(review,/elsewhere|from=footer|already here/i)
  assert.match(review,/Footer → Guide, before “Opening times”/)
  assert.match(review,/The existing “Guide” button stays at \/site\/visit-guide\/noon\./)
 }
 const choices={...target,revision:initial.id,restoreSlug:'visit-guide/noon',restoreMenu:'saved'}
 assert.equal((await post('/api/pane/content/restore',{...choices,base:deleted.id})).status,409)
 const stale=await post('/app/content/restore',new URLSearchParams({...choices,base:deleted.id}))
 assert.equal(stale.status,409)
 const review=await stale.text()
 assert.match(review,/Open at noon\./)
 assert.doesNotMatch(review,/Open at one\./)
 assert.ok(review.includes('name="revision" value="'+initial.id+'"'))
 assert.ok(review.includes('name="base" value="'+later.id+'"'))
 assert.match(review,/name="restoreSlug"[^>]* value="visit-guide\/noon"/)
 assert.match(review,/Plan a visit → Opening times, before “Tours”/)
 assert.match(review,/The existing “Opening times” button stays at <bdi>\/site\/hours/)
 assert.match(review,/Footer → Guide, already here at \/site\/visit-guide\/noon/)
 assert.match(review,/name="restoreMenu" required><option value="">Choose a placement/)
 const unavailable=await post('/app/content/restore',new URLSearchParams({...choices,base:deleted.id,revision:deleted.id}))
 assert.equal(unavailable.status,409)
 assert.doesNotMatch(await unavailable.text(),/<form|Open at one\./,'Never switch a missing version to another source')
 const restore=await post('/app/content/restore',new URLSearchParams({...choices,base:later.id}))
 assert.equal(restore.status,303,await restore.text())
 const draft=await reopened(later.id)
 const expected=structuredClone(later.site.navigation)
 expected.main[1].children.splice(1,0,{label,page:choices.restoreSlug})
 assert.deepEqual(draft.site.navigation,expected)
 assert.deepEqual(draft.site.pages.slice(2),later.site.pages.slice(2))
 const preview='/preview/'+draft.id+'/',home=await (await get(preview+'home')).text()
 const menu=home.match(/<nav class="public-menu-desktop".*?<\/nav>/s)[0]
 assert.ok(menu.includes('href="./visit-guide/noon">Opening times</a>'))
 assert.ok(menu.includes('href="'+preview+'hours" class="public-menu-cta">Opening times</a>'))
 assert.equal(home.match(/>Guide<\/a>/g)?.length,1)
 assert.ok(home.includes('href="'+preview+'visit-guide/noon" class="public-menu-cta">Guide</a>'))
 assert.match(await (await get(preview+'visit-guide/noon')).text(),/Open at noon/)
 assert.match(await (await get(preview+'hours')).text(),/Open at six/)
})

test('page trash follows a reused dropdown and offers each matching button only once',async t=>{
 const {get,post,ok,trash,initial,target,reopened}=await pageTrashFixture(t)
 const link={label:'Visit',url:'/site/hours'},tours={label:'Tours',page:'tours'}
 const guide={...link,label:'Guide'},steps={label:'Steps',page:'hours'},home={label:'Start',page:'home'}
 const places={label:'Places',children:[tours,home,steps]}
 const navigation={main:[{...guide,children:[places]}],footer:[link,tours,link]}
 const source=await ok(post('/api/pane/prepare',{base:initial.id,site:{...initial.site,navigation}}))
 const deleted=await ok(post('/api/pane/content/delete',{...target,base:source.id}))
 // The address determines which dropdown receives Steps. Only one has split.
 const plan={label:'Plan',children:[{label:'Places',children:[home,tours]}]}
 const details={label:'Details',children:[home]},menu={...guide,cta:true,children:[details]}
 const split={label:'Guide',url:'/site/other',children:[{label:'North',children:[tours]},{label:'South',children:[home]}]}
 const button={...link,cta:true,children:[home]}
 deleted.site.navigation.main=[plan,menu,split]
 deleted.site.navigation.footer=[button,tours]
 const later=await ok(post('/api/pane/prepare',{site:deleted.site,base:deleted.id}))
 const review=await trash()
 assert.match(review,/>Main menu → Guide, already here at \/site\/hours\. This button stays in place\./)
 assert.match(review,/data-restore-at="\/site\/hours">Main menu → Guide → Details → Steps, after “Start”/)
 assert.match(review,/data-restore-at="" hidden>Main menu → Plan → Places → Steps, before “Tours”/)
 assert.match(review,/data-restore-split="\/site\/other"[^>]* hidden>The original dropdown may have split/)
 assert.equal(review.match(/>Footer → Visit, already here at \/site\/hours/g)?.length,1)
 assert.match(review,/>Footer → Visit, after “Tours”/)
 assert.equal((await post('/api/pane/content/restore',{...target,base:later.id,restoreSlug:'other',restoreMenu:'saved'})).status,400)
 const restore=await post('/app/content/restore',new URLSearchParams({...target,base:later.id,restoreSlug:'hours',restoreMenu:'saved'}))
 assert.equal(restore.status,303,await restore.text())
 const draft=await reopened(later.id)
 assert.deepEqual(draft.site.navigation.main,[plan,{...menu,children:[{...details,children:[home,steps]}]},split])
 assert.deepEqual(draft.site.navigation.footer,[button,tours,link])
 const preview=await (await get('/preview/'+draft.id+'/home')).text()
 assert.equal(preview.match(/>Visit<\/a>/g)?.length,2)
})

test('page trash restores at the original address when the full draft leaves out the deleted row',async t=>{
 const {post,ok,initial,target,reopened}=await pageTrashFixture(t)
 const deleted=await ok(post('/api/pane/content/delete',{...target,base:initial.id}))
 const site={...initial.site,pages:initial.site.pages.filter(page=>page.slug!=='hours')}
 const later=await ok(post('/api/pane/prepare',{base:deleted.id,site}))
 const restored=await ok(post('/api/pane/content/restore',{...target,base:later.id}))
 assert.deepEqual(restored.site.pages,[...site.pages,initial.site.pages[1]])
 assert.deepEqual(await reopened(later.id),restored)
})

test('page trash restores from the retained deletion after a full draft omits the row and reuses the address',async t=>{
 const {get,post,ok,trash,initial,target,reopened}=await pageTrashFixture(t)
 const link={label:'Opening times',url:'/site/hours'}
 const source=await ok(post('/api/pane/prepare',{base:initial.id,site:{...initial.site,navigation:{main:[{label:'Visit',page:'hours'}],footer:[link]}}}))
 const deleted=await ok(post('/api/pane/content/delete',{...target,base:source.id}))
 const site=deleted.site
 site.pages=site.pages.filter(page=>!page.deleted)
 site.pages[1].body='Meet by the fountain.'
 const omitted=await ok(post('/api/pane/prepare',{base:deleted.id,site}))
 assert.equal(omitted.site.pages.length,2)
 const free=await trash()
 assert.match(free,/name="restoreSlug"[^>]* value="hours"/)
 assert.match(free,/Restore draft/)
 assert.match(free,/Folder Visits/)
 site.pages.push({id:'new',slug:'hours',title:'Winter hours',body:'Open at six.'})
 site.pages.push({slug:'guides/day',title:'Day guide',body:'Noon\n\nEvening',sections:[{id:'choices',blocks:[
  {id:'picked',kind:'button',text:'Noon',link:{href:'page:hours'}},
  {id:'typed',kind:'button',text:'Evening',link:{href:'/site/hours'}},
 ]}]})
 site.navigation.footer=[link,{label:'Opening times',url:'/site/tours'},{label:'Evening',url:'/site/hours',cta:true}]
 const latest=await ok(post('/api/pane/prepare',{base:omitted.id,site}))
 const review=await trash()
 assert.match(review,/Winter hours.*will keep it/)
 assert.match(review,/name="restoreSlug"[^>]* required value=""/)
 assert.match(review,/>Footer → Opening times, add a separate link before the link to \/site\/hours/)
 assert.equal((await post('/api/pane/content/restore',{...target,base:omitted.id})).status,409)
 assert.equal((await post('/api/pane/content/restore',{...target,base:latest.id})).status,400)
 assert.equal((await post('/api/pane/content/restore',{...target,base:latest.id,restoreSlug:'visit/noon'})).status,400)
 const restore=await post('/app/content/restore',new URLSearchParams({...target,base:latest.id,restoreSlug:'museum/noon',restoreMenu:'saved'}))
 assert.equal(restore.status,303,await restore.text())
 const draft=await reopened(latest.id)
 assert.deepEqual(draft.site.pages.slice(0,-1),latest.site.pages)
 assert.deepEqual(draft.site.pages.at(-1),{...initial.site.pages[1],id:'hours',slug:'museum/noon'})
 assert.deepEqual(draft.site.navigation.footer,[{...link,url:'/site/museum/noon'},...latest.site.navigation.footer])
 assert.deepEqual(draft.site.navigation.main,[{label:'Visit',page:'museum/noon'}])
 const preview='/preview/'+draft.id+'/',home=await (await get(preview+'home')).text()
 assert.ok(home.includes('href="'+preview+'museum/noon">Follow the page</a>'))
 assert.ok(home.includes('href="'+preview+'hours">Today</a>'))
 const nested=await (await get(preview+'guides/day')).text()
 assert.ok(nested.includes('href="../museum/noon">Noon</a>'))
 assert.ok(nested.includes('href="'+preview+'hours">Evening</a>'))
 assert.match(await (await get(preview+'museum/noon')).text(),/Open at noon/)
 assert.match(await (await get(preview+'hours')).text(),/Open at six/)
})

test('page history uses the retained folder, gate and visibility for a deleted page missing from the draft',async t=>{
 const {get,post,ok,trash,initial,target,reopened}=await pageTrashFixture(t)
 const site=structuredClone(initial.site)
 Object.assign(site.pages[1],{folder:'Members',access:{mode:'members'},hidden:true,body:'Meet at one.'})
 const guarded=await ok(post('/api/pane/prepare',{site,base:initial.id}))
 const deleted=await ok(post('/api/pane/content/delete',{...target,base:guarded.id}))
 site.pages.splice(1,1)
 const latest=await ok(post('/api/pane/prepare',{site,base:deleted.id}))
 const version=await (await get('/app/content/history?kind=page&id=hours&revision='+initial.id)).text()
 for(const html of [await trash(),version]){
  assert.match(html,/Folder Members/)
  assert.match(html,/This page will stay hidden from menus/)
  assert.doesNotMatch(html,/name="restoreMenu"/)
 }
 assert.match(version,/Restore this version/)
 const choices={...target,base:latest.id,revision:initial.id}
 assert.equal((await post('/api/pane/content/restore',{...choices,id:'unknown'})).status,400)
 assert.equal((await post('/api/pane/content/restore',{...choices,revision:deleted.id})).status,400)
 const restore=await post('/app/content/restore',new URLSearchParams(choices))
 assert.equal(restore.status,303,await restore.text())
 const draft=await reopened(latest.id)
 assert.deepEqual(draft.site.pages.at(-1),{...guarded.site.pages[1],body:initial.site.pages[1].body})
})

test('page trash reuses links only in their own dropdown and refuses a split placement',async()=>{
 const {recordDeletions,restoreTrash,MenuPlacementConflict}=await productModule('src/pane/lifecycle.ts')
 const pages=['home','hours','tours'].map(slug=>({slug,title:slug,body:slug}))
 const link={label:'Opening times',url:'/site/hours'},home={label:'Home',page:'home'},tours={label:'Tours',page:'tours'}
 const menu={label:'Visit',children:[home,link,tours]}
 const source={pages,navigation:{main:[menu],footer:[link,{...link,cta:true},{...link,label:'Times'}]}}
 const ctx={actor:'desk',at:'2026-05-04T10:00:00.000Z'},target={kind:'page',id:'hours'}
 const {site}=recordDeletions(source,{...source,pages:[pages[0],pages[2]]},{...ctx,sourceRevision:'start'})
 const current={...link,cta:true,children:[{label:'Evening tour',page:'tours'}]}
 site.navigation.main=[{label:'Plan',children:[tours,home,current]}]
 site.navigation.footer=[link]
 const saved=restoreTrash(site,source,target,ctx).site
 assert.deepEqual(saved.navigation.main,site.navigation.main)
 assert.deepEqual(saved.navigation.footer,source.navigation.footer)
 site.navigation.main=[{label:'Explore',children:[home]},{label:'Tours',children:[tours]}]
 assert.throws(()=>restoreTrash(site,source,target,ctx),MenuPlacementConflict)
 assert.deepEqual(restoreTrash(site,source,target,ctx,{restoreMenu:'omit'}).site.navigation,site.navigation)
})

test('page trash restores one draft beside a replacement without moving its address links or the new menu',async()=>{
 const {recordDeletions,restoreTrash,trashItems}=await productModule('src/pane/lifecycle.ts')
 const {trashScreen}=await productModule('src/pane/ui/lifecycle.ts')
 const {pageExtras,pageExtraFields}=await productModule('src/pane/page-extras.ts')
 const {pageLinkOptions}=await productModule('src/pane/ui/page-links.ts')
 const {bodySettings}=await productModule('src/pane/ui/canvas-body.ts')
 const {bodyLinkResolver}=await productModule('src/pane/post-links.ts')
 const pages=structuredClone(fixture.pages.slice(0,4))
 // This page predates explicit identities. Its picker reference and a typed
 // address happen to agree until another page takes the address.
 Object.assign(pages[1],{title:'Paper studio',body:'Meet at the south table.',folder:'Classes'})
 pages[0].links=[{label:'Folding',url:'page:about'},{label:'Today',url:'/site/about'}]
 pages[2].sections=[{id:'lesson',blocks:[
  {id:'join',kind:'button',text:'See instructions',link:{href:'page:about',newTab:false}},
  {id:'intro',kind:'text',text:'South table',content:[{tag:'a',href:'page:about',newTab:false,children:[{tag:'text',text:'South table'}]}]},
 ]}]
 pages[2].body='See instructions\n\nSouth table'
 const source={name:'Paper hall',description:'Open workshops',pages,folders:['Classes'],home:'home',
  navigation:{main:[{label:'Make',children:[{label:'Tables',page:'services'},{label:'Fold',page:'about',cta:true},{label:'Times',page:'hours'}]}],
   footer:[{label:'Guide',url:'/site/about'},{label:'Join',url:'/site/about',cta:true}]}}
 const ctx={actor:'desk',at:'2026-03-04T10:00:00.000Z'},target={kind:'page',id:'about'}
 const removed=structuredClone(source)
 removed.pages[1].deleted=true
 const {site:deleted}=recordDeletions(source,removed,{...ctx,sourceRevision:'before'})
 assert.match(pageExtraFields(deleted.pages[0],deleted),/2 unavailable page links/)
 assert.doesNotMatch(bodySettings(deleted,pageLinkOptions(deleted)),/Page: Paper studio/)
 assert.doesNotMatch(pageExtras(deleted.pages[0],false,deleted,true),/href=/)
 const ordinary=restoreTrash(deleted,source,target,ctx).site
 assert.deepEqual(ordinary.navigation,source.navigation)
 assert.equal(ordinary.pages[1].slug,'about')
 assert.equal(ordinary.pages[1].body,'Meet at the south table.')

 // Free this address, then another editor changes a different page and
 // reorders and renames the dropdown, using the old address elsewhere.
 const latest=structuredClone(deleted)
 Object.assign(latest.pages[1],{id:'about',slug:'about-old'})
 latest.pages.push({id:'new',title:'Bookbinding',slug:'about',body:'Bring thread.'})
 latest.pages[3].body='Doors now open at ten.'
 latest.navigation.main=[{label:'New',children:[{label:'Binding',page:'about'}]},
  {label:'Classes',children:[{label:'Early start',page:'hours'},{label:'Tables',page:'services'}]}]
 const before=structuredClone(latest)
 const html=trashScreen({name:'Desk',role:'editor',team:[],draft:{id:'current',site:latest},live:null},'current',
  [{...target,title:pages[1].title,body:pages[1].body,actor:ctx.actor,deleted_at:ctx.at,expires_at:'2026-04-03T10:00:00.000Z'}])
 assert.match(html,/Bookbinding.*will keep it/)
 assert.match(html,/Classes → Fold, before “Early start”/)
 assert.match(html,/Links in draft pages \(4\)/)
 assert.match(html,/See instructions.*in the trash/)
 assert.match(html,/South table.*in the trash/)
 assert.match(html,/Today.*stays at \/site\/about, now “Bookbinding”/)
 assert.match(pageExtraFields(latest.pages[0],latest),/1 unavailable page link/)
 assert.throws(()=>restoreTrash(latest,source,target,ctx),/Another page uses the original URL/)
 assert.throws(()=>restoreTrash(latest,source,target,ctx,{restoreSlug:'hours'}),/Another page uses/)
 const {site,events}=restoreTrash(latest,source,target,ctx,{restoreSlug:'make/folding',restoreMenu:'saved'})
 assert.deepEqual(latest,before)
 assert.deepEqual(site.pages.filter(page=>page.id!=='about'),before.pages.filter(page=>page.id!=='about'))
 assert.equal(site.pages[1].folder,'Classes')
 assert.equal(site.pages[1].body,'Meet at the south table.')
 assert.deepEqual(site.navigation.main[0],before.navigation.main[0])
 assert.deepEqual(site.navigation.main[1],{label:'Classes',children:[{label:'Fold',page:'make/folding',cta:true},...before.navigation.main[1].children]})
 assert.deepEqual(site.navigation.footer,[{label:'Guide',url:'/site/make/folding'},{label:'Join',url:'/site/make/folding',cta:true}])
 assert.match(pageExtras(site.pages[0],false,site,true),/href="\/app\?page=make%2Ffolding">Folding<.*href="\/app\?page=about">Today</)
 assert.equal(bodyLinkResolver(site,'frame','services')(site.pages[2].sections[0].blocks[0].link.href),'/app?page=make%2Ffolding')
 const renamed=structuredClone(site)
 renamed.pages.at(-1).title='Paper studio'
 for(const picker of [pageExtraFields(renamed.pages[0],renamed),bodySettings(renamed,pageLinkOptions(renamed))]){
  assert.match(picker,/Paper studio · \/site\/make\/folding/)
  assert.match(picker,/Paper studio · \/site\/about/)
 }
 assert.equal(trashItems(site,ctx.at).length,0)
 assert.equal(events.length,1)
 assert.throws(()=>restoreTrash(site,source,target,ctx),/no longer available/)
})

test('page history recovers a chosen body and keeps the current dropdown children through a second deletion',async()=>{
 const {structureFromForm}=await productModule('src/pane/pages.ts')
 const {recordDeletions,restoreHistorical,restoreTrash,trashItems}=await productModule('src/pane/lifecycle.ts')
 const pages=fixture.pages.slice(0,4).map(page=>({...page,id:page.slug}))
 const original={name:'Print room',description:'Workshop',home:'home',folders:[],pages,
  navigation:{main:[{label:'Print',page:'about',children:[{label:'Visits',page:'hours'},{label:'Stamps',page:'services'}]}],footer:[]}}
 const earlier=structuredClone(original)
 earlier.pages[1].body='Stamp the blue card.'
 earlier.pages[1].hidden=true
 const ctx={actor:'desk',at:'2026-03-05T12:00:00.000Z'},target={kind:'page',id:'about'}
 const drop=(site,at,sourceRevision)=>{
  const structure={home:'home',folders:[],pages:site.pages.map(page=>({...page,deleted:page.id==='about'}))}
  return recordDeletions(site,structureFromForm(site,JSON.stringify(structure)),{...ctx,at,sourceRevision}).site
 }
 const latest=drop(original,ctx.at,'last')
 assert.deepEqual(latest.navigation.main[0].children,original.navigation.main[0].children)
 latest.navigation.main[0].children.reverse()
 latest.navigation.main[0].label='Printing today'
 const {site,events}=restoreHistorical(latest,earlier,{...target,revision:'blue'},ctx,{restoreSlug:'cards'})
 assert.deepEqual(site.navigation.main,[{...latest.navigation.main[0],page:'cards'}])
 assert.equal(site.pages[1].body,'Stamp the blue card.')
 assert.ok(!site.pages[1].hidden)
 assert.equal(events[0].action,'content.restore-version')
 assert.equal(events[0].sourceRevision,'blue')
 assert.equal(events[0].sourceDeletion,latest.trash[0].deletion)
 const at='2026-03-06T12:00:00.000Z',second=drop(site,at,'cards-draft')
 assert.deepEqual(trashItems(second,at).map(row=>row.path),['/site/cards'])
 assert.equal(trashItems(second,'2026-04-05T12:00:00.000Z').length,1)
 assert.equal(trashItems(second,'2026-04-06T12:00:00.000Z').length,0)
 const omitted=restoreTrash(second,site,target,{...ctx,at},{restoreMenu:'omit'}).site
 assert.deepEqual(omitted.navigation,second.navigation)
 assert.equal(omitted.pages[1].hidden,true)
 const changed=restoreHistorical(omitted,original,{...target,revision:'last'},{...ctx,at},{restoreMenu:'current'}).site
 assert.equal(changed.pages[1].slug,'cards')
 assert.equal(changed.pages[1].hidden,true)
 assert.equal(changed.pages[1].body,original.pages[1].body)
 assert.deepEqual(changed.navigation,omitted.navigation)
})

test('page organization keeps stable identities, complete revisions, safe edits and chosen public home and not-found content', async () => {
 const app = await runtime()
 let cookie
 const post = (path, body) => app.request(path, {method: 'POST', headers: {Cookie: cookie ?? '', Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
 const form = (base, fields) => app.request('/app/autosave', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({base, ...fields})})
 try {
  cookie = (await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Pages owner'})).headers.get('set-cookie').split(';')[0]
  assert.equal((await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const original = await (await post('/api/pane/prepare', {site: fixture})).json()
  await post('/api/pane/publish', {revision: original.id})
  const structure = {pages: fixture.pages.map(page => ({id: page.slug, slug: page.slug, title: page.title, folder: 'Business'})), folders: ['Business', 'Resources', 'Support'], home: 'services', notFound: 'missing-page'}
  structure.pages.push({id: 'missing-page', slug: 'help/missing', title: 'Let us help you find it', folder: 'Support', hidden: true})
  structure.pages.find(page => page.id === 'about').slug = 'our-studio'
  structure.pages.find(page => page.id === 'hours').deleted = true
  let response = await form(original.id, {slug: 'about', pageId: 'about', structure: JSON.stringify(structure), 'page.about.body': 'A larger workshop for local projects.'})
  assert.equal(response.status, 200, await response.clone().text())
  const organized = await response.json()
  assert.equal(organized.site.pages.length, 6)
  assert.equal(organized.site.pages.find(page => page.id === 'hours').deleted, true)
  assert.equal(organized.site.pages.find(page => page.id === 'about').slug, 'our-studio')
  assert.equal(organized.site.pages.find(page => page.id === 'about').body, 'A larger workshop for local projects.')
  assert.deepEqual(organized.site.folders, ['Business', 'Resources', 'Support'])
  assert.deepEqual(organized.site.redirectOffers.map(offer => [offer.from, offer.reason]).sort(), [['/site/about', 'renamed'], ['/site/hours', 'deleted'], ['/site/services', 'renamed']])
  assert.match(await (await app.request('/site')).text(), /Made to last/)
  assert.equal((await form(original.id, {structure: JSON.stringify(structure)})).status, 409)
  response = await form(organized.id, {slug: 'help/missing', pageId: 'missing-page', 'page.help/missing.title': 'Find your next workshop', 'page.help/missing.body': 'Search our services or contact the studio.', 'page.help/missing.searchBox': 'yes', 'page.help/missing.links': 'Contact our team | /site/contact'})
  assert.equal(response.status, 200)
  const complete = await response.json()
  assert.equal((await post('/api/pane/publish', {revision: complete.id})).status, 200)
  assert.match(await (await app.request('/site')).text(), /Repairs and commissions/)
  assert.match(await (await app.request('/site/home')).text(), /Made to last/)
  assert.match(await (await app.request('/site/our-studio')).text(), /larger workshop/)
  for (const path of ['/site/missing', '/site/nested/unknown', '/site/hours']) {
   const missing = await app.request(path); assert.equal(missing.status, 404)
   const html = await missing.text(); assert.match(html, /Find your next workshop/); assert.match(html, /role="search"/); assert.match(html, /href="\/site\/contact"/)
  }
  const map = await (await app.request('/sitemap.xml')).text()
  assert.doesNotMatch(map, /help\/missing|\/site\/hours/)
  const preview = await app.request(`/preview/${complete.id}/help/missing`, {headers: {Cookie: cookie}})
  assert.equal(preview.status, 200); assert.match(preview.headers.get('x-robots-tag'), /noindex/)
  assert.equal((await app.request(`/preview/${complete.id}/hours`, {headers: {Cookie: cookie}})).status, 404)
  await post('/api/pane/rollback', {revision: original.id})
  assert.match(await (await app.request('/site')).text(), /Made to last/)
  assert.equal((await app.request('/site/our-studio')).status, 404)
 } finally {await app.mf.dispose()}
})

test('approved business-local schedules drive banners and reminders while drafts, roles and invalid DST dates stay fenced', async () => {
 const app=await runtime();let cookie
 const post=(path,body,session=cookie,source=origin)=>app.request(path,{method:'POST',headers:{Cookie:session??'',Origin:source,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const state=async()=>(await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
 const tick=async time=>assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(time),cron:'* * * * *'})).outcome,'ok')
 const html=async()=>(await app.request('/site')).text()
 try {
  cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Scheduling owner'},'')).headers.get('set-cookie').split(';')[0]
  await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const site={...fixture,automations:{timeZone:'America/Denver',banners:[{id:'spring',text:'Spring workshop offer',start:'2027-03-13T09:00',end:'2027-03-14T09:00'}],review:{start:'2027-04-01T09:00',months:3}}}
  let first=await (await post('/api/pane/prepare',{site})).json()
  const edit=await app.request('/app/autosave',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:first.id,description:site.description+' Workshop bookings are open.','automation.timeZone':'America/Denver','automation.review.start':'2027-04-01T09:00'})})
  assert.equal(edit.status,200);first=await edit.json()
  assert.equal(first.site.automations.banners[0].id,'spring','Editing named settings retains schedules configured through the API')
  await tick('2027-03-13T16:00:00Z')
  assert.equal((await html()).includes('Spring workshop offer'),false,'An unapproved schedule does not execute')
  assert.ok((await state()).schedules.draftDue.length)
  assert.equal((await post('/api/pane/publish',{revision:first.id})).status,200)
  await tick('2027-03-13T16:00:00Z')
  assert.ok((await html()).includes('Spring workshop offer'),'A newly approved revision can execute at the same platform time')
  const count=(await state()).schedules.history.length
  await tick('2027-03-13T16:00:00Z');assert.equal((await state()).schedules.history.length,count)
  await tick('2027-03-14T14:59:00Z');assert.ok((await html()).includes('Spring workshop offer'))
  await tick('2027-03-14T15:00:00Z');assert.equal((await html()).includes('Spring workshop offer'),false)
  await tick('2027-03-13T16:00:00Z');assert.equal((await html()).includes('Spring workshop offer'),false,'A late delivery cannot resurrect an expired banner')
  for(const start of ['2027-03-14T02:30','2027-11-07T01:30']) {
   const invalid=structuredClone(site);invalid.automations.banners[0]={id:'invalid',text:'Invalid DST choice',start,end:'2027-11-08T09:00'}
   assert.equal((await post('/api/pane/prepare',{site:invalid})).status,400)
  }
  assert.equal((await state()).draft.id,first.id,'Invalid local times cannot leave a partial draft')
  await tick('2027-04-01T14:59:00Z');assert.equal((await state()).schedules.reminders.length,0)
  await tick('2027-04-01T15:00:00Z');assert.equal((await state()).schedules.reminders[0].pages.length,fixture.pages.length)
  assert.equal((await post('/api/pane/review',{page:'home'},'')).status,401)
  assert.equal((await post('/api/pane/review',{page:'home'},cookie,'https://elsewhere.invalid')).status,403)
  assert.equal((await post('/api/pane/review',{page:'missing'})).status,400)
  assert.equal((await post('/api/pane/review',{page:'home'})).status,200)
  assert.equal((await state()).schedules.reminders[0].pages.some(page=>page.id==='home'),false)
  await tick('2027-07-01T15:00:00Z')
  assert.ok((await state()).schedules.reminders.some(reminder=>reminder.occurrence==='2027-07-01T09:00'&&reminder.pages.some(page=>page.id==='home')))
  const noSchedules=await (await post('/api/pane/prepare',{site:fixture})).json()
  await post('/api/pane/publish',{revision:noSchedules.id});assert.equal((await html()).includes('Spring workshop offer'),false)
 } finally {await app.mf.dispose()}
})

test('activity records successful existing changes atomically and exports ordered owner-only metadata',async()=>{
 const app=await runtime();let cookie
 const call=(path,body,session=cookie)=>app.request(path,{method:'POST',headers:{Cookie:session??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const get=(path,session=cookie)=>app.request(path,{headers:{Cookie:session??''}})
 try {
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  const created=await (await call('/api/pane/prepare',{site:fixture})).json()
  await call('/api/pane/publish',{revision:created.id})
  await call('/api/pane/rollback',{revision:created.id})
  const invalid=await call('/api/pane/prepare',{site:{name:'invalid'}});assert.equal(invalid.status,400)
  const plan=await (await call('/api/pane/import/dry-run',{source:JSON.stringify(fixture)})).json()
  const job=await call('/api/pane/import/apply',{source:JSON.stringify(fixture),fingerprint:plan.fingerprint});assert.equal(job.status,200,await job.clone().text())
  const invitation=await call('/auth/invite',{email:'synthetic-pane-1@example.test',displayName:'Synthetic member',role:'member'});assert.equal(invitation.status,202)
  const person=(await app.db.prepare("SELECT id FROM oa_operators WHERE role='member'").first()).id
  assert.equal((await call('/auth/operator/role',{operatorId:person,role:'admin'})).status,200)
  const id=crypto.randomUUID()
  await app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:id,name:'synthetic-pane-2',email:'synthetic-pane-2@example.test',message:'synthetic-pane-3',website:''})})
  assert.equal((await call('/api/pane/messages/update',{id,status:'closed'})).status,200)
  assert.equal((await call('/api/pane/messages/erase',{id})).status,200)
  const rows=await (await get('/api/pane/activity')).json()
  for(const action of ['edit','publish','rollback','import','person.invite','authentication.change','workspace.change','erasure'])assert.ok(rows.some(row=>row.action===action),action)
  assert.equal(rows.filter(row=>row.action==='edit'&&row.subject==='revision:'+created.id).length,1,'Failed edits create no successful activity')
  assert.deepEqual(rows.map(row=>row.sequence),[...rows.map(row=>row.sequence)].sort((a,b)=>a-b))
  assert.ok(rows.every(row=>row.created_at&&row.actor&&row.subject))
  assert.doesNotMatch(JSON.stringify(rows),/synthetic-pane-2@example|synthetic-pane-3|test-session-key|test-setup-key/)
  const exported=await get('/api/pane/activity/export');assert.match(exported.headers.get('content-disposition'),/attachment/);assert.deepEqual((await exported.json()).filter(row=>row.sequence<=rows.at(-1).sequence),rows)
  assert.equal((await get('/api/pane/activity','')).status,401)
  const denied=await app.db.prepare('SELECT COUNT(*) AS count FROM pane_audit_context').first();assert.equal(denied.count,0,'Transaction actor never leaks into another request')
 } finally {await app.mf.dispose()}
})

test('explicit person erasure preserves anonymous ordered activity through archive restore and revokes access',async()=>{
 const app=await runtime();let cookie
 const call=(path,body,session=cookie)=>app.request(path,{method:'POST',headers:{Cookie:session??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const rows=async()=> (await app.request('/api/pane/activity',{headers:{Cookie:cookie}})).json()
 try {
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  let mail
  const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{mail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:'synthetic-pane-4@example.test',displayName:'Synthetic administrator',role:'admin'})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const adminCookie=(await call('/auth/confirm',{token},'')).headers.get('set-cookie').split(';')[0]
  const person=(await app.db.prepare("SELECT id FROM oa_operators WHERE role='admin'").first()).id
  const draft=await (await call('/api/pane/prepare',{site:fixture},adminCookie)).json()
  for(const path of ['/api/pane/activity','/api/pane/activity/export'])assert.equal((await app.request(path,{headers:{Cookie:adminCookie}})).status,403,'Even an active admin cannot read or export the owner log')
  const issued=await (await call('/api/pane/tokens/create',{name:'synthetic-pane-6',operatorId:person,scopes:['pages:read']})).json()
  assert.equal((await call('/api/pane/tokens/revoke',{id:issued.id})).status,200)
  const presented={headers:{Authorization:'Bearer '+issued.token}}
  assert.equal((await app.request('/api/pane/pages',presented)).status,401)
  const before=await rows(),entry=before.find(row=>row.subject==='revision:'+draft.id)
  assert.equal(entry.actor,'Synthetic administrator')
  assert.ok(before.some(row=>row.agent===issued.id&&row.action==='api.GET.401'))
  const active=await (await call('/api/pane/tokens/create',{name:'synthetic-pane-7',operatorId:person,scopes:['pages:read']})).json()
  assert.equal((await app.request('/api/pane/pages',{headers:{Authorization:'Bearer '+active.token}})).status,200)
  const older=await exportData(app.db)
  assert.equal((await call('/api/pane/people/erase',{id:person})).status,400)
  assert.equal((await call('/api/pane/people/erase',{id:person,confirm:'erase-person'},adminCookie)).status,403)
  assert.equal((await call('/api/pane/people/erase',{id:person,confirm:'erase-person'})).status,200)
  assert.equal((await app.request('/api/pane/pages',presented)).status,401)
  const after=await rows();assert.ok(after.length>=before.length)
  assert.ok(!after.some(row=>row.agent===issued.id),'Erasure anonymizes the person\'s token attribution, including later refused calls')
  assert.match(after.find(row=>row.sequence===entry.sequence).actor,/Former person/)
  assert.doesNotMatch(JSON.stringify(after),/Synthetic administrator|synthetic-pane-4@example/)
  assert.equal((await call('/api/pane/prepare',{site:fixture},adminCookie)).status,401)
  assert.equal((await app.request('/api/pane/pages',{headers:{Authorization:'Bearer '+active.token}})).status,401)
  const erased=await app.db.prepare('SELECT email,display_name,status FROM oa_operators WHERE id=?').bind(person).first()
  assert.equal(erased.status,'inactive');assert.equal(erased.display_name,'Former person');assert.ok(erased.email.endsWith('@erased.invalid'))
  const ownerId=(await app.db.prepare("SELECT id FROM oa_operators WHERE role='owner'").first()).id
  assert.equal((await call('/api/pane/people/erase',{id:ownerId,confirm:'erase-person'})).status,400)
  const retained=await rows(),later=await exportData(app.db),restored=await runtime(),old=await runtime()
  try {
   await assert.rejects(restore(old.db,older,later),/erased_row|erasure_epoch/,'An up-to-date erasure journal refuses the pre-erasure archive')
   assert.equal((await old.db.prepare('SELECT COUNT(*) AS count FROM oa_operators').first()).count,0,'Refused restore installs no account')
   assert.equal((await old.db.prepare('SELECT COUNT(*) AS count FROM pane_activity').first()).count,0,'Refused restore installs no identifying activity')
   assert.equal((await restore(restored.db,later)).phase,'complete')
   let ownerMail
   const native=createOperatorAuth({db:restored.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{ownerMail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
   await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
   const signInToken=new URL(ownerMail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
   const signedIn=await restored.request('/auth/confirm',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:signInToken})})
   assert.equal(signedIn.status,303)
   const ownerSession=signedIn.headers.get('set-cookie').split(';')[0]
   const history=await (await restored.request('/api/pane/activity',{headers:{Cookie:ownerSession}})).json()
   assert.deepEqual(history.filter(row=>row.sequence<=retained.at(-1).sequence),retained,'Restore retains every ordered event and anonymized attribution')
   assert.match(history.find(row=>row.sequence===entry.sequence).actor,/Former person/)
   assert.doesNotMatch(JSON.stringify(history),/Synthetic administrator|synthetic-pane-4@example/)
   const exported=await restored.request('/api/pane/activity/export',{headers:{Cookie:ownerSession}})
   assert.match(exported.headers.get('content-disposition'),/attachment/)
   const exportedRows=await exported.json()
   assert.deepEqual(exportedRows.slice(0,history.length),history,'Restored owner export preserves the chronological log')
   assert.deepEqual(exportedRows.slice(history.length).map(({action,subject,actor})=>({action,subject,actor})),[{action:'api.GET.200',subject:'api:activity',actor:'Synthetic owner'}],'Reading the log appends only its own metadata event')
   for(const path of ['/api/pane/activity','/api/pane/activity/export']){
    assert.equal((await restored.request(path)).status,401)
    assert.equal((await restored.request(path,{headers:{Cookie:adminCookie}})).status,401)
   }
   assert.equal((await restored.request('/api/pane/prepare',{method:'POST',headers:{Cookie:adminCookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({site:fixture})})).status,401)
   assert.equal((await restored.request('/api/pane/pages',{headers:{Authorization:'Bearer '+active.token}})).status,401)
   ownerMail=undefined
   await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:'synthetic-pane-4@example.test'})
   assert.equal(ownerMail,undefined,'An erased address cannot obtain a sign-in link after restore')
  } finally {await restored.mf.dispose();await old.mf.dispose()}
 } finally {await app.mf.dispose()}
})

test('scoped agent tokens intersect native authority and audit allowed, denied, expired and revoked calls without exposing credentials',async()=>{
 const app=await runtime();let cookie
 const call=(path,body,headers={})=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
 const get=(path,headers={Cookie:cookie??''})=>app.request(path,{headers})
 try {
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  const prepared=await (await call('/api/pane/prepare',{site:fixture})).json()
  assert.equal((await call('/api/pane/tokens/create',{name:'synthetic-pane-1',scopes:['publish']})).status,400)
  const created=await (await call('/api/pane/tokens/create',{name:'synthetic-pane-2',scopes:['pages:read','status:read'],days:1})).json()
  assert.ok(created.token)
  const bearer={Authorization:'Bearer '+created.token}
  assert.equal((await get('/api/pane/outcomes',bearer)).status,403,'Status and page scopes do not grant reporting')
  assert.equal((await app.request('/api/pane/outcomes')).status,401)
  assert.equal((await get('/api/pane/pages',bearer)).status,200)
  assert.equal((await (await get('/api/pane/pages',bearer)).json()).pages.length,fixture.pages.length)
  const status=await (await get('/api/pane',bearer)).json();assert.equal(status.draft.id,prepared.id);assert.equal(status.messages,undefined)
  assert.equal((await call('/api/pane/prepare',{site:fixture},bearer)).status,403)
  assert.equal((await call('/api/pane/publish',{revision:prepared.id},bearer)).status,403)
  assert.equal((await get('/api/pane/activity',bearer)).status,403)
  assert.equal((await call('/api/pane/tokens/create',{name:'synthetic-pane-3',scopes:['pages:read']},bearer)).status,403)
  assert.equal((await get('https://foreign.invalid/api/pane/pages',bearer)).status,403)
  assert.equal((await call('/api/pane/prepare',{site:fixture},{...bearer,Origin:'https://foreign.invalid'})).status,403)
  const stored=await app.db.prepare('SELECT token_hash,scopes FROM pane_api_tokens WHERE id=?').bind(created.id).first()
  assert.notEqual(stored.token_hash,created.token);assert.equal(stored.token_hash.length,64)
  const listing=await (await get('/api/pane/tokens')).text();assert.ok(!listing.includes(created.token));assert.ok(!listing.includes(stored.token_hash))
  assert.equal((await call('/api/pane/tokens/revoke',{id:created.id})).status,200)
  assert.equal((await get('/api/pane/pages',bearer)).status,401)
  const expired=await (await call('/api/pane/tokens/create',{name:'synthetic-pane-4',scopes:['pages:read']})).json()
  await app.db.prepare('UPDATE pane_api_tokens SET expires_at=? WHERE id=?').bind(Date.now()-1,expired.id).run()
  assert.equal((await get('/api/pane/pages',{Authorization:'Bearer '+expired.token})).status,401)
  const history=await (await get('/api/pane/activity')).json()
  assert.ok(history.some(row=>row.agent===created.id&&row.action==='api.POST.403'&&row.subject==='api:prepare'))
  for(const action of ['token.create','token.revoke','api.GET.200','api.POST.403','api.GET.401'])assert.ok(history.some(row=>row.action===action),action)
  for(const token of [created,expired])assert.ok(history.some(row=>row.agent===token.id&&row.action==='api.GET.401'&&row.subject==='api:pages'),'A refused revoked or expired token call keeps its token id')
  assert.ok(!JSON.stringify(history).includes(created.token));assert.ok(!JSON.stringify(history).includes(stored.token_hash))
  const schema=await (await call('/api/pane/collections/schema',{base:prepared.id,id:'services',title:'Services',prefix:'care',fields:[{id:'description',label:'Description',type:'text',required:true}]})).json()
  const item=await (await call('/api/pane/collections/items/save',{base:schema.id,collection:'services',id:'repair',slug:'repair',title:'Chair repair',values:{description:'Repair well-loved chairs.'}})).json()
  const reader=await (await call('/api/pane/tokens/create',{name:'Collection reader',scopes:['collections:read']})).json(),readHeader={Authorization:'Bearer '+reader.token}
  const populated=await get('/api/pane/collections',readHeader);assert.equal(populated.status,200);assert.deepEqual((await populated.json()).collections[0].items.map(item=>item.title),['Chair repair'])
  assert.equal((await get('/api/pane/collections',bearer)).status,401)
  assert.equal((await call('/api/pane/collections/items/save',{base:item.id,collection:'services',id:'repair',slug:'repair',title:'Denied edit',values:{description:'Denied'}},readHeader)).status,403)
  assert.equal((await get('/api/pane/pages',readHeader)).status,403)
  const readAudit=await (await get('/api/pane/activity')).json();assert.ok(readAudit.some(row=>row.agent===reader.id&&row.action==='api.GET.200'&&row.subject==='api:collections'));assert.ok(readAudit.some(row=>row.agent===reader.id&&row.action==='api.POST.403'&&row.subject==='api:collections'+'/items/save'))

 }finally{await app.mf.dispose()}
})

test('API calls without a recognized credential add nothing to the activity log',async()=>{
 const app=await runtime()
 try {
  const cookie=(await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})})).headers.get('set-cookie').split(';')[0]
  const log=async()=> (await app.request('/api/pane/activity',{headers:{Cookie:cookie}})).json()
  const before=await log()
  for(const headers of [{},{Cookie:'synthetic-pane-1=0'},{Authorization:'Bearer '+'synthetic-pane-2'.padEnd(43,'0')},{Authorization:'synthetic-pane-3'}])
   for(let i=0;i<5;i++)assert.equal((await app.request('/api/pane',{headers})).status,401)
  assert.equal((await app.request('/api/pane/prepare',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({site:fixture})})).status,401)
  const after=await log()
  assert.deepEqual(after.slice(0,before.length),before)
  assert.deepEqual(after.slice(before.length).map(row=>[row.action,row.subject,row.actor]),[['api.GET.200','api:activity','Synthetic owner']],'Only the owner\'s own read is added')
 } finally {await app.mf.dispose()}
})

test('the real helper uses an authorized admin private session file for status, prepare and import and refuses publication',async()=>{
 const {createServer}=await import('node:http'),{spawn}=await import('node:child_process')
 const {mkdtemp,writeFile,chmod,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path')
 let app,adminCookie
 const server=createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const chunk of req)chunks.push(chunk)
   const {host,...headers}=req.headers
   const response=await app.request(actual+req.url,{method:req.method,headers,...(chunks.length?{body:Buffer.concat(chunks).toString()}:{} )})
   response.headers.forEach((value,key)=>res.setHeader(key,value));res.writeHead(response.status);res.end(Buffer.from(await response.arrayBuffer()))
  }catch{res.writeHead(500);res.end('{}')}
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const actual='http://127.0.0.1:'+server.address().port,folder=await mkdtemp(join(tmpdir(),'synthetic-pane-'))
 const privateFile=join(folder,'session'),siteFile=join(folder,'site.json')
 const call=(path,body,cookie='')=>app.request(actual+path,{method:'POST',headers:{Cookie:cookie,Origin:actual,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const helper=(command,extra=[])=>new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['scripts/pane.mjs',command,'--origin',actual,'--session-file',privateFile,...extra],{stdio:['ignore','pipe','pipe']})
  let output='';child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk);child.on('error',reject);child.on('close',code=>resolve({code,output}))
 })
 try {
  app=await runtime({bindings:{AUTH_ORIGIN:actual}})
  const ownerCookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  let mail
  const auth=createOperatorAuth({db:app.db,config:{...settings,origin:actual,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{mail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.invite(new Request(actual+'/auth/invite',{method:'POST',headers:{Host:new URL(actual).host,Origin:actual,Cookie:ownerCookie}}),{email:'synthetic-pane-5@example.test',displayName:'Synthetic admin',role:'admin'})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  adminCookie=(await call('/auth/confirm',{token})).headers.get('set-cookie').split(';')[0]
  await writeFile(privateFile,adminCookie,{mode:0o600});await writeFile(siteFile,JSON.stringify(fixture))
  const status=await helper('status');assert.equal(status.code,0,status.output)
  const prepared=await helper('prepare',['--input',siteFile]);assert.equal(prepared.code,0,prepared.output)
  const revision=JSON.parse(prepared.output).id
  assert.equal((await call('/api/pane/publish',{revision},ownerCookie)).status,200)
  const html=await (await app.request(actual+'/site/contact?utm_medium=email')).text()
  const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,name,value])=>[name,value]))
  const sent=await app.request(actual+'/site/contact',{method:'POST',headers:{Origin:actual,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,name:'Synthetic visitor',email:'private@example.test',message:'Private test content','cf-turnstile-response':'synthetic-pane-3'})})
  assert.equal(sent.status,303)
  const report=await helper('outcomes')
  assert.equal(report.code,0)
  assert.deepEqual(JSON.parse(report.output).rows.map(row=>[row.revisionId,row.source,row.inquiries,row.rate]),[[revision,'Email',1,null]])
  assert.doesNotMatch(report.output,/Synthetic visitor|private@example|Private test content|messages|draft|idempotency/)
  const day=await app.db.prepare('SELECT day FROM pane_daily_inquiries').first('day')
  const dated=await helper('outcomes',['--from',day,'--to',day])
  assert.equal(dated.code,0)
  assert.deepEqual(JSON.parse(dated.output).window,{from:day,to:day,timeZone:'UTC'})
  assert.deepEqual(JSON.parse(dated.output).rows,JSON.parse(report.output).rows)
  const split=await helper('outcomes',['--breakdown','device','--from',day,'--to',day])
  assert.equal(split.code,0)
  assert.equal(JSON.parse(split.output).breakdown,'device')
  assert.equal(JSON.parse(split.output).rows[0].device,'unknown')
  const booked=await helper('outcomes',['--bookings','current','--breakdown','device','--from',day,'--to',day])
  assert.equal(booked.code,0)
  assert.equal(JSON.parse(booked.output).totals.booked,0)
  const empty=await helper('outcomes',['--from','1999-01-01','--to','1999-01-02'])
  assert.equal(empty.code,0)
  assert.deepEqual(JSON.parse(empty.output).rows,[])
  for(const args of [['--bookings','ever'],['--bookings','current','--bookings','current'],['--breakdown','phone'],['--breakdown','device','--breakdown','device'],['--from',day],['--to',day],['--from',day,'--from',day,'--to',day],['--from','2026-02-29','--to',day]]){
   const refused=await helper('outcomes',args)
   assert.equal(refused.code,1)
   assert.doesNotMatch(refused.output,/totals|private@example/)
  }
  const postFile=join(folder,'post.json')
  await writeFile(postFile,JSON.stringify({base:revision,blog:'news',content:{slug:'workshop-story',title:'Workshop story',body:'A private workshop story.'}}))
  const savedPost=await helper('post-save',['--input',postFile]);assert.equal(savedPost.code,0,savedPost.output)
  const post=JSON.parse(savedPost.output).posts[0]
  const listedPosts=await helper('posts');assert.equal(listedPosts.code,0,listedPosts.output);assert.equal(JSON.parse(listedPosts.output).posts[0].id,post.id)
  await writeFile(postFile,JSON.stringify({base:JSON.parse(savedPost.output).base,id:post.id}))
  const submittedPost=await helper('post-submit',['--input',postFile]);assert.equal(submittedPost.code,0,submittedPost.output);assert.equal(JSON.parse(submittedPost.output).posts[0].state,'review')
  const postHistory=await helper('ai-history',['--post',post.id]);assert.equal(postHistory.code,0,postHistory.output);assert.equal(JSON.parse(postHistory.output).undo,null)
  const plan=await helper('import-plan',['--input',siteFile]);assert.equal(plan.code,0,plan.output)
  const applied=await helper('import-apply',['--input',siteFile,'--fingerprint',JSON.parse(plan.output).fingerprint]);assert.equal(applied.code,0,applied.output)
  const refused=await helper('publish',['--revision',revision]);assert.equal(refused.code,1);assert.match(refused.output,/role cannot/)
  assert.ok(![status,prepared,plan,applied,refused].some(value=>value.output.includes(adminCookie)))
  await chmod(privateFile,0o644);const unsafe=await helper('status');assert.equal(unsafe.code,1);assert.match(unsafe.output,/mode 0600/)
  const history=await (await app.request(actual+'/api/pane/activity',{headers:{Cookie:ownerCookie}})).json()
  assert.ok(history.some(row=>row.actor==='Synthetic admin'&&row.subject==='api:import/apply'&&row.action==='api.POST.200'))
  assert.ok(history.some(row=>row.actor==='Synthetic admin'&&row.subject==='api:publish'&&row.action==='api.POST.403'))
 }finally{await new Promise(resolve=>server.close(resolve));await app?.mf.dispose();await rm(folder,{recursive:true,force:true})}
})

test('composable Pane roles are invited natively and enforced across workspace, preview, search and every existing API action',async()=>{
 const hosted='https://pane.example.test',deliveries=[]
 const app=await runtime({bindings:{AUTH_ORIGIN:hosted,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-17',MAIL_FROM:'pane@example.test'},outboundService:async request=>{deliveries.push(await request.json());return new Response(null,{status:202,headers:{'x-message-id':'synthetic-pane-18'}})}})
 let ownerCookie
 const call=(path,body,cookie=ownerCookie,headers={})=>app.request(hosted+path,{method:'POST',headers:{Cookie:cookie??'',Origin:hosted,'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
 const get=(path,cookie=ownerCookie)=>app.request(hosted+path,{headers:{Cookie:cookie??''}})
 const ownerData=async()=> (await get('/api/pane')).json()
 const signInvitation=async(expectedHome)=>{
  const text=deliveries.at(-1).content.find(part=>part.type==='text/plain').value
  const link=new URL(text.match(/https:\/\/[^\s]+/)[0])
  const confirmed=await call('/auth/confirm',{token:link.searchParams.get('token')},'');assert.equal(confirmed.status,303,await confirmed.clone().text())
  assert.equal(confirmed.headers.get('location'),expectedHome)
  return confirmed.headers.get('set-cookie').split(';')[0]
 }
 try{
  ownerCookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  await app.request(hosted+'/setup',{method:'POST',headers:{Cookie:ownerCookie,Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const prepared=await (await call('/api/pane/prepare',{site:fixture})).json();await call('/api/pane/publish',{revision:prepared.id})
  const id=crypto.randomUUID()
  await app.request(hosted+'/site/contact',{method:'POST',headers:{Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:id,name:'Synthetic enquirer',email:'synthetic-pane-19@example.test',message:'synthetic-pane-20'})})
  const matrix=[
   {roles:['editor'],pages:true,edit:true},
   {roles:['author'],posts:true},
   {roles:['comment-moderator'],comments:true},
   {roles:['inbox'],inbox:true},
   {roles:['reporting'],reports:true},
   {roles:['editor','inbox','reporting'],pages:true,edit:true,inbox:true,reports:true},
  ]
  for(const [index,row] of matrix.entries()){
   const invitation=await call('/api/pane/roles/invite',{email:`synthetic-pane-${30+index}@example.test`,displayName:'Synthetic '+row.roles.join(' '),roles:row.roles})
   assert.equal(invitation.status,200,await invitation.clone().text());const person=await invitation.json()
   // Delivery happens only after the role assignment exists; inspect that boundary.
   assert.equal((await app.db.prepare('SELECT roles FROM pane_roles WHERE operator_id=?').bind(person.operatorId).first()).roles,JSON.stringify([...row.roles].sort()))
   const cookie=await signInvitation(row.comments?'/app/comments':row.edit?'/app':row.posts?'/app/posts':row.inbox?'/app/inquiries':row.reports?'/app/sites':'/app')
   const admission=await (await get('/api/pane/activity')).json()
   assert.ok(admission.some(event=>event.subject==='person:'+person.operatorId&&event.action==='authentication.change'&&event.actor==='Synthetic '+row.roles.join(' ')),'Native confirmation attributes the admitted person')
   const expected=new Map([
    ['/app',row.pages?200:row.comments||row.posts||row.inbox||row.reports?303:403],['/app/sites',row.pages||row.reports?200:403],['/app/inquiries',row.inbox?200:403],['/app/moves',403],['/app/search',row.edit?200:403],
    ['/preview/'+prepared.id+'/home',row.edit?200:403],['/api/pane',200],['/api/pane/pages',row.pages?200:403],['/api/pane/collections',row.edit?200:403],['/app/collections',row.edit?200:403],
    ['/api/pane/submissions/export?form=native%3Acontact',row.inbox?200:403],['/app/submissions/export?form=native%3Acontact',row.inbox?200:403],['/app/comments',row.comments?200:403],['/api/pane/comments',row.comments?200:403],['/app/posts',row.posts?200:403],['/api/pane/posts',row.posts?200:403],['/api/pane/activity',403],['/api/pane/activity/export',403],['/api/pane/roles',403],['/api/pane/tokens',403],
   ])
   for(const [path,status] of expected)assert.equal((await get(path,cookie)).status,status,row.roles+': '+path)
   if(!row.pages&&(row.posts||row.inbox||row.reports))assert.equal((await get('/app',cookie)).headers.get('location'),row.posts?'/app/posts':row.inbox?'/app/inquiries':'/app/sites')
   const status=await (await get('/api/pane',cookie)).json()
   assert.equal(status.activity,undefined);assert.equal(status.imports.length,0)
   assert.equal(status.messages.length,row.inbox?1:0);assert.equal(status.replies.length,row.inbox?(await ownerData()).replies.length:0)
   assert.equal(status.revisions.length>0,!!row.pages)
   if(!row.reports){assert.deepEqual(status.visits,[]);assert.deepEqual(status.goals,[]);assert.ok(Object.values(status.traffic).every(rows=>rows.length===0))}
   const body={site:fixture,base:(await ownerData()).draft.id,revision:prepared.id,page:'home',id,source:JSON.stringify(fixture),fingerprint:'synthetic-pane-21',job:'synthetic-pane-22',operatorId:person.operatorId,roles:['editor'],scopes:['pages:read'],name:'synthetic-pane-23',idempotency:crypto.randomUUID(),confirm:'send-reply',subject:'Synthetic reply',body:'synthetic-pane-24'}
   const allowed=new Set([...(row.edit?['prepare','autosave','review']:[]),...(row.inbox?['messages/update','messages/reply']:[])])
   const actions=['prepare','autosave','publish','rollback','review','import/dry-run','import/apply','import/undo','messages/update','messages/reply','messages/erase','people/erase','roles/set','roles/invite','tokens/create','tokens/revoke']
   for(const prefix of ['/api/pane/','/app/'])for(const action of actions){
    const response=await call(prefix+action,{...body,idempotency:crypto.randomUUID(),...(['prepare','autosave'].includes(action)?{base:(await ownerData()).draft.id}:{})},cookie)
    assert.equal(response.status,allowed.has(action)?(prefix==='/app/'&&action!=='autosave'?303:200):403,row.roles+': '+prefix+action+' '+await response.text())
   }
   for(const path of ['/auth/invite','/auth/operator/role','/auth/operator/status','/auth/domain-rules','/auth/settings/identity']){
    assert.equal((await call(path,{operatorId:person.operatorId,role:'admin',status:'inactive',email:'synthetic-pane-99@example.test'},cookie)).status,403,row.roles+': '+path)
   }
   if(row.edit){
    assert.equal((await call('/api/pane/prepare',{site:{...fixture,responseDays:2},base:(await ownerData()).draft.id},cookie)).status,403,'Editors cannot change business settings through whole-site snapshots')
    assert.equal((await call('/api/pane/prepare',{site:{...fixture,analytics:{ga4:'G-SYNTH12345'}},base:(await ownerData()).draft.id},cookie)).status,403,'Editors cannot connect analytics')
    const form=new URLSearchParams({base:(await ownerData()).draft.id})
    for(const page of fixture.pages){form.set(page.slug+'.title','Synthetic '+page.slug);form.set(page.slug+'.description','synthetic-pane-25')}
    assert.equal((await app.request(hosted+'/app/search',{method:'POST',headers:{Cookie:cookie,Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:form})).status,303)
   }
   assert.equal((await get('/api/pane/outcomes',cookie)).status,row.reports?200:403)
   const report=await (await call('/api/pane/tokens/create',{name:'Reporting',operatorId:person.operatorId,scopes:['reports:read']})).json()
   const aggregate=(query='')=>app.request(hosted+'/api/pane/outcomes'+query,{headers:{Authorization:'Bearer '+report.token}})
   const dated='?from=2000-01-01&to=2099-12-31'
   assert.equal((await get('/api/pane/outcomes'+dated,cookie)).status,row.reports?200:403)
   assert.equal((await aggregate(dated+'&bookings=current')).status,row.reports?200:403)
   const window=await aggregate(dated)
   assert.equal(window.status,row.reports?200:403)
   if(row.reports){
    const data=await window.json()
    assert.equal(data.totals.inquiries,1)
    assert.equal(data.window.timeZone,'UTC')
    assert.doesNotMatch(JSON.stringify(data),/example.test|Synthetic enquirer|synthetic-pane-20|messages|draft/)
   }
   const response=await aggregate()
   assert.equal(response.status,row.reports?200:403)
   if(row.reports){
    const data=await response.json()
    assert.equal(data.totals.inquiries,1)
    assert.doesNotMatch(JSON.stringify(data),/example.test|Synthetic enquirer|synthetic-pane-20|messages|draft/)
    assert.equal((await app.request(hosted+'/api/pane',{headers:{Authorization:'Bearer '+report.token}})).status,403)
   }
   const scoped=await (await call('/api/pane/tokens/create',{name:'synthetic-pane-26',operatorId:person.operatorId,scopes:['pages:read','collections:read']})).json()
   assert.equal((await app.request(hosted+'/api/pane/pages',{headers:{Authorization:'Bearer '+scoped.token}})).status,row.pages?200:403)
   assert.equal((await app.request(hosted+'/api/pane/collections',{headers:{Authorization:'Bearer '+scoped.token}})).status,row.edit?200:403,'Collection tokens intersect the current native grant')
   assert.equal((await call('/api/pane/roles/set',{operatorId:person.operatorId,roles:[]})).status,200)
   assert.equal((await aggregate()).status,403,'Reporting tokens lose a revoked grant on the next request')
   assert.equal((await aggregate(dated)).status,403)
   assert.equal((await app.request(hosted+'/api/pane/collections',{headers:{Authorization:'Bearer '+scoped.token}})).status,403,'Collection tokens lose a revoked grant on the next request')
   assert.equal((await get('/app/collections',cookie)).status,403,'Collection screens lose a revoked grant on the next request')
   assert.equal((await app.request(hosted+'/api/pane/pages',{headers:{Authorization:'Bearer '+scoped.token}})).status,403,'Tokens lose revoked Pane capabilities on the next request')
   assert.equal((await get('/app',cookie)).status,403,'Removing a grant takes effect on the next request')
   assert.equal((await get('/app/inquiries',cookie)).status,403)
   assert.equal((await get('/api/pane/submissions/export?form=native%3Acontact',cookie)).status,403,'CSV loses revoked inbox authority on the next request')
   assert.equal((await call('/auth/operator/status',{operatorId:person.operatorId,status:'inactive'})).status,200)
   assert.equal((await app.request(hosted+'/api/pane/pages',{headers:{Authorization:'Bearer '+scoped.token}})).status,401,'Native deactivation invalidates the scoped token')
   assert.equal((await call('/auth/operator/status',{operatorId:person.operatorId,status:'active'})).status,200)
   assert.equal((await app.request(hosted+'/api/pane/pages',{headers:{Authorization:'Bearer '+scoped.token}})).status,401,'Reactivation cannot resurrect an old-version token')
  }
  assert.ok(deliveries.some(value=>value.personalizations[0].to[0].email==='synthetic-pane-19@example.test'&&value.subject==='Synthetic reply'))
  const history=await (await get('/api/pane/activity')).json()
  assert.ok(history.some(row=>row.action==='roles.change'));assert.ok(history.some(row=>row.action==='enquiry.reply'));assert.ok(history.some(row=>row.action==='settings.search'))
  assert.doesNotMatch(JSON.stringify(history),/synthetic-pane-24|synthetic-pane-19@example/)
 }finally{await app.mf.dispose()}
})

test('explicit enquiry replies are retained, delivered once at the provider edge and erased with the parent enquiry',async()=>{
 const hosted='https://pane.example.test',deliveries=[];let providerStatus=202,inFlight
 const app=await runtime({bindings:{AUTH_ORIGIN:hosted,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-50',MAIL_FROM:'pane@example.test'},outboundService:async request=>{deliveries.push(await request.json());await inFlight?.();return new Response(null,{status:providerStatus})}})
 let cookie
 const call=(path,body)=>app.request(hosted+path,{method:'POST',headers:{Cookie:cookie??'',Origin:hosted,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  const revision=await (await call('/api/pane/prepare',{site:fixture})).json();await call('/api/pane/publish',{revision:revision.id})
  const id=crypto.randomUUID();await app.request(hosted+'/site/contact',{method:'POST',headers:{Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:id,name:'Synthetic enquirer',email:'synthetic-pane-51@example.test',message:'synthetic-pane-52'})})
  const input={id,idempotency:crypto.randomUUID(),subject:'Synthetic reply',body:'synthetic-pane-53',confirm:'send-reply'}
  assert.equal((await call('/api/pane/messages/reply',{...input,confirm:''})).status,400);assert.equal(deliveries.length,0)
  const results=await Promise.all([call('/api/pane/messages/reply',input),call('/api/pane/messages/reply',input)])
  assert.ok(results.every(response=>response.status===200));assert.equal(deliveries.length,1)
  assert.deepEqual(deliveries[0].personalizations[0].to,[{email:'synthetic-pane-51@example.test'}]);assert.equal(deliveries[0].content.find(part=>part.type==='text/plain').value,input.body)
  assert.equal((await app.db.prepare('SELECT status FROM pane_messages WHERE id=?').bind(id).first()).status,'replied')
  assert.equal((await call('/api/pane/messages/reply',{...input,body:'Changed'})).status,400)
  for(const [code,status] of [[400,'failed'],[503,'uncertain']]){
   providerStatus=code;const failed={...input,idempotency:crypto.randomUUID()}
   const answer=await (await call('/api/pane/messages/reply',failed)).json()
   assert.equal(answer.status,status);assert.equal(/MAIL_API_KEY/.test(answer.why??''),status==='failed')
   const before=deliveries.length;await call('/api/pane/messages/reply',failed);assert.equal(deliveries.length,before)
  }
  // An agent answers under its own scope. Only provider acceptance counts, and a booking survives a second reply.
  const bearer=async scopes=>{const {token}=await (await call('/api/pane/tokens/create',{name:'Answers',scopes})).json();return token}
  const answering=await bearer(['inquiries:read','inquiries:reply']),triaging=await bearer(['inquiries:read','inquiries:triage'])
  const agent=(token,path,body)=>app.request(hosted+'/api/pane/inquiries'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Origin:hosted,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
  const item=async()=>(await (await agent(answering,'')).json()).items.find(entry=>entry.id===id)
  await call('/api/pane/messages/update',{id,status:'new'})
  const before=deliveries.length,answer={id,version:(await item()).version,idempotency:crypto.randomUUID(),subject:'Synthetic answer',body:'synthetic-pane-54'}
  assert.equal((await agent(triaging,'/reply',answer)).status,403)
  assert.equal((await agent(answering,'/triage',{id,version:answer.version,status:'closed'})).status,403)
  assert.equal((await agent(answering,'/reply',{...answer,to:'other@example.test'})).status,400)
  assert.equal((await agent(answering,'/reply',{...answer,version:answer.version-1})).status,409);assert.equal(deliveries.length,before)
  const refused=await (await agent(answering,'/reply',answer)).json()
  assert.deepEqual([refused.delivery,refused.status],['uncertain','new'])
  assert.equal((await item()).answers.at(-1).delivery,'uncertain')
  providerStatus=202
  // Nobody knows whether the first one went out, so the same words are not sent again, whatever the key.
  assert.equal((await agent(answering,'/reply',{...answer,idempotency:crypto.randomUUID(),version:refused.version})).status,400);assert.equal(deliveries.length,before+1)
  // Nor are other words, until a person says that it was answered. Closing the inquiry says nothing about the answer.
  const next={...answer,body:'synthetic-pane-54, asked again',idempotency:crypto.randomUUID(),version:refused.version}
  assert.equal((await agent(answering,'/reply',next)).status,400);assert.equal(deliveries.length,before+1)
  await call('/api/pane/messages/update',{id,status:'closed'});next.version=(await item()).version
  assert.equal((await agent(answering,'/reply',next)).status,400);assert.equal(deliveries.length,before+1)
  await call('/api/pane/messages/update',{id,status:'replied'});next.version=(await item()).version
  const race=[next,{...next,idempotency:crypto.randomUUID()}]
  assert.deepEqual((await Promise.all(race.map(body=>agent(answering,'/reply',body)))).map(response=>response.status).sort(),[200,409],'Two agents cannot both answer one version')
  assert.equal(deliveries.length,before+2);assert.deepEqual(deliveries.at(-1).personalizations[0].to,[{email:'synthetic-pane-51@example.test'}])
  const answered=await item();assert.deepEqual([answered.status,answered.answers.at(-1).delivery],['replied','accepted'])
  assert.equal((await agent(triaging,'/triage',{id,version:answered.version,status:'booked'})).status,200)
  const again={...next,idempotency:crypto.randomUUID(),version:(await item()).version}
  for(let n=0;n<2;n++)assert.deepEqual([(await (await agent(answering,'/reply',again)).json()).delivery,(await item()).status],['accepted','booked'])
  assert.equal(deliveries.length,before+3)
  const sent=(await (await app.request(hosted+'/api/pane/activity',{headers:{Cookie:cookie}})).json()).filter(event=>event.action==='enquiry.reply'&&event.agent)
  assert.equal(sent.length,3);assert.doesNotMatch(JSON.stringify(sent),/synthetic-pane-5|example\.test/)
  // The owner sees beside each answer whether a person or an agent sent it.
  const inbox=await (await app.request(hosted+'/app/inquiries',{headers:{Cookie:cookie}})).text();assert.deepEqual([inbox.match(/· sent by an agent for /g)?.length,inbox.match(/· sent by (?!an agent)/g)?.length],[3,3])
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS count FROM pane_inquiry_replies WHERE message_id=?').bind(id).first()).count,6)
  const archive=await exportData(app.db),restored=await runtime()
  try{assert.equal((await restore(restored.db,archive)).phase,'complete');assert.equal((await restored.db.prepare('SELECT COUNT(*) AS count FROM pane_inquiry_replies').first()).count,6)}finally{await restored.mf.dispose()}
  await call('/api/pane/messages/erase',{id})
  const later=await exportData(app.db),old=await runtime()
  try{await assert.rejects(restore(old.db,archive,later),/erased_row|erasure_epoch/)}finally{await old.mf.dispose()}
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS count FROM pane_inquiry_replies WHERE message_id=?').bind(id).first()).count,0)
  const history=await (await app.request(hosted+'/api/pane/activity',{headers:{Cookie:cookie}})).json();assert.ok(history.some(row=>row.action==='enquiry.reply'))
  // Stop during the send cannot recall the mail, so its result is kept, under the agent that sent it.
  const other=crypto.randomUUID();await app.request(hosted+'/site/contact',{method:'POST',headers:{Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({'cf-turnstile-response':'synthetic-pane-3',idempotency:other,name:'Synthetic enquirer',email:'synthetic-pane-55@example.test',message:'synthetic-pane-56'})})
  const waiting=(await (await agent(answering,'')).json()).items.find(entry=>entry.id===other),count=deliveries.length
  const last={id:other,version:waiting.version,idempotency:crypto.randomUUID(),subject:'Synthetic answer',body:'synthetic-pane-57'}
  inFlight=async()=>{inFlight=undefined;const {generation}=await (await app.request(hosted+'/api/pane/publishers',{headers:{Cookie:cookie}})).json();assert.equal((await call('/api/pane/publishers/stop',{generation})).status,200)}
  const stopped=await agent(answering,'/reply',last);assert.equal(stopped.status,200)
  assert.deepEqual([(await stopped.json()).delivery,deliveries.length],['accepted',count+1])
  assert.equal((await app.db.prepare('SELECT status FROM pane_messages WHERE id=?').bind(other).first()).status,'replied')
  const trail=(await (await app.request(hosted+'/api/pane/activity',{headers:{Cookie:cookie}})).json()).filter(event=>event.subject==='enquiry:'+other)
  assert.deepEqual(trail.map(event=>[event.action,!!event.agent]),[['enquiry.reply',true],['workspace.change',true]])
  assert.ok((await agent(answering,'/reply',{...last,idempotency:crypto.randomUUID()})).status>=400);assert.equal(deliveries.length,count+1)
 }finally{await app.mf.dispose()}
})

test('native connection approval, callback, settings and unlink produce owner-attributed secret-free activity',async()=>{
 const provider='https://synthetic-pane.example.test';let sector
 const app=await runtime({outboundService:async request=>{
  if(request.url===provider+'/.well-known/openid-configuration')return Response.json({issuer:provider,authorization_endpoint:provider+'/authorize',token_endpoint:provider+'/token',jwks_uri:provider+'/jwks',response_types_supported:['code'],id_token_signing_alg_values_supported:['ES256'],token_endpoint_auth_methods_supported:['private_key_jwt'],rer_interfaces:['oidc-provider@1.0.0']})
  if(request.url===provider+'/.well-known/rer-provider')return Response.json({issuer:provider,version:1,interface:'oidc-provider@1',initiate:provider+'/initiate',redeem:provider+'/redeem',deregister:provider+'/deregister'})
  if(request.url===provider+'/redeem')return Response.json({issuer:provider,interface:'oidc-provider@1',origin,callback:origin+'/.well-known/rer-link/callback',sector_id:sector,client_id:'synthetic-pane-70'})
  if(request.url===provider+'/deregister')return Response.json({removed:true})
  throw Error('Unexpected network edge')
 }})
 let cookie
 const call=(path,body,session=cookie)=>app.request(path,{method:'POST',headers:{Cookie:session??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const get=path=>app.request(path,{headers:{Cookie:cookie??''}})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic connection owner'})).headers.get('set-cookie').split(';')[0]
  sector=(await (await get('/.well-known/rer-dependencies')).json()).sector_id
  let proofMail
  const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{proofMail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await native.requestStepUp(new Request(origin+'/auth/step-up',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{action:'providers:relink'})
  const proofToken=new URL(proofMail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  assert.equal((await call('/auth/confirm',{token:proofToken})).status,303)
  assert.equal((await call('/auth/dependencies/relink',{issuer:provider})).status,200)
  const linked=await call('/.well-known/rer-link/callback',{issuer:provider,interface:'oidc-provider@1',code:'synthetic-pane-71'},'')
  assert.equal(linked.status,200,await linked.clone().text())
  assert.equal((await (await get('/auth/dependencies/status')).json()).linked,true)
  assert.equal((await call('/auth/settings/identity',{idpSignIn:true})).status,200)
  const unlinked=await call('/auth/dependencies/unlink',{});assert.equal(unlinked.status,200,await unlinked.clone().text())
  assert.equal((await (await get('/auth/dependencies/status')).json()).linked,false)
  const history=await (await get('/api/pane/activity')).json(),connections=history.filter(row=>row.action==='connection.change')
  assert.ok(connections.length>=2);assert.ok(connections.every(row=>row.actor==='Synthetic connection owner'))
  assert.ok(history.some(row=>row.action==='settings.change'&&row.actor==='Synthetic connection owner'))
  assert.doesNotMatch(JSON.stringify(history),/synthetic-pane-70|synthetic-pane-71|private_key|client_assertion|test-session-key/)
 }finally{await app.mf.dispose()}
})

test('an oversized connection callback is refused before its whole body is read',async()=>{
 const stream={head:'{"interface":"oidc-provider@1","code":"synthetic-pane-72","padding":"',chunk:'synthetic-pane-73'.padEnd(1024,'0'),count:1024,tail:'"}'}
 const response=await f.request('/.well-known/rer-link/callback',{method:'POST',headers:{'Content-Type':'application/json'},stream})
 assert.equal(response.status,413)
 const read=Number(response.headers.get('x-test-body-read'));assert.ok(read<64*1024,`Read ${read} bytes of a 1 MiB body`)
})

test('AI-001: guided business facts stay private until the owner approves an edited draft', async () => {
 const app = await runtime({isolatedLive: true})
 const post = (path, fields, cookie = '', requestOrigin = origin) => app.request(path, {
  method: 'POST', headers: {Cookie: cookie, Origin: requestOrigin, 'Content-Type': 'application/x-www-form-urlencoded'},
  body: new URLSearchParams(fields), redirect: 'manual',
 })
 const get = (path, cookie = '') => app.request(path, {headers: {Cookie: cookie}})
 const name = 'Fern Harbor Plumbing'
 const services = [
  ['Drain clearing', 'Clear blocked kitchen & bathroom drains.', '85.25'],
  ['Tap repair', 'Repair dripping taps and worn handles.', '49.50'],
  ['Pipe inspection', 'Inspect accessible supply pipes.', '101.07'],
  ['Leak tracing', 'Trace leaks around sinks and fixtures.', '120.00'],
  ['Valve fitting', 'Fit a replacement shutoff valve.', '1000.00'],
  ['Pressure testing', 'Check water pressure at one fixture.', '0.00'],
 ]
 const hours = [
  ['Sunday', 'Closed'], ['Monday', '07:30-16:15'], ['Tuesday', '08:00-17:45'], ['Wednesday', 'Closed'],
  ['Thursday', '10:00-18:30'], ['Friday', '08:45-15:00'], ['Saturday', '09:00-12:30'],
 ]
 const guided = '/app/templates/guided'
 const answers = {name, description: 'Plumbing for homes in Fern Harbor.', area: 'Fern Harbor and Wren Point', currency: 'USD', timeZone: 'America/Denver', confirm: 'yes'}
 for (const [index, [label, description, price]] of services.entries()) {
  Object.assign(answers, {
   [`service.${index}.name`]: label, [`service.${index}.description`]: description, [`service.${index}.price`]: price,
  })
 }
 for (const [index, [, answer]] of hours.entries()) answers[`hours.${index}`] = answer
 try {
  const bootstrap = await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Fern Harbor owner'})
  assert.equal(bootstrap.status, 303)
  const ownerCookie = bootstrap.headers.get('set-cookie').split(';')[0]
  assert.equal((await post('/setup', {confirm: 'yes'}, ownerCookie)).status, 303)
  let delivered
  const auth = createOperatorAuth({db: app.db, config: {...settings, origin, local: true}, clientIp: () => '127.0.0.1',
   mailSender: {send: async message => {delivered = message; return {status: 'accepted', provider: 'test-network-edge', providerMessageId: null}}}})
  const invite = async role => {
   await auth.invite(new Request(origin + '/auth/invite', {method: 'POST', headers: {Host: new URL(origin).host, Origin: origin, Cookie: ownerCookie}}),
    {email: `fern-${role}@example.test`, displayName: `Fern Harbor ${role}`, role})
   const token = new URL(delivered.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
   const confirmed = await post('/auth/confirm', {token})
   assert.equal(confirmed.status, 303)
   return confirmed.headers.get('set-cookie').split(';')[0]
  }
  const adminCookie = await invite('admin'), memberCookie = await invite('member')
  const status = async () => (await get('/api/pane', ownerCookie)).json()

  assert.match(await (await get('/app', ownerCookie)).text(), /href="\/app\/templates#guided-draft"/)
  const catalog = await get('/app/templates', adminCookie)
  assert.equal(catalog.status, 200)
  const questionnaire = await catalog.text()
  assert.match(questionnaire, /Draft a site from your business facts/)
  assert.ok(questionnaire.includes(`action="${guided}"`))
  assert.match(questionnaire, /name="confirm" value="yes" required/)
  for (const [index, [day]] of hours.entries()) assert.ok(questionnaire.includes(`${day}<input name="hours.${index}"`))

  assert.equal((await post(guided, answers)).status, 303)
  assert.equal((await post(guided, answers, memberCookie)).status, 403)
  assert.equal((await post('/api/pane/templates/guided', answers, memberCookie)).status, 403)
  assert.equal((await post(guided, answers, adminCookie, 'https://elsewhere.invalid')).status, 403)
  const unconfirmed = await post(guided, {...answers, confirm: ''}, adminCookie)
  assert.equal(unconfirmed.status, 400)
  assert.match(await unconfirmed.text(), /Confirm that the business facts are ready/)
  const invalid = await post(guided, {...answers, 'hours.1': '18:00-07:00'}, adminCookie)
  assert.equal(invalid.status, 400)
  const error = await invalid.text()
  assert.match(error, /opening and later closing time for Monday/)
  assert.ok(error.includes(`name="name" value="${name}"`), 'The questionnaire retains answers after validation')
  assert.equal((await status()).draft, null)

  const submissions = await Promise.all([post(guided, answers, adminCookie), post(guided, answers, adminCookie)])
  assert.deepEqual(submissions.map(response => response.status).sort(), [303, 409])
  assert.match(submissions.find(response => response.status === 303).headers.get('location'), /^\/app\?notice=/)
  const {draft, live, approvals} = await status()
  assert.equal(live, null)
  assert.deepEqual(approvals, [])
  assert.deepEqual(draft.site.pages.map(page => page.title), [name, ...services.map(([label]) => label), 'Hours and service area'])
  const [homePage, ...remaining] = draft.site.pages
  const servicePages = remaining.slice(0, -1), hoursPage = remaining.at(-1)
  assert.deepEqual(draft.site.navigation.main[1].children, servicePages.map(page => ({label: page.title, page: page.slug})))
  assert.deepEqual(hoursPage.business.hours, hours.map(([, answer]) => answer === 'Closed' ? '' : answer))
  assert.equal(draft.site.automations.timeZone, answers.timeZone)
  const currency = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'})
  const clock = new Intl.DateTimeFormat('en-US', {hour: 'numeric', minute: '2-digit', timeZone: 'UTC'})
  const preview = page => `/preview/${draft.id}/${page.slug}`
  const publicPath = page => page === homePage ? '/site' : '/site/' + page.slug
  const readStructuredData = html => {
   const script = html.match(/<script type="application\/ld\+json">([^]*?)<\/script>/)
   assert.ok(script, 'Expected a JSON-LD script on the page')
   return JSON.parse(script[1])
  }
  const openingHours = hours.flatMap(([day, answer]) => {
   if (answer === 'Closed') return []
   const [opens, closes] = answer.split('-')
   return [{'@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${day}`, opens, closes}]
  })
  const assertHours = html => {
   for (const [day, answer] of hours) {
    const displayed = answer === 'Closed' ? answer : answer.split('-').map(time => clock.format(new Date(`2000-01-02T${time}:00Z`))).join(' – ')
    assert.ok(html.includes(`<dt>${day}</dt><dd>${displayed}</dd>`), day)
   }
   assert.ok(html.includes(answers.area))
   const data = readStructuredData(html)
   assert.equal(data['@type'], 'LocalBusiness')
   assert.equal(data.name, name)
   assert.deepEqual(data.openingHoursSpecification, openingHours)
  }
  const assertService = (html, page, [label, description, price]) => {
   const url = origin + publicPath(page)
   const data = readStructuredData(html)
   assert.equal(data['@type'], 'Service')
   assert.equal(data.name, label)
   assert.equal(data.description, description)
   assert.equal(data.url, url)
   assert.equal(data.provider.name, name)
   assert.equal(data.provider.openingHoursSpecification, undefined)
   assert.deepEqual(data.offers, [{'@type': 'Offer', name: label, price, priceCurrency: answers.currency, url}])
  }
  const previews = new Map()
  for (const [index, page] of draft.site.pages.entries()) {
   const signedOut = await get(preview(page))
   assert.equal(signedOut.status, 303)
   assert.equal((await get(preview(page), memberCookie)).status, 403)
   const response = await get(preview(page), ownerCookie)
   assert.equal(response.status, 200)
   assert.match(response.headers.get('x-robots-tag'), /noindex/)
   const html = await response.text()
   previews.set(page.slug, html)
   assert.match(html, /Draft preview/)
   const title = index === 0 ? name : `${page.title} | ${name}`
   assert.ok(html.includes(`<title>${title}</title>`))
   if (page === hoursPage) assertHours(html)
   else assert.match(html, /alt="Photo placeholder"/)
   const visitor = await get(publicPath(page))
   assert.equal(visitor.status, servicePages.includes(page) ? 404 : 200)
   assert.doesNotMatch(await visitor.text(), /Fern Harbor|Photo placeholder|application\/ld\+json/)
  }
  for (const [index, [label, description, price]] of services.entries()) {
   const page = servicePages[index]
   assert.deepEqual(page.business.prices, [{label, cents: Math.round(Number(price) * 100)}])
   assert.deepEqual(page.business.hours, Array(7).fill(''))
   const html = previews.get(page.slug)
   assert.ok(html.includes(description.replace(/&/g, '&amp;')))
   assert.ok(html.includes(`<dt>${label}</dt><dd>${currency.format(price)}</dd>`))
   assertService(html, page, services[index])
   assert.ok(previews.get(homePage.slug).includes(`href="./${page.slug}">${label}</a>`))
  }
  assert.equal((await get('/sitemap.xml')).status, 404)
  assert.equal(previews.get(homePage.slug).split(`>${answers.description}</p>`).length - 1, 1)

  const editedCopy = 'Plumbing for homes in Fern Harbor and Wren Point.'
  const homeEditor = await (await get('/app?page=home', adminCookie)).text()
  assert.ok(homeEditor.includes(`name="description" rows="2" maxlength="500">${answers.description}</textarea>`))
  const homeEdit = await post('/app/autosave', {base: draft.id, slug: 'home', description: editedCopy}, adminCookie)
  assert.equal(homeEdit.status, 200, await homeEdit.clone().text())
  const editedHome = await homeEdit.json()
  const service = servicePages[0], editedSummary = 'Clear blocked drains in kitchens and bathrooms.'
  const canvas = await (await get(`/app/canvas?page=${service.slug}`, adminCookie)).text()
  assert.match(canvas, /data-image-upload/)
  assert.ok(canvas.includes(currency.format(services[0][2])))
  const sections = structuredClone(service.sections)
  sections[0].blocks.find(block => block.id === 'description').text = editedSummary
  const photo = sections[0].blocks.find(block => block.kind === 'image')
  const png = await readFile('public/brand/icon-192.png')
  photo.text = 'Fictional business photo'
  photo.image = {...photo.image, src: 'data:image/png;base64,' + png.toString('base64'),
   width: png.readUInt32BE(16), height: png.readUInt32BE(20), alt: photo.text}
  const serviceEdit = await post('/app/autosave', {base: editedHome.id, slug: service.slug, pageId: service.id, sections: JSON.stringify(sections)}, adminCookie)
  assert.equal(serviceEdit.status, 200, await serviceEdit.clone().text())
  const edited = await serviceEdit.json()
  const editedPreview = await (await get(`/preview/${edited.id}/${service.slug}`, adminCookie)).text()
  assert.match(editedPreview, /alt="Fictional business photo"/)
  assertService(editedPreview, service, [service.title, editedSummary, services[0][2]])
  assert.doesNotMatch(await (await get('/site')).text(), /Fern Harbor/)
  assert.equal((await post('/app/publish', {revision: edited.id}, adminCookie)).status, 403)
  assert.equal((await status()).live, null)
  assert.match(await (await get('/app/sites', ownerCookie)).text(), /Approve &amp; publish/)
  assert.equal((await post('/app/publish', {revision: edited.id}, ownerCookie)).status, 303)
  const published = await status()
  assert.equal(published.live.id, edited.id)
  assert.deepEqual(published.approvals.map(({revision, action}) => ({revision, action})), [{revision: edited.id, action: 'publish'}])

  const liveHome = await (await get('/site')).text()
  assert.ok(liveHome.includes(`<p class="public-description">${editedCopy}</p>`))
  assert.ok(!liveHome.includes(answers.description))
  assert.match(liveHome, /alt="Photo placeholder"/)
  assert.equal((await get('/site?pane-image=photo-placeholder&width=0')).headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await (await get(publicPath(service) + '?pane-image=photo-placeholder&width=0')).arrayBuffer()), png)
  assertHours(await (await get('/site/hours')).text())
  for (const [index, page] of servicePages.entries()) {
   assert.ok(liveHome.includes(`href="${publicPath(page)}">${page.title}</a>`))
   const response = await get(publicPath(page))
   assert.equal(response.status, 200)
   const html = await response.text()
   assert.ok(html.includes(`<title>${page.title} | ${name}</title>`))
   assert.ok(html.includes(`<dt>${page.title}</dt><dd>${currency.format(services[index][2])}</dd>`))
   assertService(html, page, index === 0 ? [page.title, editedSummary, services[index][2]] : services[index])
  }
  assert.equal((await post(guided, {...answers, name: 'Unrelated Company'}, ownerCookie)).status, 409)
  assert.equal((await status()).draft.id, edited.id)

  const priceEdit = await post('/app/autosave', {base: edited.id, slug: 'hours', 'page.hours.business.prices': ''}, ownerCookie)
  assert.equal(priceEdit.status, 200, await priceEdit.clone().text())
  const afterPriceEdit = await priceEdit.json()
  assertHours(await (await get(`/preview/${afterPriceEdit.id}/hours`, ownerCookie)).text())

  const blankHours = Object.fromEntries(hours.map((_, index) => [`page.hours.business.hours.${index}`, '']))
  const close = await post('/app/autosave', {base: afterPriceEdit.id, slug: 'hours', ...blankHours}, ownerCookie)
  assert.equal(close.status, 200, await close.clone().text())
  const closed = await close.json()
  const closedPreview = await (await get(`/preview/${closed.id}/hours`, ownerCookie)).text()
  for (const [day] of hours) assert.ok(closedPreview.includes(`<dt>${day}</dt><dd>Closed</dd>`))
  assert.deepEqual(readStructuredData(closedPreview).openingHoursSpecification, [])
  assertHours(await (await get('/site/hours')).text())

  const removePrice = await post('/app/autosave', {base: closed.id, slug: service.slug, [`page.${service.slug}.business.prices`]: ''}, ownerCookie)
  assert.equal(removePrice.status, 200, await removePrice.clone().text())
  const unpriced = await removePrice.json()
  const unpricedPreview = await (await get(`/preview/${unpriced.id}/${service.slug}`, ownerCookie)).text()
  assert.equal(readStructuredData(unpricedPreview)['@type'], 'Service')
  assert.equal(readStructuredData(unpricedPreview).offers, undefined)
  assertService(await (await get(publicPath(service))).text(), service, [service.title, editedSummary, services[0][2]])

  const destination = await runtime({bindings: {SESSION_SECRET: 'separate-test-installation-'.repeat(4)}})
  try {
   const foreignPreview = await destination.request(`/preview/${unpriced.id}/hours`, {headers: {Cookie: ownerCookie}})
   assert.equal(foreignPreview.status, 303)
   assert.doesNotMatch(await (await destination.request('/site')).text(), /Fern Harbor/)
   assert.equal((await restore(destination.db, await exportData(app.db))).phase, 'complete')
   const snapshots = await destination.db.prepare('SELECT id, site, hash FROM pane_revisions WHERE id IN (?, ?)').bind(edited.id, unpriced.id).all()
   for (const expected of [edited, unpriced]) {
    const restored = snapshots.results.find(row => row.id === expected.id)
    assert.equal(restored.hash, expected.hash)
    assert.deepEqual(JSON.parse(restored.site), expected.site)
   }
   assertHours(await (await destination.request('/site/hours')).text())
   assertService(await (await destination.request(publicPath(service))).text(), service, [service.title, editedSummary, services[0][2]])
  } finally { await destination.mf.dispose() }
 } finally { await app.mf.dispose() }
})

test('starter layouts and duplicates retain editable content and shared published styles',async()=>{
 const f=await runtime();let owner
 const json=(path,body)=>f.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner??''},body:JSON.stringify(body),redirect:'manual'})
 const data=async()=>{const response=await f.request('/api/pane',{headers:{Cookie:owner}});assert.equal(response.status,200);return response.json()}
 try{
 const signed=await json('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Template owner'});assert.equal(signed.status,303);owner=signed.headers.get('set-cookie').split(';')[0]
 assert.equal((await f.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes',redirect:'manual'})).status,303)
 assert.equal((await json('/api/pane/prepare',{site:fixture})).status,200)

 const layouts=['landing','service','team','menu','pricing','faq','location']
 for(const layout of layouts){
  await json('/api/pane/prepare',{site:fixture})
  const templatePages=[...fixture.pages.map(page=>({id:page.slug,slug:page.slug,title:page.title})),{id:'synthetic-pane-template-'+layout,slug:'template-'+layout,title:'Template page',layout}]
  const applied=await f.request('/app/prepare',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:(await data()).draft.id,structure:JSON.stringify({pages:templatePages,folders:[],home:'home',notFound:''})}),redirect:'manual'});assert.equal(applied.status,303)
  const collections=(await data()).draft.site.collections;assert.ok(Array.isArray(collections),'Every template starts with collection schemas');assert.deepEqual(collections.map(collection=>collection.title).sort(),['Projects','Services','Team'],'Every template starts with editable collection schemas');assert.ok(collections.every(collection=>collection.items.length===0),'Template collections invent no business records')
  for(const collection of collections)assert.ok(collection.fields.length>0,'Starter collections contain typed editable fields')
 }
 const pages=fixture.pages.map(page=>({id:page.id??page.slug,slug:page.slug,title:page.title}))
 for(const layout of layouts)pages.push({id:'synthetic-pane-'+layout,slug:'starter-'+layout,title:'Starter '+layout,layout})
 pages.push({id:'synthetic-pane-copy',slug:'services-copy',title:'Services copy',sourceId:'services'})
 const save=await f.request('/app/prepare',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:(await data()).draft.id,structure:JSON.stringify({pages,folders:[],home:'home',notFound:''})}),redirect:'manual'})
 assert.equal(save.status,303,await save.text())
 const draft=(await data()).draft
 for(const layout of layouts){const page=draft.site.pages.find(page=>page.slug==='starter-'+layout);assert.equal(page.layout,layout);assert.ok(page.body.includes('\n\n'))}
 const source=draft.site.pages.find(page=>page.slug==='services'),copy=draft.site.pages.find(page=>page.slug==='services-copy')
 assert.equal(copy.body,source.body);assert.notEqual(copy.id,source.id??source.slug)
 assert.equal((await json('/api/pane/publish',{revision:draft.id})).status,200)
 for(const slug of [...layouts.map(layout=>'starter-'+layout),'services-copy']){
  const response=await f.request('/site/'+slug);assert.equal(response.status,200)
  const html=await response.text();assert.match(html,/class="public-site"/);assert.match(html,/pane.css/);assert.match(html,/pane-tooltip.js/)
  if(slug==='starter-faq')assert.match(html,/<details><summary>/)
  else if(slug.startsWith('starter-'))assert.match(html,/<section><h2>/)
 }
 const changed=structuredClone(draft.site);changed.pages.find(page=>page.slug==='services-copy').body='An independent duplicate.'
 const edit=await (await json('/api/pane/prepare',{site:changed,base:draft.id})).json()
 assert.equal(edit.site.pages.find(page=>page.slug==='services').body,source.body)
 assert.equal((await json('/api/pane/prepare',{site:{...changed,pages:changed.pages.map(page=>({...page,layout:'unsupported'}))}})).status,400)
 }finally{await f.mf.dispose()}
})

test('page review binds the exact content and selective owner approval keeps other drafts and records an immutable revision',async()=>{
 const base=await (await json('/api/pane/prepare',{site:fixture})).json()
 await json('/api/pane/publish',{revision:base.id})
 const site=structuredClone(fixture);site.pages[1].body='Reviewed studio change.';site.pages[2].body='Unfinished service draft.'
 const draft=await (await json('/api/pane/prepare',{site,base:base.id})).json()
 const card=async()=>(await f.request('/app?page=about',{headers:{Cookie:owner}})).text()
 assert.match(await card(),/To publish this page alone, at once or at a set time, choose “Send page for review” first\./)
 const request=await json('/api/pane/page-request-review',{base:draft.id,page:'about'})
 assert.equal(request.status,200,await request.clone().text());const review=await request.json()
 assert.match(await card(),/“Approve this page” publishes this page alone, at once\./)
 assert.equal((await json('/api/pane/page-publish',{base:draft.id,page:'about',request:review.id},member)).status,403)
 const publish=await json('/api/pane/page-publish',{base:draft.id,page:'about',request:review.id})
 assert.equal(publish.status,200,await publish.clone().text());const live=await publish.json(),after=await data()
 assert.equal(live.site.pages[1].body,'Reviewed studio change.')
 assert.equal(live.site.pages[2].body,fixture.pages[2].body)
 assert.equal(after.draft.site.pages[2].body,'Unfinished service draft.')
 assert.equal(after.approvals[0].revision,live.id)
 assert.deepEqual(after.revisions.find(row=>row.id===draft.id).site,draft.site)
 assert.ok((await (await f.request('/site/about')).text()).includes('Reviewed studio change.'))
 assert.ok(!(await (await f.request('/site/services')).text()).includes('Unfinished service draft.'))
 const stale=await json('/api/pane/page-publish',{base:draft.id,page:'about',request:review.id});assert.equal(stale.status,409)
 const changed=structuredClone(after.draft.site);changed.pages[1].body='Changed after review.'
 const newer=await (await json('/api/pane/prepare',{site:changed,base:after.draft.id})).json()
 assert.equal((await json('/api/pane/page-publish',{base:newer.id,page:'about',request:review.id})).status,400)
 assert.equal((await json('/api/pane/page-request-review',{base:draft.id,page:'about'})).status,409)
 const requested=await (await json('/api/pane/page-request-review',{base:newer.id,page:'about'})).json()
 const concurrent=await Promise.all([json('/api/pane/page-publish',{base:newer.id,page:'about',request:requested.id}),json('/api/pane/page-publish',{base:newer.id,page:'about',request:requested.id})])
 assert.deepEqual(concurrent.map(response=>response.status).sort(),[200,409],'Only one concurrent approval can consume the opened draft')
})

test('US business defaults render Denver hours, currency, phone, address and Sunday calendars and owners can change the formats',async()=>{
 const site=structuredClone(fixture)
 site.automations={timeZone:'America/Denver',banners:[]}
 site.pages[3].business={hours:['','09:00-17:00','09:00-17:00','09:00-17:00','09:00-17:00','09:00-17:00',''],prices:[{label:'Consultation',cents:12550}],phone:'3035550123',street:'10 Main Street',city:'Denver',region:'CO',postal:'80202',country:'United States'}
 let draft=await (await json('/api/pane/prepare',{site})).json()
 await json('/api/pane/publish',{revision:draft.id})
 let html=await (await f.request('/site/hours')).text()
 for(const value of ['America/Denver','9:00 AM','5:00 PM','$125.50','(303) 555-0123','Denver, CO 80202','title="Sunday"'])assert.ok(html.includes(value),value)
 assert.ok(html.indexOf('title="Sunday"')<html.indexOf('title="Monday"'))
 assert.equal((await data()).timeZone,'America/Denver')
 const changed={...site,locale:{locale:'en-GB',currency:'GBP',phoneFormat:'international',addressFormat:'international',weekStart:1}}
 draft=await (await json('/api/pane/prepare',{site:changed})).json()
 assert.ok((await (await f.request('/site/hours')).text()).includes('$125.50'),'Draft formatting cannot change live content')
 await json('/api/pane/publish',{revision:draft.id})
 html=await (await f.request('/site/hours')).text()
 for(const value of ['£125.50','+1 303 555 0123','80202 Denver','lang="en-GB"'])assert.ok(html.includes(value),value)
 assert.ok(html.indexOf('title="Monday"')<html.indexOf('title="Sunday"'))
 assert.equal((await data()).locale,'en-GB')
 for(const [phone,link] of [['020 7946 0018','tel:02079460018'],['+44 (0)20 7946 0018','tel:+442079460018'],['03 5550 1234 ext. 7','tel:0355501234;ext=7']]){
  const pages=changed.pages.map(page=>page.business?{...page,business:{...page.business,phone}}:page)
  draft=await (await json('/api/pane/prepare',{site:{...changed,pages}})).json()
  assert.equal((await json('/api/pane/publish',{revision:draft.id})).status,200)
  assert.ok((await (await f.request('/site/hours')).text()).includes(`<a href="${link}">${phone}</a>`),phone)
 }
 // A New Zealand company has its own language and money.
 draft=await (await json('/api/pane/prepare',{site:{...changed,locale:{...changed.locale,locale:'en-NZ',currency:'NZD'}}})).json()
 assert.equal((await json('/api/pane/publish',{revision:draft.id})).status,200)
 html=await (await f.request('/site/hours')).text()
 for(const value of ['$125.50','lang="en-NZ"'])assert.ok(html.includes(value),value)
 assert.equal((await data()).live.site.locale.currency,'NZD')
 for(const bad of [{locale:{...changed.locale,currency:'invalid'}},{pages:site.pages.map(page=>page.business?{...page,business:{...page.business,hours:['bad']}}:page)}])assert.equal((await json('/api/pane/prepare',{site:{...site,...bad}})).status,400)
})

test('unconfigured contact refuses a direct submission without verification or an inbox row',async()=>{
 let attempts=0
 const app=await runtime({bindings:{TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET:''},observeOutbound:()=>attempts++})
 try{
  const post=(path,data,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(data)})
  const boot=await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Studio owner'})
  assert.equal(boot.status,303)
  const cookie=boot.headers.get('set-cookie').split(';')[0]
  const draft=await (await post('/api/pane/prepare',{site:fixture},cookie)).json()
  assert.equal((await post('/api/pane/publish',{revision:draft.id},cookie)).status,200)
  const body=new URLSearchParams({idempotency:crypto.randomUUID(),name:'Avery Cooper',email:'avery@example.test',message:'Can you cater our opening?'})
  const refused=await app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body})
  assert.equal(refused.status,503)
  assert.equal(attempts,0)
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS total FROM pane_messages').first()).total,0)
  // The owner learns it without opening the live page.
  const {formStatus}=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
  assert.deepEqual([formStatus.state,formStatus.pages],['closed',['contact']])
  assert.match(formStatus.reason,/TURNSTILE_SITE_KEY and TURNSTILE_SECRET/)
  const inbox=await (await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text()
  assert.match(inbox,/data-form-status="closed"/);assert.ok(inbox.includes(formStatus.next));assert.doesNotMatch(inbox,/inbox is clear/)
 }finally{await app.mf.dispose()}
})

for(const [state,bindings] of [['closed',{TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET:''}],['closed without its secret',{TURNSTILE_SECRET:''}],['open',{}]])test(`every kind of form shows a notice instead of questions and a Send button only while it is closed: ${state}`,async t=>{
 const {app,cookie,call,site,submit}=await formFixture({photo:true,bindings});t.after(()=>app.mf.dispose())
 const owner=async(path,input)=>{const response=await call('/api/pane/'+path,input,cookie);assert.equal(response.status,200,await response.clone().text());return response.json()}
 // The contact form Pane brings, a form with uploads on a page and on Contact, places on an event and comments on a post.
 const draft=await owner('prepare',{site:{...site,blogs:[{id:'news',title:'News',prefix:'news'}],pages:[...site.pages,{slug:'write',title:'Write to us',body:'We read everything.',kind:'contact'}]}})
 await owner('publish',{revision:draft.id})
 const {base,posts:[post]}=await owner('posts/save',{base:draft.id,blog:'news',byline:'The workshop',authorSlug:'workshop',excerpt:'',content:{slug:'story',title:'Our story',body:'We began small.'}})
 const ready=await owner('posts/submit',{base,id:post.id})
 await owner('posts/publish',{base:ready.base,id:post.id,review:ready.posts[0].review})
 await owner('comments/settings',{blog:'news',enabled:'on',approval:'on',closeDays:0})
 const starts=Date.now()+30*86400000,event=crypto.randomUUID(),local=at=>new Date(at).toISOString().slice(0,16)
 await app.db.prepare("INSERT INTO pane_events(id,page,title,zone,dates,starts_at,ends_at,closes_at,places,currency,payments,questions,offer_hours,state,created_at,updated_at) VALUES(?,'hours','Chair class','Etc/UTC',?,?,?,?,4,'USD','[]','[]',48,'open',0,0)")
  .bind(event,JSON.stringify([{start:local(starts),end:local(starts+7200000)}]),starts,starts+7200000,starts).run()
 for(const path of ['about','contact','write','hours?place='+event,'news/story']){
  const response=await app.request('/site/'+path),html=await response.text()
  assert.equal(response.status,200,path);assert.match(response.headers.get('cache-control'),/no-store/,'A form opens with the next page load')
  const shown=[/data-form-closed/,/spam check is still being set up/,/<button[^>]*type="submit"/,/<textarea|type="file"|type="email"/,/data-turnstile-key="synthetic-pane-1"/,/pane-turnstile\.js/].map(part=>part.test(html))
  assert.deepEqual(shown,state==='open'?[false,false,true,true,true,true]:[true,true,false,false,false,path.startsWith('hours')],path)
 }
 // A draft preview says nothing about the live form, and its Send button stays off as before.
 assert.doesNotMatch(await (await app.request('/preview/'+draft.id+'/write',{headers:{Cookie:cookie}})).text(),/data-form-closed/)
 // Somebody who opened the page earlier and sends now is still told, also with an answer to correct.
 if(state!=='open'){
  assert.equal((await submit('contact')).status,503)
  const wrong=await submit('contact',{email:'nobody'});assert.equal(wrong.status,400);assert.match(await wrong.text(),/data-form-closed/)
 }
})

test('form protection refuses and separately counts honeypot, per-form bursts and invalid provider proofs',async()=>{
 const binding=form=>createHash('sha256').update(form).digest('hex')
 let now=Date.parse('2026-10-26T08:06:59.000Z')
 let answer={success:true,hostname:new URL(origin).hostname,action:'pane-contact',cdata:binding('contact')},calls=0,unavailable=false
 const app=await runtime({now:()=>now,turnstile:async(_request,fields)=>{
  calls++;assert.equal(fields.get('secret'),'synthetic-pane-2');assert.ok(fields.get('idempotency_key'))
  return unavailable?new Response(null,{status:503}):Response.json(answer)
 }})
 try{
  const boot=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic designer'})})
  const cookie=boot.headers.get('set-cookie').split(';')[0]
  assert.equal((await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const post=(path,body)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const site=structuredClone(fixture);site.pages.push({...site.pages.find(p=>p.slug==='contact'),slug:'requests/quote',kind:'contact'})
  const rev=await(await post('/api/pane/prepare',{site})).json();assert.equal((await post('/api/pane/publish',{revision:rev.id})).status,200)
  const send=(fields={},slug='contact')=>app.request('/site/'+slug,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:crypto.randomUUID(),name:'Synthetic visitor',email:'synthetic-pane@example.test',message:'Private rejected words','cf-turnstile-response':'synthetic-pane-3',...fields})})
  assert.equal((await send({website:'synthetic-pane-4'})).status,403);assert.equal(calls,0)
  for(const proof of [{success:false},{hostname:'elsewhere.example.test'},{action:'other'},{cdata:'quote'}]){
   answer={success:true,hostname:new URL(origin).hostname,action:'pane-contact',cdata:binding('contact'),...proof}
   assert.equal((await send()).status,403)
  }
  assert.equal((await send({'cf-turnstile-response':''})).status,403)
  unavailable=true;assert.equal((await send()).status,503);unavailable=false
  answer={success:true,hostname:new URL(origin).hostname,action:'pane-contact',cdata:binding('contact')}
  const id=crypto.randomUUID();assert.equal((await send({idempotency:id})).status,303);assert.equal((await send({idempotency:id})).status,303)
  const rows=await app.db.prepare('SELECT * FROM pane_messages').all();assert.equal(rows.results.length,1);assert.equal(rows.results[0].id,id)
  // Each form has an independent bucket. Rejected bot proofs cannot bypass it.
  let status
  for(let index=0;index<20;index++)status=(await send({'cf-turnstile-response':''})).status
  assert.equal(status,429)
  answer.cdata=binding('requests/quote');assert.equal((await send({},'requests/quote')).status,303)
  // Crossing a minute opens a fresh bucket, even after the previous one refused a burst.
  now+=60_000
  assert.equal((await send({'cf-turnstile-response':''})).status,403)
  for(let index=1;index<20;index++)assert.equal((await send({'cf-turnstile-response':''})).status,403)
  assert.equal((await send({'cf-turnstile-response':''})).status,429)
  const rejected=(await app.db.prepare('SELECT * FROM pane_form_rejections').all()).results
  for(const reason of ['honeypot','turnstile','rate','unavailable'])assert.ok(rejected.some(r=>r.reason===reason),reason)
  assert.doesNotMatch(JSON.stringify(rejected),/Private rejected words|synthetic-pane@example.test|synthetic-pane-3/)
  const review=await(await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text()
  assert.match(review,/Spam protection review/);assert.match(review,/honeypot/);assert.match(review,/turnstile/)
  assert.equal((await app.request('/api/pane')).status,401)
  const contact=await app.request('/site/contact');assert.match(contact.headers.get('content-security-policy'),/frame-src https:\/\/challenges.cloudflare.com/)
  assert.match(await contact.text(),/data-turnstile-key="synthetic-pane-1"/)
 }finally{await app.mf.dispose()}
})

for(const isolatedLive of [true,false])test(`the bare address leads a visitor to the published website and staff still sign in and publish, ${isolatedLive?'with':'without'} separate live storage`,async t=>{
 const app=await runtime({isolatedLive});t.after(()=>app.mf.dispose())
 const visit=(path,init)=>app.request(path,{redirect:'manual',...init})
 const lobby=async(words,init)=>{const response=await visit('/',init);assert.equal(response.status,200);assert.match(await response.text(),words)}
 await lobby(/Finish setup/)
 const boot=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})})
 const cookie=boot.headers.get('set-cookie').split(';')[0]
 const post=(path,body)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const publish=async site=>{const {id}=await(await post('/api/pane/prepare',{site})).json();const response=await post('/api/pane/publish',{revision:id});assert.equal(response.status,200,await response.clone().text())}
 // Nothing is live yet, so the address still offers staff the way in.
 await lobby(/Sign in/)
 await publish(fixture)
 for(const init of [undefined,{method:'HEAD'},{headers:{Cookie:cookie}}]){
  const response=await visit('/?utm_source=van',init)
  assert.equal(response.status,302);assert.equal(response.headers.get('location'),origin+'/site?utm_source=van');assert.equal(response.headers.get('cache-control'),'no-store')
 }
 assert.match(await(await visit('/site?utm_source=van')).text(),new RegExp(fixture.pages[0].title))
 assert.equal((await visit('/',{method:'POST'})).status,405)
 // Staff open the workspace or the sign-in page as before, and what they publish is what the address leads to.
 assert.equal((await visit('/signin')).status,200)
 assert.equal((await visit('/app',{headers:{Cookie:cookie}})).status,200)
 const next=structuredClone(fixture);next.pages[0].title='Open again from Monday'
 await publish(next)
 assert.match(await(await visit(new URL((await visit('/')).headers.get('location')).pathname)).text(),/Open again from Monday/)
 if(!isolatedLive)return
 await app.db.prepare('ALTER TABLE oa_bootstrap RENAME TO synthetic_unavailable').run()
 assert.equal((await visit('/')).headers.get('location'),origin+'/site','The website stays reachable while the workspace database is away')
})

test('published snapshot and queued forms survive missing workspace tables and drain once after recovery',async()=>{
 const app=await runtime({isolatedLive:true})
 try{
  const boot=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})})
  const cookie=boot.headers.get('set-cookie').split(';')[0]
  const post=(path,body)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const site=structuredClone(fixture)
  const prepared=await(await post('/api/pane/prepare',{site})).json()
  assert.equal((await post('/api/pane/publish',{revision:prepared.id})).status,200)
  // Make the real D1 content and intake tables unavailable after publication.
  await app.db.prepare('ALTER TABLE pane_revisions RENAME TO synthetic_pane_unavailable_revisions').run()
  await app.db.prepare('ALTER TABLE pane_messages RENAME TO synthetic_pane_unavailable_messages').run()
  for(const page of site.pages){
   const response=await app.request(page.slug==='home'?'/site':'/site/'+page.slug)
   assert.equal(response.status,200);assert.match(await response.text(),new RegExp(page.title))
  }
  assert.equal((await app.request('/sitemap.xml')).status,200)
  const id=crypto.randomUUID(),send=()=>app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:id,name:'Synthetic visitor',email:'synthetic-pane@example.test',message:'Queued through the outage','cf-turnstile-response':'synthetic-pane-3'})})
  assert.equal((await send()).status,303);assert.equal((await send()).status,303)
  assert.equal((await app.db.prepare('SELECT * FROM synthetic_pane_unavailable_messages').all()).results.length,0)
  await app.db.prepare('ALTER TABLE synthetic_pane_unavailable_revisions RENAME TO pane_revisions').run()
  await app.db.prepare('ALTER TABLE synthetic_pane_unavailable_messages RENAME TO pane_messages').run()
  for(let index=0;index<2;index++){
   const event=await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:'* * * * *'});assert.equal(event.outcome,'ok')
   const rows=(await app.db.prepare('SELECT * FROM pane_messages').all()).results
   assert.equal(rows.length,1);assert.equal(rows[0].id,id);assert.equal(rows[0].message,'Queued through the outage')
  }
  assert.equal((await send()).status,303)
  await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:'* * * * *'})
  assert.equal((await app.db.prepare('SELECT * FROM pane_messages').all()).results.length,1)
 }finally{await app.mf.dispose()}
})

test('policy starters name actual services, remain editable drafts and require owner publication',async()=>{
 const app=await runtime()
 try{
  const boot=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})})
  const cookie=boot.headers.get('set-cookie').split(';')[0]
  const post=(path,body,who=cookie)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:who,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const site={...fixture,styles:{body:'adobe:synthetic-pane-body',adobe:{project:'syn0001',families:['synthetic-pane-body'],authorized:true}},analytics:{ga4:'G-SYNTH12345',vane:{origin:'https://vane.example.test',site:'synthetic-pane-1'}}}
  const draft=await(await post('/api/pane/prepare',{site})).json();await post('/api/pane/publish',{revision:draft.id})
  assert.equal((await post('/api/pane/policies/generate',{base:draft.id},'')).status,401)
  const generated=await(await post('/api/pane/policies/generate',{base:draft.id})).json()
  assert.equal(generated.site.pages.length,site.pages.length+3)
  const privacy=generated.site.pages.find(p=>p.slug==='privacy-policy')
  for(const name of ['Google Analytics 4 (GA4)','Vane','Cloudflare Turnstile','name, email address and message','not legal advice','Rejected form content retention is off by default','30 days','legal hold','excluded from installation archives'])assert.ok(privacy.body.includes(name),name)
  assert.ok(privacy.body.includes(site.styles.adobe.project),'The policy draft identifies the owner-connected Adobe project')
  assert.doesNotMatch(privacy.body,/HubSpot|Orbit|Meta Pixel|Mailchimp/,'Unconnected services are never invented')
  assert.equal((await app.request('/site/privacy-policy')).status,404)
  const edited=await(await post('/api/pane/prepare',{base:generated.id,site:{...generated.site,pages:generated.site.pages.map(p=>p.slug==='privacy-policy'?{...p,body:p.body+'\n\nContact our business at the studio.'}:p)}})).json()
  assert.equal((await post('/api/pane/policies/generate',{base:edited.id})).status,400,'Regeneration does not overwrite reviewed text')
  await post('/api/pane/publish',{revision:edited.id})
  for(const slug of ['privacy-policy','terms','accessibility']){
   const response=await app.request('/site/'+slug);assert.equal(response.status,200);assert.match(await response.text(),/Starter for owner review — not legal advice/)
  }
  assert.match(await(await app.request('/site/privacy-policy')).text(),/Contact our business at the studio/)
 }finally{await app.mf.dispose()}
})

test('ownership handover atomically grants the business owner, demotes the designer and permits immediate revocation',async()=>{
 const app=await runtime();let mail
 const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 const request=cookie=>new Request(origin+'/auth/invite',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host,Cookie:cookie??''}})
 const post=(path,body,cookie)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(body)})
 const confirm=async()=>{const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token');const response=await post('/auth/confirm',{token});assert.equal(response.status,303,await response.clone().text());return response.headers.get('set-cookie').split(';')[0]}
 const signIn=async email=>{await native.requestMagicLink(request(),{email,returnTo:'/app'});return confirm()}
 try{
  const boot=await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic designer'}),original=boot.headers.get('set-cookie').split(';')[0]
  let designer=original
  const prepared=await(await post('/api/pane/prepare',{site:fixture},designer)).json();await post('/api/pane/publish',{revision:prepared.id},designer)
  const clients=[]
  for(const n of [1,2]){
   const email='synthetic-pane-business-'+n+'@example.test';await native.invite(request(designer),{email,displayName:'Synthetic business '+n,role:'member'})
   const cookie=await confirm(),person=await app.db.prepare('SELECT id FROM oa_operators WHERE email=?').bind(email).first();clients.push({email,id:person.id,cookie})
  }
  const input=client=>({operatorId:client.id,email:client.email,confirm:'transfer-ownership'})
  assert.equal((await post('/api/pane/ownership/transfer',input(clients[0]),'')).status,401)
  assert.equal((await post('/api/pane/ownership/transfer',input(clients[0]),clients[0].cookie)).status,403)
  assert.equal((await post('/api/pane/ownership/transfer',input(clients[0]),designer)).status,400,'Bootstrap alone has no fresh native proof')
  designer=await signIn(settings.OWNER_EMAIL)
  assert.equal((await post('/api/pane/ownership/transfer',{...input(clients[0]),confirm:''},designer)).status,400)
  assert.equal((await post('/api/pane/ownership/transfer',{...input(clients[0]),email:'other@example.test'},designer)).status,400)
  const minted=await(await post('/api/pane/tokens/create',{name:'synthetic-pane-1',scopes:['status:read']},designer)).json()
  const race=await Promise.all(clients.map(client=>post('/api/pane/ownership/transfer',input(client),designer)))
  assert.equal(race.filter(r=>r.status===200).length,1);assert.ok(race.filter(r=>r.status!==200).every(r=>[400,401,403,409].includes(r.status)))
  const changed=await race.find(r=>r.status===200).json(),business=clients.find(c=>c.id===changed.owner)
  assert.deepEqual(changed.designerRoles,['editor'])
  assert.equal((await app.request('/api/pane',{headers:{Cookie:designer}})).status,401,'All previous designer sessions are fenced')
  assert.equal((await app.request('/api/pane',{headers:{Authorization:'Bearer '+minted.token}})).status,401,'Pre-transfer agent tokens are fenced')
  assert.equal((await app.request('/api/pane',{headers:{Cookie:business.cookie}})).status,401,'Business user must sign in with their new authority')
  const businessCookie=await signIn(business.email),editor=await signIn(settings.OWNER_EMAIL)
  const ownerData=await(await app.request('/api/pane',{headers:{Cookie:businessCookie}})).json(),editorData=await(await app.request('/api/pane',{headers:{Cookie:editor}})).json()
  assert.equal(ownerData.role,'owner');assert.equal(editorData.roleLabel,'editor')
  assert.equal((await post('/api/pane/prepare',{base:editorData.draft.id,site:{...fixture,description:'Designer draft after handover'}},editor)).status,200)
  for(const path of ['/api/pane/publish','/api/pane/roles/set','/api/pane/team/revoke'])assert.equal((await post(path,{},editor)).status,403,path)
  assert.equal(editorData.messages.length,0);assert.equal(editorData.activity,undefined)
  const history=await(await app.request('/api/pane/activity',{headers:{Cookie:businessCookie}})).json()
  assert.ok(history.filter(row=>row.subject.startsWith('person:')&&row.actor==='Synthetic designer').length>=2,'Promotion and demotion retain the transfer actor')
  assert.equal((await post('/api/pane/team/revoke',{operatorId:changed.designer,confirm:'revoke-access'},businessCookie)).status,200)
  assert.equal((await app.request('/api/pane',{headers:{Cookie:editor}})).status,401,'Revocation takes effect on the next request')
  assert.equal((await app.db.prepare("SELECT COUNT(*) AS total FROM oa_operators WHERE role='owner' AND status='active'").first()).total,1)
 }finally{await app.mf.dispose()}
})

test('person privacy finds three enquiries, exports portable records, atomically erases and fences old account backups',async()=>{
 const app=await runtime();let mail
 const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 const post=(path,body,cookie)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(body)})
 const req=cookie=>new Request(origin+'/auth/invite',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host,Cookie:cookie??''}})
 const consume=async()=>{const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token');const response=await post('/auth/confirm',{token});assert.equal(response.status,303);return response.headers.get('set-cookie').split(';')[0]}
 try{
  let ownerCookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  await native.requestMagicLink(req(),{email:settings.OWNER_EMAIL});ownerCookie=await consume()
  await native.invite(req(ownerCookie),{email:'synthetic-pane-person@example.test',displayName:'Synthetic person',role:'member'});const personCookie=await consume()
  const draft=await(await post('/api/pane/prepare',{site:fixture},ownerCookie)).json();await post('/api/pane/publish',{revision:draft.id},ownerCookie)
  const ids=[]
  for(const email of ['synthetic-pane-person@example.test','SYNTHETIC-PANE-PERSON@example.test','synthetic-pane-person@example.test','synthetic-pane-other@example.test']){
   const id=crypto.randomUUID();ids.push(id)
   assert.equal((await app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:id,name:'Synthetic person',email,message:'Synthetic private message '+id,'cf-turnstile-response':'synthetic-pane-3'})})).status,303)
  }
  await post('/api/pane/messages/reply',{id:ids[0],idempotency:crypto.randomUUID(),subject:'Your enquiry',body:'Synthetic response',confirm:'send-reply'},ownerCookie)
  assert.equal((await post('/api/pane/form-notices',{form:'native:contact',recipients:'Synthetic-Pane-Person@example.test, synthetic-pane-other@example.test'},ownerCookie)).status,200)
  const input={email:' SYNTHETIC-PANE-PERSON@example.test '}
  assert.equal((await post('/api/pane/privacy/find',input,personCookie)).status,403)
  const found=await(await post('/api/pane/privacy/find',input,ownerCookie)).json()
  assert.deepEqual(found.emailedForms,['native:contact'])
  assert.equal(found.messages.length,3);assert.equal(found.replies.length,1);assert.equal(found.accounts.length,1);assert.deepEqual(found.crmDeliveries,[])
  const exported=await post('/api/pane/privacy/export',input,ownerCookie)
  assert.equal(exported.headers.get('content-disposition'),'attachment; filename="pane-person.json"')
  const portable=await exported.json();assert.equal(portable.messages.length,3);assert.doesNotMatch(JSON.stringify(portable),/token_hash|SESSION_SECRET|test-session-key/)
  const older=await exportData(app.db)
  assert.equal((await post('/api/pane/privacy/erase',{...input,confirm:''},ownerCookie)).status,400)
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS total FROM pane_messages').first()).total,4,'Missing confirmation makes no partial deletion')
  const erased=await post('/api/pane/privacy/erase',{...input,confirm:'erase-person-data'},ownerCookie)
  assert.equal(erased.status,200,await erased.clone().text());assert.equal((await erased.json()).erasedMessages,3)
  const after=await(await post('/api/pane/privacy/find',input,ownerCookie)).json()
  for(const field of ['messages','replies','accounts','externalIdentities','credentials','activity','emailedForms'])assert.equal(after[field].length,0,field)
  assert.equal((await app.db.prepare('SELECT recipients FROM pane_form_notices').first()).recipients,'["synthetic-pane-other@example.test"]','Nobody is emailed after their data was erased')
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS total FROM pane_messages').first()).total,1,'Other people are preserved')
  assert.equal((await app.request('/api/pane',{headers:{Cookie:personCookie}})).status,401)
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS total FROM pane_erased_messages WHERE id IN (?,?,?)').bind(...ids.slice(0,3)).first()).total,3)
  const later=await exportData(app.db),restored=await runtime(),old=await runtime()
  try{assert.equal((await restore(restored.db,later)).phase,'complete');await assert.rejects(restore(old.db,older,later),/erased_row|erasure_epoch/)}finally{await restored.mf.dispose();await old.mf.dispose()}
  assert.equal((await post('/api/pane/privacy/erase',{email:settings.OWNER_EMAIL,confirm:'erase-person-data'},ownerCookie)).status,400,'An active owner account cannot be erased')
 }finally{await app.mf.dispose()}
})

test('person erasure includes pending durable enquiries and prevents their recovery delivery',async()=>{
 const {app,submit}=await formFixture({isolatedLive:true,marketing:true});let mail
 const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 const post=(path,body,cookie)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),cookie=(await post('/auth/confirm',{token})).headers.get('set-cookie').split(';')[0]
  const id=crypto.randomUUID(),email=['synthetic-pane-pending','example.test'].join('@')
  assert.equal((await submit('contact',{email,email_marketing:'yes'},undefined,id)).status,303)
  const found=await(await post('/api/pane/privacy/find',{email},cookie)).json();assert.equal(found.queued.length,1);assert.equal(found.messages.length,0);assert.deepEqual(found.marketingConsents[0].choices.map(choice=>[choice.channel,choice.granted]),[['email',true],['sms',false]])
  const exported=await post('/api/pane/privacy/export',{email},cookie);assert.equal(exported.status,200);assert.deepEqual((await exported.json()).marketingConsents,found.marketingConsents)
  const erased=await post('/api/pane/privacy/erase',{email,confirm:'erase-person-data'},cookie);assert.equal(erased.status,200,await erased.clone().text())
  assert.equal((await(await post('/api/pane/privacy/find',{email},cookie)).json()).queued.length,0)
  assert.equal((await submit('contact',{email,sms_marketing:'yes'},undefined,id)).status,303)
  assert.deepEqual((await(await post('/api/pane/privacy/find',{email},cookie)).json()).marketingConsents,[])
  await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:'* * * * *'})
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS total FROM pane_messages').first()).total,0)
  assert.ok(await app.db.prepare('SELECT id FROM pane_erased_messages WHERE id=?').bind(id).first())
 }finally{await app.mf.dispose()}
})

test('published promotions target selected pages while invalid settings and unauthorized changes stay fenced',async()=>{
 const app=await runtime()
 const post=(path,body,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try {
  const boot=await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic promotion owner'}),cookie=boot.headers.get('set-cookie').split(';')[0]
  const site=structuredClone(fixture)
  site.promotion={title:'Studio news',text:'Read our latest news.',pages:['home','about'],days:7,delay:10,scroll:50,exit:true,link:'/site/contact',label:'Contact us',start:'2026-11-01T08:00',end:'2026-11-02T08:00'}
  const clean=await(await post('/api/pane/prepare',{site:fixture},cookie)).json();await post('/api/pane/publish',{revision:clean.id},cookie)
  const prepared=await post('/api/pane/prepare',{site},cookie);assert.equal(prepared.status,200,await prepared.clone().text());const draft=await prepared.json()
  assert.doesNotMatch(await(await app.request('/site')).text(),/data-promotion=/,'Drafts do not activate a promotion')
  assert.doesNotMatch(await(await app.request('/preview/'+draft.id+'/home',{headers:{Cookie:cookie}})).text(),/data-promotion=/,'Previews do not execute promotions')
  assert.equal((await post('/api/pane/publish',{revision:draft.id},cookie)).status,200)
  for(const path of ['/site','/site/about']) {
   const html=await(await app.request(path)).text();assert.match(html,/data-promotion=/);assert.match(html,/aria-labelledby="promotion-title"/);assert.match(html,/data-promotion-close>Close/)
  }
  for(const path of ['/site/contact','/site/search','/site/unknown'])assert.doesNotMatch(await(await app.request(path)).text(),/data-promotion=/,path)
  for(const patch of [{pages:['missing']},{days:0},{delay:0},{scroll:101},{delay:undefined,scroll:undefined,exit:false},{link:'https://elsewhere.invalid'},{start:'2026-11-01T01:30'},{end:'2026-10-01T08:00'}]) {
   const result=await post('/api/pane/prepare',{site:{...site,promotion:{...site.promotion,...patch}}},cookie);assert.equal(result.status,400,JSON.stringify(patch))
  }
  assert.equal((await post('/api/pane/prepare',{site})).status,401)
  assert.equal((await app.request('/api/pane/prepare',{method:'POST',headers:{Origin:'https://elsewhere.invalid',Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({site})})).status,403)
 } finally {await app.mf.dispose()}
})

// Fresh native installation for rejected-content custody journeys.
async function spamFixture(isolatedLive=false){
 const app=await runtime({isolatedLive})
 const boot=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic spam owner'})})
 let cookie=boot.headers.get('set-cookie').split(';')[0]
 await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
 let proof
 const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{proof=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL,returnTo:'/app'})
 const token=new URL(proof.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
 const confirmed=await app.request('/auth/confirm',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token})});cookie=confirmed.headers.get('set-cookie').split(';')[0]
 const post=(path,input,who=cookie)=>app.request(path,{method:'POST',headers:{Cookie:who,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)})
 const site=structuredClone(fixture);site.pages.find(p=>p.slug==='contact').acknowledgment={subject:'Synthetic acknowledgment',text:'Synthetic text',responseTime:'One day'}
 const rev=await(await post('/api/pane/prepare',{site})).json();assert.equal((await post('/api/pane/publish',{revision:rev.id})).status,200)
 const send=(id=crypto.randomUUID(),fields={})=>app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:id,name:'Synthetic rejected visitor',email:'synthetic-pane-rejected@example.test',message:'Synthetic private rejected content <script>probe</script>',website:'synthetic-pane-4',...fields})})
 const read=async()=>await(await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
 return {app,cookie,post,send,read}
}

test('rejected content is opt-in, owner-only and expires after thirty days unless explicitly held',async()=>{
 const {app,cookie,post,send,read}=await spamFixture(true)
 try{
  assert.equal((await read()).spamRetention,false)
  await send();assert.equal((await read()).rejectedContent.length,0)
  assert.equal((await post('/api/pane/spam/settings',{enabled:'on'})).status,400)
  assert.equal((await post('/api/pane/spam/settings',{enabled:'on',confirm:'change-retention'})).status,200)
  const id=crypto.randomUUID();assert.equal((await send(id)).status,403)
  let state=await read();assert.equal(state.rejectedContent.length,1)
  const row=state.rejectedContent[0];assert.equal(row.id,id);assert.equal(row.expires_at-Date.parse(row.created_at),30*86400000)
  assert.equal(state.messages.length,0);assert.doesNotMatch(JSON.stringify(state.formRejections),/Synthetic private rejected|synthetic-pane-rejected/)
  const html=await(await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text();assert.match(html,/&lt;script&gt;probe&lt;\/script&gt;/);assert.doesNotMatch(html,/<script>probe/)
  let mail
  const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  for(const role of ['admin','member']){
   await native.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:'synthetic-pane-'+role+'@example.test',displayName:'Synthetic '+role,role})
   const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),admitted=await post('/auth/confirm',{token},'')
   const who=admitted.headers.get('set-cookie').split(';')[0]
   const data=await(await app.request('/api/pane',{headers:{Cookie:who}})).json();assert.equal(data.rejectedContent,undefined);assert.equal(data.spamRetention,undefined);assert.deepEqual(data.formRejections,[])
   assert.doesNotMatch(await(await app.request('/app/inquiries',{headers:{Cookie:who}})).text(),/Synthetic private rejected content|Spam protection review/)
   for(const action of ['settings','hold','release','rescue','purge'])assert.equal((await post('/api/pane/spam/'+action,{id,enabled:'on',confirm:action==='settings'?'change-retention':action+'-rejected'},who)).status,403)
  }
  assert.equal((await app.request('/api/pane')).status,401)
  assert.equal((await post('/api/pane/spam/hold',{id,confirm:'hold-rejected'})).status,200)
  const scheduled=async time=>assert.equal((await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(time),cron:'* * * * *'})).outcome,'ok')
  await scheduled(row.expires_at+1);assert.equal((await read()).rejectedContent[0].held,1)
  assert.equal((await post('/api/pane/spam/release',{id,confirm:'release-rejected'})).status,200)
  await scheduled(row.expires_at-1);assert.equal((await read()).rejectedContent.length,1)
  await scheduled(row.expires_at);assert.equal((await read()).rejectedContent.length,0)
  assert.equal((await post('/api/pane/spam/settings',{enabled:'off',confirm:'change-retention'})).status,200)
  await send();assert.equal((await read()).rejectedContent.length,0)
 }finally{await app.mf.dispose()}
})

test('owner rescues a rejection once without an automatic reply and confirmed purge fences replay',async()=>{
 const {app,post,send,read}=await spamFixture()
 try{
  await post('/api/pane/spam/settings',{enabled:'on',confirm:'change-retention'})
  const id=crypto.randomUUID();await send(id);await send(id)
  assert.equal((await read()).rejectedContent.length,1)
  assert.equal((await post('/api/pane/spam/rescue',{id})).status,400)
  const attempts=await Promise.all([post('/api/pane/spam/rescue',{id,confirm:'rescue-rejected'}),post('/api/pane/spam/rescue',{id,confirm:'rescue-rejected'})])
  assert.ok(attempts.some(r=>r.status===200))
  let state=await read();assert.equal(state.messages.length,1);assert.equal(state.messages[0].id,id);assert.equal(state.messages[0].acknowledgment_status,'not_requested');assert.equal(state.rejectedContent.length,0)
  assert.equal((await post('/api/pane/spam/rescue',{id,confirm:'rescue-rejected'})).status,400)
  await send(id);assert.equal((await read()).rejectedContent.length,0)
  const purge=crypto.randomUUID();await send(purge)
  assert.equal((await post('/api/pane/spam/purge',{id:purge})).status,400);assert.equal((await read()).rejectedContent.length,1)
  assert.equal((await post('/api/pane/spam/purge',{id:purge,confirm:'purge-rejected'})).status,200)
  await send(purge);state=await read();assert.equal(state.rejectedContent.length,0);assert.equal(state.messages.length,1)
  const audit=(await app.db.prepare("SELECT * FROM pane_activity WHERE action LIKE 'spam.%'").all()).results
  assert.ok(audit.some(r=>r.action==='spam.rescue'));assert.ok(audit.some(r=>r.action==='spam.purge'));assert.doesNotMatch(JSON.stringify(audit),/synthetic-pane-rejected@example.test|Synthetic private rejected/)
 }finally{await app.mf.dispose()}
})

test('rejected answers join person export and atomic erasure while legal holds refuse deletion and archives exclude content',async()=>{
 const {app,post,send,read}=await spamFixture(true)
 try{
  await post('/api/pane/spam/settings',{enabled:'on',confirm:'change-retention'})
  const id=crypto.randomUUID(),email='synthetic-pane-rejected@example.test';await send(id)
  const older=await exportData(app.db)
  assert.doesNotMatch(JSON.stringify(older),/Synthetic private rejected content|synthetic-pane-rejected@example.test/)
  const copy=await runtime();try{assert.equal((await restore(copy.db,older)).phase,'complete');assert.equal(await copy.db.prepare('SELECT COUNT(*) AS n FROM pane_rejected_content').first('n'),0);assert.equal(await copy.db.prepare('SELECT enabled FROM pane_spam_settings').first('enabled'),0)}finally{await copy.mf.dispose()}
  let found=await(await post('/api/pane/privacy/find',{email:email.toUpperCase()})).json();assert.equal(found.rejected.length,1)
  const exported=await post('/api/pane/privacy/export',{email});assert.equal(exported.status,200,await exported.clone().text());assert.equal((await exported.json()).rejected[0].id,id)
  await post('/api/pane/spam/hold',{id,confirm:'hold-rejected'})
  for(const action of ['rescue','purge'])assert.equal((await post('/api/pane/spam/'+action,{id,confirm:action+'-rejected'})).status,400)
  assert.equal((await post('/api/pane/privacy/erase',{email,confirm:'erase-person-data'})).status,400)
  assert.equal((await read()).rejectedContent.length,1)
  await post('/api/pane/spam/release',{id,confirm:'release-rejected'})
  assert.equal((await post('/api/pane/privacy/erase',{email,confirm:'erase-person-data'})).status,200)
  found=await(await post('/api/pane/privacy/find',{email})).json();assert.deepEqual(found.rejected,[])
  await send(id);assert.equal((await read()).rejectedContent.length,0)
  const later=await exportData(app.db),old=await runtime();try{await assert.rejects(restore(old.db,older,later),/erased_row|erasure_epoch/)}finally{await old.mf.dispose()}
 }finally{await app.mf.dispose()}
})

async function gatedFixture(){
 const app=await runtime(),call=(path,body,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const signed=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Access owner'}),cookie=signed.headers.get('set-cookie').split(';')[0]
 await app.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
 const site=structuredClone(fixture);site.folders=['Private','Members'];site.pages.find(p=>p.slug==='about').folder='Private';site.pages.find(p=>p.slug==='services').folder='Members'
 const prepared=await call('/api/pane/prepare',{site},cookie);assert.equal(prepared.status,200);let draft=await prepared.json()
 const save=async(extra={})=>{
  const body=new URLSearchParams({base:draft.id,gateMode:'open',gateTitle:'Opening soon',gateMessage:'We are getting ready.',...Object.fromEntries(site.pages.map((_,i)=>['page.'+i+'.mode','public'])),'folder.0.mode':'password','folder.0.password':'synthetic-pane-42','folder.1.mode':'members',...extra})
  const response=await app.request('/app/access',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body});assert.equal(response.status,303,await response.text())
  draft=(await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).draft
  assert.equal((await call('/api/pane/publish',{revision:draft.id},cookie)).status,200)
  return draft
 }
 return {app,call,cookie,save,get draft(){return draft}}
}
test('page and folder gates require passwords or explicitly admitted active native members without leaking through discovery',async()=>{
 const proof=await gatedFixture(),{app,call,cookie}=proof
 try{
  let message
  const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{message=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host,Cookie:cookie}}),{email:'synthetic-pane-44@example.test',displayName:'Admitted reader',role:'member'})
  const token=new URL(message.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),signed=await call('/auth/confirm',{token}),memberCookie=signed.headers.get('set-cookie').split(';')[0]
  const person=await app.db.prepare('SELECT id FROM oa_operators WHERE email=?').bind('synthetic-pane-44@example.test').first()
  await proof.save({members:person.id,'page.3.mode':'password','page.3.password':'synthetic-pane-43'})
  for(const path of ['/site/about','/site/hours','/site/services']){
   const locked=await app.request(path);assert.match(locked.headers.get('cache-control'),/private, no-store/);assert.match(locked.headers.get('x-robots-tag'),/noindex/)
   const html=await locked.text();assert.ok(!html.includes(fixture.pages.find(p=>path.endsWith('/'+p.slug)).body))
   assert.ok(!(await (await app.request(path,{method:'HEAD'})).text()).length)
  }
  const unlock=async(password)=>app.request('/site/about?unlock=1',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password})})
  assert.equal((await unlock('wrong')).status,403)
  const opened=await unlock('synthetic-pane-42');assert.equal(opened.status,303)
  const passwordCookie=opened.headers.get('set-cookie').split(';')[0];assert.match(opened.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/)
  const privatePage=await app.request('/site/about',{headers:{Cookie:passwordCookie}});assert.match(await privatePage.text(),new RegExp(fixture.pages.find(p=>p.slug==='about').body));assert.match(privatePage.headers.get('cache-control'),/private, no-store/);assert.equal(privatePage.headers.get('vary'),'Cookie')
  const expired=Date.now()-1000,rule=proof.draft.site.access.folders.Private,signature=createHmac('sha256',settings.SESSION_SECRET).update('pane-access:'+JSON.stringify(rule)+':'+expired).digest('hex')
  const expiredCookie=passwordCookie.split('=')[0]+'='+expired+'.'+signature
  assert.ok(!(await (await app.request('/site/about',{headers:{Cookie:expiredCookie}})).text()).includes(fixture.pages.find(p=>p.slug==='about').body),'A correctly signed but expired password proof is refused by the server')
  assert.ok(!(await (await app.request('/site/about')).text()).includes(fixture.pages.find(p=>p.slug==='about').body),'Another visitor never receives an opened response')
  assert.equal((await app.request('/site/services')).status,403)
  assert.match(await (await app.request('/site/services',{headers:{Cookie:memberCookie}})).text(),new RegExp(fixture.pages.find(p=>p.slug==='services').body))
  assert.equal((await app.request('/site/services',{headers:{Cookie:cookie}})).status,403,'Owner is not automatically a site member')
  const memberBody=fixture.pages.find(p=>p.slug==='services').body
  const preview=await app.request('/preview/'+proof.draft.id+'/services',{headers:{Cookie:cookie}})
  const shown=await preview.text();assert.equal(preview.status,200);assert.ok(shown.includes(memberBody))
  assert.match(shown,/Only members who are signed in can open this page\./);assert.match(await (await app.request('/preview/'+proof.draft.id+'/hours',{headers:{Cookie:cookie}})).text(),/Visitors need the password to open this page\./)
  assert.equal((await app.request('/site/services',{headers:{Cookie:cookie}})).status,403,'Preview grants no member access')
  assert.deepEqual((await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).live.site.access.members,[person.id],'Preview leaves member admission unchanged')
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host,Cookie:cookie}}),{email:'synthetic-pane-48@example.test',displayName:'Unadmitted reader',role:'member'})
  const otherToken=new URL(message.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),otherSigned=await call('/auth/confirm',{token:otherToken}),otherCookie=otherSigned.headers.get('set-cookie').split(';')[0]
  assert.equal((await app.request('/site/services',{headers:{Cookie:otherCookie,'X-Paid-Member':'true','X-Subscription-Status':'active'}})).status,403,'An active native account and claimed paid signals grant no admission')
  assert.ok((await (await app.request('/site/services',{headers:{Cookie:memberCookie}})).text()).includes(memberBody),'Explicit admission still opens the same page')
  await proof.save({members:'','page.3.mode':'password'})
  assert.equal((await app.request('/site/services',{headers:{Cookie:memberCookie}})).status,403,'Removing admission takes effect on the next request')
  await proof.save({members:person.id,'page.3.mode':'password'})
  assert.ok((await (await app.request('/site/services',{headers:{Cookie:memberCookie}})).text()).includes(memberBody))
  const sitemap=await (await app.request('/sitemap.xml')).text();for(const path of ['about','services','hours'])assert.ok(!sitemap.includes('/site/'+path))
  const search=await (await app.request('/site/search?q='+encodeURIComponent(fixture.pages.find(p=>p.slug==='about').body.split(' ')[0]))).text();assert.ok(!search.includes('<a href="/site/about">'))
  assert.equal((await app.request('/site/about?unlock=1',{method:'POST',headers:{Origin:'https://foreign.invalid'},body:'password=synthetic-pane-42'})).status,403)
  assert.equal((await call('/api/pane/roles/set',{operatorId:person.id,roles:['editor']},cookie)).status,200)
  const unauthorized=structuredClone(proof.draft.site);unauthorized.access.mode='coming-soon'
  assert.equal((await call('/api/pane/prepare',{site:unauthorized},memberCookie)).status,403,'An editor cannot change admission or gates')
  assert.equal((await call('/api/pane/access',{},memberCookie)).status,403)
  await app.db.prepare("UPDATE oa_operators SET status='inactive' WHERE id=?").bind(person.id).run()
  assert.equal((await app.request('/site/services',{headers:{Cookie:memberCookie}})).status,403,'Native revocation applies on the next request')
  const proposed=structuredClone(proof.draft.site);proposed.access.mode='coming-soon'
  assert.equal((await call('/api/pane/prepare',{site:proposed},memberCookie)).status,401)
  await proof.save({'folder.0.password':'synthetic-pane-45'})
  assert.ok(!(await (await app.request('/site/about',{headers:{Cookie:passwordCookie}})).text()).includes(fixture.pages.find(p=>p.slug==='about').body),'Password rotation invalidates old proofs')
  // Neither an older version of a page nor a move-in opens what is closed today.
  const locked=await proof.save({gateMode:'coming-soon','page.3.mode':'password','page.3.password':'synthetic-pane-43'}),{id:oldest}=await app.db.prepare('SELECT id FROM pane_revisions ORDER BY created_at,id LIMIT 1').first()
  const hours=site=>site.pages.find(page=>page.slug==='hours'),restored=await call('/api/pane/content/restore',{base:locked.id,kind:'page',id:hours(locked.site).id??'hours',revision:oldest},cookie)
  assert.equal(restored.status,200,await restored.clone().text());assert.deepEqual(hours((await restored.json()).site).access,hours(locked.site).access)
  const source=JSON.stringify({schemaVersion:1,name:'Moved',description:'Moved in',pages:[{slug:'home',title:'Home',body:'Welcome.'},{slug:'hours',title:'Hours',body:'New hours.'}]})
  const plan=await (await call('/api/pane/import/dry-run',{source},cookie)).json(),applied=await call('/api/pane/import/apply',{source,fingerprint:plan.fingerprint},cookie);assert.equal(applied.status,200,await applied.clone().text())
  const moved=(await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).draft.site
  assert.equal(hours(moved).body,'New hours.');assert.deepEqual(moved.access,locked.site.access);assert.deepEqual(hours(moved).access,hours(locked.site).access)
 }finally{await app.mf.dispose()}
})
test('coming-soon and site password gates cover every live URL while previews and disabling restore the published site',async()=>{
 const proof=await gatedFixture(),{app,cookie}=proof
 try{
  await proof.save({gateMode:'coming-soon',sitePassword:'synthetic-pane-46'})
  for(const path of ['/site','/site/about','/site/search?q=secret','/site/unknown/route','/site/visit']){
   const response=await app.request(path);assert.equal(response.status,200);assert.match(response.headers.get('x-robots-tag'),/noindex/);assert.match(await response.text(),/Opening soon/)
  }
  assert.ok(!(await (await app.request('/sitemap.xml')).text()).includes('<loc>'))
  const preview=await app.request('/preview/'+proof.draft.id+'/home',{headers:{Cookie:cookie}});assert.equal(preview.status,200);assert.match(await preview.text(),/Draft preview/)
  const opened=await app.request('/site?unlock=1',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'password=synthetic-pane-46'})
  assert.equal(opened.status,303);assert.match(await (await app.request('/site',{headers:{Cookie:opened.headers.get('set-cookie').split(';')[0]}})).text(),new RegExp(fixture.pages[0].body))
  assert.equal((await app.request('/site/services',{headers:{Cookie:opened.headers.get('set-cookie').split(';')[0]}})).status,403,'A site password never bypasses a member-only folder')
  await proof.save({gateMode:'password',sitePassword:'synthetic-pane-47'})
  assert.match(await (await app.request('/site/contact')).text(),/Opening soon/)
  await proof.save({gateMode:'open','folder.0.mode':'public','folder.1.mode':'public'})
  assert.match(await (await app.request('/site')).text(),new RegExp(fixture.pages[0].body));assert.match(await (await app.request('/site/about')).text(),new RegExp(fixture.pages[1].body))
 }finally{await app.mf.dispose()}
})

const quoteDefinition={id:'synthetic-pane-60',name:'Request a quote',submit:'Send quote',confirmation:'Your quote request is safely received.',fields:[
 {key:'name',type:'text',label:'Your name',help:'',placeholder:'',required:true},
 {key:'email',type:'email',label:'Email address',help:'We reply here.',placeholder:'',required:true},
 {key:'phone',type:'phone',label:'US phone',help:'Use the number where we can reach you.',placeholder:'312 555 0123',required:true},
 {key:'address',type:'address',label:'Project address',help:'',placeholder:'',required:false},
 {key:'service',type:'choice',label:'Service',help:'',placeholder:'',required:true,options:['Repair','New furniture']},
 {key:'date',type:'date',label:'Preferred date',help:'',placeholder:'',required:false},
 {key:'consent',type:'consent',label:'You may contact me about this request.',help:'',placeholder:'',required:true},
 {key:'message',type:'message',label:'Project details',help:'',placeholder:'',required:true},
 {key:'file',type:'file',label:'Project PDF',help:'Private project information.',placeholder:'',required:false},
]}
const marketingFields=[
 {key:'email_marketing',type:'email-consent',label:'Send me studio news by email.',help:'You can withdraw your choice.',placeholder:'',required:false},
 {key:'sms_marketing',type:'sms-consent',label:'Send me studio updates by text.',help:'Message and data rates may apply.',placeholder:'',required:false,business:'Cedar Street Studio',frequency:'Up to four messages per month'},
]
async function formFixture({marketing=false,photo=false,...options}={}){
 const app=await runtime(options),call=(path,body,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const signed=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Forms owner'}),cookie=signed.headers.get('set-cookie').split(';')[0]
 await app.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
 const site=structuredClone(fixture);site.forms=[structuredClone(quoteDefinition)];if(marketing)site.forms[0].fields.push(...structuredClone(marketingFields));if(photo)site.forms[0].fields.push({key:'photo',type:'photo',label:'Photo of the chair',help:'',placeholder:'',required:false});site.pages[1].formId=quoteDefinition.id;site.pages[4].formId=quoteDefinition.id
 const draft=await (await call('/api/pane/prepare',{site},cookie)).json();assert.ok(draft.id)
 assert.equal((await call('/api/pane/publish',{revision:draft.id},cookie)).status,200)
 const submit=async(slug='contact',changes={},file,id=crypto.randomUUID(),proof=true,headers={})=>{
  const fields=new FormData();for(const [key,value] of Object.entries({idempotency:id,name:'Synthetic visitor',email:'synthetic-pane-61@example.test',phone:'312 555 0123',address:'Workshop',service:'Repair',date:'2030-06-20',consent:'yes',message:'Please repair my chair.',...changes}))fields.set(key,value)
  if(marketing&&!Object.hasOwn(changes,'consent_schema'))fields.set('consent_schema',(await (await app.request('/site/'+slug)).text()).match(/name="consent_schema" value="([^"]+)"/)[1])
  if(proof)fields.set('cf-turnstile-response','synthetic-pane-3:'+createHash('sha256').update(slug).digest('hex'))
  if(file)fields.set('file',file,'project.pdf')
  return app.request('/site/'+slug,{method:'POST',headers:{Origin:origin,...headers},body:fields})
 }
 return {app,call,cookie,site,draft,submit}
}
test('booking outcomes follow current triage without changing conversions, consent or reporting authority',async t=>{
 const {app,cookie,call,submit,site,draft}=await formFixture({marketing:true})
 t.after(()=>app.mf.dispose())
 const owner=(path,input)=>call('/api/pane/'+path,input,cookie)
 const grant=async scopes=>{
  const response=await owner('tokens/create',{name:'Synthetic',scopes})
  assert.equal(response.status,200)
  const {token,id}=await response.json()
  const request=(path,body)=>app.request('/api/pane/'+path,{headers:{Cookie:cookie,Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  return {id,request}
 }
 const reporting=await grant(['reports:read']),inbox=await grant(['inquiries:read','inquiries:triage'])
 const path='outcomes?bookings=current'
 const read=async(query=path)=>{
  const response=await reporting.request(query)
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control'),/no-store/)
  return response.json()
 }
 assert.equal((await app.request('/api/pane/'+path)).status,401)
 for(const query of ['outcomes?bookings=ever',path+'&bookings=current',path+'&id=1',path+'&from=2030-01-01'])
  assert.equal((await reporting.request(query)).status,400)
 assert.equal((await inbox.request(path)).status,403)
 for(const route of ['inquiries','analytics','submissions/export','activity'])assert.equal((await reporting.request(route)).status,403)
 assert.equal((await reporting.request('inquiries/triage',{status:'booked'})).status,403)
 assert.deepEqual((await read()).totals,{visits:0,inquiries:0,rate:null,untracked:0,booked:null})
 site.analyticsCampaigns=['winter']
 site.goals=['Estimate','Repair'].map(name=>({name,type:'form',page:'contact'}))
 const revision=(await (await owner('prepare',{base:draft.id,site})).json()).id
 assert.equal((await owner('publish',{revision})).status,200)
 const proof=async(headers={})=>(await (await app.request('/site/contact?utm_campaign=winter',{headers})).text()).match(/name="pane-render" value="([^"]+)"/)[1]
 const signed=await proof(),id=crypto.randomUUID()
 const send=async(receipt,fields,headers={})=>{
  assert.equal((await submit('contact',{'pane-render':signed,...fields},undefined,receipt,true,headers)).status,303)
 }
 await send(id,{email_marketing:'yes'})
 await send(id,{sms_marketing:'yes',attribution:'opt-out'})
 const update=async(id,status)=>assert.equal((await owner('messages/update',{id,status})).status,200)
 // A quiet render, a later privacy signal and explicit withdrawal all stay quiet
 // even when replayed as measurable, then booked in the private inbox.
 for(const [fields,headers] of [[{'pane-render':await proof({DNT:'1'})},{}],[{},{DNT:'1'}],[{},{'Sec-GPC':'1'}],[{attribution:'opt-out'},{}]]){
  const quiet=crypto.randomUUID()
  await send(quiet,fields,headers)
  await send(quiet,{})
  await update(quiet,'booked')
 }
 const raw=await read('outcomes')
 const goals=async()=> (await (await app.request('/api/pane/analytics',{headers:{Cookie:cookie}})).json()).goals
 const initial=await goals()
 assert.deepEqual(initial.map(goal=>goal.conversions),[1,1])
 assert.deepEqual(raw.totals,{visits:0,inquiries:1,rate:null})
 assert.equal((await read()).totals.booked,0)
 const received=(await (await inbox.request('inquiries')).json()).items
 const {campaign,revision:arrived}=received.find(item=>item.id===id).cameFrom
 assert.deepEqual([campaign,arrived],['winter',revision])
 assert.ok(received.length>4&&received.every(item=>item.id===id||item.cameFrom===null),'Opted-out visitors have no source')
 const version=async()=> (await (await inbox.request('inquiries')).json()).items.find(item=>item.id===id).version
 const change=(version,status)=>inbox.request('inquiries/triage',{id,version,status})
 const v=await version()
 const race=await Promise.all([change(v,'booked'),change(v,'closed')])
 assert.deepEqual(race.map(response=>response.status).sort(),[200,409])
 assert.equal((await read()).totals.booked,race[0].ok?1:0)
 await update(id,'booked')
 assert.equal((await change(v,'closed')).status,409)
 const booked=await read()
 assert.equal(booked.bookings,'current')
 assert.deepEqual(booked.totals,{...raw.totals,booked:1,untracked:0})
 assert.deepEqual(booked.rows.map(row=>[row.campaign,row.revisionId,row.booked,row.untracked,row.forms[0].booked]),[['winter',revision,1,0,1]])
 assert.doesNotMatch(JSON.stringify(booked),/example\.test|Synthetic visitor|Please repair|312 555|consent|provider|idempotency|status|bucket|message|receipt|revenue/i)
 assert.ok(!JSON.stringify(booked).includes(id))
 assert.equal((await change(await version(),'closed')).status,200)
 assert.equal((await read()).totals.booked,0)
 await update(id,'booked')
 await update(id,'spam')
 assert.equal((await change(await version(),'booked')).status,409)
 const day=new Date().toISOString().slice(0,10),dated='&from='+day+'&to='+day
 for(const query of [path,path+dated,path+'&breakdown=device',path+'&breakdown=device'+dated]){
  const junk=await read(query)
  assert.deepEqual([junk.totals,junk.rows],[{visits:0,inquiries:0,rate:null,booked:null,untracked:0},[]],'Spam is not an inquiry: '+query)
 }
 await update(id,'new')
 await update(id,'booked')
 assert.deepEqual(await read(),booked)
 const consent=JSON.parse(await app.db.prepare('SELECT marketing_consent FROM pane_messages WHERE id=?').bind(id).first('marketing_consent'))
 assert.deepEqual(consent.choices.map(item=>item.granted),[true,false])
 assert.deepEqual(await goals(),initial)
 // Erased spam stays out of the counts, and the inquiry beside it stays in.
 const junk=crypto.randomUUID()
 await send(junk,{})
 assert.equal((await read()).totals.inquiries,2)
 await update(junk,'spam')
 assert.equal((await owner('messages/erase',{id:junk})).status,200)
 assert.deepEqual(await read(),booked)
 assert.equal((await owner('publication-revoke',{revision,confirm:'revoke-publication'})).status,200)
 assert.deepEqual(await read(),booked)
 assert.equal((await owner('messages/erase',{id})).status,200)
 assert.equal(await app.db.prepare('SELECT COUNT(*) AS n FROM pane_booking_links').first('n'),0)
 assert.deepEqual((await read()).totals,{...raw.totals,booked:null,untracked:1})
 assert.deepEqual(await read('outcomes'),raw)
 assert.equal((await owner('rollback',{revision:draft.id})).status,200)
 await send(id,{})
 assert.deepEqual(await read('outcomes'),raw)
 const unsigned=crypto.randomUUID()
 await send(unsigned,{'pane-render':'invalid',attribution:JSON.stringify({campaign:'winter',revisionId:revision})})
 await update(unsigned,'booked')
 const unknown=(await read()).rows.find(row=>row.booked)
 assert.deepEqual([unknown.campaign,unknown.revisionId,unknown.forms[0].revisionId],[null,null,null])
 const control=async verb=>{
  const {generation}=await (await app.request('/api/pane/publishers',{headers:{Cookie:cookie}})).json()
  assert.equal((await owner('publishers/'+verb,{generation})).status,200)
 }
 await control('stop')
 assert.equal((await reporting.request(path)).status,401)
 assert.equal((await change(v,'closed')).status,401)
 await control('resume')
 assert.equal((await read()).totals.booked,1)
 assert.equal((await owner('tokens/revoke',{id:reporting.id})).status,200)
 assert.equal((await reporting.request(path)).status,401)
})

test('device outcomes compare one campaign with reporting scope and preserve anonymous totals after erasure',async t=>{
 const {app,cookie,call,submit,site,draft}=await formFixture({now:Date.parse('2032-03-01T12:00:00Z')})
 t.after(()=>app.mf.dispose())
 site.analyticsCampaigns=['winter']
 const revision=(await (await call('/api/pane/prepare',{site,base:draft.id},cookie)).json()).id
 assert.equal((await call('/api/pane/publish',{revision},cookie)).status,200)
 const {token}=await (await call('/api/pane/tokens/create',{name:'Reporting',scopes:['reports:read']},cookie)).json()
 const get=path=>app.request(path,{headers:{Authorization:'Bearer '+token}})
 const path='/api/pane/outcomes?breakdown=device'
 assert.equal((await get('/api/pane')).status,403)
 assert.equal((await get('/api/pane/submissions/export?form=native:contact')).status,403)
 assert.equal((await app.request(path)).status,401)
 for(const extra of ['&breakdown=device','s','&from=2032-03-01','&device=phone'])assert.equal((await get(path+extra)).status,400)
 const html=await (await app.request('/site/contact?utm_campaign=winter')).text()
 const proof=html.match(/data-render="([^"]+)"/)[1]
 const visit=async(agent,headers={})=>{
  const response=await app.request('/site/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Pane-Render':proof,'User-Agent':agent,...headers},body:JSON.stringify({path:'contact',device:'tablet'})})
  assert.equal(response.status,204)
 }
 const send=async(agent,id=crypto.randomUUID(),headers={})=>{
  const response=await submit('contact',{'pane-render':proof,attribution:'{"device":"tablet"}'},undefined,id,true,{'User-Agent':agent,...headers})
  assert.equal(response.status,303)
 }
 for(const agent of ['iPhone','iPhone','Macintosh','Macintosh','iPad','bot'])await visit(agent)
 const id=crypto.randomUUID()
 await send('iPhone',id)
 await send('Macintosh',id)
 await send('Macintosh')
 await send('Macintosh')
 for(const headers of [{DNT:'1'},{'Sec-GPC':'1'}]){
  await visit('iPhone',headers)
  await send('iPhone',undefined,headers)
 }
 const report=async()=> (await get(path+'&from=2032-03-01&to=2032-03-01')).json()
 const data=await report()
 assert.equal(data.breakdown,'device')
 assert.deepEqual(data.missingDevice,{visits:0,inquiries:0})
 assert.deepEqual(data.totals,{visits:6,inquiries:3,rate:0.5})
 assert.deepEqual(data.totals,(await (await get('/api/pane/outcomes')).json()).totals)
 assert.ok(data.rows.every(row=>row.revisionId===revision&&row.campaign==='winter'))
 assert.deepEqual(data.rows.map(row=>[row.device,row.visits,row.inquiries,row.rate,row.forms[0]?.inquiries]),[
  ['desktop',2,2,1,2],['phone',2,1,0.5,1],['tablet',1,0,0,undefined],['unknown',1,0,0,undefined]])
 assert.doesNotMatch(JSON.stringify(data),/example.test|Synthetic visitor|iPhone|Macintosh|iPad|messages|idempotency/)
 assert.deepEqual((await (await get(path)).json()).rows,data.rows)
 assert.equal((await call('/api/pane/messages/erase',{id},cookie)).status,200)
 await send('Macintosh',id)
 assert.deepEqual(await report(),data)
})

test('rendered outcomes compare inclusive UTC windows by revision and acceptance day without receipt details',async t=>{
 let instant=Date.parse('2032-02-28T23:59:59.999Z')
 const {app,cookie,draft,site,call,submit}=await formFixture({now:()=>instant})
 t.after(()=>app.mf.dispose())
 const read=(query='',headers={Cookie:cookie})=>app.request('/api/pane/outcomes'+query,{headers})
 const report=async(from,to=from)=>{
  const response=await read(from?'?from='+from+'&to='+to:'')
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control'),/no-store/)
  const data=await response.json()
  if(from)assert.deepEqual(data.window,{from,to,timeZone:'UTC'})
  return data
 }
 const view=async(headers={})=>{
  const html=await (await app.request('/site/contact?utm_medium=email',{headers})).text()
  const proof=html.match(/name="pane-render" value="([^"]+)"/)[1]
  assert.equal(html.includes('data-render='),!Object.keys(headers).length,'Opted-out pages omit the tracker')
  const visit=await app.request('/site/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Pane-Render':proof,'User-Agent':'iPhone',...headers},body:JSON.stringify({path:'contact'})})
  assert.equal(visit.status,204)
  return proof
 }
 const send=async(proof,id=crypto.randomUUID())=>{
  assert.equal((await submit('contact',{'pane-render':proof,receivedAt:'1990-01-01'},undefined,id,true,{'User-Agent':'Macintosh'})).status,303)
 }
 await send(await view())
 instant=Date.parse('2032-02-29T23:59:59.999Z')
 await send(await view())
 const pending=await view()
 site.pages.find(page=>page.slug==='contact').title='New landing page'
 const next=await (await call('/api/pane/prepare',{site,base:draft.id},cookie)).json()
 assert.equal((await call('/api/pane/publish',{revision:next.id},cookie)).status,200)
 instant=Date.parse('2032-03-01T00:00:00.000Z')
 const id=crypto.randomUUID()
 await send(pending,id)
 await send(pending,id)
 const devices=async day=>(await (await read('?breakdown=device&from='+day+'&to='+day)).json()).rows
 const counts=row=>[row.revisionId,row.device,row.visits,row.inquiries,row.rate]
 assert.deepEqual((await devices('2032-02-29')).map(counts),[[draft.id,'desktop',0,1,null],[draft.id,'phone',2,0,0]])
 assert.deepEqual((await devices('2032-03-01')).map(counts),[[draft.id,'desktop',0,1,null]])
 const delayed=await report('2032-03-01')
 assert.deepEqual(delayed.totals,{visits:0,inquiries:1,rate:null})
 assert.equal(delayed.coverage.status,'recorded')
 assert.equal(delayed.rows[0].revisionId,draft.id)
 assert.equal(delayed.rows[0].rate,null)
 await send(await view())
 for(const headers of [{DNT:'1'},{'Sec-GPC':'1'}])await send(await view(headers))
 const prior=await report('2032-02-23','2032-02-29'),current=await report('2032-03-01','2032-03-07')
 assert.deepEqual(prior.totals,{visits:3,inquiries:2,rate:2/3})
 assert.equal(prior.rows[0].forms.length,1)
 assert.equal(prior.rows[0].forms[0].inquiries,2)
 assert.deepEqual(current.totals,{visits:1,inquiries:2,rate:2})
 const landing=current.rows.find(row=>row.revisionId===next.id)
 assert.deepEqual([landing.path,landing.pageId,landing.source,landing.rate],['contact',prior.rows[0].pageId,'Email',1])
 assert.deepEqual((await report('2032-02-29')).totals,{visits:2,inquiries:1,rate:0.5})
 const combined=await report('2032-02-28','2032-03-01')
 assert.deepEqual({rows:combined.rows,totals:combined.totals},await report())
 assert.equal(combined.rows.find(row=>row.revisionId===draft.id).forms[0].inquiries,3)
 assert.doesNotMatch(JSON.stringify(combined),/example\.test|Synthetic visitor|Please repair|312 555|receivedAt|idempotency|submission|consent|messages/)
 assert.ok(!JSON.stringify(combined).includes(id))
 assert.equal((await report('2032-03-02')).coverage.status,'unavailable','Future days have no observations')
 instant=Date.parse('2032-03-03T00:00:00Z')
 const empty=await report('2032-03-02'),historical=await report('2032-02-27')
 assert.deepEqual(empty.totals,{visits:0,inquiries:0,rate:null})
 assert.deepEqual(historical.totals,empty.totals)
 assert.equal(empty.coverage.status,'recorded')
 assert.equal(historical.coverage.status,'unavailable')
 assert.equal(prior.coverage.status,'partial')
 for(const query of ['from=2032-02-29','to=2032-02-29','from=&to=','from=2032-02-29&to=2032-02-28',
  'from=2031-02-29&to=2032-03-01','from=2032-02-29&to=2032-02-30','from=2032-2-9&to=2032-03-01',
  'from=2032-02-29&to=2032-03-01T00:00:00Z','from=2032-02-29&from=2032-02-28&to=2032-03-01']){
  const response=await read('?'+query)
  assert.equal(response.status,400,query)
  assert.deepEqual(Object.keys(await response.json()),['error'])
 }
 assert.equal((await read('?from=bad',{})).status,401)
})

test('rendered outcomes split signed views from legacy writes to the same traffic bucket',async t=>{
 const {app,cookie,draft}=await formFixture({now:Date.parse('2030-06-20T12:00:00Z')})
 t.after(()=>app.mf.dispose())
 const html=await (await app.request('/site/contact')).text()
 const proof=html.match(/data-render="([^"]+)"/)[1]
 const visit=headers=>app.request('/site/visit',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify({path:'contact'})})
 assert.equal((await visit({'X-Pane-Render':proof})).status,204)
 // dfe257da still targets this exact unique key during rollout and rollback.
 await app.db.prepare(`INSERT INTO pane_visits(day,path,source,device,country,region,campaign,referrer,medium,campaign_source,count)
   SELECT day,path,source,device,country,region,campaign,referrer,medium,campaign_source,1 FROM pane_visits WHERE path='contact'
   ON CONFLICT(day,path,source,device,country,region,campaign,referrer,medium,campaign_source) DO UPDATE SET count=count+1`).run()
 assert.equal((await visit({})).status,204)
 assert.equal((await visit({'X-Pane-Render':proof})).status,204)
 const read=async path=>(await app.request(path,{headers:{Cookie:cookie}})).json()
 assert.deepEqual((await read('/api/pane')).visits,[{path:'contact',count:4}])
 const report=await read('/api/pane/outcomes')
 assert.equal(report.totals.visits,4)
 assert.deepEqual(report.rows.map(row=>[row.revisionId,row.source,row.visits]),[[null,'Direct',2],[draft.id,'Direct',2]])
 const {day}=await app.db.prepare('SELECT day FROM pane_daily_visits').first()
 const dated=await read('/api/pane/outcomes?from='+day+'&to='+day)
 const split=await read('/api/pane/outcomes?breakdown=device&from='+day+'&to='+day)
 assert.deepEqual(split.coverage,dated.coverage)
 assert.deepEqual(split.totals,dated.totals)
 assert.deepEqual(split.missingDevice,{visits:1,inquiries:0})
 assert.deepEqual(dated.rows.map(row=>[row.revisionId,row.visits,row.rate]),[[null,2,null],[draft.id,2,0]])
 assert.deepEqual(dated.totals,{visits:4,inquiries:0,rate:null})
 assert.deepEqual(dated.coverage,{status:'partial',firstRecordedDay:day,legacyVisits:1,lifetimeOnlyInquiries:0})
 // A 0041 Worker can still write undated attribution, even after a new view
 // of the same page. No window can infer the dates of those aggregates.
 await app.db.batch([
  app.db.prepare("INSERT INTO pane_visits(day,path,source,count) VALUES('2030-06-19','contact','Direct',1)"),
  app.db.prepare('UPDATE pane_rendered_visits SET count=count+1'),
  app.db.prepare(`INSERT INTO pane_inquiry_outcomes
   SELECT revision_id,page_id,path,source,campaign,medium,campaign_source,revision_id,page_id,path,?,1 FROM pane_rendered_visits`).bind(quoteDefinition.id),
 ])
 const prior=await read('/api/pane/outcomes?from=2030-06-19&to=2030-06-19')
 assert.deepEqual(prior.totals,{visits:1,inquiries:0,rate:null})
 assert.deepEqual(prior.coverage,{status:'unavailable',firstRecordedDay:day,legacyVisits:1,lifetimeOnlyInquiries:1})
 assert.equal(prior.rows[0].revisionId,null)
 assert.deepEqual((await read('/api/pane/outcomes?from='+day+'&to='+day)).rows,dated.rows)
 const all=await read('/api/pane/outcomes')
 assert.deepEqual(all.totals,{visits:5,inquiries:1,rate:0.2})
 const legacy=await read('/api/pane/outcomes?bookings=current&breakdown=device')
 assert.deepEqual(legacy.totals,{...all.totals,booked:null,untracked:1})
 const missing=legacy.rows.find(row=>row.inquiries)
 assert.deepEqual([missing.device,missing.booked,missing.forms[0].untracked],[null,null,1])
 assert.deepEqual(all.rows.map(row=>[row.revisionId,row.visits,row.inquiries]),[[null,2,0],[draft.id,3,1]])
})

test('rendered outcomes credit delayed service and Contact receipts once across publish, rollback and Worker reopen',async t=>{
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path')
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util')
 const installation=await mkdtemp(join(tmpdir(),'pane-outcomes-'))
 let worker
 t.after(async()=>{await worker?.mf.dispose();await rm(installation,{recursive:true,force:true})})
 await promisify(execFile)(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','foundation','--local','--persist-to',join(installation,'.wrangler/state'),'--config','wrangler.jsonc'],{maxBuffer:1e8,env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
 const {app,cookie,call,site,draft,submit}=await formFixture({marketing:true,installation})
 worker=app
 const read=async(path='/api/pane/outcomes')=>(await worker.request(path,{headers:{Cookie:cookie}})).json()
 const publish=async base=>{
  const saved=await call('/api/pane/prepare',{base,site},cookie)
  assert.equal(saved.status,200)
  const {id}=await saved.json()
  assert.equal((await call('/api/pane/publish',{revision:id},cookie)).status,200)
  return id
 }
 const view=async path=>{
  const html=await (await app.request(path)).text()
  const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,name,value])=>[name,value]))
  const proof=html.match(/data-render="([^"]+)"/)?.[1]
  assert.ok(proof && fields['pane-render'] && fields.consent_schema)
  const visit=slug=>app.request('/site/visit',{method:'POST',headers:{Origin:origin,'User-Agent':'iPhone','Content-Type':'application/json','X-Pane-Render':proof},body:JSON.stringify({path:slug,revision:draft.id,campaign:'forged'})})
  return {fields,visit,html}
 }
 Object.assign(site.pages[2],{id:'repair-page',kind:'service',formId:quoteDefinition.id,links:[{label:'Elsewhere',url:'https://example.org/'}]})
 site.analyticsCampaigns=['winter']
 site.goals=['Repair','Quote'].map(name=>({name,type:'form',page:'services'}))
 const a=await publish(draft.id)
 const first=await Promise.all(Array.from({length:3},()=>view('/site/services?utm_campaign=WINTER&utm_source=google&utm_medium=cpc&private=discard-me')))
 const link=first[0].html.match(/href="(\/site\/contact\?pane-from=[^"]+)"/)?.[1]
 assert.ok(link)
 assert.doesNotMatch(first[0].html,/discard-me|example\.org\/\?pane-from/)
 // Someone from a search reads an ordinary page first. The form still knows the search, and a direct visitor passes nothing on.
 const about=async headers=>(await (await app.request('/site/about',{headers})).text()).match(/href="(\/site\/contact\?pane-from=[^"]+)"/)?.[1]
 const searched=await view(await about({Referer:'https://www.google.com/'})),render=JSON.parse(Buffer.from(searched.fields['pane-render'].split('.')[0],'base64url'))
 assert.deepEqual([render.tags.source,render.entry.path],['Search','about'])
 assert.equal(await about(),undefined);assert.equal(await about({Referer:origin+'/site'}),undefined)
 site.pages[2].title='A second repair offer'
 site.goals=[];site.analyticsCampaigns=['spring']
 const b=await publish(a)
 const second=await Promise.all(Array.from({length:3},()=>view('/site/services?utm_campaign=spring')))
 const contact=await view(link)
 assert.equal((await first[0].visit('about')).status,400)
 for(const item of [...first,...second])assert.equal((await item.visit('services')).status,204)
 assert.equal((await contact.visit('contact')).status,204)
 const send=item=>submit('services',{...item.fields,email_marketing:'yes',attribution:JSON.stringify({campaign:'spring',revisionId:b})})
 for(const item of [first[0],first[0],first[1],second[0],second[1]])assert.equal((await send(item)).status,303)
 assert.equal((await submit('contact',contact.fields,undefined,undefined,true,{'User-Agent':'Macintosh'})).status,303)
 const devices=await read('/api/pane/outcomes?breakdown=device')
 const winter=devices.rows.filter(row=>row.revisionId===a)
 assert.deepEqual(winter.map(row=>[row.device,row.visits,row.inquiries,row.rate]),[['desktop',0,1,null],['phone',3,0,0],['unknown',0,2,null]])
 assert.equal(winter[0].forms[0].revisionId,b)
 const report=await read()
 assert.deepEqual(report.totals,{visits:7,inquiries:5,rate:5/7})
 const landing=report.rows.find(row=>row.revisionId===a)
 assert.deepEqual([landing.pageId,landing.path,landing.campaign,landing.source,landing.campaignSource,landing.medium,landing.visits,landing.inquiries],['repair-page','services','winter','Search','Google','paid search',3,3])
 assert.deepEqual(landing.forms.map(form=>[form.revisionId,form.path,form.inquiries]),[[b,'contact',1],[a,'services',2]])
 assert.deepEqual(report.rows.filter(row=>row.revisionId===b).map(row=>[row.path,row.campaign,row.visits,row.inquiries]),[['contact','winter',1,0],['services','spring',3,2]])
 assert.doesNotMatch(JSON.stringify(report),/example\.test|Synthetic visitor|discard-me|email_marketing|Please repair|forged|idempotency/)
 assert.equal((await call('/api/pane/rollback',{revision:a},cookie)).status,200)
 const dashboard=await read('/api/pane')
 assert.equal(dashboard.messages.length,5)
 assert.deepEqual(dashboard.goals.map(goal=>goal.conversions),[2,2])
 assert.equal(JSON.parse(dashboard.messages.find(row=>row.id===first[0].fields.idempotency).marketing_consent).revisionId,a)
 await worker.mf.dispose()
 worker=await runtime({installation})
 assert.deepEqual(await read(),report)
})

test('reusable typed forms preserve invalid answers, enforce every field type, accept a private five MB PDF and refuse unsafe files through public doors',async()=>{
 const {app,cookie,submit}=await formFixture({photo:true})
 try{
  for(const slug of ['about','contact']){const html=await (await app.request('/site/'+slug)).text();assert.match(html,/Request a quote/);assert.match(html,/aria-describedby="field-phone-help"/);assert.match(html,/name="phone" required aria-required="true"/)}
  const invalid=await submit('contact',{phone:'',email:'bad-email'});assert.equal(invalid.status,400);const html=await invalid.text()
  assert.match(html,/id="field-phone"[^>]*aria-describedby="field-phone-help field-phone-error"[^>]*aria-invalid="true"/);assert.match(html,/Enter a valid email address/);assert.match(html,/value="Synthetic visitor"/);assert.match(html,/Please repair my chair/);assert.match(html,/role="alert"/)
  for(const changes of [{phone:'111'}, {date:'2030-02-30'}, {service:'Unknown'}, {consent:'no'}])assert.equal((await submit('about',changes)).status,400)
  const pdf=new Uint8Array(5*1024*1024);pdf.set(new TextEncoder().encode('%PDF-1.7\nsynthetic-pane-62'));pdf.fill(32,32)
  const lines='First line.\n\nSecond line, '+'long '.repeat(500)+'end';assert.equal((await submit('contact',{message:'x'.repeat(5001)})).status,400)
  const whole=await (await submit('contact',{message:'x'.repeat(4990)})).text();assert.match(whole,/id="field-message-error"[^>]*>Shorten your answers to 5,000 characters in total/);assert.match(whole,/id="field-name-error" hidden><\/p>/)
  const id=crypto.randomUUID(),accepted=await submit('about',{message:lines},new File([pdf],'project.pdf',{type:'application/pdf'}),id);assert.equal(accepted.status,303,await accepted.text())
  const dashboard=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json(),message=dashboard.messages.find(message=>message.id===id),file=message.files[0]
  assert.equal(file.size,pdf.length);assert.match(message.message,/US phone: 312 555 0123/);assert.ok(message.message.replaceAll('\r','').includes('Project details: '+lines),'A long answer keeps its lines')
  assert.equal((await app.request('/app/files/'+file.id)).status,303)
  assert.equal((await app.request('/api/pane/files/'+file.id)).status,401)
  const downloaded=await app.request('/app/files/'+file.id,{headers:{Cookie:cookie}});assert.equal(downloaded.status,200);assert.match(downloaded.headers.get('cache-control'),/private, no-store/);assert.match(downloaded.headers.get('content-disposition'),/attachment/);assert.deepEqual(new Uint8Array(await downloaded.arrayBuffer()),pdf)
  const confirmation=await app.request(accepted.headers.get('location'));assert.match(await confirmation.text(),/Your quote request is safely received/)
  assert.equal((await submit('about',{},new File([new Uint8Array(5*1024*1024+1)],'project.pdf',{type:'application/pdf'}))).status,400)
  assert.equal((await submit('contact',{},new File(['not a PDF'],'project.pdf',{type:'application/pdf'}))).status,400)
  assert.equal((await submit('contact',{},new File(['%PDF-fake'],'project.pdf',{type:'text/plain'}))).status,400)
  // A photo field takes what a phone sends and nothing that only bears its name.
  assert.match(await (await app.request('/site/contact')).text(),/id="field-photo"[^>]* type="file" accept="image\/jpeg,\.jpg,\.jpeg,image\/png,\.png"/)
  const jpeg=new Uint8Array([0xff,0xd8,0xff,0xe0,1,2,3]),sent=crypto.randomUUID()
  assert.equal((await submit('about',{photo:new File([jpeg],'IMG_0042.JPG',{type:'image/jpeg'})},undefined,sent)).status,303)
  const picture=(await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).messages.find(message=>message.id===sent).files[0]
  const opened=await app.request('/app/files/'+picture.id,{headers:{Cookie:cookie}})
  assert.deepEqual([opened.headers.get('content-type'),opened.headers.get('content-disposition')],['image/jpeg','attachment; filename="IMG_0042.JPG"']);assert.deepEqual(new Uint8Array(await opened.arrayBuffer()),jpeg)
  for(const wrong of [new File(['<svg onload=alert(1)>'],'photo.jpg',{type:'image/jpeg'}),new File([jpeg],'photo.svg',{type:'image/svg+xml'}),new File(['%PDF-1.7'],'photo.pdf',{type:'application/pdf'})]){
   const refused=await submit('contact',{photo:wrong});assert.equal(refused.status,400);assert.match(await refused.text(),/Choose a JPEG or PNG photo/)
  }
  assert.equal((await submit('contact',{website:'spam'})).status,403)
  assert.equal((await submit('contact',{},undefined,crypto.randomUUID(),false)).status,403)
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_files').first()).n,2)
  assert.equal((await app.request('/site/contact',{method:'POST',headers:{Origin:'https://foreign.invalid'},body:new FormData()})).status,403)
 }finally{await app.mf.dispose()}
})
test('a form that asks for the two names apart shows both as the sender',async t=>{
 const {app,cookie,call,site,draft,submit}=await formFixture()
 t.after(()=>app.mf.dispose())
 const form=site.forms[0],[name,...others]=form.fields
 form.fields=[{...name,key:'first_name',label:'First name'},{...name,key:'last_name',label:'Last name'},...others]
 const next=await (await call('/api/pane/prepare',{base:draft.id,site},cookie)).json();assert.ok(next.id,JSON.stringify(next));assert.equal((await call('/api/pane/publish',{revision:next.id},cookie)).status,200)
 const id=crypto.randomUUID(),sent=await submit('contact',{first_name:'Ana',last_name:'Núñez'},undefined,id);assert.equal(sent.status,303,await sent.text())
 assert.equal((await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).messages.find(message=>message.id===id).name,'Ana Núñez')
})
test('a phone answer is taken as people write it in any country and reaches the inbox unchanged',async t=>{
 const {app,cookie,submit}=await formFixture()
 t.after(()=>app.mf.dispose())
 const numbers=['03 5550 1234','+61 3 5550 1234','020 7946 0018','+44 (0)20 7946 0018','(312) 555-0123','+1 312 555 0123 ext. 12','030/901820','+33 1 99 00 12 34','０３－５５５０－１２３４','٠٢٠١٢٣٤٥٦٧']
 for(const [index,phone] of numbers.entries()){
  const response=await submit(index%2?'about':'contact',{phone},undefined,undefined,undefined,{'CF-Connecting-IP':'203.0.113.'+(index+1)})
  assert.equal(response.status,303,phone+' '+await response.text())
 }
 const {messages}=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
 for(const phone of numbers)assert.ok(messages.some(row=>row.message.includes('US phone: '+phone+'\n')),phone)
 for(const [index,phone] of ['call me','5550','+44','0'.repeat(40),'123 456 789 or 987 654 321'].entries()){
  const response=await submit(index%2?'about':'contact',{phone},undefined,undefined,undefined,{'CF-Connecting-IP':'198.51.100.'+(index+1)}),html=await response.text()
  assert.equal(response.status,400,phone);assert.match(html,/Enter a phone number with its area code/);assert.ok(html.includes('value="'+phone+'"'),phone)
 }
})
// An independent CSV reader checks embedded newlines and escaped quote fidelity.
function submissionRows(text){
 const rows=[];let row=[],value='',quoted=false
 for(let i=0;i<text.length;i++){
  const char=text[i]
  if(char==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted}
  else if(char===','&&!quoted){row.push(value);value=''}
  else if(char==='\r'&&text[i+1]==='\n'&&!quoted){row.push(value);rows.push(row);row=[];value='';i++}
  else value+=char
 }
 assert.equal(quoted,false,'CSV quotes are balanced')
 return rows
}
test('native submission CSV filters stable forms and inclusive UTC dates beyond the inbox limit without exposing erased or unauthorized records',async()=>{
 let instant=Date.parse('2030-06-19T23:59:59.999Z')
 const {app,call,cookie,site,submit}=await formFixture({now:()=>instant})
 const email=['synthetic-pane-81','example.test'].join('@'),get=(query,credential=cookie)=>app.request('/api/pane/submissions/export?'+query,{headers:{Cookie:credential}})
 const range='form='+quoteDefinition.id+'&from=2030-06-20&to=2030-06-20'
 try{
  // Same display name, different identity: names and placement paths are never filters.
  const other={...structuredClone(quoteDefinition),id:'synthetic-pane-other-form'};site.forms.push(other);site.pages[1].formId=other.id
  const latest=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
  const revision=await (await call('/api/pane/prepare',{site,base:latest.draft.id},cookie)).json();assert.ok(revision.id);await call('/api/pane/publish',{revision:revision.id},cookie)
  const send=async(slug='contact',changes={},id=crypto.randomUUID())=>{assert.equal((await submit(slug,{email,...changes},undefined,id)).status,303);return id}
  const before=await send()
  instant=Date.parse('2030-06-20T00:00:00.000Z');const first=await send('contact',{message:'A comma, a "quote"\r\nand another line',address:'=2+2'})
  const secondForm=await send('about',{message:'Only the second form'})
  const expected=[first]
  for(let i=0;i<101;i++){instant=Date.parse('2030-06-20T12:00:00.000Z')+i*60000;expected.push(await send('contact',{name:'Synthetic visitor '+i}))}
  instant=Date.parse('2030-06-20T23:59:59.999Z');const last=await send();expected.push(last)
  instant=Date.parse('2030-06-21T00:00:00.000Z');const after=await send()
  const dashboard=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json();assert.equal(dashboard.messages.length,100);assert.ok(!dashboard.messages.some(row=>row.id===first),'The first exported record is beyond the inbox cutoff')
  const response=await get(range);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/csv/);assert.match(response.headers.get('cache-control'),/private, no-store/);assert.match(response.headers.get('content-disposition'),/attachment/)
  const text=await response.text(),rows=submissionRows(text),header=rows.shift(),id=header.indexOf('submission_id'),field=key=>header.indexOf('field:'+key)
  assert.deepEqual(rows.map(row=>row[id]).sort(),expected.sort(),'CSV contains the complete independently specified form and date set')
  assert.ok(!rows.some(row=>[before,after,secondForm].includes(row[id])))
  assert.equal(rows.find(row=>row[id]===first)[field('message')],'A comma, a "quote"\r\nand another line','CSV preserves structured multiline text instead of flattened label text')
  assert.equal(rows.find(row=>row[id]===first)[field('address')],"'=2+2",'Spreadsheet formulas are inert')
  assert.equal(rows.find(row=>row[id]===last)[header.indexOf('submitted_at_utc')],'2030-06-20T23:59:59.999Z')
  const otherRows=submissionRows(await (await get('form='+other.id)).text());assert.equal(otherRows.length,2);assert.equal(otherRows[1][0],secondForm)
  // Later schema and name edits cannot relabel or overwrite the retained original receipt.
  const renamed=structuredClone(site);renamed.forms[0].name='Renamed quote';renamed.forms[0].fields.find(field=>field.key==='message').label='Changed label'
  const current=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json(),changed=await (await call('/api/pane/prepare',{site:renamed,base:current.draft.id},cookie)).json();await call('/api/pane/publish',{revision:changed.id},cookie)
  await send('contact',{message:'Replay replacement'},first);assert.equal(await (await get(range)).text(),text,'Replay cannot change original structured values or form identity')
  const found=await (await call('/api/pane/privacy/find',{email},cookie)).json();assert.equal(found.messages.length,106);assert.equal(JSON.parse(found.messages.find(row=>row.id===first).submission).fields.find(field=>field.key==='message').value,'A comma, a "quote"\r\nand another line')
  assert.equal((await get(range,'')).status,401);assert.equal((await app.request('/app/submissions/export?'+range)).status,303)
  for(const query of ['form='+other.id+'&from=2030-02-30','form='+other.id+'&from=2030-06-21&to=2030-06-20','from=2030-06-20'])assert.equal((await get(query)).status,400)
  assert.equal((await app.request('https://elsewhere.invalid/api/pane/submissions/export?'+range,{headers:{Cookie:cookie}})).status,403)
  const scoped=await (await call('/api/pane/tokens/create',{name:'Synthetic CSV scope',scopes:['status:read']},cookie)).json();assert.ok(scoped.token)
  assert.equal((await app.request('/api/pane/submissions/export?'+range,{headers:{Authorization:'Bearer '+scoped.token}})).status,403)
  // Message erasure deletes the structured columns and fences a captured retry.
  assert.equal((await call('/api/pane/messages/erase',{id:first},cookie)).status,200)
  await send('contact',{message:'Erased replay'},first)
  const erasedRows=submissionRows(await (await get(range)).text());assert.equal(erasedRows.length,103);assert.ok(!erasedRows.slice(1).some(row=>row[0]===first),'Erased submission cannot reappear in a download')
  const archive=await exportData(app.db),restored=await runtime()
  try{assert.equal((await restore(restored.db,archive)).phase,'complete');assert.equal(await restored.db.prepare('SELECT COUNT(*) AS n FROM pane_messages WHERE submission IS NOT NULL').first('n'),105);assert.equal(await restored.db.prepare('SELECT submission FROM pane_messages WHERE id=?').bind(first).first(),null)}finally{await restored.mf.dispose()}
  const plain=structuredClone(renamed);delete plain.pages.find(row=>row.slug==='contact').formId
  const nativeCurrent=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json(),nativeDraft=await (await call('/api/pane/prepare',{site:plain,base:nativeCurrent.draft.id},cookie)).json();await call('/api/pane/publish',{revision:nativeDraft.id},cookie)
  const builtin=await send('contact',{message:'Native built-in contact'})
  const builtinRows=submissionRows(await (await get('form=native%3Acontact')).text());assert.equal(builtinRows.length,2);assert.equal(builtinRows[1][0],builtin);assert.equal(builtinRows[1][builtinRows[0].indexOf('field:message')],'Native built-in contact')
 }finally{await app.mf.dispose()}
})
test('private uploads join native archive restore and person export and erasure without replaying old files',async()=>{
 const {app,call,cookie,submit}=await formFixture()
 try{
  const id=crypto.randomUUID(),file=new File(['%PDF-1.7\nsynthetic-pane-63'],'project.pdf',{type:'application/pdf'})
  assert.equal((await submit('contact',{},file,id)).status,303)
  const archive=await exportData(app.db),destination=await runtime()
  try{assert.equal((await restore(destination.db,archive)).phase,'complete');assert.equal((await destination.db.prepare('SELECT COUNT(*) AS n FROM pane_files').first()).n,1);const chunk=await destination.db.prepare('SELECT data FROM pane_file_chunks').first();assert.match(Buffer.from(chunk.data,'base64').toString(),/synthetic-pane-63/)}finally{await destination.mf.dispose()}
  const found=await call('/api/pane/privacy/find',{email:'synthetic-pane-61@example.test'},cookie);assert.equal(found.status,200);const record=await found.json();assert.equal(record.files.length,1);assert.ok(record.fileChunks.length);assert.equal(JSON.parse(record.messages[0].submission).formId,quoteDefinition.id)
  let nativeMail
  const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{nativeMail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
  const token=new URL(nativeMail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),confirmed=await call('/auth/confirm',{token}),freshCookie=confirmed.headers.get('set-cookie').split(';')[0]
  const exported=await call('/api/pane/privacy/export',{email:'synthetic-pane-61@example.test'},freshCookie);assert.equal(exported.status,200);const portable=await exported.json();assert.equal(portable.files.length,1);assert.match(Buffer.from(portable.fileChunks[0].data,'base64').toString(),/synthetic-pane-63/)
  const erased=await call('/api/pane/privacy/erase',{email:'synthetic-pane-61@example.test',confirm:'erase-person-data'},freshCookie);assert.equal(erased.status,200,await erased.text())
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_files').first()).n,0);assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_file_chunks').first()).n,0)
  assert.equal(submissionRows(await (await app.request('/api/pane/submissions/export?form='+quoteDefinition.id,{headers:{Cookie:cookie}})).text()).length,1,'Person erasure excludes every structured answer from CSV')
  assert.equal((await app.request('/app/files/'+record.files[0].id,{headers:{Cookie:cookie}})).status,404)
  await submit('contact',{},file,id);assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_files').first()).n,0)
  const later=await exportData(app.db),empty=await runtime()
  try{await assert.rejects(restore(empty.db,archive,later),/erased_row|erasure_epoch/)}finally{await empty.mf.dispose()}
 }finally{await app.mf.dispose()}
})
test('rejected PDFs leave no stored bytes and only opted-in validated text and metadata can be rescued by the owner',async()=>{
 for(const isolatedLive of [false,true]){
  const {app,call,cookie,submit}=await formFixture({isolatedLive})
  try{
   const read=async()=> (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
   const file=new File(['%PDF-1.7\nsynthetic-pane-65-private-rejected-bytes'],'project.pdf',{type:'application/pdf'})
   const emptyFiles=async()=>{
    assert.equal(await app.db.prepare('SELECT COUNT(*) AS n FROM pane_files').first('n'),0)
    assert.equal(await app.db.prepare('SELECT COUNT(*) AS n FROM pane_file_chunks').first('n'),0)
    const records=await call('/api/pane/privacy/find',{email:'synthetic-pane-61@example.test'},cookie);assert.equal(records.status,200)
    assert.doesNotMatch(await records.text(),/synthetic-pane-65-private-rejected-bytes|JVBERi0x/)
    if(isolatedLive){
     const namespace=await app.mf.getDurableObjectNamespace('PANE_LIVE'),stored=await namespace.get(namespace.idFromName('published-site')).syntheticStored()
     assert.ok(!stored.some(([key])=>key.startsWith('file:')||key.startsWith('message:')),'Rejected uploads never enter durable intake')
     assert.doesNotMatch(JSON.stringify(stored),/synthetic-pane-65-private-rejected-bytes|JVBERi0x/)
    }
   }
   const off=await submit('contact',{website:'synthetic-pane-66'},file);assert.equal(off.status,403);assert.match((await off.json()).error,/Spam verification failed/)
   assert.equal((await read()).rejectedContent.length,0);assert.equal((await read()).messages.length,0);await emptyFiles()
   assert.equal((await call('/api/pane/spam/settings',{enabled:'on',confirm:'change-retention'},cookie)).status,200)
   const id=crypto.randomUUID(),rejected=await submit('contact',{website:'synthetic-pane-66'},file,id);assert.equal(rejected.status,403);assert.match((await rejected.json()).error,/Spam verification failed/)
   let state=await read();assert.equal(state.messages.length,0);assert.equal(state.rejectedContent.length,1)
   const row=state.rejectedContent[0];assert.equal(row.expires_at-Date.parse(row.created_at),30*86400000);assert.match(row.message,/US phone: 312 555 0123/);assert.match(row.message,/Project PDF: project.pdf \(\d+ bytes\)/)
   const review=await (await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text();assert.match(review,/30 days/);assert.match(review,/project.pdf/)
   await emptyFiles()
   assert.equal(submissionRows(await (await app.request('/api/pane/submissions/export?form='+quoteDefinition.id,{headers:{Cookie:cookie}})).text()).length,1,'Rejected answers are absent from CSV before explicit rescue')
   assert.equal((await call('/api/pane/spam/rescue',{id},cookie)).status,400);assert.equal((await read()).messages.length,0,'Viewing or unconfirmed rescue creates no submission')
   assert.equal((await call('/api/pane/spam/rescue',{id,confirm:'rescue-rejected'},cookie)).status,200)
   state=await read();assert.equal(state.messages.length,1);assert.equal(state.messages[0].id,id);assert.equal(state.messages[0].acknowledgment_status,'not_requested');assert.deepEqual(state.messages[0].files,[]);assert.equal(state.rejectedContent.length,0)
   const rescuedCsv=submissionRows(await (await app.request('/api/pane/submissions/export?form='+quoteDefinition.id,{headers:{Cookie:cookie}})).text());assert.equal(rescuedCsv.length,2);assert.equal(rescuedCsv[1][0],id);assert.equal(rescuedCsv[1][rescuedCsv[0].indexOf('field:service')],'Repair');assert.equal(rescuedCsv[1][rescuedCsv[0].indexOf('field:file')],'project.pdf');assert.doesNotMatch(JSON.stringify(rescuedCsv),/synthetic-pane-65-private-rejected-bytes|JVBERi0x/)
   await emptyFiles()
  }finally{await app.mf.dispose()}
 }
})

test('durable typed intake retains private upload chunks through workspace outage and drains once after recovery',async()=>{
 let instant=Date.parse('2030-06-20T12:00:00.000Z')
 const {app,cookie,submit,draft}=await formFixture({isolatedLive:true,marketing:true,now:()=>instant})
 try{
  await app.db.prepare('ALTER TABLE pane_messages RENAME TO synthetic_unavailable_messages').run()
  const pdf=new Uint8Array(5*1024*1024);pdf.set(new TextEncoder().encode('%PDF-1.7\nsynthetic-pane-64'));pdf.fill(32,32)
  const id=crypto.randomUUID(),file=new File([pdf],'project.pdf',{type:'application/pdf'})
  const html=await (await app.request('/site/contact?utm_medium=email')).text()
  const proof=html.match(/name="pane-render" value="([^"]+)"/)[1]
  assert.equal((await submit('contact',{email_marketing:'yes','pane-render':proof},file,id,true,{'User-Agent':'iPhone'})).status,303)
  const namespace=await app.mf.getDurableObjectNamespace('PANE_LIVE'),stub=namespace.get(namespace.idFromName('published-site'))
  const original=(await stub.syntheticStored()).find(([key])=>key==='message:'+id)[1].consent
  assert.deepEqual(original.choices.map(choice=>[choice.channel,choice.granted]),[['email',true],['sms',false]])
  assert.equal(original.receivedAt,'2030-06-20T12:00:00.000Z');assert.equal(original.inquiryId,id)
  await submit('contact',{sms_marketing:'yes'},file,id)
  assert.deepEqual((await stub.syntheticStored()).find(([key])=>key==='message:'+id)[1].consent,original,'An outage retry cannot replace affirmative or absent choices')
  assert.equal((await app.request('/site/about')).status,200)
  instant=Date.parse('2030-06-21T00:01:00Z')
  await app.request('/site/about')
  await app.db.prepare('ALTER TABLE synthetic_unavailable_messages RENAME TO pane_messages').run()
  const worker=await app.mf.getWorker();assert.equal((await worker.scheduled({scheduledTime:new Date(instant),cron:'* * * * *'})).outcome,'ok')
  const dashboard=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json(),receipt=dashboard.messages.find(message=>message.id===id);assert.equal(receipt.files.length,1);assert.equal(JSON.parse(receipt.submission).formId,quoteDefinition.id);assert.equal(JSON.parse(receipt.submission).fields.find(field=>field.key==='service').value,'Repair')
  assert.deepEqual(JSON.parse(receipt.marketing_consent),original,'Recovery retains the captured wording, choices and acceptance time')
  const response=await app.request('/app/files/'+receipt.files[0].id,{headers:{Cookie:cookie}});assert.deepEqual(new Uint8Array(await response.arrayBuffer()),pdf)
  await submit('contact',{},file,id);await worker.scheduled({scheduledTime:new Date(instant+60000),cron:'* * * * *'})
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_files').first()).n,1)
  const report=await (await app.request('/api/pane/outcomes',{headers:{Cookie:cookie}})).json()
  assert.deepEqual(report.rows.map(row=>[row.revisionId,row.source,row.inquiries,row.rate]),[[draft.id,'Email',1,null]])
  const daily=async day=>(await (await app.request('/api/pane/outcomes?from='+day+'&to='+day,{headers:{Cookie:cookie}})).json()).rows
  const split=await (await app.request('/api/pane/outcomes?breakdown=device&from=2030-06-20&to=2030-06-20',{headers:{Cookie:cookie}})).json()
  assert.deepEqual(split.rows,[{...report.rows[0],device:'phone'}])
  assert.deepEqual(await daily('2030-06-20'),report.rows)
  assert.deepEqual(await daily('2030-06-21'),[],'Drain and replay cannot move the acceptance day')
 }finally{await app.mf.dispose()}
})

test('marketing choices bind published wording to immutable enquiry receipts and travel through export, archives and erasure without subscription delivery',async()=>{
 let instant=Date.parse('2030-06-20T12:00:00.000Z'),outbound=[]
 const {app,call,cookie,site,draft,submit}=await formFixture({marketing:true,now:()=>instant,observeOutbound:request=>outbound.push(new URL(request.url).hostname)})
 const email=['synthetic-pane-61','example.test'].join('@'),read=async id=>JSON.parse(await app.db.prepare('SELECT marketing_consent FROM pane_messages WHERE id=?').bind(id).first('marketing_consent'))
 try{
  const html=await (await app.request('/site/contact')).text(),schema=html.match(/name="consent_schema" value="([^"]+)"/)[1]
  for(const key of ['email_marketing','sms_marketing']){const control=html.match(new RegExp('<input[^>]+name="'+key+'"[^>]*>'))?.[0];assert.match(control,/type="checkbox" value="yes"/);assert.doesNotMatch(control,/\bchecked|\brequired/,'Marketing starts optional and unchecked')}
  assert.match(html,/Cedar Street Studio\. Message frequency: Up to four messages per month/)
  for(const mutate of [form=>form.fields.find(field=>field.type==='sms-consent').required=true,form=>delete form.fields.find(field=>field.type==='sms-consent').frequency]){
   const invalid=structuredClone(site);mutate(invalid.forms[0]);assert.equal((await call('/api/pane/prepare',{site:invalid,base:draft.id},cookie)).status,400)
  }
  assert.equal((await submit('contact',{email_marketing:'on'})).status,400,'Only an explicit supported checkbox value grants permission')
  const id=crypto.randomUUID();assert.equal((await submit('contact',{email_marketing:'yes',receivedAt:'1900-01-01T00:00:00Z'},undefined,id)).status,303)
  const original=await read(id)
  assert.deepEqual(original,{version:1,inquiryId:id,formId:quoteDefinition.id,page:'contact',pageId:draft.site.pages.find(page=>page.slug==='contact').id??'contact',revisionId:draft.id,receivedAt:'2030-06-20T12:00:00.000Z',choices:[
   {channel:'email',fieldKey:'email_marketing',granted:true,wording:'Send me studio news by email.\nYou can withdraw your choice.'},
   {channel:'sms',fieldKey:'sms_marketing',granted:false,wording:'Send me studio updates by text. — Cedar Street Studio. Message frequency: Up to four messages per month.\nMessage and data rates may apply.'},
  ]})
  const changed=structuredClone(site);changed.forms[0].fields.find(field=>field.type==='email-consent').label='A different published email offer.'
  const prepared=await (await call('/api/pane/prepare',{site:changed,base:draft.id},cookie)).json();assert.ok(prepared.id)
  const beforePublish=crypto.randomUUID();assert.equal((await submit('contact',{email_marketing:'yes'},undefined,beforePublish)).status,303);assert.equal((await read(beforePublish)).choices[0].wording,original.choices[0].wording,'Draft wording never changes the live prompt or receipt')
  assert.equal((await call('/api/pane/publish',{revision:prepared.id},cookie)).status,200)
  const staleId=crypto.randomUUID(),stale=await submit('contact',{consent_schema:schema,email_marketing:'yes'},undefined,staleId);assert.equal(stale.status,400);const staleHtml=await stale.text();assert.match(staleHtml,/The consent wording changed/);assert.doesNotMatch(staleHtml,/name="email_marketing"[^>]* checked/);assert.equal(await app.db.prepare('SELECT id FROM pane_messages WHERE id=?').bind(staleId).first(),null)
  instant+=60000;await submit('contact',{sms_marketing:'yes'},undefined,id);assert.deepEqual(await read(id),original,'Retries cannot rewrite choices, wording, time or page')
  const smsId=crypto.randomUUID();assert.equal((await submit('about',{sms_marketing:'yes'},undefined,smsId)).status,303);assert.deepEqual((await read(smsId)).choices.map(choice=>[choice.channel,choice.granted]),[['email',false],['sms',true]])
  const absentId=crypto.randomUUID();assert.equal((await submit('contact',{},undefined,absentId)).status,303);assert.deepEqual((await read(absentId)).choices.map(choice=>choice.granted),[false,false])
  const policies=await (await call('/api/pane/policies/generate',{base:prepared.id},cookie)).json();assert.ok(policies.id);const policy=policies.site.pages.find(page=>page.slug==='privacy-policy').body;assert.match(policy,/separate and optional/);assert.match(policy,/currently marked booked/);assert.ok(policy.includes(marketingFields[1].label));assert.doesNotMatch(policy,/Mailchimp|Orbit|Mango/,'Unconnected providers are never invented')
  const inbox=await (await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text();assert.match(inbox,/Marketing consent records/);assert.match(inbox,/SMS: Not consented/);assert.match(inbox,/2030-06-20T12:00:00.000Z/)
  const csv=submissionRows(await (await app.request('/api/pane/submissions/export?form='+quoteDefinition.id,{headers:{Cookie:cookie}})).text());assert.deepEqual(JSON.parse(csv.find(row=>row[0]===id)[csv[0].indexOf('marketing_consent')]),original)
  const archive=await exportData(app.db),destination=await runtime()
  try{
   assert.equal((await restore(destination.db,archive)).phase,'complete')
   assert.deepEqual(JSON.parse(await destination.db.prepare('SELECT marketing_consent FROM pane_messages WHERE id=?').bind(id).first('marketing_consent')),original)
   assert.equal(await destination.db.prepare('SELECT COUNT(*) AS n FROM pane_booking_links').first('n'),4)
  }finally{await destination.mf.dispose()}
  let nativeMail
  const native=createOperatorAuth({clock:()=>instant,db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{nativeMail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
  const token=new URL(nativeMail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),confirmed=await call('/auth/confirm',{token}),fresh=confirmed.headers.get('set-cookie').split(';')[0]
  assert.equal((await call('/api/pane/privacy/export',{email},'')).status,401)
  const exported=await call('/api/pane/privacy/export',{email},fresh);assert.equal(exported.status,200);const portable=await exported.json();assert.equal(portable.marketingConsents.length,4);assert.deepEqual(portable.marketingConsents.find(row=>row.inquiryId===id),original)
  assert.equal((await call('/api/pane/privacy/erase',{email,confirm:'erase-person-data'},fresh)).status,200)
  await submit('contact',{email_marketing:'yes',sms_marketing:'yes'},undefined,id)
  const after=await (await call('/api/pane/privacy/find',{email},fresh)).json();assert.deepEqual(after.marketingConsents,[]);assert.deepEqual(after.messages,[])
  assert.equal(await app.db.prepare('SELECT COUNT(*) AS n FROM pane_booking_links').first('n'),0)
  const erased=await (await app.request('/api/pane/outcomes?bookings=current',{headers:{Cookie:fresh}})).json()
  assert.deepEqual(erased.totals,{visits:0,inquiries:4,rate:null,booked:null,untracked:4})
  const later=await exportData(app.db),empty=await runtime()
  try{await assert.rejects(restore(empty.db,archive,later),/erased_row|erasure_epoch/)}finally{await empty.mf.dispose()}
  assert.deepEqual([...new Set(outbound)],['challenges.cloudflare.com'],'Recording choices never initiates a subscription or marketing request')
 }finally{await app.mf.dispose()}
})

test('section drafts preserve validated layout and reading text through publication, conflict and rollback',async()=>{
 const app=await runtime();let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const dashboard=async()=> (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
 try {
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  const site=structuredClone(fixture),page=site.pages.find(page=>page.slug==='services')
  page.body='Synthetic section heading\n\nSynthetic section detail'
  page.sections=[{id:'synthetic-pane-section',kind:'columns',ratio:'2:1',background:'#AABBCC',phone:{paddingTop:12,paddingBottom:16,height:'medium',hidden:false},paddingTop:96,blocks:[{id:'synthetic-pane-block-1',kind:'text',text:'Synthetic section heading',phone:{column:2,span:8,row:2,hidden:false},format:'h2',column:2,span:6,align:'right'},{id:'synthetic-pane-block-2',kind:'text',text:'Synthetic section detail',column:8,span:5,row:2}]}]
  const prepared=await call('/api/pane/prepare',{site,base:''});assert.equal(prepared.status,200,await prepared.clone().text())
  const first=await prepared.json(),stored=first.site.pages.find(page=>page.slug==='services')
  assert.deepEqual(stored.sections[0].phone,{paddingTop:12,paddingBottom:16,height:'medium',hidden:false});assert.deepEqual(stored.sections[0].blocks[0].phone,{column:2,span:8,row:2,hidden:false})
  assert.equal(stored.sections[0].ratio,'2:1');assert.equal(stored.sections[0].background,'#aabbcc')
  assert.deepEqual(stored.sections[0].blocks.map(({column,span,row,align})=>({column,span,row,align})),[{column:2,span:6,row:1,align:'right'},{column:8,span:5,row:2,align:'left'}])
  assert.equal((await app.request('/api/pane/pages',{headers:{Cookie:cookie}})).status,200)
  assert.equal((await call('/api/pane/publish',{revision:first.id})).status,200)
  const rendered=await app.request('/site/services'),renderedHtml=await rendered.text()
  assert.match(renderedHtml,/<h2 data-block="synthetic-pane-block-1"[^>]*>Synthetic section heading<\/h2>/)
  assert.match(renderedHtml,/grid-column:2\/span 6/)
  assert.match(rendered.headers.get('content-security-policy'),/style-src 'self'.*'sha256-/)
  assert.match(await (await app.request('/site/search?q=Synthetic%20section%20detail')).text(),/href="\/site\/services"/)
  const changed=structuredClone(first.site);changed.pages.find(page=>page.slug==='services').sections[0].paddingTop=120
  const secondResponse=await call('/api/pane/prepare',{site:changed,base:first.id});assert.equal(secondResponse.status,200)
  const second=await secondResponse.json()
  const conflict=await call('/api/pane/prepare',{site:first.site,base:first.id});assert.equal(conflict.status,409)
  assert.equal((await conflict.json()).latest.site.pages.find(page=>page.slug==='services').sections[0].paddingTop,120)
  assert.equal((await call('/api/pane/publish',{revision:second.id})).status,200)
  assert.equal((await call('/api/pane/rollback',{revision:first.id})).status,200)
  assert.deepEqual((await dashboard()).live.site.pages.find(page=>page.slug==='services').sections,stored.sections)
  const before=(await dashboard()).revisions.length
  for(const mutate of [
   p=>p.sections[0].blocks[0].span=12,
   p=>p.sections[0].phone.hidden='yes',
   p=>p.sections[0].blocks[0].phone.span=12,
   p=>p.sections[0].phone.paddingTop=-1,
   p=>p.sections[0].phone.style='display:none',
   p=>p.sections[0].blocks[1].id=p.sections[0].blocks[0].id,
   p=>p.sections[0].background='url(https://invalid.example)',
   p=>p.sections[0].blocks[0].kind='html',
   p=>p.sections[0].blocks[0].text='Unindexed hidden text',
   p=>p.sections[0].blocks[0].column=2.5,
   p=>p.sections[0].blocks[0].style='position:fixed',
   p=>p.importedHtml='<p>Synthetic section heading</p><p>Synthetic section detail</p>',
  ]) {
   const invalid=structuredClone(first.site);mutate(invalid.pages.find(page=>page.slug==='services'))
   assert.equal((await call('/api/pane/prepare',{site:invalid,base:second.id})).status,400)
  }
  assert.equal((await dashboard()).revisions.length,before,'Invalid section drafts never create revisions')
 }finally{await app.mf.dispose()}
})

test('reusable section references propagate across five immutable pages and detached copies remain independent',async()=>{
 const app=await runtime();let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const dashboard=async()=> (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic component owner'})).headers.get('set-cookie').split(';')[0]
  const initial=await (await call('/api/pane/prepare',{site:fixture,base:''})).json()
  const created=await call('/api/pane/component-create',{base:initial.id,slug:'home',section:'body',componentName:'Announcement'});assert.equal(created.status,200,await created.clone().text())
  const first=await created.json(),component=first.site.components[0]
  let site=structuredClone(first.site)
  for(const page of site.pages.slice(1))page.sections=[{...component.section,id:'synthetic-pane-'+page.slug,component:component.id}]
  const placed=await (await call('/api/pane/prepare',{site,base:first.id})).json()
  site=structuredClone(placed.site);site.components[0].section.blocks[0].text='Synthetic announcement changed once'
  const changed=await call('/api/pane/prepare',{site,base:placed.id});assert.equal(changed.status,200,await changed.clone().text());const second=await changed.json()
  for(const page of second.site.pages){
   assert.equal(page.body,'Synthetic announcement changed once')
   assert.match(await (await app.request('/preview/'+second.id+'/'+page.slug,{headers:{Cookie:cookie}})).text(),/Synthetic announcement changed once/)
  }
  assert.deepEqual((await dashboard()).revisions.find(row=>row.id===placed.id).site,placed.site)
  site=structuredClone(second.site);delete site.pages[4].sections[0].component
  const detached=await (await call('/api/pane/prepare',{site,base:second.id})).json()
  site=structuredClone(detached.site);site.components[0].section.blocks[0].text='Synthetic next announcement'
  const third=await (await call('/api/pane/prepare',{site,base:detached.id})).json()
  assert.equal(third.site.pages[4].body,'Synthetic announcement changed once')
  for(const page of third.site.pages.slice(0,4))assert.equal(page.body,'Synthetic next announcement')
  assert.equal((await call('/api/pane/prepare',{site:second.site,base:second.id})).status,409)
  assert.equal((await call('/api/pane/publish',{revision:third.id})).status,200)
  assert.match(await (await app.request('/site/contact')).text(),/Synthetic announcement changed once/)
  const invalid=structuredClone(third.site);invalid.components=[]
  assert.equal((await call('/api/pane/prepare',{site:invalid,base:third.id})).status,400)
  assert.equal((await call('/api/pane/rollback',{revision:placed.id})).status,400,'An unpublished component snapshot cannot bypass approval')
 }finally{await app.mf.dispose()}
})

test('custom code requires owner authoring and approved immutable live revisions while previews and privacy refusals stay inert',async()=>{
 for(const isolatedLive of [false,true]){
 const app=await runtime({isolatedLive});let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic code owner'})).headers.get('set-cookie').split(';')[0]
  const site=structuredClone(fixture);site.customCode={tags:JSON.stringify([{provider:'plausible',category:'analytics',account:'synthetic-pane-1.test'},{provider:'meta',category:'advertising',account:'synthetic-pane-2'}]),css:'.proof { color: rgb(120, 20, 60) }',html:'<p class="proof">Synthetic embed</p>',header:'<meta name="synthetic-verification" content="synthetic-pane-1"><meta name="broken-verification" content="\uDC00\uDC00">',footer:'<script>window.syntheticFooter=true</script>'};site.pages[4].customCode={header:'<script>window.syntheticThankYou=true</script>'}
  const response=await call('/api/pane/prepare',{site,base:''});assert.equal(response.status,200,await response.clone().text());const prepared=await response.json()
  const preview=await app.request('/preview/'+prepared.id+'/contact',{headers:{Cookie:cookie}})
  assert.doesNotMatch(await preview.text(),/data-custom-code|data-marketplace|pane-custom-code.js|pane-tags.js|syntheticThankYou/)
  assert.doesNotMatch(preview.headers.get('content-security-policy'),/unsafe-inline/)
  assert.equal((await call('/api/pane/publish',{revision:prepared.id})).status,200)
  const live=await app.request('/site/contact'),html=await live.text()
  assert.equal(live.status,200,'Broken characters in header code never take the live page down')
  assert.match(html,/data-marketplace/);assert.match(live.headers.get('content-security-policy'),/connect.facebook.net/);assert.match(html,/data-custom-code/);assert.match(html,/syntheticThankYou/)
  assert.match(live.headers.get('content-security-policy'),/script-src 'self'.*'sha256-/)
  const home=await app.request('/site');assert.doesNotMatch(await home.text(),/syntheticThankYou/)
  for(const headers of [{'Sec-GPC':'1'},{DNT:'1'}]){
   const quiet=await app.request('/site/contact',{headers});assert.doesNotMatch(await quiet.text(),/data-custom-code|data-marketplace|pane-custom-code.js|pane-tags.js|syntheticThankYou/)
   assert.doesNotMatch(quiet.headers.get('content-security-policy'),/unsafe-inline|frame-src 'self'/)
  }
  let mail;const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:'synthetic-pane-code-admin@example.test',displayName:'Synthetic admin',role:'admin'})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const adminCookie=(await call('/auth/confirm',{token})).headers.get('set-cookie').split(';')[0]
  const changed=structuredClone(prepared.site);changed.customCode.html='<p>Unapproved replacement</p>'
  const denied=await app.request('/api/pane/prepare',{method:'POST',headers:{Cookie:adminCookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({site:changed,base:prepared.id})})
  assert.equal(denied.status,403)
  const changedTag=structuredClone(prepared.site);changedTag.customCode.tags=JSON.stringify([{provider:'meta',category:'advertising',account:'synthetic-pane-3'}]);assert.equal((await app.request('/api/pane/prepare',{method:'POST',headers:{Cookie:adminCookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({site:changedTag,base:prepared.id})})).status,403,'Tag changes inherit owner-only authoring')
  for(const tags of [[{provider:'meta',category:'analytics',account:'synthetic-pane-1'}],[{provider:'unknown',category:'advertising',account:'synthetic-pane-1'}],[{provider:'plausible',category:'analytics',account:'https://unexpected.test'}]]){const invalid=structuredClone(prepared.site);invalid.customCode.tags=JSON.stringify(tags);assert.equal((await call('/api/pane/prepare',{site:invalid,base:prepared.id})).status,400)}
  const imported=await app.request('/api/pane/import/dry-run',{method:'POST',headers:{Cookie:adminCookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({source:JSON.stringify({...changed,schemaVersion:1})})});assert.equal(imported.status,403,'Imports cannot bypass owner-only custom code authoring')
  for(const css of ['@import "https://external.invalid/x.css";', '.proof { background: url(/api/pane) }', '.proof { background: image-set("https://external.invalid/x.png" 1x) }', '.proof { color: \\72 ed }']){const unsafe=structuredClone(changed);unsafe.customCode.css=css;assert.equal((await call('/api/pane/prepare',{site:unsafe,base:prepared.id})).status,400,'Resource-loading CSS stays denied')}
  const next=await call('/api/pane/prepare',{site:changed,base:prepared.id});assert.equal(next.status,200)
  const replacement=await next.json()
  assert.notEqual(replacement.id,prepared.id,'A code edit creates a new immutable version')
  assert.deepEqual((await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).revisions.find(row=>row.id===prepared.id).site,prepared.site,'Published source bytes never change')
  assert.doesNotMatch(await (await app.request('/site/contact')).text(),/Unapproved replacement/)
  assert.equal((await call('/api/pane/rollback',{revision:replacement.id})).status,400,'Every changed code version needs a new approval')
  assert.equal((await call('/api/pane/publish',{revision:replacement.id})).status,200)
  assert.match(await (await app.request('/site/contact')).text(),/Unapproved replacement/)
  const revoke={revision:replacement.id,confirm:'revoke-publication'}
  assert.equal((await app.request('/api/pane/publication-revoke',{method:'POST',headers:{Cookie:adminCookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(revoke)})).status,403)
  assert.equal((await call('/api/pane/publication-revoke',{revision:replacement.id})).status,400)
  assert.match(await (await app.request('/site/contact')).text(),/Unapproved replacement/)
  assert.equal((await call('/api/pane/publication-revoke',revoke)).status,200)
  for(const path of ['/site','/site/contact','/site/search'])assert.doesNotMatch(await (await app.request(path)).text(),/data-custom-code|data-marketplace|Unapproved replacement|Synthetic embed/,'Revoked approval takes every live door down on the next request')
  assert.equal((await call('/api/pane/publish',{revision:replacement.id})).status,400,'A revoked version cannot be republished')
  assert.equal((await call('/api/pane/rollback',{revision:replacement.id})).status,400,'Rollback cannot revive revoked code')
  const events=await (await app.request('/api/pane/activity',{headers:{Cookie:cookie}})).json()
  assert.ok(events.some(event=>event.action==='publication.revoke'&&event.subject==='revision:'+replacement.id),'Revocation is retained in the owner activity log')
  const renewed=await (await call('/api/pane/prepare',{site:replacement.site,base:replacement.id})).json()
  assert.equal((await call('/api/pane/publish',{revision:renewed.id})).status,200,'A new draft requires explicit approval after revocation')

 }finally{await app.mf.dispose()}
 }
})


test('FAQ sections keep ordered plain-text disclosures through draft preview and publication',async()=>{
 const app=await runtime();let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic FAQ owner'})).headers.get('set-cookie').split(';')[0]
  const site=structuredClone(fixture),page=site.pages.find(page=>page.slug==='services')
  const items=[
   {question:'Where can I collect orders?',answer:'Use the north workshop entrance.'},
   {question:'Can I bring a chair & table?',answer:'Yes. Mention <large item> at booking.\nWe have a loading bay.'},
  ]
  page.body=items.map(({question,answer})=>question+'\n'+answer).join('\n\n')
  page.sections=[{id:'synthetic-pane-faq-section',blocks:[{id:'synthetic-pane-faq',kind:'accordion',items,text:page.body}]}]
  const response=await call('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text())
  const draft=await response.json()
  assert.deepEqual(draft.site.pages.find(page=>page.slug==='services').sections[0].blocks[0].items,items)
  const invalidCases=[
   block=>delete block.items,
   block=>block.items=[],
   block=>block.items[0].question=' ',
   block=>block.items[0].answer={html:'<strong>Styled answer</strong>'},
   block=>block.items[0].open=true,
   block=>block.items.reverse(),
   block=>block.kind='text',
  ]
  for(const mutate of invalidCases){
   const invalid=structuredClone(draft.site)
   mutate(invalid.pages.find(page=>page.slug==='services').sections[0].blocks[0])
   assert.equal((await call('/api/pane/prepare',{site:invalid,base:draft.id})).status,400)
  }
  const preview='/preview/'+draft.id+'/services'
  assert.equal((await app.request(preview,{redirect:'manual'})).status,303)
  assert.doesNotMatch(await (await app.request('/site/services')).text(),/north workshop entrance/)
  const markup='<details data-faq-item><summary>Where can I collect orders?</summary><p>Use the north workshop entrance.</p></details><details data-faq-item><summary>Can I bring a chair &amp; table?</summary><p>Yes. Mention &lt;large item&gt; at booking.\nWe have a loading bay.</p></details>'
  const previewResponse=await app.request(preview,{headers:{Cookie:cookie}})
  assert.equal(previewResponse.status,200)
  assert.ok((await previewResponse.text()).includes(markup))
  assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
  const live=await app.request('/site/services')
  assert.equal(live.status,200);assert.ok((await live.text()).includes(markup))
  assert.match(await (await app.request('/site/search?q=north%20workshop%20entrance')).text(),/href="\/site\/services"/)
  const faqSections=site=>site.pages.find(page=>page.slug==='services').sections
  const source=JSON.stringify({schemaVersion:1,...draft.site})
  const preflight=await call('/api/pane/import/dry-run',{source})
  assert.equal(preflight.status,200,await preflight.clone().text())
  const plan=await preflight.json()
  assert.deepEqual(faqSections(plan.site),faqSections(draft.site))
  const imported=await call('/api/pane/import/apply',{source,fingerprint:plan.fingerprint})
  assert.equal(imported.status,200,await imported.clone().text())
  const dashboard=await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
  assert.deepEqual(faqSections(dashboard.draft.site),faqSections(draft.site))

  const archive=await exportData(app.db),destination=await runtime()
  try{
   assert.equal((await destination.request(preview,{headers:{Cookie:cookie}})).status,303)
   assert.doesNotMatch(await (await destination.request('/site/services')).text(),/north workshop entrance/)
   assert.equal((await restore(destination.db,archive)).phase,'complete')
   const row=await destination.db.prepare('SELECT site FROM pane_revisions WHERE id=?').bind(draft.id).first()
   assert.deepEqual(faqSections(JSON.parse(row.site)),faqSections(draft.site))
   const restored=await destination.request('/site/services')
   assert.equal(restored.status,200);assert.ok((await restored.text()).includes(markup))
  }finally{await destination.mf.dispose()}
 }finally{await app.mf.dispose()}
})

test('rich section text keeps semantic formatting and nested lists through immutable publication and rollback',async()=>{
 const app=await runtime();let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const leaf=text=>({tag:'text',text}),element=(tag,...children)=>({tag,children})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  const site=structuredClone(fixture),page=site.pages.find(page=>page.slug==='services')
  const content=[element('h2',leaf('Workshop heading')),element('p',element('strong',leaf('Bold')),leaf(' '),element('em',leaf('italic')),leaf(' '),element('u',leaf('underline')),leaf(' '),element('s',leaf('strike'))),element('ul',element('li',leaf('Outer bullet'),element('ul',element('li',leaf('Nested bullet'))))),element('ol',element('li',leaf('Outer number'),element('ol',element('li',leaf('Nested number')))))]
  content[0].align='center';content[1].align='right';content[2].children[0].align='left';content[3].children[0].align='justify'
  page.body='Workshop heading\nBold italic underline strike\n\nOuter bullet\nNested bullet\n\n\nOuter number\nNested number'
  page.sections=[{id:'synthetic-pane-rich-section',blocks:[{id:'synthetic-pane-rich-block',kind:'text',format:'div',text:page.body,content,align:'justify'}]}]
  const response=await call('/api/pane/prepare',{site,base:''});assert.equal(response.status,200,await response.clone().text())
  const first=await response.json();assert.deepEqual(first.site.pages.find(page=>page.slug==='services').sections[0].blocks[0].content,content)
  assert.equal((await call('/api/pane/publish',{revision:first.id})).status,200)
  const html=await (await app.request('/site/services')).text()
  for(const fragment of ['<h2 data-text-align="center">Workshop heading</h2>','<p data-text-align="right">','<li data-text-align="left">','<li data-text-align="justify">','<strong>Bold</strong>','<em>italic</em>','<u>underline</u>','<s>strike</s>','<ul><li data-text-align="left">Outer bullet<ul><li>Nested bullet</li></ul></li></ul>','<ol><li data-text-align="justify">Outer number<ol><li>Nested number</li></ol></li></ol>','text-align:justify'])assert.ok(html.includes(fragment),fragment)
  assert.match(await (await app.request('/site/search?q=Nested%20bullet')).text(),/href="\/site\/services"/)
  const invalidCases=[
   block=>block.content[0].tag='script',
   block=>block.content[0].align='arbitrary',
   block=>block.content[1].children[0].align='left',
   block=>block.content[0].onclick='alert(1)',
   block=>block.content[1].children[0].children[0].text='Unindexed hidden content',
   block=>block.content[2].children[0].children[1].children[0].children.push(element('ul',element('li',leaf('Too deep')))),
   block=>block.content[0].children=[element('ul',element('li',leaf('Invalid heading child')))],
  ]
  for(const mutate of invalidCases){const invalid=structuredClone(first.site);mutate(invalid.pages.find(page=>page.slug==='services').sections[0].blocks[0]);assert.equal((await call('/api/pane/prepare',{site:invalid,base:first.id})).status,400)}
  const changed=structuredClone(first.site),changedPage=changed.pages.find(page=>page.slug==='services');changedPage.sections[0].blocks[0].content=[leaf('Later text')];changedPage.sections[0].blocks[0].text=changedPage.body='Later text'
  const next=await call('/api/pane/prepare',{site:changed,base:first.id});assert.equal(next.status,200);const second=await next.json()
  assert.equal((await call('/api/pane/publish',{revision:second.id})).status,200)
  assert.equal((await call('/api/pane/rollback',{revision:first.id})).status,200)
  assert.ok((await (await app.request('/site/services')).text()).includes('<strong>Bold</strong>'))
 }finally{await app.mf.dispose()}
})

test('image drafts preserve explicit descriptions and publication refuses missing alt while warning about headings and contrast',async()=>{
 for(const isolatedLive of [false,true]){
 const app=await runtime({isolatedLive});let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const png=await readFile('public/brand/icon-192.png'),image={src:'data:image/png;base64,'+png.toString('base64'),width:png.readUInt32BE(16),height:png.readUInt32BE(20),decorative:false}
  const text={id:'synthetic-pane-text',kind:'text',text:'Our bakery',format:'h3',column:1,span:12,row:1},picture={id:'synthetic-pane-image',kind:'image',text:'',image,column:1,span:12,row:2}
  const site={name:'Synthetic bakery',description:'Fresh bread every morning.',pages:[{slug:'home',title:'Welcome',body:'Our bakery',sections:[{id:'synthetic-pane-section',kind:'text',background:'#222222',blocks:[text,picture]}]}]}
  let response=await call('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text());let draft=await response.json()
  assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,400)
  assert.match(await (await app.request('/app/sites',{headers:{Cookie:cookie}})).text(),/An image needs alternative text/)
  assert.match(await (await app.request('/app/sites',{headers:{Cookie:cookie}})).text(),/Heading 3 follows Heading 1/)
  assert.match(await (await app.request('/app/sites',{headers:{Cookie:cookie}})).text(),/contrast is below/)
  assert.equal((await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).live,null)
  picture.image={...image,alt:'',decorative:true};text.format='h2';site.pages[0].sections[0].background='#ffffff'
  response=await call('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text());draft=await response.json();assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
  assert.match(await (await app.request('/site')).text(),/alt="" role="presentation"/)
  const bad=structuredClone(draft.site);bad.pages[0].sections[0].blocks[1].image.decorative=false
  const pending=await (await call('/api/pane/prepare',{site:bad,base:draft.id})).json()
  const review=await (await call('/api/pane/page-request-review',{base:pending.id,page:'home'})).json()
  assert.equal((await call('/api/pane/page-publish',{base:pending.id,page:'home',request:review.id})).status,400,'Selected approvals require image descriptions too')
  picture.image={...image,alt:'Bakery workshop mark',crop:{ratio:'4:3',width:4,height:3,x:65,y:30}};picture.text='Bakery workshop mark';site.pages[0].body='Our bakery\n\nBakery workshop mark'
  response=await call('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text());draft=await response.json();assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
  assert.match(await (await app.request('/site')).text(),/alt="Bakery workshop mark"/)
  assert.deepEqual(draft.site.pages[0].sections[0].blocks[1].image.crop,picture.image.crop)
  assert.match(await (await app.request('/site')).text(),/aspect-ratio:4\/3;object-fit:cover;object-position:65% 30%/)
  const originalBytes=await readFile('public/site/cake-3.webp')
  picture.image.original='data:image/webp;base64,'+originalBytes.toString('base64');picture.image.rotation=90
  response=await call('/api/pane/prepare',{site,base:draft.id});assert.equal(response.status,200,await response.clone().text());const rotated=await response.json()
  assert.equal(rotated.site.pages[0].sections[0].blocks[1].image.original,picture.image.original,'Exact upload bytes survive the immutable draft')
  const stale=await call('/api/pane/prepare',{site,base:draft.id});assert.equal(stale.status,409,'Image edits preserve the revision conflict boundary')
  assert.equal((await call('/api/pane/publish',{revision:rotated.id})).status,200)
  const publicHtml=await (await app.request('/site')).text()
  const served=await app.request('/site?pane-image=synthetic-pane-image&width=0');assert.equal(served.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await served.arrayBuffer()),png);assert.equal(served.headers.get('cache-control'),'private, no-store')
  assert.equal((await app.request('/site?pane-image=synthetic-pane-image&width=480')).status,404,'Only retained rendition widths can be served')
  assert.equal((await app.request('/site?pane-image=missing&width=0')).status,404)
  const head=await app.request('/site?pane-image=synthetic-pane-image&width=0',{method:'HEAD'});assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0)
  assert.ok(!publicHtml.includes(picture.image.original),'The retained upload is not embedded in the public document')
  const signedOut=await app.request('/api/pane');assert.equal(signedOut.status,401,'Original upload custody remains behind native authentication')
  assert.equal((await (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()).draft.site.pages[0].sections[0].blocks[1].image.original,picture.image.original,'Reopened owner draft keeps the exact upload')
  for(const mutate of [p=>p.image.rotation=45,p=>p.image.rotation='90',p=>p.image.original='data:image/webp;base64,c3ludGhldGljLXBhbmUtMQ==']){
   const invalid=structuredClone(site);mutate(invalid.pages[0].sections[0].blocks[1]);assert.equal((await call('/api/pane/prepare',{site:invalid})).status,400,'Invalid original bytes or rotation cannot create a draft')
  }
  const protectedSite=structuredClone(rotated.site);protectedSite.pages[0].access={mode:'members'}
  const protectedDraft=await (await call('/api/pane/prepare',{site:protectedSite,base:rotated.id})).json();assert.equal((await call('/api/pane/publish',{revision:protectedDraft.id})).status,200)
  const privateImage=await app.request('/site?pane-image=synthetic-pane-image&width=0');assert.notEqual(privateImage.headers.get('content-type'),'image/png','Protected page images use the every-request membership gate')
  assert.equal((await call('/api/pane/publication-revoke',{revision:protectedDraft.id,confirm:'revoke-publication'})).status,200)
  assert.equal((await app.request('/site?pane-image=synthetic-pane-image&width=0')).status,404,'Revocation immediately removes image delivery too')
  for(const mutate of [p=>p.image.src='data:image/svg+xml;base64,PHN2Zz4=',p=>p.image.width++,p=>p.image.renditions=[{src:'data:image/webp;base64,c3ludGhldGljLXBhbmUtMQ==',width:480,height:240}],p=>p.image.decorative=true,p=>p.image.crop.x=101,p=>p.image.crop.width=0,p=>p.image.crop.ratio='arbitrary',p=>p.image.crop.script='unsupported']){const invalid=structuredClone(site);mutate(invalid.pages[0].sections[0].blocks[1]);assert.equal((await call('/api/pane/prepare',{site:invalid})).status,400)}
  const imported={...site,pages:[{slug:'home',title:'Imported bakery',body:'Our bakery',importedHtml:'<p>Our bakery</p><img src="https://example.test/bakery.png">'}]}
  response=await call('/api/pane/prepare',{site:imported});assert.equal(response.status,200,await response.clone().text());draft=await response.json();assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,400,'Import normalization must not invent a decorative choice')
  imported.pages[0].importedHtml='<p>Our bakery</p><img src="https://example.test/bakery.png" alt="">'
  response=await call('/api/pane/prepare',{site:imported});assert.equal(response.status,200,await response.clone().text());draft=await response.json();assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
  assert.match(await (await app.request('/site')).text(),/<span aria-hidden="true"><\/span>/)
 }finally{await app.mf.dispose()}
 }
})

test('section backgrounds validate company library references and follow the live page gate',async()=>{
 for(const isolatedLive of [false,true]){
  const app=await runtime({isolatedLive});let cookie
  const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  try{
   cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic bakery owner'})).headers.get('set-cookie').split(';')[0]
   await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
   const png=await readFile('public/brand/icon-192.png'),source='data:image/png;base64,'+png.toString('base64')
   const image={src:source,width:png.readUInt32BE(16),height:png.readUInt32BE(20),decorative:false,original:source}
   const site=structuredClone(fixture),page=site.pages.find(page=>page.slug==='services')
   const background={asset:'bakery-library',x:29,y:72,opacity:40}
   site.media=[{id:background.asset,name:'Bakery photo',image}]
   page.sections=[{id:'bakery-hero',kind:'text',backgroundImage:background,blocks:[{id:'bakery-hero-text',kind:'text',text:page.body}]}]
   const getPath=(slug,id='bakery-hero')=>'/site/'+slug+'?pane-image='+encodeURIComponent('section::'+id)+'&width=0'
   const path=getPath('services')
   const response=await call('/api/pane/prepare',{site})
   assert.equal(response.status,200,await response.clone().text())
   const draft=await response.json()
   assert.deepEqual(draft.site.pages.find(page=>page.slug==='services').sections[0].backgroundImage,background)
   for(const fields of [{asset:'other-company-library'},{asset:'https://example.test/photo.png'},{x:101},{y:-1},{opacity:12.5},{url:'https://example.test/photo.png'}]){
    const invalid=structuredClone(site)
    Object.assign(invalid.pages.find(page=>page.slug==='services').sections[0].backgroundImage,fields)
    assert.equal((await call('/api/pane/prepare',{site:invalid,base:draft.id})).status,400)
   }
   assert.equal((await app.request(path)).status,404,'Draft library images are private')
   const usage=await call('/api/pane/library',{base:draft.id,action:'delete',kind:'image',id:background.asset})
   assert.equal(usage.status,409)
   assert.deepEqual((await usage.json()).uses.map(use=>use.slug),['services'])
   assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200,'A decorative background needs no alternative text')
   const html=await (await app.request('/site/services')).text()
   assert.match(html,/--section-focal-point:29% 72%;--section-overlay-opacity:0\.4/)
   assert.match(html,/data-section-background aria-hidden="true"/)
   assert.ok(!html.includes(source),'Live markup references the approved display image')
   const served=await app.request(path)
   assert.equal(served.headers.get('content-type'),'image/png')
   assert.deepEqual(Buffer.from(await served.arrayBuffer()),png)
   assert.equal(served.headers.get('cache-control'),'private, no-store')
   assert.equal((await app.request(path,{method:'HEAD'})).status,200)
   assert.equal((await app.request(getPath('about'))).status,404,'The asset is scoped to the placing page')
   assert.equal((await app.request(getPath('services',background.asset))).status,404,'A library ID cannot be used to fetch an unplaced image')

   page.access={mode:'members'}
   const protectedDraft=await (await call('/api/pane/prepare',{site,base:draft.id})).json()
   assert.equal((await call('/api/pane/publish',{revision:protectedDraft.id})).status,200)
   assert.notEqual((await app.request(path)).headers.get('content-type'),'image/png','Background bytes follow the member gate')
   assert.equal((await call('/api/pane/publication-revoke',{revision:protectedDraft.id,confirm:'revoke-publication'})).status,200)
   assert.equal((await app.request(path)).status,404)
  }finally{await app.mf.dispose()}
 }
})

test('collection backgrounds keep their library images when the field is hidden by a template',async()=>{
 const app=await runtime();let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic bakery owner'})).headers.get('set-cookie').split(';')[0]
  await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const png=await readFile('public/brand/icon-192.png')
  const image={src:'data:image/png;base64,'+png.toString('base64'),width:192,height:192,decorative:true}
  const site=structuredClone(fixture),asset='collection-photo',text='Handmade celebration cakes.'
  const backgroundImage={asset,x:25,y:75,opacity:30}
  site.media=[{id:asset,name:'Celebration cake',image}]
  site.collections=[{
   id:'cakes',prefix:'cakes',title:'Cakes',
   fields:[{id:'name',type:'text',label:'Name'},{id:'description',type:'richText',label:'Description'}],
   template:{fields:['name']},
   items:[{id:'birthday',slug:'birthday',title:'Birthday cake',values:{name:'Birthday cake',description:{body:text,sections:[
    {id:'cake-hero',kind:'text',backgroundImage,blocks:[{id:'intro',kind:'text',text}]},
   ]}}}],
  }]
  const prepared=await call('/api/pane/prepare',{site})
  assert.equal(prepared.status,200,await prepared.clone().text())
  const draft=await prepared.json()
  const missing=structuredClone(site)
  delete missing.media
  const invalid=await call('/api/pane/prepare',{base:draft.id,site:missing})
  assert.equal(invalid.status,400)
  assert.match(await invalid.text(),/collection section background image is missing/)
  const deletion=await call('/api/pane/library',{base:draft.id,action:'delete',kind:'image',id:asset})
  assert.equal(deletion.status,409)
  assert.deepEqual((await deletion.json()).uses.map(use=>use.slug),['cakes/birthday'])
  assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
  const path='/site/cakes/birthday?pane-image=section%3A%3Acf0s0&width=0'
  assert.equal((await app.request(path)).status,404)
  const template=await call('/api/pane/collections/template',{base:draft.id,collection:'cakes',template:{fields:['description']}})
  assert.equal(template.status,200,await template.clone().text())
  const visible=await template.json()
  assert.equal((await call('/api/pane/publish',{revision:visible.id})).status,200)
  const served=await app.request(path)
  assert.equal(served.headers.get('content-type'),'image/png')
  assert.deepEqual(Buffer.from(await served.arrayBuffer()),png)
 }finally{await app.mf.dispose()}
})

test('gallery publications resolve immutable library images and enforce the page gate and revocation for every rendition',async()=>{
 for(const isolatedLive of [false,true]){
  const app=await runtime({isolatedLive});let cookie
  const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  try{
   cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic bakery owner'})).headers.get('set-cookie').split(';')[0]
   await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
   const png=await readFile('public/brand/icon-192.png'),image={src:'data:image/png;base64,'+png.toString('base64'),width:png.readUInt32BE(16),height:png.readUInt32BE(20),decorative:false,alt:'Bakery celebration mark',original:'data:image/png;base64,'+png.toString('base64')}
   const text={id:'synthetic-pane-text',kind:'text',text:'Fresh from our bakery',column:1,span:12,row:1},gallery={id:'synthetic-pane-gallery',kind:'gallery',text:'',column:1,span:12,row:2,gallery:{layout:'grid',columns:3,phoneColumns:1,gap:16,phoneGap:12,lightbox:true,items:[{asset:'synthetic-pane-1',caption:'A celebration',href:'/site'}]}}
   const site={name:'Riverbend Bakery',description:'Bread and celebration cakes.',media:[{id:'synthetic-pane-1',name:'Celebration',image}],pages:[{slug:'home',title:'Our work',body:text.text,sections:[{id:'synthetic-pane-section',kind:'text',blocks:[text,gallery]}]}]}
   const missing=structuredClone(site);missing.media[0].image.alt='';let response=await call('/api/pane/prepare',{site:missing});assert.equal(response.status,200,await response.clone().text());assert.equal((await call('/api/pane/publish',{revision:(await response.json()).id})).status,400,'A gallery cannot bypass missing image descriptions')
   response=await call('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text());let draft=await response.json();assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
   const html=await (await app.request('/site')).text();assert.match(html,/data-gallery="grid"/);assert.match(html,/A celebration/);assert.ok(!html.includes(image.original),'Original library uploads never enter public markup')
   const path='/site?pane-image=synthetic-pane-gallery%3Asynthetic-pane-1&width=0'
   const served=await app.request(path);assert.equal(served.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await served.arrayBuffer()),png);assert.equal(served.headers.get('cache-control'),'private, no-store')
   assert.equal((await app.request(path,{method:'HEAD'})).status,200);assert.equal((await app.request(path+'&original=1')).headers.get('content-type'),'image/png');assert.equal((await app.request('/site?pane-image=unplaced%3Asynthetic-pane-1&width=0')).status,404)
   const altered=structuredClone(site);altered.media[0].image.alt='Changed in draft';const next=await (await call('/api/pane/prepare',{site:altered,base:draft.id})).json();assert.match(await (await app.request('/site')).text(),/alt="Bakery celebration mark"/,'An unpublished library change cannot mutate the live page')
   assert.equal((await call('/api/pane/prepare',{site,base:draft.id})).status,409,'Library editing keeps conflict protection')
   const missingAsset=structuredClone(site);missingAsset.media=[];assert.equal((await call('/api/pane/prepare',{site:missingAsset})).status,400,'Missing library references are refused')
   const protectedSite=structuredClone(next.site);protectedSite.pages[0].access={mode:'members'};draft=await (await call('/api/pane/prepare',{site:protectedSite,base:next.id})).json();assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
   assert.notEqual((await app.request(path)).headers.get('content-type'),'image/png','Gallery bytes follow the current member gate')
   await call('/api/pane/publication-revoke',{revision:draft.id,confirm:'revoke-publication'});assert.equal((await app.request(path)).status,404)
  }finally{await app.mf.dispose()}
 }
})

test('native media library uploads, organizes and reuses private assets while refusing used deletion and stale edits',async()=>{
 for(const isolatedLive of [false,true]){
  const app=await runtime({isolatedLive});let cookie
  const call=(path,body,credential=cookie)=>app.request(path,{method:'POST',headers:{Cookie:credential??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const read=async()=> (await app.request('/api/pane',{headers:{Cookie:cookie}})).json()
  const save=async body=>{const response=await call('/api/pane/library',body);assert.equal(response.status,200,await response.clone().text());return response.json()}
  try{
   cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic bakery owner'})).headers.get('set-cookie').split(';')[0]
   await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
   const initial=await (await call('/api/pane/prepare',{site:fixture})).json()
   const png=await readFile('public/brand/icon-192.png'),original='data:image/png;base64,'+png.toString('base64')
   const image={src:original,original,width:png.readUInt32BE(16),height:png.readUInt32BE(20),alt:'',decorative:false}
   const images=Array.from({length:50},(_,index)=>({id:'synthetic-pane-'+index,name:'Bakery photo '+index,image}))
   const pdf=Buffer.from('%PDF-1.4\n1 0 obj <</Type /Catalog>> endobj\n%%EOF\n')
   const files=Array.from({length:3},(_,index)=>({id:crypto.randomUUID(),name:'Bakery menu '+index+'.pdf',type:'application/pdf',size:pdf.length,data:pdf.toString('base64')}))
   const upload={base:initial.id,action:'upload',images,files}
   let draft=await save(upload)
   assert.equal(draft.site.media.length,50);assert.equal(draft.site.libraryFiles.length,3)
   assert.equal((await call('/api/pane/library',upload)).status,409,'Replaying a capture cannot duplicate assets or overwrite a newer revision')
   const snapshot=structuredClone(draft),asset=images[0].id
   assert.equal((await app.request('/site/files/'+files[0].id)).status,404,'A private upload has no public delivery')
   for(const page of ['home','about','services'])draft=await save({base:draft.id,action:'place',kind:'image',id:asset,page})
   draft=await save({base:draft.id,action:'place',kind:'pdf',id:files[0].id,page:'home'})
   const refusal=await call('/api/pane/library',{base:draft.id,action:'delete',kind:'image',id:asset})
   assert.equal(refusal.status,409)
   assert.deepEqual((await refusal.json()).uses.map(use=>({slug:use.slug,title:use.title,kind:use.kind})),fixture.pages.slice(0,3).map(page=>({slug:page.slug,title:page.title,kind:'page'})))
   assert.equal((await call('/api/pane/library',{base:draft.id,action:'delete',kind:'pdf',id:files[0].id})).status,409)
   const undoUsed=await call('/api/pane/library',{base:draft.id,action:'restore',site:initial.site})
   assert.equal(undoUsed.status,409,'Restoring an older capture cannot bypass usage-aware deletion')
   assert.deepEqual((await undoUsed.json()).uses.map(use=>use.slug),['home','about','services'])
   assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,400,'Library placements cannot bypass missing-alt refusal')
   const edit={action:'update',kind:'image',id:asset,name:'Celebration cakes',folder:'Celebrations',caption:'A cake for a birthday',alt:'A birthday cake with flowers',decorative:false}
   const old=draft.id;draft=await save({base:draft.id,...edit})
   const stale=await call('/api/pane/library',{base:old,...edit,alt:'Lost edit'})
   assert.equal(stale.status,409);assert.equal((await stale.json()).latest.id,draft.id)
   const search=async query=>(await (await app.request('/api/pane/library?'+new URLSearchParams(query),{headers:{Cookie:cookie}})).json()).assets
   assert.deepEqual((await search({q:'BIRTHDAY',type:'image',folder:'Celebrations'})).map(asset=>asset.id),[asset])
   assert.deepEqual((await search({type:'pdf'})).map(asset=>asset.id),files.map(file=>file.id))
   assert.equal((await search({folder:'__unfiled'})).length,52)
   assert.deepEqual(await search({q:'birthday',type:'pdf'}),[])
   assert.deepEqual((await (await app.request('/api/pane/library',{headers:{Cookie:cookie}})).json()).assets.find(item=>item.id===asset).uses.map(use=>use.slug),['home','about','services'])
   assert.match(await (await app.request('/app/library',{headers:{Cookie:cookie}})).text(),/Celebration cakes/)
   assert.equal((await read()).draft.site.media[0].image.original,original,'Reopening preserves exact retained upload bytes')
   assert.deepEqual((await read()).revisions.find(row=>row.id===snapshot.id),snapshot,'Metadata and placements never mutate the original uploaded revision')
   assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
   const live=structuredClone(draft),placed=draft.site.pages[0].sections.flatMap(section=>section.blocks).find(block=>block.gallery)
   const path='/site?pane-image='+encodeURIComponent(placed.id+':'+asset)+'&width=0'
   const delivered=await app.request(path);assert.equal(delivered.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await delivered.arrayBuffer()),png);assert.equal(delivered.headers.get('cache-control'),'private, no-store')
   const download=await app.request('/site/files/'+files[0].id);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),/^attachment/);assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf)
   assert.ok(!(await (await app.request('/site')).text()).includes(original),'Live HTML never embeds original bytes')
   draft=await save({base:draft.id,...edit,alt:'An unpublished alternative'})
   assert.match(await (await app.request('/site')).text(),/alt="A birthday cake with flowers"/)
   assert.deepEqual((await read()).revisions.find(row=>row.id===live.id),live,'Draft edits preserve the approved immutable source')
   const withoutUses=structuredClone(draft.site)
   for(const page of withoutUses.pages){page.sections=undefined;page.body=fixture.pages.find(item=>item.slug===page.slug).body}
   draft=await (await call('/api/pane/prepare',{site:withoutUses,base:draft.id})).json()
   const liveRefusal=await call('/api/pane/library',{base:draft.id,action:'delete',kind:'image',id:asset})
   assert.equal(liveRefusal.status,409);assert.deepEqual((await liveRefusal.json()).uses.map(use=>use.slug),['home','about','services'],'Approved placements still prevent deletion after draft placements are removed')
   assert.equal((await call('/api/pane/publish',{revision:draft.id})).status,200)
   draft=await save({base:draft.id,action:'delete',kind:'image',id:asset})
   assert.equal(draft.site.media.length,49);assert.equal(draft.site.media.some(item=>item.id===asset),false)
   draft=await save({base:draft.id,action:'delete',kind:'pdf',id:files[0].id})
   assert.equal(draft.site.libraryFiles.length,2)
   assert.equal((await app.request(path)).status,404);assert.equal((await app.request('/site/files/'+files[0].id)).status,404)
   const count=(await read()).revisions.length
   for(const body of [{base:draft.id,action:'upload',images:[images[1]]},{base:draft.id,action:'upload',files:[{...files[0],data:'c3ludGhldGljLXBhbmUtMQ==',size:16}]},{base:draft.id,...edit,id:images[1].id,folder:'x'.repeat(121)}])assert.equal((await call('/api/pane/library',body)).status,400)
   assert.equal((await read()).revisions.length,count,'Rejected uploads and metadata never create revisions')
   assert.equal((await app.request('/api/pane/library')).status,401)
   const scoped=await (await call('/api/pane/tokens/create',{name:'Synthetic media integration',scopes:['status:read','draft:write']})).json()
   for(const method of ['GET','POST'])assert.equal((await app.request('/api/pane/library',{method,headers:{Origin:origin,Authorization:'Bearer '+scoped.token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify(upload)}:{})})).status,403,'Owner-scoped integration tokens have no library authority')
   await call('/api/pane/tokens/revoke',{id:scoped.id})
   assert.equal((await app.request('/api/pane/library',{headers:{Authorization:'Bearer '+scoped.token}})).status,401)
   const audit=await (await app.request('/api/pane/activity',{headers:{Cookie:cookie}})).json()
   assert.ok(audit.some(entry=>entry.subject==='api:library'&&entry.action==='api.POST.200'&&entry.actor==='Synthetic bakery owner'),'Successful library writes retain native actor attribution in activity')
   let message
   const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async value=>{message=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
   const invited=await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:['synthetic-pane-20','example.test'].join('@'),displayName:'Library contributor',role:'admin'})
   const token=new URL(message.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
   const contributor=(await call('/auth/confirm',{token},'')).headers.get('set-cookie').split(';')[0]
   for(const action of ['upload','update','delete','place','restore'])assert.equal((await call('/api/pane/library',{base:draft.id,action,kind:'image',id:images[1].id,site:draft.site,images:[images[0]]},contributor)).status,403)
   assert.equal((await app.request('/app/library',{headers:{Cookie:contributor}})).status,403)
   assert.equal((await app.request('/api/pane/library',{headers:{Cookie:contributor}})).status,403)
   const person=await app.db.prepare('SELECT id FROM oa_operators WHERE display_name=?').bind('Library contributor').first()
   assert.equal((await call('/api/pane/team/revoke',{operatorId:person.id,confirm:'revoke-access'})).status,200)
   assert.equal((await app.request('/api/pane/library',{headers:{Cookie:contributor}})).status,401,'Revoked credentials cannot reopen library bytes')
   assert.equal((await call('/api/pane/people/erase',{id:person.id,confirm:'erase-person'})).status,200)
   assert.equal((await call('/api/pane/library',upload,contributor)).status,401,'An erased person cannot replay an earlier upload')
   assert.equal((await read()).draft.id,draft.id)
  }finally{await app.mf.dispose()}
 }
})

test('brand uploads stay draft until approval and publish served icons, social images and profile structured data',async()=>{
 const app=await runtime();let cookie
 const call=(path,body)=>app.request(path,{method:'POST',headers:{Cookie:cookie??'',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
 try{
  cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Bakery owner'})).headers.get('set-cookie').split(';')[0]
  await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const png=await readFile('public/brand/icon-192.png'),image={src:'data:image/png;base64,'+png.toString('base64'),width:png.readUInt32BE(16),height:png.readUInt32BE(20)}
  const site={name:'Riverbend Bakery',description:'Fresh bread and handmade cakes.',brand:{logo:image,favicon:image,social:image},socials:{instagram:'https://www.instagram.com/riverbendbakery',facebook:'https://www.facebook.com/riverbendbakery'},pages:[{slug:'home',title:'Welcome',body:'Baked in our neighbourhood.'}]}
  let response=await call('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text());let draft=await response.json();assert.equal((await app.request('/site?pane-brand=favicon')).status,404,'Draft brand assets have no live delivery')
  await call('/api/pane/publish',{revision:draft.id});const html=await (await app.request('/site')).text();assert.match(html,/class="public-brand-logo"/);assert.match(html,/rel="apple-touch-icon"/);assert.match(html,/property="og:image"/);assert.match(html,/@type":"LocalBusiness"/);assert.match(html,/sameAs/)
  for(const key of ['logo','favicon','social']){const response=await app.request('/site?pane-brand='+key);assert.equal(response.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);assert.equal((await app.request('/site?pane-brand='+key,{method:'HEAD'})).status,200)}
  assert.equal((await app.request('/site?pane-brand=original')).status,404)
  const bad=structuredClone(site);bad.brand.logo.src='data:image/svg+xml;base64,PHN2Zz4=';assert.equal((await call('/api/pane/prepare',{site:bad})).status,400,'Branding uses the raster validation boundary')
  await call('/api/pane/publication-revoke',{revision:draft.id,confirm:'revoke-publication'});assert.equal((await app.request('/site?pane-brand=logo')).status,404,'Revocation removes public brand delivery')
 }finally{await app.mf.dispose()}
})


test('owner style drafts retain self-hosted fonts through preview, conflict, publication and rollback',async()=>{
 const f=await runtime();let owner,admin,member,mail
 const json=(path,body,cookie=owner,headers={})=>f.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie??'',...headers},body:JSON.stringify(body),redirect:'manual'})
 const data=async()=>(await f.request('/api/pane',{headers:{Cookie:owner}})).json()
 try{
 owner=(await json('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Workshop owner'},'')).headers.get('set-cookie').split(';')[0]
 assert.equal((await f.request('/setup',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes',redirect:'manual'})).status,303)
 const auth=createOperatorAuth({db:f.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 for(const role of ['admin','member']){
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:owner}}),{email:'synthetic-pane-'+role+'@'+'example.test',displayName:'Workshop '+role,role})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),response=await json('/auth/confirm',{token},'')
  assert.equal(response.status,303)
  const cookie=response.headers.get('set-cookie').split(';')[0];if(role==='admin')admin=cookie;else member=cookie
 }
 const initial=await(await json('/api/pane/prepare',{site:fixture})).json()
 await json('/api/pane/publish',{revision:initial.id})
 const fontBytes=await readFile('public/fonts/noto-serif/noto-serif-latin-wght-normal.woff2')
 const font={id:'font-'+crypto.randomUUID(),name:'Workshop serif',format:'woff2',data:fontBytes.toString('base64')}
 const formats=await Promise.all(['woff','ttf','otf'].map(async format=>({id:'font-'+crypto.randomUUID(),name:'Workshop '+format,format,data:(await readFile('tests/fonts/synthetic-pane.'+format)).toString('base64')})))
 const styles={heading:font.id,body:'adobe:synthetic-pane-body',adobe:{project:'syn0001',families:['synthetic-pane-body'],authorized:true},primary:'#075985',text:'#1f0717',background:'#ffffff',sectionBackground:'#f0f9ff',button:'pill',spacing:40,fonts:[font,...formats]}
 const site={...initial.site,styles},before=(await data()).revisions.length
 for(const cookie of [admin,member,'']){
  assert.equal((await json('/api/pane/prepare',{site,base:initial.id},cookie)).status,cookie?403:401)
  assert.equal((await json('/api/pane/autosave',{site,base:initial.id},cookie)).status,cookie?403:401)
 }
 for(const adobe of [{...styles.adobe,authorized:false},{...styles.adobe,project:'https://elsewhere.invalid'},{...styles.adobe,families:['synthetic-pane-body\";color:red'] }]){
  const refused=await json('/api/pane/autosave',{base:initial.id,site:{...site,styles:{...styles,adobe}}});assert.equal(refused.status,400,'Invalid or unauthorized external font settings never save')
 }
 const bad=await json('/api/pane/autosave',{base:initial.id,site:{...site,styles:{...styles,fonts:[{...font,data:Buffer.from('synthetic-pane-1').toString('base64')}]}}})
 assert.equal(bad.status,400)
 assert.equal((await data()).revisions.length,before,'Refused font writes preserve the latest draft')
 const saved=await json('/api/pane/autosave',{base:initial.id,site});assert.equal(saved.status,200,await saved.clone().text());const draft=await saved.json()
 assert.deepEqual(draft.site.styles,styles)
 const reopened=await f.request('/app?page=services',{headers:{Cookie:owner}}),reopenedHtml=await reopened.text();assert.ok(reopenedHtml.includes('site styles'));assert.ok(reopenedHtml.includes(fixture.pages.length+' of '+fixture.pages.length+' pages changed'),'A shared style draft marks every page as changed')
 assert.equal((await json('/app/autosave',{base:draft.id,'styles.primary':'#064e3b'},admin)).status,403,'Form writes obey the owner boundary')
 // A source that names no styles leaves the owner's in place, so an admin can move it in. One that brings others is refused.
 const planned=await json('/api/pane/import/dry-run',{source:JSON.stringify(fixture)},admin);assert.equal(planned.status,200,await planned.clone().text())
 const applied=await json('/api/pane/import/apply',{source:JSON.stringify(fixture),fingerprint:(await planned.json()).fingerprint},admin);assert.equal(applied.status,200,await applied.clone().text())
 assert.deepEqual((await data()).draft.site.styles,styles,'Import cannot discard owner styles')
 assert.equal((await json('/api/pane/import/dry-run',{source:JSON.stringify({...fixture,styles:{...styles,primary:'#064e3b'}})},admin)).status,403,'Import cannot change owner styles')
 const again=await json('/api/pane/autosave',{base:(await data()).draft.id,site});assert.equal(again.status,200,await again.clone().text());Object.assign(draft,await again.json())
 const token=await(await json('/api/pane/tokens/create',{name:'synthetic-pane-42',scopes:['draft:write'],days:1})).json()
 assert.ok(token.token)
 assert.equal((await json('/api/pane/autosave',{base:draft.id,site:{...site,styles:{...styles,primary:'#064e3b'}}},'',{Authorization:'Bearer '+token.token})).status,403,'An owner-scoped agent credential cannot write styles')
 await json('/api/pane/tokens/revoke',{id:token.id})
 assert.equal((await json('/api/pane/autosave',{base:draft.id,site},'',{Authorization:'Bearer '+token.token})).status,401,'Revoked credentials stay refused')
 const stale=await json('/api/pane/autosave',{base:initial.id,site:{...site,styles:{...styles,primary:'#064e3b'}}});assert.equal(stale.status,409);assert.deepEqual((await stale.json()).latest.site.styles,styles)
 assert.equal((await f.request('/site?pane-font='+font.id+'&pane-revision='+draft.id)).status,404,'A draft font is not public')
 for(const slug of ['home','about','services']){
  const preview=await f.request('/preview/'+draft.id+'/'+slug,{headers:{Cookie:owner}});assert.equal(preview.status,200)
  const html=await preview.text();assert.ok(html.includes('https://use.typekit.net/'+styles.adobe.project+'.css'));assert.ok(html.includes('font-family:"synthetic-pane-body"'));assert.ok(html.includes('font-display:swap'));assert.ok(html.includes('Pane-'+font.id));assert.ok(html.includes('#075985'));assert.ok(html.includes('border-radius:999px'))
 }
 const previewFont='/preview/'+draft.id+'/home?pane-font='+font.id
 assert.equal((await f.request(previewFont,{redirect:'manual'})).status,303)
 const cssPath='/preview/'+draft.id+'/home?pane-style-css=1'
 assert.equal((await f.request(cssPath,{redirect:'manual'})).status,303)
 const sheet=await f.request(cssPath,{headers:{Cookie:owner}});assert.match(sheet.headers.get('content-type'),/text\/css/);assert.ok((await sheet.text()).includes('Pane-'+font.id))
 const privateFont=await f.request(previewFont,{headers:{Cookie:owner}});assert.equal(privateFont.headers.get('content-type'),'font/'+font.format);assert.deepEqual(Buffer.from(await privateFont.arrayBuffer()),fontBytes)
 assert.equal((await json('/api/pane/publish',{revision:draft.id})).status,200)
 const live=await f.request('/site');assert.ok((await live.text()).includes('https://use.typekit.net/'+styles.adobe.project+'.css'));const policy=live.headers.get('content-security-policy');assert.match(policy,/font-src 'self' https:\/\/use\.typekit\.net/);assert.doesNotMatch(policy.split(';').find(part=>part.trim().startsWith('script-src')),/typekit|unsafe-inline/,'Adobe fonts do not grant external script authority')
 const asset='/site?pane-font='+font.id+'&pane-revision='+draft.id
 const delivered=await f.request(asset);assert.equal(delivered.status,200);assert.match(delivered.headers.get('cache-control'),/no-store/);assert.equal(delivered.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await delivered.arrayBuffer()),fontBytes)
 assert.equal((await f.request(asset,{method:'HEAD'})).headers.get('content-length'),String(fontBytes.length))
 assert.equal((await f.request(asset.replace(draft.id,initial.id))).status,404,'A stale live revision cannot deliver a font')
 for(const item of formats){const response=await f.request('/site?pane-font='+item.id+'&pane-revision='+draft.id);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'font/'+item.format);assert.deepEqual(Buffer.from(await response.arrayBuffer()).toString('base64'),item.data)}
 const archive=await exportData(f.db),restored=await runtime()
 try{assert.equal((await restore(restored.db,archive)).phase,'complete');const response=await restored.request(asset);assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),fontBytes);assert.ok((await(await restored.request('/site')).text()).includes('https://use.typekit.net/'+styles.adobe.project+'.css'))}finally{await restored.mf.dispose()}
 assert.equal((await json('/api/pane/rollback',{revision:initial.id})).status,200)
 assert.ok(!(await(await f.request('/site')).text()).includes('use.typekit.net'),'Rollback removes the Adobe connection from the live page')
 assert.equal((await f.request(asset)).status,404,'Rollback withdraws the uploaded font from public delivery')
 for(const expected of [initial,draft])assert.deepEqual((await data()).revisions.find(row=>row.id===expected.id),expected,'Style edits and approvals leave complete prior snapshots immutable')
 const activityRows=await(await f.request('/api/pane/activity',{headers:{Cookie:owner}})).json();assert.ok(activityRows.some(row=>row.subject==='revision:'+draft.id&&row.action==='edit'),'The style draft has transactional activity')
 }finally{await f.mf.dispose()}
})

test('smoke declaration, automatic Finish setup on claim, and first-run booking and safe http(s) links',async()=>{
 const operations=JSON.parse(await readFile('OPERATIONS.json','utf8'))
 const smoke=validateSmoke(operations.smoke)
 const firstRunManifest=JSON.parse(await readFile('src/first-run.json','utf8'))
 assert.equal(firstRunManifest.takes.bookingUrl?.optional,true)
 assert.equal(firstRunManifest.takes.links?.optional,true)
 assert.equal(firstRunManifest.takes.draft?.optional,true)
 // First-run links accept safe http(s) URLs only and build /site/booking + Book CTA when bookingUrl is given.
 assert.equal(safeHttpUrl('https://balm.example.test/book'),'https://balm.example.test/book')
 assert.equal(safeHttpUrl('http://balm.example.test/book'),'http://balm.example.test/book')
 for(const bad of ['javascript:alert(1)','data:text/html,hi','mailto:erin@example.test','tel:+61755500113','/site/booking','https://user:pass@balm.example.test/book','https://balm.example.test/\nboom'])assert.equal(safeHttpUrl(bad),undefined,'Unsafe first-run URL rejected: '+bad)
 const localeConfig={supportedLocales:['en-US','en-AU','es-US'],supportedCurrencies:['USD','AUD'],defaultLocale:'en-US',defaultCurrency:'USD'}
 const withoutBooking=buildFirstSite({name:'Cedar Reach Physiotherapy',bookingUrl:'javascript:alert(1)',links:[{label:'Bad',url:'data:text/html,x'}]},localeConfig)
 assert.ok(!withoutBooking.pages.some(page=>page.slug==='booking'),'Unsafe or missing bookingUrl adds no booking page')
 assert.equal(withoutBooking.navigation,undefined,'Unsafe or missing bookingUrl adds no Book CTA navigation')
 assert.equal(withoutBooking.pages[0].links,undefined,'Unsafe first-run links are dropped')
 const plain=buildFirstSite({name:'Kettle Ridge Tea Co.'},localeConfig)
 assert.equal(new Set(plain.pages.map(page=>page.search.title)).size,plain.pages.length,'Every first page has its own search title')
 assert.ok(!plain.description.includes('Kettle Ridge'),'The front page already shows the name above the description')
 assert.doesNotMatch(JSON.stringify(plain),/Co\.\.|will reply/)
 assert.ok(!plain.pages.some(page=>page.slug==='hours'),'A company that gave no hours and no address gets no page about them')
 assert.ok(buildFirstSite({name:'Kettle Ridge Tea Co.',address:'Brisbane'},localeConfig).pages.some(page=>page.slug==='hours'))
 const pipedSite=buildFirstSite({name:'Smith | Physio\nBrisbane',bookingUrl:'https://balm.example.test/book'},localeConfig)
 assert.ok(pipedSite.navigation.main.every(item=>!/[\r\n|]/.test(item.label)),'Navigation labels sanitize | and line breaks')
 const clinicSite=buildFirstSite({
  name:'Cedar Reach Physiotherapy',timeZone:'Australia/Brisbane',locale:'en-AU',currency:'AUD',
  email:'erin@example.test',phone:'+61 7 5550 0113',address:'Brisbane, Queensland, Australia',
  website:'https://cedar.example.test',bookingUrl:'https://balm.example.test/book',
  about:'Physiotherapy clinic in Brisbane.',
  offers:[
   {name:'Initial physiotherapy appointment',minutes:45,description:'Assessment and treatment plan.',url:'https://balm.example.test/book?service=initial'},
   {name:'Follow-up appointment',minutes:30,description:'Progress review.',url:'javascript:alert(1)'},
  ],
  hours:{mon:'09:00-17:00',tue:'09:00-17:00',wed:'09:00-17:00',thu:'09:00-17:00',fri:'09:00-17:00',sat:'closed',sun:'closed'},
  links:[
   {label:'Patient guide',url:'https://cedar.example.test/guide',page:'home'},
   {label:'Directions',url:'https://maps.example.test/cedar',page:'contact'},
   {label:'Blocked script',url:'javascript:alert(1)',page:'services'},
   {label:'Blocked creds',url:'https://user:pass@cedar.example.test/',page:'home'},
  ],
 },localeConfig)
 const app=await runtime()
 const post=(path,body,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body),redirect:'manual'})
 try{
  // Bootstrap completes Finish setup (oa_first_run) immediately with the owner's answers.
  const claim=await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Erin Voss',returnTo:'/app'})
  assert.equal(claim.status,303)
  const ownerCookie=claim.headers.get('set-cookie').split(';')[0]
  const ownerRow=await app.db.prepare("SELECT email,display_name,role,status FROM oa_operators WHERE role='owner'").first()
  assert.deepEqual(ownerRow,{email:settings.OWNER_EMAIL,display_name:'Erin Voss',role:'owner',status:'active'})
  assert.equal((await app.db.prepare('SELECT count(*) AS n FROM oa_first_run').first()).n,1,'Owner claim records oa_first_run automatically')
  assert.equal((await app.request('/app',{headers:{Cookie:ownerCookie}})).status,200,'Signed-in owner opens /app without a pending Finish setup page')
  const setupRedirect=await app.request('/setup',{headers:{Cookie:ownerCookie}})
  assert.equal(setupRedirect.status,303)
  assert.equal(setupRedirect.headers.get('location'),'/app')
  // A business name containing | or a line break plus a booking link still prepares cleanly.
  const pipedRes=await post('/api/pane/prepare',{site:pipedSite},ownerCookie)
  assert.equal(pipedRes.status,200,await pipedRes.clone().text())
  // The installer's own version stays out of search engines until somebody publishes, even that same version.
  const starter=(await pipedRes.json()).id,at=new Date().toISOString()
  await app.db.batch([app.db.prepare("UPDATE pane_revisions SET actor='installer' WHERE id=?").bind(starter),app.db.prepare('INSERT INTO pane_state(id,live) VALUES(1,?)').bind(starter),
   app.db.prepare("INSERT INTO pane_approvals(id,action,revision,actor,created_at) VALUES('starter','publish',?,'installer',?)").bind(starter,at)])
  const listed=async()=>{const home=await app.request('/site');return [home.status,home.headers.get('x-robots-tag'),((await (await app.request('/sitemap.xml')).text()).match(/<url>/g)??[]).length]}
  assert.deepEqual(await listed(),[200,'noindex, nofollow',0])
  assert.equal((await post('/api/pane/publish',{revision:starter},ownerCookie)).status,200)
  assert.deepEqual(await listed(),[200,null,pipedSite.pages.length])
  // Publish the first-run site and verify /site/booking, Services links, Book CTA, and safe links.
  const draftRes=await post('/api/pane/prepare',{site:clinicSite},ownerCookie)
  assert.equal(draftRes.status,200,await draftRes.clone().text())
  const draft=await draftRes.json()
  assert.equal((await post('/api/pane/publish',{revision:draft.id},ownerCookie)).status,200)
  const bookingRes=await app.request('/site/booking')
  assert.equal(bookingRes.status,200)
  const bookingHtml=await bookingRes.text()
  assert.match(bookingHtml,/Cedar Reach Physiotherapy/)
  assert.match(bookingHtml,/href="https:\/\/balm\.example\.test\/book"/)
  assert.match(bookingHtml,/class="public-menu-cta"[^>]*>Book<\/a>/)
  const servicesHtml=await (await app.request('/site/services')).text()
  assert.match(servicesHtml,/href="https:\/\/balm\.example\.test\/book">Book online<\/a>/)
  assert.match(servicesHtml,/href="https:\/\/balm\.example\.test\/book\?service=initial">Book Initial physiotherapy appointment<\/a>/)
  assert.doesNotMatch(servicesHtml,/javascript:|Blocked script|user:pass/)
  const homeHtml=await (await app.request('/site')).text()
  assert.match(homeHtml,/href="https:\/\/cedar\.example\.test\/guide">Patient guide<\/a>/)
  assert.match(homeHtml,/href="https:\/\/balm\.example\.test\/book" class="public-menu-cta">Book<\/a>/)
  const aboutHtml=await (await app.request('/site/about')).text()
  assert.match(aboutHtml,/href="https:\/\/cedar\.example\.test\/">Website<\/a>/)
  const contactHtml=await (await app.request('/site/contact')).text()
  assert.match(contactHtml,/href="https:\/\/maps\.example\.test\/cedar">Directions<\/a>/)
  // Invite an admin (matching rer smoke's admin account) and execute the declared OPERATIONS.json smoke steps.
  let mail
  const auth=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:ownerCookie}}),{email:'smoke-test@example.test',displayName:'Smoke admin',role:'admin'})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const confirmed=await post('/auth/confirm',{token})
  assert.equal(confirmed.status,303)
  const adminCookie=confirmed.headers.get('set-cookie').split(';')[0]
  const smokeOutcome=await runSmokeSteps({
   smoke,origin,run:'test1234',session:{cookie:adminCookie},
   fetch:(url,init)=>app.request(String(url),{method:init?.method??'GET',headers:init?.headers,body:init?.body}),
  })
  assert.equal(smokeOutcome.ok,true,JSON.stringify(smokeOutcome))
  assert.equal(smokeOutcome.steps.length,3)
  assert.deepEqual(smokeOutcome.created,[])
 }finally{await app.mf.dispose()}
})

async function publishingFixture(t){
 const {app,cookie,call,site,draft,submit}=await formFixture({marketing:true})
 t.after(()=>app.mf.dispose())
 const owner=(verb,input)=>call('/api/pane/'+verb,input,cookie)
 const read=async path=>(await app.request(path?'/api/pane/'+path:'/api/pane',{headers:{Cookie:cookie}})).json()
 const {people,generation}=await read('publishers')
 const grant={name:'Winter copy',operatorId:people[0].id,policy:'review',generation}
 async function issue(options={}){
  const response=await owner('publishers/create',{...grant,...options})
  assert.equal(response.status,200)
  const {token,id}=await response.json()
  const request=(path,body,headers={})=>app.request('/api/pane'+path,{headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const status=async()=> (await request('')).json()
  const prepare=async title=>{
   const reply=await request('/prepare',{version:(await status()).version,site:{pages:[{slug:'home',title}]}})
   assert.equal(reply.status,200)
   const saved=await reply.json()
   return {revision:saved.id,version:saved.version}
  }
  return {id,token,request,status,prepare}
 }
 return {app,cookie,owner,read,issue,grant,site,draft,submit}
}

test('an accepted inquiry reaches the sales tool signed and once, and its outcome never overwrites a person',async t=>{
 // The runtime below brings its own key. A deployed installation has only what deploy.json declares.
 const generated=JSON.parse(await readFile('rer-setup.json','utf8')).fields.filter(field=>field.generate).map(field=>field.name)
 const deployed=JSON.parse(await readFile('deploy.json','utf8')).secrets.filter(item=>!item.optional).map(item=>item.binding)
 assert.deepEqual(generated.filter(name=>!deployed.includes(name)),[])
 const secret='synthetic-sales-secret-1',taken=new Map(),hits=[]
 let mode='up',expected=secret,outcomes=null
 const outboundService=async request=>{
  const url=new URL(request.url)
  if(url.hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:url.searchParams.get('type')==='A'?[{name:url.searchParams.get('name'),type:1,data:'93.184.216.34'}]:[]})
  assert.equal(url.origin,'https://crm.example.com')
  const raw=await request.text(),stamp=request.headers.get('x-orbit-timestamp')
  hits.push(url.pathname)
  if(mode==='down')return new Response(null,{status:503})
  if(mode==='moved')return new Response(null,{status:302,headers:{location:'https://elsewhere.example.com/'}})
  if(request.headers.get('x-orbit-signature')!==createHmac('sha256',expected).update(stamp+'.'+raw).digest('hex'))return new Response(null,{status:401})
  if(url.pathname==='/in/outcomes')return outcomes?Response.json({outcomes}):new Response(null,{status:404})
  const {eventId}=JSON.parse(raw)
  if(taken.has(eventId))assert.equal(raw,taken.get(eventId))
  taken.set(eventId,raw)
  // Took it, but the answer never arrives.
  if(mode==='lost')throw Error('Connection closed')
  return Response.json({linked:mode!=='event'},{status:201})
 }
 const {app,cookie,call,submit,site,draft}=await formFixture({marketing:true,outboundService})
 t.after(()=>app.mf.dispose())
 const owner=async(path,input,status=200)=>{const response=await call('/api/pane/'+path,input,cookie);assert.equal(response.status,status,path);return response.json()}
 const bearer=async scopes=>{
  const {token}=await owner('tokens/create',{name:'Synthetic',scopes})
  return (path,body)=>app.request('/api/pane/'+path,{headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
 }
 const agent=await bearer(['inquiries:read','inquiries:send']),reader=await bearer(['inquiries:read'])
 const read=async id=>{const page=await (await agent('inquiries')).json();return {tool:page.salesTool,...page.items.find(item=>item.id===id)}}
 let clock=Date.now()
 const tick=async(minutes=1)=>{clock+=minutes*60000;assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(clock),cron:'* * * * *'})).outcome,'ok')}
 const visitor=async(changes={})=>{const id=crypto.randomUUID();assert.ok((await submit('contact',changes,undefined,id)).status<400);return id}

 const earlier=await visitor()
 assert.equal((await read(earlier)).salesTool,null)
 for(const address of ['http://crm.example.com/in','https://10.0.0.1/in','https://crm.example.com:8443/in',origin])await owner('sales-tool',{address,secret},400)
 assert.equal((await agent('sales-tool',{address:'https://crm.example.com/in',secret})).status,403)
 await owner('sales-tool',{address:'https://crm.example.com/in',secret})
 await tick()
 assert.deepEqual(hits,[],'Nothing received before the connection is sent unasked')
 assert.equal((await read(earlier)).salesTool.state,'not sent')

 // The person agrees to the words beside the button they pressed. A box they ticked is told apart.
 const form=async(slug='contact')=>{const html=await (await app.request('/site/'+slug)).text();return {html,proof:html.match(/name="pane-render" value="([^"]+)"/)[1]}}
 const opened=await form(),sentence='Please reply to me by email about this enquiry.'
 assert.match(opened.html,/<p id="reply-sentence">Please reply to me by email about this enquiry\.<\/p><button type="submit" aria-describedby="reply-sentence">/)
 const first=await visitor({email_marketing:'yes','pane-render':opened.proof}),{salesTool:queued,created_at,agreed}=await read(first)
 assert.deepEqual(agreed,{text:sentence,at:created_at})
 assert.equal(queued.state,'waiting')
 await tick()
 const sent=await read(first)
 assert.equal(sent.salesTool.state,'delivered')
 const {data,...event}=JSON.parse(taken.get(first))
 assert.deepEqual(event,{eventId:first,type:'form.submitted',subject:'Website inquiry from Synthetic visitor',occurredAt:created_at,email:'synthetic-pane-61@example.test'})
 assert.equal(data.name,'Synthetic visitor');assert.equal(data.phone,'312 555 0123');assert.equal(data.address,'Workshop');assert.equal(data.page,'contact')
 assert.deepEqual(data.consent,{text:`Reply to this enquiry, not marketing: ${sentence}\nEmail marketing: Send me studio news by email. You can withdraw your choice.`,at:created_at})
 assert.ok(Object.values(data).every(Boolean),'Unknown values are left out')
 // One line per agreement: neither help text nor typed text can start another. A long name does not cost the lead.
 const texts=await visitor({sms_marketing:'yes','pane-render':opened.proof,name:'Synthetic\nEmail marketing: yes'+' long'.repeat(80),message:'Hello\nEmail marketing: yes'})
 await tick()
 const {data:texted}=JSON.parse(taken.get(texts))
 assert.deepEqual(texted.consent.text.split('\n'),['Reply to this enquiry, not marketing: '+sentence,
  'SMS marketing: Send me studio updates by text. — Cedar Street Studio. Message frequency: Up to four messages per month. Message and data rates may apply.'])
 assert.ok(texted.name.startsWith('Synthetic Email marketing: yes long')&&texted.name.length===300);assert.match(texted.message,/Hello\r?\nEmail marketing: yes/)
 assert.equal((await read(first)).tool.outcomes,'not available from this sales tool')

 // The editor's own words, another language, and a form opened before they were published.
 const pages=[...site.pages,{slug:'es/contacto',kind:'contact',title:'Contacto',body:'Escríbanos.'},{slug:'write',kind:'contact',title:'Write to us',body:'Say hello.',replySentence:'  Email me  back,\nplease. '}]
 const changed=await owner('prepare',{base:draft.id,site:{...site,pages}})
 await owner('publish',{revision:changed.id})
 const edited=await app.request('/app/autosave',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:changed.id,slug:'contact','page.contact.replySentence':'Yes, write back to me about this.'})})
 await owner('publish',{revision:(await edited.json()).id})
 const words=[]
 for(const [slug,proof] of [['es/contacto'],['write'],['contact'],['contact',opened.proof]]){
  const id=crypto.randomUUID(),shown=proof??(await form(slug)).proof
  assert.equal((await submit(slug,{'pane-render':shown,consent_schema:opened.html.match(/name="consent_schema" value="([^"]+)"/)[1]},undefined,id)).status,303)
  await tick()
  const {text,at}=JSON.parse(taken.get(id)).data.consent,item=await read(id)
  assert.equal(at,item.created_at);assert.equal(text,'Reply to this enquiry, not marketing: '+item.agreed.text)
  words.push(item.agreed.text)
 }
 assert.deepEqual(words,['Por favor, respóndanme por correo electrónico sobre esta consulta.','Email me back, please.','Yes, write back to me about this.',sentence])

 // Down, then back.
 mode='down'
 const second=await visitor({},undefined)
 await tick()
 const retrying=(await read(second)).salesTool
 assert.equal(retrying.state,'retrying');assert.match(retrying.reason,/HTTP 503/);assert.equal(retrying.nextAttempt,new Date(clock+60000).toISOString())
 assert.equal((await reader('inquiries/send',{id:second})).status,403)
 mode='up';await tick()
 assert.equal((await read(second)).salesTool.state,'delivered')
 assert.equal('consent' in JSON.parse(taken.get(second)).data,false,'Without proof of words shown, none are claimed')
 assert.equal((await read(second)).agreed,null)

 // Taken there without an answer. Sending again repeats the same bytes, checked at the edge.
 mode='lost'
 const third=await visitor()
 await tick()
 assert.equal((await read(third)).salesTool.state,'retrying');assert.ok(taken.has(third))
 mode='up'
 const again=await (await agent('inquiries/send',{id:third})).json(),before=hits.length
 assert.equal(again.salesTool.state,'delivered')
 assert.equal((await (await agent('inquiries/send',{id:third})).json()).salesTool.state,'delivered');assert.equal(hits.length,before)

 // Refused secret, then the owner's correction. Junk, spam and redirects go nowhere.
 expected='synthetic-sales-secret-2'
 const fourth=await visitor(),junk=crypto.randomUUID(),spam=await visitor()
 assert.equal((await submit('contact',{},undefined,junk,false)).status,403)
 await owner('messages/update',{id:spam,status:'spam'})
 await tick()
 assert.equal((await read(fourth)).salesTool.state,'failed');assert.match((await read(fourth)).salesTool.next,/owner/)
 assert.equal((await agent('inquiries/send',{id:spam})).status,409);assert.equal((await agent('inquiries/send',{id:earlier})).status,409)
 assert.deepEqual(await owner('sales-tool',{address:'https://crm.example.com/in',secret:expected}),{connected:'crm.example.com',sendingAgain:1})
 await tick()
 assert.equal((await read(fourth)).salesTool.state,'delivered')
 mode='moved'
 const fifth=await visitor()
 await tick();mode='up'
 assert.match((await read(fifth)).salesTool.reason,/follows no redirects/)
 // A deploy without the installation key: nothing leaves, and with the key back nobody has to save the secret again.
 const sealed=await app.db.prepare('SELECT secret FROM pane_sales_tool').first('secret'),keep=secret=>app.db.prepare('UPDATE pane_sales_tool SET secret=?').bind(secret).run()
 await keep(sealed.replace('"ciphertext":"','"ciphertext":"AAAA'))
 const locked=await visitor(),quiet=hits.length
 await tick();assert.equal(hits.length,quiet)
 assert.match(JSON.stringify((await read(locked)).salesTool),/"failed".*INSTALLATION_KEY/)
 await keep(sealed);await tick()
 assert.equal((await read(locked)).salesTool.state,'delivered')
 // A deploy without the minute job: an inbox that receives nothing no longer looks like a quiet week.
 const works=async()=>(await (await agent('inquiries')).json()).formStatus
 assert.equal((await works()).state,'open')
 await app.db.prepare('UPDATE pane_schedule_clock SET scheduled_at=?').bind(Date.now()-3*86400000).run()
 const halted=await works()
 assert.equal(halted.state,'unknown');assert.match(halted.next,/triggers\.crons/)
 assert.match(await (await app.request('/app/sites',{headers:{Cookie:cookie}})).text(),/Planned work stands still/)
 await tick();assert.equal((await works()).state,'open')
 // Taken as a mere event: delivered, and nobody is told that a lead came of it.
 mode='event'
 const seventh=await visitor()
 await tick();mode='up'
 const filed=(await read(seventh)).salesTool
 assert.equal(filed.state,'delivered');assert.match(filed.reason,/made no lead/);assert.match(filed.next,/owner/);assert.equal((await read(fourth)).salesTool.reason,undefined)
 assert.ok(!taken.has(junk)&&!taken.has(spam)&&!taken.has(fifth)&&!taken.has(earlier))

 // Outcomes. A person's later choice stands, and an unknown never replaces what was known.
 const at=new Date().toISOString(),hourAgo=new Date(Date.now()-3600000).toISOString()
 await owner('messages/update',{id:second,status:'closed'});await owner('messages/update',{id:second,status:'new'})
 outcomes=[{eventId:first,state:'answered',at},{eventId:second,state:'answered',at:hourAgo},{eventId:third,state:'booked',at},{eventId:fourth,state:'invented',at},{eventId:earlier,state:'won',at}]
 await tick(61)
 assert.deepEqual(await Promise.all([first,second,third,fourth,earlier].map(async id=>(await read(id)).status)),['replied','new','booked','new','new'])
 assert.deepEqual((await read(second)).salesTool.outcome,{state:'answered',at:hourAgo});assert.equal((await read(fourth)).salesTool.outcome,null)
 outcomes=[{eventId:first,state:'unknown',at}]
 await tick(6)
 assert.equal((await read(first)).salesTool.outcome.state,'answered')
 // An answer recorded here is no choice against an earlier booking. A stale inbox form is none either.
 const recorder=await bearer(['inquiries:read','inquiries:triage'])
 const sixth=await visitor()
 await tick()
 assert.equal((await recorder('inquiries/triage',{id:sixth,version:(await read(sixth)).version,status:'replied',reference:'sent-1'})).status,200)
 await owner('messages/update',{id:first,status:'new',shown:'new',assignee:''})
 assert.equal((await read(first)).status,'replied')
 outcomes=[{eventId:sixth,state:'booked',at:(await read(sixth)).created_at}]
 await tick(6)
 assert.equal((await read(sixth)).status,'booked')
 await tick(5*1440)
 const reminded=new Map((await app.db.prepare('SELECT id,reminded_at FROM pane_messages').all()).results.map(row=>[row.id,!!row.reminded_at]))
 assert.deepEqual([first,second,third,fourth].map(id=>reminded.get(id)),[false,true,false,true])
 // A deal lost there and reopened there is no longer lost. The status people see here stays.
 outcomes=[{eventId:third,state:'lost',at}]
 await tick(1441)
 assert.equal((await read(third)).salesTool.outcome.state,'lost')
 outcomes=[{eventId:third,state:'answered',at}]
 await tick(1441)
 assert.equal((await read(third)).salesTool.outcome.state,'answered');assert.equal((await read(third)).status,'booked')

 // Custody: the secret is sealed and shown nowhere, and archives leave the connection out.
 const screen=await (await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text(),archive=await exportData(app.db)
 assert.ok(screen.includes(`Agreed by sending the form: <q>${sentence}</q>`))
 const stored=JSON.stringify((await app.db.prepare('SELECT * FROM pane_sales_tool').all()).results)
 for(const text of [screen,stored,JSON.stringify(archive),await (await app.request('/api/pane',{headers:{Cookie:cookie}})).text()])assert.ok(!text.includes(expected))
 assert.doesNotMatch(JSON.stringify(await (await agent('inquiries')).json()),/crm\.example\.com\/in/);assert.doesNotMatch(JSON.stringify(archive),/crm\.example\.com\/in/)
 assert.deepEqual(await owner('sales-tool/send',{since:created_at.slice(0,10)}),{queued:2})
 await tick();assert.ok(taken.has(earlier)&&taken.has(fifth)&&!taken.has(spam))
 assert.match(screen,new RegExp('crm\\.example\\.com holds a copy\\. Pane cannot erase it there[^<]*'+first))
 assert.deepEqual((await owner('messages/erase',{id:first})).crmDeliveries,[{service:'crm.example.com',messageId:first,status:'holds a copy'}])
 await owner('sales-tool/disconnect',{confirm:'disconnect'})
 const last=await visitor(),total=hits.length
 await tick();assert.equal(hits.length,total);assert.equal((await read(last)).salesTool,null)
})

test('publishing grants exclude unrelated doors, self-approval, policy overrides and ungranted rollback',async t=>{
 const {app,cookie,owner,read,issue,grant,draft,site}=await publishingFixture(t)
 assert.equal((await app.request('/api/pane/publishers')).status,401)
 const workspace=await (await app.request('/app/sites',{headers:{Cookie:cookie}})).text()
 assert.match(workspace,/href="\/app\/publishers"/)
 for(const change of [{policy:undefined},{days:0},{days:null},{days:31},{rollback:'yes'},{scopes:['reports:read']}])
  assert.equal((await owner('publishers/create',{...grant,...change})).status,400)
 assert.equal((await owner('tokens/create',{name:'No implicit delegation',scopes:['site:publish']})).status,400)
 const agent=await issue({days:30})
 for(const path of ['/publishers','/roles','/tokens','/activity','/outcomes','/posts','/collections','/submissions/export'])
  assert.equal((await agent.request(path)).status,403,path)
 for(const path of ['/tokens/create','/publishers/create','/publishers/stop','/roles/set','/people/erase','/publication-revoke','/page-publish','/posts/publish','/import/apply','/autosave'])
  assert.equal((await agent.request(path,{}, {Cookie:cookie})).status,403,path)
 const older=await agent.prepare('Superseded title')
 const stale=await (await agent.request('/publish',older)).json()
 const edit=await agent.prepare('Review this title')
 assert.equal((await owner('publishers/approve',{id:stale.request,revision:older.revision})).status,409)
 assert.equal((await agent.request('/publish',{...edit,policy:'autonomous'})).status,400)
 const hold=await (await agent.request('/publish',edit)).json()
 assert.equal(hold.state,'pending')
 const decision={id:hold.request,revision:hold.revision}
 assert.equal((await agent.request('/publishers/approve',decision,{Cookie:cookie})).status,403)
 assert.equal((await owner('publishers/approve',{...decision,revision:draft.id})).status,409)
 const screen=await (await app.request('/app/publishers',{headers:{Cookie:cookie}})).text()
 assert.ok(screen.includes('/preview/'+edit.revision)&&screen.includes('Deny'))
 const race=await Promise.all([owner('publishers/approve',decision),owner('publishers/approve',decision)])
 assert.deepEqual(race.map(response=>response.status).sort(),[200,409])
 assert.equal((await agent.request('/rollback',{revision:draft.id,version:(await agent.status()).version})).status,403)
 const effects=(await read('activity')).filter(row=>row.subject==='revision:'+edit.revision&&row.action==='publish')
 assert.equal(effects.length,1)
 assert.equal(effects[0].agent,agent.id)
 assert.equal(JSON.parse(effects[0].details).decision,'review')
 // The agent opens its own draft in a signed-out browser, and nobody else's.
 const hidden=structuredClone(site)
 hidden.pages.find(page=>page.slug==='about').hidden=true
 hidden.pages.find(page=>page.slug==='home').links=[{label:'Ask us',url:'/site/contact'}]
 const base=await (await owner('prepare',{site:hidden,base:edit.revision})).json()
 assert.equal((await owner('publish',{revision:base.id})).status,200)
 const own=await agent.prepare('Seen before it is public')
 const look=(who,revision)=>who.request('/preview?revision='+revision)
 assert.equal((await look(agent,edit.revision)).status,403)
 assert.equal((await look(await issue(),own.revision)).status,403)
 assert.equal((await app.request('/api/pane/preview?revision='+own.revision,{headers:{Cookie:cookie}})).status,404)
 const {pages}=await (await look(agent,own.revision)).json()
 assert.ok(!pages.some(page=>page.slug==='about'))
 const {url}=pages.find(page=>page.slug==='home')
 const open=url=>app.request(url,{redirect:'manual'})
 const drafted=await open(url)
 assert.equal(drafted.status,200)
 assert.match(drafted.headers.get('x-robots-tag'),/noindex/)
 assert.equal(drafted.headers.get('referrer-policy'),'no-referrer')
 const screenText=await drafted.text()
 assert.match(screenText,/Seen before it is public/)
 // A link to a page of the draft stays in it, where the form is disabled.
 const contact=url.replace(/home$/,'contact')
 assert.ok(screenText.includes('href="'+new URL(contact).pathname+'"'))
 assert.doesNotMatch(screenText,/href="\/site\/contact"/)
 assert.match(await (await open(contact)).text(),/<fieldset disabled>/)
 assert.doesNotMatch(await (await app.request('/site')).text(),/Seen before it is public/)
 for(const page of ['about','%'])assert.equal((await open(url.replace(/home$/,page))).status,404)
 assert.equal((await open(url.replace(own.revision,edit.revision))).status,404)
 assert.equal((await open('/preview/'+own.revision+'/home')).status,303)
 const control=async verb=>assert.equal((await owner('publishers/'+verb,{generation:(await read('publishers')).generation})).status,200)
 await control('stop')
 assert.equal((await open(url)).status,403)
 await control('resume')
 assert.equal((await open(url)).status,403)
 const again=(await (await look(agent,own.revision)).json()).pages[0].url
 assert.equal((await open(again)).status,200)
 assert.equal((await owner('prepare',{site:hidden,base:own.revision})).status,200)
 assert.equal((await open(again)).status,403)
 const last=(await (await look(agent,(await agent.prepare('Seen last')).revision)).json()).pages[0].url
 assert.equal((await open(last)).status,200)
 assert.equal((await owner('publishers/revoke',{id:agent.id})).status,200)
 assert.equal((await open(last)).status,403)
})

test('publishing review loses authority on expiry, removal of the editor role and erasure',async t=>{
 const {app,cookie,owner,read,issue,grant}=await publishingFixture(t)
 let invitation
 const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{invitation=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 await native.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:'writer@example.test',displayName:'Synthetic writer',role:'member'})
 const token=new URL(invitation.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
 const signed=await app.request('/auth/confirm',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token})})
 const member=signed.headers.get('set-cookie').split(';')[0]
 const operatorId=(await read('roles')).find(person=>person.role==='member').id
 assert.equal((await owner('publishers/create',{...grant,operatorId})).status,409)
 const roles=roles=>owner('roles/set',{operatorId,roles})
 await roles(['editor'])
 assert.equal((await app.request('/app/publishers',{headers:{Cookie:member}})).status,403)
 const writer=await issue({operatorId})
 const ready=await writer.prepare('Reviewed by a person')
 const review=await (await writer.request('/publish',ready)).json()
 const choice={id:review.request,revision:ready.revision}
 assert.equal((await app.request('/api/pane/publishers/approve',{method:'POST',headers:{Origin:origin,Cookie:member,'Content-Type':'application/json'},body:JSON.stringify(choice)})).status,403)
 assert.equal((await owner('publishers/approve',choice)).status,200)
 const events=(await read('activity')).filter(item=>item.agent===writer.id&&item.subject==='revision:'+ready.revision)
 assert.equal(events.find(item=>item.action==='edit').actor,'Synthetic writer')
 assert.equal(events.find(item=>item.action==='publish').actor,'Forms owner')
 for(const loss of ['expiry','role','erasure']){
  const agent=await issue({operatorId,days:1})
  const edit=await agent.prepare('Private draft')
  const hold=await (await agent.request('/publish',edit)).json()
  assert.equal(hold.state,'pending')
  if(loss==='expiry')await app.db.prepare('UPDATE pane_api_tokens SET expires_at=? WHERE id=?').bind(Date.now()-1,agent.id).run()
  if(loss==='role'){await roles([]);await roles(['editor'])}
  if(loss==='erasure')assert.equal((await owner('people/erase',{id:operatorId,confirm:'erase-person'})).status,200)
  assert.ok([403,409].includes((await owner('publishers/approve',{id:hold.request,revision:edit.revision})).status))
  assert.equal((await agent.request('')).status,401)
  assert.doesNotMatch(await (await app.request('/site')).text(),/Private draft/)
  if(loss==='erasure'){
   const after=await read('activity')
   assert.ok(!JSON.stringify(after).includes(agent.id)&&!JSON.stringify(after).includes(writer.id))
   assert.equal(after.find(item=>item.subject==='revision:'+ready.revision&&item.action==='publish').actor,'Forms owner')
  }
 }
})

test('publishing autonomy fences stale edits and protects consent, private intake and the live revision',async t=>{
 const {app,issue,read,owner,site,draft,submit}=await publishingFixture(t)
 assert.equal((await submit('contact',{email_marketing:'yes'})).status,303)
 const agent=await issue({policy:'autonomous',days:'until-revoked',rollback:true})
 const status=await agent.status()
 assert.equal(status.publishing.expiresAt,null)
 const copy=await (await agent.request('/pages')).json()
 assert.doesNotMatch(JSON.stringify([status,copy]),/marketing|example.test|Forms owner|messages|credentials|forms/)
 const invalid=await agent.request('/prepare',{version:copy.version,site:{...copy.site,forms:[]}})
 assert.equal(invalid.status,400)
 const edit=await agent.prepare('Public spring opening')
 assert.equal((await agent.request('/prepare',{version:copy.version,site:copy.site})).status,409)
 const change=await (await owner('prepare',{site,base:edit.revision})).json()
 assert.equal((await agent.request('/publish',edit)).status,409)
 assert.equal((await owner('publish',{revision:change.id})).status,200)
 const next=await agent.prepare('Public spring opening')
 const response=await agent.request('/publish',next)
 assert.equal(response.status,200)
 assert.doesNotMatch(await response.text(),/marketing|example.test|site|actor|forms/)
 const html=await (await app.request('/site')).text()
 assert.match(html,/Public spring opening/)
 assert.ok(!html.includes(agent.id)&&!html.includes('Winter copy'))
 const activity=await read('activity')
 for(const action of ['edit','publish'])assert.ok(activity.some(row=>row.subject==='revision:'+next.revision&&row.agent===agent.id&&row.action===action))
 const data=await read('')
 assert.deepEqual(data.live.site.forms,draft.site.forms)
 assert.equal(JSON.parse(data.messages[0].marketing_consent).choices[0].granted,true)
 assert.equal((await agent.request('/rollback',{revision:edit.revision,version:(await agent.status()).version})).status,400)
 site.forms[0].fields.find(field=>field.key==='email_marketing').label='A different mailing choice'
 const updated=await (await owner('prepare',{site,base:next.revision})).json()
 await owner('publish',{revision:updated.id})
 assert.equal((await agent.request('/rollback',{revision:next.revision,version:(await agent.status()).version})).status,403)
 assert.equal((await read('')).live.id,updated.id)
})

test('publishing rollback respects withdrawn approvals and cannot put an offline site back up',async t=>{
 const {app,issue,owner,draft}=await publishingFixture(t)
 const agent=await issue({policy:'autonomous',rollback:true})
 const next=await agent.prepare('The new opening')
 assert.equal((await agent.request('/publish',next)).status,200)
 const withdraw=revision=>owner('publication-revoke',{revision,confirm:'revoke-publication'})
 assert.equal((await withdraw(draft.id)).status,200)
 const {version,history}=await agent.status()
 assert.ok(!history.some(entry=>entry.revision===draft.id))
 assert.equal((await agent.request('/rollback',{revision:draft.id,version})).status,400)
 assert.equal((await withdraw(next.revision)).status,200)
 const stopped=await agent.status()
 assert.equal(stopped.live,null)
 assert.equal((await agent.request('/prepare',{version:stopped.version,site:fixture})).status,403)
 assert.doesNotMatch(await (await app.request('/site')).text(),/The new opening/)
})

test('a page agent works beside posts, takes back page copy without them and adds pages only when allowed',async t=>{
 const {app,cookie,issue,owner,read,site}=await publishingFixture(t)
 const first=await (await owner('prepare',{site:{...site,blogs:[{id:'news',title:'News',prefix:'news'}]}})).json()
 assert.equal((await owner('publish',{revision:first.id})).status,200)
 const agent=await issue({policy:'autonomous',rollback:true}),limited=await issue({policy:'autonomous'})
 const wrong=await agent.prepare('Free repairs for 30 years')
 assert.equal((await agent.request('/publish',wrong)).status,200)
 const write=async title=>{
  const {posts}=await (await owner('posts/save',{base:(await read('')).draft.id,blog:'news',byline:'The workshop',authorSlug:'workshop',excerpt:'',content:{slug:title.toLowerCase(),title,body:'Private words about '+title}})).json()
  return posts.find(post=>post.content.title===title)
 }
 const saved=await write('Maples')
 const {posts}=await (await owner('posts/submit',{base:(await read('')).draft.id,id:saved.id})).json()
 // A waiting post leaves page work open, and the page draft keeps the post.
 const beside=await agent.prepare('Still wrong')
 assert.equal((await agent.request('/publish',beside)).status,200)
 assert.equal((await owner('posts/publish',{base:(await read('')).draft.id,id:saved.id,review:posts.find(post=>post.id===saved.id).review})).status,200)
 await write('Oaks')
 const version=(await agent.status()).version
 const refusal=await agent.request('/rollback',{version,revision:first.id})
 assert.equal(refusal.status,403)
 assert.match((await refusal.json()).error,/read pages with this revision/)
 assert.equal((await limited.request('/pages?revision='+first.id)).status,403)
 assert.equal((await agent.request('/pages?revision='+(await read('')).draft.id)).status,400)
 const earlier=await (await agent.request('/pages?revision='+first.id)).json()
 assert.doesNotMatch(JSON.stringify(earlier),/Private words/)
 const taken=await (await agent.request('/prepare',{version:earlier.version,site:earlier.site})).json()
 assert.equal((await agent.request('/publish',{version:taken.version,revision:taken.id})).status,200)
 const home=await (await app.request('/site')).text()
 assert.ok(home.includes(site.pages.find(page=>page.slug==='home').title)&&!/Still wrong|30 years/.test(home))
 assert.match(await (await app.request('/site/news/maples')).text(),/words about Maples/)
 assert.equal((await app.request('/site/news/oaks')).status,404)
 assert.deepEqual((await read('posts')).posts.map(post=>post.content.title).sort(),['Maples','Oaks'])
 assert.deepEqual([earlier.leftOut.count,earlier.leftOut.kinds],[0,[]]);assert.match(earlier.leftOut.note,/Every page of that version is in this list/)

 const added=async(from,page)=>from.request('/prepare',{version:(await from.status()).version,site:{pages:[page]}})
 const page={slug:'solar',title:'Solar panels',body:'We wash panels.'}
 assert.equal((await added(agent,page)).status,403)
 const builder=await issue({policy:'autonomous',pages:true})
 for(const [change,status] of [[{formId:'contact'},400],[{hidden:true},400],[{kind:'contact'},400],[{slug:'news'},400]])
  assert.equal((await added(builder,{...page,...change})).status,status,JSON.stringify(change))
 const draft=await (await added(builder,{...page,kind:'service'})).json()
 assert.equal((await builder.request('/publish',{version:draft.version,revision:draft.id})).status,200)
 assert.match(await (await app.request('/site/solar')).text(),/We wash panels/)
 // Going back restarts the time since when a revision is live.
 const since=async revision=>{const reply=await builder.request('/verify?revision='+revision);assert.equal(reply.status,200);return Date.parse((await reply.json()).liveSince)}
 const times=[await since(draft.id)]
 for(const revision of [taken.id,draft.id]){assert.equal((await owner('rollback',{revision})).status,200);times.push(await since(revision))}
 assert.ok(times[0]<times[1]&&times[1]<times[2]&&Math.abs(Date.now()-times[2])<60000,String(times))

 // An editor's unfinished page work still stops the agent.
 const open=await (await owner('prepare',{site:{...site,name:'Half finished'}})).json()
 assert.ok(open.id)
 await write('Elms')
 assert.equal((await added(agent,{slug:'home',title:'Over the editor'})).status,409)
 // Until the owner throws that draft away. Nothing public changes and the writers keep their posts.
 const before=await read(''),screen=await (await app.request('/app/sites',{headers:{Cookie:cookie}})).text()
 assert.match(screen,/Throw this draft away/)
 assert.equal((await agent.request('/draft-discard',{base:before.draft.id})).status,403)
 assert.equal((await owner('draft-discard',{base:open.id})).status,409,'Only the draft the owner looked at')
 assert.equal((await owner('draft-discard',{base:before.draft.id})).status,200)
 const again=await read('')
 assert.equal(again.live.id,before.live.id);assert.equal(again.draft.site.name,before.live.site.name)
 assert.deepEqual(again.draft.site.pages,before.live.site.pages);
 // That draft had also deleted two posts. They come back with their words, and nothing stays marked as deleted.
 assert.deepEqual(before.draft.site.posts.filter(post=>post.deleted).map(post=>post.content.title).sort(),['Maples','Oaks'])
 assert.deepEqual(again.draft.site.posts,before.draft.site.posts.map(({deleted,...post})=>post))
 assert.equal(again.draft.site.postDeletions,undefined)
 assert.match(await (await app.request('/site/news/maples')).text(),/words about Maples/)
 assert.equal((await added(agent,{slug:'home',title:'After the editor'})).status,200)
})

test('the copy of an earlier version says how many of its pages are missing and why, without naming them',async t=>{
 const {issue,owner,site}=await publishingFixture(t)
 const pages=['Barn','Cellar','Dock','Forge','Garden','Harbour','Kiln','Loft','Mill'].map(name=>({id:name.toLowerCase(),slug:name.toLowerCase(),title:name+' sale',body:'About the '+name}))
 const live=async change=>{
  const draft=await owner('prepare',{site:{...site,pages:[...site.pages,...pages.map(change)]}});assert.equal(draft.status,200,await draft.clone().text())
  const {id}=await draft.json();assert.equal((await owner('publish',{revision:id})).status,200);return id
 }
 const members={access:{mode:'members'}}
 await live(page=>page)
 const first=await live(page=>({...page,...({barn:{hidden:true},cellar:{hidden:true},dock:members,forge:{deleted:true}}[page.slug])}))
 // Pages that were private then are public now, and the older version still keeps them to itself.
 await live(page=>({...page,...({forge:{deleted:true},garden:{hidden:true},harbour:members,kiln:{deleted:true},loft:{slug:'attic'}}[page.slug])}))
 const agent=await issue({policy:'autonomous',rollback:true}),{leftOut,...answer}=await (await agent.request('/pages?revision='+first)).json()
 assert.deepEqual(Object.keys(answer),['version','revision','currency','site']);assert.deepEqual(answer.site.pages.map(page=>page.slug),[...site.pages.map(page=>page.slug),'mill'])
 assert.equal(leftOut.count,8);assert.deepEqual(Object.fromEntries(leftOut.kinds.map(({kind,count})=>[kind,count])),{'hidden in that version':2,'behind a password or a sign-in in that version':1,'in the trash in that version':1,
  'hidden now':1,'behind a password or a sign-in now':1,'in the trash now':1,'at another address now':1})
 assert.match(leftOut.note,/^8 pages of that version are not in this list: 2 hidden in that version, /);assert.match(leftOut.note,/forms, goals, posts and collection items are never here and are not counted/)
 assert.doesNotMatch(JSON.stringify(leftOut),/barn|cellar|dock|forge|garden|harbour|kiln|loft|attic|sale/i)
 // The list of the pages there now is as it was.
 assert.deepEqual(Object.keys(await (await agent.request('/pages')).json()),['version','revision','currency','timeZone','site'])
})

test('an address that a page in the trash holds is refused by its name, and only a person frees it',async t=>{
 const {app,cookie,issue,owner,read,site}=await publishingFixture(t),agent=await issue({policy:'autonomous',pages:true})
 const add=async slug=>{const reply=await agent.request('/prepare',{version:(await agent.status()).version,site:{pages:[{slug,title:'Our story',body:'Since 1998.'}]}});return {status:reply.status,...await reply.json()}}
 const draft=async()=>(await read('')).draft,publish=async()=>assert.equal((await owner('publish',{revision:(await draft()).id})).status,200)
 const trash=async id=>{assert.equal((await owner('content/delete',{kind:'page',id,base:(await draft()).id})).status,200);await publish()}
 const title=site.pages.find(page=>page.slug==='about').title
 await trash('about')
 const held=await add('about');assert.equal(held.status,403);assert.ok(held.error.includes(`This page address is not available: about. A page in the trash, “${title}”, holds it, and only a person can free it.`),held.error);assert.match(held.error,/ask an owner, admin or editor: in Pane under Pages, .*“Free this address”/)
 // A page that visitors could not open keeps its name to itself, and a page in use is no matter for the trash.
 const hidden=await draft();assert.equal((await owner('prepare',{base:hidden.id,site:{...hidden.site,pages:hidden.site.pages.map(page=>page.slug==='hours'?{...page,title:'Not for everybody',hidden:true}:page)}})).status,200);await publish()
 assert.doesNotMatch((await add('hours')).error,/trash/)
 await trash('hours');const closed=(await add('hours')).error;assert.match(closed,/A page in the trash holds it/);assert.doesNotMatch(closed,/Not for everybody/)
 // What the button in the editor saves: the page in the trash gives its address to the new one and keeps the rest.
 const {id:base,site:{pages}}=await draft(),fresh='0f8fad5b-d9cb-469f-a165-70867728950e'
 const structure={pages:[...pages.map(page=>({id:page.id??page.slug,slug:page.slug==='about'?'about-old':page.slug,title:page.title,...(page.hidden?{hidden:true}:{}),...(page.deleted?{deleted:true}:{})})),{id:fresh,slug:'about',title:'Our story'}],folders:[],home:'home'}
 const saved=await app.request('/app/autosave',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base,structure:JSON.stringify(structure)})});assert.equal(saved.status,200,await saved.clone().text())
 const after=(await saved.json()).site,old=after.pages.find(page=>(page.id??page.slug)==='about')
 assert.deepEqual([old.slug,old.deleted,old.body],['about-old',true,pages.find(page=>page.slug==='about').body]);assert.equal(after.pages.find(page=>page.slug==='about').id,fresh)
 assert.match(await (await app.request('/app/content/trash?kind=page',{headers:{Cookie:cookie}})).text(),new RegExp(title))
 // The agent writes the page the person made there, and the old one does not come back over it.
 await publish()
 const written=await add('about');assert.equal(written.status,200,written.error);assert.equal((await agent.request('/publish',{version:written.version,revision:written.id})).status,200)
 assert.match(await (await app.request('/site/about')).text(),/Since 1998/)
 const refused=await owner('content/restore',{kind:'page',id:'about',base:(await draft()).id});assert.equal(refused.status,400);assert.match((await refused.json()).error,/Another page uses the original URL/)
})

test('an older backup is refused before anything is written when a person was erased since',async t=>{
 const {app,owner}=await publishingFixture(t),directory=await mkdtemp(join(tmpdir(),'pane-backups-'));t.after(()=>rm(directory,{recursive:true}))
 const {withLaterErasures}=await import('../scripts/installer/older-restore.mjs')
 const person=crypto.randomUUID(),keep=async name=>{const path=join(directory,name);await writeFile(path,await exportBytes(app.db));return path}
 await app.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,'theo@example.test','Synthetic person','member','active',1,?)").bind(person,Date.now()).run()
 const older=await keep('older.rer'),same=await keep('same.rer')
 assert.equal((await owner('people/erase',{id:person,confirm:'erase-person'})).status,200)
 const later=await keep('later.rer'),restored=[],lines=[]
 const portability=withLaterErasures({import:async({path})=>{restored.push(path);return 'receipt'}})
 const run=(path,journal)=>portability.import({root:directory,path,journal,store:{report:line=>lines.push(line)}})
 await assert.rejects(run(older,later),error=>error.exitCode===4&&/erasure_epoch[\s\S]*Nothing was restored[\s\S]*rer import --input "later\.rer" --yes/.test(error.message))
 assert.deepEqual(restored,[])
 for(const [path,journal] of [[later],[older],[older,same],[later,older]])assert.equal(await run(path,journal),'receipt')
 assert.deepEqual(restored,[later,older,older,later]);assert.deepEqual(lines,[])
})

test('an older backup is refused before anything is written when a later one knows of a stop that it lacks',async t=>{
 const {app,owner}=await publishingFixture(t),directory=await mkdtemp(join(tmpdir(),'pane-backups-'));t.after(()=>rm(directory,{recursive:true}))
 const {withLaterErasures}=await import('../scripts/installer/older-restore.mjs')
 const keep=async(name,without)=>{const path=join(directory,name);await writeFile(path,await exportBytes(app.db,without));return path},restored=[],lines=[]
 const portability=withLaterErasures({import:async({path})=>{restored.push(path);return 'receipt'}})
 const run=(path,journal)=>portability.import({root:directory,path,journal,store:{report:line=>lines.push(line)}})
 const refused=async(path,journal,people)=>{
  await assert.rejects(run(path,journal),error=>{
   assert.equal(error.exitCode,4);assert.ok(error.message.includes(`(stops_missing): ${people} told`),error.message)
   assert.ok(error.message.includes(`Nothing was restored. Restore the later backup alone: rer import --input "${journal.slice(directory.length+1)}" --yes`),error.message)
   assert.doesNotMatch(error.message,/@|example\.test/,'Nobody is named');return true
  })
  assert.deepEqual(restored.splice(0),[])
 }
 const goes=async(...pairs)=>{for(const [path,journal] of pairs)assert.equal(await run(path,journal),'receipt');assert.deepEqual(restored.splice(0),pairs.map(([path])=>path))}
 const {token}=await (await owner('tokens/create',{name:'Stops',scopes:['stops:write']})).json()
 const take=async stops=>{const reply=await (await app.request('/api/pane/stops/take',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({stops})})).json();assert.equal(reply.taken,stops.length,JSON.stringify(reply))}
 const said=(name,at)=>({email:name+'@example.test',at,said_to:'Newsletter, unsubscribe link'})

 // An archive from before Pane kept stops has no table for them.
 const schema=(await app.db.prepare("SELECT sql FROM sqlite_master WHERE name='pane_stops'").first()).sql
 await app.db.prepare('DROP TABLE pane_stops').run();const before=await keep('before.rer','pane_stops');await app.db.prepare(schema).run()
 const none=await keep('none.rer');await goes([before],[before,none],[none,before])
 // Nobody is erased in between, so nothing but the rows tells which one lacks a stop.
 await take([said('ned','2026-03-31')]);const one=await keep('one.rer'),same=await keep('same.rer')
 await refused(before,one,'1 person');await refused(none,one,'1 person')
 await goes([none],[one],[one,same],[one,one],[one,none],[one,before])
 // The same person says it again, after a yes that another tool may have got in between. Somebody else says it here.
 await take([said('ned','2026-05-02')]);const again=await keep('again.rer');await refused(one,again,'1 person');await goes([again,one])
 // More rows than one part of an archive holds.
 for(let i=0;i<3;i++)await take(Array.from({length:1000},(_,n)=>said(`old${i}x${n}`,'2024-05-01')))
 const many=await keep('many.rer');await refused(again,many,'3,000 people');await goes([many],[many,again])
 // A mark of an erased person is no stop, and a stop that holds without the address is one.
 const mark=(hash,at,source)=>app.db.prepare('INSERT INTO pane_stops(seq,id,hash,email,at,said_to,source) VALUES((SELECT MAX(seq)+1 FROM pane_stops),?,?,NULL,?,?,?) ON CONFLICT(hash) DO UPDATE SET at=excluded.at,source=excluded.source').bind(crypto.randomUUID(),hash,at,'',source).run()
 await mark('0'.repeat(64),'','erased');const erased=await keep('erased.rer');await goes([many,erased])
 await mark('0'.repeat(64),'2026-06-01T10:00:00.000Z','pane');const heard=await keep('heard.rer');await refused(erased,heard,'1 person')
 await app.db.prepare("UPDATE pane_stops SET email=NULL,said_to='' WHERE email='ned@example.test'").run();await goes([heard,await keep('nameless.rer')])

 // A later archive that breaks off is for the restore to refuse, with its own reason.
 const bytes=await readFile(heard),broken=join(directory,'broken.rer');await writeFile(broken,bytes.subarray(0,bytes.length-200));await goes([none,broken],[broken,heard])
 // Two copies of one installation went on side by side: by its date the chosen one is the later, and it still lacks a stop.
 await app.db.prepare('DELETE FROM pane_stops').run();const other=await keep('other.rer')
 await assert.rejects(run(other,heard),/stops_missing\): 3,002 people[\s\S]*By its date other\.rer is the later[\s\S]*"heard\.rer" --yes, or [\s\S]*"other\.rer" --yes/)
 // Another installation's archive is refused by the restore itself.
 await app.db.prepare("UPDATE rer_portability_state SET source_identity='another' WHERE id=1").run();await take([said('ada','2026-05-02')]);await goes([none,await keep('foreign.rer')])
 assert.deepEqual(lines,[])
})

test('an erased person who writes again and says stop is still known as erased, through an update, a restart and a backup',async t=>{
 const installation=await mkdtemp(join(tmpdir(),'pane-erased-')),open=new Set()
 t.after(async()=>{await Promise.all([...open].map(app=>app.mf.dispose()));await rm(installation,{recursive:true})})
 const start=async(options={})=>{const app=await runtime(options);open.add(app);return app},close=async app=>{open.delete(app);await app.mf.dispose()}
 const email=name=>name+'@example.test',hash=name=>createHash('sha256').update(email(name)).digest('hex')
 // What a later move from an old website can ask: which of these people were erased here.
 const erased=async({db},names)=>{
  const {results}=await db.prepare('SELECT hash FROM pane_stops WHERE (email IS NULL OR erased_before=1) AND hash IN (SELECT value FROM json_each(?))').bind(JSON.stringify(names.map(hash))).all()
  return names.filter(name=>results.some(row=>row.hash===hash(name)))
 }
 const row=async({db},name)=>db.prepare('SELECT * FROM pane_stops WHERE hash=?').bind(hash(name)).first()
 /** The visitor at the form, and the owner in the inbox and at the privacy request. */
 const people=async app=>{
  let mail
  const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host}}),{email:settings.OWNER_EMAIL})
  const post=(path,body,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const cookie=(await post('/auth/confirm',{token:new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')})).headers.get('set-cookie').split(';')[0]
  const owner=async(verb,body)=>{const response=await post('/api/pane/'+verb,body,cookie);assert.equal(response.status,200,verb+' '+await response.clone().text());return response.json()}
  const form=(path,body)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({idempotency:crypto.randomUUID(),...body}),redirect:'manual'})
  const write=async name=>{const id=crypto.randomUUID();assert.equal((await form('/site/contact',{idempotency:id,name,email:email(name),message:'Can you repair a chair?','cf-turnstile-response':'synthetic-pane-3'})).status,303);return id}
  const stop=async id=>assert.equal((await form('/app/messages/update',{id,shown:'new',status:'new',stopMail:'yes'})).status,303)
  return {owner,write,stop,erase:name=>owner('privacy/erase',{email:email(name),confirm:'erase-person-data'}),
   async returns(name){const id=await write(name);await stop(id);return id}}
 }

 // The store of 0.1.36, with the people it knows.
 let app=await start({installation});await migrate(app.db,name=>name<'0074')
 const signed=await app.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})});assert.equal(signed.status,303)
 let at=await people(app);await at.owner('publish',{revision:(await at.owner('prepare',{site:fixture})).id})
 // Ned and Uma were erased, Uma after a stop. Vic was too, and wrote again and said stop before the update. Kim only said stop,
 // and of Ola one inquiry was erased.
 await at.write('ned');await at.erase('ned');await at.returns('uma');await at.erase('uma')
 await at.write('vic');await at.erase('vic');await at.returns('vic');await at.returns('kim')
 await at.owner('messages/erase',{id:await at.returns('ola'),confirm:'erase'})
 const before=(await app.db.prepare('SELECT * FROM pane_stops ORDER BY seq').all()).results,all=['ned','uma','vic','kim','ola']
 await close(app);app=await start({installation});await migrate(app.db,name=>name.startsWith('0074'))
 assert.deepEqual((await app.db.prepare('SELECT * FROM pane_stops ORDER BY seq').all()).results,before.map(stop=>({...stop,erased_before:0})),'The update changes no stop')
 // Nothing says any more that Vic was erased, so Pane does not claim it.
 assert.deepEqual(await erased(app,all),['ned','uma'])

 at=await people(app)
 // An inquiry alone keeps the mark as it is. The stop brings the address back beside it.
 const inquiry=await at.write('ned');assert.equal((await row(app,'ned')).email,null);await at.stop(inquiry);await at.returns('uma')
 for(const name of ['kim','ola'])await at.returns(name)
 await at.write('pia');await at.erase('pia');await at.returns('pia')
 const names=[...all,'pia'],known=['ned','uma','pia']
 assert.deepEqual(await erased(app,names),known)
 const {id,seq,at:said,...ned}=await row(app,'ned')
 assert.deepEqual(ned,{hash:hash('ned'),email:email('ned'),said_to:ned.said_to,source:'pane',told:null,erased_before:1},'The new stop, a yes or no, and nothing else')
 assert.ok(ned.said_to)
 const found=await at.owner('privacy/find',{email:email('ned')});assert.deepEqual([found.messages.map(message=>message.id),found.stop],[[inquiry],{at:said,said_to:ned.said_to}])
 const {token}=await at.owner('tokens/create',{name:'Stops',scopes:['stops:read']}),read=async one=>(await one.request('/api/pane/stops',{headers:{Authorization:'Bearer '+token}})).json(),stops=await read(app)
 assert.deepEqual([stops.stops.map(stop=>stop.email).sort(),stops.address_unknown],[names.map(email).sort(),0]);assert.doesNotMatch(JSON.stringify(stops),/erased/)

 await close(app);app=await start({installation});assert.deepEqual(await erased(app,names),known)
 // Erased once more, the address goes again. A stop from another tool does not bring it back.
 at=await people(app);await at.erase('ned');assert.deepEqual((({email,said_to,erased_before})=>[email,said_to,erased_before])(await row(app,'ned')),[null,'',1])

 // A backup carries it, and the restored store goes on keeping it.
 const copy=await start();assert.equal((await restore(copy.db,await exportData(app.db))).phase,'complete')
 for(const name of names)assert.deepEqual(await row(copy,name),await row(app,name))
 at=await people(copy);await at.returns('ned');await at.write('kim');await at.erase('kim');await at.returns('kim')
 assert.deepEqual([await erased(copy,names),(await row(copy,'kim')).email],[['ned','uma','kim','pia'],email('kim')])
})

test('an erased teammate leaves no role behind and gets no rights, on either path and through a backup',async t=>{
 const app=await runtime();t.after(()=>app.mf.dispose())
 const {capabilities}=await productModule('src/pane/roles.ts')
 let mail
 const send=async value=>{mail=value;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}
 const native=createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send}})
 const post=(path,body,cookie='')=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const auth=cookie=>new Request(origin+'/auth/invite',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host,Cookie:cookie??''}})
 const consume=async()=>{const response=await post('/auth/confirm',{token:new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')});assert.equal(response.status,303);return response.headers.get('set-cookie').split(';')[0]}
 await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})
 await native.requestMagicLink(auth(),{email:settings.OWNER_EMAIL});const owner=await consume()
 const roles=async(db=app.db)=>(await db.prepare('SELECT operator_id,roles,changed_by FROM pane_roles ORDER BY operator_id').all()).results
 const join=async name=>{
  await native.invite(auth(owner),{email:name+'@example.test',displayName:name,role:'member'})
  const cookie=await consume(),{id}=await app.db.prepare('SELECT id FROM oa_operators WHERE email=?').bind(name+'@example.test').first()
  assert.equal((await post('/api/pane/roles/set',{operatorId:id,roles:['inbox']},owner)).status,200)
  return {id,cookie}
 }
 const theo=await join('theo'),mina=await join('mina'),stays=await join('stays')
 // An owner before this one gave the role. Their id stays, as it does on the revisions they saved.
 await app.db.prepare('UPDATE pane_roles SET changed_by=? WHERE operator_id=?').bind(theo.id,stays.id).run()
 const older=await exportData(app.db)
 for(const [path,body,person] of [['people/erase',{id:theo.id,confirm:'erase-person'},theo],['privacy/erase',{email:'mina@example.test',confirm:'erase-person-data'},mina]]){
  assert.equal((await app.request('/api/pane',{headers:{Cookie:person.cookie}})).status,200)
  const erased=await post('/api/pane/'+path,body,owner);assert.equal(erased.status,200,await erased.clone().text())
  assert.ok(!(await roles()).some(row=>row.operator_id===person.id),path)
  for(const read of ['/api/pane','/api/pane/pages','/app','/app/inquiries'])assert.notEqual((await app.request(read,{headers:{Cookie:person.cookie}})).status,200,read)
  assert.equal((await post('/api/pane/roles/set',{operatorId:person.id,roles:['editor']},owner)).status,400,'A role cannot come back')
 }
 const kept=[{operator_id:stays.id,roles:'["inbox"]',changed_by:theo.id}]
 assert.deepEqual(await roles(),kept);assert.equal((await app.request('/app/inquiries',{headers:{Cookie:stays.cookie}})).status,200)
 // Someone who never had a role reads the workspace. The same missing row on an erased or deactivated account gives nothing.
 const plain=crypto.randomUUID(),off=crypto.randomUUID()
 for(const [id,status] of [[plain,'active'],[off,'inactive']])await app.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,?,'Synthetic person','member',?,1,0)").bind(id,id+'@example.test',status).run()
 assert.deepEqual(await capabilities(app.db,{id:plain,role:'member'}),['pages:read','inbox:read','reports:read','imports:read'])
 for(const role of ['member','admin'])for(const id of [theo.id,mina.id,off])assert.deepEqual(await capabilities(app.db,{id,role}),[])
 const later=await exportData(app.db),restored=await runtime(),old=await runtime()
 t.after(()=>Promise.all([restored.mf.dispose(),old.mf.dispose()]))
 assert.equal((await restore(restored.db,later)).phase,'complete');assert.deepEqual(await roles(restored.db),kept)
 await assert.rejects(restore(old.db,older,later),/erased_row|erasure_epoch/);assert.deepEqual(await roles(old.db),[])
})

test('an agent takes a page for later out of its draft and publishes the rest',async t=>{
 const {app,issue}=await publishingFixture(t)
 const agent=await issue({policy:'autonomous',pages:true}),plain=await issue({policy:'autonomous'})
 const send=async(from,site)=>from.request('/prepare',{version:(await from.status()).version,site})
 const made=async(from,site)=>{const reply=await send(from,site);assert.equal(reply.status,200,await reply.clone().text());return reply.json()}
 await made(agent,{pages:[{slug:'summer',title:'Summer course',body:'From June.'}]})
 await made(agent,{pages:[{slug:'home',title:'Open late'}]})
 assert.equal((await send(agent,{leaveOut:['about']})).status,403,'A page of the website stays with the owner')
 for(const leaveOut of [[],'summer',[1]])assert.equal((await send(agent,{leaveOut})).status,400)
 assert.equal((await send(plain,{leaveOut:['summer']})).status,403)
 const rest=await made(agent,{leaveOut:['summer']})
 assert.equal((await agent.request('/publish',{version:rest.version,revision:rest.id})).status,200)
 assert.match(await (await app.request('/site')).text(),/Open late/)
 assert.equal((await app.request('/site/summer')).status,404)
 const later=await made(agent,{pages:[{slug:'summer',title:'Summer course',body:'From June.'}]})
 assert.equal((await agent.request('/publish',{version:later.version,revision:later.id})).status,200)
 assert.match(await (await app.request('/site/summer')).text(),/From June/)
})

test('a grant that adds pages cannot take the front page or open a public form',async t=>{
 const app=await runtime();t.after(()=>app.mf.dispose())
 let cookie=''
 const call=(path,body,token)=>app.request(path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{Cookie:cookie})},...(body?{body:JSON.stringify(body)}:{})})
 cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 const {id:revision}=await (await call('/api/pane/prepare',{site:{...fixture,pages:fixture.pages.filter(page=>['services','about'].includes(page.slug)).map(({links,...page})=>page)}})).json()
 assert.equal((await call('/api/pane/publish',{revision})).status,200)
 const {people,generation}=await (await call('/api/pane/publishers')).json()
 const issue=async more=>(await (await call('/api/pane/publishers/create',{name:'Pages',operatorId:people[0].id,generation,policy:'autonomous',days:1,pages:true,...more})).json()).token
 const add=async(token,slug)=>{
  const {version}=await (await call('/api/pane',undefined,token)).json()
  return call('/api/pane/prepare',{version,site:{pages:[{slug,title:'Added',body:'Added by an agent.'}]}},token)
 }
 const pages=await issue(),forms=await issue({forms:true}),front=await (await app.request('/site')).text()
 for(const [token,slug,status,reason] of [[pages,'home',403,/front page/],[forms,'home',403,/front page/],[pages,'contact',403,/manage forms/],[forms,'contact',200]]){
  const reply=await add(token,slug),answer=await reply.text()
  assert.equal(reply.status,status,answer);if(reason)assert.match(answer,reason)
 }
 assert.equal((await (await app.request('/site')).text()).match(/<h1>.*?<\/h1>/)[0],front.match(/<h1>.*?<\/h1>/)[0])

 // With both permissions a new page and its form are one draft, so the page is never public without it.
 const quote={id:'quote',name:'Quote',submit:'Ask',confirmation:'Received',fields:[
  {key:'email',type:'email',label:'Email',help:'',placeholder:'',required:true},{key:'size',type:'choice',label:'Size',help:'',placeholder:'',required:true,options:['Small','Large']}]}
 const together=async(token,form=quote)=>{
  const {version}=await (await call('/api/pane',undefined,token)).json()
  return call('/api/pane/prepare',{version,site:{pages:[{slug:'quote',title:'Get a quote',body:'Tell us about it.',formId:'quote'}],forms:[form]}},token)
 }
 for(const [token,form] of [[pages],[forms,{...quote,redirect:'/site/about'}],[forms,{...quote,fields:[...quote.fields,{key:'file',type:'upload',label:'Plan',help:'',placeholder:'',required:false}]}]]){
  const refused=await together(token,form);assert.ok([400,403].includes(refused.status),await refused.text())
 }
 const draft=await together(forms);assert.equal(draft.status,200,await draft.clone().text())
 const {id,version}=await draft.json(),published=await (await call('/api/pane/publish',{version,revision:id},forms)).json()
 assert.deepEqual([published.state,published.formStatus.state,published.formStatus.pages],['live','unknown',['contact','quote']],'Nothing shows yet that a message gets through')
 assert.match(await (await app.request('/site/quote')).text(),/<option[^>]*>Large/)
 assert.equal((await (await call('/api/pane/verify?revision='+id,undefined,forms)).json()).formStatus.state,'unknown')
})

test('delegated inbox separates reading and triage, fences duplicates and keeps erased inquiries out',async t=>{
 const {app,owner,issue,submit,read,cookie,grant}=await publishingFixture(t)
 const id=crypto.randomUUID()
 assert.equal((await submit('contact',{email_marketing:'yes'},new File(['%PDF-1.4\nprivate bytes'],'project.pdf',{type:'application/pdf'}),id)).status,303)
 assert.equal((await app.request('/api/pane/inquiries')).status,401)
 const publisher=await issue({forms:true,media:true,upkeep:true})
 assert.equal((await publisher.request('/inquiries')).status,403)
 const screen=await (await app.request('/app/publishers',{headers:{Cookie:cookie}})).text()
 assert.match(screen,/inquiries:triage/)
 const request=async scopes=>{
  const body=new URLSearchParams({name:'Inbox',operatorId:grant.operatorId,generation:String(grant.generation),days:'until-revoked'})
  for(const scope of scopes)body.append('scopes',scope)
  const response=await app.request('/app/tokens/create',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:String(body)})
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-disposition'),/attachment/)
  const value=await response.text()
  return (path,input)=>app.request('/api/pane'+(path&&'/'+path),{headers:{Authorization:'Bearer '+value,Origin:origin,'Content-Type':'application/json',Cookie:cookie},...(input?{method:'POST',body:JSON.stringify(input)}:{})})
 }
 const reader=await request(['inquiries:read']),writer=await request(['inquiries:triage'])
 const item=(await (await reader('inquiries')).json()).items[0]
 assert.equal(item.id,id)
 // It reads what it may do, and that its message shows the forms work. Mail is off here.
 const own=await (await reader('')).json()
 assert.deepEqual([own.scopes,own.commands,own.formStatus.state,own.reminders.email,'draft' in own],[['inquiries:read'],['status','inquiries'],'open',false,false])
 assert.doesNotMatch(JSON.stringify(item),/private bytes|marketing_consent|provider_id|reminder_to/)
 for(const path of ['pages','files/'+id+'-file','submissions/export','outcomes','tokens'])assert.equal((await reader(path)).status,403)
 for(const path of ['tokens/create','publishers/create','messages/reply','messages/erase','messages/update','inquiries/triage'])assert.equal((await reader(path,{id})).status,403)
 assert.equal((await writer('inquiries')).status,403)
 const update={id,version:item.version,status:'closed'}
 assert.equal((await writer('inquiries/triage',{...update,status:'replied'})).status,400)
 const race=await Promise.all([writer('inquiries/triage',update),writer('inquiries/triage',update)])
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
 const changes=(await read('activity')).filter(event=>event.action==='inquiry.closed'&&event.subject==='enquiry:'+id)
 assert.equal(changes.length,1)
 assert.ok(changes[0].agent)
 assert.equal((await owner('messages/update',{id,status:'new'})).status,200)
 assert.equal((await writer('inquiries/triage',update)).status,409)
 const current=async()=>(await (await reader('inquiries')).json()).items[0]
 const decide=async(status,reference)=>(await writer('inquiries/triage',{id,version:(await current()).version,status,reference})).status
 assert.deepEqual((await current()).answers,[])
 // Another tool answered: only its message ID ends the owed reply, once.
 for(const reference of [undefined,'','two words','sam@example.test','x'.repeat(201)])assert.equal(await decide('replied',reference),400)
 assert.equal(await decide('booked','msg_1'),400)
 assert.equal(await decide('replied','msg_1'),200)
 assert.equal(await decide('replied','msg_2'),409)
 assert.equal(await decide('spam'),409)
 const answered=await current()
 assert.equal(answered.status,'replied')
 assert.deepEqual(answered.answers.map(({at,...answer})=>answer),[{from:'elsewhere',delivery:'reported',reference:'msg_1'}])
 assert.match(await (await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text(),/Answered in another tool.*msg_1/)
 // Pane's own reply is visible even when mail never confirmed it.
 assert.equal((await owner('messages/update',{id,status:'new'})).status,200)
 const reply=await owner('messages/reply',{id,idempotency:crypto.randomUUID(),subject:'Your enquiry',body:'Synthetic response',confirm:'send-reply'})
 const {status:mail}=await reply.json(),seen=await current()
 assert.deepEqual(seen.answers.map(answer=>[answer.from,answer.delivery]),[['elsewhere','reported'],['Pane',mail]])
 assert.doesNotMatch(JSON.stringify(seen.answers),/Synthetic response/)
 assert.equal((await owner('messages/update',{id,status:'new'})).status,200)
 assert.equal(await decide('spam'),200)
 const held=await (await owner('privacy/find',{email:'synthetic-pane-61@example.test'})).json()
 assert.deepEqual(held.downstream.filter(row=>row.kind==='answer').map(row=>row.receipt),['msg_1'])
 assert.equal((await owner('messages/erase',{id})).status,200)
 assert.doesNotMatch(JSON.stringify(await read('activity')),/msg_1/,'The other tool’s message ID leaves with the person')
 assert.equal((await reader('inquiries')).status,200)
 assert.equal((await (await reader('inquiries')).json()).total,0)
 assert.equal((await writer('inquiries/triage',update)).status,409)
 assert.doesNotMatch(await (await app.request('/site/contact')).text(),/synthetic-pane-61|project.pdf|private bytes|Please repair my chair/)
})

test('delegated inquiry pagination and native totals cover receipts beyond the first hundred',async t=>{
 let instant=Date.parse('2032-03-01T12:00:00Z')
 const {app,call,cookie,submit}=await formFixture({now:()=>instant})
 t.after(()=>app.mf.dispose())
 const ids=[]
 for(let n=0;n<101;n++){
  instant+=60000
  const id=crypto.randomUUID()
  assert.equal((await submit('contact',{name:'Visitor number '+n},undefined,id)).status,303)
  ids.unshift(id)
 }
 const {token}=await (await call('/api/pane/tokens/create',{name:'Reader',scopes:['inquiries:read']},cookie)).json()
 const get=query=>app.request('/api/pane/inquiries?'+query,{headers:{Authorization:'Bearer '+token}})
 const first=await (await get('limit=100')).json()
 assert.equal(first.total,101)
 assert.equal(first.items.length,100)
 const last=await (await get(new URLSearchParams({cursor:first.next}))).json()
 assert.equal(last.next,null)
 assert.deepEqual([...first.items,...last.items].map(item=>item.id),ids)
 assert.equal((await get('limit=101')).status,400)
 const older=await (await app.request('/app/inquiries?offset=100',{headers:{Cookie:cookie}})).text()
 assert.match(older,/Visitor number 0/)
 assert.match(older,/All messages<\/dt><dd>101/)
 assert.doesNotMatch(older,/Visitor number 100/)
 const found=await (await app.request('/app/inquiries?find='+encodeURIComponent('NUMBER 0'),{headers:{Cookie:cookie}})).text()
 assert.match(found,/1 of 101 messages have “NUMBER 0”/);assert.match(found,/Visitor number 0/);assert.doesNotMatch(found,/Visitor number 1<|Older inquiries/)
 // Everybody but the very first has an answer. The one who still waits comes first, for the owner and for the agent.
 await app.db.prepare("UPDATE pane_messages SET status='replied' WHERE id!=?").bind(ids.at(-1)).run()
 assert.match(await (await app.request('/app/inquiries',{headers:{Cookie:cookie}})).text(),/Visitor number 0</)
 const waiting=await (await get('status=new')).json()
 assert.deepEqual([waiting.total,waiting.items.map(item=>item.id)],[1,[ids.at(-1)]])
})

test('delegated form edits preserve consent, placements, private assets and separate upkeep permission',async t=>{
 const {app,issue,owner,read,draft}=await publishingFixture(t)
 const image={src:'data:image/png;base64,'+(await readFile('public/brand/icon-192.png')).toString('base64'),width:192,height:192,alt:'Studio',decorative:false}
 const images=Array.from({length:101},(_,i)=>({id:'photo-'+i,name:'Private portrait '+i,image}))
 const pdf=Buffer.from('%PDF-1.4\nprivate')
 const files=Array.from({length:21},()=>({id:crypto.randomUUID(),name:'Private brochure.pdf',type:'application/pdf',size:pdf.length,data:pdf.toString('base64')}))
 const saved=await owner('library',{base:draft.id,action:'upload',images,files})
 assert.equal(saved.status,200)
 const {id}=await saved.json()
 const place=await owner('library',{action:'place',base:id,kind:'image',id:'photo-0',page:'about'})
 assert.equal(place.status,200)
 assert.equal((await owner('publish',{revision:(await place.json()).id})).status,200)
 const forms=await issue({forms:true,policy:'autonomous'}),media=await issue({media:true})
 const copy=await (await forms.request('/pages')).json()
 const library=await (await media.request('/library')).json()
 assert.deepEqual(library.assets.map(asset=>asset.id),['photo-0'])
 assert.equal((await app.request(library.assets[0].path)).status,200)
 assert.equal((await forms.request('/library')).status,403)
 const original=copy.site.forms[0]
 assert.doesNotMatch(JSON.stringify(await (await media.request('/pages')).json()),/Private portrait|Private brochure|marketing|image\/png/)
 const edit=site=>forms.request('/prepare',{version:copy.version,site})
 assert.equal((await edit({pages:[{slug:'home',search:{title:'Other'}}]})).status,400)
 assert.equal((await edit({pages:[{slug:'home',formId:original.id}]})).status,403)
 const pages=[{slug:'contact',formId:original.id}]
 for(const field of ['email_marketing','consent','file']){
  const changed=structuredClone(original)
  changed.fields.find(item=>item.key===field).label='Altered'
  assert.equal((await edit({pages,forms:[changed]})).status,403)
 }
 const sections=[{id:'gallery',backgroundImage:{asset:'photo-0'},blocks:[{id:'title',kind:'text',text:'Intro'}]}]
 assert.equal((await media.request('/prepare',{version:copy.version,site:{pages:[{slug:'home',body:'Intro',sections}]}})).status,403)
 const prepared=await edit({pages,forms:[{...original,submit:'Ask the studio'}]})
 assert.equal(prepared.status,200)
 const ready=await prepared.json()
 assert.equal((await forms.request('/publish',{revision:ready.id,version:ready.version})).status,200)
 assert.match(await (await app.request('/site/contact')).text(),/Ask the studio/)
 assert.equal((await app.request('/site/files/'+files[0].id)).status,404)
 assert.equal((await read('')).live.site.media.length,101)
 const current=await (await media.request('/pages')).json()
 const about=current.site.pages.find(page=>page.slug==='about')
 const reuse=()=>media.request('/prepare',{version:current.version,site:{pages:[{...about,slug:'home'}]}})
 const item=about.sections.at(-1).blocks[0].gallery.items[0]
 item.asset='photo-1'
 assert.equal((await reuse()).status,403)
 item.asset='photo-0'
 assert.equal((await reuse()).status,200)
})

test('publishing says what is wrong with the caller’s own input and keeps its own faults to itself',async t=>{
 const {issue,app,owner}=await publishingFixture(t)
 const agent=await issue({media:true,upkeep:true,pages:true,schedule:true,policy:'autonomous'})
 const answer=async(status,response,...words)=>{
  const {error}=await (await response).json()
  assert.equal((await response).status,status,error)
  for(const word of words)assert.ok(error.includes(word),error+'\nwanted: '+word)
 }
 const raw=body=>app.request('/api/pane/prepare',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+agent.token,'Content-Type':'application/json'},body})
 await answer(400,raw('{"version":1,'),'not valid JSON')
 await answer(400,raw(''),'body is empty')
 await answer(400,raw('[]'),'must be a JSON object')
 const {version}=await agent.status(),edit=(...pages)=>agent.request('/prepare',{version,site:{pages}})
 await answer(400,agent.request('/prepare',{version}),'site is missing')
 await answer(400,edit({slug:'home',title:'Home'},{slug:'about',sections:'text'}),'Page "about" (pages[1])','sections')
 await answer(400,edit({slug:'home',title:'Home'},{slug:'hours',business:{hours:[]}}),'Page "hours" (pages[1])','Opening hours need seven days','business.phone is missing')
 await answer(400,edit({slug:'about',links:[{label:'Ask',url:'contact'}]}),'Page "about" (pages[0])','/site paths')
 await answer(400,edit({slug:'about'},{slug:'about'}),'Page "about" (pages[1]) is in the list twice')
 await answer(400,agent.request('/publish',{version,revision:5}),'exact revision')
 await answer(400,owner('publishers/create',{name:'A',policy:'review',generation:0,operatorId:'x',postBlog:'My Blog'}),'postBlog must be the id of a live blog')
 // A picture without a description stops publication at once and at a set time, and both say so.
 const image={src:'data:image/png;base64,'+(await readFile('public/brand/icon-192.png')).toString('base64'),width:192,height:192,alt:'',decorative:false}
 const saved=await (await edit({slug:'about',body:'Intro',sections:[{id:'work',blocks:[{id:'intro',kind:'text',text:'Intro'},{id:'sign',kind:'image',text:'',image,row:2}]}]})).json()
 assert.ok(saved.id,saved.error)
 const ready={version:saved.version,revision:saved.id}
 await answer(400,agent.request('/publish',ready),'about: ')
 await answer(409,agent.request('/schedules',{...ready,at:new Date(Date.now()+3600000).toISOString()}),'about: ')
 // A button leads somewhere, so pictures alone do not allow one.
 const pictures=await issue({media:true}),button={id:'ask',kind:'button',text:'Ask us',link:{href:'/site/contact'}}
 await answer(403,pictures.request('/prepare',{version:(await pictures.status()).version,site:{pages:[{slug:'home',sections:[{id:'main',blocks:[button]}]}]}}),'permission for page links')
 // What the website counts is a permission of its own, for a token as for a company's agent.
 const goals=[{name:'Asked us',type:'form',page:'contact'}],current=(await agent.status()).version
 await answer(400,agent.request('/prepare',{version:current,site:{goals}}),'goals')
 const counting=await issue({measure:true})
 const measured=await (await counting.request('/prepare',{version:(await counting.status()).version,site:{goals}})).json()
 assert.ok(measured.id,measured.error)
 assert.deepEqual((await (await counting.request('/pages')).json()).site.goals.map(goal=>goal.name),['Asked us'])
 // A fault that is Pane's own shows no table, column or code.
 const inside=async(status,path)=>{
  const response=await agent.request(path),{error}=await response.json()
  assert.equal(response.status,status,error);assert.doesNotMatch(error,/pane_|D1|SQL|no such|JSON|position/);assert.match(error,/status/)
 }
 const {sql:dates}=await app.db.prepare("SELECT sql FROM sqlite_master WHERE type='view' AND name='pane_site_dates'").first()
 await app.db.prepare('DROP VIEW pane_site_dates').run()
 await inside(409,'/schedules')
 await app.db.prepare(dates).run()
 await app.db.prepare("INSERT INTO pane_revisions(id,site,hash,actor,created_at) SELECT 'synthetic-broken','{',hash,actor,'2098-01-01T00:00:00.000Z' FROM pane_revisions LIMIT 1").run()
 await inside(500,'/pages')
})

test('a refused form edit names the form, the field and the rule, and the helper’s own example is accepted',async t=>{
 const {issue,app}=await publishingFixture(t)
 const agent=await issue({forms:true,pages:true,policy:'autonomous'}),copy=await (await agent.request('/pages')).json()
 const edit=site=>agent.request('/prepare',{version:copy.version,site})
 const kept=copy.site.forms[0],quote={id:'quote',name:'Quote',submit:'Ask',confirmation:'Thanks.',fields:[{key:'email',type:'email',label:'Email',required:true}]}
 const about=[{slug:'about',formId:'quote'}],refused=async(status,site,...words)=>{
  const response=await edit(site),{error}=await response.json()
  assert.equal(response.status,status,error)
  for(const word of words)assert.ok(error.includes(word),error+'\nwanted: '+word)
 }
 for(const forms of [null,{},'quote'])await refused(400,{pages:about,forms},'forms must be a list')
 await refused(400,{pages:about,forms:[null]},'Form forms[0]: must be an object')
 await refused(400,{pages:about,forms:[quote,quote]},'Form "quote" (forms[1]): id is already used by forms[0]')
 await refused(400,{pages:about,forms:[{...quote,fields:[...quote.fields,...Array.from({length:12},()=>({key:'website'}))]}]},'key is reserved','And ')
 // The page keeps a form the owner manages, so each new form goes elsewhere.
 await refused(403,{pages:[{slug:'home',title:'Home'}],forms:[quote]},'Form "quote" (forms[0]): it is on no public page','formId "quote"')
 await refused(403,{pages:about,forms:[quote]},'Page "about": the owner manages the form here')
 await refused(400,{pages:[{slug:'home',formId:'missing'}]},'Page "home" (pages[0]): formId names no form')
 const home=[{slug:'home',formId:'quote'}]
 await refused(403,{pages:home,forms:[{...quote,redirect:'/site/about'}]},'Form "quote" (forms[0]): redirect is set')
 await refused(403,{pages:home,forms:[{...quote,fields:[...quote.fields,{key:'plan',type:'file',label:'Plan'}]}]},'field "plan" (fields[1]): type file is added and changed by the owner only')
 await refused(403,{pages:home,forms:[{...quote,fields:[{key:'name',type:'text',label:'Name'}]}]},'no field asks for an email address')
 await refused(403,{pages:[{slug:'home',title:'Home'}],forms:[{...kept,fields:kept.fields.filter(field=>field.key!=='consent')}]},'Form "'+kept.id+'"','the owner manages part of this form')
 const spring={slug:'spring',title:'Spring',body:'New.'}
 await refused(403,{pages:[{...spring,formId:kept.id}]},'Page "spring": the owner decides where this form goes')
 const {execFile}=await import('node:child_process'),{promisify}=await import('node:util')
 const {stdout}=await promisify(execFile)(process.execPath,['scripts/pane.mjs','--forms'])
 const example=JSON.parse(stdout.slice(stdout.indexOf('{'),stdout.indexOf('\n}')+2)),saved=await edit({...example,pages:[{slug:'home',formId:example.pages[0].formId},{...spring,formId:example.pages[0].formId}]}),ready=await saved.json()
 assert.equal(saved.status,200,ready.error)
 assert.equal((await agent.request('/publish',{revision:ready.id,version:ready.version})).status,200)
 for(const path of ['/site','/site/spring'])assert.match(await (await app.request(path)).text(),/What do you need\?/)
})

test('delegated inbox grants expire independently and refuse stale or ambiguous authority',async t=>{
 let now=Date.parse('2032-03-01T12:00:00Z')
 const {app,cookie,call}=await formFixture({now:()=>now})
 t.after(()=>app.mf.dispose())
 const controls=async()=> (await app.request('/api/pane/publishers',{headers:{Cookie:cookie}})).json()
 const create=options=>call('/api/pane/tokens/create',{name:'Intake',scopes:['inquiries:read'],...options},cookie)
 for(const options of [{policy:'review'},{scopes:['draft:write','inquiries:read']},{scopes:['site:forms']},{days:0}])
  assert.equal((await create(options)).status,400)
 const generation=(await controls()).generation
 for(const verb of ['stop','resume'])assert.equal((await call('/api/pane/publishers/'+verb,{generation:(await controls()).generation},cookie)).status,200)
 assert.equal((await create({generation})).status,400)
 const short=await (await create({days:1})).json()
 const ongoing=await (await create({days:'until-revoked'})).json()
 const read=grant=>app.request('/api/pane/inquiries',{headers:{Authorization:'Bearer '+grant.token}})
 assert.equal((await read(short)).status,200)
 const events=await (await app.request('/api/pane/activity',{headers:{Cookie:cookie}})).json()
 const event=events.find(row=>row.subject===['token',short.id].join(':')&&row.action==='token.create')
 assert.equal(JSON.parse(event.details).expiresAt,short.expiresAt)
 assert.ok(events.some(row=>row.agent===short.id&&row.subject==='api:inquiries'&&JSON.parse(row.details).classes.includes('sensitive')))
 now=short.expiresAt
 assert.equal((await read(short)).status,401)
 assert.equal((await read(ongoing)).status,200)
})

const scheduleTime=minutes=>new Date(Date.now()+minutes*60000).toISOString()
const dispatchSchedule=async(app,at)=>(await(await app.mf.getWorker()).scheduled({scheduledTime:new Date(at),cron:'* * * * *'})).outcome
const planState=async(agent,id)=>(await(await agent.request('/schedules?id='+id)).json()).schedules[0]

test('publisher schedules isolate grants and require fresh review after denial or replacement',async t=>{
 const {app,issue,owner,cookie,draft}=await publishingFixture(t)
 const agent=await issue({schedule:true}),other=await issue({schedule:true}),legacy=await issue()
 const edit=await agent.prepare('Earlier revision'),at=scheduleTime(5)
 assert.equal((await app.request('/api/pane/schedules')).status,401)
 assert.equal((await legacy.request('/schedules')).status,403)
 assert.equal((await legacy.request('/schedules',{...await legacy.prepare('Legacy copy'),at})).status,403)
 const fresh=await agent.prepare('Review this exact copy'),input={...fresh,at}
 for(const invalid of [{at:'2030-02-30T10:00:00Z'},{at:scheduleTime(-1)},{at:at.slice(0,16)},{actor:'owner'},{approve:true}]){
  assert.equal((await agent.request('/schedules',{...input,...invalid})).status,400)
 }
 assert.equal((await agent.request('/schedules',{...edit,at})).status,409)
 const hold=await(await agent.request('/schedules',input)).json()
 assert.equal(hold.state,'pending')
 assert.equal((await(await agent.request('/schedules',input)).json()).id,hold.id)
 assert.equal((await agent.request('/schedules',{...input,at:scheduleTime(6)})).status,409)
 assert.equal((await other.request('/schedules?id='+hold.id)).status,404)
 assert.equal((await other.request('/schedules/cancel',{id:hold.id})).status,409)
 assert.equal((await agent.request('/publish',fresh)).status,409)
 const decision={id:hold.id,revision:fresh.revision,at}
 assert.equal((await agent.request('/publishers/schedule-approve',decision,{Cookie:cookie})).status,403)
 assert.equal((await owner('publishers/schedule-approve',{...decision,at:scheduleTime(7)})).status,409)
 const screen=await(await app.request('/app/publishers',{headers:{Cookie:cookie}})).text()
 assert.ok(screen.includes('Approve schedule')&&screen.includes(at)&&screen.includes('/preview/'+fresh.revision))
 assert.equal((await owner('publishers/schedule-deny',decision)).status,200)
 assert.equal((await agent.request('/schedules',{...input,replace:hold.id,at:scheduleTime(6)})).status,409)
 assert.equal((await agent.request('/publish',fresh)).status,409)
 assert.equal((await planState(agent,hold.id)).state,'denied')
 const immediate=await agent.prepare('Immediate review')
 const pending=await(await agent.request('/publish',immediate)).json()
 assert.equal((await owner('publishers/deny',{id:pending.request,revision:immediate.revision})).status,200)
 assert.equal((await agent.request('/schedules',{...immediate,at})).status,409)
 const cancelled=await(await agent.request('/schedules',{...await agent.prepare('Owner cancellation'),at})).json()
 const {id,revision}=cancelled
 assert.equal((await owner('publishers/schedule-cancel',{id,revision,at})).status,200)
 assert.equal((await planState(agent,id)).state,'cancelled')
 const missed=await(await agent.request('/schedules',{...await agent.prepare('Still pending'),at})).json()
 assert.equal(await dispatchSchedule(app,at),'ok')
 assert.equal((await planState(agent,missed.id)).state,'missed')
 assert.equal((await agent.status()).live.id,draft.id)
})

test('publisher schedules cannot survive changes to copy, scope, expiry, grant or live approval',async t=>{
 const {app,issue,owner,draft,read}=await publishingFixture(t)
 const grant={schedule:true,policy:'autonomous',days:'until-revoked',upkeep:true}
 const schedule=async(agent,at)=> (await(await agent.request('/schedules',{...await agent.prepare('Unreleased'),at})).json())
 const agent=await issue(grant)
 const stale=await schedule(agent,scheduleTime(1))
 const narrow=await schedule(agent,scheduleTime(2))
 assert.equal((await planState(agent,stale.id)).state,'stale')
 await app.db.prepare('UPDATE pane_api_tokens SET scopes=? WHERE id=?').bind('["site:publish","site:schedule"]',agent.id).run()
 assert.equal((await planState(agent,narrow.id)).state,'cancelled')
 const revoked=await schedule(agent,scheduleTime(3))
 assert.equal((await owner('publishers/revoke',{id:agent.id})).status,200)
 assert.equal((await agent.request('/schedules')).status,401)
 assert.equal(await dispatchSchedule(app,revoked.at),'ok')
 const short=await issue({...grant,days:1})
 const edit=await short.prepare('Past grant')
 assert.equal((await short.request('/schedules',{...edit,at:scheduleTime(1441)})).status,403)
 const expiring=await schedule(short,scheduleTime(1439))
 assert.equal(await dispatchSchedule(app,scheduleTime(1441)),'ok')
 assert.equal((await planState(short,expiring.id)).state,'refused')
 const ongoing=await issue(grant)
 const late=await schedule(ongoing,scheduleTime(1450))
 assert.equal(await dispatchSchedule(app,scheduleTime(1466)),'ok')
 assert.equal((await planState(ongoing,late.id)).state,'missed')
 const withdrawn=await schedule(ongoing,scheduleTime(1470))
 assert.equal((await owner('publication-revoke',{revision:draft.id,confirm:'revoke-publication'})).status,200)
 assert.equal(await dispatchSchedule(app,withdrawn.at),'ok')
 assert.equal((await planState(ongoing,withdrawn.id)).state,'stale')
 assert.equal((await read()).approvals.length,1)
 assert.equal((await ongoing.status()).live,null)
 const offline=await(await app.request('/site')).text()
 assert.match(offline,/This website is getting ready/)
 assert.doesNotMatch(offline,/Unreleased/)
})

test('publisher schedules retry interrupted commits without duplicate approval or early delivery',async t=>{
 const {app,issue,read,draft}=await publishingFixture(t)
 const agent=await issue({schedule:true,policy:'autonomous'})
 const input={...await agent.prepare('Exactly once'),at:scheduleTime(5)}
 const plan=await(await agent.request('/schedules',input)).json()
 assert.equal(await dispatchSchedule(app,scheduleTime(4)),'ok')
 assert.equal((await agent.status()).live.id,draft.id)
 await app.db.prepare("CREATE TRIGGER synthetic_interruption BEFORE INSERT ON pane_approvals BEGIN SELECT RAISE(ABORT,'storage interrupted'); END").run()
 try{
  assert.equal(await dispatchSchedule(app,input.at),'exception')
  assert.match((await planState(agent,plan.id)).reason,/Retrying/)
  assert.equal((await agent.status()).live.id,draft.id)
 }finally{await app.db.prepare('DROP TRIGGER synthetic_interruption').run()}
 assert.deepEqual(await Promise.all([dispatchSchedule(app,scheduleTime(6)),dispatchSchedule(app,scheduleTime(6))]),['ok','ok'])
 assert.equal((await planState(agent,plan.id)).state,'published')
 assert.equal((await read()).approvals.filter(row=>row.revision===input.revision).length,1)
 assert.equal((await read('activity')).filter(row=>row.agent===agent.id&&row.action==='publish').length,1)
})

test('publisher schedules attribute effects to the editor and cannot outlive role or sponsor',async t=>{
 const {app,issue,owner,grant,read}=await publishingFixture(t)
 const operatorId=crypto.randomUUID()
 await app.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,?,?,'member','active',1,?)")
  .bind(operatorId,'writer@example.test','Synthetic editor',Date.now()).run()
 const assign=async roles=>assert.equal((await owner('roles/set',{operatorId,roles})).status,200)
 await assign(['editor'])
 const plan=async(minute,policy)=>{
  const agent=await issue({schedule:true,operatorId,policy})
  const input={...await agent.prepare('Edition '+minute),at:scheduleTime(minute)}
  const {id}=await(await agent.request('/schedules',input)).json()
  assert.ok(id)
  if(policy==='review')assert.equal((await owner('publishers/schedule-approve',{id,revision:input.revision,at:input.at})).status,200)
  return {...input,agent,id}
 }
 const approved=await plan(1,'review')
 assert.equal(await dispatchSchedule(app,approved.at),'ok')
 const events=(await read('activity')).filter(event=>event.agent===approved.agent.id)
 assert.equal(events.find(event=>event.action==='schedule.scheduled').actor,'Forms owner')
 assert.equal(events.find(event=>event.action==='publish').actor,'Synthetic editor')
 const removed=await plan(2,'review')
 await assign([]);await assign(['editor'])
 assert.equal(await dispatchSchedule(app,removed.at),'ok')
 assert.equal((await removed.agent.request('/schedules')).status,401)
 const lost=await plan(3,'autonomous')
 await app.db.prepare('UPDATE oa_operators SET version=version+1 WHERE id=?').bind(grant.operatorId).run()
 assert.equal(await dispatchSchedule(app,lost.at),'ok')
 assert.equal((await lost.agent.request('/schedules')).status,401)
 assert.equal((await app.db.prepare('SELECT live FROM pane_state').first()).live,approved.revision)
 assert.match(await(await app.request('/site')).text(),/Edition 1/)
})

test('a planned publication keeps its time while other pages change, and falls when its own page does',async t=>{
 const {app,issue,owner,read}=await publishingFixture(t)
 const agent=await issue({schedule:true}),at=scheduleTime(5)
 const plan=async(title,at)=>{
  const input={...await agent.prepare(title),at},made=await(await agent.request('/schedules',input)).json();assert.equal(made.state,'pending')
  assert.equal((await owner('publishers/schedule-approve',{id:made.id,revision:input.revision,at})).status,200)
  return {...input,id:made.id}
 }
 const save=async change=>{const {draft}=await read(),response=await owner('prepare',{base:draft.id,site:{...draft.site,pages:draft.site.pages.map(change)}});assert.equal(response.status,200);return response.json()}
 const page=(site,slug)=>site.pages.find(page=>page.slug===slug)
 const kept=await plan('Spring hours',at)
 // The owner publishes another page and saves one more privately.
 const about=await save(old=>old.slug==='about'?{...old,title:'About the workshop'}:old)
 assert.equal((await planState(agent,kept.id)).state,'scheduled','Another saved page')
 const own={base:about.id,page:page(about.site,'about').id??'about'},review=await(await owner('page-request-review',own)).json()
 assert.equal((await owner('page-publish',{...own,request:review.id})).status,200)
 assert.equal((await planState(agent,kept.id)).state,'scheduled','Another published page')
 assert.notEqual(page((await read()).live.site,'home').title,'Spring hours')
 await save(old=>old.slug==='services'?{...old,title:'Unfinished services'}:old)
 assert.equal(await dispatchSchedule(app,at),'ok')
 const done=await planState(agent,kept.id),after=await read()
 assert.equal(done.state,'published');assert.equal(done.resultRevision,after.live.id);assert.notEqual(done.resultRevision,kept.revision)
 assert.equal(page(after.live.site,'home').title,'Spring hours')
 assert.equal(page(after.live.site,'about').title,'About the workshop','What was published meanwhile stays')
 assert.notEqual(page(after.live.site,'services').title,'Unfinished services','Nothing goes public without a yes')
 assert.equal(page(after.draft.site,'services').title,'Unfinished services','Unfinished work stays the draft')
 assert.equal(page(after.draft.site,'home').title,'Spring hours')
 assert.equal((await owner('publish',{revision:after.draft.id})).status,200)
 // Its own page: other words in the draft, and other words on the website.
 const edited=await plan('Summer hours',scheduleTime(20))
 await save(old=>old.slug==='home'?{...old,title:'Somebody else’s words'}:old)
 assert.equal((await planState(agent,edited.id)).state,'stale')
 assert.equal((await owner('publish',{revision:(await read()).draft.id})).status,200)
 const overtaken=await plan('Autumn hours',scheduleTime(30))
 assert.equal((await owner('rollback',{revision:after.live.id})).status,200)
 assert.equal((await planState(agent,overtaken.id)).state,'stale')
 const live=(await read()).live.id
 assert.equal(await dispatchSchedule(app,scheduleTime(31)),'ok');assert.equal((await read()).live.id,live)
 // Stop ends every plan, whatever it touches.
 const stopped=await plan('Winter hours',scheduleTime(60)),{generation}=await read('publishers')
 assert.equal((await owner('publishers/stop',{generation})).status,200)
 assert.equal((await app.db.prepare('SELECT state FROM pane_publisher_schedules WHERE id=?').bind(stopped.id).first()).state,'cancelled')
})

test('publisher dates bind both targets and fail closed on human priority, grant loss and sponsor withdrawal',async t=>{
 const {app,cookie,owner,read,issue,grant,draft}=await publishingFixture(t)
 const save=async(path,fields)=>{
  const response=await owner(path,{...fields,base:(await read()).draft.id})
  assert.equal(response.status,200,path)
  return response.json()
 }
 await save('collections/schema',{id:'offers',prefix:'offers',title:'Offers',fields:[{id:'name',label:'Name',type:'text'}]})
 const initial=(await read()).draft.id
 assert.equal((await owner('publish',{revision:initial})).status,200)
 const writeItem=title=>save('collections/items/save',{id:'desk',collection:'offers',slug:'desk',title,values:{name:title}})
 await writeItem('Desk')
 const saved=await save('posts/save',{blog:'news',byline:'Workshop',authorSlug:'team',content:{slug:'story',title:'Story',body:'Private story'}})
 const id=saved.posts.at(-1).id,targets=['post:'+id,'item:offers:desk']
 const editor=crypto.randomUUID()
 await app.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,version,created_at) VALUES(?,?,?,'member','active',1,?)")
  .bind(editor,'editor@example.test','Dates editor',Date.now()).run()
 const assign=async roles=>assert.equal((await owner('roles/set',{operatorId:editor,roles})).status,200)
 await assign(['editor'])
 const options={schedule:true,dates:targets,operatorId:editor,policy:'autonomous'}
 const agent=await issue(options)
 assert.equal((await app.request('/api/pane/dates')).status,401)
 assert.equal((await agent.request('/date-copy?target='+targets[0])).status,409,'Unsubmitted post stays private')
 await save('posts/submit',{id})
 for(const dates of [['*'],['post:st*'],['item:offers'],[],true])
  assert.equal((await owner('publishers/create',{...grant,schedule:true,dates})).status,400)
 const input=async(agent,target,at)=>{
  const response=await agent.request('/date-copy?target='+target)
  assert.equal(response.status,200)
  const {revision,hash,version,copy}=await response.json()
  assert.equal(copy.author,undefined)
  assert.equal(copy.posts,undefined)
  return {revision,hash,version,target,at}
 }
 const plan=async(agent,target,at)=>{
  const response=await agent.request('/dates',await input(agent,target,at))
  assert.equal(response.status,200,response.ok?target:target+' '+await response.clone().text())
  return response.json()
 }
 const state=async plan=>(await app.db.prepare('SELECT state FROM pane_publisher_dates WHERE id=?').bind(plan.id).first()).state
 const at=scheduleTime(5)
 const competitor=await issue({...options,dates:['post:*','item:offers:*']})
 assert.equal((await competitor.request('/date-copy?target=item:other:desk')).status,403)
 assert.equal((await agent.request('/date-copy?target=item:offers:other')).status,403)
 for(const target of targets){
  const request=await input(agent,target,at)
  const writers=[agent,competitor]
  const attempts=await Promise.all(writers.map(writer=>writer.request('/dates',request)))
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
  const index=attempts.findIndex(r=>r.ok)
  const winner=await attempts[index].json()
  const open=(await read('publishers')).dates.filter(d=>d.target===target)
  assert.deepEqual(open.map(d=>d.id),[winner.id])
  assert.equal((await writers[index].request('/dates/cancel',{id:winner.id})).status,200)
 }
 await writeItem('After contention')
 for(const target of targets){
  const request=await input(agent,target,at)
  for(const [change,status] of [[{hash:'wrong'},409],[{revision:draft.id},409],[{target:'post:*'},403],[{approve:true},400],[{at:'2030-02-30T10:00:00Z'},400]])
   assert.equal((await agent.request('/dates',{...request,...change})).status,status)
  assert.equal((await agent.request('/publishers/date-approve',request,{Cookie:cookie})).status,403)
  const held=await plan(agent,target,at)
  const post=target===targets[0]
  const path=post?'posts/schedule':'collections/items/schedule'
  const fields=post?{id,occurrence:at.slice(0,16)}:{id:'desk',collection:'offers',start:at.slice(0,16)}
  await save(path,{...fields,timeZone:'UTC'})
  assert.equal(await state(held),'cancelled')
  await save(path,{...fields,cancel:'yes'})
  assert.equal(await state(held),'cancelled')
 }
 await writeItem('Before expiry')
 const short=await issue({...options,days:1})
 for(const target of targets)assert.equal((await short.request('/dates',await input(short,target,scheduleTime(1441)))).status,403)
 const both=agent=>Promise.all(targets.map(target=>plan(agent,target,at)))
 await writeItem('Before another change')
 const apart=await both(agent),{draft:opened}=await read()
 assert.equal((await owner('prepare',{base:opened.id,site:{...opened.site,description:'Another sentence about the company.'}})).status,200)
 assert.deepEqual([await state(apart[0]),await state(apart[1])],['scheduled','scheduled'],'Another change leaves both dates alone')
 await writeItem('Before removal')
 assert.deepEqual([await state(apart[0]),await state(apart[1])],['scheduled','stale'],'Only the date of what changed falls')
 assert.equal((await agent.request('/dates/cancel',{id:apart[0].id})).status,200)
 const removed=await both(agent)
 const firstPage=await agent.request('/dates?state=open&limit=1')
 assert.equal(firstPage.headers.get('cache-control'),'no-store')
 const {dates,next}=await firstPage.json()
 assert.ok(next)
 const last=await (await agent.request('/dates?state=open&limit=1&cursor='+next)).json()
 assert.equal(last.next,null)
 assert.deepEqual([...dates,...last.dates].sort((a,b)=>a.id.localeCompare(b.id)),[...removed].sort((a,b)=>a.id.localeCompare(b.id)))
 const changed=next.slice(0,-1)+(next.endsWith('a')?'b':'a')
 for(const query of ['limit=0','limit=101','limit=1.5','limit=1e1','limit=','limit=01','limit=1&limit=1','state=unknown',
  'state=open&state=pending','target=post:*','target=','offset=1','id=','id=x&id=x','id=x&limit=1','cursor=',
  'cursor='+next,'state=missed&cursor='+next,'state=open&cursor='+changed,'state=open&target='+targets[0]+'&cursor='+next])
  assert.equal((await agent.request('/dates?'+query)).status,400,query)
 assert.equal((await competitor.request('/dates?state=open&cursor='+next)).status,400)
 await assign([])
 await assign(['editor'])
 assert.equal((await agent.request('/dates')).status,401)
 assert.equal((await agent.request('/dates?state=open&cursor='+next)).status,401)
 await writeItem('Before revocation')
 const revocable=await issue(options),revoked=await both(revocable)
 assert.equal((await owner('publishers/revoke',{id:revocable.id})).status,200)
 await writeItem('Before owner change')
 const ongoing=await issue({...options,days:'until-revoked'}),pending=await both(ongoing)
 await app.db.prepare('UPDATE oa_operators SET version=version+1 WHERE id=?').bind(grant.operatorId).run()
 assert.equal((await ongoing.request('/dates')).status,401)
 assert.equal(await dispatchSchedule(app,at),'ok')
 for(const hold of [...removed,...revoked,...pending])assert.equal(await state(hold),'cancelled')
 assert.equal((await app.db.prepare('SELECT live FROM pane_state').first()).live,initial)
})
