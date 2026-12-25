#!/usr/bin/env node
import { readFile, writeFile, open } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { constants } from 'node:fs'
import { basename } from 'node:path'
// Session credentials stay in a private file and never in command arguments.
const [command,...args]=process.argv.slice(2),options={}
const routes={date:'/dates','date-copy':'/date-copy',dates:'/dates','cancel-date':'/dates/cancel',schedule:'/schedules',schedules:'/schedules','cancel-schedule':'/schedules/cancel',analytics:'/analytics',library:'/library',inquiries:'/inquiries',triage:'/inquiries/triage',reply:'/inquiries/reply','send-again':'/inquiries/send',stops:'/stops','stops-take':'/stops/take',verify:'/verify',preview:'/preview',outcomes:'/outcomes','ai-history':'/ai/history',posts:'/posts','post-save':'/posts/save','post-submit':'/posts/submit','ai-propose':'/ai/propose','ai-decide':'/ai/decide','ai-undo':'/ai/undo',status:'',prepare:'/prepare',publish:'/publish',rollback:'/rollback','import-crawl-challenge':'/import/crawl-challenge','import-crawl':'/import/crawl','import-plan':'/import/dry-run','import-apply':'/import/apply','import-undo':'/import/undo','import-files':'/import/files','import-place-files':'/import/place-files',erase:'/messages/erase',pages:'/pages',collections:'/collections'}
if(command==='--surface'){
 process.stdout.write(await readFile(new URL('../docs/agent-surface.json',import.meta.url)))
}else if(command==='--forms'){
 console.log(`Pane forms, for prepare --input FILE with site:forms
A complete file. Change the words and add only the questions the company needs:
${JSON.stringify({
 pages:[{slug:'contact',formId:'quote-request'}],
 forms:[{id:'quote-request',name:'Request a quote',submit:'Send request',confirmation:'Thank you. We have your request and will answer by email.',fields:[
  {key:'name',type:'text',label:'Your name',required:true},
  {key:'email',type:'email',label:'Email address',required:true},
  {key:'phone',type:'phone',label:'Phone number',help:'We call only about this request.'},
  {key:'service',type:'choice',label:'What do you need?',options:['Repair','New work'],required:true},
  {key:'message',type:'text',label:'Tell us more'}]}]},null,1)}
Form
  id            1 to 80 letters, digits and hyphens. Each form has its own. Keep the id of a form you change.
  name          The heading above the form, up to 120 characters
  submit        The text on the button, up to 80 characters
  confirmation  The thank-you message shown after sending, up to 1000 characters. Say when people hear back only if the
    company gave you that time: reminders.replyWindow in inquiries has the number of business days it set.
  fields        1 to 40 questions, in order. One must have type email and required true.
Field
  key           A small letter, then small letters, digits and _, up to 40 characters. Different for each field.
    Use name for the person's name. website, idempotency, attribution and consent_schema are reserved.
  type          text, email, phone, message, address, choice or date. message is a box of several lines. phone takes numbers as written in any country.
  label         The question people read, up to 120 characters
  options       Only for choice, and needed there: 1 to 30 answers of up to 120 characters
  required      true or false. Left out means false.
  help          Optional hint under the question, up to 500 characters
  placeholder   Optional example inside the box, up to 120 characters
  error         Optional message for a refused answer, up to 300 characters
Send each changed form complete. A form you leave out stays as it is. A new form needs a public page
under pages with its id as formId. Read pages for the forms and pages there now.
Only the owner adds redirect and the types file, consent, email-consent and sms-consent. On a form that
has them, send them back exactly as pages returned them. A refusal names the form, the field and the rule.`)
}else if(command==='--help'||command==='help'){
 console.log(`Pane publishing with a private token file
Use --surface for docs/agent-surface.json. Use --forms for the shape of a form with an example. See docs/AGENT.md. Use --origin URL --token-file FILE for token calls.
Sites → Agent publishing (site:publish). Check policy before requesting changes.
Review waits for owner approval. Autonomous publication can go live immediately.
  status [--offset N]                 Read policy, version, draft, live, requests and rollback history
    formStatus says whether visitors can send a message, with the reason, next step and who can take it.
    publish, verify, rollback and inquiries say it too. closed means no form works. unknown is not open.
  pages                               Read public fields allowed by the grant under site
  pages --revision ID                 Read the copy of an earlier live revision (site:rollback).
    Prepare it to take back page copy while posts published since stay live.
  library                             List reusable public gallery images (site:media)
  prepare --version N --input FILE    Save permitted edits with the current version
    With site:pages a new slug adds a public page. Send kind service for a service page.
    A new page cannot become the front page. A page at contact also needs site:forms.
    With site:forms send forms and place each with formId on a page. Run --forms for the shape.
    With both, one draft takes a new page with formId and its form under forms.
    With site:measure send goals and the company's own Vane under analytics.
  publish --version N --revision ID   Use the ID and new version returned by prepare
  preview --revision ID               Get private 15-minute page addresses for your own draft
    Open each url in a browser 390 and 1280 pixels wide. No token or sign-in needed.
  schedule --version N --revision ID --at UTC [--replace ID]   Request an exact publication
  date-copy --target TARGET           Inspect post:ID or item:COLLECTION:ID
  date --target TARGET --version N --revision ID --hash HASH --at UTC [--replace ID]
  dates --id ID                       Inspect one post or item date
  dates [--state STATE] [--target TARGET] [--limit N] [--cursor C]
    Newest requests first, 1–100 (default 20). Repeat filters with next until null.
    Use open for pending and scheduled, missed for missed deadlines, or an exact state.
  cancel-date --id ID                 Withdraw a post or item date
  schedules [--id ID]                 Inspect recent plans or one result
  cancel-schedule --id ID             Withdraw a pending or scheduled publication
  verify --revision ID                Check the exact published revision and when it went live
  rollback --version N --revision ID  Restore an eligible live revision (site:rollback)
Site scheduling needs site:schedule. Post and item dates also need the matching date target.
Separate post grant (posts:write and blog:ID, own drafts and explicit owner transfers only)
  status                              Check blog, policy, expiry and enabled commands
  posts                               Read blog, base, version and own text drafts
  post-save --input FILE              Create or edit with blog, base, version, idempotency and content
  post-submit --input FILE            Submit with blog, base, version, idempotency and id. Stays private.
Use a fresh idempotency key per write. After a lost response repeat the exact file.
With posts:schedule use only this grant’s submissions.
  date-copy --target post:ID          Read the submitted copy, version, revision and hash
  date --target post:ID --version N --revision ID --hash HASH --at UTC [--replace ID]
  dates --id ID                       Read resultRevision once published
  dates [--state STATE] [--target post:ID] [--limit N] [--cursor C]
  cancel-date --id ID                 Withdraw this grant's open date
  verify --revision ID                Check the date's resultRevision and get the public post path
A review date waits for native approval. Autonomous dates run when due.
Separate integration tokens (owner issues at /api/pane/tokens/create)
  status                              Role, draft/live IDs and formStatus (status:read)
    An inbox token reads its own scopes and commands, formStatus and reminders instead.
  pages                               Draft page inventory (pages:read)
  collections                         Draft collections (collections:read)
  prepare --input FILE [--base ID]    Whole-site draft only (draft:write)
  import-plan --input FILE | --job ID Review move-in or saved report (imports:write)
    From WordPress send the All content XML, from Squarespace the XML it exports. docs/MOVE-IN.md and docs/MOVE-FROM-SQUARESPACE.md say
    what to ask the owner for, what does not come, how to move the domain and when the old service can go.
    Add --redirects FILE for the Redirection plug-in's CSV or the text of Squarespace's URL mappings.
    Add --submissions FORM.csv for each form's past messages, and --time-zone America/New_York for their dates.
    --service "HubSpot forms" names the old service in the inbox. --date-order month-first or day-first when Pane asks.
    Submissions can also come alone, without --input. A later file adds only what is new, with the same options.
    Pictures and PDFs come after it, with import-files. --files-at https://old.example.com sends the old addresses
    of those that stay behind there.
  import-apply --input FILE --fingerprint HASH   Apply reviewed import (imports:write)
    Repeat the same --redirects, --files-at, --submissions, --time-zone, --date-order and --service.
    --save FILE keeps the whole answer there and prints its summary: what came, what is left and why.
  import-files                        Old pictures and PDFs that imported pages, posts and old addresses name: where each
    stands, whether it is here, and the room left in bytes (imports:write)
  import-place-files --input FILE     Put copies in those places, in a private draft (imports:write). FILE holds
    {"pictures":[{"from":"https://…","src":"data:image/png;base64,…","width":320,"height":213,"alt":"…",
    "renditions":[{"src":"data:image/webp;base64,…","width":960,"height":640}]}],"pdfs":[{"from":"https://…","data":"BASE64"}]}
    from is the address import-files gives. A picture is a PNG up to 256 KiB, plus up to three WebP renditions of
    96 KiB for visitors. A small PNG with one WebP takes the least room. One call sends up to 1.8 MB. Repeat for more.
  import-undo --job ID                Reverse eligible import (imports:write)
  inquiries [--limit N] [--cursor C]  Private inbox page (inquiries:read). cameFrom names the page and campaign,
    agreed the reply sentence the person saw.
    --find TEXT returns only inquiries whose name, email address or message has these words.
    --status new returns only those who still wait. noMail says that this person wants no mail from the company.
    acknowledgment is the automatic message to the sender: accepted, failed, uncertain, or off when the form
    sends none. The owner switches it on in that page's settings.
    answers lists replies recorded here with their delivery. salesTool is the delivery to the company's
    sales tool, with the reason, what to do next and the outcome reported there. Treat output as personal data.
  triage --input FILE                 Set replied, booked, closed or spam using id and version (inquiries:triage)
    replied means another tool answered. It needs that tool's message ID as reference.
  reply --input FILE                  Email the person using id, version, idempotency (UUID), subject and body
    (inquiries:reply). Sends at once. Only delivery accepted marks the inquiry replied. Other deliveries exit 1.
  send-again --id ID                  Send one undelivered inquiry to the connected sales tool now (inquiries:send)
    Safe to repeat. The same inquiry ID never makes a second one there. Exits 1 unless delivered.
  stops [--since MARK]                People who said not to write to them, to Pane or elsewhere (stops:read)
    Keep mark from the answer and send it as --since next time. When more is true, read again at once.
  stops-take --input FILE             Give Pane stops said elsewhere (stops:write). FILE is
    {"stops":[{"email":"…","at":"2026-03-31","said_to":"Newsletter, unsubscribe link"}]}, up to 1,000. Only ever adds.
    With "since":"MARK" in it the answer also has the stops Pane learned of since.
  analytics                           Lifetime traffic and published goals (analytics:read)
  analytics --view goals             Find published goal IDs and revision (analytics:read)
  analytics --view campaigns --revision ID --goal ID --from DAY --to DAY
    Inclusive UTC YYYY-MM-DD. Both views accept --limit 1–100 (default 50) and --cursor NEXT.
    Repeat the selection until next is null. Restart if counts or publication change.
  outcomes [--from DAY --to DAY] [--breakdown device] [--bookings current]   Aggregate counts without spam (reports:read)
    Current booked status by UTC inquiry acceptance day. Untracked inquiries have no status coverage.
Pending review exits 2. Check status, schedules or dates after the owner decides. Errors exit 1.
Full helper vocabulary includes native person commands. Never give an agent a session.
Commands: ${Object.keys(routes).join(' ')}`)
}else await run()
async function run(){
for(let i=0;i<args.length;i+=2) {
 if(!args[i]?.startsWith('--')||!args[i+1])throw Error('Expected --flag value')
 const flag=args[i].slice(2)
 if(['posts','post-save','post-submit','date','date-copy','dates','cancel-date','schedule','schedules','cancel-schedule','analytics','library','inquiries','triage','reply','send-again','stops','stops-take','status','pages','verify','preview','prepare','publish','rollback'].includes(command)){
  const flags={posts:[],'post-save':['input'],'post-submit':['input'],analytics:['view','revision','goal','from','to','limit','cursor'],date:['target','version','revision','hash','at','replace'],'date-copy':['target'],dates:['id','state','target','limit','cursor'],'cancel-date':['id'],schedule:['version','revision','at','replace'],schedules:['id'],'cancel-schedule':['id'],status:['offset'],inquiries:['limit','cursor','find','status'],triage:['input'],reply:['input'],'send-again':['id'],stops:['since'],'stops-take':['input'],pages:['revision'],prepare:['version','input','base'],publish:['version','revision'],rollback:['version','revision'],verify:['revision'],preview:['revision']}
  if(!['origin','session-file','token-file',...(flags[command]??[])].includes(flag)||Object.hasOwn(options,flag))throw Error('Unexpected or repeated option. See --help.')
 }
 if(command==='outcomes'&&(!['origin','session-file','token-file','from','to','breakdown','bookings'].includes(flag)||Object.hasOwn(options,flag)))throw Error('Expected unique outcomes options. Use --from YYYY-MM-DD --to YYYY-MM-DD for a UTC window.')
 // A company has one file of submissions for each form.
 if(flag==='submissions')(options.submissions??=[]).push(args[i+1])
 else options[flag]=args[i+1]
}
const analytics=command==='analytics'&&options.view
if(command==='analytics'){
 const selection=['revision','goal','from','to']
 if(analytics==='campaigns'){
  if(!selection.every(key=>options[key]))throw Error('Supply --revision, --goal, --from and --to.')
 }else if(analytics&&analytics!=='goals'||selection.some(key=>options[key])||!analytics&&(options.cursor||options.limit)){
  throw Error('Use --view goals or --view campaigns. See --help.')
 }
}
if(command==='outcomes'&&!!options.from!==!!options.to)throw Error('Supply both --from and --to for an inclusive UTC window.')
if(command==='outcomes'&&options.breakdown!==undefined&&options.breakdown!=='device')throw Error('Use --breakdown device.')
if(command==='outcomes'&&options.bookings!==undefined&&options.bookings!=='current')throw Error('Use --bookings current.')
if(!Object.hasOwn(routes,command)||!options.origin||(!options['session-file']&&!options['token-file'])||(options['session-file']&&options['token-file']))throw Error('Usage: node scripts/pane.mjs COMMAND --origin URL --token-file PRIVATE_FILE (or --session-file PRIVATE_FILE for native use). See --help.')
if(['date','date-copy','dates','cancel-date','schedule','schedules','cancel-schedule'].includes(command)&&!options['token-file'])throw Error('Use a publisher token with scheduling permission.')
if(command==='schedule'&&(!options.version||!options.revision||!options.at))throw Error('Send --version, --revision and --at in UTC.')
if(command==='dates'&&options.id&&['state','target','limit','cursor'].some(key=>options[key]))throw Error('Use --id alone for a date lookup.')
if(command==='date-copy'&&!options.target)throw Error('Supply --target.')
if(command==='date'&&(!options.target||!options.hash||!options.version||!options.revision||!options.at))throw Error('Send --target, --hash, --version, --revision and --at in UTC.')
if(['cancel-date','cancel-schedule'].includes(command)&&!options.id)throw Error('Supply --id.')
if(command==='preview'&&!options['token-file'])throw Error('Use a publisher token. A signed-in person opens /preview/REVISION/home.')
if(command==='library'&&!options['token-file'])throw Error('Use a publisher token with media permission.')
if(['inquiries','triage','reply','send-again','stops','stops-take'].includes(command)&&!options['token-file'])throw Error('Use a private inbox token file.')
if(command==='send-again'&&!options.id)throw Error('Supply --id with the inquiry ID.')
if(['post-save','post-submit'].includes(command)&&!options.input)throw Error('Supply --input FILE. See docs/AGENT.md.')
if(command==='triage'&&!options.input)throw Error('Supply --input FILE with id, version and status, plus reference for replied.')
if(command==='reply'&&!options.input)throw Error('Supply --input FILE with id, version, idempotency, subject and body.')
if(command==='stops-take'&&!options.input)throw Error('Supply --input FILE with stops. See --help.')
if(command==='import-place-files'&&!options.input)throw Error('Supply --input FILE with pictures or pdfs. See --help.')
if(command==='pages'&&options.revision&&!options['token-file'])throw Error('Use a publisher token with rollback permission.')
if(['publish','rollback','verify','preview'].includes(command)&&!options.revision)throw Error('Supply --revision ID.')
if(options.version!==undefined&&(!/^[1-9]\d*$/.test(options.version)||!Number.isSafeInteger(Number(options.version))||!options['token-file']))throw Error('Supply the version from publisher status with --token-file.')
const origin=new URL(options.origin)
if(origin.username||origin.password||origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(origin.hostname)))throw Error('Use HTTPS or loopback.')
const file=await open(options['session-file']??options['token-file'],constants.O_RDONLY|(constants.O_NOFOLLOW??0))
let credential
try {
 const info=await file.stat()
 if(!info.isFile()||(info.mode&0o777)!==0o600||(process.getuid&&info.uid!==process.getuid()))throw Error('Credential file must be owned by you, regular and mode 0600.')
 credential=(await file.readFile('utf8')).trim()
 if(!credential||/[\r\n\0]/.test(credential))throw Error('Invalid credential file.')
}finally{await file.close()}
const authorization=options['token-file']?{Authorization:'Bearer '+credential}:{Cookie:credential}
const read=['date-copy','dates','schedules','analytics','library','inquiries','stops','verify','preview','status','outcomes','pages','collections','posts','ai-history','import-files'].includes(command)
let body={target:options.target,hash:options.hash,at:options.at,replace:options.replace,version:options.version?Number(options.version):undefined,base:options.base,revision:options.revision,fingerprint:options.fingerprint,job:options.job,id:options.id}
if(options.input){const value=await readFile(options.input,'utf8');if(['triage','reply','stops-take','import-place-files'].includes(command)||command.startsWith('import-crawl'))body=JSON.parse(value);else if(command==='prepare')body.site=JSON.parse(value);else if(command.startsWith('post-')||command.startsWith('ai-'))body=JSON.parse(value);else body.source=value}
if(options.redirects||options['files-at']||options.submissions||options['time-zone']||options['date-order']||options.service||options.save){
 if(!['import-plan','import-apply'].includes(command))throw Error('Use --redirects, --files-at, --submissions, --time-zone, --date-order, --service and --save with import-plan or import-apply.')
 const wordpress=options.redirects||options['files-at']
 if(wordpress&&!options.input)throw Error('Send --redirects and --files-at with the WordPress or Squarespace XML as --input.')
 if((options['time-zone']||options['date-order']||options.service)&&!options.submissions)throw Error('--time-zone, --date-order and --service say how to read --submissions FILE.')
 const submissions=options.submissions&&{from:options.service,timeZone:options['time-zone'],dateOrder:options['date-order'],files:await Promise.all(options.submissions.map(async file=>({form:basename(file).replace(/\.csv$/i,''),csv:await readFile(file,'utf8')})))}
 if(wordpress||submissions)body.source=JSON.stringify({format:'wordpress-export-v1',xml:body.source,redirects:options.redirects?await readFile(options.redirects,'utf8'):undefined,filesAt:options['files-at'],submissions})
}
const target=new URL('/api/pane'+(routes[command]??''),origin)
if(analytics)for(const key of ['view','revision','goal','from','to','limit','cursor'])if(options[key])target.searchParams.set(key,options[key])
if(command==='dates')for(const key of ['cursor','limit','state','target'])if(options[key])target.searchParams.set(key,options[key])
if(command==='inquiries')for(const key of ['cursor','limit','find','status'])if(options[key])target.searchParams.set(key,options[key])
if(command==='stops'&&options.since)target.searchParams.set('since',options.since)
if(command==='status'&&options.offset)target.searchParams.set('offset',options.offset)
if(command==='date-copy')target.searchParams.set('target',options.target)
if(['dates','schedules'].includes(command)&&options.id)target.searchParams.set('id',options.id)
if(['verify','preview'].includes(command)||command==='pages'&&options.revision)target.searchParams.set('revision',options.revision)
if(command==='outcomes'&&options.breakdown)target.searchParams.set('breakdown',options.breakdown)
if(command==='outcomes'&&options.bookings)target.searchParams.set('bookings',options.bookings)
if(command==='outcomes'&&options.from){
 target.searchParams.set('from',options.from)
 target.searchParams.set('to',options.to)
}
if(command==='ai-history'&&options.post)target.searchParams.set('post',options.post)
let packed=read?undefined:JSON.stringify(body)
const headers={...authorization,Origin:origin.origin,'Content-Type':'application/json'}
// A Worker refuses more than 1.8 MB as sent. A whole WordPress export packs to a tenth.
if(packed&&command.startsWith('import-')&&Buffer.byteLength(packed)>1800000){packed=gzipSync(packed);headers['Content-Encoding']='gzip'}
const response=await fetch(target,{method:read?'GET':'POST',headers,body:packed,redirect:'error'})
const value=await response.json()
if(response.ok&&options['token-file']&&command==='posts'&&
 (!value.blog?.id||!value.base||!Number.isSafeInteger(value.version)||!Array.isArray(value.posts)))
 throw Error('Worker did not confirm this post workspace.')
if(response.ok&&options['token-file']&&['post-save','post-submit'].includes(command)&&
 (!value.id||body.id!==undefined&&value.id!==body.id||!value.base||value.base===body.base||
  value.version!==body.version+1||value.state!==(command==='post-submit'?'review':'draft')))
 throw Error('Worker did not confirm this write. Read posts before retrying.')
if(response.ok&&command==='status'&&options.offset&&String(value.offset)!==options.offset)throw Error('Worker did not confirm the requested offset.')
if(response.ok&&analytics){
 const rows=analytics==='goals'?value.goals:value.byCampaign
 if(value.view!==analytics||value.cursor!==(options.cursor??null)||String(value.limit)!==(options.limit??'50')||
  !Number.isInteger(value.limit)||value.limit<1||value.limit>100||!Array.isArray(rows)||rows.length>value.limit||
  !Number.isSafeInteger(value.total)||value.total<rows.length||
  value.next!==null&&(typeof value.next!=='string'||!value.next||value.next===value.cursor)||
  analytics==='goals'&&!(typeof value.revision==='string'||value.revision===null&&value.total===0)||
  analytics==='campaigns'&&(value.revision!==options.revision||value.goal?.id!==options.goal||
   value.window?.from!==options.from||value.window?.to!==options.to||value.window?.timeZone!=='UTC')){
  throw Error('Worker did not confirm the requested analytics page.')
 }
}
// Older Workers silently return lifetime results for any query.
if(response.ok&&command==='outcomes'&&options.from&&
 (value.window?.from!==options.from||value.window?.to!==options.to||value.window?.timeZone!=='UTC'))throw Error('The Worker did not confirm the requested UTC window.')
if(response.ok&&command==='outcomes'&&options.breakdown&&value.breakdown!==options.breakdown)throw Error('The Worker did not confirm the requested device breakdown.')
if(response.ok&&command==='outcomes'&&options.bookings&&value.bookings!==options.bookings)throw Error('The Worker did not confirm current booking counts.')
if(response.ok&&command==='date-copy'&&(value.target!==options.target||!value.copy||!value.hash||!value.revision||!Number.isSafeInteger(value.version)))throw Error('Worker did not confirm target copy.')
if(response.ok&&command==='dates'){
 if(!Array.isArray(value.dates)||options.id&&(value.dates.length!==1||value.dates[0]?.id!==options.id))throw Error('Worker did not confirm date lookup.')
 // A legacy default response is still usable. Never mistake it for a filtered or continued page.
 if(!options.id&&['state','target','limit','cursor'].some(key=>options[key])&&
  (value.state!==(options.state??null)||value.target!==(options.target??null)||value.cursor!==(options.cursor??null)||
   String(value.limit)!==(options.limit??'20')||value.dates.length>value.limit||
   value.next!==null&&(typeof value.next!=='string'||!value.next||value.next===value.cursor)))throw Error('Worker did not confirm the requested dates page.')
}
if(response.ok&&command==='date'&&(value.target!==options.target||value.hash!==options.hash))throw Error('Check dates before retrying.')
if(response.ok&&['date','schedule'].includes(command)){
 if(!value.id||value.revision!==options.revision||value.version!==Number(options.version)||Date.parse(value.at)!==Date.parse(options.at)||
  value.replaces!==(options.replace??null)||value.state!==(response.status===202?'pending':'scheduled'))throw Error('Check schedules before retrying.')
 if(response.status===202)process.exitCode=2
}
if(response.ok&&command==='schedules'&&(!Array.isArray(value.schedules)||options.id&&value.schedules[0]?.id!==options.id))throw Error('Worker did not confirm schedule lookup.')
if(response.ok&&['cancel-date','cancel-schedule'].includes(command)&&(value.id!==options.id||value.state!=='cancelled'))throw Error('Worker did not confirm cancellation.')
if(response.ok&&command==='verify'&&(value.verified!==true||value.revision!==options.revision))throw Error('Worker did not verify this revision.')
if(response.ok&&command==='pages'&&options.revision&&value.revision!==options.revision)throw Error('Worker did not return this earlier copy.')
if(response.ok&&command==='reply'){
 if(value.id!==body.id||value.reply!==body.idempotency||!value.delivery)throw Error('Worker did not confirm this reply. Read inquiries before retrying.')
 if(value.delivery!=='accepted')process.exitCode=1
}
if(response.ok&&command==='send-again'){
 if(value.id!==options.id||!value.salesTool?.state)throw Error('Worker did not confirm this delivery. Read inquiries before retrying.')
 if(value.salesTool.state!=='delivered')process.exitCode=1
}
if(response.ok&&command==='preview'&&(value.revision!==options.revision||!Array.isArray(value.pages)))throw Error('Worker did not confirm this preview.')
if(response.ok&&options.version&&['publish','rollback'].includes(command)){
 if(value.revision!==options.revision||value.action!==command||value.state!==(response.status===202?'pending':'live'))throw Error('Worker did not confirm this publication. Verify before retrying.')
 if(response.status===202)process.exitCode=2
}
// Visitors typed some of this. JSON leaves these signs as they are, and a terminal may obey them.
const print=value=>console.log(JSON.stringify(value,null,2).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,sign=>'\\u'+sign.charCodeAt(0).toString(16).padStart(4,'0')))
if(response.ok&&options.save){
 if(!value.report?.summary)throw Error('Worker did not return a summary. Run again without --save.')
 await writeFile(options.save,JSON.stringify(value,null,2),{mode:0o600})
 const {id,state,fingerprint,report}=value
 print({id,state,fingerprint,revision:report.revision,summary:report.summary,enquiries:report.enquiries,history:report.history,saved:options.save})
}else print(value)
if(!response.ok)process.exitCode=1
}
