// Pass the 0.1.16 dist/server directory. Reuse one installation and migrate only once.
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {migrate,origin,runtime,settings} from './runtime.mjs'

const parent=process.argv[2]
assert.ok(parent,'Supply the saved 0.1.16 server directory')
const installation=await mkdtemp(join(tmpdir(),'pane-measure-'))
let app,cookie
async function open(server){
 await app?.mf.dispose()
 app=await runtime({server,installation,isolatedLive:true})
}
const post=(path,body,headers={})=>app.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
async function api(path,body,status=200){
 const url='/api/pane'+path,headers={Cookie:cookie}
 const response=await (body?post(url,body,headers):app.request(url,{headers}))
 assert.equal(response.status,status,path)
 return response.json()
}
const report=()=>api('/analytics')
const publish=revision=>api('/publish',{revision})
const page=async path=>(await app.request('/site/'+path)).text()
const proof=html=>html.match(/data-render="([^"]+)"/)[1]
async function event(html,path,goal,status=204){
 const response=await post('/site/visit'+(goal?'/goal':''),{path,goal},{'X-Pane-Render':proof(html)})
 assert.equal(response.status,status)
}
const fixture=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
const goals=Array.from({length:13},(_,i)=>({name:'Partner '+i,type:'outbound',page:i%2?'home':'services',target:'shop'+i+'.example.org'}))
const labels=Array.from({length:33},(_,i)=>'Fair '+i)
const prepare=(goals,analyticsCampaigns,status)=>api('/prepare',{site:{...fixture,goals,analyticsCampaigns}},status)
try{
 await open(parent)
 await migrate(app.db)
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 let small
 for(const offset of [0,1]){
  small=await prepare(goals.slice(offset,offset+12),labels.slice(offset,offset+32))
  await publish(small.id)
  const html=await page('services?utm_campaign=Fair+1')
  await event(html,'services')
  await event(html,'services','partner-2')
 }
 assert.match((await prepare(goals,[],400)).error,/12 conversion goals/)
 assert.match((await prepare([],labels,400)).error,/32 approved/)
 const original=await report()
 assert.equal(original.goals.find(g=>g.id==='partner-2').conversions,2)
 console.log('0.1.16 delivered both 12/32 subsets and refused each union separately.')

 await open()
 assert.deepEqual(await report(),original)
 const overBudget=['Fair '.repeat(351000)]
 assert.match((await prepare([],overBudget,400)).error,/1.75 MB/)
 const overRequest={site:{...fixture,analyticsCampaigns:['Fair '.repeat(361000)]}}
 assert.equal((await post('/api/pane/prepare',overRequest,{Cookie:cookie,'Content-Length':String(Buffer.byteLength(JSON.stringify(overRequest)))})).status,413)
 // Small enough on the wire but generated IDs make this single D1 binding too large.
 const oversized=Array.from({length:6000},(_,i)=>({name:'山'.repeat(52)+i,type:'outbound',target:'example.org',page:'home'}))
 assert.ok(Buffer.byteLength(JSON.stringify({site:{...fixture,goals:oversized}}))<1800000)
 assert.match((await prepare(oversized,[],400)).error,/2 MB D1/)
 assert.equal((await api('')).draft.id,small.id)
 const union=await prepare(goals,labels)
 await publish(union.id)
 const services=await page('services?utm_campaign=Fair+32')
 await event(services,'services')
 await event(services,'services','partner-12')
 const combined=await report()
 assert.equal(combined.goals.length,13)
 assert.deepEqual(combined.goals[12].byCampaign[0],{label:'Fair 32',visits:1,conversions:1})
 assert.equal(combined.goals[2].conversions,2)

 // Exercise both editor fields beyond their old text limits and a page whose
 // signed list of IDs alone would exceed the 16,384-character reader limit.
 const many=Array.from({length:260},(_,i)=>'Workshop '+i+' '+'山'.repeat(25))
 const campaigns=Array.from({length:400},(_,i)=>'Workshop '+i)
 const text=many.map((name,i)=>name+(i%2?' | form | contact':' | outbound | contact | shop'+i+'.example.org')).join('\n')
 const editor=await app.request('/app/autosave',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({base:union.id,goals:text,analyticsCampaigns:campaigns.join('\n')})})
 assert.equal(editor.status,200)
 const wide=await editor.json()
 assert.deepEqual(wide.site.goals.map(g=>g.name),many)
 assert.deepEqual(wide.site.analyticsCampaigns,campaigns)
 await publish(wide.id)
 const html=await page('contact?utm_campaign=Workshop+399')
 assert.ok(proof(html).length<=16384)
 assert.ok(Buffer.byteLength(JSON.stringify(wide.site.goals.map(g=>g.id)))>16384)
 assert.ok(html.includes(many.at(-1))&&html.includes(campaigns.at(-1)))
 await event(html,'contact')
 const click=wide.site.goals.at(-2).id
 await event(html,'contact',click)
 await event(html,'contact',wide.site.goals.at(-1).id,400)
 await event(html,'services',click,400)
 await event(html.replaceAll(proof(html),proof(html)+'x'),'contact',click,400)
 const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,key,value])=>[key,value]))
 const submit=()=>app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({...fields,name:'Synthetic visitor',email:'visitor@example.test',message:'Private inquiry','cf-turnstile-response':'synthetic-pane-3'})})
 assert.equal((await submit()).status,303)
 const compatible=await prepare(small.site.goals,small.site.analyticsCampaigns)
 await publish(compatible.id)
 await open()
 await event(html,'contact',click)
 await event(html,'contact','partner-12',400)
 const drain=async()=>assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime:Date.now(),cron:'* * * * *'})).outcome,'ok')
 await drain()
 await api('/rollback',{revision:wide.id})
 const measured=await report()
 assert.equal(measured.goals.length,260)
 assert.ok(measured.goals.every((g,i)=>g.visits===1&&g.conversions===(i%2?1:g.id===click?2:0)))
 assert.doesNotMatch(JSON.stringify(measured),/Private inquiry|visitor@example|idempotency|shop258/)
 await api('/messages/erase',{id:fields.idempotency})
 assert.equal((await submit()).status,303)
 await drain()
 assert.deepEqual(await report(),measured)
 assert.equal((await api('')).messages.length,0)
 console.log('260 goals, 400 labels, delayed click, queued form, erasure and replay kept exact counts.')

 // The parent can read raw snapshots but cannot normalize the expanded draft.
 // Keep both latest draft and live compatible and leave larger history intact.
 await api('/rollback',{revision:compatible.id})
 const before=await report(),history=(await api('')).approvals
 assert.equal((await api('')).draft.id,compatible.id)
 await open(parent)
 assert.deepEqual(await report(),before)
 assert.deepEqual((await api('')).approvals,history)
 assert.equal((await api('/prepare',{site:wide.site},400)).error,'Use up to 32 approved business campaign names.')
 await event(await page('services?utm_campaign=Fair+1'),'services','partner-2')
 const reversed=await report()
 assert.equal(reversed.goals.find(g=>g.id==='partner-2').conversions,3)
 await open()
 assert.deepEqual(await report(),reversed)
 assert.deepEqual((await api('')).approvals,history)
 await api('/rollback',{revision:wide.id})
 assert.deepEqual(await report(),measured)
 assert.ok((await page('contact')).includes(many.at(-1)))
 assert.equal((await api('')).messages.length,0)
 console.log('0.1.16 counted on compatible live and draft. Return preserved both histories and public delivery.')
}finally{
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
