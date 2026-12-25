import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {autonomousPolicy} from '../../src/modules/agent-door/conformance/crypto.mjs'
import {ok,ownerAlone} from './own-keys.mjs'

const day=86_400_000
const plain=text=>text.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
const attribute=(tag,name)=>{const found=tag.match(new RegExp('\\s'+name+'="([^"]*)"'));return found?plain(found[1]):undefined}
/** What a browser sends of a form nobody touched: every named field as it stands, with the line ends of a text area. */
function untouched(body){
 return [...body.matchAll(/<(input|textarea|select)\b([^>]*)>(?:([\s\S]*?)<\/\1>)?/g)].flatMap(([,tag,attributes,inner=''])=>{
  const name=attribute(attributes,'name'),type=attribute(attributes,'type')
  if(!name||['submit','button','file'].includes(type)||['checkbox','radio'].includes(type)&&!/\schecked/.test(attributes))return []
  if(tag==='textarea')return [[name,plain(inner).replace(/^\n/,'').replace(/\r?\n/g,'\r\n')]]
  if(tag==='input')return [[name,attribute(attributes,'value')??(type==='checkbox'?'on':'')]]
  const options=[...inner.matchAll(/<option([^>]*)>([^<]*)/g)],chosen=options.find(([,option])=>/\sselected/.test(option))??options[0]
  return [[name,chosen?attribute(chosen[1],'value')??plain(chosen[2]):'']]
 })
}

/** Agents write pages without what Pane's own screens add. An owner who saves in any of them, on another page, changes no planned one. */
export async function editorSaves(t){
 const start=Date.now()+day,began=Date.now();let now=start
 const a=await ownerAlone(t,{now:()=>now+Date.now()-began}),{agent}=await a.makeKey('Webmaster','work'),at=days=>new Date(start+days*day).toISOString()
 const version=async()=>ok(await agent('pane.site.status')).version,ask=async(site,when)=>{
  const draft=ok(await agent.act('pane.site.prepare_pages',{version:await version(),site}))
  return agent.act('pane.site.schedule',{version:draft.version,revision:draft.id,at:when})
 }
 const form=(id,name)=>({id,name,submit:'Send',confirmation:'Thank you.',fields:[{key:'name',type:'text',label:'Name',required:true},{key:'email',type:'email',label:'Email',required:true},{key:'note',type:'message',label:'Message',required:true}]})
 const first=ok(await agent.act('pane.site.prepare',{version:await version(),site:{name:'Harrow Lane',description:'Window cleaning.',forms:[form('quote-form','Quote')],
  pages:[{slug:'home',title:'Clear windows',body:'We clean windows.'},{slug:'contact',title:'Contact us',body:'Write to us.'},{slug:'hours',title:'Opening hours',body:'Winter hours.'},{slug:'prices',title:'Prices',body:'24 dollars.'},{slug:'quote',title:'Quote',body:'Ask us.',formId:'quote-form'}]}}))
 // A website from before the reply sentence existed: the next save in the editor gives its contact page one.
 const older=JSON.parse((await a.db.prepare('SELECT site FROM pane_revisions WHERE id=?').bind(first.id).first()).site),contact=older.pages.find(page=>page.slug==='contact');assert.ok(contact.replySentence);delete contact.replySentence
 await a.db.prepare('UPDATE pane_revisions SET site=?,hash=? WHERE id=?').bind(JSON.stringify(older),createHash('sha256').update(JSON.stringify(older)).digest('hex'),first.id).run()
 ok(await agent.act('pane.site.publish',{version:first.version,revision:first.id}))

 // Two dates are set and two wait for a yes, one of them for a page that is not on the website yet.
 assert.equal((await ask({pages:[{slug:'hours',title:'Opening hours',body:'Spring hours.\n\nSee “Prices” & more.',links:[{label:'Prices',url:'/site/prices'}],search:{title:'Our hours',description:'When we are open.'}}]},at(3))).state,'scheduled')
 assert.equal((await ask({pages:[{slug:'contact',title:'Contact us',body:'Call us in spring.'}]},at(4))).state,'scheduled')
 const {document}=await a.owner('/agents/api/policy')
 await a.owner('/agents/api/policy',{document:{...document,rules:[{id:'ask',class:'live',do:'approval',approver:['role:owner'],wait:'P30D'},...autonomousPolicy().rules]}},'PUT')
 const {pending:quote}=await ask({forms:[{...form('quote-form','Quote'),submit:'Ask now'}],pages:[{slug:'quote',title:'Quote',body:'Ask us in spring.',formId:'quote-form'}]},at(5))
 const {pending:course}=await ask({forms:[form('course-form','Course')],pages:[{slug:'course',title:'Spring course',body:'Ladders for beginners.',formId:'course-form'}]},at(6))
 const dates=async()=>ok(await agent('pane.site.status')).dates.map(({what,state})=>[what,state]),stand=(await dates()).map(([what,state])=>[what,state])
 assert.deepEqual(stand,[['Opening hours','agreed'],['Contact us','agreed'],['Quote','waits for a yes'],['Spring course','waits for a yes']])

 const post=async(action,fields)=>{
  const answer=await a.request(action,{method:'POST',headers:{Cookie:a.cookie,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString()})
  assert.equal(answer.status,303,action+' '+(answer.ok?'':(await answer.text()).slice(0,300)))
 }
 /** Opens a screen, sends one of its forms as it stands but for these fields, and looks at every date. */
 const save=async(screen,action,changed={},which=()=>true)=>{
  const before=(await a.owner('/api/pane')).draft.id,forms=[...(await a.page(screen)).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].filter(([,tag])=>attribute(tag,'action')===action).map(([,,body])=>untouched(body)).filter(which)
  assert.ok(forms.length,screen+' has no form for '+action)
  await post(action,[...forms[0].filter(([name])=>!(name in changed)),...Object.entries(changed)])
  assert.notEqual((await a.owner('/api/pane')).draft.id,before,screen+' saved nothing');assert.deepEqual(await dates(),stand,screen+' '+action)
 }
 await save('/app?page=prices','/app/prepare')
 // The front page brings the settings along: name, menus, language, look, redirects, goals and what is measured.
 await save('/app?page=home','/app/prepare',{'page.home.body':'We clean windows and gutters.'})
 await save('/app/canvas?page=prices','/app/prepare')
 await save('/app/sites','/app/access',{title:'We open soon'})
 const {fields}=form('offer-form','Offer')
 await save('/app/sites','/app/forms',{formName:'Offer',submitLabel:'Send',confirmation:'Thank you.',fields:JSON.stringify(fields)},form=>!form.some(([name,value])=>name==='formId'&&value))
 await save('/app?page=prices','/app/component-create',{componentName:'Our prices'})
 await save('/app?page=prices','/app/prepare',{'page.prices.title':'Price list'})
 // Public now, with what the screens added to every page.
 await a.owner('/api/pane/publish',{revision:(await a.owner('/api/pane')).draft.id})
 assert.deepEqual((await dates()).slice(0,3),stand.slice(0,3))
 assert.equal((await a.answer(quote)).state,'executed')
 const publicly=async slug=>(await a.request('/site/'+slug)).text(),tick=async()=>assert.equal((await(await a.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')
 assert.match(await publicly('hours'),/Winter hours/);assert.match(await publicly('contact'),/Write to us/);assert.match(await publicly('quote'),/Ask us\./)
 now=start+3*day+60_000;await tick();now=start+4*day+60_000;await tick();now=start+5*day+60_000;await tick()
 assert.match(await publicly('hours'),/Spring hours/);assert.match(await publicly('contact'),/Call us in spring/);assert.match(await publicly('quote'),/Ask us in spring/)
 // What the owner wrote meanwhile stays, and so does what the screens gave each page.
 assert.match(await publicly('prices'),/Price list/)
 const {live}=await a.owner('/api/pane'),write=live.site.pages.find(page=>page.slug==='contact')
 assert.deepEqual(live.site.pages.filter(page=>page.id!==page.slug),[]);assert.equal(write.kind,'contact');assert.ok(write.replySentence)
}
