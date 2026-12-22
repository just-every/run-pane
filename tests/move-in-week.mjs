// A WordPress company moves to Pane in one sitting and works here for five days.
//   node tests/move-in-week.mjs [--trace]
//   node tests/move-in-week.mjs --server DIST/server --helper OLD/pane.mjs   (an earlier build)
// The agent uses only the shipped helper, its own token files and what --help
// says. Steps only a person may take go through `owner`, `visit` and `send` and
// are printed as such. Synthetic people, files and money throughout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {enquiries,exportXml,flamingoCsv,late,movingDay,pages,posts,redirectsCsv,scheduled,waiting} from './move-in-company.mjs'
import {checkAddresses,checkLeaks,checkSearch} from './move-in-checks.mjs'
import {domain,openMove} from './move-in-world.mjs'

const options=process.argv.slice(2),option=name=>options[options.indexOf('--'+name)+1],earlier=options.includes('--server')
const helper=earlier?option('helper'):'scripts/pane.mjs',help=execFileSync('node',[helper,'--help'],{encoding:'utf8'})
const world=await openMove(earlier?{server:option('server'),helper}:{})
const {home,owner,grant,agent,visit,send}=world
const say=(...text)=>console.log(...text),day=text=>say('\n'+world.clock().toISOString().slice(0,16)+'Z  '+text)
const asked=[],hand=[],people=[],missing=[]
/** Something only the owner or a colleague knows. */
const ask=(who,question,answer)=>{asked.push(who+': '+question);return answer}
const typed=(what,count=1)=>hand.push({what,count})
const person=what=>{people.push(what);say('  [person] '+what)}
const miss=(what,evidence)=>{missing.push(what);say('  MISSING '+what+(evidence?' · '+evidence:''))}
const file=async(name,text)=>{const path=join(home,name);await writeFile(path,text);return path}
const rows=async sql=>(await world.db.prepare(sql).all()).results
const draft=async()=>{const [row]=await rows('SELECT id,site FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1');return {id:row.id,site:JSON.parse(row.site)}}

/** Plan, read, apply. Returns nothing when the door refuses the file. */
async function bring(name,input,more={}){
 const saves=help.includes('--save'),flags={input,...more},started=Date.now()
 const plan=await agent('import','import-plan',{...flags,...(saves?{save:join(home,name+'-plan.json')}:{})})
 if(plan.exit){say('  refused '+name+': '+plan.error);return}
 const read=world.calls.at(-1).bytes
 const applied=await agent('import','import-apply',{...flags,fingerprint:plan.fingerprint,...(saves?{save:join(home,name+'.json')}:{})})
 assert.equal(applied.exit,0,applied.error)
 say('  '+name+': planned and applied in '+((Date.now()-started)/1000).toFixed(1)+' s; the agent had to read '+read.toLocaleString('en-US')+' bytes')
 return {plan,applied,full:saves?JSON.parse(await readFile(join(home,name+'.json'),'utf8')):applied}
}
async function outside(){
 const addresses=await checkAddresses(visit),search=await checkSearch(visit),leaks=await checkLeaks(visit)
 say('  old addresses '+JSON.stringify(addresses.result)+'\n  search '+JSON.stringify(search.tally)+'\n  private or broken text '+leaks.length+(leaks.length?' · '+leaks.slice(0,4).join('; '):''))
 if(options.includes('--trace'))say(addresses.misses.filter(line=>!line.includes('uploads')).join('\n'),search.misses.join('\n'))
 return {addresses,search,leaks}
}
const enquiry={name:'Vera Lamb',email:'vera@example.test',phone:'218-555-0199',service:'Inspection',message:'Smoke in the bedroom after we lit the stove.'}

try{
 day('Moving day. "We use WordPress, move us here, and do not let anything go out twice or get lost."')
 person('Ingrid issues an import token and an inbox token under Agents')
 await grant('import','/api/pane/tokens/create',{name:'Move',scopes:['imports:write','status:read']})
 await grant('inbox','/api/pane/tokens/create',{name:'Inbox',scopes:['inquiries:read','inquiries:triage','inquiries:reply']})
 ask('Ingrid','Please download Tools → Export → All content, and Redirection → Import/Export → CSV.')
 person('Ingrid downloads both files, and the message list from Flamingo in case it helps')
 const everything=await file('export.xml',exportXml()),redirects=await file('redirects.csv',redirectsCsv)
 for(const [name,text] of [['flamingo.csv',flamingoCsv()],['redirects.csv',redirectsCsv]]){const tried=await agent('import','import-plan',{input:await file(name,text)});say('  '+name+' alone: '+tried.error)}
 const more=help.includes('--redirects')?{redirects,'files-at':ask('Ingrid','Where will the old website stay reachable for its pictures and PDFs?','https://old.tamarackhearth.example')}:{}
 let move=await bring('everything',everything,more)
 if(!move){
  typed('cut the messages out of the XML with an editor');move=await bring('without-messages',await file('cut.xml',exportXml({since:Infinity})))
  if(!move){typed('cut every picture out of the XML too');move=await bring('without-pictures',await file('cut2.xml',exportXml({since:Infinity}).replace(/\t<item>(?:(?!<\/item>)[\s\S])*?<wp:post_type><!\[CDATA\[attachment\]\]>[\s\S]*?<\/item>\n?/g,'')))}
 }
 assert(move,'No part of the export was accepted.')
 const {full}=move,{counts}=full.report
 for(const [kind,count] of Object.entries(counts))say('  '+kind.padEnd(16)+' in the export '+String(count.source).padStart(4)+' · here now '+String(count.applied??0).padStart(4))
 for(const row of full.report.summary?.left??[])say('  left: '+row.count+' '+row.kind+' · '+row.reason)

 const second=await agent('import','import-apply',{input:move.plan&&more.redirects?everything:join(home,'cut2.xml'),...more,fingerprint:move.plan.fingerprint})
 say('  second run of the same file: job '+(second.id===move.applied.id?'the same':'NEW')+', '+(await rows('SELECT COUNT(*) AS n FROM pane_messages'))[0].n+' enquiries, '+(await rows('SELECT COUNT(*) AS n FROM pane_revisions'))[0].n+' draft')

 const stored=await rows("SELECT name,email,message,created_at,status,acknowledgment_status FROM pane_messages"),seconds=at=>new Date(Math.floor(at/1000)*1000).toISOString()
 const found=enquiries.filter(old=>stored.some(row=>row.created_at===seconds(old.at)&&row.email===old.email&&row.message.includes(old.message)&&row.status===(old.spam?'spam':'closed')))
 say('  enquiries: '+found.length+' of '+enquiries.length+' here with the same date, sender, words and spam mark')
 if(found.length<enquiries.length)miss((enquiries.length-found.length)+' past enquiries')
 const {site}=await draft(),published=posts.filter(post=>post.status==='publish')
 say('  posts with their own date and author: '+published.filter(post=>site.blogPosts?.some(row=>row.content.slug===post.slug&&row.publishedAt===new Date(Math.floor(post.at/1000)*1000).toISOString())).length+' of '+published.length)

 person('Ingrid reads the draft and publishes it at the trial address');await owner('/api/pane/publish',{revision:full.report.revision})
 say(' At the trial address, before the domain moves:');await outside()
 const trialForm=await send('/contact-us/',enquiry);say('  test message through the contact form: '+trialForm.status)

 person('Ingrid sets PUBLIC_ORIGIN and deploys, then adds the custom domain in Cloudflare');await world.switchTo(domain)
 say(' On the company’s own domain:');const switched=await outside()
 world.pass(90);const first=await send('/contact-us/',{...enquiry,name:'Oskar Berg',email:'oskar@example.test'})
 say('  the first visitor writes: '+first.status);if(first.status!==303)miss('the contact form',String(first.status))
 world.pass(1);await world.tick()
 const [answered]=await rows("SELECT COUNT(*) AS n FROM pane_messages WHERE name='Oskar Berg'");say('  in the inbox a minute later: '+answered.n)

 world.at('2032-10-01T14:30:00Z');day('Friday. People whose computers still remembered the old server used the old form.')
 person('Ingrid downloads Flamingo Inbound Messages from the old site at its host address')
 const delta=await bring('late-messages',await file('late.xml',exportXml({only:'flamingo_inbound',later:true}).replaceAll(domain,'https://old.tamarackhearth.example')))
 const here=(await rows('SELECT email,created_at FROM pane_messages')).filter(row=>late.some(old=>old.email===row.email&&seconds(old.at)===row.created_at))
 say('  late enquiries here: '+here.length+' of '+late.length+(delta?.full.report.enquiries?' · '+JSON.stringify({new:delta.plan.enquiries.new,already:delta.plan.enquiries.fromEarlierMove}):''))
 if(here.length<late.length)miss('enquiries sent to the old form during the switch')
 const open=ask('Marcus','Which of the old enquiries still wait for an answer?',waiting),keys=[]
 for(const row of [...open,...late]){
  const page=await agent('inbox','inquiries',help.includes('--find')?{find:row.email}:{limit:100}),item=page.items?.find(item=>item.email===row.email)
  if(!item){miss('an answer to '+row.name,'not in the inbox');continue}
  const input={id:item.id,version:item.version,idempotency:crypto.randomUUID(),subject:'Your chimney',body:'Hello '+row.name.split(' ')[0]+', we have not forgotten you. We can come on Thursday 14 October. Does that suit you?'}
  const sent=await agent('inbox','reply',{input});keys.push(input);say('  answer to '+row.name+': '+(sent.delivery??sent.error))
 }
 if(keys[0]){const again=await agent('inbox','reply',{input:keys[0]});say('  the same answer sent again by mistake: '+(again.delivery??again.error))}
 const toOld=world.deliveries.filter(mail=>[...enquiries,...late].some(row=>row.email===mail.to));say('  mail to people from the old site: '+toOld.length+' ('+[...new Set(toOld.map(mail=>mail.subject))].join(', ')+')')

 world.at('2032-10-04T14:00:00Z');day('Monday. A second flue costs $105 from today.')
 person('Ingrid issues a publishing grant for page copy')
 const {operators:[{id:operatorId}],generation}=await owner('/api/pane/publishers')
 await grant('pages','/api/pane/publishers/create',{name:'Pages',operatorId,generation,policy:'autonomous',days:7,schedule:false,rollback:true,forms:true,media:false,upkeep:true,pages:false})
 const copy=await agent('pages','pages'),prices=copy.site?.pages.find(page=>page.slug==='prices')
 const change=prices&&await agent('pages','prepare',{version:copy.version,input:{pages:[{slug:'prices',body:prices.body.replace('$95','$105')}]}})
 if(change&&!change.exit)await agent('pages','publish',{version:change.version,revision:change.id})
 const shown=(await visit('/prices/')).html.match(/<ul>[\s\S]*?<\/ul>/)?.[0].replace(/\s*\n\s*/g,'')??''
 say('  the public price list: '+shown);if(!shown.includes('$105'))miss('changing a price on an imported page',change?.error)

 world.at('2032-10-05T15:00:00Z');day('Tuesday. "The Morrows had us out before. What did they ask for?"')
 const before=world.calls.length;let seen=0,asks=0,cursor
 do{const page=await agent('inbox','inquiries',help.includes('--find')?{find:'morrow'}:{limit:100,...(cursor?{cursor}:{})});seen+=page.items?.length??0;asks+=page.items?.filter(item=>/morrow/i.test(item.name)).length??0;cursor=help.includes('--find')?null:page.next}while(cursor)
 const wanted=enquiries.filter(row=>/morrow/i.test(row.name)).length
 say('  '+(world.calls.length-before)+' calls, '+seen+' people’s messages read, '+asks+' of '+wanted+' from the Morrows');if(asks<wanted)miss('looking up last year’s enquiries')

 world.at('2032-10-05T21:00:00Z');day('Tuesday evening. The post planned for Wednesday at 8.')
 const now=await draft(),planned=now.site.posts?.find(post=>post.content.title===scheduled.title)
 if(!planned)miss('the scheduled post','typed in again by hand');else{
  person('Ingrid unschedules it on the old site, submits it here and approves the time')
  const submitted=await owner('/api/pane/posts/submit',{base:now.id,id:planned.id}),post=(submitted.posts??submitted.site?.posts)?.find(post=>post.id===planned.id)
  await owner('/api/pane/posts/schedule',{base:(await draft()).id,id:planned.id,review:post.review,timeZone:'America/Chicago',occurrence:'2032-10-06T08:00',approve:'yes'})
 }
 for(const time of ['2032-10-06T12:58:00Z','2032-10-06T13:01:00Z','2032-10-06T13:02:00Z']){world.at(time);await world.tick();if(planned){const page=await visit('/site/'+planned.blog+'/'+planned.content.slug);say('  '+time.slice(11,16)+'Z: '+page.status)}}
 const feed=(await visit('/feed/')).html;say('  in the feed '+(feed.split(scheduled.title).length-1&&feed.split('<title>'+scheduled.title).length-1)+' time(s)')

 world.at('2032-10-07T13:30:00Z');day('Thursday. The end of the first week.')
 const inbox=(await owner('/api/pane')).inbox,news=(await rows("SELECT name FROM pane_messages WHERE status='new'")).map(row=>row.name)
 say('  still to answer: '+(news.join(', ')||'nobody')+' · Pane’s own week count '+JSON.stringify(inbox?.recent??null))
 const gaps=(switched.addresses.result.file?.wrong??0);if(gaps)miss(gaps+' picture and file addresses','the export holds only links')
 const holes=(await visit('/')).html.split('role="img"').length-1;if(!earlier&&holes)miss('the pictures themselves',holes+' gap(s) on the front page')

 say('\nUndo, on a separate copy of the move:')
 const spare=await openMove(earlier?{server:option('server'),helper}:{})
 try{
  await spare.grant('import','/api/pane/tokens/create',{name:'Move',scopes:['imports:write','status:read']})
  const input=more.redirects?everything:join(home,'cut2.xml'),plan=await spare.agent('import','import-plan',{input,...more}),job=await spare.agent('import','import-apply',{input,...more,fingerprint:plan.fingerprint})
  const undone=await spare.agent('import','import-undo',{job:job.id});say('  '+undone.state+' · '+JSON.stringify(undone.enquiries??{})+' · drafts left '+(await spare.db.prepare('SELECT COUNT(*) AS n FROM pane_revisions').first()).n)
  say('  the same file again: '+((await spare.agent('import','import-apply',{input,...more,fingerprint:plan.fingerprint})).error??'applied'))
 }finally{await spare.close()}

 const calls=world.calls,refused=calls.filter(call=>call.exit)
 say('\nTOTALS  calls '+calls.length+' · refusals '+refused.length+' · typed by hand '+hand.length+' · questions '+asked.length+' · steps for a person '+people.length+' · things missing '+missing.length)
 for(const call of refused)say('  refused '+call.command+': '+call.error)
 for(const row of hand)say('  by hand: '+row.what)
 for(const row of asked)say('  asked '+row)
 if(options.includes('--trace'))for(const call of calls)say('  '+JSON.stringify(call))
 if(!earlier){
  assert.equal(found.length,300);assert.equal(here.length,2);assert.equal(switched.leaks.length,0)
  for(const kind of ['page','post','list','feed','redirect','file'])assert.equal(switched.addresses.result[kind].wrong,0,kind)
  assert.equal(toOld.length,4);assert.match(shown,/\$105/);assert.equal(asks,wanted)
 }
}finally{await world.close()}
