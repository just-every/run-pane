// Pass the saved dist/server directory from 5efdc470. Both builds share
// disposable D1 storage and exercise the same signed page and UTC day.
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runtime,origin,settings,migrate} from './runtime.mjs'

const previous=process.argv[2]
assert.ok(previous,'Supply the built 0042 Worker directory')
const installation=await mkdtemp(join(tmpdir(),'pane-device-upgrade-'))
const day='2032-03-01', window='?from='+day+'&to='+day
let app,cookie
async function open(server){
 await app?.mf.dispose()
 app=await runtime({installation,server,now:Date.parse(day+'T12:00:00Z')})
}
const post=(path,body)=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(body)})
const read=async(query=window)=>{
 const response=await app.request('/api/pane/outcomes'+query,{headers:{Cookie:cookie}})
 assert.equal(response.status,200)
 return response.json()
}
async function pair(agent){
 const html=await (await app.request('/site/contact?utm_campaign=winter')).text()
 const fields=Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([,name,value])=>[name,value]))
 const headers={Origin:origin,'User-Agent':agent}
 assert.equal((await app.request('/site/visit',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Pane-Render':fields['pane-render']},body:'{"path":"contact"}'})).status,204)
 const body=new URLSearchParams({...fields,name:'Synthetic',email:'visitor@example.test',message:'Question','cf-turnstile-response':'synthetic-pane-3'})
 assert.equal((await app.request('/site/contact',{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded'},body})).status,303)
}
try{
 await open(previous)
 await migrate(app.db,name=>name<'0043')
 cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 site.analyticsCampaigns=['winter']
 const revision=(await (await post('/api/pane/prepare',{site})).json()).id
 assert.equal((await post('/api/pane/publish',{revision})).status,200)
 await pair('iPhone')
 const prior=await read()
 assert.deepEqual(prior.totals,{visits:1,inquiries:1,rate:1})
 await migrate(app.db,name=>name==='0043_device_outcomes.sql')
 await open()
 assert.deepEqual(await read(),prior)
 const split=window+'&breakdown=device'
 assert.deepEqual((await read(split)).missingDevice,{visits:1,inquiries:1})
 await pair('Macintosh')
 const upgraded=await read()
 await open(previous)
 assert.deepEqual(await read(),upgraded)
 assert.equal((await app.request('/api/pane/outcomes'+split,{headers:{Cookie:cookie}})).status,400)
 await pair('Macintosh')
 const rolledBack=await read()
 await open()
 assert.deepEqual(await read(),rolledBack)
 await pair('iPhone')
 const result=await read(split)
 assert.deepEqual(result.totals,{visits:4,inquiries:4,rate:1})
 assert.deepEqual(result.totals,(await read()).totals)
 assert.deepEqual(result.missingDevice,{visits:2,inquiries:2})
 assert.ok(result.rows.every(row=>row.revisionId===revision && row.campaign==='winter'))
 assert.deepEqual(result.rows.map(row=>[row.device,row.visits,row.inquiries,row.forms[0].inquiries,row.rate]),[[null,2,2,2,null],['desktop',1,1,1,1],['phone',1,1,1,1]])
 assert.deepEqual((await read('?breakdown=device')).rows,result.rows)
 console.log('0042 → 0043 → 0042 → 0043 passed. Four visits and four inquiries, two of each without device attribution.')
}finally{
 await app?.mf.dispose()
 await rm(installation,{recursive:true,force:true})
}
