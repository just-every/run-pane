import assert from 'node:assert/strict'
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs'

const ok=result=>{assert.ok(!result.isError&&!result.pending,JSON.stringify(result));return result}
const details={name:'Tidewrack Canvas',about:'Boat covers in Nelson.',timeZone:'Pacific/Auckland',locale:'en-NZ',currency:'NZD',offers:[{name:'Boat cover',price:1450}],hours:{mon:'07:30-16:00'}}
const facts={hours:['','07:30-16:00','','','','',''],prices:[{label:'Cover up to 6 metres',cents:145000}],phone:'+64 3 555 0172',street:'14 Wharf Lane',city:'Nelson',region:'',postal:'7010',country:'New Zealand'}
const site={name:'Tidewrack Canvas',description:'Boat covers and sail repair.',pages:[
 {slug:'home',title:'Canvas that stands up to salt',body:'We sew covers.',links:[{label:'Boat covers',url:'/site/boat-covers'}]},
 {slug:'boat-covers',title:'Boat covers',kind:'service',body:'We measure at the marina.',business:facts},
 {slug:'contact',title:'Ask us',body:'Tell us what you need.'}]}

/** The owner says: show me before it goes live. Setup gets the company's details with draft, and the agent writes the site. */
export async function firstWebsite(t,company){
 const a=await company(t,{company:{...details,draft:true,colour:'#1F5A6B'}}),{agent,act}=a
 const visitor=async path=>{const r=await a.request(path);return [r.status,await r.text()]}
 assert.match((await visitor('/site'))[1],/This website is getting ready/)
 const [,about]=await visitor('/site/about')
 assert.match(about,/This website is getting ready/);assert.doesNotMatch(about,/Boat covers in Nelson/)
 assert.equal((await a.db.prepare('SELECT COUNT(*) AS n FROM pane_approvals').first()).n,0,'Nothing of the first pages is public')

 const start=ok(await agent('pane.site.pages'))
 assert.deepEqual([start.currency,start.site.pages.map(page=>page.slug)],['NZD',['home','about','services','hours','contact']])
 assert.match(start.setup,/Nobody published it\. Your first prepare replaces all of its pages/)
 const refused=await act('pane.site.prepare',{version:start.version,site:{...site,pages:[{...site.pages[1],kind:'contact'}]}})
 assert.match(refused.result.content[0].text,/can only have the kind service/)
 // The first draft also holds what its links and reports need. A goal can stand only on a page of this draft, not on one it replaces.
 const goal={name:'Cover request',type:'form',page:'contact'},counted={campaigns:['launch-letter'],goals:[goal]}
 const gone=await act('pane.site.prepare',{version:start.version,site:{...site,...counted,goals:[{...goal,page:'services'}]}})
 assert.match(gone.result.content[0].text,/goals\[0\]: choose an existing public page/)
 const first=ok(await act('pane.site.prepare',{version:start.version,site:{...site,...counted}}))
 const seen=ok(await agent('pane.site.preview',{revision:first.id}))
 assert.match(await (await a.request(seen.pages[0].url)).text(),/<html lang="en-NZ"/)
 assert.equal(new URL(seen.forOwner.url).pathname,'/preview/'+first.id)
 assert.match(seen.forOwner.note,/pane\.site\.publish, Pane can ask them for their own yes/)
 assert.match(await (await a.request(seen.forOwner.url,{headers:{Cookie:a.cookie}})).text(),/Canvas that stands up to salt/)
 assert.doesNotMatch(await (await a.request(seen.forOwner.url,{redirect:'manual'})).text(),/Canvas that stands up to salt/,'Only somebody who signs in')
 // Before anything is live the owner reads on Sites what the draft sets besides its pages.
 assert.match(await (await a.request('/app/sites',{headers:{Cookie:a.cookie}})).text(),/Also sets for the whole website:<\/p><ul><li>Conversion goals: Cover request<\/li><li>Campaign names in reports: launch-letter<\/li>/)
 const stored=async()=>JSON.parse((await a.db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()).site)
 const kept=await stored()
 assert.deepEqual([kept.pages.map(page=>page.slug),kept.locale.locale,kept.locale.currency,kept.automations.timeZone],[['home','boat-covers','contact'],'en-NZ','NZD','Pacific/Auckland'],'Only the company’s own pages, in its language and currency')
 // From then on it is the agent's draft, and an unnamed page stays. A page goes back as it was read.
 const {site:read}=ok(await agent('pane.site.pages')),cover=read.pages.find(page=>page.slug==='boat-covers')
 assert.equal(cover.kind,'service');assert.deepEqual([read.campaigns,read.goals],[counted.campaigns,counted.goals])
 const second=ok(await act('pane.site.prepare',{version:first.version,site:{pages:[{slug:'home',body:'We sew covers and mend sails.'},cover]}}))
 assert.equal((await stored()).pages.length,3)
 assert.match((await visitor('/site'))[1],/This website is getting ready/)
 // A stop ends that draft. The next one still starts from what setup knew.
 const controls=async verb=>a.owner('/api/pane/publishers/'+verb,{generation:(await a.owner('/api/pane/publishers')).generation})
 await controls('stop');await controls('resume')
 const again=ok(await agent('pane.site.pages'));assert.ok(again.setup&&again.version>second.version)
 const last=ok(await act('pane.site.prepare',{version:again.version,site}))
 assert.deepEqual([(await stored()).locale.currency,(await stored()).styles.primary],['NZD','#1f5a6b'],'The company keeps its money and its colour')
 ok(await act('pane.site.publish',{version:last.version,revision:last.id}))
 const [,page]=await visitor('/site/boat-covers')
 assert.match(page,/Nelson 7010/)
 assert.match(page,/\$1,450\.00/);assert.doesNotMatch(page,/US\$/)
}

/** One person pressed send twice. Both inquiries stay, and the later one names the first. */
export async function sentTwice(t,company){
 const a=await company(t),{agent}=a
 await agent.policy(autonomousPolicy())
 const write=(id,email,message,minute)=>a.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)').bind(id,'Anahera Wood',email,message,`2026-12-20T10:0${minute}:00.000Z`).run()
 await write('one','anahera@example.test','The leech of my sail is torn.',1)
 await write('other','anahera@example.test','And do you make covers?',2)
 await write('two','anahera@example.test','The leech of my sail is torn.',3)
 await write('someone','lea@example.test','The leech of my sail is torn.',4)
 await write('three','anahera@example.test','The leech of my sail is torn.',5)
 const same=items=>Object.fromEntries(items.map(item=>[item.id,item.sameAs]))
 assert.deepEqual(same(ok(await agent('pane.inquiries.list')).items),{one:null,other:null,two:'one',someone:null,three:'one'})
 assert.deepEqual(same(ok(await agent('pane.inquiries.list',{limit:1})).items),{three:'one'},'Also when the first one is on another page of the list')
}
