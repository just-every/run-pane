import assert from 'node:assert/strict'
import {readFile, mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from '@playwright/test'
const entry = async path => (await readFile(path,'utf8')).match(/RER_OPEN\s+(https?:\/\/\S+)/)?.[1]
// A direct run starts with Pane's sample history. browser-proof shares its existing site.
const fixtureRuntime=process.env.PANE_BROWSER_FIXTURE?await import(import.meta.main?'../tests/browser-runtime.mjs?demo':'../tests/browser-runtime.mjs'):null
const first = fixtureRuntime?fixtureRuntime.origin:await entry(process.env.PANE_LAUNCH_LOG), second = fixtureRuntime?fixtureRuntime.origin:await entry(process.env.PANE_SECOND_LAUNCH_LOG ?? process.env.PANE_LAUNCH_LOG)
if (!first || !second) throw Error('A native local dev entry is required for each isolated browser context.')
const origin = new URL(first).origin, folder = resolve(process.env.PANE_SCREENSHOTS ?? 'test-results/editing')
await mkdir(folder,{recursive:true})
const browser = await chromium.launch({headless:true,executablePath:process.env.PANE_CHROMIUM_PATH,args:['--use-mock-keychain','--password-store=basic']})
const a = await browser.newContext(), b = await browser.newContext({acceptDownloads:true})
let page = await a.newPage()
const other = await b.newPage()
for (const tab of [page,other]) tab.setDefaultTimeout(20000)
const text = tab => tab.getByLabel('Text',{exact:true})
async function saved(tab) {await tab.waitForFunction(()=>document.querySelector('[data-save-status]')?.textContent==='Draft saved. Not published.')}
async function checkSaveCue() {
 const detail=await page.locator('[data-save-status][role=status]').innerText()
 const note=await page.locator('[data-publication-note]').innerText()
 // The bar gives the same outcome. The field can add the reason or next step.
 assert.ok(detail && note.startsWith(detail.split('. ')[0]),`Page bar “${note}” disagrees with “${detail}”`)
}
async function capture(tab,name) {
 const comparison=tab.locator('[data-conflict]:not([hidden])')
 if(await comparison.count())await comparison.scrollIntoViewIfNeeded()
 await tab.screenshot({path:resolve(folder,name+'.png'),fullPage:true})
 assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,name+' overflow')
}
const services=origin+'/app?page=services', about=origin+'/app?page=about', autosave=origin+'/app/autosave'
const dock=slug=>page.locator(`.dock a[href="/app?page=${slug}"]`)
async function liveServices() {
 const response=await page.request.get(origin+'/site/services')
 assert.equal(response.status(),200)
 return response.text()
}
async function draftBody() {
 const response=await page.request.get(origin+'/api/pane')
 assert.equal(response.status(),200)
 return (await response.json()).draft.site.pages.find(item=>item.slug==='services').body
}
// Send the real request to the Worker. Only delivery of its response to the tab waits.
async function holdSave(start,tab=page,url=autosave) {
 const intercepted=Promise.withResolvers()
 await tab.route(url,intercepted.resolve,{times:1})
 const [request]=await Promise.all([tab.waitForRequest(url),start()])
 assert.equal(request.method(),'POST')
 const route=await intercepted.promise, response=await route.fetch()
 assert.equal(response.status(),200)
 return {release:()=>route.fulfill({response}),disconnect:()=>route.abort('connectionreset')}
}
async function cancelClose(tab=page) {
 const [warning]=await Promise.all([tab.waitForEvent('dialog'),tab.close({runBeforeUnload:true})])
 assert.equal(warning.type(),'beforeunload')
 await warning.dismiss()
}
async function undoAndLeave(width,link=dock('about')) {
 const original=await text(page).inputValue(), edit=original+`\n\nUnintended edit ${width}.`
 assert.equal(await draftBody(),original)
 const pending=await holdSave(()=>text(page).fill(edit))
 assert.equal(await draftBody(),edit,'The write committed before Undo')
 await page.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await text(page).inputValue(),original)
 assert.notEqual(await page.locator('[data-save-status]').innerText(),'Draft saved. Not published.')
 await link.click()
 assert.equal(page.url(),services,'The link must wait for the outstanding write')
 return {original,edit,...pending}
}
async function reopenServices(expected) {
 await page.waitForURL(about)
 assert.equal(await draftBody(),expected,'The last edit was durable when the dock opened About')
 await dock('services').click()
 await page.waitForURL(services)
 assert.equal(await text(page).inputValue(),expected,'Reopening Services reads the last edit')
}
async function unconfirmed(refusal) {
 const check=page.getByRole('button',{name:'Check latest draft',exact:true})
 await page.locator('[data-conflict]').waitFor()
 await checkSaveCue()
 assert.notEqual(await page.locator('[data-publication-note]').innerText(),refusal,'Losing the reply is not a refusal')
 assert.equal(await check.isEnabled(),true)
 assert.equal(await page.locator('[data-copy]').isVisible(),true)
 assert.equal(await page.locator('[data-merge]').isVisible(),false)
 assert.equal(await page.locator('[data-load]').isVisible(),false)
 await cancelClose()
 await dock('about').click()
 assert.equal(page.url(),services)
 return check
}
async function checkLatest(check) {
 const [read]=await Promise.all([page.waitForResponse(origin+'/api/pane'),check.click()])
 assert.equal(read.request().method(),'GET')
 assert.equal(read.status(),200)
 await page.locator('[data-latest]').waitFor()
 await checkSaveCue()
 return page.locator('[data-latest]').innerText()
}
async function navigationDuringSave(width) {
 const saves=[]
 const record=response=>{if(response.url()===autosave)saves.push(response.status())}
 const disconnected=request=>{if(request.url()===autosave)saves.push('disconnected')}
 page.on('response',record)
 page.on('requestfailed',disconnected)
 const first=await undoAndLeave(width)
 await first.release()
 await reopenServices(first.original)
 assert.deepEqual(saves.splice(0),[200,200],'Only the edit and Undo write, never the clean return link')

 // Hold the corrective save too. A later edit must survive the same link click.
 const second=await undoAndLeave(width)
 await cancelClose()
 const undo=await holdSave(second.release)
 assert.equal(await draftBody(),second.original)
 const extra=second.original+`\n\nFinal edit ${width}.`
 await text(page).fill(extra)
 await undo.release()
 await reopenServices(extra)
 assert.deepEqual(saves.splice(0),[200,200,200])

 // Preview destinations depend on the revision returned by the final write.
 const preview=await undoAndLeave(width,page.getByRole('link',{name:'Preview this page',exact:true}))
 const line=`Latest private preview edit ${width}.`
 await text(page).fill(preview.original+'\n\n'+line)
 await preview.release()
 await page.waitForURL('**/preview/*/services')
 assert.equal(await draftBody(),preview.original+'\n\n'+line)
 assert.ok((await page.locator('main').innerText()).includes(line),'Preview must follow the last saved revision')
 assert.deepEqual(saves.splice(0),[200,200])
 await page.goto(services)

 // A whitespace-only title passes required but the real revision validator refuses it.
 const refused=await undoAndLeave(width)
 await page.locator('[name="page.services.title"]').fill('   ')
 await refused.release()
 await page.locator('[data-save-status]').filter({hasText:/^Draft not saved/}).waitFor()
 await checkSaveCue()
 const refusal=await page.locator('[data-publication-note]').innerText()
 assert.deepEqual(saves.splice(0),[200,400])
 assert.equal(page.url(),services)
 assert.equal(await text(page).inputValue(),refused.original)
 assert.equal(await draftBody(),refused.edit)
 await capture(page,`refused-save-${width}`)
 await cancelClose()
 await page.getByRole('button',{name:'Undo',exact:true}).click()
 await dock('about').click()
 await reopenServices(refused.original)
 assert.deepEqual(saves.splice(0),[200],'Correcting the title permits an explicit retry')

 // The corrective write committed A. Checking can recover it without another write.
 const corrected=await undoAndLeave(width)
 const correction=await holdSave(corrected.release)
 assert.equal(await draftBody(),corrected.original)
 await correction.disconnect()
 const check=await unconfirmed(refusal)
 await capture(page,`unconfirmed-save-${width}`)
 const local=corrected.original+`\n\nLocal only ${width}.`
 await text(page).fill(local)
 const latest=await checkLatest(check)
 assert.ok(latest.includes(corrected.original) && !latest.includes(corrected.edit))
 assert.equal(await text(page).inputValue(),local,'Checking keeps edits made after the lost response')
 const comparison=page.locator('[data-conflict] p'), different=await comparison.innerText()
 await page.getByRole('button',{name:'Undo',exact:true}).click()
 assert.equal(await text(page).inputValue(),corrected.original)
 assert.notEqual(await comparison.innerText(),different,'The text comparison follows Undo')
 await capture(page,`unconfirmed-undo-${width}`)
 await Promise.all([page.waitForEvent('domcontentloaded'),page.locator('[data-load]').click()])
 await dock('about').click()
 await reopenServices(corrected.original)
 assert.deepEqual(saves.splice(0),[200,'disconnected'],'No retry or overwrite after the corrective reply was lost')

 // When only B committed, Undo is still local. Checking must not replay it.
 const lost=await undoAndLeave(width)
 await lost.disconnect()
 const compare=await unconfirmed(refusal)
 assert.ok((await checkLatest(compare)).includes(lost.edit))
 assert.equal(await text(page).inputValue(),lost.original)
 assert.equal(await draftBody(),lost.edit)
 assert.deepEqual(saves.splice(0),['disconnected'],'Comparison only reads the latest saved draft')
 // A real intervening write must still refuse a merge based on the old comparison.
 const intervening=`Change during recovery ${width}.`
 await other.goto(services)
 await text(other).fill(lost.edit+'\n\n'+intervening);await saved(other)
 await page.getByRole('button',{name:'Save merged draft',exact:true}).click()
 await page.locator('[data-latest]').filter({hasText:intervening}).waitFor()
 await checkSaveCue()
 assert.equal(await text(page).inputValue(),lost.original)
 await page.getByRole('button',{name:'Save merged draft',exact:true}).click()
 await saved(page)
 await checkSaveCue()
 assert.equal(await draftBody(),lost.original)
 assert.deepEqual(saves.splice(0),[409,200],'Retry compares the committed write before an explicit merge')

 // A required field can also block the next save before a request is sent.
 await page.locator('[name="page.services.title"]').fill('')
 await dock('about').click()
 assert.equal(page.url(),services)
 await checkSaveCue()
 await page.getByRole('button',{name:'Undo',exact:true}).click()
 await saved(page)
 await checkSaveCue()
 assert.deepEqual(saves,[],'Undo back to the saved fields needs no write')

 const competing=await undoAndLeave(width)
 await checkSaveCue()
 const marker=`Newer draft from another editor ${width}.`, remote=competing.original+'\n\n'+marker
 await other.goto(services)
 await text(other).fill(remote);await saved(other)
 await competing.release()
 await page.locator('[data-conflict]').waitFor()
 assert.equal(page.url(),services)
 assert.equal(await text(page).inputValue(),competing.original)
 assert.ok((await page.locator('[data-latest]').innerText()).includes(marker))
 assert.equal(await draftBody(),remote,'The stale Undo never overwrites the other draft')
 await page.getByRole('button',{name:'Use latest draft',exact:true}).click()
 await page.waitForFunction(expected=>document.querySelector('#page-text')?.value===expected,remote)
 assert.equal(await draftBody(),remote)
 assert.deepEqual(saves,[200,409],'Using the newer draft discards locally without another write')
 page.off('response',record)
 page.off('requestfailed',disconnected)
}
async function bodyRecovery(tab,peer,{url,readURL,read,kind},width) {
 for(const target of [tab,peer])await target.setViewportSize({width,height:1000})
 await tab.goto(url)
 const block=target=>target.getByRole('textbox',{name:'Block text',exact:true}).first()
 const local=block(tab),original=await local.innerText(),saveURL=await tab.locator('form[data-autosave]').evaluate(form=>form.action)
 const status=tab.locator('[data-save-status][role=status]'),comparison=tab.locator('[data-latest]')
 const panel=tab.locator('[data-conflict]'),guidance=panel.locator('p')
 const check=tab.getByRole('button',{name:'Check latest draft'}),merge=tab.locator('[data-merge]'),load=tab.locator('[data-load]')
 const back=tab.locator('.canvas-toolbar a'),undo=tab.locator('[data-undo]')
 const saves=[]
 const record=response=>{if(response.url()===saveURL)saves.push(response.status())}
 const lost=request=>{if(request.url()===saveURL)saves.push('disconnected')}
 tab.on('response',record)
 tab.on('requestfailed',lost)
 async function checkDraft(expected) {
  const [response]=await Promise.all([tab.waitForResponse(readURL),check.click()])
  assert.equal(response.request().method(),'GET')
  assert.equal(response.status(),200)
  await comparison.waitFor()
  assert.ok((await comparison.innerText()).includes(expected))
  assert.ok(await comparison.evaluate(node=>node===document.activeElement),'Focus follows the check into the saved text')
 }

 // The Worker has committed B. Undo to A while its response is still in flight.
 const sent=`Workshop closes at six, ${kind} ${width}.`
 const pending=await holdSave(()=>local.fill(sent),tab,saveURL)
 assert.equal(await read(),sent)
 await undo.click()
 assert.equal(await local.innerText(),original)
 await back.click()
 assert.equal(tab.url(),url)
 await pending.disconnect()
 await check.waitFor()
 const unconfirmed=await status.innerText()
 assert.equal(await merge.isVisible(),false)
 assert.equal(await load.isVisible(),false)
 await cancelClose(tab)
 await back.click()
 assert.equal(tab.url(),url)
 await tab.locator('form[data-autosave] button[type=submit]').click()
 const next=`Workshop closes at eight, ${kind} ${width}.`
 await local.fill(next)
 const [download]=await Promise.all([tab.waitForEvent('download'),tab.locator('[data-copy]').click()])
 const copy=JSON.parse(await readFile(await download.path(),'utf8'))
 assert.equal(JSON.parse(copy.sections)[0].blocks[0].text,next)
 // Losing the read too must leave the check available and writes paused.
 await tab.route(readURL,route=>route.abort('connectionreset'),{times:1})
 await Promise.all([tab.waitForEvent('requestfailed',request=>request.url()===readURL),check.click()])
 assert.equal(await merge.isVisible(),false)
 await checkDraft(sent)
 assert.equal(await local.innerText(),next)
 assert.equal(await read(),sent)
 await tab.evaluate(await readFile('node_modules/axe-core/axe.min.js','utf8'))
 assert.deepEqual(await panel.evaluate(async node=>(await axe.run(node)).violations.map(issue=>issue.id)),[])
 await capture(tab,`${kind}-lost-reply-${width}`)
 assert.deepEqual(saves.splice(0),['disconnected'],'Checking and editing the retained copy only read the draft')
 await merge.click();await saved(tab)
 assert.equal(await read(),next)
 assert.deepEqual(saves.splice(0),[200],'The first merge uses the checked base')
 await tab.reload()
 assert.equal(await local.innerText(),next)

 // This time the write never reached the Worker. Only the previous merge is saved.
 const missed=`Saturday opening, ${kind} ${width}.`
 await tab.route(saveURL,route=>route.abort('internetdisconnected'),{times:1})
 await local.fill(missed);await check.waitFor()
 assert.equal(await status.innerText(),unconfirmed)
 await checkDraft(next)
 assert.equal(await read(),next)
 assert.equal(await local.innerText(),missed)
 const different=await guidance.innerText()
 await undo.click()
 assert.equal(await local.innerText(),next)
 assert.notEqual(await guidance.innerText(),different,'The comparison follows Undo back to the saved words')
 await tab.locator('[data-redo]').click()
 await merge.click();await saved(tab)
 assert.equal(await read(),missed)
 assert.deepEqual(saves.splice(0),['disconnected',200])

 // An empty text block reaches the section validator and is really refused.
 const [refusal]=await Promise.all([tab.waitForResponse(saveURL),local.fill('')])
 assert.equal(refusal.status(),400)
 await status.filter({hasText:(await refusal.json()).error}).waitFor()
 assert.equal(await panel.isVisible(),false)
 assert.equal(await read(),missed)
 await cancelClose(tab)
 const fixed=`Open on Saturdays, ${kind} ${width}.`
 await local.fill(fixed);await saved(tab)
 assert.equal(await read(),fixed)
 assert.deepEqual(saves.splice(0),[400,200])

 // A second writer also changes the draft while the comparison is open.
 const remote=`Closed on Saturdays, ${kind} ${width}.`,newer=remote+' Open Sunday.'
 await peer.goto(url);await block(peer).fill(remote);await saved(peer)
 await local.fill(next);await comparison.filter({hasText:remote}).waitFor()
 assert.equal(await local.innerText(),next)
 await block(peer).fill(newer);await saved(peer)
 await merge.click();await comparison.filter({hasText:newer}).waitFor()
 assert.equal(await local.innerText(),next)
 assert.equal(await read(),newer)
 await Promise.all([tab.waitForEvent('domcontentloaded'),load.click()])
 assert.equal(await local.innerText(),newer)
 assert.deepEqual(saves.splice(0),[409,409],'A stale merge cannot replace a newer draft, and loading it never writes')

 // Even a matching lost save can become stale before the writer finishes merging.
 const later=await holdSave(()=>local.fill(sent),tab,saveURL)
 await later.disconnect()
 await checkDraft(sent)
 const matching=await guidance.innerText()
 await local.fill(next)
 assert.notEqual(await guidance.innerText(),matching)
 const description=`Workshop sign, ${kind} ${width}.`
 await peer.reload();await block(peer).fill(remote)
 await peer.locator('[data-layout-canvas] [data-gallery]').click()
 await peer.locator('[data-gallery-alt]').fill(description);await saved(peer)
 await merge.click();await comparison.filter({hasText:remote}).waitFor()
 assert.equal(await read(),remote)
 assert.equal(await local.innerText(),next)
 const combined=remote+' '+next
 await local.fill(combined);await merge.click();await saved(tab)
 assert.equal(await read(),combined)
 await tab.reload()
 assert.equal(await tab.locator('[data-layout-canvas] [data-gallery] img').getAttribute('alt'),description,'A text merge preserves the other writer’s image description')
 assert.deepEqual(saves.splice(0),['disconnected',409,200],'Only an explicit merge against the refreshed version combines the edits')

 // The unwanted description was committed. Undo has to replace it, not skip it as unchanged.
 await tab.locator('[data-layout-canvas] [data-gallery]').click()
 const unwanted=await holdSave(()=>tab.locator('[data-gallery-alt]').fill(`Wrong sign, ${kind} ${width}.`),tab,saveURL)
 await unwanted.disconnect();await check.waitFor()
 await undo.click();await checkDraft(combined)
 await merge.click();await saved(tab);await tab.reload()
 assert.equal(await tab.locator('[data-layout-canvas] [data-gallery] img').getAttribute('alt'),description,'Undo after a lost reply restores the image description')
 assert.deepEqual(saves.splice(0),['disconnected',200])
 tab.off('response',record)
 tab.off('requestfailed',lost)
}

async function bodyEditors() {
 const fixture=await import('../tests/browser-runtime.mjs?draft-bodies'),{origin}=fixture
 const owner=await browser.newContext(),ownerTab=await owner.newPage(),headers={Origin:origin}
 const json=async response=>{assert.equal(response.status(),200);return response.json()}
 const state=()=>owner.request.get(origin+'/api/pane').then(json)
 try {
  await fixture.bootstrap(owner)
  const setup=await owner.request.post(origin+'/setup',{headers,form:{confirm:'yes'},maxRedirects:0})
  assert.equal(setup.status(),303)
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
  site.blogs=[{id:'news',title:'News',prefix:'news',pageSize:10,comments:false}]
  const src='data:image/png;base64,'+(await readFile('public/brand/icon-192.png')).toString('base64')
  site.media=[{id:'sign',name:'Workshop sign',image:{src,width:192,height:192,decorative:false,alt:'Old sign'}}]
  site.collections=[{id:'work',title:'Work',prefix:'work',fields:[{id:'details',label:'Details',type:'richText',required:true}],
   items:[{id:'desk',slug:'desk',title:'Desk',values:{details:{body:'An old oak desk.'}}}]}]
  const draft=await owner.request.post(origin+'/api/pane/prepare',{headers,data:{site}}).then(json)
  await owner.request.post(origin+'/api/pane/publish',{headers,data:{revision:draft.id}}).then(json)
  const live=(await state()).live
  for(const role of ['author','editor']){
   const context=await browser.newContext(),member=await context.newPage(),post=role==='author'
   try {
    const link=await fixture.invitePerson(owner,{email:role+'@example.test',displayName:'Workshop '+role,roles:[role]})
    await member.goto(link)
    await member.getByRole('button',{name:/Confirm/}).click()
    await member.waitForURL(url=>url.pathname===(post?'/app/posts':'/app'))
    const created=post&&await context.request.post(origin+'/api/pane/posts/save',{headers,data:{
     base:draft.id,blog:'news',content:{slug:'repair',title:'Repair notes',body:'A new repair.'},
    }}).then(json)
    const id=post&&created.posts[0].id
    const target=post?{
     kind:'post',url:origin+'/app/posts/canvas?id='+id,readURL:origin+'/api/pane/posts',
     read:async()=>(await state()).draft.site.posts.find(post=>post.id===id).content.body,
    }:{
     kind:'item',url:origin+'/app/collections/canvas?collection=work&item=desk&field=details',readURL:origin+'/api/pane/collections',
     read:async()=>(await state()).draft.site.collections[0].items[0].values.details.body,
    }
    // The owner starts the gallery from the site library. The author needs a post copy.
    await ownerTab.goto(target.url)
    await ownerTab.locator('[data-add-gallery]').click();await saved(ownerTab)
    // A post author receives just their posts on conflict. The owner gets a revision.
    await bodyRecovery(member,ownerTab,target,1440)
    await bodyRecovery(ownerTab,member,target,390)
    if(post){
     // Checking a lost title change and accepting it must not reopen a post
     // the author has since submitted for review.
     const title=ownerTab.locator('[name=title]'),edited='Saturday repairs'
     const pending=await holdSave(()=>title.fill(edited),ownerTab,origin+'/app/posts/save')
     const current=(await state()).draft
     assert.equal(current.site.posts.find(row=>row.id===id).state,'draft')
     const review=await context.request.post(origin+'/api/pane/posts/submit',{headers,data:{base:current.id,id}}).then(json)
     await pending.disconnect()
     await ownerTab.getByRole('button',{name:'Check latest draft'}).click()
     await ownerTab.locator('[data-latest]').filter({hasText:edited}).waitFor()
     await Promise.all([ownerTab.waitForEvent('domcontentloaded'),ownerTab.locator('[data-load]').click()])
     assert.equal(await title.inputValue(),edited)
     const retained=(await state()).draft
     assert.equal(retained.id,review.base)
     assert.equal(retained.site.posts.find(row=>row.id===id).state,'review')
    }
    assert.deepEqual((await state()).live,live)
    console.log(`${target.kind} at 1440 and 390: lost reply, missed request, refusal and stale merge recovered with the live revision unchanged.`)
   } finally {await context.close()}
  }
 } finally {await owner.close();await fixture.stop()}
}
// The fields work before their script arrives, and keep working if it never does.
async function lateScript(width) {
 const tab=await a.newPage(),script='**/pane-draft.mjs',arrival=Promise.withResolvers()
 const status=tab.locator('[data-save-status][role=status]'),original=await draftBody()
 tab.setDefaultTimeout(20000);await tab.setViewportSize({width,height:1000})
 try {
  await tab.route(script,async route=>{await arrival.promise;await route.continue()})
  await tab.goto(services,{waitUntil:'commit'})
  const early=original+`\n\nTyped before the script ${width}.`
  await text(tab).fill(early)
  const waiting=await status.innerText()
  arrival.resolve();await saved(tab)
  assert.equal(await draftBody(),early,'The first words are saved without another edit')
  await tab.getByRole('button',{name:'Undo',exact:true}).click();await saved(tab)
  assert.equal(await draftBody(),original)

  await tab.unroute(script);await tab.route(script,route=>route.abort('connectionreset'))
  await tab.goto(services)
  const manual=original+`\n\nSaved with the button ${width}.`
  await text(tab).fill(manual)
  assert.equal(await status.innerText(),waiting,'A missing script never promises an automatic save')
  await capture(tab,`script-missing-${width}`)
  await Promise.all([tab.waitForURL(url=>url.searchParams.has('notice')),tab.getByRole('button',{name:'Prepare draft revision',exact:true}).click()])
  assert.equal(await draftBody(),manual)
  await tab.unroute(script);await tab.goto(services)
  assert.notEqual(await status.innerText(),waiting)
  await text(tab).fill(original);await saved(tab)
 } finally {await tab.close()}
}
// The browser puts this tab's older words back over someone else's newer draft.
async function backToNewerDraft(width) {
 const tab=await a.newPage(),original=await draftBody(),mine=original+`\n\nBefore leaving ${width}.`,newer=original+`\n\nSaved while away ${width}.`
 tab.setDefaultTimeout(20000);await tab.setViewportSize({width,height:1000})
 try {
  await tab.goto(services);await text(tab).fill(mine);await saved(tab)
  await tab.goto(about)
  await other.goto(services);await text(other).fill(newer);await saved(other)
  await tab.goBack()
  await tab.getByRole('button',{name:'Check latest draft'}).click()
  await tab.locator('[data-latest]').filter({hasText:`Saved while away ${width}.`}).waitFor()
  assert.equal(await text(tab).inputValue(),mine,'The older words stay in the tab to compare')
  await Promise.all([tab.waitForEvent('domcontentloaded'),tab.locator('[data-load]').click()])
  assert.equal(await text(tab).inputValue(),newer)
  assert.equal(await draftBody(),newer,'Going back never replaces the newer draft')
  await text(tab).fill(original);await saved(tab)
 } finally {await tab.close()}
}
// An older tab still holds what someone else has replaced. A merge adds only this tab's own change.
async function mergeKeepsNewer(width) {
 const tab=await a.newPage(),merge=tab.getByRole('button',{name:'Save merged draft',exact:true})
 const pages=async()=>Object.fromEntries((await (await page.request.get(origin+'/api/pane')).json()).draft.site.pages.map(item=>[item.slug,item]))
 const before=await pages(),title=other.getByLabel('Page title',{exact:true})
 const renamed=`Hat care ${width}`,mine=`Two friends opened the workshop ${width}.`,theirs=`The workshop opened in spring ${width}.`
 tab.setDefaultTimeout(20000);await tab.setViewportSize({width,height:1000})
 try {
  await tab.goto(about);await other.goto(services)
  await title.fill(renamed);await saved(other)
  await text(tab).fill(mine);await merge.click();await saved(tab)
  assert.deepEqual([(await pages()).services.title,(await pages()).about.body],[renamed,mine],'A merge keeps the title someone else saved')
  await tab.getByRole('button',{name:'Undo',exact:true}).click();await saved(tab)
  assert.deepEqual([(await pages()).services.title,(await pages()).about.body],[renamed,before.about.body],'Undo after a merge keeps it too')

  // Both change the same words. The saved ones are named before they can be replaced.
  await other.goto(about);await text(other).fill(theirs);await saved(other)
  await text(tab).fill(mine)
  await tab.locator('.draft-replaced li').filter({hasText:theirs}).waitFor()
  await capture(tab,`merge-replaces-${width}`)
  assert.equal((await pages()).about.body,theirs)
  await merge.click();await saved(tab)
  assert.deepEqual([(await pages()).services.title,(await pages()).about.body],[renamed,mine])
  // Undo can go back over several steps after a merge. None of them puts this tab's older words over the newer saved ones.
  const newest=`The workshop opened in autumn ${width}.`,undo=tab.getByRole('button',{name:'Undo',exact:true})
  await other.reload();await text(other).fill(newest);await saved(other)
  await tab.getByLabel('Page title',{exact:true}).fill(`About us ${width}`);await merge.click();await saved(tab)
  while(await undo.isEnabled())await undo.click()
  await saved(tab)
  assert.deepEqual([(await pages()).about.title,(await pages()).about.body],[before.about.title,newest])
  await text(tab).fill(before.about.body);await saved(tab)
  await other.goto(services);await title.fill(before.services.title);await saved(other)
 } finally {await tab.close()}
}
// One tab moves pages and keeps writing. The menu follows each page, and no later save puts an old address or menu back.
async function addressKeepsSaving(width) {
 const tab=await a.newPage(),site=async()=>(await (await page.request.get(origin+'/api/pane')).json()).draft.site
 const address=id=>tab.locator(`[data-page-id="${id}"] [data-page-field=slug]`)
 const menu=tab.locator('#navigation-main'),undo=tab.getByRole('button',{name:'Undo',exact:true})
 const before=await site(),ids=Object.fromEntries(before.pages.map(item=>[item.slug,item.id??item.slug]))
 const draft=async()=>{const {pages,navigation}=await site();return [pages.find(item=>(item.id??item.slug)===ids.about).body,navigation.main]}
 const write=async words=>{await text(tab).fill(words);await saved(tab);return draft()}
 tab.setDefaultTimeout(20000);await tab.setViewportSize({width,height:1000})
 try {
  await tab.goto(about)
  await tab.locator('.navigation-settings > summary').click();await tab.locator('.page-organization > summary').click()
  await menu.fill('More | page:hours\n> About us | page:about\nServices | page:services');await saved(tab)
  await address(ids.hours).fill('opening');await saved(tab)
  assert.deepEqual(await write(`Moved once ${width}.`),[`Moved once ${width}.`,[{label:'More',page:'opening',children:[{label:'About us',page:'about'}]},{label:'Services',page:'services'}]],'The save after a new address keeps the words and the menu')
  assert.ok((await menu.inputValue()).startsWith('More | page:opening'),'The menu field shows the new address')
  await capture(tab,`address-then-words-${width}`)
  // Two pages trade addresses, and the menu still leads to the same pages.
  await address(ids.hours).fill('services');await address(ids.services).fill('opening');await saved(tab)
  const traded=[{label:'More',page:'services',children:[{label:'About us',page:'about'}]},{label:'Services',page:'opening'}]
  assert.deepEqual(await write(`Traded ${width}.`),[`Traded ${width}.`,traded])
  // The page a dropdown hangs on goes. Its other links stay, on every later save.
  await tab.locator(`[data-page-id="${ids.hours}"] [data-page-action=delete]`).click();await saved(tab)
  assert.deepEqual((await write(`Deleted ${width}.`))[1],[{label:'More',children:[{label:'About us',page:'about'}]},{label:'Services',page:'opening'}])
  // The deleted page returns first. A restore needs its old address to be free.
  await undo.click();await undo.click();await saved(tab)
  assert.deepEqual(await draft(),[`Traded ${width}.`,traded])
  while(await undo.isEnabled())await undo.click()
  await saved(tab)
  const after=await site(),places=site=>site.pages.map(item=>[item.slug,item.title,item.body,!!item.deleted])
  assert.deepEqual([places(after),after.navigation],[places(before),before.navigation],'Undo returns to the first addresses, words and menu')
 } finally {await tab.close()}
}
// A linked section is placed and detached. Undo and Redo return to exactly those pages, also after someone else has saved.
async function linkedSection(width) {
 const tab=await a.newPage(),draft=async()=>(await (await page.request.get(origin+'/api/pane')).json()).draft
 const prepare=async site=>assert.equal((await page.request.post(origin+'/api/pane/prepare',{headers:{Origin:origin},data:{base:(await draft()).id,site}})).status(),200)
 const {site:original}=await draft(),components=[{id:'offer',name:'Offer',section:{id:'offer-section',kind:'text',ratio:'1:1',gap:24,paddingTop:32,paddingBottom:32,blocks:[{id:'offer-words',kind:'text',text:`Two hats cleaned for one ${width}.`,column:1,span:12,row:1,order:0,align:'left',vertical:'start'}]}}]
 const read=async()=>{const {site}=await draft();assert.deepEqual(site.components,components,'The shared section stays as it is');return Object.fromEntries(site.pages.map(item=>[item.slug,item]))}
 const linked=item=>(item.sections??[]).map(section=>section.component??null)
 const press=async name=>{await tab.getByRole('button',{name,exact:true}).click();await saved(tab);return (await read()).about}
 const place=async choice=>{await tab.getByLabel(/^Placement on /).selectOption(choice);await saved(tab);return (await read()).about}
 tab.setDefaultTimeout(20000);await tab.setViewportSize({width,height:1000})
 try {
  await prepare({...original,components})
  await tab.goto(about);await tab.getByText('Reusable components',{exact:true}).click()
  // The first save also writes the defaults this form shows.
  await tab.getByLabel('Page title',{exact:true}).fill(`About us ${width}`);await saved(tab)
  const plain=(await read()).about,placed=await place('shared')
  assert.deepEqual([linked(plain),linked(placed)],[[],[null,'offer']])
  assert.deepEqual(await press('Undo'),plain,'Undo takes the section off the page')
  assert.equal(await text(tab).inputValue(),plain.body);assert.equal(await text(tab).isEditable(),true)
  assert.deepEqual(await press('Redo'),placed)
  const detached=await place('detach')
  assert.deepEqual(linked(detached),[null,null])
  assert.deepEqual(await press('Undo'),placed,'Undo links the same section again, once')
  assert.deepEqual(await press('Redo'),detached)
  await press('Undo')
  await other.goto(services);const theirs=`Hat care ${width}`;await other.getByLabel('Page title',{exact:true}).fill(theirs);await saved(other)
  await tab.getByRole('button',{name:'Undo',exact:true}).click()
  await tab.getByRole('button',{name:'Save merged draft',exact:true}).click();await saved(tab)
  let now=await read();assert.deepEqual([now.about,now.services.title],[plain,theirs])
  assert.deepEqual(linked(await press('Redo')),[null,'offer'])
  now=await read();assert.deepEqual([now.about.body,now.services.title],[placed.body,theirs])
  await capture(tab,`linked-section-${width}`)
 } finally {
  await tab.close()
  await prepare({...original,trash:undefined,postDeletions:undefined})
 }
}
async function canvasSelection(width) {
 await page.setViewportSize({width,height:1000})
 await page.goto(origin+'/app/canvas?page=services')
 await page.locator('[data-layout-device]').selectOption(String(width))
 const block=page.getByRole('textbox',{name:'Block text',exact:true}).first()
 const hint=page.locator('[data-layout-selection][role=status]')
 const words=`Workshop ${width}`, question=`When does workshop ${width} open?`
 await block.fill('W'.repeat(80))
 assert.ok(await hint.evaluate(node=>node.scrollWidth<=node.clientWidth && node.getBoundingClientRect().right<=innerWidth),'Long selection hints fit the viewport')
 await block.fill(words)
 await page.keyboard.insertText(' hours')
 assert.equal(await block.innerText(),words+' hours','Typing continues at the same caret')
 assert.ok((await hint.innerText()).includes(words+' hours'),'The selection follows typing without another click')
 await page.getByRole('button',{name:'Undo',exact:true}).click()
 const restored=await hint.innerText()
 assert.ok(restored.includes(words) && !restored.includes(words+' hours'),'Undo restores the selected words')
 await page.getByRole('button',{name:'Add FAQ block',exact:true}).click()
 await page.locator('[data-faq-field="question"]').last().fill(question)
 assert.ok((await hint.innerText()).includes(question),'The selected FAQ follows the question being edited')
 await saved(page)
 const body=await draftBody()
 assert.equal(body.split('\n')[0],words,'The draft retains the words shown after Undo')
 assert.ok(body.includes(question))
 await capture(page,`canvas-selection-${width}`)
}
// Use a fresh local store so the first edit starts from implicit defaults,
// without changing the published site shared by the other journeys.
async function firstEdit() {
 const fresh=await import('../tests/browser-runtime.mjs?first-edit')
 const context=await browser.newContext()
 try {
  await fresh.bootstrap(context)
  const tab=await context.newPage(), headers={Origin:fresh.origin}
  const setup=await context.request.post(fresh.origin+'/setup',{headers,form:{confirm:'yes'},maxRedirects:0})
  assert.equal(setup.status(),303)
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
  const draft=await context.request.post(fresh.origin+'/api/pane/prepare',{headers,data:{site}})
  assert.equal(draft.status(),200)
  const published=await context.request.post(fresh.origin+'/api/pane/publish',{headers,data:{revision:(await draft.json()).id}})
  assert.equal(published.status(),200)
  const live=async()=> (await context.request.get(fresh.origin+'/site/about')).text()
  const before=await live()
  async function changed(...expected) {
   await saved(tab)
   await tab.reload()
   const flags=await tab.locator('.dock .brick:has(.brick-flag)').evaluateAll(links=>links.map(link=>new URL(link.href).searchParams.get('page')))
   assert.deepEqual(flags,expected)
   assert.equal(parseInt(await tab.locator('.pagebar .pill-changes').innerText(),10),expected.length)
  }
  for(const width of [1440,390]){
   await tab.setViewportSize({width,height:1000})
   await tab.goto(fresh.origin+'/app?page=about')
   const title=tab.getByLabel('Page title',{exact:true}), original=await title.inputValue(), body=await text(tab).inputValue()
   await title.fill(original+' today');await text(tab).fill(body+' New hours.')
   await changed('about')
   await title.fill(original);await text(tab).fill(body)
   await changed()
   await tab.locator('.page-links > summary').click()
   await tab.locator('#page-links').fill('Visit | /site/hours')
   await tab.locator('.navigation-settings > summary').click()
   await tab.locator('#navigation-details').fill('Open on Saturdays.')
   await changed('home','about')
   assert.equal(await live(),before)
   await tab.locator('.page-links > summary').click()
   await tab.locator('#page-links').fill('')
   await tab.locator('.navigation-settings > summary').click()
   await tab.locator('#navigation-details').fill(site.description)
   await changed()
  }
 } finally {await context.close();await fresh.stop()}
}
try {
 if(fixtureRuntime){
  if(import.meta.main)await fixtureRuntime.bootstrap(a)
  else await fixtureRuntime.signIn(page)
  await fixtureRuntime.signIn(other)
  await bodyEditors()
 }
 else {await page.goto(first);await page.waitForURL(url=>url.pathname==='/app');await other.goto(second);await other.waitForURL(url=>url.pathname==='/app')}
 for (const width of [1440,390]) {
  await page.setViewportSize({width,height:1000});await other.setViewportSize({width,height:1000})
  await page.goto(services)
  const initialLive=await liveServices()
  if(fixtureRuntime){
   await lateScript(width)
   await backToNewerDraft(width)
   await mergeKeepsNewer(width)
   await addressKeepsSaving(width)
   await linkedSection(width)
   await page.goto(services)
   await navigationDuringSave(width)
   assert.equal(await liveServices(),initialLive,'Leaving the editor never publishes')
   console.log(`PAGE-006 at ${width}: draft A → committed B → reopened A, later edit saved, refusal retained, competing draft preserved, live Services unchanged.`)
  }
  const original=await text(page).inputValue()
  const edits=Array.from({length:5},(_,i)=>original+`\n\nEditing step ${width}-${i+1}.`)
  for(const edit of edits){await text(page).fill(edit);await saved(page)}
  // The five-step history is visible behavior; it is not an implementation-state assertion.
  for(let i=4;i>=0;i--){await page.getByRole('button',{name:'Undo',exact:true}).click();const expected=i?edits[i-1]:original;await page.waitForFunction(value=>document.querySelector('#page-text').value===value,expected);assert.equal(await text(page).inputValue(),expected);await saved(page)}
  assert.equal(await page.getByRole('button',{name:'Undo',exact:true}).isEnabled(),false)
  for(const edit of edits){await page.getByRole('button',{name:'Redo',exact:true}).click();await page.waitForFunction(value=>document.querySelector('#page-text').value===value,edit);assert.equal(await text(page).inputValue(),edit);await saved(page)}
  await capture(page,`saved-history-${width}`)
  await page.close();page=await a.newPage();page.setDefaultTimeout(20000);await page.setViewportSize({width,height:1000})
  await page.goto(services)
  assert.equal(await text(page).inputValue(),edits[4],'PAGE-006: closing and reopening keeps the durable draft')
  assert.equal(await liveServices(),initialLive,'Autosaving never publishes')
  await other.goto(services)
  const fromFirst=edits[4]+`\n\nFirst editor ${width}.`, fromSecond=edits[4]+`\n\nSecond editor ${width}.`
  await text(page).fill(fromFirst);await saved(page)
  await text(other).fill(fromSecond)
  await other.waitForFunction(()=>document.querySelector('[data-conflict]')?.hidden===false)
  assert.equal(await text(other).inputValue(),fromSecond,'The losing editor keeps their own text')
  assert.ok((await other.locator('[data-latest]').innerText()).includes(`First editor ${width}.`),'The other saved version is shown for comparison')
  await capture(other,`conflict-${width}`)
  const download=other.waitForEvent('download');await other.getByRole('button',{name:'Download my copy',exact:true}).click()
  const copy=await download, copyPath=resolve(folder,`my-copy-${width}.json`);await copy.saveAs(copyPath)
  assert.equal(JSON.parse(await readFile(copyPath,'utf8'))['page.services.body'],fromSecond,'Download keeps the original conflicting copy')
  const merged=fromFirst+`\n\nSecond editor ${width}.`
  await text(other).fill(merged);await other.getByRole('button',{name:'Save merged draft',exact:true}).click();await saved(other)
  await capture(other,`merged-${width}`)
  await page.reload();assert.equal(await text(page).inputValue(),merged,'Both editors see the approved merge after reopening')
  assert.equal(await liveServices(),initialLive,'Even a merged draft awaits publication')
  // A third change while a conflict is open must cause another conflict, not a blind overwrite.
  await other.goto(services)
  await text(page).fill(merged+`\n\nNewer editor change ${width}.`);await saved(page)
  await text(other).fill(merged+`\n\nOlder editor change ${width}.`)
  await other.waitForFunction(()=>document.querySelector('[data-conflict]')?.hidden===false)
  await text(page).fill(merged+`\n\nNewest change during comparison ${width}.`);await saved(page)
  await other.getByRole('button',{name:'Save merged draft',exact:true}).click()
  await other.waitForFunction(expected=>!document.querySelector('[data-conflict]').hidden&&document.querySelector('[data-latest]').textContent.includes(expected),`Newest change during comparison ${width}.`)
  assert.ok((await text(other).inputValue()).includes(`Older editor change ${width}.`),'A stale comparison cannot discard either editor’s newer work')
  await capture(other,`comparison-refreshed-${width}`)
  await other.getByRole('button',{name:'Use latest draft',exact:true}).click();await other.waitForLoadState('domcontentloaded')
  await other.waitForFunction(expected=>document.querySelector('#page-text')?.value.includes(expected),`Newest change during comparison ${width}.`)
  await capture(other,`latest-selected-${width}`)
 }
 if(fixtureRuntime){
  const live=await liveServices()
  for(const width of [1440,390])await canvasSelection(width)
  assert.equal(await liveServices(),live,'Canvas edits stay in the draft')
  await firstEdit()
  console.log('At 1440 and 390 both lost replies were compared before recovery, canvas words followed typing and Undo, and restoring the first edits cleared only the expected page flags.')
 }
 console.log('PAGE-006 browser journey passed at 1440 and 390: autosave, tab reopen, five undo/redo steps, comparison, copy download, merge and latest selection without changing the live site.')
} catch(error) {try{await capture(page,'editing-failure')}catch{};throw error} finally {await browser.close();if(import.meta.main)await fixtureRuntime?.stop()}
