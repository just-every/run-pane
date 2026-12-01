import assert from 'node:assert/strict'
import {readFile,mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {chromium} from '@playwright/test'
const fixture=await import('../tests/import-browser-runtime.mjs')
const browser=await chromium.launch({headless:true,...(process.env.PANE_CHROMIUM?{executablePath:process.env.PANE_CHROMIUM}:{}),args:['--no-sandbox','--use-mock-keychain','--password-store=basic']})
const context=await browser.newContext(),page=await context.newPage(),origin=fixture.origin
const folder=resolve(process.env.PANE_SCREENSHOTS??'test-results/imports')
await mkdir(folder,{recursive:true});page.setDefaultTimeout(20000)
const data=async()=> (await context.request.get(origin+'/api/pane')).json()
const post=async(path,input)=>{
 const response=await context.request.post(origin+'/api/pane/'+path,{headers:{Origin:origin},data:input,maxRedirects:0})
 assert.equal(response.status(),200,await response.text());return response.json()
}
async function capture(name,width){await page.screenshot({path:resolve(folder,`${name}-${width}.png`),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,name+' overflow at '+width)}
async function tooltip(width,name){
 const account=page.locator('.account > summary')
 await page.locator('.screen-head h1,.pagebar h1').first().click();await account.hover()
 await page.waitForTimeout(120);assert.equal(await page.getByRole('tooltip').count(),0,'Tooltip waits on hover')
 await page.getByRole('tooltip').waitFor();assert.equal(await page.getByRole('tooltip').textContent(),'Account and team')
 await page.mouse.move(0,0);await page.keyboard.press('Tab');await account.focus()
 await page.getByRole('tooltip').waitFor({timeout:1000});await capture(name,width)
 await page.keyboard.press('Escape');assert.equal(await page.getByRole('tooltip').count(),0)
}
const scratch=await mkdtemp(resolve(tmpdir(),'synthetic-pane-import-'))
try{
 const cookie=await fixture.bootstrap(context)
 const sessionFile=resolve(scratch,'session')
 await writeFile(sessionFile,cookie,{mode:0o600})
 const helperFile=async(command,inputFile,...options)=>{
  const result=await promisify(execFile)(process.execPath,['scripts/pane.mjs',command,'--origin',origin,'--session-file',sessionFile,'--input',inputFile,...options],{maxBuffer:2000000})
  return JSON.parse(result.stdout)
 }
 const helper=async(command,input)=>{
  const inputFile=resolve(scratch,'input.json');await writeFile(inputFile,JSON.stringify(input),{mode:0o600})
  return helperFile(command,inputFile)
 }
 await page.goto(origin+'/setup');await page.getByRole('checkbox').check()
 await Promise.all([page.waitForURL('**/app'),page.getByRole('button',{name:'Finish setup'}).click()])
 const starter=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 const initial=await post('prepare',{site:starter});await post('publish',{revision:initial.id})
 const source=await readFile('fixtures/imports/migration-report.json','utf8')
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});await page.goto(origin+'/app/moves')
  await tooltip(width,'moves-tooltip')
  await page.getByLabel('Source export',{exact:true}).fill(source+' '.repeat(width===390?1:0))
  await Promise.all([page.waitForURL('**/app/import/dry-run'),page.getByRole('button',{name:'Check import'}).click()])
  assert.match(await page.locator('#migration-report').locator('..').textContent(),/No writes have been made/)
  assert.equal((await data()).draft.id,initial.id)
  await tooltip(width,'import-preflight')
  await Promise.all([page.waitForURL(url=>url.pathname==='/app/moves'),page.getByRole('button',{name:'Approve import'}).click()])
  const current=await data(),job=current.imports.find(job=>job.state==='completed')
  assert.equal(current.live.id,initial.id);assert.notEqual(current.draft.id,initial.id)
  const reportForm=page.locator('form[action="/app/import/dry-run"]').filter({has:page.locator(`input[name="job"][value="${job.id}"]`)})
  await Promise.all([page.waitForURL('**/app/import/dry-run'),reportForm.getByRole('button',{name:'View report'}).click()])
  const report=page.locator('#migration-report').locator('..')
  const reportText=await report.textContent();assert.match(reportText,/5 applied/);assert.match(reportText,/Dangling internal target:.*skipped/);assert.match(reportText,/Old form destination/);assert.match(reportText,/Traffic and sales analytics history stays/)
  await tooltip(width,'import-applied-report')
  await page.getByRole('heading',{name:'Fidelity recheck'}).scrollIntoViewIfNeeded();await page.screenshot({path:resolve(folder,`import-fidelity-${width}.png`)})
  await page.getByRole('link',{name:'Back to Moves'}).click()
  await Promise.all([page.waitForURL(url=>url.pathname==='/app/moves'&&url.searchParams.has('notice')),page.getByRole('button',{name:'Undo import',exact:true}).click()])
  assert.equal((await data()).draft.id,initial.id)
  const undoneForm=page.locator('form[action="/app/import/dry-run"]').filter({has:page.locator(`input[name="job"][value="${job.id}"]`)})
  await Promise.all([page.waitForURL('**/app/import/dry-run'),undoneForm.getByRole('button',{name:'View report'}).click()])
  assert.match(await page.locator('#migration-report').locator('..').textContent(),/The import was undone/)
  await capture('import-undone-report',width)
 }
 const webflowFile=resolve('fixtures/imports/webflow-cms.csv')
 const webflow='\n'+await readFile(webflowFile,'utf8')
 await page.goto(origin+'/app/moves')
 await page.getByLabel('Source export',{exact:true}).fill(webflow)
 await Promise.all([page.waitForURL('**/app/import/dry-run'),page.getByRole('button',{name:'Check import'}).click()])
 const webflowReview=await page.locator('#migration-report').locator('..').textContent()
 assert.match(webflowReview,/webflow-cms-csv/)
 assert.match(webflowReview,/collection item: 17 source · 0 planned/)
 assert.match(webflowReview,/page: 0 source · 7 planned/)
 assert.match(webflowReview,/Archived Webflow item/)
 assert.match(webflowReview,/https:\/\/juniper-bikes\.example\/services\/repairs/)
 assert.match(webflowReview,/Image on Rénovation vélo/)
 assert.match(webflowReview,/Old form destination: \/requests/)
 await capture('webflow-import-review',390)
 await Promise.all([page.waitForURL(url=>url.pathname==='/app/moves'),page.getByRole('button',{name:'Approve import'}).click()])
 const webflowDraft=await data()
 assert.equal(webflowDraft.live.id,initial.id)
 assert.equal(webflowDraft.draft.site.pages.length,7)
 assert.equal(webflowDraft.draft.site.pages[0].title,'Bikes, repairs & café')
 await page.goto(origin+'/preview/'+webflowDraft.draft.id+'/restoration')
 await page.getByRole('heading',{name:'Cadres & roues',level:2}).waitFor()
 assert.equal(await page.getByRole('link',{name:'Atelier',exact:true}).getAttribute('href'),'./repairs')
 assert.equal(await page.locator('.public-content img, .public-content iframe, .public-content form').count(),0)
 await page.goto(origin+'/app?page=repairs')
 assert.equal(await page.getByRole('textbox',{name:'Text',exact:true}).isEditable(),true)
 await page.goto(origin+'/app/moves')
 await Promise.all([page.waitForURL(url=>url.pathname==='/app/moves'&&url.searchParams.has('notice')),page.getByRole('button',{name:'Undo import',exact:true}).click()])
 assert.equal((await data()).draft.id,initial.id)
 const webflowPlan=await helperFile('import-plan',webflowFile)
 assert.deepEqual(webflowPlan.site,webflowDraft.draft.site)
 const webflowJob=await helperFile('import-apply',webflowFile,'--fingerprint',webflowPlan.fingerprint)
 assert.equal(webflowJob.report.counts.page.applied,7)
 assert.equal((await helperFile('import-apply',webflowFile,'--fingerprint',webflowPlan.fingerprint)).id,webflowJob.id)
 await post('import/undo',{job:webflowJob.id})
 assert.equal((await data()).draft.id,initial.id)

 // The committed exact-candidate scale journey exercises the documented WXR
 // acceptance inventory; unsupported posts/comments remain explicit exceptions.
 const wxr=await readFile('fixtures/imports/wordpress.xml','utf8')
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});await page.goto(origin+'/app/moves')
  await page.getByLabel('Source export',{exact:true}).fill(wxr)
  await Promise.all([page.waitForURL('**/app/import/dry-run'),page.getByRole('button',{name:'Check import'}).click()])
  const warning=page.getByText(/^Imported headings, lists and inline links/).first()
  await warning.scrollIntoViewIfNeeded();assert.match(await warning.textContent(),/Original visual layout and unsupported widgets/)
  assert.equal((await data()).draft.id,initial.id,'Rich-page preflight still makes no writes')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'WXR preflight overflow at '+width)
  await page.screenshot({path:resolve(folder,`import-rich-preflight-warning-${width}.png`)})
 }
 const plan=await post('import/dry-run',{source:wxr});assert.equal(plan.report.counts.post.source,100);assert.equal(plan.report.counts.comment.source,50)
 const applied=await post('import/apply',{source:wxr,fingerprint:plan.fingerprint});assert.equal(applied.report.counts.page.applied,2);assert.equal(applied.report.counts.post.applied,0)
 await post('import/undo',{job:applied.id})
 for(const provider of ['wix','webflow','framer','durable']){
  const source=await readFile(`fixtures/imports/${provider}.json`,'utf8'),plan=await post('import/dry-run',{source}),job=await post('import/apply',{source,fingerprint:plan.fingerprint})
  assert.equal(job.report.counts.page.applied,2);assert.ok(job.report.inventory.some(item=>item.reason));await post('import/undo',{job:job.id})
 }
 const richSource=await readFile('fixtures/imports/rich-page.json','utf8'),richPlan=await post('import/dry-run',{source:richSource}),richJob=await post('import/apply',{source:richSource,fingerprint:richPlan.fingerprint})
 const external=[];page.on('request',request=>{if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==origin)external.push(request.url())})
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});await page.goto(origin+'/preview/'+richJob.report.revision+'/home')
  const body=page.locator('.public-content')
  assert.equal(await body.locator('h1#welcome').textContent(),'Welcome')
  assert.equal(await body.locator('strong').textContent(),'bold');assert.equal(await body.locator('em').textContent(),'clear')
  assert.equal(await body.locator('ol').getAttribute('start'),'3');assert.equal(await body.locator('ol > li > ul > li').textContent(),'Nested')
  assert.equal(await body.locator('a').filter({hasText:'Visit hours'}).getAttribute('href'),'./about#hours')
  assert.equal(await body.locator('a').filter({hasText:'Visit hours'}).getAttribute('rel'),'noopener noreferrer')
  assert.equal(await body.locator('a[href="sms:+13035550100"]').textContent(),'Text')
  assert.equal(await body.locator('img,iframe').count(),0);assert.equal(await body.getByRole('img',{name:'Source alt'}).count(),1)
  assert.equal(await body.locator('pre code').textContent(),'synthetic-pane-1-'.repeat(50));assert.equal(await body.locator('figcaption').textContent(),'Source caption');assert.equal(await page.evaluate(()=>window.syntheticPane),undefined)
  await capture('import-structured-preview',width)
  await page.goto(origin+'/preview/'+richJob.report.revision+'/about');await page.getByRole('link',{name:'Welcome again',exact:true}).click()
  await page.waitForURL('**/home#welcome')
  await page.goto(origin+'/app?page=home');assert.equal(await page.getByLabel('Text',{exact:true}).isEditable(),false)
  await page.getByLabel('Text',{exact:true}).focus();await page.getByText('Imported formatting is preserved.',{exact:false}).scrollIntoViewIfNeeded()
  await capture('import-structured-editor',width);await tooltip(width,'import-structured-editor-tooltip')
 }
 assert.deepEqual(external,[],'Imported source scripts, widgets and media never load in preview or workspace')
 await post('import/undo',{job:richJob.id})
 for(const provider of ['wix','webflow','framer','durable']){
  const challenge=provider==='wix'?await helper('import-crawl-challenge',{origin:'https://synthetic-pane-1.example.com',provider}):await post('import/crawl-challenge',{origin:'https://synthetic-pane-1.example.com',provider})
  fixture.edge.proof=challenge.record.value
  const collections=provider==='webflow'||provider==='framer'?JSON.parse(await readFile(`fixtures/imports/${provider}.json`,'utf8')).collections:[]
  const input={challenge:challenge.challenge,confirm:'crawl-source',collections}
  const captured=provider==='wix'?await helper('import-crawl',input):await post('import/crawl',input)
  assert.equal(captured.plan.report.crawl.origin,'https://synthetic-pane-1.example.com')
  const applied=await post('import/apply',{source:captured.source,fingerprint:captured.plan.fingerprint})
  assert.equal(applied.report.counts.page.applied,3);assert.equal((await data()).live.id,initial.id)
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000});await page.goto(origin+'/app/moves')
   const form=page.locator('form[action="/app/import/dry-run"]').filter({has:page.locator(`input[name="job"][value="${applied.id}"]`)})
   await Promise.all([page.waitForURL('**/app/import/dry-run'),form.getByRole('button',{name:'View report'}).click()])
   const proof=page.getByText(/^Published source crawl verified for/)
   await proof.scrollIntoViewIfNeeded();await proof.waitFor()
   assert.match(await proof.textContent(),/synthetic-pane-1.example.com/)
   await page.screenshot({path:resolve(folder,`import-${provider}-verified-crawl-${width}.png`)})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Verified crawl report overflow at '+width)
   await tooltip(width,`import-${provider}-crawl-tooltip`)
  }
  await post('import/undo',{job:applied.id})
 }
 // Static-site strict undo: native review, separate owner publication and normal autosave.
 // Assertions run at desktop width; the same changed screens are captured on phone.
 const sourceRequests=fixture.edge.requests.length,dnsRequests=fixture.edge.dnsRequests.length
 const browserRequests=[]
 page.on('request',request=>{if(/^https?:/.test(request.url())&&new URL(request.url()).origin!==origin)browserRequests.push(request.url())})
 for(const width of [1440,390])for(const mode of ['published','edited']){
  await page.setViewportSize({width,height:1000});await page.goto(origin+'/app/moves')
  const source=JSON.stringify({...starter,name:`synthetic-pane-${width}-${mode}`}),before=await data()
  await page.getByLabel('Source export',{exact:true}).fill(source)
  await Promise.all([page.waitForURL('**/app/import/dry-run'),page.getByRole('button',{name:'Check import'}).click()])
  if(width===1440)assert.deepEqual((await data()).revisions,before.revisions,'Static preflight is read only')
  await capture('strict-undo-review-'+mode,width)
  await Promise.all([page.waitForURL(url=>url.pathname==='/app/moves'),page.getByRole('button',{name:'Approve import'}).click()])
  const applied=await data(),imported=applied.draft,job=applied.imports.find(row=>!before.imports.some(old=>old.id===row.id))
  if(width===1440){assert.ok(job);assert.deepEqual(applied.live,before.live);assert.notEqual(imported.id,before.draft.id)}
  await page.goto(origin+'/app?page=home')
  if(mode==='published'){
   await Promise.all([page.waitForURL(url=>url.pathname==='/app'&&url.searchParams.has('notice')),page.getByRole('button',{name:'Approve & publish',exact:true}).click()])
   if(width===1440){assert.equal((await data()).live.id,imported.id);assert.match(await (await context.request.get(origin+'/site')).text(),new RegExp(imported.site.name))}
  }else{
   const saved=page.waitForResponse(response=>new URL(response.url()).pathname==='/app/autosave'&&response.request().method()==='POST')
   await page.getByLabel('Text',{exact:true}).fill('synthetic-pane-1 ordinary browser edit')
   const response=await saved
   assert.equal(response.status(),200,await response.text())
   await page.getByText('Draft saved. Not published.',{exact:true}).waitFor()
   await capture('strict-undo-saved-edit',width)
   if(width===1440){assert.notEqual((await data()).draft.id,imported.id);assert.deepEqual((await data()).live,before.live)}
  }
  const state=await data(),custody=await fixture.custody()
  await page.goto(origin+'/app/moves')
  await tooltip(width,'strict-undo-'+mode+'-moves')
  const form=page.locator('form[action="/app/import/undo"]').filter({has:page.locator(`input[name="job"][value="${job.id}"]`)})
  const refused=page.waitForResponse(response=>new URL(response.url()).pathname==='/app/import/undo'&&response.request().method()==='POST')
  await form.getByRole('button',{name:'Undo import',exact:true}).click()
  const response=await refused
  assert.equal(response.status(),400,'Native undo refuses '+mode)
  if(width===1440){
   assert.match((await response.json()).error,mode==='published'?/published/:/newer draft/)
   const after=await data()
   for(const field of ['draft','live','revisions','approvals','imports'])assert.deepEqual(after[field],state[field],mode+' refusal preserves '+field)
   assert.deepEqual(after.revisions.find(row=>row.id===imported.id),imported,'Immutable imported content and hash remain exact')
   assert.deepEqual(await fixture.custody(),custody,'Refusal preserves original bytes and every journal')
  }
  await page.waitForURL('**/app/import/undo');await capture('strict-undo-'+mode+'-refused',width)
  await page.goto(origin+'/app/moves')
  const reportForm=page.locator('form[action="/app/import/dry-run"]').filter({has:page.locator(`input[name="job"][value="${job.id}"]`)})
  await Promise.all([page.waitForURL('**/app/import/dry-run'),reportForm.getByRole('button',{name:'View report'}).click()])
  if(width===1440)assert.match(await page.locator('#migration-report').locator('..').textContent(),/stored draft matches the reviewed snapshot/)
  await capture('strict-undo-'+mode+'-retained-report',width)
 }
 assert.equal(fixture.edge.requests.length,sourceRequests,'Static apply, edit, publish and undo make no source requests')
 assert.equal(fixture.edge.dnsRequests.length,dnsRequests,'Offline static imports grant no DNS authority')
 assert.deepEqual(browserRequests,[],'Static import proof makes no browser source requests')
 console.log('Strict static undo journey passed: published and normally edited imports refuse undo without changing content, identities, hashes, live selection, originals or journals; native Moves, owner publication and autosave shown at 1440 and 390 with no source requests.')
 console.log('Import journey passed at 1440/390: preflight, typed exceptions, fingerprinted unpublished apply, stored fidelity recheck, retained report/undo and hover/keyboard tooltips. Exact-candidate WXR inventory: 100 posts, 50 comments; two native pages applied. Offline provider captures and CSV exception fields reconciled separately; explicit DNS-verified Wix/Webflow/Framer/Durable captures, retained proof, preserved semantic page DOM, inert third-party content, readonly structured editor and tooltips pass at both widths.')
}finally{await context.close();await browser.close();await fixture.stop();await rm(scratch,{recursive:true,force:true})}
