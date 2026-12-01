import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium,expect} from '@playwright/test'

process.env.PANE_BROWSER_NOW='2026-03-09T04:59:00Z'
const fixture=await import('../tests/browser-runtime.mjs'),{origin}=fixture
const browser=await chromium.launch({headless:true,...(process.env.PANE_CHROMIUM_PATH?{executablePath:process.env.PANE_CHROMIUM_PATH}:{}),args:['--no-sandbox','--use-mock-keychain','--password-store=basic']})
const context=await browser.newContext(),visitor=await browser.newContext(),page=await context.newPage(),live=await visitor.newPage()
const json=async response=>{assert.equal(response.status(),200,await response.text());return response.json()}
const call=(path,data)=>context.request.post(origin+path,{headers:{Origin:origin},data}).then(json)
const state=()=>context.request.get(origin+'/api/pane').then(json)
const columns=tab=>tab.locator('[data-collection-block="grid"] li').evaluateAll(items=>new Set(items.map(item=>item.getBoundingClientRect().left)).size)
try{
 await fixture.bootstrap(context)
 await page.goto(origin+'/setup')
 await page.getByRole('checkbox').check()
 await page.getByRole('button',{name:'Finish setup'}).click()
 await page.waitForURL(url=>url.pathname==='/app')
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 site.automations={timeZone:'America/Chicago',banners:[]}
 const project=(id,title,date,featured,category='Tables')=>({id,slug:id,title,featured,values:{date,category}})
 site.collections=[{id:'projects',prefix:'projects',title:'Projects',fields:[{id:'category',type:'option',label:'Category',options:['Tables','Chairs']},{id:'date',type:'date',label:'Project date'}],items:[
  project('oak','Oak table','2026-03-08',false),
  project('pine','Pine table','2026-03-09',true),
  project('chair','Walnut chair','2026-03-11',true,'Chairs')
 ]}]
 const initial=await call('/api/pane/prepare',{site})
 await call('/api/pane/publish',{revision:initial.id})
 await page.goto(origin+'/app/collections?collection=projects&item=oak')
 await page.getByLabel('Featured item',{exact:true}).selectOption('true')
 await page.getByRole('button',{name:'Save item draft'}).click()
 await expect(page.locator('[data-collection-item-form] [data-collection-status]')).toHaveText('Draft saved. Not published.')

 await page.goto(origin+'/app/canvas?page=home')
 const panel=page.getByRole('group',{name:'Collection list settings'})
 await expect(panel).toBeHidden()
 await page.getByRole('button',{name:'Add collection list',exact:true}).click()
 await expect(panel.getByLabel('Collection',{exact:true})).toHaveValue('projects')
 await panel.getByLabel('Display as',{exact:true}).selectOption('grid')
 await panel.getByLabel('Featured items only',{exact:true}).check()
 await panel.getByLabel('Filter by field',{exact:true}).selectOption('category')
 await panel.getByLabel('Filter value',{exact:true}).selectOption('Tables')
 await panel.getByLabel('Sort by',{exact:true}).selectOption('date')
 await panel.getByLabel('Sort direction',{exact:true}).selectOption('desc')
 await panel.getByLabel('Maximum items',{exact:true}).fill('2')
 await panel.getByLabel('Maximum items',{exact:true}).press('Tab')
 await expect(page.locator('[data-save-status]')).toHaveText('Draft saved. Not published.')
 const grid=page.locator('[data-collection-block="grid"]')
 await expect(grid.getByRole('link')).toHaveText(['Pine table','Oak table'])
 await expect(grid).not.toHaveAttribute('contenteditable','true')
 await page.reload()
 await grid.focus()
 await expect(panel.getByLabel('Maximum items',{exact:true})).toHaveValue('2')
 await expect(panel.getByLabel('Featured items only',{exact:true})).toBeChecked()
 await expect(grid.getByRole('link',{name:'Oak table',exact:true})).toHaveAttribute('href',/^\/preview\/[^/]+\/projects\/oak$/)
 await page.getByRole('button',{name:'Add collection list',exact:true}).click()
 await panel.getByLabel('Date field',{exact:true}).selectOption('date')
 await expect(panel.getByLabel('Date filter',{exact:true})).toHaveValue('upcoming')
 await panel.getByLabel('Visitor filter',{exact:true}).selectOption('category')
 await expect(page.locator('[data-save-status]')).toHaveText('Draft saved. Not published.')
 const current=(await state()).draft
 await live.goto(origin+'/site')
 await expect(live.locator('[data-collection-block]')).toHaveCount(0)
 await call('/api/pane/publish',{revision:current.id})
 for(const width of [1440,390]){
  await live.setViewportSize({width,height:900})
  await live.reload()
  await expect(live.locator('[data-collection-block="grid"]').getByRole('link')).toHaveText(['Pine table','Oak table'])
  await expect(live.locator('[data-collection-block="list"]').getByRole('link')).toHaveText(['Oak table','Pine table','Walnut chair'])
  const filter=live.getByLabel('Category',{exact:true})
  await filter.selectOption('Chairs')
  await expect(live.locator('[data-collection-block="list"]').getByRole('link')).toHaveText(['Walnut chair'])
  await expect(live.locator('[data-collection-block="grid"]').getByRole('link')).toHaveText(['Pine table','Oak table'])
  await filter.selectOption('')
  await expect(live.locator('[data-collection-block="list"]').getByRole('link')).toHaveCount(3)
  assert.equal(await columns(live),width===390?1:2)
  assert.equal(await live.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false)
  await live.evaluate(await readFile('node_modules/axe-core/axe.min.js','utf8'))
  assert.deepEqual(await live.evaluate(async()=>(await axe.run(document)).violations.map(item=>item.id)),[])
 }
 process.env.PANE_BROWSER_NOW='2026-03-09T05:00:00Z'
 await live.reload()
 await expect(live.locator('[data-collection-block="list"]').getByRole('link')).toHaveText(['Pine table','Walnut chair'])
 assert.equal((await state()).live.id,current.id)
 await live.getByRole('link',{name:'Oak table',exact:true}).click()
 await expect(live.getByRole('heading',{name:'Oak table',exact:true})).toBeVisible()
 console.log('Collection lists browser journey passed: native authoring, durable settings, approval, visitor filtering, relative dates, item links and responsive rendering at 1440 and 390.')
}finally{await browser.close();await fixture.stop()}
