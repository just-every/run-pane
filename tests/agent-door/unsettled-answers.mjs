import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs'

const ok=result=>{assert.ok(!result.isError&&!result.pending,JSON.stringify(result));return result}
const free=()=>({...autonomousPolicy(),rules:[...autonomousPolicy().rules,{id:'mail',class:'external',do:'autonomous'}]})
const asks=()=>({...autonomousPolicy(),rules:[{id:'ask',class:'external',do:'approval',approver:['role:owner'],wait:'P30D'},...autonomousPolicy().rules]})

/** A mail service on this computer. It counts every mail it took, and for an address in `lost` it takes the mail and hangs up without an answer. */
async function mailEdge(t){
 const took={},lost=new Set(),server=createServer((request,response)=>{
  let email='';request.on('data',part=>email+=part).on('end',()=>{email=email.toLowerCase();took[email]=(took[email]??0)+1;lost.has(email)?request.socket.destroy():response.writeHead(202).end()})
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)}))
 const url=`http://127.0.0.1:${server.address().port}/`
 const edge={lost,count:name=>took[name+'@example.test']??0,answer:async email=>{
  const {during}=edge;edge.during=undefined;await during?.()
  try{await fetch(url,{method:'POST',body:email})}catch{return new Response(null,{status:502})}
 }}
 return edge
}

/** An answer to an inquiry whose result got lost holds back a message about a place too, until somebody settles it. */
export async function unsettledAnswers(t,company){
 const installation=await mkdtemp(join(tmpdir(),'pane-unsettled-'))
 // Runs last, after the Worker that company() starts has closed the store.
 const edge=await mailEdge(t),a=await company(t,{installation,mailAnswer:edge.answer}),{agent,act}=a
 t.after(()=>rm(installation,{recursive:true,force:true}))
 const pages=[{slug:'home',title:'Classes',body:'Small classes.'},{slug:'contact',title:'Contact us',body:'Write to us.'}]
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane/prepare',{site:{name:'Harrow Lane',description:'Classes.',pages}})).id})
 const local=days=>new Date(Date.now()+days*86400000).toISOString().slice(0,16)
 const {id:event}=ok(await act('pane.places.save_event',{page:'home',title:'Clay class',zone:'Etc/UTC',dates:[{start:local(20),end:local(21)}],places:20,payments:[]}))
 const people={},take=async(name,email=name.toLowerCase()+'@example.test')=>people[name]=ok(await act('pane.places.add',{event,name,email,reason:'Phoned'})).id
 let minutes=60
 /** An earlier inquiry, a minute later each time. */
 const inquire=async(name,id=name+'-inquiry')=>{await a.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)').bind(id,name,name+'@example.test','What does the class cost?',new Date(Date.now()-60000*minutes--).toISOString()).run();return id}
 const item=async id=>ok(await agent('pane.inquiries.list',{id})).items[0]
 const reply=async(id,body='It is $240.')=>act('pane.inquiries.reply',{id,version:(await item(id)).version,subject:'Your question',body})
 const lose=async name=>{edge.lost.add(name+'@example.test');const sent=ok(await reply(await inquire(name)));edge.lost.clear();assert.equal(sent.delivery,'uncertain');assert.equal(edge.count(name),1);return sent}
 const write=async(names,extra={})=>ok(await act('pane.places.prepare_message',{event,who:'place',people:names.map(name=>people[name]),subject:'Clay class',text:'Hi {name}, please bring an apron.',...extra}))
 const send=(id,key)=>key?agent('pane.places.send_message',{id,idempotency_key:key}):act('pane.places.send_message',{id})
 const results=async id=>Object.fromEntries(ok(await agent('pane.places.messages',{event,id})).messages[0].people.map(person=>[person.name,person]))
 const settle=(id,status)=>a.owner('/api/pane/messages/update',{id,status})
 // The place has the same address in other letters, as the person typed it there.
 await take('Marta','Marta@Example.test');for(const name of ['Noah','Lea','Pia','Kim'])await take(name)
 await agent.policy(free())

 // Nobody knows whether Marta got her answer. A message to the class reaches Noah and not her, and says why.
 await lose('marta')
 assert.equal((await reply('marta-inquiry','It costs $240.')).error,'outcome_unknown','The inbox already holds a second answer')
 const both=await write(['Marta','Noah'])
 assert.deepEqual([both.total,both.earlierAnswerUnknown?.map(person=>person.name)],[2,['Marta']])
 const first=ok(await send(both.id,'both'))
 const got=()=>['marta','noah'].map(edge.count)
 assert.deepEqual([got(),first.accepted,first.notTried],[[1,1],1,1],'The provider took one mail for each of them')
 const held=first.people.find(person=>person.name==='Marta')
 assert.deepEqual([held.result,held.earlierAnswer],['not tried','unknown'])
 assert.ok(held.why&&held.next)
 assert.doesNotMatch(JSON.stringify(first),/Your question|It is \$240/,'A permission for places alone reads nothing of the inbox')
 assert.ok(first.next)
 // To her alone nothing goes, under whatever words, and a link that this mail is about is not set either.
 const alone=await write(['Marta'],{text:'It costs $240.'}),stopped=await send(alone.id)
 assert.equal(stopped.error,'outcome_unknown')
 const linked=await write(['Marta'],{setJoiningLink:'https://meet.example.test/one'});assert.equal((await send(linked.id)).error,'outcome_unknown')
 assert.equal((await a.db.prepare('SELECT joining_link FROM pane_events WHERE id=?').bind(event).first()).joining_link,null)
 // An agent cannot say for itself that a person has read about it.
 assert.equal((await act('pane.places.send_message',{id:alone.id,read:[(await item('marta-inquiry')).answers[0].id]})).error,'undeclared_arguments')
 assert.deepEqual(got(),[1,1])

 // The Worker starts again on the same store. What nobody knew is still not known, and no mail is repeated.
 // The existing policy is still valid. A renewal in its issue second would repeat the same envelope.
 await a.restart()
 assert.deepEqual([(await item('marta-inquiry')).answers.map(({delivery})=>['sending','uncertain'].includes(delivery)),(await results(both.id)).Marta.earlierAnswer],[[true],'unknown'])
 assert.deepEqual(ok(await send(both.id,'both')).accepted,1);assert.equal((await send(both.id)).error,'outcome_unknown');assert.equal((await send(alone.id)).error,'outcome_unknown')
 // The list for another mail tool names her too.
 const list=ok(await agent('pane.places.recipients',{event,who:'place'}));assert.deepEqual(list.earlierAnswerUnknown.map(person=>person.name),['Marta'])
 // Closing says nothing about the answer. Replied, by a person, does: the same message then goes on, to her only.
 await settle('marta-inquiry','closed');assert.equal((await send(both.id)).error,'outcome_unknown');assert.deepEqual(got(),[1,1])
 assert.equal((await a.request('/app/places?event='+event,{headers:{Cookie:a.cookie}})).status,200)
 await settle('marta-inquiry','replied')
 assert.equal((await results(both.id)).Marta.earlierAnswer,undefined)
 assert.deepEqual([ok(await send(both.id)).accepted,got()],[2,[2,1]])
 assert.equal((await send(both.id)).error,'already_sent')

 // The owner is asked about Lea and Noah, and about Lea alone. Then the answer to Lea's inquiry gets lost, and only then comes the yes.
 await agent.policy(asks())
 const pair=await write(['Lea','Noah']),pairAsked=await send(pair.id,'pair'),lea=await write(['Lea']),leaAsked=await send(lea.id,'lea')
 assert.ok(pairAsked.pending&&leaAsked.pending)
 await agent.policy(free());await lose('lea');await agent.policy(asks())
 const noah=edge.count('noah'),yes=await a.answer(pairAsked.pending)
 assert.equal(yes.state,'executed');assert.deepEqual([edge.count('lea'),edge.count('noah')],[1,noah+1],'The yes was given to what it showed, and that said nothing of a lost answer')
 assert.equal((await results(pair.id)).Lea.earlierAnswer,'unknown')
 const no=await a.answer(leaAsked.pending)
 assert.deepEqual([no.state,no.code,edge.count('lea')],['refused','outcome_unknown',1])
 assert.equal((await send(lea.id,'lea')).error,'outcome_unknown')
 // Asked again, the request shows the lost answer. A person who read that and says yes lets this mail go, and that settles nothing about the answer.
 const again=await send(lea.id),{summary}=await a.view(again.pending)
 assert.ok(summary.items.some(line=>line.includes('lea@example.test')&&line.includes('Your question')))
 assert.equal((await a.answer(again.pending)).state,'executed');assert.equal(edge.count('lea'),2)
 await agent.policy(free())
 assert.equal((await send((await write(['Lea'],{text:'Bring clay.'})).id)).error,'outcome_unknown')
 assert.equal((await reply('lea-inquiry','It costs $240.')).error,'outcome_unknown')
 // The very words of the lost answer are not sent again, not even with a yes. Nobody is asked.
 await agent.policy(asks())
 const same=await send((await write(['Lea'],{subject:'Your question',text:'It is $240.'})).id)
 assert.equal(same.error,'outcome_unknown')
 const mixed=await send((await write(['Lea','Noah'],{subject:'Your question',text:'It is $240.'})).id)
 assert.equal((await a.answer(mixed.pending)).state,'executed');assert.deepEqual([edge.count('lea'),edge.count('noah')],[2,noah+2])

 // Another person's lost answer holds back nobody else. Whoever writes again, or got a later answer from a person, has settled it.
 await agent.policy(free())
 await lose('pia');await lose('kim')
 const three=await write(['Pia','Kim','Noah']);assert.deepEqual([ok(await send(three.id)).accepted,edge.count('pia'),edge.count('kim')],[1,1,1])
 await a.db.prepare("INSERT INTO pane_messages(id,name,email,message,created_at) VALUES('pia-later','pia','pia@example.test','And the kiln?',?)").bind(new Date().toISOString()).run()
 await a.owner('/api/pane/messages/reply',{id:'kim-inquiry',subject:'Your question',body:'It is $240.',confirm:'send-reply',idempotency:randomUUID()})
 assert.equal(edge.count('kim'),2)
 assert.deepEqual([ok(await send(three.id)).accepted,edge.count('pia'),edge.count('kim')],[3,2,3])
 assert.equal((await a.db.prepare("SELECT status FROM pane_inquiry_replies WHERE message_id='pia-inquiry'").first()).status,'uncertain','What was not known stays recorded as not known')

 // An answer gets lost while a message to six people is going out. The sixth is held back in the very step that would let the mail go.
 const six=['Ada','Ben','Cleo','Dov','Eve','Uma'];for(const name of six)await take(name)
 const many=await write(six);edge.during=()=>lose('uma')
 const cut=ok(await send(many.id));assert.deepEqual([cut.accepted,cut.notTried,edge.count('uma'),(await results(many.id)).Uma.earlierAnswer],[5,1,1,'unknown'])
 // The owner's own hand is the person who decides, as with an answer in the inbox.
 const own=await a.owner('/api/pane/places/messages/send',{id:many.id,idempotency:randomUUID()});assert.deepEqual([own.accepted,edge.count('uma')],[6,2])
}
