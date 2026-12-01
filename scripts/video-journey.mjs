import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from '@playwright/test'

const browser=await chromium.launch({headless:true,executablePath:process.env.PANE_CHROMIUM_PATH,args:['--no-sandbox']})
const context=await browser.newContext(),page=await context.newPage()
const visitor=await browser.newContext(),live=await visitor.newPage()
const title='Bakery display demonstration',caption='The display shows a moving colour pattern.'
let fixture
try{
 fixture=await import('../tests/browser-runtime.mjs')
 const {origin}=fixture
 await fixture.bootstrap(context)
 await page.goto(origin+'/setup')
 await page.getByRole('checkbox').check()
 await Promise.all([page.waitForURL('**/app'),page.getByRole('button',{name:'Finish setup'}).click()])
 const initial={name:'Riverbend Bakery',description:'Celebration cakes from our neighbourhood bakery.',pages:[{slug:'home',title:'Our celebration cakes',body:'A cake for every community table.'}]}
 const prepared=await context.request.post(origin+'/api/pane/prepare',{headers:{Origin:origin},data:{site:initial}})
 assert.equal(prepared.status(),200,await prepared.text())
 await page.goto(origin+'/app')
 await page.getByRole('link',{name:'Media library',exact:true}).click()
 const save=async(action,perform)=>{
  const [response]=await Promise.all([page.waitForResponse(response=>new URL(response.url()).pathname==='/api/pane/library'&&response.request().method()==='POST'&&response.request().postDataJSON()?.action===action),perform()])
  assert.equal(response.status(),200,await response.text())
  await page.getByRole('status').filter({hasText:'Draft saved. Not published.'}).waitFor()
  return response.json()
 }
 const upload=async name=>{
  await page.getByLabel('Video title').fill(name)
  await page.getByLabel('MP4 video').setInputFiles('tests/media/captioned.mp4')
  await page.getByLabel('Poster image').setInputFiles('tests/media/captioned-poster.png')
  await page.getByLabel('WebVTT captions').setInputFiles('tests/media/captioned.vtt')
  await save('upload',()=>page.getByRole('button',{name:'Upload captioned video'}).click())
  await page.getByLabel('Media type').selectOption('video')
  await page.getByRole('button',{name:name+' Video'}).click()
  return save('place',()=>page.getByRole('button',{name:'Place on page'}).click())
 }
 const draft=await upload(title)
 const preview='/preview/'+draft.id+'/home'
 await page.goto(origin+preview)
 const player=page.locator('video[aria-label="'+title+'"]')
 const privateClip=await player.getAttribute('src')
 assert.equal((await context.request.get(origin+privateClip)).status(),200)
 assert.equal((await visitor.request.get(origin+privateClip,{maxRedirects:0})).status(),303)
 const draftClip=new URL(privateClip,origin)
 draftClip.pathname='/site'
 draftClip.searchParams.set('pane-revision',draft.id)
 assert.equal((await visitor.request.get(draftClip.href)).status(),404,'A draft-only clip URL returns 404 before the first publication')
 await page.goto(origin+'/app/canvas?page=home')
 assert.equal(await player.getAttribute('src'),privateClip)
 await page.goto(origin+'/app')
 await Promise.all([page.waitForURL(url=>url.searchParams.has('notice')),page.getByRole('button',{name:'Approve & publish',exact:true}).click()])
 for(const width of [390,1440]){
  await live.setViewportSize({width,height:900})
  const posterLoaded=live.waitForResponse(response=>new URL(response.url()).searchParams.get('pane-video')?.endsWith(':poster'))
  assert.equal((await live.goto(origin+'/site')).status(),200)
  const video=live.locator('video[aria-label="'+title+'"]')
  const poster=await posterLoaded
  assert.ok(poster.ok())
  assert.equal(poster.headers()['content-type'],'image/png')
  assert.deepEqual(await poster.body(),Buffer.from(draft.site.videos[0].poster.src.split(',')[1],'base64'))
  const before=await video.evaluate(node=>({paused:node.paused,time:node.currentTime,width:node.clientWidth,controls:node.controls}))
  assert.equal(before.paused,true);assert.equal(before.time,0);assert.equal(before.controls,true)
  assert.ok(before.width>0&&before.width<=width,'Poster and player fit the viewport')
  await live.evaluate(await readFile('node_modules/axe-core/axe.min.js','utf8'))
  assert.deepEqual(await live.evaluate(async()=> (await window.axe.run(document.querySelector('[data-video-block]'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(item=>item.id)),[])
  for(let tab=0;tab<20;tab++){
   await live.keyboard.press('Tab')
   if(await video.evaluate(node=>document.activeElement===node))break
  }
  assert.equal(await video.evaluate(node=>document.activeElement===node),true,'Tab reaches the named player')
  await live.keyboard.press('Space')
  await live.waitForFunction(()=>document.querySelector('video').currentTime>0)
  await live.waitForFunction(caption=>[...(document.querySelector('video').textTracks[0]?.activeCues??[])].some(cue=>cue.text===caption),caption)
  assert.deepEqual(await video.evaluate(node=>({language:node.textTracks[0].language,mode:node.textTracks[0].mode,kind:node.textTracks[0].kind})),{language:'en',mode:'showing',kind:'captions'})
  await live.keyboard.press('Space')
  await live.waitForFunction(()=>document.querySelector('video').paused)
 }
 const approvedClip=await live.locator('video').getAttribute('src'),approvedUrl=new URL(approvedClip,origin)
 await page.goto(origin+'/app/library')
 const next=await upload('Unpublished bakery demonstration')
 const unpublished=next.site.pages[0].sections.at(-1).blocks[0]
 approvedUrl.searchParams.set('pane-video',[unpublished.id,unpublished.videoAsset,'clip'].join(':'))
 assert.equal((await visitor.request.get(approvedUrl.href)).status(),404,'A draft-only clip stays private even with the current live revision ID')
 assert.equal((await visitor.request.get(origin+approvedClip)).status(),200,'The previously approved clip is still public')
 console.log('Captioned video journey passed at 390 and 1440 pixels.')
}finally{
 await browser.close()
 await fixture?.stop()
}
