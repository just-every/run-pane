import assert from 'node:assert/strict'
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs'
import {ok,ownerAlone} from './own-keys.mjs'

const day=86_400_000

/** Several pages, each planned for its own day, beside everything else that happens to a website. Only the clock moves. */
export async function plannedDates(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),{agent}=await a.makeKey('Webmaster','work'),at=days=>new Date(start+days*day).toISOString()
 const publicly=async slug=>(await a.request('/site/'+slug)).text(),tick=async()=>assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 const status=async()=>ok(await agent('pane.site.status')),dates=async()=>(await status()).dates.map(({what,state})=>[what,state])
 const draft=async(...pages)=>{
  // Every page that asks for a form brings its own one along.
  const forms=pages.filter(page=>page.formId).map(({formId,title})=>({id:formId,name:title,submit:'Send',confirmation:'Thank you.',fields:[{key:'name',type:'text',label:'Name',required:true},{key:'email',type:'email',label:'Email',required:true},{key:'note',type:'message',label:'Message',required:true}]}))
  return ok(await agent.act('pane.site.prepare_pages',{version:(await status()).version,site:{pages,...(forms.length?{forms}:{})}}))
 }
 const publish=async({version,id})=>agent.act('pane.site.publish',{version,revision:id})
 const ask=async({version,id},when)=>agent.act('pane.site.schedule',{version,revision:id,at:when})
 const {version}=ok(await agent('pane.site.pages'))
 const first=ok(await agent.act('pane.site.prepare',{version,site:{name:'Harrow Lane',description:'Window cleaning.',pages:[{slug:'home',title:'Clear windows',body:'We clean windows.'},{slug:'contact',title:'Contact us',body:'Write to us.'}]}}))
 ok(await publish(first));ok(await publish(await draft({slug:'hours',title:'Opening hours',body:'Winter hours.'},{slug:'prices',title:'Prices',body:'24 dollars.'})))
 const {document}=await a.owner('/agents/api/policy')
 await a.owner('/agents/api/policy',{document:{...document,rules:[{id:'ask',class:'live',do:'approval',approver:['role:owner'],wait:'P30D'},...autonomousPolicy().rules]}},'PUT')

 // Two pages wait for a yes to a day each. Neither takes the other along, and no other change ends them, nor the form of another page.
 const {pending:hours}=await ask(await draft({slug:'hours',title:'Opening hours',body:'Spring hours.'}),at(3))
 const {pending:course}=await ask(await draft({slug:'course',title:'Spring course',body:'Ladders for beginners.',formId:'course-form'}),at(5))
 assert.deepEqual(await dates(),[['Opening hours','waits for a yes'],['Spring course','waits for a yes']])
 assert.match(await a.page('/app/sites'),new RegExp(`Your agent asks for a date[\\s\\S]*Opening hours, planned for [\\s\\S]*href="/agents/approvals/${hours}"`))
 const items=(await a.owner('/agents/api/approvals/'+course)).approval.summary.items
 assert.ok(!items.some(line=>line.includes('Opening hours')),JSON.stringify(items))
 const prices=await draft({slug:'prices',title:'Prices',body:'26 dollars.',formId:'price-form'})
 // A draft sent with the version of another one is refused before anybody is asked.
 const mixed=await ask({...prices,version:prices.version-1},at(4));assert.equal(mixed.error,'changed');assert.match(mixed.result.content[0].text,/does not belong to this draft/)
 const {pending:other}=await publish(prices)
 await a.answer(other)
 assert.match(await publicly('prices'),/26 dollars/);assert.match(await publicly('hours'),/Winter hours/)
 assert.match((await a.answer(hours)).did,/^It goes public on .*Only a change to the same page or entry ends this\.$/)
 assert.equal((await a.answer(course)).state,'executed')
 assert.deepEqual(await dates(),[['Opening hours','agreed'],['Spring course','agreed']])
 // The agent looks again at what goes public that day, however many drafts came since.
 const ahead=ok(await agent('pane.site.schedules')).schedules.find(plan=>plan.at===at(3)),look=ok(await agent('pane.site.preview',{revision:ahead.revision}))
 assert.match(await (await a.request(look.pages.find(page=>page.slug==='hours').url)).text(),/Spring hours/)
 // An older version comes back. It holds neither page in its new words, so both dates stand.
 const {pending:back}=await agent.act('pane.site.rollback',{version:(await status()).version,revision:(await status()).history[1].revision})
 await a.answer(back)
 assert.match(await publicly('prices'),/24 dollars/);assert.deepEqual(await dates(),[['Opening hours','agreed'],['Spring course','agreed']])

 // Other words on a planned page end its date alone, and whoever changed it reads so.
 const changed=await draft({slug:'course',title:'Spring course',body:'Ladders for everybody.'})
 assert.deepEqual(changed.datesDropped.map(({what,plannedFor})=>[what,plannedFor]),[['Spring course',at(5)]]);assert.match(changed.datesNext,/Tell the owner/)
 assert.deepEqual(await dates(),[['Opening hours','agreed'],['Spring course','dropped']])
 assert.match(await a.page('/app/sites'),/Planned by an agent, but not published<\/strong><ul><li>Spring course, planned for /)
 const {pending:anew}=await ask(changed,at(5))
 // The same page changes once more before the yes. Then the yes carries nothing out.
 const later=await draft({slug:'course',title:'Spring course',body:'Ladders for experts.'})
 assert.deepEqual(later.datesDropped.map(({what})=>what),['Spring course'])
 assert.notEqual((await a.answer(anew)).state,'executed')
 // A draft whose date was withdrawn is not asked about again: it could not get a second one.
 const {pending:last}=await ask(later,at(5));await a.answer(last)
 const {id}=(await status()).dates.find(({what,state})=>what==='Spring course'&&state==='agreed'),{pending:cancel}=await agent.act('pane.site.cancel_schedule',{id})
 await a.answer(cancel)
 assert.equal((await ask(later,at(6))).error,'changed')

 now=start+3*day+60_000;await tick()
 assert.match(await publicly('hours'),/Spring hours/);assert.match(await publicly('prices'),/24 dollars/)
 now=start+5*day+60_000;await tick()
 assert.equal((await a.request('/site/course')).status,404)

 // After a yes the draft says what the website says, so there is nothing to publish. An owner who publishes it all the same
 // and changes another page later does not bring the old words back.
 const {pending:autumn}=await ask(await draft({slug:'hours',title:'Opening hours',body:'Autumn hours.'}),at(7));await a.answer(autumn)
 assert.doesNotMatch(await a.page('/app/sites'),/action="\/app\/publish"/)
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane')).draft.id})
 now=start+7*day+60_000;await tick();assert.match(await publicly('hours'),/Autumn hours/)
 const {draft:newest}=await a.owner('/api/pane'),site=structuredClone(newest.site);site.pages.find(page=>page.slug==='prices').body='27 dollars.'
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane/prepare',{site,base:newest.id})).id})
 assert.match(await publicly('prices'),/27 dollars/);assert.match(await publicly('hours'),/Autumn hours/)

 // The owner goes on from the planned draft before they say yes, and then publishes: their prices go out, the planned page waits for its day.
 const {pending:summer}=await ask(await draft({slug:'hours',title:'Opening hours',body:'Summer hours.'}),at(9)),{draft:planned}=await a.owner('/api/pane'),more=structuredClone(planned.site)
 more.pages.find(page=>page.slug==='prices').body='28 dollars.';await a.owner('/api/pane/prepare',{site:more,base:planned.id})
 assert.equal((await a.answer(summer)).state,'executed')
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane')).draft.id})
 assert.match(await publicly('prices'),/28 dollars/);assert.match(await publicly('hours'),/Autumn hours/)
 assert.ok((await dates()).some(([what,state])=>what==='Opening hours'&&state==='agreed'))

 // One of two pages that were planned together gets a new date. The other is still told as not published.
 const crew={slug:'crew',title:'Crew',body:'Two people.'},questions=body=>({slug:'questions',title:'Questions',body})
 const {pending:both}=await ask(await draft(crew,questions('What do you charge?')),at(10));await a.answer(both)
 assert.ok((await dates()).some(([what,state])=>what==='Crew, Questions'&&state==='agreed'))
 const {pending:one}=await ask(await draft(questions('When do you come?')),at(11));await a.answer(one)
 assert.deepEqual((await dates()).filter(([what])=>/Crew|Questions/.test(what)),[['Crew','dropped'],['Questions','agreed']])

 // A planned page that goes public early in the planned words is no loss, so nobody is told of one.
 const {pending:early}=await publish(await draft(questions('When do you come?')));assert.doesNotMatch((await a.answer(early)).did??'',/planned date/)
 assert.deepEqual((await dates()).filter(([what])=>/Crew|Questions/.test(what)),[['Crew','dropped']])

 // Stop ends what was agreed, says so, and Resume brings none of it back.
 const {generation}=await a.owner('/api/pane/publishers');await a.owner('/api/pane/publishers/stop',{generation})
 assert.match(await a.page('/app/sites'),/Opening hours, planned for [\s\S]*?Agents were stopped/)
 await a.owner('/api/pane/publishers/resume',{generation:(await a.owner('/api/pane/publishers')).generation})
 now=start+9*day+60_000;await tick()
 assert.match(await publicly('hours'),/Autumn hours/)

 // Fifty dates that fell, all due earlier, do not push the one that was agreed off the lists.
 const {pending:gutters}=await ask(await draft({slug:'gutters',title:'Gutters',body:'We clear gutters.'}),at(19));await a.answer(gutters)
 const {columns}=await a.db.prepare("SELECT group_concat(name) AS columns FROM pragma_table_info('pane_publisher_schedules') WHERE name NOT IN ('id','version')").first()
 await a.db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<50) INSERT INTO pane_publisher_schedules(id,version,${columns})
  SELECT 'fell-'||i,version+1000+i,${columns} FROM n,(SELECT * FROM pane_publisher_schedules WHERE state='cancelled' AND reason IS NOT NULL ORDER BY rowid DESC LIMIT 1)`).run()
 assert.deepEqual((await dates()).filter(([,state])=>state==='agreed'),[['Gutters','agreed']]);assert.match(await a.page('/app/sites'),/Gutters · Goes public/)
 await a.db.prepare("DELETE FROM pane_publisher_schedules WHERE id LIKE 'fell-%'").run()

 // A new page whose day the owner declined, or below never answered, does not go out with the next piece of work.
 const drafted=async()=>(await a.owner('/api/pane')).draft.site.pages.map(page=>page.slug)
 const {pending:secret}=await ask(await draft({slug:'secret',title:'Secret',body:'Not yet.'}),at(18));assert.equal((await a.answer(secret,'reject')).state,'rejected')

 // A request that ends before its date without an answer says until when it needs the yes, and stays on the list as not published.
 const {document:rules}=await a.owner('/agents/api/policy')
 await a.owner('/agents/api/policy',{document:{...rules,rules:rules.rules.map(rule=>rule.id==='ask'?{...rule,wait:'P1D'}:rule)}},'PUT')
 const {pending:open}=await ask(await draft({slug:'visits',title:'Visits',body:'We come by.'}),at(20)),{expires_at}=(await a.owner('/agents/api/approvals/'+open)).approval
 assert.ok(!(await drafted()).includes('secret'))
 assert.deepEqual((await status()).dates.filter(({what})=>what==='Visits').map(({answerBy,state})=>[answerBy,state]),[[expires_at,'waits for a yes']])
 assert.match(await a.page('/app/sites'),/Visits, planned for [\s\S]*?It needs your yes before /)
 now+=2*day;assert.ok((await ask(await draft({slug:'team',title:'Team',body:'Two people.'}),at(20))).pending);assert.ok(!(await drafted()).includes('visits'));assert.equal(await a.db.prepare("SELECT json_type(saved,'$.args') AS carried FROM agent_door_approvals WHERE id=?").bind(open).first('carried'),null,'What it carried is gone by now')
 assert.deepEqual((await status()).dates.filter(({what})=>what==='Visits').map(({state,why})=>[state,why]),[['dropped','Nobody said yes in time.']])
 assert.match(await a.page('/app/sites'),/not published<\/strong>[\s\S]*Visits, planned for [\s\S]*?Nobody said yes in time\./)
 now+=15*day;assert.ok(!(await dates()).some(([what])=>what==='Visits'))
}
