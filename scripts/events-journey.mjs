import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from '@playwright/test'

process.env.PANE_BROWSER_NOW='2026-03-08T06:15:00Z'
const fixture=await import('../tests/browser-runtime.mjs'),{origin}=fixture
let browser
try{
 browser=await chromium.launch({headless:true,...(process.env.PANE_CHROMIUM_PATH?{executablePath:process.env.PANE_CHROMIUM_PATH}:{}),args:['--no-sandbox','--use-mock-keychain','--password-store=basic']})
 const owner=await browser.newContext(),visitor=await browser.newContext({acceptDownloads:true})
 const editor=await owner.newPage(),live=await visitor.newPage()
 const submit=async button=>Promise.all([editor.waitForEvent('domcontentloaded'),button.click()])
 await fixture.bootstrap(owner)
 await editor.goto(origin+'/setup')
 await editor.getByRole('checkbox').check()
 await submit(editor.getByRole('button',{name:'Finish setup'}))
 const post=async(path,data)=>{
  const response=await owner.request.post(origin+path,{headers:{Origin:origin},data})
  assert.equal(response.status(),200,await response.text())
  return response.json()
 }
 const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 const draft=await post('/api/pane/prepare',{site})
 await post('/api/pane/publish',{revision:draft.id})

 await editor.goto(origin+'/app/collections')
 await submit(editor.getByRole('button',{name:'Add starter collections'}))
 await editor.getByRole('link',{name:'Events',exact:true}).click()
 await editor.getByRole('link',{name:'Add event',exact:true}).click()
 const form=editor.locator('[data-collection-item-form]')
 await form.getByLabel('Item title',{exact:true}).fill('Spring studio tour')
 await form.getByLabel('Item URL',{exact:true}).fill('spring-tour')
 await form.getByLabel('Description',{exact:true}).fill('Tour the studio and meet the makers.')
 await form.getByLabel('Event duration').selectOption('all-day')
 await form.getByLabel('Event time zone').selectOption('Europe/London')
 assert.equal(await form.getByLabel('Starts at',{exact:true}).isVisible(),false)
 await form.getByLabel('First day',{exact:true}).fill('2026-03-08')
 await form.getByLabel('Last day (included)',{exact:true}).fill('2026-03-08')
 await form.getByRole('button',{name:'Save item draft'}).click()
 await form.getByRole('status').getByText('Draft saved. Not published.',{exact:true}).waitFor()
 await editor.getByRole('link',{name:'Spring studio tour',exact:true}).click()
 assert.equal(await form.getByLabel('Event duration').inputValue(),'all-day')
 assert.equal(await form.getByLabel('Event time zone').inputValue(),'Europe/London')
 assert.equal(await form.getByLabel('First day',{exact:true}).inputValue(),'2026-03-08')
 assert.equal((await visitor.request.get(origin+'/site/events/spring-tour')).status(),404)
 await submit(editor.getByRole('button',{name:'Approve and publish item',exact:true}))
 assert.equal(await editor.getByRole('link',{name:'Open live calendar',exact:true}).getAttribute('href'),'/site/events')
 await form.getByLabel('Item URL',{exact:true}).fill('spring-tour-draft')
 await form.getByRole('button',{name:'Save item draft'}).click()
 await form.getByRole('status').getByText('Draft saved. Not published.',{exact:true}).waitFor()
 await editor.getByRole('link',{name:'Spring studio tour',exact:true}).click()
 assert.equal(await editor.getByRole('link',{name:'Open live item',exact:true}).getAttribute('href'),'/site/events/spring-tour')
 assert.equal((await visitor.request.get(origin+'/site/events/spring-tour-draft')).status(),404)

 const axe=await readFile('node_modules/axe-core/axe.min.js','utf8')
 const checkPage=async()=>{
  await live.evaluate(axe)
  const violations=await live.evaluate(async()=>(await window.axe.run(document)).violations.map(({id,nodes})=>({id,nodes:nodes.map(node=>node.target)})))
  assert.deepEqual(violations,[])
  assert.equal(await live.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false)
 }
 const tabThrough=async steps=>{
  for(const target of steps){
   await live.keyboard.press('Tab')
   assert.equal(await target.evaluate(node=>document.activeElement===node),true)
   assert.equal(await target.evaluate(node=>getComputedStyle(node).outlineStyle!=='none'&&parseFloat(getComputedStyle(node).outlineWidth)>0),true)
  }
 }
 for(const width of [1440,390]){
  await live.setViewportSize({width,height:900})
  await live.goto(origin+'/site/events')
  await checkPage()
  const main=live.locator('#main')
  const heading=main.getByRole('heading',{level:1,name:'Events'})
  await heading.evaluate(node=>{node.tabIndex=-1;node.focus()})
  const list=main.getByRole('link',{name:'List view'}),month=main.getByRole('link',{name:'Month view'})
  await tabThrough([list,month,main.getByRole('link',{name:'Spring studio tour'})])
  await live.keyboard.press('Shift+Tab')
  assert.equal(await month.evaluate(node=>document.activeElement===node),true)
  await live.keyboard.press('Enter')
  await live.waitForURL(url=>url.searchParams.get('month')==='2026-03')
  await checkPage()
  const region=main.getByRole('region',{name:'March 2026'})
  assert.equal(await region.getByRole('columnheader').count(),7)
  const event=region.getByRole('link',{name:'Spring studio tour'})
  await heading.evaluate(node=>{node.tabIndex=-1;node.focus()})
  await tabThrough([list,month,main.getByRole('link',{name:'Previous month'}),main.getByRole('link',{name:'Next month'}),region,event])
  await live.keyboard.press('Enter')
  await live.waitForURL('**/site/events/spring-tour')
  const detail=main.getByRole('heading',{level:1,name:'Spring studio tour'})
  await detail.evaluate(node=>{node.tabIndex=-1;node.focus()})
  assert.match(await main.innerText(),/Mar 8, 2026 \(all day\)/)
  const download=main.getByRole('link',{name:'Download calendar file (ICS)',exact:true})
  await tabThrough([main.getByRole('link',{name:'Back to calendar'}),download])
  const [file]=await Promise.all([live.waitForEvent('download'),live.keyboard.press('Enter')])
  assert.match(file.suggestedFilename(),/\.ics$/)
  assert.match(await readFile(await file.path(),'utf8'),/DTSTART;VALUE=DATE:20260308\r\nDTEND;VALUE=DATE:20260309/)
 }
 console.log('Events browser journey passed: editor publication, keyboard navigation, visible focus, axe and ICS at 1440 and 390.')
}finally{
 await browser?.close()
 await fixture.stop()
}
