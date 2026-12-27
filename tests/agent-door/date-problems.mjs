import assert from 'node:assert/strict'
import {ok,ownerAlone} from './own-keys.mjs'

const day=86_400_000,minute=60_000

/** Nobody has other words for the planned pages, and still they cannot go out as agreed: the owner changed the currency, or went back to
 * a website without the form. Both sides read it before the day, and what the owner puts right goes out after all. */
export async function dateProblems(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),{agent}=await a.makeKey('Webmaster','work',90),at=days=>new Date(start+days*day).toISOString()
 const publicly=async(slug='')=>(await a.request('/site'+(slug&&'/'+slug))).text(),tick=async()=>assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 const status=async()=>ok(await agent('pane.site.status')),prepare=async(site,tool='pane.site.prepare_pages')=>ok(await agent.act(tool,{version:(await status()).version,site}))
 const publish=async site=>{const {version,id}=await prepare(site);ok(await agent.act('pane.site.publish',{version,revision:id}))}
 const plan=async(site,when)=>{const {version,id}=await prepare(site);assert.equal((await agent.act('pane.site.schedule',{version,revision:id,at:when})).state,'scheduled')}
 const owner=async change=>{
  const {draft}=await a.owner('/api/pane'),site=structuredClone(draft.site);change(site)
  await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane/prepare',{site,base:draft.id})).id})
 }
 const currency=code=>owner(site=>{site.locale={locale:'en-US',phoneFormat:'US',addressFormat:'US',weekStart:0,...site.locale,currency:code}})
 const prices=cents=>({slug:'prices',title:'Prices',body:'Per visit.',business:{hours:['','','','','','',''],prices:[{label:'Up to 20 windows',cents}],phone:'',street:'',city:'',region:'',postal:'',country:''}})
 const dates=async()=>(await status()).dates.map(({what,state,problem,why})=>[what,state,problem??why])
 const {id:older}=await prepare({name:'Harrow Lane',description:'Window cleaning.',pages:[{slug:'home',title:'Clear windows',body:'We clean windows.'},prices(20000),{slug:'quote',title:'Quote',body:'Ask us.'}]},'pane.site.prepare')
 ok(await agent.act('pane.site.publish',{version:(await status()).version,revision:older}))
 await publish({forms:[{id:'quote-form',name:'Quote',submit:'Send',confirmation:'Thank you.',fields:[{key:'name',type:'text',label:'Name',required:true},{key:'email',type:'email',label:'Email',required:true},{key:'note',type:'message',label:'Message',required:true}]}],pages:[{slug:'home',title:'Clear windows',body:'We clean windows and gutters.',formId:'quote-form'}]})

 for(const when of [2,4])await plan({pages:[prices(24000+when)]},at(when)),when===2&&(now=start+2*day+minute,await tick(),assert.match(await publicly('prices'),/\$240\.02/))
 await plan({pages:[{slug:'home',title:'Clear windows',body:'Open in spring.',formId:'quote-form'}]},at(4))
 await plan({pages:[{slug:'quote',title:'Quote',body:'Ask us here.',formId:'quote-form'}]},at(6))
 // Another currency holds back the page with new prices, and only that one.
 await currency('GBP')
 const told=await dates(),find=(list,title)=>list.find(([what])=>what===title)
 assert.match(find(told,'Prices')[2],/^Its prices were written in USD, and the website now shows GBP\. It will not go public while this is so/)
 assert.deepEqual(find(told,'Clear windows'),['Clear windows','agreed',undefined]);assert.equal(find(told,'Prices')[1],'agreed')
 assert.match(await a.page('/app/sites'),/Prices · Planned for <time[^<]*<\/time>\. <strong>It will not go public while this is so:<\/strong> Its prices were written in USD/)
 now=start+4*day+minute;await tick()
 assert.match(await publicly('prices'),/240\.02/);assert.doesNotMatch(await publicly('prices'),/240\.04/);assert.match(await publicly(),/Open in spring/)
 assert.deepEqual(find(await dates(),'Prices').slice(0,2),['Prices','dropped']);assert.match(find(await dates(),'Prices')[2],/written in another currency/)

 // An older version without the form comes back. The page that shows the form says so, and goes out once the newer one is back.
 const {live}=await a.owner('/api/pane');await a.owner('/api/pane/rollback',{revision:older})
 assert.match(find(await dates(),'Quote')[2],/^It needs something that is no longer on the website, such as the form it shows\./)
 await a.owner('/api/pane/rollback',{revision:live.id})
 assert.deepEqual(find(await dates(),'Quote'),['Quote','agreed',undefined])
 now=start+6*day+minute;await tick();assert.match(await publicly('quote'),/Ask us here/)
}

/** The website around an agreed page changes, and now only the owner may publish it. Every key of the same person reads that before the day, whatever
 * that key may do itself. What the owner puts right goes out as agreed, and only what stays closed falls. */
export async function dateScope(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),{agent}=await a.makeKey('Webmaster','work',90),{agent:reader}=await a.makeKey('Reader','look',90)
 const status=async(from=agent)=>ok(await from('pane.site.status')),dates=async from=>Object.fromEntries((await status(from)).dates.map(({what,state,problem})=>[what,[state,problem]]))
 const prepare=async(site,tool='pane.site.prepare_pages')=>ok(await agent.act(tool,{version:(await status()).version,site}))
 const plan=async(slug,body,formId)=>{const {version,id}=await prepare({pages:[{slug,title:slug[0].toUpperCase()+slug.slice(1),body,...(formId?{formId}:{})}]});return agent.act('pane.site.schedule',{version,revision:id,at:new Date(start+2*day).toISOString()})}
 // From the live website: the draft holds what still waits for a yes.
 const owner=async change=>{
  const {draft,live}=await a.owner('/api/pane'),site=structuredClone(live.site);change(site)
  await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane/prepare',{site,base:draft.id})).id})
 }
 const deals=folders=>site=>{site.access={mode:'open',title:'Coming soon',message:'',folders,members:[]}}
 const first=await prepare({name:'Harrow Lane',description:'Window cleaning.',forms:[{id:'quote-form',name:'Quote',submit:'Send',confirmation:'Thank you.',fields:[{key:'email',type:'email',label:'Email',required:true}]}],
  pages:[{slug:'home',title:'Clear windows',body:'We clean windows.',formId:'quote-form'},{slug:'offers',title:'Offers',body:'None.'},{slug:'about',title:'About',body:'Two people.'},{slug:'winter',title:'Winter',body:'Later.'}]},'pane.site.prepare')
 ok(await agent.act('pane.site.publish',{version:first.version,revision:first.id}))
 await owner(site=>{site.folders=['Deals'];site.pages.find(page=>page.slug==='offers').folder='Deals'})
 for(const args of [['offers','Spring offers.'],['summer','Ask us here.','quote-form'],['about','Three people.']])assert.equal((await plan(...args)).state,'scheduled')
 const {document}=await a.owner('/agents/api/policy');await a.owner('/agents/api/policy',{document:{...document,rules:[{id:'ask',class:'live',do:'approval',approver:['role:owner'],wait:'P30D'},...document.rules]}},'PUT')
 const {pending}=await plan('winter','Ask us then.','quote-form')
 assert.deepEqual(Object.values(await dates()),[['agreed',undefined],['agreed',undefined],['agreed',undefined],['waits for a yes',undefined]])

 await owner(site=>{deals({Deals:{mode:'members'}})(site);site.forms[0].fields.push({key:'plan',type:'file',label:'Plan',help:'',placeholder:'',required:false})})
 const kept=async()=>JSON.stringify((await a.db.prepare('SELECT s.*,c.version AS now FROM pane_publisher_schedules s,pane_agent_control c ORDER BY s.id').all()).results),stored=await kept(),told=await dates()
 for(const page of ['Offers','Summer','Winter'])assert.ok(told[page][1],page)
 assert.equal(told.Winter[0],'waits for a yes')
 assert.deepEqual(told.About,['agreed',undefined]);assert.equal(told.Offers[0],'agreed')
 assert.deepEqual(await dates(reader),told);assert.equal(await kept(),stored)
 assert.equal((await a.request('/app/sites',{headers:{Cookie:a.cookie}})).status,200)
 assert.equal((await a.answer(pending)).state,'refused')

 await owner(deals({}));assert.deepEqual((await dates()).Offers,['agreed',undefined])
 now=start+2*day+minute;await a.request('/site')
 assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 assert.match(await (await a.request('/site/offers')).text(),/Spring offers/);assert.match(await (await a.request('/site/about')).text(),/Three people/)
 assert.equal((await a.request('/site/summer')).status,404);assert.equal((await dates()).Summer[0],'dropped')
}
