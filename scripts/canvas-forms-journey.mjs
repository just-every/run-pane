import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from '@playwright/test'

const fixture=await import('../tests/browser-runtime.mjs')
const {origin}=fixture
const browser=await chromium.launch({headless:true,...(process.env.PANE_CHROMIUM_PATH?{executablePath:process.env.PANE_CHROMIUM_PATH}:{}),args:['--no-sandbox']})
const owner=await browser.newContext(),visitor=await browser.newContext()
const page=await owner.newPage(),live=await visitor.newPage()
const getData=async()=> (await owner.request.get(origin+'/api/pane')).json()
const post=(context,path,data)=>context.request.post(origin+path,{headers:{Origin:origin},data,maxRedirects:0})
const submit=(context,path,multipart)=>context.request.post(origin+path,{headers:{Origin:origin},multipart,maxRedirects:0})
const call=async(path,data)=>{
 const response=await post(owner,path,data)
 assert.equal(response.status(),200,await response.text())
 return response.json()
}
const saved=()=>page.waitForFunction(()=>document.querySelector('[data-save-status]')?.textContent==='Draft saved. Not published.')
const field=(key,type,label)=>({key,type,label,help:'',placeholder:'',required:true})
const fields=[field('name','text','Your name'),field('email','email','Email address'),field('message','text','Project details')]
const quote={id:'workshop-quote',name:'Workshop quote',submit:'Request quote',confirmation:'Your quote request has arrived.',fields}
const consultation={id:'workshop-consultation',name:'Workshop consultation',submit:'Request consultation',confirmation:'Your consultation request has arrived.',fields}
const services='/site/services',gallery='[data-gallery]',formBlock=name=>page.getByRole('group',{name:name+' form block',exact:true})

async function above(first,second){
 const a=await first.boundingBox(),b=await second.boundingBox()
 assert.ok(a&&b&&a.y<b.y,'The first block is visually above the second.')
 assert.ok(await first.evaluate((node,selector)=>!!(node.compareDocumentPosition(document.querySelector(selector))&Node.DOCUMENT_POSITION_FOLLOWING),gallery),'The form precedes the gallery in reading order.')
}

try{
 await fixture.bootstrap(owner);await fixture.protect(visitor)
 await page.goto(origin+'/setup');await page.getByRole('checkbox').check()
 await page.getByRole('button',{name:'Finish setup'}).click();await page.waitForURL('**/app')
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 const png=await readFile('public/brand/icon-192.png')
 site.media=[{id:'workshop-photo',name:'Workshop photo',image:{src:'data:image/png;base64,'+png.toString('base64'),width:192,height:192,alt:'Workshop example image',decorative:false}}]
 site.forms=[quote,consultation]
 const servicePage=site.pages.find(page=>page.slug==='services')
 const video={title:'Workshop tour',url:'https://www.youtube-nocookie.com/embed/workshop-tour'}
 servicePage.sections=[{id:'service-details',blocks:[
  {id:'service-copy',kind:'text',text:servicePage.body,row:1},
  {id:'workshop-video',kind:'video',text:video.title,embed:video,row:2},
 ]}]
 servicePage.body+='\n\n'+video.title
 await call('/api/pane/prepare',{site})
 await call('/api/pane/publish',{revision:(await getData()).draft.id})

 await page.setViewportSize({width:1440,height:1000})
 await page.goto(origin+'/app?page=services')
 await page.getByText('Visual canvas',{exact:true}).click()
 await page.getByRole('link',{name:'Open visual canvas'}).click()
 await page.locator('[data-layout-canvas] [contenteditable="true"]').first().waitFor()
 await page.getByRole('button',{name:'Add gallery',exact:true}).click();await saved()
 const picker=page.getByLabel('Reusable form',{exact:true}),add=page.getByRole('button',{name:'Add form',exact:true})
 assert.equal(await add.isDisabled(),true)
 await picker.selectOption(quote.id);await add.click();await saved()
 const quoteBlock=formBlock(quote.name),canvasGallery=page.locator('[data-layout-canvas] '+gallery)
 assert.equal(await quoteBlock.getAttribute('contenteditable'),null)
 assert.ok((await quoteBlock.boundingBox()).y>(await canvasGallery.boundingBox()).y)
 await quoteBlock.dragTo(canvasGallery);await saved()
 await above(quoteBlock,canvasGallery)
 await picker.selectOption(consultation.id);await add.click();await saved()
 await quoteBlock.focus()
 const earlier=page.getByRole('button',{name:'Move earlier',exact:true}),later=page.getByRole('button',{name:'Move later',exact:true})
 await later.focus();await page.keyboard.press('Enter');await saved()
 assert.ok((await quoteBlock.boundingBox()).y>(await canvasGallery.boundingBox()).y)
 await earlier.focus();await page.keyboard.press('Enter');await saved()
 await page.reload();await quoteBlock.waitFor()
 await above(quoteBlock,canvasGallery)

 const {draft}=await getData(),edited=draft.site.pages.find(page=>page.slug==='services')
 const quoteId=await quoteBlock.getAttribute('data-block'),action=services+'?pane-form='+quoteId
 const invalid=structuredClone(draft.site)
 invalid.pages.find(page=>page.slug==='services').sections[0].blocks.find(block=>block.id===quoteId).formId='missing-form'
 const unrecognized=await post(owner,'/api/pane/prepare',{site:invalid,base:draft.id})
 assert.equal(unrecognized.status(),400)
 assert.match((await unrecognized.json()).error,/Choose an existing form/)
 assert.equal(edited.sections[0].blocks.find(block=>block.id===quoteId).formId,quote.id)
 const payload={idempotency:crypto.randomUUID(),name:'Canvas visitor',email:'canvas@example.test',message:'Please quote a chair repair.'}
 assert.equal((await submit(visitor,action,payload)).status(),405,'A draft block cannot receive a live submission.')
 await live.goto(origin+services)
 assert.equal(await live.locator('[data-form-block]').count(),0)

 await page.getByRole('link',{name:'Back to Pages'}).click()
 await page.getByRole('link',{name:'Preview this page'}).click()
 const preview=page.getByRole('region',{name:quote.name,exact:true})
 const previewBlock=page.locator('[data-form-block]').filter({has:preview})
 await above(previewBlock,page.locator(gallery))
 assert.equal(await preview.getByRole('button',{name:quote.submit}).isDisabled(),true)
 assert.equal(await preview.locator('form').count(),0)
 const previewPost=await submit(owner,new URL(page.url()).pathname,payload)
 assert.equal(previewPost.status(),200)
 assert.match(await previewPost.text(),/Draft preview: submissions are disabled/)
 assert.equal((await getData()).messages.length,0)

 await page.goto(origin+'/app?page=services')
 await page.getByRole('button',{name:'Send page for review'}).click()
 const pendingReview=(await getData()).pageRequests[0]
 await page.getByRole('button',{name:'Approve this page'}).click()
 await page.getByText('Selected page published. Other drafts are kept.',{exact:true}).waitFor()
 const liveQuote=live.getByRole('region',{name:quote.name,exact:true})
 const other=live.getByRole('region',{name:consultation.name,exact:true})
 const frameSources=response=>response.headers()['content-security-policy'].split(';').map(directive=>directive.trim()).filter(directive=>directive.startsWith('frame-src '))
 const liveResponse=await live.goto(origin+services)
 assert.deepEqual(frameSources(liveResponse),['frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com'])
 for(const width of [1440,390]){
  await live.setViewportSize({width,height:1000})
  await above(live.locator('[data-form-block]').filter({has:liveQuote}),live.locator(gallery))
 }
 assert.equal(await liveQuote.locator('form').getAttribute('action'),action)
 assert.notEqual(await liveQuote.getByLabel('Email address (required)').getAttribute('id'),await other.getByLabel('Email address (required)').getAttribute('id'))
 assert.equal((await submit(visitor,'/site/contact?pane-form='+quoteId,payload)).status(),405,'The block cannot take submissions through another page.')
 const invalidAnswer=await submit(visitor,action,{...payload,email:'invalid'})
 assert.equal(invalidAnswer.status(),400)
 assert.deepEqual(frameSources(invalidAnswer),frameSources(liveResponse))
 await live.setContent(await invalidAnswer.text())
 assert.equal(await liveQuote.getByLabel('Email address (required)').getAttribute('aria-invalid'),'true')
 assert.equal(await liveQuote.getByLabel('Project details (required)').inputValue(),payload.message)
 assert.equal(await other.getByLabel('Project details (required)').inputValue(),'')

 await live.goto(origin+services)
 for(const [label,value] of [['Your name',payload.name],['Email address',payload.email],['Project details',payload.message]]){
  await liveQuote.getByLabel(label+' (required)',{exact:true}).fill(value)
 }
 await liveQuote.getByRole('button',{name:quote.submit,exact:true}).click()
 await live.getByRole('status').filter({hasText:quote.confirmation}).waitFor()
 assert.equal(new URL(live.url()).searchParams.get('pane-form'),quoteId)
 if(process.env.PANE_LIVE_FIXTURE==='1')await fixture.advance(new Date().toISOString())
 await page.goto(origin+'/app/inquiries')
 const inbox=page.locator('.message').filter({hasText:payload.message})
 await inbox.getByRole('heading',{name:payload.name,exact:true}).waitFor()
 assert.match(await inbox.innerText(),/Workshop quote/)
 const [{form_id,submission}]=(await getData()).messages
 assert.equal(form_id,quote.id)
 assert.deepEqual([JSON.parse(submission).formName,JSON.parse(submission).page],[quote.name,'services'])

 const current=(await getData()).draft
 const changedSite=structuredClone(current.site)
 changedSite.forms.find(form=>form.id===quote.id).confirmation='The workshop will reply soon.'
 const changed=await call('/api/pane/prepare',{site:changedSite,base:current.id})
 await call('/api/pane/publish',{revision:changed.id})
 const stale=await post(owner,'/api/pane/page-publish',{base:changed.id,page:pendingReview.page_id,request:pendingReview.id})
 assert.equal(stale.status(),400)
 assert.match((await stale.json()).error,/Request review again after changing this page or its forms/)
 console.log('Canvas form browser journey passed: reusable form placement, drag and keyboard order, read-only draft preview, public validation and live inbox receipt under the selected form.')
}finally{await browser.close();await fixture.stop()}
