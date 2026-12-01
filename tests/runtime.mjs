import {createHash} from 'node:crypto'
import { createRequire } from 'node:module'
import { readFile, readdir, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
const require=createRequire(await realpath('node_modules/wrangler/package.json'))
const {Miniflare,convertV4MiniflareOptions}=require('miniflare')
const {unstable_splitSqlQuery}=require('wrangler')
export const origin='http://127.0.0.1:8787'
export const settings={AUTH_ORIGIN:origin,AUTH_LOCAL:'true',OWNER_EMAIL:'owner@example.test',SESSION_SECRET:'test-session-key-'.repeat(4),SETUP_TOKEN:'test-setup-key-'.repeat(4),INSTALLATION_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),MAIL_PROVIDER:'development',MAIL_FROM:'pane@example.test'}
export async function runtime({bindings={},outboundService,observeOutbound,cf,turnstile,isolatedLive=false,assets=false,now,installation}={}) {
 const config=JSON.parse(await readFile('dist/server/wrangler.json','utf8'))
 const files=[config.main,...(await readdir('dist/server',{recursive:true})).filter(n=>n.endsWith('.js')&&n!==config.main)]
 const modules=files.map(path=>({type:'ESModule',path:resolve('dist/server',path)}))
 // The test-only subclass inspects custody after real public submissions; it adds no product route.
 // An optional clock pins only this isolated Worker; ordinary fixtures keep the native clock.
 // A streamed body is a client still uploading: its response reports how many body bytes the Worker read first.
 modules.unshift({type:'ESModule',path:resolve('dist/server/__test-entry.mjs'),contents:'const NativeDate=Date; let testNow; class TestDate extends NativeDate { constructor(...args){super(...(args.length?args:[testNow]))} static now(){return testNow} }; import app, {PaneLive as ProductPaneLive} from "./index.js"; export class PaneLive extends ProductPaneLive { async syntheticStored(){return [...(await this.ctx.storage.list()).entries()]} }; const streamed=({head,chunk,count,tail},read)=>{ let sent=-1; return new ReadableStream({pull(controller){ const part=sent<0?head:sent<count?chunk:sent===count?tail:null; sent++; if(part===null)return controller.close(); const bytes=new TextEncoder().encode(part); read.bytes+=bytes.byteLength; controller.enqueue(bytes); }}); }; export default { async scheduled(controller,env,context) { return app.scheduled(controller,env,context); }, async fetch(request,env,context) { const input=await request.json(),read={bytes:0}; if(input.now!==undefined){testNow=input.now;globalThis.Date=TestDate} if(input.bodyBase64)input.init.body=Uint8Array.from(atob(input.bodyBase64),c=>c.charCodeAt(0)); const targetRequest=new Request(input.url,input.stream?{...input.init,body:streamed(input.stream,read)}:input.init); if(input.cf)Object.defineProperty(targetRequest,"cf",{value:input.cf}); const response=await app.fetch(targetRequest,env,context); if(!input.stream)return response; const headers=new Headers(response.headers); headers.set("x-test-body-read",String(read.bytes)); return new Response(response.body,{status:response.status,headers}); } }'})
 // Archive journeys share the native CLI's canonical persistence and applied migrations.
 const mf=new Miniflare({...convertV4MiniflareOptions({modules,modulesRoot:resolve('dist/server'),...(assets?{assets:{directory:resolve('dist/server',config.assets.directory),binding:config.assets.binding,routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true}}}:{}),compatibilityDate:'2026-09-08',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:installation?'local-foundation-only':'pane-test'},...(installation?{resourcePersistencePath:resolve(installation,'.wrangler/state/v3')}:{}) ,...(isolatedLive?{durableObjects:{PANE_LIVE:{className:'PaneLive',useSQLite:true}}}:{}),bindings:{...settings,TURNSTILE_SITE_KEY:'synthetic-pane-1',TURNSTILE_SECRET:'synthetic-pane-2',...bindings},outboundService:async request=>{if(observeOutbound)await observeOutbound(request.clone());if(new URL(request.url).hostname==='challenges.cloudflare.com'){const form=await request.formData(),token=String(form.get('response')??''),proof=/^synthetic-pane-3:([a-f0-9]{64})$/.exec(token);return turnstile?turnstile(request,form):Response.json({success:token==='synthetic-pane-3'||!!proof,hostname:new URL(bindings.AUTH_ORIGIN??origin).hostname,action:'pane-contact',cdata:proof?.[1]??createHash('sha256').update('contact').digest('hex')})}if(outboundService)return outboundService(request);throw Error('Unexpected outbound request: '+new URL(request.url).origin)}})})
 let db
 try {
  db=await mf.getD1Database('DB')
  for(const name of (installation?[]:await readdir('migrations/core')).filter(n=>n.endsWith('.sql')).sort()) {
   const queries=unstable_splitSqlQuery(await readFile('migrations/core/'+name,'utf8'))
   await db.batch(queries.filter(q=>q.trim()).map(q=>db.prepare(q)))
  }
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
