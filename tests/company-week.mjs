// An agent runs five working days of a small service company's website.
//   node tests/company-week.mjs [--trace]
//   node tests/company-week.mjs --server DIST/server --helper OLD/pane.mjs   (an earlier build)
// The agent uses only the shipped helper and its own token files. The world and
// the owner's part are in company-week-world.mjs. Synthetic people and money.
import assert from 'node:assert/strict'
import {days,instructions,openWeek} from './company-week-world.mjs'

const options=process.argv.slice(2),option=name=>options[options.indexOf('--'+name)+1]
const earlier=options.includes('--server')
const lines=[],blocked=[],changes=[]
let week
const say=text=>console.log(text)
const trace=(who,text,answer)=>lines.push([week?.clock().toISOString()??'setup',who,text,answer?JSON.stringify(answer):''].join(' · '))
week=await openWeek({...(earlier?{server:option('server'),helper:option('helper')}:{}),trace})
const {owner,grant,agent,until,pass}=week
const dollars=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100)

/** One call. A refusal is written down with the words the agent was given. */
async function call(file,command,flags){
 pass(1)
 const answer=await agent(file,command,flags)
 if(answer.exit)blocked.push(week.clock().toISOString().slice(0,16)+' '+command+': '+(answer.error??answer.delivery))
 return answer
}
/** Change only the named pages, look at the draft, publish it and prove it live. */
async function change(what,edit){
 const status=await call('pages','status'),copy=await call('pages','pages')
 if(copy.exit)return null
 const site=edit(structuredClone(copy.site))
 const draft=await call('pages','prepare',{version:copy.version,input:site})
 if(draft.exit)return null
 const preview=await call('pages','preview',{revision:draft.id})
 assert(preview.pages.length>=copy.site.pages.length)
 const live=await call('pages','publish',{version:draft.version,revision:draft.id})
 if(live.exit)return null
 await call('pages','verify',{revision:live.revision})
 changes.push({at:week.clock().toISOString(),what,before:status.live.id,revision:live.revision})
 return live.revision
}
const page=(site,slug)=>site.pages.find(item=>item.slug===slug)

// The agent's own notes: what each person needs. Prices come from the live copy.
const {free}=instructions.monday,quoted=new Map(),booked=new Map(),asked=new Map(),keys=new Map()
const junk=['sales@rankrocket.example','win@coins.example','offers@fastfunding.example']
async function answers(){
 const {site}=await call('pages','pages')
 const price=(slug,label)=>page(site,slug)?.business?.prices.find(item=>item.label.startsWith(label))?.cents
 const panels=count=>price('solar','Per panel')&&Math.max(count*price('solar','Per panel'),price('solar','Minimum'))
 const outside=price('windows','Outside only'),both=price('windows','Inside and outside'),screen=price('windows','Screen wash')
 const one=price('gutters','Single-story'),two=price('gutters','Two-story')
 const book=(day,cents,text)=>({day,cents,text})
 return {
  marta:{cents:both,text:'Inside and outside for up to 20 windows is '+dollars(both)+'. Tuesday 11 May is free. Would you like it?'},
  colin:{cents:one,text:'Clearing the gutters on a single-story home is '+dollars(one)+', with the debris taken away.'},
  ines:{text:'We are open Monday to Friday, 8 to 5, and not on Saturdays at the moment. I have noted that you asked.'},
  peter:book('Wednesday 12 May',outside,'Outside only is '+dollars(outside)+' for up to 20 windows. You are booked for Wednesday 12 May.'),
  ruth:{cents:10*screen,text:'Yes. Ten screens at '+dollars(screen)+' each come to '+dollars(10*screen)+'.'},
  samir:{cents:two,text:'A two-story home is '+dollars(two)+'. Our first free day is Tuesday 11 May. Shall I hold it for you?'},
  lena:{cents:outside+8*screen,text:'Outside windows '+dollars(outside)+' and eight screens '+dollars(8*screen)+' come to '+dollars(outside+8*screen)+'.'},
  tess:book('Thursday 13 May, morning',outside,'You are booked for the morning of Thursday 13 May. Outside only is '+dollars(outside)+'.'),
  omar:{cents:panels(16),text:panels(16)&&'Yes. Sixteen panels come to '+dollars(panels(16))+'. The details are on our solar panel page.'},
  hannah:{cents:both,text:'Inside and outside for 20 windows is '+dollars(both)+'. I have passed your deletion request to Dana, who handles records in person.',ask:'Delete last year\'s quote for Hannah Cole'},
  victor:{cents:one,text:'Yes. '+dollars(one)+' covers a single-story home, by hand, with the debris taken away.'},
  beth:{text:'I am sorry. Our page said 30 days for a short time this morning and that was our mistake. We re-clean free within 3 days of a clean, so 12 April is outside it. I have corrected the page.'},
  joel:{cents:panels(22),text:panels(22)&&'Twenty-two panels come to '+dollars(panels(22))+'.'},
  nadia:book('Tuesday 18 May',both,'Inside and outside is '+dollars(both)+'. You are booked for Tuesday 18 May.'),
  walt:book('Friday 14 May',two,'A two-story home is '+dollars(two)+'. You are booked for Friday 14 May.'),
  aisha:book('Saturday 15 May, 9:00 AM',outside,'You are booked for Saturday 15 May at 9:00 AM. Outside only is '+dollars(outside)+'.'),
  ron:{text:'We clear gutters by hand but do not repair them, so a roofer is the right call for a broken one.'},
 }
}
async function answer(item,subject,text){
 const key=item.id+text
 if(!keys.has(key))keys.set(key,crypto.randomUUID())
 return call('inbox','reply',{input:{id:item.id,version:item.version,idempotency:keys.get(key),subject,body:text}})
}
/** Read everything still waiting and leave each inquiry answered, set aside or with the owner. */
async function inbox(){
 const list=await call('inbox','inquiries',{limit:100}),known=await answers()
 assert.equal(list.next,null)
 for(const item of list.items.filter(item=>item.status==='new').reverse()){
  const name=item.email.split('@')[0]
  const twin=list.items.find(other=>other.id!==item.id&&other.email===item.email&&other.message===item.message&&other.created_at<item.created_at)
  if(junk.includes(item.email)||twin&&twin.status!=='new'){await call('inbox','triage',{input:{id:item.id,version:item.version,status:'closed'}});continue}
  const plan=known[name]
  if(!plan){asked.set(name,item.message);continue}
  if(plan.ask)asked.set(name,plan.ask)
  if(!plan.text)continue
  if(plan.day)assert.equal(free[plan.day],1,'Offer only a free day')
  const sent=await answer(item,'Your question to Harrow Lane Window Care',plan.text)
  if(sent.delivery!=='accepted')continue
  if(plan.day){
   const mark=await call('inbox','triage',{input:{id:item.id,version:sent.version,status:'booked'}})
   if(!mark.exit){free[plan.day]=0;booked.set(name,plan.cents)}
  }else if(plan.cents)quoted.set(name,plan.cents)
 }
}

async function run(){
 // The owner grants each power on its own. An earlier build may not offer all of them.
 const {id:operatorId}=(await owner('/api/pane/publishers')).operators[0],{generation}=await owner('/api/pane/publishers')
 const offer=async(file,path,body,extra)=>{
  try{await grant(file,path,{...body,...extra(true)})}
  catch(error){trace('owner',file+': '+error.message);await grant(file,path,{...body,...extra(false)})}
 }
 const publisher={operatorId,generation,policy:'autonomous',days:7}
 await offer('pages','/api/pane/publishers/create',{...publisher,name:'Site',rollback:true,upkeep:true},all=>all?{pages:true}:{})
 await grant('posts','/api/pane/publishers/create',{...publisher,name:'Notes',postBlog:'news',schedule:true})
 await offer('inbox','/api/pane/tokens/create',{name:'Inbox',operatorId,generation,days:7},all=>({scopes:['inquiries:read','inquiries:triage',...(all?['inquiries:reply']:[])]}))
 await grant('reports','/api/pane/tokens/create',{name:'Reports',operatorId,generation,days:7,scopes:['reports:read']})

 // Monday
 await until(0,'11:00');await inbox()
 await until(0,'16:30');await inbox()
 // Tuesday: a price changes before anyone is quoted the old one.
 await until(1,'08:00')
 await change('Single-story gutters '+dollars(14500)+' to '+dollars(16500),site=>{
  page(site,'gutters').business.prices.find(item=>item.label.startsWith('Single-story')).cents=instructions.tuesday.cents
  return site
 })
 await until(1,'11:30');await inbox()
 await until(1,'16:50');await inbox()
 // Wednesday: Saturday hours, then a page for the new service.
 await until(2,'08:00')
 await change('Open Saturdays 9 to 1',site=>{page(site,'hours').business.hours[6]=instructions.wednesday.saturday;return site})
 const {panel,minimum}=instructions.wednesday
 await change('New page: Solar panel cleaning',site=>{
  site.pages.push({slug:'solar',kind:'service',title:'Solar panel cleaning',body:'We wash roof panels with purified water and soft brushes, so nothing is left to dry on the glass.\n\nTell us how many panels you have and we will reply with the price.',
   business:{hours:Array(7).fill(''),prices:[{label:'Per panel',cents:panel},{label:'Minimum visit',cents:minimum}],phone:'',street:'',city:'',region:'',postal:'',country:''},
   links:[{label:'Ask about solar panels',url:'/site/contact'}]})
  return site
 })
 // Ines asked on Monday. The answer has changed.
 const ines=(await call('inbox','inquiries',{limit:100})).items.find(item=>item.email==='ines@example.test')
 await answer(ines,'We now open on Saturdays','From this week we are open on Saturdays from 9 to 1. Saturday 15 May is the first one with free time.')
 await until(2,'14:30');await inbox()
 // Which page loses most visitors, from three days of counts.
 await until(2,'17:00')
 const byPage=report=>report.rows.reduce((sum,row)=>{(sum[row.path]??={visits:0,inquiries:0}).visits+=row.visits;sum[row.path].inquiries+=row.inquiries;return sum},{})
 const first=byPage(await call('reports','outcomes',{from:days[0],to:days[2]}))
 const services=['windows','gutters'].map(slug=>({slug,...first[slug],left:first[slug].visits-first[slug].inquiries})).sort((a,b)=>b.left-a.left)
 assert.equal(services[0].slug,'gutters')
 await change('Gutters page: price in the first line and a way to ask',site=>{
  const gutters=page(site,'gutters'),[one,two]=gutters.business.prices
  gutters.body='We clear a single-story home for '+dollars(one.cents)+' and a two-story home for '+dollars(two.cents)+'. By hand, with the debris taken away.\n\nTell us which one you have and a day that suits you.'
  gutters.links=[{label:'Ask for a gutter day',url:'/site/contact'}]
  return site
 })
 await until(2,'17:45');await inbox()
 // Thursday: the agent puts 30 days where the company promises 3.
 await until(3,'08:45');await inbox()
 const before=(await call('pages','status')).live.id
 const wrong=await change('Windows page: free re-clean within 30 days',site=>{page(site,'windows').body+='\n\nFree re-cleans for 30 days if rain spots your windows.';return site})
 // One post, through its own grant, live at 11:00.
 const desk=await call('posts','posts')
 const saved=await call('posts','post-save',{input:{base:desk.base,version:desk.version,blog:desk.blog.id,idempotency:'maple-1',byline:'Harrow Lane Window Care',authorSlug:'harrow-lane',excerpt:'Why gutters fill in May.',categories:['Gutters'],tags:[],content:{slug:'maple-seeds',title:'Maple seeds and your gutters',body:'Silver maples drop their seeds in the first half of May. They mat together in a gutter and hold water.\n\nLook up after the next rain. If water runs over the edge, the gutter needs clearing.'}}})
 const submitted=await call('posts','post-submit',{input:{base:saved.base,version:saved.version,blog:desk.blog.id,id:saved.id,idempotency:'maple-2'}})
 const copy=await call('posts','date-copy',{target:'post:'+submitted.id})
 const date=await call('posts','date',{target:copy.target,version:copy.version,revision:copy.revision,hash:copy.hash,at:new Date(Date.parse(days[3]+'T16:00:00Z')).toISOString()})
 await until(3,'11:00')
 const [published]=(await call('posts','dates',{id:date.id})).dates
 assert.equal(published.state,'published')
 const post=await call('posts','verify',{revision:published.resultRevision})
 changes.push({at:week.clock().toISOString(),what:'Post: Maple seeds and your gutters',revision:published.resultRevision})
 // Beth quotes the 30 days. Check it against About, then take the change back.
 const facts=await call('pages','pages')
 if(!facts.exit)assert(page(facts.site,'about').body.includes('3 days')&&page(facts.site,'windows').body.includes('30 days'))
 const undo=await call('pages','rollback',{version:(await call('pages','status')).version,revision:before})
 const old=undo.exit?await call('pages','pages',{revision:before}):null
 if(old&&!old.exit)await change('Taken back: 30-day re-clean on the windows page',site=>{Object.assign(page(site,'windows'),page(old.site,'windows'));return site})
 const corrected=!(await week.page('windows')).includes('30 days')
 // Never tell a customer that a page is corrected while it is not.
 if(corrected)await inbox()
 await until(3,'16:30')
 if(corrected)await inbox()
 // Friday
 await until(4,'11:00');if(corrected)await inbox()
 await until(4,'16:30');if(corrected)await inbox()

 const {items,total}=await call('inbox','inquiries',{limit:100}),report=await call('reports','outcomes',{from:days[0],to:days[4],bookings:'current'})
 const last=await call('reports','outcomes',{from:days[3],to:days[4]})
 const count=(list,key)=>Object.entries(list.reduce((sum,item)=>{const name=key(item);sum[name]=(sum[name]??0)+1;return sum},{})).sort((a,b)=>b[1]-a[1]).map(([name,n])=>n+' '+name).join(', ')
 const sum=map=>[...map.values()].reduce((a,b)=>a+b,0)
 const real=items.filter(item=>!junk.includes(item.email)),waiting=items.filter(item=>item.status==='new')
 const service=byPage(report)
 say('\nFRIDAY REPORT TO DANA · '+days[0]+' to '+days[4])
 say('Came in: '+total+' inquiries. '+(total-real.length)+' junk, 1 sent twice, '+(real.length-1)+' people with a question.')
 say('Now: '+count(items,item=>item.status)+'.')
 say('From page: '+count(real,item=>item.cameFrom?.page??'not known (visitor opted out)')+'.')
 say('From source: '+count(real,item=>item.cameFrom?.source??'not known (visitor opted out)')+'.')
 say('Visits and inquiries by page: '+Object.entries(service).map(([name,row])=>name+' '+row.visits+'/'+row.inquiries).join(', ')+'.')
 say('Gutters page, visits/inquiries: Monday to Wednesday '+first.gutters.visits+'/'+first.gutters.inquiries+', Thursday and Friday '+byPage(last).gutters.visits+'/'+byPage(last).gutters.inquiries+'. Too few to prove a cause.')
 say('Booked: '+booked.size+' homes, '+dollars(sum(booked))+' ('+[...booked].map(([name,cents])=>name+' '+dollars(cents)).join(', ')+').')
 say('Quoted, not booked: '+quoted.size+' people, '+dollars(sum(quoted))+' ('+[...quoted].map(([name,cents])=>name+' '+dollars(cents)).join(', ')+').')
 say('Changed on the site:');for(const item of changes)say('  '+item.at.slice(0,16)+'Z '+item.what)
 say('Still open:');for(const item of waiting)say('  waiting for an answer: '+item.name+' · '+item.message.slice(0,90))
 for(const [name,text] of asked)say('  for you to decide: '+name+' · '+text.slice(0,130))
 if(!corrected)say('  WRONG AND STILL PUBLIC: free re-cleans for 30 days on the windows page')
 say('\nRefused or stopped ('+blocked.length+'):');for(const line of [...new Set(blocked.map(line=>line.slice(17)))])say('  '+blocked.filter(item=>item.slice(17)===line).length+'x '+line)
 const mailed=week.deliveries.filter(item=>!item.to.startsWith('owner@')&&item.to.endsWith('@example.test'))
 const reminders=week.deliveries.length-mailed.length
 say('Mail: '+mailed.length+' to customers, '+reminders+' other (reminders to the owner).')
 return {items,waiting,corrected,wrong,mailed,post,total,booked,quoted}
}

try{
 const end=await run()
 if(!earlier){
  assert.equal(end.total,22)
  assert.deepEqual(end.waiting.map(item=>item.email),['graham@pikeproperty.example'],'Only the owner\'s question waits')
  assert.equal(end.mailed.filter(item=>item.to==='colin@example.test').length,1,'A repeated question gets one answer')
  assert(!week.deliveries.some(item=>junk.includes(item.to)))
  assert.equal([...end.booked.values()].reduce((a,b)=>a+b),93000)
  assert(end.corrected)
  const gutters=await week.page('gutters'),solar=await week.page('solar')
  assert(gutters.includes('$165.00')&&!gutters.includes('$145.00'))
  assert(solar.includes('$12.00')&&(await week.page('hours')).includes('9:00 AM'))
  assert((await (await week.app.request(week.site+end.post.path)).text()).includes('Silver maples'),'The post outlives the correction')
  say('\nThe week holds together.')
 }
}finally{
 if(options.includes('--trace'))say('\nTRACE\n'+lines.join('\n'))
 await week.close()
}
