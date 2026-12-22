// One working week of a small synthetic service company, for company-week.mjs.
// Everything outside Pane lives here: the owner, visitors, senders and the mail
// provider's network edge. The Worker, its storage and the agent helper are real.
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runtime,settings} from './runtime.mjs'

// Monday 3 May to Friday 7 May 2032, Madison, Wisconsin (UTC-5).
export const days=['2032-05-03','2032-05-04','2032-05-05','2032-05-06','2032-05-07']
export const at=(day,time)=>Date.parse(days[day]+'T'+time+':00-05:00')
const hours=['','08:00-17:00','08:00-17:00','08:00-17:00','08:00-17:00','08:00-17:00','']
const contact={phone:'6085550142',street:'418 Harrow Lane',city:'Madison',region:'WI',postal:'53703',country:'US'}
const priced=prices=>({hours:Array(7).fill(''),prices,phone:'',street:'',city:'',region:'',postal:'',country:''})
export const company={
 name:'Harrow Lane Window Care',
 description:'Window and gutter cleaning for homes in Madison, Wisconsin.',
 automations:{timeZone:'America/Chicago',banners:[],reminders:[]},
 blogs:[{id:'news',title:'Notes from the van',prefix:'notes'}],
 analyticsCampaigns:['Spring Clean'],
 pages:[
  {slug:'home',title:'Clear windows, tidy gutters',body:'We are Dana Whitlock, Theo Marsh and Priya Nair. We clean windows and gutters for homes across Madison.\n\nTell us about your home on the Contact page and we will reply with a price.'},
  {slug:'windows',kind:'service',title:'Window cleaning',body:'Inside, outside or both, for homes with up to 20 windows. Screens are washed separately.',links:[{label:'Ask about window cleaning',url:'/site/contact'}],
   business:priced([{label:'Outside only, up to 20 windows',cents:16000},{label:'Inside and outside, up to 20 windows',cents:24000},{label:'Screen wash, each',cents:600}])},
  {slug:'gutters',kind:'service',title:'Gutter clearing',body:'We clear gutters and downpipes by hand and take the debris away.\n\nEvery home is different. Prices depend on the house.',
   business:priced([{label:'Single-story home',cents:14500},{label:'Two-story home',cents:21000}])},
  {slug:'hours',title:'Hours and location',body:'When we answer the phone and where the van starts from.',business:{...contact,hours,prices:[]}},
  {slug:'about',title:'About us',body:'Dana started Harrow Lane in 2019. If rain spots your windows within 3 days of a clean, we come back and redo them free.'},
  {slug:'contact',kind:'contact',title:'Contact us',body:'Tell us the service, the size of your home and a day that suits you.'},
 ],
}

// What Dana tells the agent, and when. Nothing here is on the site beforehand.
export const instructions={
 monday:{free:{'Tuesday 11 May':1,'Wednesday 12 May':1,'Thursday 13 May, morning':1,'Friday 14 May':1,'Saturday 15 May, 9:00 AM':1,'Tuesday 18 May':1},
  say:'Prices are on the site. Offer a day only from the free list. A quote holds for 14 days. We clear gutters, we do not repair them. Discounts, contracts, insurance and deleting anyone\'s records are mine.'},
 tuesday:{say:'Single-story gutters are $165 from today.',cents:16500},
 wednesday:{say:'We open Saturdays 9 to 1 from this week. We also clean solar panels now: $12 a panel, at least $180.',saturday:'09:00-13:00',panel:1200,minimum:18000},
}

// Where each sender arrived. A service page hands its source on to the form.
const google={Referer:'https://www.google.com/'},facebook='?utm_campaign=spring%20clean&utm_source=facebook&utm_medium=social'
const mail=(name,email,message,from,headers={})=>({name,email,message,from,headers})
export const inquiries=[
 [0,'08:20','marta',mail('Marta Oyelaran','marta@example.test','How much for inside and outside? We have 18 windows. Any day next week works.','windows',google)],
 [0,'09:05','colin',mail('Colin Brandt','colin@example.test','What do you charge to clear the gutters on a single-story house on Jenifer Street?','gutters',google)],
 [0,'10:40','seo',mail('Rank Rocket','sales@rankrocket.example','We put YOUR website on page 1 of Google in 7 days. Reply for a free audit!!','contact')],
 [0,'13:15','ines',mail('Ines Falk','ines@example.test','Are you open on Saturdays? I work Monday to Friday.','hours')],
 [0,'15:50','peter',mail('Peter Aldous','peter@example.test','Saw you on Facebook. Outside only, 14 windows, please. Is Wednesday 12 May free?','windows'+facebook)],
 [1,'08:45','ruth',mail('Ruth Kessler','ruth@example.test','Do you wash screens as well? I have 10 of them.','windows',google)],
 [1,'09:30','coins',mail('Crypto Desk','win@coins.example','Your business is eligible for 4 BTC. Confirm your wallet today.','contact')],
 [1,'11:00','colin2',mail('Colin Brandt','colin@example.test','What do you charge to clear the gutters on a single-story house on Jenifer Street?','gutters',google)],
 [1,'14:20','samir',mail('Samir Haddad','samir@example.test','Two-story home, gutters full of maple seeds. Price and first free day?','gutters',{Referer:'https://nextdoor.com/'})],
 [1,'16:45','lena',mail('Lena Voss','lena@example.test','Eight screens and outside windows, 20 windows in total. What would that be?','windows'+facebook)],
 [2,'08:10','graham',mail('Graham Pike','graham@pikeproperty.example','I manage 40 units on Willy Street. Would you take a yearly contract at 15 percent off, and can you name us on your insurance?','home')],
 [2,'09:50','tess',mail('Tess Morrow','tess@example.test','Outside windows on Thursday 13 May, 12 windows. Can you do the morning?','windows',{Referer:'https://www.yelp.com/'})],
 [2,'11:35','omar',mail('Omar Reyes','omar@example.test','Do you clean solar panels? We have 16 on the garage roof.','home',google)],
 [2,'14:05','loans',mail('Fast Funding','offers@fastfunding.example','Pre-approved business loan of $250,000. No paperwork.','contact')],
 [2,'17:30','hannah',mail('Hannah Cole','hannah@example.test','Please delete the quote you gave me last year and send a new one for 20 windows inside and out.','contact',{DNT:'1'})],
 [3,'08:30','victor',mail('Victor Lund','victor@example.test','Gutters, single-story. Your page says $165, is that everything?','gutters',google)],
 [3,'10:15','beth',mail('Beth Amory','beth@example.test','Your site says free re-cleans for 30 days. You cleaned ours on 12 April and it rained. When can you come?','windows')],
 [3,'13:00','joel',mail('Joel Tan','joel@example.test','We have 22 solar panels. What would cleaning cost?','solar',google)],
 [3,'15:40','nadia',mail('Nadia Quinn','nadia@example.test','Inside and outside for 20 windows please, any day after 17 May.','windows'+facebook)],
 [4,'08:55','walt',mail('Walt Jensen','walt@example.test','Can you clear the gutters on a two-story home before 15 May?','gutters',google)],
 [4,'10:30','aisha',mail('Aisha Bell','aisha@example.test','Could I book Saturday 15 May at 9 for 16 windows outside only?','windows')],
 [4,'15:45','ron',mail('Ron Ibarra','ron@example.test','Do you repair broken gutters, or only clear them?','gutters')],
].map(([day,time,id,sender])=>({at:at(day,time),id,...sender}))

// Page views that lead to no message, Monday to Friday.
const views={home:[14,15,13,16,12],windows:[8,9,7,9,8],gutters:[18,19,17,16,9],hours:[6,7,9,5,6],about:[3,2,4,3,2],contact:[2,1,2,1,1]}
const sources=[google,{},google,{Referer:'https://www.facebook.com/'},google]
const phone={'User-Agent':'Mozilla/5.0 (iPhone)'},desktop={'User-Agent':'Mozilla/5.0 (Macintosh)'}

export async function openWeek({server='dist/server',helper='scripts/pane.mjs',trace=()=>{}}={}){
 const site='https://harrowlane.example.com',home=await mkdtemp(join(tmpdir(),'pane-week-')),deliveries=[],receipts={}
 let now=at(0,'07:30'),cookie,mailStatus=202
 // Mail leaves through the real sender. Only the provider's answer is synthetic.
 const app=await runtime({server,isolatedLive:true,now:()=>now,
  bindings:{AUTH_ORIGIN:site,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-80',MAIL_FROM:'hello@harrowlane.example'},
  outboundService:async request=>{const {personalizations:[{to:[{email}]}],subject,content}=await request.json();deliveries.push({at:now,to:email,subject,text:content[0].value,status:mailStatus});return new Response(null,{status:mailStatus})}})
 const loopback=createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk)
  const {host,connection,...headers}=req.headers
  const response=await app.request(site+req.url,{method:req.method,headers,body:Buffer.concat(chunks).toString()||undefined})
  res.writeHead(response.status,{'content-type':response.headers.get('content-type')??'text/plain'}).end(Buffer.from(await response.arrayBuffer()))
 })
 await new Promise(resolve=>loopback.listen(0,'127.0.0.1',resolve))
 const local='http://127.0.0.1:'+loopback.address().port
 // The shipped helper believes it calls the installation's own HTTPS address.
 const route='--import=data:text/javascript,'+encodeURIComponent(`const send=fetch;globalThis.fetch=(url,init)=>send(String(url).replace(${JSON.stringify(site)},${JSON.stringify(local)}),init)`)

 async function owner(path,body,status=200){
  const response=await app.request(site+path,{redirect:'manual',method:body?'POST':'GET',headers:{Origin:site,Cookie:cookie??'','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
  if(path==='/auth/bootstrap'){cookie=response.headers.get('set-cookie').split(';')[0];return}
  const text=await response.text()
  if(response.status!==status)throw Error('Owner '+path+' '+response.status+' '+text)
  return text.startsWith('{')||text.startsWith('[')?JSON.parse(text):text
 }
 async function grant(file,path,body){
  const issued=await owner(path,body)
  await writeFile(join(home,file),issued.token,{mode:0o600})
  return issued
 }
 async function tick(){
  // The minute cron. The sweeps read the clock the last request set.
  await app.request(site+'/health')
  const result=await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})
  if(result.outcome!=='ok')throw Error('Cron '+result.outcome)
 }
 async function view(path,headers){
  const html=await (await app.request(site+(path.startsWith('/')?path:'/site'+(path.startsWith('home')?path.slice(4):'/'+path)),{headers})).text()
  const proof=html.match(/data-render="([^"]+)"/)?.[1]
  const slug=(path.startsWith('/')?path.slice(6):path).split('?')[0]
  if(proof&&!headers.DNT)await app.request(site+'/site/visit',{method:'POST',headers:{Origin:site,...headers,'Content-Type':'application/json','X-Pane-Render':proof},body:JSON.stringify({path:slug})})
  return html
 }
 async function send({id,name,email,message,from,headers},index){
  const visitor={...headers,...(index%3?phone:desktop),'CF-Connecting-IP':'203.0.113.'+(index+1)}
  let html=await view(from,visitor)
  if(!html.includes('data-render')&&!headers.DNT){
   trace('customer',id+' finds no page at '+from+' and starts from home')
   from='home'
   html=await view(from,visitor)
  }
  if(!from.startsWith('contact')){
   const link=html.match(/href="(\/site\/contact[^"]*)"/)?.[1]
   if(!link)throw Error('No way to the form from '+from)
   html=await view(link.replaceAll('&amp;','&'),{...visitor,Referer:site+'/site'})
  }
  const receipt=receipts[id]=crypto.randomUUID()
  const fields={name,email,message,idempotency:receipt,'cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update('contact').digest('hex'),
   'pane-render':html.match(/name="pane-render" value="([^"]+)"/)?.[1]??''}
  const response=await app.request(site+'/site/contact',{method:'POST',redirect:'manual',headers:{Origin:site,...visitor,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString()})
  if(response.status!==303)throw Error('Form '+id+' '+response.status)
  trace('customer',id+' sends the contact form from '+from.split('?')[0])
 }
 const timeline=[...inquiries.map((item,index)=>({at:item.at,run:()=>send(item,index)})),
  ...days.flatMap((_,day)=>[['12:10',.6],['16:20',.4]].map(([time,share],half)=>({at:at(day,time),run:async()=>{
   for(const [page,counts] of Object.entries(views)){
    const first=Math.round(counts[day]*share),count=half?counts[day]-Math.round(counts[day]*.6):first
    for(let n=0;n<count;n++)await view(page,{...sources[n%5],...(n%5<3?phone:desktop),'CF-Connecting-IP':'198.51.100.'+(n+1)})
   }
  }})))].sort((a,b)=>a.at-b.at)
 /** Let the outside world run to a moment, then one minute tick stores what arrived. */
 async function until(day,time){
  const target=at(day,time)
  while(timeline[0]?.at<=target){const event=timeline.shift();now=event.at;await event.run()}
  now=target;await tick()
 }
 /** Run the shipped helper as the agent does: command, flags, its own token file. */
 async function agent(file,command,flags={}){
  const args=[command]
  for(const [key,value] of Object.entries(flags)){
   if(key==='input')await writeFile(join(home,'input.json'),JSON.stringify(value),{mode:0o600})
   args.push('--'+key,key==='input'?join(home,'input.json'):String(value))
  }
  const {code=0,stdout,stderr}=await new Promise(resolve=>execFile('node',[helper,...args,'--origin',site,'--token-file',join(home,file)],
   {env:{...process.env,NODE_OPTIONS:route},maxBuffer:1e8},(error,stdout,stderr)=>resolve({code:error?.code,stdout,stderr})))
  const value=stdout?JSON.parse(stdout):{error:stderr.match(/Error: (.*)/)?.[1]??stderr}
  trace('agent',file+' '+command+' '+JSON.stringify(flags),{exit:code,...value})
  return {exit:code,...value}
 }
 async function close(){loopback.close();await app.mf.dispose();await rm(home,{recursive:true,force:true})}
 try{
  await owner('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Dana Whitlock'})
  const {id}=await owner('/api/pane/prepare',{site:company})
  await owner('/api/pane/publish',{revision:id})
 }catch(error){await close();throw error}
 return {site,local,home,app,deliveries,receipts,owner,grant,agent,until,tick,view,close,
  clock:()=>new Date(now),pass:minutes=>{now+=minutes*60000},mail:status=>{mailStatus=status},
  page:async slug=>(await app.request(site+'/site'+(slug==='home'?'':'/'+slug))).text(),
  timeLeft:()=>timeline.length}
}
