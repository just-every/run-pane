import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {ownKeys} from '../../src/pane/agent-door/own-keys.ts'
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs'
import {runtime,settings} from '../runtime.mjs'

const origin='https://harrowlane.example.test'
export const ok=result=>{assert.ok(!result.isError&&!result.pending,JSON.stringify(result));return result}

/** An agent that knows an address and a key, and nothing else. */
export function keyAgent(app,key,base=origin){
 let id=0,step=0
 const rpc=async(method,params={})=>{
  const response=await app.request(base+'/mcp',{method:'POST',headers:{accept:'application/json, text/event-stream','content-type':'application/json','mcp-protocol-version':'2025-06-18',...(key?{authorization:'Bearer '+key}:{})},
   body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})}),body=await response.json().catch(()=>({}))
  return {status:response.status,...body}
 }
 const call=async(name,args={})=>{
  const {status,error,result}=await rpc('tools/call',{name,arguments:args})
  if(!result)return {isError:true,status,error:error?.data?.code??error?.message}
  const problem=result._meta?.['com.runeditrun/error'],approval=result._meta?.['com.runeditrun/approval']??problem?.approval
  if(approval)return {pending:approval.id}
  return result.isError?{isError:true,error:problem?.code,result}:result.structuredContent
 }
 const names=async()=>((await rpc('tools/list')).result?.tools??[]).map(tool=>tool.name).sort()
 return Object.assign(call,{rpc,names,act:(name,args)=>call(name,{...args,idempotency_key:'step-'+ ++step})})
}

/** A Pane that never heard of a Business and has no mail: its owner opened it with the setup link. */
export async function ownerAlone(t,options={}){
 const app=await runtime({isolatedLive:true,...options,bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'none',MAIL_FROM:'',...options.bindings}})
 t.after(()=>app.mf.dispose())
 const request=(path,init={})=>app.request(new URL(path,origin).href,{...init,headers:{origin,...Object.fromEntries(new Headers(init.headers))}})
 const signed=await request('/auth/bootstrap',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Dana Whitlock'})})
 const cookie=signed.headers.get('set-cookie').split(';')[0]
 const send=(path,body,method=body?'POST':'GET')=>request(path,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
 const owner=async(...args)=>{const response=await send(...args),text=await response.text();assert.ok(response.ok,args[0]+' '+response.status+' '+text);return JSON.parse(text)}
 const page=async path=>(await request(path,{headers:{Cookie:cookie}})).text()
 const makeKey=async(name,access,days=30)=>{const {key}=await owner('/agents/api/keys',{name,access,days});return {...key,agent:keyAgent(app,key.token),stop:()=>owner('/agents/api/agents/'+encodeURIComponent(key.agent)+'/revoke',{})}}
 const answer=async(id,choice='approve')=>{const {approval:{revision,summary_sha256}}=await owner('/agents/api/approvals/'+id);return (await owner('/agents/api/approvals/'+id+'/'+choice,{revision,summary_sha256})).approval}
 return {...app,request,cookie,send,owner,page,makeKey,answer}
}

const pages=[{slug:'home',title:'Clear windows',body:'We clean windows.'},{slug:'contact',title:'Contact us',body:'Write to us.'}]

export async function ownAgent(t){
 const a=await ownerAlone(t)
 // Where the owner looks for how to connect an agent.
 assert.match(await a.page('/app/sites'),/href="\/agents\/keys">Let your own agent in</)
 assert.match(await a.page('/app/publishers'),/href="\/agents\/keys">Let your own agent in</)
 assert.match(await a.page('/agents'),/href="\/agents\/keys"/)
 assert.match(await a.page('/agents/keys'),/Make a key/)
 const look=await a.makeKey('Reader','look'),work=await a.makeKey('Webmaster','work')
 assert.doesNotMatch(await a.page('/agents/keys'),/rerk_/,'A key is shown once')

 // Looking reads everything there is to read and never sees a tool that writes.
 const listed=(await look.agent.rpc('tools/list')).result.tools
 assert.ok(listed.length>10&&listed.every(tool=>tool.annotations.readOnlyHint===true),JSON.stringify(listed.map(tool=>tool.name)))
 const {version}=ok(await look.agent('pane.site.pages'))
 const draft={version,site:{name:'Harrow Lane',description:'Window cleaning.',pages}}
 const refused=await look.agent.act('pane.site.prepare',draft)
 assert.ok(refused.isError,'Look is refused on a write')
 // Both refusals send the agent to its owner and the keys page, not only to a Business this owner never had.
 const wrongKey=keyAgent(a,'rerk_'+'0'.repeat(64)),why=async agent=>JSON.stringify(await agent.rpc('tools/call',{name:'pane.site.prepare',arguments:{...draft,idempotency_key:'why'}}))
 assert.match(await why(look.agent),/insufficient_scope[\s\S]*Look and work key from https:\/\/harrowlane\.example\.test\/agents\/keys/)
 assert.match(await why(wrongKey),/unauthenticated[\s\S]*new one from https:\/\/harrowlane\.example\.test\/agents\/keys/)
 assert.equal((await a.db.prepare('SELECT COUNT(*) AS n FROM pane_revisions').first()).n,0)

 // Working publishes, unless the owner wants to say yes to that.
 // A page tried out in the first draft leaves it again, before anything is public.
 const tried=ok(await work.agent.act('pane.site.prepare',{...draft,site:{...draft.site,pages:[...pages,{slug:'trial',title:'Trial',body:'Only a test.'}]}}))
 const first=ok(await work.agent.act('pane.site.prepare_pages',{version:tried.version,site:{leaveOut:['trial'],timeZone:'Europe/Berlin'}}))
 const read=ok(await work.agent('pane.site.pages'))
 assert.deepEqual([read.timeZone,read.site.pages.map(page=>page.slug)],['Europe/Berlin',['home','contact']])
 // Once it is known, planned banners and the reply window follow it, so an agent moves no clock.
 assert.match(JSON.stringify(await work.agent.act('pane.site.prepare_pages',{version:first.version,site:{timeZone:'Europe/Lisbon'}})),/time zone is Europe\/Berlin, and only a person changes it/)
 assert.equal(ok(await work.agent.act('pane.site.publish',{version:first.version,revision:first.id})).state,'live')
 const {document}=await a.owner('/agents/api/policy')
 await a.owner('/agents/api/policy',{document:{...document,rules:[{id:'public',class:'live',do:'approval',approver:['role:owner'],wait:'P30D'},...document.rules]}},'PUT')
 const next=ok(await work.agent.act('pane.site.prepare',{version:ok(await work.agent('pane.site.pages')).version,site:{pages:[{slug:'home',title:'Clear windows in spring'}]}}))
 const publish={version:next.version,revision:next.id,idempotency_key:'spring'},asked=await work.agent('pane.site.publish',publish)
 assert.ok(asked.pending,JSON.stringify(asked))
 assert.doesNotMatch(await (await a.request('/site')).text(),/in spring/)
 // The owner sees it beside the key, and an agent that lost this answer finds it.
 assert.match(await a.page('/agents/keys'),new RegExp('/agents/approvals/'+asked.pending))
 assert.deepEqual(ok(await work.agent('pane.site.status')).waiting.map(item=>item.arguments),[publish])
 assert.equal((await a.answer(asked.pending)).state,'executed')
 assert.equal(ok(await work.agent('pane.site.publish',publish)).state,'live')
 assert.match(await (await a.request('/site')).text(),/in spring/)

 // The grants list says what each key is, and never calls a reader a publisher.
 const grants=await a.page('/app/publishers')
 assert.match(grants,/Webmaster · your own agent · Active[\s\S]{0,300}Looks and works/)
 assert.match(grants,/Reader · your own agent · Active[\s\S]{0,300}Looks only[\s\S]{0,300}Permissions · read this website/)
 assert.doesNotMatch(grants,/through your Business/)

 // Without mail nobody is asked for a yes to an answer that cannot leave.
 await a.db.prepare("INSERT INTO pane_messages(id,name,email,message,created_at) VALUES('marta','Marta','marta@example.test','How much?',?)").bind(new Date().toISOString()).run()
 const [letter]=ok(await work.agent('pane.inquiries.list',{id:'marta'})).items
 assert.equal((await work.agent.act('pane.inquiries.reply',{id:letter.id,version:letter.version,subject:'Your windows',body:'$240.'})).error,'mail_off')
 assert.equal((await a.db.prepare("SELECT COUNT(*) AS n FROM agent_door_approvals WHERE state='pending'").first()).n,0)

 // Looking reads who said stop to any tool. Only working brings a stop in.
 const stop={stops:[{email:'ned@example.test',at:'2026-03-31',said_to:'Newsletter, unsubscribe link'}]}
 assert.equal((await look.agent.act('pane.stops.take',stop)).error,'insufficient_scope')
 assert.equal(ok(await work.agent.act('pane.stops.take',stop)).taken,1)
 assert.deepEqual(ok(await look.agent('pane.stops.read')).stops.map(row=>[row.email,row.said_to]),[['ned@example.test','Newsletter, unsubscribe link']])
 // A key made before Pane had stops keeps what it opened then, and the refusal says that a new one is needed.
 const early=await a.makeKey('Early','work');await a.db.prepare("UPDATE agent_door_installer_grants SET scopes=(SELECT json_group_array(value) FROM json_each(scopes) WHERE value NOT GLOB 'stops:*') WHERE agent=?").bind('own:'+early.id).run()
 ok(await early.agent('pane.site.status'));assert.ok(!(await early.agent.names()).some(name=>name.startsWith('pane.stops.')))
 assert.match(JSON.stringify(await early.agent.rpc('tools/call',{name:'pane.stops.read',arguments:{}})),/insufficient_scope[\s\S]*came with an update[\s\S]*new Look and work key/)
 await early.stop()

 // Pause holds both, also a date that waits, and lets both go on.
 const later=ok(await work.agent.act('pane.site.prepare',{version:ok(await work.agent('pane.site.pages')).version,site:{pages:[{slug:'home',title:'Clear windows in summer'}]}}))
 const plan=await work.agent.act('pane.site.schedule',{version:later.version,revision:later.id,at:new Date(Date.now()+86400000).toISOString()})
 await a.answer(plan.pending)
 const open=()=>a.db.prepare("SELECT COUNT(*) AS n FROM pane_current_publishers WHERE id IN (SELECT token FROM pane_door_grants)").first('n')
 assert.equal(await open(),2)
 await a.owner('/agents/api/pause',{paused:true})
 assert.deepEqual([(await look.agent('pane.site.status')).error,(await work.agent('pane.site.status')).error,await open()],['agents_paused','agents_paused',0])
 await a.owner('/agents/api/pause',{paused:false})
 ok(await look.agent('pane.site.status'));assert.equal(await open(),2)

 // Stopping one ends that one, with what it still had planned and asked for.
 const waits=await work.agent.act('pane.site.publish',{version:ok(await work.agent('pane.site.pages')).version,revision:later.id})
 assert.ok(waits.pending,JSON.stringify(waits))
 await work.stop()
 assert.equal((await work.agent('pane.site.status')).status,401)
 assert.equal(await open(),1)
 assert.notEqual((await a.answer(waits.pending).catch(()=>({state:'refused'}))).state,'executed')
 ok(await look.agent('pane.site.status'))
 assert.match(await a.page('/agents/keys'),/data-own-key-state="stopped"/)

 // A made-up key, no key, and a key past its end open nothing.
 for(const key of ['rerk_'+'0'.repeat(64),'rerk_short',''])assert.equal((await keyAgent(a,key)('pane.site.status')).status,401)
 await a.db.prepare('UPDATE agent_door_installer_grants SET expires_at=1 WHERE agent=?').bind('own:'+look.id).run()
 assert.equal((await look.agent('pane.site.status')).status,401)
 assert.equal(await open(),0)

 // Stop agents in Pane reaches an own agent too, and Resume runs nothing that was asked before.
 const again=await a.makeKey('Second webmaster','work'),change=ok(await again.agent.act('pane.site.prepare',{version:ok(await again.agent('pane.site.pages')).version,site:{pages:[{slug:'home',title:'Clear windows in autumn'}]}}))
 const held=await again.agent.act('pane.site.publish',{version:change.version,revision:change.id}),control=async verb=>a.owner('/api/pane/publishers/'+verb,{generation:(await a.owner('/api/pane/publishers')).generation})
 assert.ok(held.pending)
 await control('stop')
 assert.equal((await again.agent('pane.site.status')).error,'agents_stopped')
 await control('resume')
 assert.equal((await a.owner('/agents/api/approvals/'+held.pending)).approval.state,'refused')
 ok(await again.agent('pane.site.status'))
 // Revoked in the grants list, only a new key helps, and the refusal says where to make one.
 const {id}=(await a.owner('/api/pane/publishers')).grants.find(grant=>grant.name.startsWith('Second webmaster')&&!grant.revoked_at)
 await a.owner('/api/pane/publishers/revoke',{id})
 const gone=await again.agent('pane.site.status')
 assert.equal(gone.error,'grant_revoked');assert.match(JSON.stringify(gone.result),/\/agents\/keys/)
 assert.doesNotMatch(JSON.stringify(await a.owner('/api/pane/publishers')),/rerk_/)
}

/** What people outside did, by ids and times. The owner's own acts are not among it. */
export async function outsideActs(t){
 const a=await ownerAlone(t),{id:revision}=await a.owner('/api/pane/prepare',{site:{name:'Harrow Lane',description:'Classes.',pages}})
 await a.owner('/api/pane/publish',{revision})
 const look=await a.makeKey('Reader','look'),since=new Date(Date.now()-60000).toISOString(),events=async()=>ok(await look.agent('pane.outside.list',{since}))
 assert.deepEqual(await events(),{events:[],more:false})
 const local=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,16)
 const event=await a.owner('/api/pane/places/events/save',{page:'home',title:'Window class',zone:'Etc/UTC',dates:[{start:local(20),end:local(21)}],places:2,payments:[],idempotency:crypto.randomUUID()})
 const take=async name=>{
  const html=await (await a.request(event.address)).text(),fields=Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(m=>[m[1],m[2]])),action=html.match(/enctype="multipart\/form-data" action="([^"]+)"/)[1].replaceAll('&amp;','&')
  const response=await a.request(action,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,name,email:name.toLowerCase()+'@example.test','cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update('place:'+event.id).digest('hex')}).toString()})
  assert.equal(response.status,303,await response.text())
  return response.headers.get('location')
 }
 const leave=async own=>{
  const html=await (await a.request(own)).text(),form=html.match(/<form[^>]*>(?:(?!<\/form>).)*value="cancel".*?<\/form>/s)[0]
  assert.equal((await a.request(own,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(Object.fromEntries([...form.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(m=>[m[1],m[2]]))).toString()})).status,303)
 }
 const write=async id=>a.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)').bind(id,'Marta Oyelaran','marta@example.test','How much?',new Date().toISOString()).run()
 await write('inquiry-1')
 const ada=await take('Ada')
 // Somebody the owner puts on the list, and an old message that came with a move, wake nobody.
 await a.owner('/api/pane/places/add',{event:event.id,name:'Ben',email:'ben@example.test',reason:'Phoned',idempotency:crypto.randomUUID()})
 await write('old');await a.db.prepare(`UPDATE pane_messages SET submission='{"imported":{"from":"wordpress","site":"old.example"}}' WHERE id='old'`).run()
 const first=await events()
 assert.deepEqual(first.events.map(item=>[item.kind,item.waits,item.open.tool]),[['wrote',true,'pane.inquiries.list'],['booked',true,'pane.places.list']])
 assert.doesNotMatch(JSON.stringify(first),/Ada|Marta|example\.test|How much/i)
 // `open` is ready to call and shows the words.
 for(const {open,kind} of first.events)assert.match(JSON.stringify(ok(await look.agent(open.tool,open.args))),kind==='wrote'?/How much\?/:/ada@example\.test/)
 assert.equal(ok(await look.agent('pane.inquiries.list',{id:'inquiry-1'})).items.length,1)

 // Giving the place back is a new event with an id of its own, and the booking is off the list.
 await leave(ada)
 const [,left]=(await events()).events
 assert.deepEqual([left.kind,left.waits,(await events()).events.length],['changed',false,2])
 assert.notEqual(left.id,first.events[1].id)
 // Taken again by a known person it runs as it should. What the company handled is done.
 await take('Ada')
 assert.deepEqual((await events()).events.map(item=>[item.kind,item.waits]),[['wrote',true],['changed',false],['booked',false]])
 await a.db.prepare("UPDATE pane_messages SET status='closed' WHERE id='inquiry-1'").run()
 await a.db.prepare("UPDATE pane_places SET email='',name='' WHERE lower(email)='ada@example.test'").run()
 assert.deepEqual(await events(),{events:[],more:false})
 assert.deepEqual(ok(await look.agent('pane.outside.list',{since:new Date(Date.now()+60000).toISOString()})).events,[])
 const again=await a.makeKey('Worker','work');await again.stop()
 assert.equal((await again.agent('pane.outside.list',{since})).status,401)
}

/** One Pane, a paired Business with its agent, and the owner's own agent beside it. */
export async function besideBusiness(t,company){
 // The session from the setup key holds the deployment and shows no person, so it makes no key here.
 const held=await company(t,{setupSession:true}),refused=await held.post('/agents/api/keys',{name:'Reader',access:'look',days:7},{Cookie:held.cookie})
 assert.deepEqual([refused.status,(await refused.json()).code],[403,'person_proof_required'])
 // Pane asks the Business for a signed Open. After one the owner answers and makes a key, and no mail was needed.
 const asks=await held.request('/auth/business-open',{method:'HEAD'})
 assert.deepEqual([asks.status,asks.headers.get('rer-business-open-signed')],[204,'1'])
 await held.agent.policy({...autonomousPolicy(),rules:[{id:'public',class:'live',do:'approval',approver:['role:owner'],wait:'P1D'},...autonomousPolicy().rules]})
 const draft=ok(await held.act('pane.site.prepare',{version:ok(await held.agent('pane.site.pages')).version,site:{name:'Harrow Lane',description:'Window cleaning.',pages}}))
 const asked=await held.act('pane.site.publish',{version:draft.version,revision:draft.id})
 assert.ok(asked.pending,JSON.stringify(asked))
 const {revision,summary_sha256}=await held.view(asked.pending),yes=Cookie=>held.post('/agents/api/approvals/'+asked.pending+'/approve',{revision,summary_sha256},{Cookie})
 assert.equal((await yes(held.cookie)).status,403)
 const opened=await held.agent.open(held.db),said=await yes(opened)
 assert.equal(said.status,200,await said.clone().text())
 assert.equal((await said.json()).approval.state,'executed')
 assert.match(await (await held.request('/site')).text(),/Clear windows/)
 assert.ok((await held.post('/agents/api/keys',{name:'Reader',access:'look',days:7},{Cookie:opened})).ok)
 assert.deepEqual(held.mail,[])

 const a=await company(t),{key}=await a.owner('/agents/api/keys',{name:'Reader',access:'look',days:7}),own=keyAgent(a,key.token)
 ok(await own('pane.site.status'));ok(await a.agent('pane.site.status'))
 const names=async()=>(await a.db.prepare(`SELECT t.name FROM pane_door_grants g JOIN pane_api_tokens t ON t.id=g.token WHERE t.id NOT IN (SELECT token FROM pane_closed_door_grants) ORDER BY t.name`).all()).results.map(row=>row.name.split(' · ')[1])
 assert.deepEqual((await names()).sort(),['through your Business','your own agent'])
 await a.owner('/agents/api/agents/'+encodeURIComponent(key.agent)+'/revoke',{})
 assert.equal((await own('pane.site.status')).status,401)
 ok(await a.agent('pane.site.status'))
 assert.deepEqual(await names(),['through your Business'])

 // Where mail reaches the owner, a key needs a confirmation of the last ten minutes. A mailed link gives it.
 const make=()=>a.post('/agents/api/keys',{name:'Later',access:'look',days:7},{Cookie:a.cookie}),age=()=>a.db.prepare('UPDATE oa_sessions SET created_at=created_at-3600000').run()
 await age()
 const asks403=await make();assert.deepEqual([asks403.status,(await asks403.json()).code],[403,'step_up_required'])
 assert.match(await (await a.request('/agents/keys',{headers:{Cookie:a.cookie}})).text(),/confirm it is you/)

 // The owner turns records coming in off: no agent can apply an import, everything else goes on.
 const imports=choice=>a.post('/agents/api/imports/'+choice,{},{Cookie:a.cookie}),apply=()=>a.act('pane.imports.apply',{source:'none',fingerprint:'none'})
 assert.equal((await imports('off')).status,200)
 assert.equal((await apply()).error,'imports_closed')
 ok(await a.agent('pane.site.status'))

 const surface=JSON.parse(await readFile('agent-surface.json','utf8')),writes=new Set(surface.tools.filter(tool=>!tool.readOnly).map(tool=>tool.scope))
 assert.deepEqual(ownKeys.look.filter(scope=>writes.has(scope)),[])
 // Every scope of the door belongs to exactly one of the two, so a new tool cannot be forgotten.
 assert.deepEqual([...ownKeys.look,...ownKeys.work].sort(),[...new Set(surface.tools.map(tool=>tool.scope))].sort())
}
