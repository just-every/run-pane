import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {dirname,join,resolve} from 'node:path'
import {chromium} from '@playwright/test'
import {bootstrap,origin,stop} from '../tests/browser-runtime.mjs'

const require=createRequire(import.meta.url)
const playwrightRequire=createRequire(require.resolve('@playwright/test/package.json'))
const coreRequire=createRequire(playwrightRequire.resolve('playwright/package.json'))
const comparePng=require(join(dirname(coreRequire.resolve('playwright-core/package.json')),'lib/coreBundle.js')).utils.getComparator('image/png')
const folder=resolve(process.env.PANE_SCREENSHOTS??'test-results/section-background')
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({headless:true,executablePath:process.env.PANE_CHROMIUM_PATH,args:['--no-sandbox']})
const context=await browser.newContext()
const page=await context.newPage()
const state=async()=> (await context.request.get(origin+'/api/pane')).json()
const call=async(path,data)=>{
 const response=await context.request.post(origin+path,{headers:{Origin:origin},data})
 assert.equal(response.status(),200,await response.text())
 return response.json()
}
const saved=()=>page.waitForFunction(()=>document.querySelector('[data-save-status]')?.textContent==='Draft saved. Not published.')
const hero=page.locator('[data-section="bakery-hero"]')
const background=hero.locator('[data-section-background]')
const libraryImage=page.getByLabel('Background image',{exact:true})
const settings=page.getByText('Layout settings',{exact:true})
const openSettings=async()=>{await settings.focus();await page.keyboard.press('Enter')}
async function numeric(label,value){
 const input=page.getByLabel(label,{exact:true})
 await input.press('Control+A')
 await input.pressSequentially(String(value))
 assert.equal(await input.inputValue(),String(value))
}
async function publish(){
 await page.goto(origin+'/app')
 await Promise.all([page.waitForURL(url=>url.searchParams.has('notice')),page.getByRole('button',{name:'Approve & publish',exact:true}).click()])
 return (await state()).live
}
async function checkBackground(){
 const image=background.locator('img')
 await image.evaluate(node=>node.decode())
 assert.equal(await image.evaluate(node=>getComputedStyle(node).objectFit),'cover')
 assert.equal(await image.evaluate(node=>getComputedStyle(node).objectPosition),'67% 24%')
 assert.equal(await background.evaluate(node=>getComputedStyle(node,'::after').opacity),'0.35')
 assert.equal(await image.getAttribute('alt'),'')
 assert.equal(await background.getAttribute('aria-hidden'),'true')
}
async function capture(label,width){
 await page.evaluate(()=>document.fonts.ready)
 return hero.screenshot({path:resolve(folder,`${label}-${width}.png`)})
}

try{
 await bootstrap(context)
 await page.goto(origin+'/setup')
 await page.getByRole('checkbox').check()
 await Promise.all([page.waitForURL('**/app'),page.getByRole('button',{name:'Finish setup'}).click()])
 const png=await readFile('public/brand/icon-192.png')
 const asset='celebration-library-image'
 const text='Order a cake for your next celebration.'
 const initial=await call('/api/pane/prepare',{site:{
  name:'Riverbend Bakery',description:'Celebration cakes from the neighbourhood bakery.',
  styles:{sectionBackground:'#f0f9ff'},
  pages:[{slug:'home',title:'Celebration cakes',body:text,sections:[
   {id:'bakery-hero',kind:'text',height:'medium',background:'#fff0e1',blocks:[{id:'bakery-hero-text',kind:'text',text}]},
  ]}],
 }})
 await call('/api/pane/library',{action:'upload',base:initial.id,images:[{
  id:asset,name:'Celebration cake',
  image:{src:'data:image/png;base64,'+png.toString('base64'),width:png.readUInt32BE(16),height:png.readUInt32BE(20),decorative:true},
 }]})
 await page.goto(origin+'/app/canvas?page=home')
 await hero.waitFor()
 await openSettings()
 await libraryImage.press('ArrowDown')
 assert.equal(await libraryImage.inputValue(),asset)
 await numeric('Background focal point horizontal (%)',67)
 await numeric('Background focal point vertical (%)',24)
 await numeric('Background overlay opacity (%)',35)
 await saved()
 const imageSettings={asset,x:67,y:24,opacity:35}
 const edited=(await state()).draft
 assert.deepEqual(edited.site.pages[0].sections[0].backgroundImage,imageSettings)
 await page.reload()
 await page.locator('[contenteditable="true"]').waitFor()
 await openSettings()
 assert.equal(await libraryImage.inputValue(),asset)
 await checkBackground()

 const approved=await publish()
 assert.deepEqual(approved.site.pages[0].sections[0].backgroundImage,imageSettings)
 const live=await browser.newPage()
 try{
  const canvases=new Map()
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000})
   await page.goto(origin+'/app/canvas?page=home')
   await page.locator('[contenteditable="true"]').waitFor()
   await checkBackground()
   await page.locator('[data-selected]').evaluateAll(nodes=>nodes.forEach(node=>node.removeAttribute('data-selected')))
   await page.locator('.canvas-toolbar,.canvas-tools').evaluateAll(nodes=>nodes.forEach(node=>node.style.display='none'))
   const canvasImage=await capture('canvas',width)
   canvases.set(width,canvasImage)

   await live.setViewportSize({width,height:1000})
   await live.goto(origin+'/site')
   await live.locator('[data-section-background] img').evaluate(node=>node.decode())
   const liveImage=await live.locator('[data-section="bakery-hero"]').screenshot({path:resolve(folder,`live-${width}.png`)})
   const difference=comparePng(liveImage,canvasImage,{maxDiffPixelRatio:0.005,threshold:0})
   if(difference?.diff)await writeFile(resolve(folder,`parity-diff-${width}.png`),difference.diff)
   assert.ok(!difference,difference?.errorMessage)
  }
  await page.reload()
  await page.locator('[contenteditable="true"]').waitFor()
  await openSettings()
  await page.getByRole('button',{name:'Reset background to site style'}).press('Enter')
  await saved()
  assert.equal(await background.count(),0)
  assert.equal(await hero.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(240, 249, 255)')
  const reset=await publish()
  assert.equal(reset.site.pages[0].sections[0].backgroundImage,undefined)
  assert.equal(reset.site.pages[0].sections[0].background,undefined)

  await live.reload()
  const liveHero=live.locator('[data-section="bakery-hero"]')
  assert.equal(await liveHero.locator('[data-section-background]').count(),0)
  assert.equal(await liveHero.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(240, 249, 255)')
  assert.ok(comparePng(await liveHero.screenshot(),canvases.get(390),{maxDiffPixelRatio:0.005,threshold:0}),'Reset visibly removes the background from the published section')
  await page.goto(origin+'/app/sites')
  const restore=page.locator('form[action="/app/rollback"]').filter({has:page.locator(`input[value="${approved.id}"]`)})
  await Promise.all([page.waitForURL(url=>url.searchParams.has('notice')),restore.getByRole('button').click()])
  assert.equal((await state()).live.id,approved.id)
  for(const width of [1440,390]){
   await live.setViewportSize({width,height:1000})
   await live.reload()
   await liveHero.locator('img').evaluate(node=>node.decode())
   const restored=await liveHero.screenshot({path:resolve(folder,`rollback-${width}.png`)})
   const difference=comparePng(restored,canvases.get(width),{maxDiffPixelRatio:0.005,threshold:0})
   assert.ok(!difference,difference?.errorMessage)
  }
 }finally{await live.close()}
 console.log('Section background journey passed at 1440 and 390: keyboard editing, saved settings, canvas/live parity, site style reset and rollback.')
}finally{
 await browser.close()
 await stop()
}
