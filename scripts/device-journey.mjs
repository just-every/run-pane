import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from '@playwright/test'
const fixture=await import('../tests/browser-runtime.mjs'),origin=fixture.origin
const folder=resolve(process.env.PANE_SCREENSHOTS??'./test-results/devices')
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({headless:true,args:['--use-mock-keychain','--password-store=basic']})
const context=await browser.newContext(),page=await context.newPage()
const errors=[];page.on('pageerror',error=>errors.push(error.message))
const state=async()=>(await context.request.get(origin+'/api/pane')).json()
const call=async(path,data)=>{const response=await context.request.post(origin+path,{headers:{Origin:origin},data});assert.equal(response.status(),200,await response.text());return response.json()}
const saved=async(tab=page)=>{await tab.waitForFunction(()=>document.querySelector('[data-save-status]')?.textContent==='Draft saved. Not published.');await tab.waitForTimeout(80)}
const field=label=>page.getByLabel(label,{exact:true})
const selectBlock=id=>page.locator(`[data-block="${id}"]`).click()
const selectSection=id=>page.locator(`[data-section="${id}"]`).focus()
const block=(id,text,column,span,row)=>({id,kind:'text',text,column,span,row,order:0,align:'left',vertical:'start'})
const site={name:'Riverbend Workshop',description:'Practical repairs and thoughtful craft.',pages:[{slug:'home',title:'Repairs that last',body:'Furniture repairs\n\nRestore a favourite chair or table with our experienced local team.\n\nVisit our workshop',sections:[{id:'services',kind:'columns',ratio:'2:1',gap:24,paddingTop:64,paddingBottom:64,blocks:[block('heading','Furniture repairs',1,8,1),block('detail','Restore a favourite chair or table with our experienced local team.',9,4,1)]},{id:'visit',kind:'text',ratio:'1:1',gap:24,paddingTop:32,paddingBottom:32,blocks:[block('invitation','Visit our workshop',1,12,1)]}]}]}
async function boxes(){return page.locator('[data-block]').evaluateAll(nodes=>{const root=nodes[0].closest('.public-content').getBoundingClientRect();return nodes.filter(node=>node.getClientRects().length).map(node=>{const b=node.getBoundingClientRect();return {id:node.dataset.block,x:b.x-root.x,y:b.y-root.y,width:b.width,height:b.height}})})}
function equalBoxes(actual,expected,label){assert.equal(actual.length,expected.length,label);for(const box of actual){const other=expected.find(item=>item.id===box.id);assert.ok(other,label+' block identity');for(const key of ['x','y','width','height'])assert.ok(Math.abs(box[key]-other[key])<=2,`${label}: ${box.id} ${key}`)}}
async function capture(name,tab=page){await tab.screenshot({path:resolve(folder,name+'.png'),fullPage:true});assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,name+' outer overflow')}
const order=tab=>tab.locator('.public-content [data-section]').evaluateAll(sections=>sections.map(section=>[section.dataset.section,[...section.querySelectorAll('[data-block]')].map(node=>node.dataset.block)]))
try{
 await fixture.bootstrap(context);await page.goto(origin+'/setup');await page.getByRole('checkbox').check();await Promise.all([page.waitForURL('**/app'),page.getByRole('button',{name:'Finish setup'}).click()])
 for(const width of [1440,390]){
  await call('/api/pane/prepare',{site});await page.setViewportSize({width,height:1000});await page.goto(origin+'/app/canvas?page=home');await page.locator('[contenteditable=true]').first().waitFor()
  for(const preview of ['1440','768','390']){await field('Device preview').selectOption(preview);await page.waitForFunction(expected=>document.querySelector('.public-site').getBoundingClientRect().width===expected,Number(preview));assert.equal(await page.locator('.public-site').evaluate(node=>node.getBoundingClientRect().width),Number(preview));await capture('preview-'+preview+'-screen-'+width)}
  await field('Device preview').selectOption('1440');const desktopBefore=await boxes()
  await field('Device preview').selectOption('390');const stacked=await boxes();assert.ok(stacked[1].y>stacked[0].y,'Phone defaults stack in reading order');assert.equal(stacked[0].width,stacked[1].width)
  await selectBlock('detail');await page.getByRole('button',{name:'Move earlier',exact:true}).click();await saved()
  await page.getByText('Layout settings',{exact:true}).click();await field('Column span').fill('8');await saved();await field('First column').fill('2');await saved()
  const reordered=await boxes();assert.ok(reordered.find(item=>item.id==='detail').y<reordered.find(item=>item.id==='heading').y,'Phone reorder moves detail above heading');assert.deepEqual(await page.locator('[data-section="services"] [data-block]').evaluateAll(nodes=>nodes.map(node=>node.dataset.block)),['detail','heading'],'Phone DOM reading order matches the visual order')
  await selectSection('services');await field('Top padding').fill('12');await field('Bottom padding').fill('16');await field('Minimum height').selectOption('medium');await saved()
  await selectBlock('heading');await field('Hide selection on phones').check();await saved();assert.equal(await page.locator('[data-block="heading"]').isVisible(),false)
  await page.getByRole('button',{name:'Reset layout',exact:true}).click();await saved();assert.equal(await page.locator('[data-block="heading"]').isVisible(),true);assert.equal(await page.locator('[data-block="heading"]').getAttribute('data-phone-override'),null)
  // Reorder after reset to retain independent rows for every arranged block.
  await selectBlock('detail');await page.getByRole('button',{name:'Move later',exact:true}).click();await saved();await page.getByRole('button',{name:'Move earlier',exact:true}).click();await saved()
  await selectSection('visit');await field('Hide selection on phones').check();await saved();assert.equal(await page.locator('[data-section="visit"]').isVisible(),false)
  await capture('phone-settings-'+width)
  await field('Device preview').selectOption('1440');equalBoxes(await boxes(),desktopBefore,'Phone edits leave desktop unchanged')
  await selectBlock('detail');await field('Column span').fill('3');await saved();const arranged=(await state()).draft.site.pages[0].sections[0].blocks.map(item=>item.phone)
  await field('Device preview').selectOption('390');assert.deepEqual((await state()).draft.site.pages[0].sections[0].blocks.map(item=>item.phone),arranged,'Desktop resize preserves arranged phone geometry')
  const phoneBefore=await boxes();await field('Device preview').selectOption('1440');await field('Column span').fill('4');await saved();await selectSection('services');await field('Top padding').fill('120');await field('Column gap').fill('40');await field('Minimum height').selectOption('large');await saved();await field('Device preview').selectOption('390');equalBoxes(await boxes(),phoneBefore,'Desktop resize and section settings cannot move phone blocks');await field('Device preview').selectOption('1440');await field('Top padding').fill('64');await field('Column gap').fill('24');await field('Minimum height').selectOption('auto');await saved();await field('Device preview').selectOption('390')
  await page.reload();await page.locator('[contenteditable=true]').first().waitFor();await field('Device preview').selectOption('390');equalBoxes(await boxes(),phoneBefore,'Reopen retains phone arrangement')
  assert.ok(await page.locator('[data-phone-override]').count());assert.match(await page.locator('[data-device-status]').innerText(),/independent/)
  assert.equal(await page.locator('a,button,summary').evaluateAll(nodes=>nodes.filter(node=>!node.textContent.trim()&&node.querySelector('svg')&&!node.dataset.tip).length),0,'Icon controls have tooltips')

  const draft=(await state()).draft;await call('/api/pane/publish',{revision:draft.id})
  for(const viewport of [390,1440]){
   await field('Device preview').selectOption(String(viewport));await page.evaluate(()=>document.fonts.ready);const canvas=await boxes();await capture('canvas-'+viewport+'-screen-'+width)
   await page.setViewportSize({width:viewport,height:1000});await page.goto(origin+'/site');await page.evaluate(()=>document.fonts.ready);const live=await boxes();equalBoxes(live,canvas,'Canvas and live geometry '+viewport);assert.equal(await page.locator('[data-section="visit"]').isVisible(),viewport===1440);if(viewport===1440)equalBoxes(live,desktopBefore,'Live desktop unchanged')
   await capture('live-'+viewport+'-screen-'+width);await writeFile(resolve(folder,'geometry-'+viewport+'-screen-'+width+'.json'),JSON.stringify({canvas,live},null,2));await page.setViewportSize({width,height:1000});await page.goto(origin+'/app/canvas?page=home');await page.locator('[contenteditable=true]').first().waitFor()
  }
 }
 const touchSite=structuredClone(site),[services,visit]=touchSite.pages[0].sections
 services.blocks[0].phone={row:4}
 Object.assign(visit,{paddingTop:0,paddingBottom:0,gap:0})
 visit.blocks[0].row=4
 visit.blocks[0].phone={row:3}
 const directions=block('directions','Enter on River Street',1,6,1)
 const hours=block('hours','Open until six',7,6,1)
 visit.blocks.push({...directions,phone:{row:1,column:1,span:6}},{...hours,phone:{row:1,column:7,span:6}})
 touchSite.pages[0].body+='\n\n'+directions.text+'\n\n'+hours.text
 const baseline=await call('/api/pane/prepare',{site:touchSite})
 await call('/api/pane/publish',{revision:baseline.id})
 const before=[['services',['detail','heading']],['visit',['directions','hours','invitation']]]
 const after=[['services',['detail']],['visit',['directions','hours','heading','invitation']]]

 const touchContext=await browser.newContext({viewport:{width:390,height:1000},hasTouch:true,isMobile:true})
 const touch=await touchContext.newPage()
 touch.on('pageerror',error=>errors.push(error.message))
 const invitation=await fixture.invitePerson(context,{email:'phone-editor@example.test',displayName:'Phone editor',roles:['editor']})
 await touch.goto(invitation)
 await Promise.all([touch.waitForURL(url=>url.pathname==='/app'),touch.getByRole('button',{name:/Confirm/}).tap()])
 await touch.goto(origin+'/app/canvas?page=home')
 await touch.locator('[contenteditable=true]').first().waitFor()
 assert.equal(await touch.evaluate(()=>innerWidth),390,'Touch canvas uses a 390 px viewport')
 assert.deepEqual(await order(touch),before)
 const move=touch.getByRole('button',{name:'Move to another section',exact:true})
 const cancel=touch.getByRole('button',{name:'Cancel move',exact:true})
 const status=touch.locator('[data-move-status]')
 await touch.locator('[data-block="directions"]').tap()
 await move.tap()
 assert.match(await status.innerText(),/Tap a block/)
 await cancel.tap()
 assert.deepEqual(await order(touch),before,'Cancel keeps the original arrangement')
 assert.equal((await state()).draft.id,baseline.id,'Cancel does not create a draft revision')

 await touch.locator('[data-block="heading"]').tap()
 await move.tap()
 assert.equal(await touch.locator('[data-move-target]').getAttribute('data-section'),'visit')
 await touch.locator('[data-block="detail"]').tap()
 assert.match(await status.innerText(),/another section/)
 await touch.locator('[data-block="invitation"]').tap()
 assert.match(await status.innerText(),/Block moved to section 2/)
 await saved(touch)
 const moved=(await state()).draft
 assert.notEqual(moved.id,baseline.id,'The move creates a saved draft')
 for(const id of ['directions','hours','invitation']){
  const original=baseline.site.pages[0].sections[1].blocks.find(item=>item.id===id)
  assert.deepEqual(moved.site.pages[0].sections[1].blocks.find(item=>item.id===id),original,'Moving into an available row preserves the existing grid for '+id)
 }
 assert.equal((await state()).live.id,baseline.id,'The move waits for owner approval')
 await touch.locator('[data-block="detail"]').tap()
 await move.tap()
 assert.match(await status.innerText(),/Keep at least one block/)
 assert.equal((await state()).draft.id,moved.id,'The last block must remain in its section')
 await touch.reload()
 await touch.locator('[contenteditable=true]').first().waitFor()
 assert.deepEqual(await order(touch),after,'Reload retains the cross-section move and phone reading order')
 await capture('touch-move-reopened',touch)

 await Promise.all([touch.waitForURL(url=>url.pathname==='/app'),touch.getByRole('link',{name:'Back to Pages',exact:true}).tap()])
 const preview=touch.getByRole('link',{name:'Preview draft',exact:true})
 const previewPath='/preview/'+moved.id+'/home'
 assert.equal(await preview.getAttribute('href'),previewPath)
 await Promise.all([touch.waitForURL(origin+previewPath),preview.tap()])
 assert.deepEqual(await order(touch),after,'Draft preview shows the moved block before the destination')
 await capture('touch-move-preview',touch)
 await touch.goto(origin+'/site')
 assert.deepEqual(await order(touch),before,'The public page retains its order until the owner approves')

 const ownerPhone=await browser.newContext({storageState:await context.storageState(),viewport:{width:390,height:1000},hasTouch:true,isMobile:true})
 const approval=await ownerPhone.newPage()
 await approval.goto(origin+'/app')
 await Promise.all([approval.waitForURL(url=>url.pathname==='/app'&&url.searchParams.has('notice')),approval.getByRole('button',{name:'Approve & publish',exact:true}).tap()])
 await ownerPhone.close()
 assert.equal((await state()).live.id,moved.id,'The owner approved the moved revision')
 await touch.reload()
 assert.deepEqual(await order(touch),after,'The live phone layout shows the approved order')
 await capture('touch-move-live',touch)
 await page.setViewportSize({width:1440,height:1000})
 await page.goto(origin+'/site')
 assert.deepEqual(await order(page),after,'Desktop retains its arranged order around the moved block')
 for(const tab of [page,touch]){
  const first=await tab.locator('[data-block="directions"]').boundingBox(),second=await tab.locator('[data-block="hours"]').boundingBox()
  assert.equal(first.y,second.y,'Existing columns stay side by side after approval')
  assert.ok(first.x<second.x)
 }
 await touch.goto(origin+'/app/canvas?page=home')
 await touch.locator('[data-block="heading"]').tap()
 await move.tap()
 await touch.locator('[data-section="services"]').tap({position:{x:5,y:5}})
 await saved(touch)
 assert.deepEqual(await order(touch),[['services',['detail','heading']],['visit',['directions','hours','invitation']]],'Tapping the section appends after its last block')
 await touch.locator('[data-block="heading"]').tap()
 await move.tap()
 await touch.getByRole('button',{name:'Move to end of section 2',exact:true}).tap()
 await saved(touch)
 await touch.reload()
 await touch.locator('[contenteditable=true]').first().waitFor()
 assert.deepEqual(await order(touch),[['services',['detail']],['visit',['directions','hours','invitation','heading']]],'The explicit end target also works in a section with zero padding and gap')
 assert.equal((await state()).live.id,moved.id,'Subsequent appends stay in the draft')
 assert.deepEqual(errors,[])
 console.log('Device canvas journey passed: real device widths, automatic stacking, independent phone order, move, resize, height, padding, block and section visibility, reset, desktop isolation, reopening, tooltips, two-pixel live parity, and a 390 px touch move through draft reload, preview and owner approval.')
}catch(error){console.error('Browser errors',errors);console.error(await page.evaluate(()=>({canvas:document.querySelector('[data-layout-canvas]')?.getBoundingClientRect().width,device:document.querySelector('[data-layout-device]')?.value,rules:[...(document.querySelector('style[data-pane-layout]')?.sheet?.cssRules??[])].map(r=>r.cssText)})));await page.screenshot({path:resolve(folder,'failure.png'),fullPage:true});throw error}finally{await browser.close();await fixture.stop()}
