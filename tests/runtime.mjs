import {createHash} from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, readdir, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
import { readArchive } from '@runeditrun/rer/modules/portability'
const require=createRequire(await realpath('node_modules/wrangler/package.json'))
const {Miniflare,convertV4MiniflareOptions}=require('miniflare')
const {unstable_splitSqlQuery}=require('wrangler')
export const origin='http://127.0.0.1:8787'
export const settings={AUTH_ORIGIN:origin,AUTH_LOCAL:'true',OWNER_EMAIL:'owner@example.test',SESSION_SECRET:'test-session-key-'.repeat(4),SETUP_TOKEN:'test-setup-key-'.repeat(4),INSTALLATION_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),MAIL_PROVIDER:'development',MAIL_FROM:'pane@example.test'}

// Compile immutable setup inputs once per test file. No database, Worker or
// archive is shared across runtimes.
const {outputFiles}=await require('esbuild').build({
 entryPoints:['tests/fixture-worker.mjs'],platform:'neutral',format:'esm',bundle:true,write:false
})
const fixtureScript=outputFiles[0].text
const migrations=new Map()
for(const name of (await readdir('migrations/core')).filter(n=>n.endsWith('.sql')).sort()) {
 const sql=await readFile('migrations/core/'+name,'utf8')
 migrations.set(name,unstable_splitSqlQuery(sql).filter(q=>q.trim()))
}
/** One module of the product, for a rule that no request reaches because an earlier one already refuses it. */
export async function productModule(path) {
 const {outputFiles}=await require('esbuild').build({entryPoints:[path],platform:'node',format:'esm',bundle:true,write:false})
 return import('data:text/javascript,'+encodeURIComponent(outputFiles[0].text))
}

// Weak keys tie the private service to exactly the DB returned by this runtime.
const fixtures=new WeakMap()
async function fixture(db,action,input={}) {
 const response=await fixtures.get(db).fetch('http://fixture/',{method:'POST',body:JSON.stringify({action,...input})})
 if(!response.ok)throw Error(await response.text())
 return response
}
export async function migrate(db,include=()=>true) {
 const batches=[]
 for(const [name,queries] of migrations)if(include(name))batches.push(queries)
 await fixture(db,'migrate',{batches})
}
/** The archive as the file a person keeps, or as an earlier release without that table made it. */
export async function exportBytes(db,without) { return new Uint8Array(await (await fixture(db,'export',{without})).arrayBuffer()) }
export async function exportData(db) {
 const records=[]
 for await(const record of readArchive((await fixture(db,'export')).body))records.push(record)
 return {manifest:records[0],parts:records.filter(record=>record.kind==='part'),closing:records.at(-1)}
}
function restoreOptions({contentHash,archiveHash},later) {
 return {contentHash,archiveHash,laterJournal:later?.manifest}
}
export async function restore(db,{manifest,parts,closing},later) {
 const response=await fixture(db,'restore',{manifest,parts,options:restoreOptions(closing,later)})
 return response.json()
}
// The comments journey specifically requires staging to succeed before it
// asserts rejection at finalization. Reopen that job by its durable ID.
export async function stageRestore(db,{manifest,parts,closing}) {
 const id=await (await fixture(db,'stage',{manifest,parts})).json()
 return async later=>{
  const response=await fixture(db,'finalize',{id,options:restoreOptions(closing,later)})
  return response.json()
 }
}

export async function runtime({bindings={},outboundService,observeOutbound,cf,turnstile,isolatedLive=false,now,installation,company,server='dist/server'}={}) {
 const config=JSON.parse(await readFile(resolve(server,'wrangler.json'),'utf8'))
 const files=[config.main,...(await readdir(server,{recursive:true})).filter(n=>n.endsWith('.js')&&n!==config.main)]
 const modules=files.map(path=>({type:'ESModule',path:resolve(server,path)}))
 // What rer setup writes into src/first-run.json and src/branding.json before the build. The first start runs the built hook on them.
 if(company){
  const {colour,...details}=company
  let source=await readFile(modules[0].path,'utf8')
  for(const [built,given] of [['Reflect.get(first_run_default, "content")',JSON.stringify(details)],...(colour?[['primaryColor: "#E8176E"',`primaryColor: ${JSON.stringify(colour)}`]]:[])]){
   const [before,after,...more]=source.split(built)
   if(after===undefined||more.length)throw Error('The built Worker no longer reads its company details in one place.')
   source=before+given+after
  }
  modules[0].contents=source
 }
 // The test-only subclass inspects custody after real public submissions; it adds no product route.
 // An optional clock pins only this isolated Worker; ordinary fixtures keep the native clock.
 // A streamed body is a client still uploading: its response reports how many body bytes the Worker read first.
 modules.unshift({type:'ESModule',path:resolve(server,'__test-entry.mjs'),contents:'const NativeDate=Date; let testNow; class TestDate extends NativeDate { constructor(...args){super(...(args.length?args:[testNow]))} static now(){return testNow} }; import app, {PaneLive as ProductPaneLive} from "./index.js"; export class PaneLive extends ProductPaneLive { async syntheticStored(){return [...(await this.ctx.storage.list()).entries()]} }; const streamed=({head,chunk,count,tail},read)=>{ let sent=-1; return new ReadableStream({pull(controller){ const part=sent<0?head:sent<count?chunk:sent===count?tail:null; sent++; if(part===null)return controller.close(); const bytes=new TextEncoder().encode(part); read.bytes+=bytes.byteLength; controller.enqueue(bytes); }}); }; export default { async scheduled(controller,env,context) { return app.scheduled(controller,env,context); }, async fetch(request,env,context) { const input=await request.json(),read={bytes:0}; if(input.now!==undefined){testNow=input.now;globalThis.Date=TestDate} if(input.bodyBase64)input.init.body=Uint8Array.from(atob(input.bodyBase64),c=>c.charCodeAt(0)); const targetRequest=new Request(input.url,input.stream?{...input.init,body:streamed(input.stream,read)}:input.init); if(input.cf)Object.defineProperty(targetRequest,"cf",{value:input.cf}); const response=await app.fetch(targetRequest,env,context); if(!input.stream)return response; const headers=new Headers(response.headers); headers.set("x-test-body-read",String(read.bytes)); return new Response(response.body,{status:response.status,headers}); } }'})
 // Archive journeys share the native CLI's canonical persistence and applied migrations.
 const shared={compatibilityDate:'2026-09-08',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:installation?'local-foundation-only':'pane-test'}}
 const mf=new Miniflare(convertV4MiniflareOptions({
  ...(installation?{resourcePersistencePath:resolve(installation,'.wrangler/state/v3')}:{}),
  workers:[
   {...shared,modules,modulesRoot:resolve(server),...(isolatedLive?{durableObjects:{PANE_LIVE:{className:'PaneLive',useSQLite:true}}}:{}),bindings:{...settings,TURNSTILE_SITE_KEY:'synthetic-pane-1',TURNSTILE_SECRET:'synthetic-pane-2',...bindings},outboundService:async request=>{if(observeOutbound)await observeOutbound(request.clone());if(new URL(request.url).hostname==='challenges.cloudflare.com'){const form=await request.formData(),token=String(form.get('response')??''),proof=/^synthetic-pane-3:([a-f0-9]{64})$/.exec(token);return turnstile?turnstile(request,form):Response.json({success:token==='synthetic-pane-3'||!!proof,hostname:new URL(bindings.AUTH_ORIGIN??origin).hostname,action:'pane-contact',cdata:proof?.[1]??createHash('sha256').update('contact').digest('hex')})}if(outboundService)return outboundService(request);throw Error('Unexpected outbound request: '+new URL(request.url).origin)}},
   {...shared,name:'fixture',modules:true,script:fixtureScript,outboundService:()=>{throw Error('Unexpected fixture network request')}}
  ]
 }))
 let db
 try {
  db=await mf.getD1Database('DB')
  fixtures.set(db,await mf.getWorker('fixture'))
  if(!installation)await migrate(db)
 }catch(e){await mf.dispose();throw e}
 return {mf,db,request:async(path,{stream,...options}={})=>{
  const target=new URL(path,origin)
  let bodyBase64
  if(options.body instanceof FormData){const serialized=new Request(target.href,{method:options.method??'POST',body:options.body});options.headers={...options.headers,'Content-Type':serialized.headers.get('content-type')};bodyBase64=Buffer.from(await serialized.arrayBuffer()).toString('base64')}
  else if(options.body instanceof Uint8Array)bodyBase64=Buffer.from(options.body).toString('base64')
  return mf.dispatchFetch('http://localhost/__test_dispatch',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify({now:typeof now==='function'?now():now,cf,stream,bodyBase64,url:target.href,init:{...options,headers:{Host:target.host,'CF-Connecting-IP':'127.0.0.1',...options.headers},...(options.body?{body:String(options.body)}:{})}})})
 }}
}

// Inspect retained state after exercising ordinary import, editor and publication doors.
export async function moveInSnapshot(db) {
 const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE 'ik_%' OR name IN ('pane_revisions','pane_state','pane_approvals','pane_import_targets')) ORDER BY name").all()).results
 return Object.fromEntries(await Promise.all(tables.map(async({name})=>[name,(await db.prepare('SELECT * FROM "'+name+'"').all()).results.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))])))
}
