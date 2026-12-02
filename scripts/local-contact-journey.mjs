// Run against a fresh local installation started with PANE_LOCAL_CONTACT=true rer dev --as signed-out.
// PANE_LAUNCH_LOG points to the private log from that command.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const log = await readFile(process.env.PANE_LAUNCH_LOG, 'utf8')
const entry = log.match(/^RER_OPEN\s+(http:\/\/\S+)/m)?.[1]
assert.ok(entry, 'The launch log contains a private signed-out link')
const origin = new URL(entry).origin
const browser = await chromium.launch({headless:true,...(process.env.PANE_CHROMIUM_PATH ? {executablePath:process.env.PANE_CHROMIUM_PATH} : {}),args:['--no-sandbox']})
try {
 const owner = await browser.newContext(), visitor = await browser.newContext(), outside = await browser.newContext()
 const unlock = async context => {
  const page = await context.newPage()
  try {
   await page.goto(entry)
   await page.waitForURL(url => url.pathname === '/' && !url.hash)
  } catch { throw Error('The private local link did not open') }
  return page
 }
 const ownerTab = await unlock(owner)
 await ownerTab.goto(origin+'/auth/dev/enter?as=owner')
 if (new URL(ownerTab.url()).pathname === '/setup') {
  await ownerTab.getByRole('checkbox').check()
  await ownerTab.getByRole('button',{name:'Finish setup'}).click()
  await ownerTab.waitForURL(url => url.pathname === '/app')
 }
 const call = async (action,data) => {
  const response = await owner.request.post(origin+'/api/pane/'+action,{headers:{Origin:origin},data,maxRedirects:0})
  assert.equal(response.status(),200,action)
  return response.json()
 }
 const dashboard = async () => {
  const response = await owner.request.get(origin+'/api/pane')
  assert.equal(response.status(),200)
  return response.json()
 }
 const site = JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 const {id} = await call('prepare',{site})
 await call('publish',{revision:id})
 const before = (await dashboard()).messages.length
 const contact = origin+'/site/contact'
 const body = {idempotency:crypto.randomUUID(),name:'Sample Customer',email:'sample@example.test',message:'Could you repair a dresser?'}
 const submit = context => context.request.post(contact,{headers:{Origin:origin},form:body,maxRedirects:0})
 const customer = await unlock(visitor)
 assert.equal((await visitor.request.get(origin+'/api/pane')).status(),401,'The visitor has no workspace session')
 assert.equal((await submit(outside)).status(),503,'Ungated requests still require Turnstile')
 const turnstile = []
 customer.on('request',request => {
  if (new URL(request.url()).hostname === 'challenges.cloudflare.com') turnstile.push(request.url())
 })
 await customer.goto(contact)
 await customer.getByLabel('Your name',{exact:true}).fill(body.name)
 await customer.getByLabel('Email address',{exact:true}).fill(body.email)
 await customer.getByLabel('Message',{exact:true}).fill(body.message)
 const receipt = await customer.locator('[name=idempotency]').inputValue()
 await customer.getByRole('button',{name:'Send message',exact:true}).click()
 await customer.waitForURL(url => url.pathname === '/site/contact' && url.searchParams.has('sent'))
 assert.deepEqual(turnstile,[],'The local form made no Turnstile request')
 const accepted = (await dashboard()).messages
 assert.equal(accepted.length,before+1,'An accepted local inquiry reaches the inbox without a scheduled sweep')
 assert.equal(accepted.find(message => message.id === receipt)?.message,body.message)
 body.idempotency = receipt
 body.message = 'A retry cannot replace the original.'
 assert.equal((await submit(visitor)).status(),303,'The receipt can be retried')
 assert.deepEqual((await dashboard()).messages,accepted,'The retry preserves the original inbox record')
 await ownerTab.goto(origin+'/app/inquiries')
 await ownerTab.getByText('Could you repair a dresser?',{exact:true}).first().waitFor()
 console.log('Local contact journey passed: signed-out submission, ungated refusal and one inbox record on retry.')
} finally {
 await browser.close()
}
