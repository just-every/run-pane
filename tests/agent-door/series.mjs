import assert from 'node:assert/strict'
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs'
import {ok,ownerAlone} from './own-keys.mjs'

const day=86_400_000,minute=60_000
const said='We clean windows.',note=' Closed over Easter.',course=' Ladder course on 22 March.'

/** One page that changes on several days: a note goes up, a line joins it, the note comes down. One yes sets all of it. */
export async function series(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),key=await a.makeKey('Webmaster','work',90),{agent}=key,at=(days,minutes=0)=>new Date(start+days*day+minutes*minute).toISOString()
 const publicly=async(slug='')=>(await a.request('/site'+(slug&&'/'+slug))).text(),tick=async()=>assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 const status=async()=>ok(await agent('pane.site.status')),dates=async()=>(await status()).dates.map(({what,plannedFor,state})=>[what,plannedFor,state])
 const home=(...lines)=>({slug:'home',title:'Clear windows',body:said+lines.join('')}),contact=body=>({slug:'contact',title:'Contact us',body})
 const draft=async(...pages)=>ok(await agent.act('pane.site.prepare_pages',{version:(await status()).version,site:{pages}}))
 const ask=async(...days)=>{
  const last=days.at(-1)
  return agent.act('pane.site.schedule',{version:last[0].version,revision:last[0].id,at:last[1],before:days.slice(0,-1).map(([{id},when])=>({revision:id,at:when}))})
 }
 const easter=async()=>[await draft(home(note)),await draft(home(note,course)),await draft(home(course))]
 const planned=async(from,step=1)=>{
  const days=(await easter()).map((version,index)=>[version,at(from+index*step)]),asked=await ask(...days)
  assert.equal((await a.answer(asked.pending)).state,'executed');return days
 }
 const why=async()=>(await status()).dates.filter(({state})=>state==='dropped').map(({plannedFor,why})=>[plannedFor,why])
 const {version}=ok(await agent('pane.site.pages'))
 const first=ok(await agent.act('pane.site.prepare',{version,site:{name:'Harrow Lane',description:'Window cleaning.',pages:[home(),contact('Write to us.')]}}))
 ok(await agent.act('pane.site.publish',{version:first.version,revision:first.id}))
 const {document}=await a.owner('/agents/api/policy')
 await a.owner('/agents/api/policy',{document:{...document,rules:[{id:'ask',class:'live',do:'approval',approver:['role:owner'],wait:'P30D'},...autonomousPolicy().rules]}},'PUT')

 // Another page in only one of the days, days out of order and a day that changes nothing are refused before anybody is asked.
 const one=await draft(home(note)),two=await draft(home(note,course),contact('Closed over Easter.')),refused=async(...days)=>{const {error,result}=await ask(...days);assert.equal(error,'request_invalid');return result.content[0].text}
 assert.match(await refused([one,at(2)],[two,at(3)]),/Day 2 changes Contact us, and day 1 does not\. All days of a series must change the same pages and settings\..* give it its own date/)
 assert.match(await refused([one,at(3)],[two,at(2)]),/Day 2 is not later than day 1/)
 assert.match(await refused([two,at(2)],[two,at(3)]),/Day 2 changes nothing/)
 assert.equal((await status()).dates.length,0)
 ok(await agent.act('pane.site.prepare_pages',{version:(await status()).version,site:{pages:[home(),contact('Write to us.')]}}))
 // What the owner publishes while the agent prepares is not taken back by a day that was made before it.
 const early=await draft(home(note)),{live:was}=await a.owner('/api/pane'),phone=structuredClone(was.site);phone.pages.find(page=>page.slug==='contact').body='Phone us.'
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane/prepare',{site:phone,base:early.id})).id})
 assert.match(await refused([early,at(2)],[await draft(home(note,course)),at(3)]),/Day 2 changes Contact us, and day 1 does not/)

 // The owner reads every day with what it changes against the day before, and both sides see all days while they wait.
 const days=(await easter()).map((version,index)=>[version,at(index+1)]),{pending}=await ask(...days)
 const {items}=(await a.owner('/agents/api/approvals/'+pending)).approval.summary,line=start=>items.findIndex(item=>item.startsWith(start))
 assert.match(items[0],/^Change the same pages on 3 days, with one yes$/);assert.match(items[1],/^It needs your yes before day 1/)
 for(const [index,[{id}]] of days.entries())assert.match(items[line(`See day ${index+1} first: `)],new RegExp('/preview/'+id+'$'))
 const part=index=>items.slice(line(`Day ${index} of 3: `),index<3?line(`Day ${index+1} of 3: `):undefined).join('\n')
 assert.match(part(1),/Closed over Easter/);assert.doesNotMatch(part(1),/Ladder course/);assert.match(part(2),/Ladder course/);assert.match(part(3),/Against day 2[\s\S]*Closed over Easter/)
 const all=state=>days.map(([,when])=>['Clear windows',when,state])
 assert.deepEqual(await dates(),all('waits for a yes'))
 assert.equal((await a.page('/app/sites')).match(/Clear windows, planned for /g).length,3)
 const look=async()=>{for(const [index,[{id}]] of days.entries()){
  const {pages}=ok(await agent('pane.site.preview',{revision:id})),text=await (await a.request(pages.find(page=>page.slug==='home').url)).text()
  assert.deepEqual([text.includes(note.trim()),text.includes(course.trim())],[[true,false],[true,true],[false,true]][index])
 }}
 await look()
 // The owner goes on from the last of the drafts before the yes. Their page is no part of the series.
 const {draft:newest}=await a.owner('/api/pane'),more=structuredClone(newest.site);more.pages.find(page=>page.slug==='contact').body='Call us.';await a.owner('/api/pane/prepare',{site:more,base:newest.id})
 const {did}=await a.answer(pending);assert.match(did,/^3 days are set, the first on .*, the last on .*\. Only a change to one of the same pages or settings ends them, and then all that are still ahead\.$/)
 assert.deepEqual(await dates(),all('agreed'));await look()
 const {schedules}=ok(await agent('pane.site.schedules')),head=schedules.find(plan=>!plan.follows)
 assert.deepEqual(schedules.map(({at,state,follows})=>[at,state,follows]),[[at(3),'scheduled',head.id],[at(2),'scheduled',head.id],[at(1),'scheduled',undefined]])
 assert.match(await a.page('/app/sites'),/when one of them falls, the later ones fall with it/)
 // Only the first day can be taken back, and with it go all. It is not replaced alone.
 assert.equal((await agent.act('pane.site.cancel_schedule',{id:schedules[0].id})).error,'changed')
 assert.match((await agent.act('pane.site.schedule',{version:days[2][0].version,revision:days[2][0].id,at:at(3),replace:head.id})).result.content[0].text,/cannot be replaced alone/)
 assert.match((await ask(days[0],days[1],[days[2][0],at(4)])).result.content[0].text,/already has other days/)
 // Nothing goes out early with the owner's own page.
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane')).draft.id})
 assert.match(await publicly('contact'),/Call us/);assert.doesNotMatch(await publicly(),/Easter|Ladder/);assert.deepEqual(await dates(),all('agreed'))

 now=start+day+minute;await tick();assert.match(await publicly(),/Closed over Easter/);assert.doesNotMatch(await publicly(),/Ladder/)
 assert.deepEqual(await dates(),all('agreed').slice(1));await tick();assert.doesNotMatch(await publicly(),/Ladder/)
 now=start+2*day+minute;await tick();assert.match(await publicly(),/Easter[\s\S]*Ladder/)
 now=start+3*day+minute;await tick();assert.match(await publicly(),/Ladder/);assert.doesNotMatch(await publicly(),/Easter/);assert.match(await publicly('contact'),/Call us/)
 assert.deepEqual(await dates(),[]);assert.deepEqual(ok(await agent('pane.site.schedules')).schedules.map(({state})=>state),['published','published','published'])
 const publish=async(...lines)=>{const {version,id}=await draft(home(...lines)),{pending}=await agent.act('pane.site.publish',{version,revision:id});assert.equal((await a.answer(pending)).state,'executed')},restore=()=>publish()
 await restore()

 // The website was down: two days that both came due go out one after the other, never in one go. A day that is too late takes the later ones along.
 const near=(await easter()).map((version,index)=>[version,at(4,index*5)]);await a.answer((await ask(...near)).pending)
 now=start+4*day+6*minute;await tick();assert.doesNotMatch(await publicly(),/Ladder/);assert.match(await publicly(),/Easter/)
 await tick();assert.match(await publicly(),/Easter[\s\S]*Ladder/)
 now=start+4*day+26*minute;await tick();assert.match(await publicly(),/Easter[\s\S]*Ladder/)
 assert.deepEqual(await why(),[[near[2][1],'The website could not publish it at its time.']])
 await restore()
 // Each day still ahead is told with its own day and the reason, the later ones as days that were to follow. Before the first day, the one
 // that would only bring back what is public anyway is no loss.
 const gone=async(from,reason,count=3)=>{
  const told=(await why()).filter(([when])=>when>=at(from)&&when<at(from+1))
  assert.deepEqual(told.map(([when,why])=>[when,why.startsWith('It was to follow an earlier day of the same series'),why.endsWith(reason)]),Array.from({length:count},(_,index)=>[at(from,(index+3-count)*60),index+3-count>0,true]),JSON.stringify(told))
 }
 const hours=async from=>planned(from,1/24),changed='changed after this was planned, so it was dropped.'

 // An edit of the page by the owner, a version put back, a new plan and a stop each end every day still ahead, and all are told.
 await hours(5);const {draft:theirs}=await a.owner('/api/pane'),edited=structuredClone(theirs.site);edited.pages.find(page=>page.slug==='home').body='We clean windows and frames.'
 await a.owner('/api/pane/prepare',{site:edited,base:theirs.id});await gone(5,changed)
 assert.equal((await a.page('/app/sites')).match(/<li>Clear windows, planned for <time[^<]*<\/time>\. (?:It was to follow an earlier day|The same page or entry was changed after)/g).length,3)
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane')).draft.id})
 await hours(6);const {history,version:nowAt}=await status(),older=history.find(({revision})=>revision===first.id)
 await a.answer((await agent.act('pane.site.rollback',{version:nowAt,revision:older.revision})).pending);await gone(6,changed)
 await hours(7);const other=await draft(home(' Open on Sundays.')),{pending:anew}=await agent.act('pane.site.schedule',{version:other.version,revision:other.id,at:at(7,30)});await a.answer(anew)
 // The new plan takes the place of the first day. What was to follow after it is still missing.
 await gone(7,changed,2)
 const stop=async()=>{for(const verb of ['stop','resume'])await a.owner('/api/pane/publishers/'+verb,{generation:(await a.owner('/api/pane/publishers')).generation})}
 await stop();await hours(8);await stop();await gone(8,'Agents were stopped, which ends every date they had set.')
 // The same days planned anew, each a little earlier, leave none of the old ones missing.
 await planned(8-1/48,1/24);assert.deepEqual((await why()).filter(([when])=>when>=at(8)),[]);await stop()
 // A stop also ends what still waits for a yes, one day or several, and it stays on both lists after the request has lost what it carried.
 const asked=await ask(...(await easter()).map((version,index)=>[version,at(9,index*60)])),alone=await draft(contact('Call after ten.')),{pending:other2}=await agent.act('pane.site.schedule',{version:alone.version,revision:alone.id,at:at(9,5)})
 assert.ok(asked.pending&&other2);await stop()
 const ended=async()=>assert.deepEqual((await why()).filter(([when])=>when>=at(9)),[0,5,60,120].map(minutes=>[at(9,minutes),'Agents were stopped, or the access behind the request ended, before a yes could count.']))
 await ended();await tick()
 assert.equal(await a.db.prepare("SELECT json_type(saved,'$.args') AS carried FROM agent_door_approvals WHERE id=?").bind(asked.pending).first('carried'),null)
 await ended();assert.match(await a.page('/app/sites'),/not published<\/strong>[\s\S]*Contact us, planned for [\s\S]*?Agents were stopped, or the access/)
 assert.equal((await a.owner('/agents/api/approvals/'+asked.pending)).approval.state,'refused')
 for(const from of [5,6,7,8])for(const step of [0,1,2]){now=start+from*day+step*60*minute+minute;await tick();assert.doesNotMatch(await publicly(),/Easter|Ladder|Sundays/)}
}

/** Three pages have an agreed date on 15 March, and then two of them need a note from 19 to 30 March. */
export async function seriesOnDate(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),{agent}=await a.makeKey('Webmaster','work',30),march=date=>new Date(start+(date-14)*day).toISOString()
 const publicly=async slug=>(await a.request('/site/'+slug)).text(),tick=async()=>assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 const status=async()=>ok(await agent('pane.site.status')),items=async id=>(await a.owner('/agents/api/approvals/'+id)).approval.summary.items
 const home=(words='')=>({slug:'home',title:'Clear windows',body:said+words}),contact=(words='')=>({slug:'contact',title:'Contact us',body:'Write to us.'+words}),prices=(words='')=>({slug:'prices',title:'Prices',body:'Ask us.'+words})
 const prepare=async site=>ok(await agent.act('pane.site.prepare_pages',{version:(await status()).version,site})),draft=(...pages)=>prepare({pages})
 const ask=(...days)=>{const last=days.at(-1);return agent.act('pane.site.schedule',{version:last[0].version,revision:last[0].id,at:last[1],...(days.length>1?{before:days.slice(0,-1).map(([{id},at])=>({revision:id,at}))}:{})})}
 const refused=async(...days)=>{const {error,result}=await ask(...days);assert.equal(error,'request_invalid');return result.content[0].text}
 const {version}=ok(await agent('pane.site.pages')),first=ok(await agent.act('pane.site.prepare',{version,site:{name:'Harrow Lane',description:'Window cleaning.',pages:[home(),contact(),prices()]}}))
 ok(await agent.act('pane.site.publish',{version:first.version,revision:first.id}))
 const {document}=await a.owner('/agents/api/policy');await a.owner('/agents/api/policy',{document:{...document,rules:[{id:'ask',class:'live',do:'approval',approver:['role:owner'],wait:'P30D'},...autonomousPolicy().rules]}},'PUT')
 const spring=' New for spring.',closed=' Closed for a while.'

 const all=await ask([await draft(home(spring),contact(spring),prices(spring)),march(15)]);assert.equal((await a.answer(all.pending)).state,'executed')
 // The note ends the agreed date, and the answer says how all of it comes back.
 const ended=await draft(home(spring+closed),contact(spring+closed));assert.equal(ended.datesDropped.length,1)
 assert.match(ended.datesNext,/all its days in one pane\.site\.schedule with before, the day it had as the first\. Then prepare every other page/)
 // The third page in the first day only is refused, and the next draft no longer carries it.
 const both=await draft(home(spring),contact(spring),prices(spring)),two=await draft(home(spring+closed),contact(spring+closed))
 assert.match(await refused([both,march(15)],[two,march(19)]),/Day 1 changes Prices, and day 2 does not\..*Your next draft starts from the live website again/)
 // Nor does it carry what the agent had already prepared on top of the last day.
 const wide=await draft(home(spring),contact(spring),prices(spring)),narrow=await draft(home(spring+closed),contact(spring+closed));await draft({slug:'about',title:'About us',body:'Two of us.'})
 assert.match(await refused([wide,march(15)],[narrow,march(19)]),/Day 1 changes Prices, and day 2 does not/)
 const fresh=await draft({slug:'about',title:'About us',body:'Three of us.'}),{draft:next}=await a.owner('/api/pane');assert.equal(next.id,fresh.id)
 assert.doesNotMatch(JSON.stringify(next.site),/New for spring|Closed for a while/)
 await prepare({leaveOut:['about']})
 const days=[[await draft(home(spring),contact(spring)),march(15)],[await draft(home(spring+closed),contact(spring+closed)),march(19)],[await draft(home(spring),contact(spring)),march(30)]]
 // What no yes could set is refused before one is asked for, with the day.
 assert.match(await refused(...days.slice(0,2),[days[2][0],march(60)]),/Your key ends on .*, before day 3\./)
 assert.match(await refused([{id:'mistyped'},march(15)],...days.slice(1)),/Day 1 names no version that you prepared/)
 const series=await ask(...days),before=/^An agreed date for the same pages or settings: .*Prices, .*It has already ended\.$/
 assert.ok((await items(series.pending)).some(line=>before.test(line)),JSON.stringify(series));assert.equal((await a.answer(series.pending)).state,'executed')
 const rest=await ask([await draft(prices(spring)),march(15)]);assert.equal((await a.answer(rest.pending)).state,'executed')
 assert.deepEqual((await status()).dates.map(({what,plannedFor,state})=>[what,plannedFor,state]),[['Clear windows, Contact us',march(15),'agreed'],['Prices',march(15),'agreed'],...[19,30].map(date=>['Clear windows, Contact us',march(date),'agreed'])])
 assert.match(await a.page('/app/publishers'),/Cancel schedule and 2 later days/)
 const later=ok(await agent('pane.site.schedules')).schedules.find(plan=>plan.follows)
 assert.match((await agent.act('pane.site.cancel_schedule',{id:later.id})).result.content[0].text,new RegExp('follows schedule '+later.follows))
 // A page that is new on one day does not leave on the next: nobody is asked.
 const fair=await draft({slug:'fair',title:'Spring fair',body:'Come and see.'}),without=await prepare({leaveOut:['fair']})
 assert.match(await refused([fair,march(16)],[without,march(17)]),/Day 2 takes Spring fair off the website, and only the owner does that/)
 assert.equal((await status()).dates.filter(({state})=>state!=='agreed').length,0)

 const shown=async()=>{const [one,two,three]=await Promise.all(['','contact','prices'].map(publicly));return [one,two,three].map(text=>[/New for spring/.test(text),/Closed for a while/.test(text)])}
 assert.deepEqual(await shown(),[[false,false],[false,false],[false,false]])
 for(const [date,note] of [[15,false],[19,true],[30,false]]){now=start+(date-14)*day+minute;await tick();await tick();assert.deepEqual(await shown(),[[true,note],[true,note],[true,false]],'on '+date+' March')}
 assert.deepEqual((await status()).dates,[])
}

/** What the yes covers, and what ends without one or with the key behind it. */
export async function seriesAuthority(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),key=await a.makeKey('Webmaster','work',90),{agent}=key,at=(days,minutes=0)=>new Date(start+days*day+minutes*minute).toISOString()
 const publicly=async()=>(await a.request('/site')).text(),tick=async()=>assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 const status=async()=>ok(await agent('pane.site.status')),told=async()=>(await status()).dates.map(({plannedFor,state,why})=>[plannedFor,state,why])
 const draft=async page=>ok(await agent.act('pane.site.prepare_pages',{version:(await status()).version,site:{pages:[{slug:'home',title:'Clear windows',...page}]}}))
 const business=cents=>({hours:['','','','','','',''],prices:[{label:'Up to 20 windows',cents}],phone:'',street:'',city:'',region:'',postal:'',country:''})
 const ask=async(from,...pages)=>{
  const days=[];for(const [index,page] of pages.entries())days.push({revision:(await draft(page)).id,at:at(from,index*60)})
  const last=days.pop();return {last:last.revision,...await agent.act('pane.site.schedule',{version:(await status()).version,...last,before:days})}
 }
 const {version}=ok(await agent('pane.site.pages')),first=ok(await agent.act('pane.site.prepare',{version,site:{name:'Harrow Lane',description:'Window cleaning.',pages:[{slug:'home',title:'Clear windows',body:said}]}}))
 ok(await agent.act('pane.site.publish',{version:first.version,revision:first.id}))
 const {document}=await a.owner('/agents/api/policy'),rule=wait=>({id:'ask',class:'live',do:'approval',approver:['role:owner'],wait})
 const policy=async wait=>{const {document:now}=await a.owner('/agents/api/policy');await a.owner('/agents/api/policy',{document:{...now,rules:[rule(wait),...autonomousPolicy().rules]}},'PUT')}
 assert.ok(document);await policy('P30D')

 // A price that stands only on the day in the middle counts at the yes, with its amount.
 const priced=await ask(2,{body:said+note},{body:said+note,business:business(24000)},{body:said,business:null}),{approval}=await a.owner('/agents/api/approvals/'+priced.pending)
 assert.match(JSON.stringify(approval),/"class":"commitment"[^}]*"measure":24000/)
 // A no ends all days, and none of it is part of the next draft.
 assert.equal((await a.answer(priced.pending,'reject')).state,'rejected');assert.deepEqual(await told(),[])
 const {draft:left}=await a.owner('/api/pane');assert.equal(left.id,priced.last)
 const clean=await draft({body:said+' Open on Sundays.'});assert.equal((await a.owner('/api/pane')).draft.id,clean.id)
 assert.equal((await a.owner('/api/pane')).draft.site.pages[0].business,undefined)

 // An owner's change to the page before the yes ends all days: the yes sets none of them.
 const late=await ask(3,{body:said+note},{body:said+note+course}),{draft:newest}=await a.owner('/api/pane'),edited=structuredClone(newest.site);edited.pages[0].body='We clean windows and frames.'
 const lost=async()=>assert.deepEqual((await told()).map(([when,state,why])=>[when,state,/before anybody said yes/.test(why)]),[[at(3),'dropped',true],[at(3,60),'dropped',true]])
 await a.owner('/api/pane/prepare',{site:edited,base:newest.id});await lost()
 // Pressing Approve anyway changes nothing on that list.
 assert.equal((await a.answer(late.pending)).state,'refused');await lost()
 await a.owner('/api/pane/prepare',{site:(await a.owner('/api/pane')).live.site,base:(await a.owner('/api/pane')).draft.id});await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane')).draft.id})

 // A yes that comes after the day itself. One date alone is told in the same way.
 const single=await draft({body:said+note}),{pending:slow}=await agent.act('pane.site.schedule',{version:single.version,revision:single.id,at:at(1)});assert.ok(slow)
 now=start+day+minute;const overdue=async()=>assert.deepEqual((await told()).filter(([when])=>when<at(3)),[[at(1),'dropped','Nobody said yes in time.']])
 await overdue();assert.equal((await a.answer(slow)).state,'refused');await overdue();await tick();assert.doesNotMatch(await publicly(),/Easter/)

 // Nobody answers. When the request is over it has lost what it carried, and every day it asked for is still told.
 await policy('P1D');const quiet=await ask(5,{body:said+note},{body:said+note+course});assert.ok(quiet.pending)
 now+=2*day;await draft({body:said+' Open on Mondays.'})
 assert.deepEqual((await told()).filter(([when])=>when>=at(5)),[[at(5),'dropped','Nobody said yes in time.'],[at(5,60),'dropped','Nobody said yes in time.']])
 await policy('P30D')

 // The owner takes the key back between two days. The later day does not go out, as with one date.
 const agreed=await ask(6,{body:said+note},{body:said+note+course});assert.equal((await a.answer(agreed.pending)).state,'executed')
 now=start+6*day+minute;await tick();assert.match(await publicly(),/Closed over Easter/)
 await key.stop();now=start+6*day+61*minute;await tick();assert.match(await publicly(),/Closed over Easter/);assert.doesNotMatch(await publicly(),/Ladder/)
 assert.match(await a.page('/app/sites'),/Clear windows, planned for <time[^<]*<\/time>\. The agent’s access or the owner’s approval behind it ended/)
}
