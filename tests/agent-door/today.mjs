import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {autonomousPolicy,canonical} from '../../src/modules/agent-door/conformance/crypto.mjs'
import {exportData,migrate,restore,runtime} from '../runtime.mjs'

const ok=result=>{assert.ok(!result.isError&&!result.pending,JSON.stringify(result));return result}
const pages=[{slug:'home',title:'Classes',body:'Small classes.'},{slug:'contact',title:'Contact us',body:'Write to us.'}]
const live=async a=>a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane/prepare',{site:{name:'Harrow Lane',description:'Classes.',pages}})).id})
const waits=async a=>(await a.db.prepare("SELECT COUNT(*) AS n FROM agent_door_approvals WHERE state='pending'").first()).n
const takeBack=async a=>{const {standing:[{id}]}=await a.owner('/agents/api/standing');return a.owner('/agents/api/standing/'+id+'/take-back',{})}
/** Somebody writes, and the agent answers. */
const inbox=a=>async name=>{
 const id=name+'-inquiry',email=name+'@example.test'
 await a.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)').bind(id,name,email,'How much?',new Date().toISOString()).run()
 const {version}=ok(await a.agent('pane.inquiries.list',{find:email})).items[0]
 const args={id,version,subject:'Your windows',body:'Hi '+name+',\n\nit is $240.',idempotency_key:'answer-'+name}
 return {args,email,send:(more={})=>a.agent('pane.inquiries.reply',{...args,...more}),sent:()=>a.mail.filter(([to])=>to===email).length}
}

/** The company's policy says only that agents may do everything. */
export async function firstMail(t,company){
 const a=await company(t),{agent}=a,write=inbox(a)
 await live(a)
 const kinds=async()=>Object.fromEntries((await (await agent.connect()).rpc('tools/list')).tools.flatMap(tool=>(tool._meta?.['com.runeditrun/standing']??[]).map(kind=>[kind.surface,kind.yes])))
 assert.deepEqual(await kinds(),{'pane.inquiries.reply':'needed','pane.places.message_holders':'needed','pane.places.message_others':'needed'})
 const waiting=async()=>ok(await agent('pane.inquiries.list')).waiting

 // The first answer waits. The agent passes ids on, and the Business reads the words here.
 const ada=await write('ada'),{pending,asked}=await ada.send()
 assert.deepEqual([ada.sent(),asked.id,asked.tool],[0,pending,'pane.inquiries.reply'])
 assert.doesNotMatch(JSON.stringify(asked),/ada@|\$240|Your windows/)
 const seen=await agent.today(asked)
 assert.deepEqual([seen.state,seen.standing,seen.path],['pending',true,'/agents/approvals/'+pending])
 const {allows,...ask}=seen.ask
 assert.match(allows,/^Agents may email an answer to anybody who wrote to the company/)
 assert.deepEqual(ask,{title:'Answer an inquiry',subject:'ada',to:['ada@example.test'],text:ada.args.body,lines:['Email this answer','Subject: Your windows']})
 assert.equal((await agent.today({...asked,actor:'another'})).status,404)
 // An agent that lost this answer finds it, and the same call asks nobody again.
 assert.deepEqual((await waiting()).map(item=>[item.arguments,item.current]),[[ada.args,true]])
 assert.equal((await ada.send()).pending,pending)
 await a.approve(pending)
 ok(await ada.send())
 const done=await agent.today(asked)
 assert.deepEqual([ada.sent(),done.state,'ask' in done,await waiting(),await agent.standing()],[1,'executed',false,[],[]])

 // That yes was for one. The next one waits again, and a No or a Stop takes it off the owner's list.
 const ben=await write('ben'),no=await ben.send()
 await a.answer(no.pending,'reject')
 const cleo=await write('cleo'),cut=await cleo.send(),control=async verb=>a.owner('/api/pane/publishers/'+verb,{generation:(await a.owner('/api/pane/publishers')).generation})
 assert.equal((await agent.today(cut.asked)).state,'pending')
 await control('stop')
 assert.deepEqual([(await agent.today(no.asked)).state,(await agent.today(cut.asked)).state],['rejected','refused'])
 // Nobody is asked about a mail that cannot go: access ended, or the inquiry has moved on.
 assert.equal((await cleo.send({idempotency_key:'stopped'})).error,'agents_stopped')
 await control('resume')
 assert.equal((await cleo.send({version:cleo.args.version+1,idempotency_key:'stale'})).error,'changed')
 assert.equal((await cleo.send({id:'nobody',idempotency_key:'nobody'})).error,'changed')
 assert.deepEqual([await waits(a),ben.sent(),cleo.sent()],[0,0,0])

 // A lasting yes lets later answers go, until the owner takes it back.
 const dov=await write('dov')
 await a.approve((await dov.send()).pending,'standing')
 assert.equal((await ok(await dov.send())).delivery,'accepted')
 const [stands]=await agent.standing()
 assert.deepEqual([stands.surface,stands.words,stands.in_force,(await kinds())['pane.inquiries.reply']],['pane.inquiries.reply',allows,true,'standing'])
 const eve=await write('eve')
 ok(await eve.send());assert.equal(eve.sent(),1)
 await takeBack(a)
 const fay=await write('fay'),held=await fay.send()
 assert.deepEqual([fay.sent(),await agent.standing(),(await agent.today(held.asked)).state],[0,[],'pending'])

 // A rule that names mail to customers is the owner's yes already.
 await agent.policy({...autonomousPolicy(),rules:[...autonomousPolicy().rules,{id:'mail',class:'external',do:'autonomous'}]})
 const gil=await write('gil')
 ok(await gil.send());assert.equal(gil.sent(),1)

 // Whoever is erased is gone from every call that waits, also from an answer to somebody else that names them. A lasting yes stays the owner's.
 await agent.policy(autonomousPolicy())
 const hal=await write('hal'),about=await hal.send({body:'Hi hal,\n\nfay@example.test has the same windows.'})
 await a.approve((await (await write('ida')).send()).pending,'standing')
 const kept=async()=>JSON.stringify(await Promise.all(['audit','calls','approvals','reviews','events','standing_approvals'].map(async name=>(await a.db.prepare('SELECT * FROM agent_door_'+name).all()).results)))
 assert.match(await kept(),/fay@example\.test/)
 await a.db.prepare("UPDATE pane_messages SET notice_status='pending' WHERE id='fay-inquiry'").run()
 const erased=await a.post('/api/pane/privacy/erase',{email:'fay@example.test',confirm:'erase-person-data'},{Cookie:await a.signIn()})
 assert.equal(erased.status,200)
 assert.doesNotMatch(await kept(),/fay/)
 assert.deepEqual([(await agent.today(held.asked)).ask,(await agent.today(about.asked)).ask,(await agent.standing()).length],[undefined,undefined,1])
 assert.equal((await a.db.prepare("SELECT COUNT(*) AS n FROM pane_messages WHERE notice_status='pending'").first()).n,0,'The owner gets no mail about them')
}

export async function classMail(t,company){
 let answer=()=>undefined
 const a=await company(t,{mailAnswer:email=>answer(email)}),{agent,act}=a
 await live(a)
 const local=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,16),names=['Ada','Ben','Cleo','Dov','Eve','Fay','Gil']
 const {id:event}=ok(await act('pane.places.save_event',{page:'home',title:'Clay class',zone:'Etc/UTC',dates:[{start:local(20),end:local(21)}],places:7,payments:[]}))
 for(const name of names)ok(await act('pane.places.add',{event,name,email:name.toLowerCase()+'@example.test',reason:'Phoned'}))
 ok(await act('pane.places.add',{event,name:'Hal',email:'hal@example.test',waiting:true,reason:'Phoned'}))
 const write=async who=>ok(await act('pane.places.prepare_message',{event,who,subject:'Your class',text:'Hi {name},\n\nbring an apron.'})).id

 // The owner reads the text and everybody who gets it. A mail service that stops halfway needs no second yes for the rest.
 const first=await write('place'),send={id:first,idempotency_key:'first'},{pending,asked}=await agent('pane.places.send_message',send),{ask}=await agent.today(asked)
 assert.deepEqual([ask.subject,ask.text,ask.to.length,a.mail.length],['Clay class','Hi {name},\n\nbring an apron.',7,0])
 answer=()=>a.mail.length>5?new Response(null,{status:429}):undefined
 await a.approve(pending)
 const cut=ok(await agent('pane.places.send_message',send))
 assert.deepEqual([cut.accepted,cut.notTried],[5,2]);answer=()=>undefined
 assert.equal(ok(await act('pane.places.send_message',{id:first})).accepted,7)

 // A lasting yes to people with a place is none to people who wait. Taken back on the way, it stops what has not left.
 await a.approve((await act('pane.places.send_message',{id:await write('place')})).pending,'standing')
 a.mail.length=0
 let back=async()=>{back=undefined;await takeBack(a)}
 answer=async()=>{await back?.()}
 const stopped=await act('pane.places.send_message',{id:await write('place')})
 assert.equal(a.mail.length,5)
 assert.match(JSON.stringify(stopped),/not tried/);answer=()=>undefined
 const next=await act('pane.places.send_message',{id:await write('place')}),others=await act('pane.places.send_message',{id:await write('waiting')})
 assert.ok(next.pending&&others.pending)
 assert.match((await agent.today(others.asked)).ask.allows,/people who wait for a place/)
 assert.equal(a.mail.length,5)
}

/** Requests as 0.1.28 left them: no Business was told, and an answer stood among the items with its text in one line. */
export async function olderStore(t,company){
 const a=await company(t),{agent}=a,write=inbox(a)
 await live(a)
 await agent.policy({...autonomousPolicy(),rules:[...['external','live'].map(name=>({id:name,class:name,do:'approval',approver:['role:owner'],wait:'P1D'})),...autonomousPolicy().rules]})
 const {version}=ok(await agent('pane.site.pages')),draft=ok(await a.act('pane.site.prepare',{version,site:{pages:[{slug:'home',body:'Smaller classes.'}]}}))
 const publish={version:draft.version,revision:draft.id,idempotency_key:'publish'},page=(await agent('pane.site.publish',publish)).pending
 const ada=await write('ada'),old=(await ada.send()).pending
 for(const {id,saved:text} of (await a.db.prepare('SELECT id,saved FROM agent_door_approvals').all()).results){
  const saved=JSON.parse(text)
  delete saved.today;delete saved.result.business_request
  if(id===old){const {text:body,...summary}=saved.summary;saved.summary={...summary,items:[...summary.items,'Message: '+body]}}
  saved.summary_sha256=createHash('sha256').update(canonical(saved.summary)).digest('hex')
  await a.db.prepare('UPDATE agent_door_approvals SET saved=? WHERE id=?').bind(JSON.stringify(saved),id).run()
 }
 await a.db.prepare('DROP TABLE agent_door_standing_approvals').run()
 await migrate(a.db,name=>name.startsWith('0063'))

 // A yes given after the update runs what still reads the same. An answer does not, so the agent asks again.
 assert.equal((await a.answer(page)).state,'executed')
 assert.equal(ok(await agent('pane.site.publish',publish)).state,'live')
 assert.equal((await a.answer(old)).code,'approval_evidence_changed')
 assert.equal(ada.sent(),0)
 await agent.policy(autonomousPolicy())
 const again=await ada.send({idempotency_key:'again'})
 assert.equal((await agent.today(again.asked)).state,'pending')
 await a.approve(again.pending,'standing')
 assert.equal(ada.sent(),1)

 // A yes that a person who left the company gave goes with them. It names no customer, so erasing one keeps the owner's.
 const yes=()=>a.db.prepare('SELECT native_owner FROM agent_door_standing_approvals ORDER BY native_owner').all().then(rows=>rows.results.map(row=>row.native_owner))
 const [owner]=await yes(),former=randomUUID()
 await a.db.batch([a.db.prepare("INSERT INTO oa_operators(id,email,display_name,role,status,created_at) VALUES(?,'former@example.test','Former','member','active',1)").bind(former),
  a.db.prepare("INSERT INTO agent_door_standing_approvals SELECT 'former',business,installation,?1,?1,surface,rule,classes,granted_at,'former',granted_at,?1 FROM agent_door_standing_approvals").bind(former)])
 assert.equal((await yes()).length,2)
 await a.owner('/api/pane/messages/erase',{id:'ada-inquiry',confirm:'erase'})
 assert.equal((await yes()).length,2)
 await a.owner('/api/pane/people/erase',{id:former,confirm:'erase-person'})
 assert.deepEqual(await yes(),[owner])

 // A lasting yes is not carried in an export, like every other permission of an agent. After a restore the owner is asked again.
 const copy=await runtime({isolatedLive:true});t.after(()=>copy.mf.dispose())
 assert.equal((await restore(copy.db,await exportData(a.db))).phase,'complete')
 assert.equal((await copy.db.prepare('SELECT COUNT(*) AS n FROM agent_door_standing_approvals').first()).n,0)
}
