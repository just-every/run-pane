// The world around move-in-week.mjs: the owner, visitors, the mail provider's
// network edge and the clock. The Worker, its storage and the helper are real.
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {migrate,runtime,settings} from './runtime.mjs'
import {movingDay,people} from './move-in-company.mjs'

export const trial='https://tamarack-pane.workers.example',domain='https://www.tamarackhearth.example'

export async function openMove({server='dist/server',helper='scripts/pane.mjs'}={}){
 const home=await mkdtemp(join(tmpdir(),'pane-move-')),deliveries=[],calls=[]
 let now=movingDay,site=trial,app,cookie
 async function start(){
  app=await runtime({server,installation:home,isolatedLive:true,now:()=>now,
   bindings:{AUTH_ORIGIN:site,AUTH_LOCAL:'false',OWNER_EMAIL:'ingrid@tamarackhearth.example',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-80',MAIL_FROM:'office@tamarackhearth.example'},
   outboundService:async request=>{const {personalizations:[{to:[{email}]}],subject}=await request.json();deliveries.push({at:new Date(now).toISOString(),to:email,subject});return new Response(null,{status:202})}})
 }
 const loopback=createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk)
  const {host,connection,...headers}=req.headers
  const response=await app.request(site+req.url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined})
  res.writeHead(response.status,{'content-type':response.headers.get('content-type')??'text/plain'}).end(Buffer.from(await response.arrayBuffer()))
 })
 await new Promise(resolve=>loopback.listen(0,'127.0.0.1',resolve))
 const local='http://127.0.0.1:'+loopback.address().port

 /** The owner's own browser. Every use is a step only a person may take. */
 async function owner(path,body){
  const response=await app.request(site+path,{redirect:'manual',method:body?'POST':'GET',headers:{Origin:site,Cookie:cookie??'','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
  if(path==='/auth/bootstrap')cookie=response.headers.get('set-cookie').split(';')[0]
  const text=await response.text()
  if(response.status>=400)throw Error('Owner '+path+' '+response.status+' '+text)
  return /^[{[]/.test(text)?JSON.parse(text):text
 }
 async function grant(file,path,body){
  const issued=await owner(path,body)
  await writeFile(join(home,file),issued.token,{mode:0o600})
  return issued
 }
 /** The shipped helper, run as an agent runs it: command, flags, its own token file. */
 async function agent(file,command,flags={}){
  const args=[command]
  for(const [key,value] of Object.entries(flags)){
   if(value!==null&&typeof value==='object'){await writeFile(join(home,key+'.json'),JSON.stringify(value),{mode:0o600});args.push('--'+key,join(home,key+'.json'))}
   else args.push('--'+key,String(value))
  }
  const route='--import=data:text/javascript,'+encodeURIComponent(`const send=fetch;globalThis.fetch=(url,init)=>send(String(url).replace(${JSON.stringify(site)},${JSON.stringify(local)}),init)`)
  const {code=0,stdout,stderr}=await new Promise(resolve=>execFile('node',[helper,...args,'--origin',site,'--token-file',join(home,file)],
   {env:{...process.env,NODE_OPTIONS:route},maxBuffer:1e8},(error,stdout,stderr)=>resolve({code:error?.code,stdout,stderr})))
  const value=stdout?JSON.parse(stdout):{error:stderr.match(/Error: (.*)/)?.[1]??stderr}
  calls.push({file,command,flags:Object.keys(flags),exit:code,bytes:stdout.length,...(value.error?{error:value.error}:{})})
  return {exit:code,...value}
 }
 async function tick(){
  await app.request(site+'/health')
  const result=await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})
  if(result.outcome!=='ok')throw Error('Cron '+result.outcome)
 }
 /** Follow an address as a browser does and say where it ends. */
 async function visit(path,hops=0){
  const response=await app.request(new URL(path,site).href,{redirect:'manual',headers:{'CF-Connecting-IP':'198.51.100.7'}})
  const location=response.headers.get('location')
  if(location&&response.status<400&&response.status>=300&&hops<5){
   const target=new URL(location,new URL(path,site))
   if(target.origin!==site)return {status:response.status,hops:hops+1,end:target.href,html:''}
   return visit(target.pathname+target.search+target.hash,hops+1)
  }
  return {status:response.status,hops,end:path,type:response.headers.get('content-type')??'',policy:response.headers.get('content-security-policy')??'',html:await response.text()}
 }
 async function send(path,values){
  const page=await visit(path),action=page.html.match(/<form method="post"[^>]*action="([^"]+)"/)?.[1]
  if(!action)return {status:'no form',end:page.end}
  const fields={...values,idempotency:crypto.randomUUID(),'cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update(page.html.match(/data-form="([^"]+)"/)?.[1]??'contact').digest('hex'),'pane-render':page.html.match(/name="pane-render" value="([^"]+)"/)?.[1]??''}
  const response=await app.request(site+action,{method:'POST',redirect:'manual',headers:{Origin:site,'CF-Connecting-IP':'203.0.113.9','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString()})
  return {status:response.status,end:action,id:fields.idempotency,...(response.status===303?{}:{body:(await response.text()).slice(0,300)})}
 }
 async function close(){loopback.close();await app.mf.dispose();await rm(home,{recursive:true,force:true})}
 try{
  await start();await migrate(app.db)
  await owner('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:people.owner})
 }catch(error){await close();throw error}
 return {home,deliveries,calls,owner,grant,agent,tick,visit,send,close,
  get db(){return app.db},get site(){return site},
  clock:()=>new Date(now),at:time=>{now=Date.parse(time)},pass:minutes=>{now+=minutes*60000},
  /** The owner's switch: PUBLIC_ORIGIN and a deploy, then the domain record. Data stays where it is. */
  async switchTo(origin){await app.mf.dispose();site=origin;await start()}}
}
