import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium,expect} from '@playwright/test'

const fixture=await import('../tests/browser-runtime.mjs')
const {origin}=fixture
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--no-sandbox']})
const provider='https://calendly.com/riverbend/consultation'
const secondProvider='https://calendly.com/riverbend/follow-up'
const campaign='Spring open house', unapproved='synthetic-private-campaign'
const path='/site/services'
const eventUri='https://api.calendly.com/scheduled_events/00000000-0000-4000-8000-000000000001'
const inviteeBase=eventUri+'/invitees/10000000-0000-4000-8000-00000000000'
const bookingResponse=response=>new URL(response.url()).searchParams.has('pane-booking')

try {
 const owner=await browser.newContext(), page=await owner.newPage()
 const editor=await browser.newContext(), canvas=await editor.newPage()
 const write=async (door,data,context=owner)=>context.request.post(origin+door,{headers:{Origin:origin},data,maxRedirects:0})
 const state=async()=> (await owner.request.get(origin+'/api/pane')).json()
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 site.analyticsCampaigns=[campaign]
 site.customCode={html:'<p>Studio hours</p>'}
 await fixture.bootstrap(owner)
 await page.goto(origin+'/setup')
 await page.getByRole('checkbox').check()
 await Promise.all([page.waitForURL('**/app'),page.getByRole('button',{name:'Finish setup'}).click()])
 const prepared=await write('/api/pane/prepare',{site})
 assert.equal(prepared.status(),200,await prepared.text())
 assert.equal((await write('/api/pane/publish',{revision:(await prepared.json()).id})).status(),200)

 let frameLoads=0
 const scheduler=async context=>context.route('https://calendly.com/**',async route=>{
  frameLoads++
  const invitee=new URL(route.request().url()).searchParams.has('utm_campaign')?'1':'2'
  await route.fulfill({contentType:'text/html',body:`<button id="ignored">Choose a date</button>
   <button id="complete">Complete booking</button>
   <script>
    const payload={event:{uri:${JSON.stringify(eventUri)}},invitee:{uri:${JSON.stringify(inviteeBase+invitee)}}};
    document.querySelector('#ignored').onclick=()=>parent.postMessage({event:'calendly.date_and_time_selected',payload},'*');
    document.querySelector('#complete').onclick=()=>{
     const message={event:'calendly.event_scheduled',payload};
     parent.postMessage(message,'*'); parent.postMessage(message,'*');
    };
   </script>`})
 })
 await scheduler(editor)
 const invite=await fixture.invitePerson(owner,{email:'booking-editor@example.test',displayName:'Booking editor',roles:['editor']})
 await canvas.goto(invite)
 await canvas.getByRole('button',{name:/Confirm/}).click()
 await canvas.waitForURL('**/app')
 await canvas.goto(origin+'/app/canvas?page=services')
 await canvas.getByText('Links and body blocks',{exact:true}).click()
 const link=canvas.getByLabel('Public Calendly link')
 await link.fill('https://calendly.com.example.test/riverbend/consultation')
 await canvas.getByRole('button',{name:'Add booking',exact:true}).click()
 await expect(canvas.locator('[data-body-status]')).toContainText('Enter a public Calendly link')
 await expect(canvas.locator('[data-booking-block]')).toHaveCount(0)
 await link.fill(provider+'?utm_campaign=discard-this&name=discard-this#ignored')
 await canvas.getByRole('button',{name:'Add booking',exact:true}).click()
 await expect(canvas.locator('[data-save-status]')).toHaveText('Draft saved. Not published.')
 await expect(canvas.locator('[data-booking-block]')).toContainText('Book an appointment')
 await expect(canvas.locator('[data-layout-selection]')).toContainText('Booking block selected.')
 await canvas.getByRole('button',{name:'Duplicate selection'}).click()
 await link.fill(secondProvider)
 await canvas.getByRole('button',{name:'Update selected booking'}).click()
 await expect(canvas.locator('[data-save-status]')).toHaveText('Draft saved. Not published.')
 const draft=(await state()).draft
 const findBookings=site=>site.pages.find(page=>page.slug==='services').sections.flatMap(section=>section.blocks).filter(block=>block.kind==='booking')
 const [block]=findBookings(draft.site)
 assert.deepEqual(findBookings(draft.site).map(block=>block.booking),[provider,secondProvider])
 const invalid=structuredClone(draft.site)
 findBookings(invalid)[0].booking='https://calendly.com.example.test/riverbend/consultation'
 const rejected=await write('/api/pane/prepare',{site:invalid,base:draft.id})
 assert.equal(rejected.status(),400)
 assert.match(await rejected.text(),/Enter a public Calendly link/)
 await canvas.goto(origin+'/preview/'+draft.id+'/services')
 await expect(canvas.locator('[data-booking-block]')).toHaveCount(2)
 for(const url of [provider,secondProvider])await expect(canvas.getByText('External content from '+url+' is disabled', {exact:false})).toBeVisible()
 await expect(canvas.locator('iframe')).toHaveCount(0)
 assert.equal((await editor.request.get(origin+path)).ok(),true)
 assert.ok(!(await (await editor.request.get(origin+path)).text()).includes('data-booking='))
 assert.equal((await write('/api/pane/publish',{revision:draft.id},editor)).status(),403)
 const synthetic={block:block.id,digest:'0'.repeat(64)}
 assert.equal((await write(path+'?pane-booking',synthetic)).status(),400,'Draft block is absent from the completion door')
 assert.equal(frameLoads,0,'Canvas and preview never request Calendly')
 await page.goto(origin+'/app/sites')
 await Promise.all([page.waitForURL(url=>url.searchParams.has('notice')),page.getByRole('button',{name:'Approve & publish',exact:true}).first().click()])
 assert.equal((await state()).live.id,draft.id)
 assert.equal((await write('/site/about?pane-booking',synthetic)).status(),400)
 assert.equal((await write(path+'?pane-booking',{...synthetic,digest:'not-a-digest'})).status(),400)
 assert.equal((await owner.request.post(origin+path+'?pane-booking',{headers:{Origin:'https://elsewhere.example.test'},data:synthetic})).status(),403)
 assert.equal((await owner.request.post(origin+path+'?pane-booking',{headers:{Origin:origin,'Sec-GPC':'1'},data:synthetic})).status(),204)

 for(const width of [1440,390]){
  const approved=width===1440
  const visitor=await browser.newContext({viewport:{width,height:950}})
  await scheduler(visitor)
  const tab=await visitor.newPage(), loadsBefore=frameLoads, requests=[]
  tab.on('request',request=>{if(new URL(request.url()).searchParams.has('pane-booking'))requests.push(request.postDataJSON())})
  const url=origin+path+'?utm_campaign='+encodeURIComponent(approved?campaign.toUpperCase():unapproved)+'&email=discard-this'
  const live=await tab.goto(url)
  assert.match(live.headers()['content-security-policy'],/frame-src about: https:\/\/calendly\.com(?:;|$)/)
  const bookings=tab.locator('[data-booking]'),booking=bookings.first()
  const allow=booking.getByRole('button',{name:'Allow external content'})
  await expect(allow).toBeEnabled()
  await expect(bookings.locator('iframe')).toHaveCount(0)
  assert.equal(frameLoads,loadsBefore)
  if(approved){
   await tab.getByRole('button',{name:'Allow custom code'}).click()
   const custom=tab.getByRole('region',{name:'Custom code choices'})
   await expect(custom.getByRole('status')).toContainText('Custom code is on.')
   await expect(custom.locator('iframe')).toHaveCount(1)
   await expect(bookings.locator('iframe')).toHaveCount(0)
   assert.equal(frameLoads,loadsBefore,'Custom code consent does not grant Calendly consent')
   await tab.getByRole('button',{name:'Keep custom code off'}).click()
  }
  await booking.getByRole('button',{name:'Keep external content off'}).click()
  assert.equal(frameLoads,loadsBefore)
  await allow.click()
  const iframe=booking.locator('iframe')
  const stub=booking.frameLocator('iframe')
  await expect(stub.getByRole('button',{name:'Complete booking'})).toBeVisible()
  await expect(bookings.last().frameLocator('iframe').getByRole('button',{name:'Complete booking'})).toBeVisible()
  assert.equal(frameLoads,loadsBefore+2)
  assert.deepEqual(Object.fromEntries(new URL(await iframe.getAttribute('src')).searchParams),{
   embed_domain:new URL(origin).host,embed_type:'Inline',utm_content:path,...(approved?{utm_campaign:campaign}:{}),
  })
  assert.equal(await iframe.getAttribute('referrerpolicy'),'no-referrer')
  assert.ok((await iframe.boundingBox()).width>=320,'The scheduler has room for its mobile layout')
  assert.ok(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'The scheduler fits the page viewport')

  await tab.evaluate(({eventUri,inviteeUri})=>{
   window.raisedGoals=[]
   window.addEventListener('pane:goal',event=>window.raisedGoals.push(event.detail))
   window.dispatchEvent(new MessageEvent('message',{origin:'https://calendly.com',source:window,
    data:{event:'calendly.event_scheduled',payload:{event:{uri:eventUri},invitee:{uri:inviteeUri}}}}))
  },{eventUri,inviteeUri:inviteeBase+(approved?'1':'2')})
  await stub.getByRole('button',{name:'Choose a date'}).click()
  const first=tab.waitForResponse(response=>bookingResponse(response)&&response.status()===201)
  const repeated=tab.waitForResponse(response=>bookingResponse(response)&&response.status()===204)
  await stub.getByRole('button',{name:'Complete booking'}).click()
  await Promise.all([first,repeated])
  await expect.poll(()=>tab.evaluate(()=>window.raisedGoals)).toEqual([{name:'Calendly bookings',value:1}])
  assert.equal(requests.length,2,'Only the matching completion messages were submitted')
  for(const request of requests){
   assert.match(request.digest,/^[a-f0-9]{64}$/)
   assert.equal(request.campaign,approved?campaign:'')
   assert.doesNotMatch(JSON.stringify(request),/api\.calendly\.com|synthetic-private-campaign|discard-this/)
  }
  if(approved){
   await tab.reload()
   const responses=[]
   tab.on('response',response=>{if(bookingResponse(response))responses.push(response.status())})
   await stub.getByRole('button',{name:'Complete booking'}).click()
   await expect.poll(()=>responses).toEqual([204,204])
   const otherTab=await visitor.newPage()
   await otherTab.goto(url)
   await expect(otherTab.locator('[data-booking] iframe')).toHaveCount(2)
   await otherTab.locator('[data-booking]').last().getByRole('button',{name:'Keep external content off'}).click()
   await expect(otherTab.locator('[data-booking] iframe')).toHaveCount(0)
   await expect(bookings.locator('iframe')).toHaveCount(0)
   await otherTab.close()
   await allow.click()
   await expect(bookings.locator('iframe')).toHaveCount(2)
  }
  await booking.getByRole('button',{name:'Keep external content off'}).click()
  await expect(bookings.locator('iframe')).toHaveCount(0)
  await visitor.close()
 }

 const privateVisitor=await browser.newContext({extraHTTPHeaders:{'Sec-GPC':'1'}})
 const loadsBefore=frameLoads
 await scheduler(privateVisitor)
 await privateVisitor.addInitScript(()=>{
  Object.defineProperty(navigator,'globalPrivacyControl',{value:true})
  localStorage.setItem('pane:embed-consent:https://calendly.com','allow')
 })
 const privateTab=await privateVisitor.newPage()
 await privateTab.goto(origin+path)
 await expect(privateTab.getByRole('button',{name:'Allow external content'}).first()).toBeDisabled()
 await expect(privateTab.getByRole('button',{name:'Allow external content'}).last()).toBeDisabled()
 await expect(privateTab.locator('[data-booking] iframe')).toHaveCount(0)
 assert.equal(frameLoads,loadsBefore,'GPC overrides saved consent')

 const report=(await state()).goals.find(goal=>goal.type==='booking')
 assert.equal(report.conversions,2,'Each invitee counts once even if two invitees share an event')
 assert.deepEqual(report.byPage.filter(row=>row.conversions).map(row=>[row.label,row.conversions]),[['services',2]])
 assert.deepEqual(report.byCampaign.filter(row=>row.conversions).map(row=>[row.label,row.conversions]),[[campaign,1],['Unapproved campaign tag',1]])
 await page.goto(origin+'/app/sites')
 const goal=page.getByRole('article',{name:'Calendly bookings'})
 await goal.getByText('By campaign',{exact:true}).click()
 await expect(goal).toContainText(campaign)
 await expect(goal).toContainText('Unapproved campaign tag')
 const storage=await fixture.inspectApplicationStorage()
 assert.equal(storage.pane_booking_receipts.length,2)
 assert.doesNotMatch(JSON.stringify(storage),/api\.calendly\.com|synthetic-private-campaign|discard-this/)
 console.log('Booking browser journey passed at 1440 and 390 px')
} finally {
 await browser.close()
 await fixture.stop()
}
