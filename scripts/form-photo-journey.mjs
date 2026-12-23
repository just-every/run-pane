import assert from 'node:assert/strict'
import {readFile,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium,devices} from '@playwright/test'
const fixture=await import('../tests/browser-runtime.mjs'),origin=fixture.origin
const browser=await chromium.launch({headless:true,...(process.env.PANE_CHROMIUM_PATH?{executablePath:process.env.PANE_CHROMIUM_PATH}:{}),args:['--no-sandbox','--use-mock-keychain','--password-store=basic']})
const owner=await browser.newContext({acceptDownloads:true}),visitor=await browser.newContext({...devices['iPhone 13'],defaultBrowserType:undefined})
await fixture.protect(visitor)
const page=await owner.newPage(),live=await visitor.newPage()
const folder=resolve(process.env.PANE_SCREENSHOTS??'./test-results/form-photo');await mkdir(folder,{recursive:true})
const picture=(tab,name)=>tab.screenshot({path:resolve(folder,name+'.png'),fullPage:true})
const data=async()=>(await owner.request.get(origin+'/api/pane')).json()
async function call(path,value){const response=await owner.request.post(origin+path,{headers:{Origin:origin},data:value});assert.ok(response.ok(),await response.text());return response.json()}
const publish=async()=>call('/api/pane/publish',{revision:(await data()).draft.id})
try{
 await fixture.bootstrap(owner);await page.goto(origin+'/setup');await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Finish setup'}).click();await page.waitForURL('**/app')
 await call('/api/pane/prepare',{site:JSON.parse(await readFile('fixtures/static-site.json','utf8'))});await publish()

 // The owner builds the form as a person does, and puts it on Contact.
 await page.goto(origin+'/app/sites');const settings=page.getByRole('region',{name:'Form settings'});await settings.getByText('Create a form',{exact:true}).click()
 await settings.getByLabel('Form name',{exact:true}).fill('Repair request');await settings.getByLabel('Confirmation message',{exact:true}).fill('Your repair request has arrived.')
 const uploads=settings.locator('[data-fields] > fieldset').filter({has:page.locator('[data-field=type]')}),types=await uploads.locator('[data-field=type]').evaluateAll(nodes=>nodes.map(node=>node.value))
 const pdf=types.indexOf('file');if(pdf>=0)await uploads.nth(pdf).getByRole('button',{name:'Remove field',exact:true}).click()
 await settings.getByRole('button',{name:'Add field',exact:true}).click();const field=settings.locator('[data-fields] > fieldset').last()
 await field.getByLabel('Field key',{exact:true}).fill('photo');await field.getByLabel('Field type',{exact:true}).selectOption('photo');await field.getByLabel('Field label',{exact:true}).fill('Photo of the damage')
 await picture(page,'owner-builds')
 await settings.getByRole('button',{name:'Save form draft',exact:true}).click();await page.waitForURL(url=>url.searchParams.has('notice'))
 const form=(await data()).draft.site.forms[0];assert.deepEqual(form.fields.filter(item=>item.key==='photo').map(item=>[item.type,item.required]),[['photo',false]])
 await page.goto(origin+'/app?page=contact');await page.getByText('Form placement',{exact:true}).click();await page.getByLabel('Reusable form',{exact:true}).selectOption(form.id)
 await page.waitForFunction(()=>document.querySelector('[data-save-status]')?.textContent==='Draft saved. Not published.');await publish()

 // A visitor on a phone chooses wrong files first, then a real photo.
 await live.goto(origin+'/site/contact')
 const photo=live.getByLabel('Photo of the damage',{exact:true}),send=live.locator('[data-typed-form] button[type=submit]'),error=live.locator('#field-photo-error')
 for(const input of await live.locator('[data-typed-form] input[required],[data-typed-form] textarea[required]').all()){
  const type=await input.getAttribute('type');await input.fill(type==='email'?'synthetic-pane-photo@example.test':type==='tel'?'312 555 0123':'The left arm of my chair is loose.')
 }
 assert.equal(await photo.getAttribute('accept'),'image/jpeg,.jpg,.jpeg,image/png,.png');await live.getByText('JPEG or PNG, up to 5 MB.',{exact:false}).waitFor()
 const jpeg=await page.screenshot({type:'jpeg',quality:90}),choose=(name,mimeType,buffer)=>photo.setInputFiles({name,mimeType,buffer})
 for(const [name,type,buffer,said] of [['notes.txt','text/plain',Buffer.from('no photo'),'Choose a JPEG or PNG photo.'],['IMG_1.HEIC','image/heic',Buffer.from('ftypheic'),'Choose a JPEG or PNG photo.'],['large.jpg','image/jpeg',Buffer.alloc(5*1024*1024+1),'Choose a file of 5 MB or smaller.']]){
  await choose(name,type,buffer);await send.click();await error.filter({hasText:said}).waitFor();assert.equal(await photo.getAttribute('aria-invalid'),'true')
 }
 await picture(live,'visitor-wrong-file')
 await choose('IMG_0042.jpg','image/jpeg',jpeg);await send.click()
 await live.waitForURL(url=>url.searchParams.has('sent'));await live.getByRole('status').filter({hasText:'Your repair request has arrived.'}).waitFor();await picture(live,'visitor-sent')

 // The photo reaches the inbox as it was, and nobody else.
 const message=(await data()).messages[0];assert.deepEqual(message.files.map(file=>file.name),['IMG_0042.jpg'])
 await page.goto(origin+'/app/inquiries');await picture(page,'owner-inbox')
 const waiting=page.waitForEvent('download');await page.getByRole('link',{name:'IMG_0042.jpg',exact:true}).click();const path=resolve(folder,'downloaded.jpg');await (await waiting).saveAs(path)
 assert.deepEqual(await readFile(path),jpeg)
 assert.equal((await visitor.request.get(origin+'/api/pane/files/'+message.files[0].id)).status(),401)

 // A photo stays a choice: the same form arrives without one.
 await live.goto(origin+'/site/contact')
 for(const input of await live.locator('[data-typed-form] input[required],[data-typed-form] textarea[required]').all()){
  const type=await input.getAttribute('type');await input.fill(type==='email'?'synthetic-pane-photo@example.test':type==='tel'?'312 555 0123':'No photo this time.')
 }
 await send.click();await live.waitForURL(url=>url.searchParams.has('sent'));assert.equal((await data()).messages.length,2)
 console.log('Photo field browser journey passed on a phone: built by the owner, wrong type and size told, a JPEG sent, downloaded unchanged from the private inbox, and the form sent without a photo.')
}catch(problem){await picture(page,'owner-failure');await picture(live,'visitor-failure');throw problem}finally{await browser.close();await fixture.stop()}
