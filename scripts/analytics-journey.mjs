import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
const fixture = await import('../tests/browser-runtime.mjs')
const ownsFixture = !process.env.PANE_BROWSER_FIXTURE
const folder = resolve(process.env.PANE_SCREENSHOTS ?? 'test-results/analytics')
await mkdir(folder, {recursive: true})
const browser = await chromium.launch({headless: true, args: ['--use-mock-keychain', '--password-store=basic']})
const context = await browser.newContext(), page = await context.newPage(), origin = fixture.origin
const site = JSON.parse(await readFile('fixtures/static-site.json', 'utf8'))
const measurement = 'G-SYNTH12345', vaneAddress = 'https://vane.example.test'
const goals = ['Quote request | form | contact', 'Phone calls | phone']
// Network-edge stand-ins for the two providers' scripts. Each follows its provider's documented contract: Vane's
// script sends nothing under GPC or DNT and reports `vane(name)` events; the Google tag reads dataLayer commands.
// Like Vane's script it reads its settings first, then runs the calls made meanwhile, then sends its own page load.
// It drops an event that comes before a page load was accepted and does not count the same address twice.
const vaneScript = `(()=>{const s=document.currentScript,site=s.dataset.site,base=new URL(s.src).origin
if(navigator.globalPrivacyControl||navigator.doNotTrack==='1')return
const send=(path,body)=>fetch(base+path,{method:'POST',keepalive:true,credentials:'omit',headers:{'Content-Type':'text/plain'},body:JSON.stringify({site,...body})})
let last=null,accepted=false,turn=new Promise(resolve=>setTimeout(resolve,50))
const view=async()=>{if(location.pathname===last)return;last=location.pathname;accepted=(await send('/api/vane/collect',{path:last})).ok}
const call=async name=>{if(name==='pageview')await view();else if(accepted)await send('/api/vane/custom',{name,path:location.pathname})}
window.vane=name=>{turn=turn.then(()=>call(name)).catch(()=>{})}
setTimeout(()=>window.vane('pageview'),50)})()`
const gtagScript = `(()=>{const id=new URL(document.currentScript.src).searchParams.get('id'),consent={},config={}
const ping=(en,extra={})=>navigator.sendBeacon('https://www.google-analytics.com/g/collect?'+new URLSearchParams({v:'2',tid:id,en,gcs:JSON.stringify(consent),...extra}))
const handle=args=>{
 if(args[0]==='consent')Object.assign(consent,args[2])
 else if(args[0]==='config'){Object.assign(config,args[2]);document.cookie='_ga=GA1.1.synthetic-pane-1; path=/';document.cookie='_ga_'+id.slice(2)+'=GS1.1.synthetic-pane-2; path=/';if(!window['ga-disable-'+id])ping('page_view',{signals:String(config.allow_google_signals)})}
 else if(args[0]==='event'&&!window['ga-disable-'+id]){ping(args[1],{goal:args[2]?.goal_name})}}
// Like Google's tag, queued commands reach the network later, so a page that navigates at once loses them.
const later=args=>setTimeout(()=>handle(args),50)
for(const args of window.dataLayer)later(args)
const push=window.dataLayer.push.bind(window.dataLayer);window.dataLayer.push=(...items)=>{items.forEach(later);return push(...items)}})()`
async function capture(target, name, options = {}) {
 await target.screenshot({path: resolve(folder, name + '.png'), ...options})
 assert.equal(await target.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false, name + ' overflow')
}
// Every icon-only control names itself with a tooltip.
const unnamed = target => target.evaluate(() => [...document.querySelectorAll('button, a[href], summary, [role="button"]')].filter(element => element.checkVisibility() && !element.dataset.tip && !([...element.querySelectorAll('.visually-hidden')].reduce((text, hidden) => text.replace(hidden.textContent, ''), element.textContent).trim())).map(element => element.outerHTML.slice(0, 120)))
async function visitorFor(width, {gpc = false, saved} = {}) {
 const visitor = await browser.newContext({viewport: {width, height: 900}, ...(gpc ? {extraHTTPHeaders: {'Sec-GPC': '1'}} : {})})
 await fixture.protect(visitor)
 const hits = {vane: [], google: [], tag: [], loader: 0}
 if (gpc) await visitor.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', {value: true}))
 if (saved) await visitor.addInitScript(choice => localStorage.setItem('pane:consent:analytics', choice), saved)
 await visitor.route(vaneAddress + '/**', route => route.request().url().endsWith('/vane.js')
  ? route.fulfill({contentType: 'text/javascript', body: vaneScript, headers: {'access-control-allow-origin': '*'}})
  : route.fulfill({status: 204, headers: {'access-control-allow-origin': '*'}}))
 await visitor.route('https://www.googletagmanager.com/**', route => route.fulfill({contentType: 'text/javascript', body: gtagScript}))
 await visitor.route('https://www.google-analytics.com/**', route => route.fulfill({status: 204}))
 visitor.on('request', request => {
  const url = new URL(request.url())
  if (url.origin === vaneAddress && url.pathname.startsWith('/api/vane/')) hits.vane.push({...JSON.parse(request.postData() ?? '{}'), door: url.pathname})
  else if (url.hostname === 'www.google-analytics.com') hits.google.push(Object.fromEntries(url.searchParams))
  else if (url.hostname === 'www.googletagmanager.com') hits.tag.push(request.url())
  else if (url.pathname === '/pane-analytics.js') hits.loader++
 })
 return {visitor, hits}
}
const phoneTap = async tab => {
 await tab.evaluate(() => document.addEventListener('click', event => event.target.closest('a[href^="tel:"]') && event.preventDefault()))
 await tab.getByRole('link', {name: 'Call us'}).click()
}
const sendQuote = async tab => {
 await tab.getByLabel('Your name').fill('Synthetic Pane'); await tab.getByLabel('Email address').fill('synthetic-pane@example.test'); await tab.getByRole('textbox', {name: 'Message'}).fill('Quote for synthetic-pane-13')
 await Promise.all([tab.waitForURL(url => url.searchParams.has('sent')), tab.getByRole('button', {name: 'Send message'}).click()])
}
try {
 if (ownsFixture) {
  await fixture.bootstrap(context)
  await page.goto(origin + '/setup'); await page.getByRole('checkbox').check()
  await Promise.all([page.waitForURL('**/app'), page.getByRole('button', {name: 'Finish setup'}).click()])
  const prepared = await context.request.post(origin + '/api/pane/prepare', {headers: {Origin: origin}, data: {site: {...site, socials: {yelp: 'https://www.yelp.com/biz/synthetic-pane-1'}, navigation: {headerSocials: false, footerSocials: true}}}})
  assert.equal(prepared.status(), 200, await prepared.text())
  await context.request.post(origin + '/api/pane/publish', {headers: {Origin: origin}, data: {revision: (await prepared.json()).id}})
 } else await fixture.signIn(page)
 for (const width of [1440, 390]) {
  const siteId = 'synthetic-pane-' + width
  await page.setViewportSize({width, height: 1000})
  await page.goto(origin + '/app?page=home')
  await page.getByText('Site name and description', {exact: true}).click()
  await page.getByLabel('Vane address', {exact: true}).fill(vaneAddress)
  await page.getByLabel('Vane site ID', {exact: true}).fill(siteId)
  await page.getByLabel('Google Analytics 4 measurement ID', {exact: true}).fill(measurement.toLowerCase())
  await page.getByLabel('Conversion goals', {exact: true}).fill(goals.join('\n'))
  await page.getByText('Search box and links', {exact: true}).click()
  await page.getByLabel('Page links', {exact: true}).fill('Call us | tel:+13035550100')
  await page.waitForFunction(() => document.querySelector('[data-save-status]').textContent === 'Draft saved. Not published.')
  await page.reload(); await page.getByText('Site name and description', {exact: true}).click()
  assert.equal(await page.getByLabel('Vane address', {exact: true}).inputValue(), vaneAddress)
  assert.equal(await page.getByLabel('Vane site ID', {exact: true}).inputValue(), siteId)
  assert.equal(await page.getByLabel('Google Analytics 4 measurement ID', {exact: true}).inputValue(), measurement)
  await page.getByLabel('Google Analytics 4 measurement ID', {exact: true}).scrollIntoViewIfNeeded()
  await capture(page, 'analytics-settings-' + width)
  assert.deepEqual(await unnamed(page), [], 'Every icon-only workspace control has a tooltip')
  // The account avatar names itself after about 300 ms of hover and at once on keyboard focus.
  const avatar = page.locator('.avatar[data-tip]').first()
  await avatar.hover()
  assert.equal(await page.locator('.pane-tooltip').count(), 0, 'No tooltip before the hover delay')
  await page.waitForSelector('.pane-tooltip', {timeout: 1500})
  assert.equal(await page.locator('.pane-tooltip').innerText(), 'Account and team')
  await page.mouse.move(5, 500); await page.waitForSelector('.pane-tooltip', {state: 'detached'})
  await page.goto(origin + '/app')
  await Promise.all([page.waitForURL(url => url.pathname === '/app' && url.searchParams.has('notice')), page.getByRole('button', {name: 'Approve & publish'}).click()])

  // Consent flow: Vane is cookie-free and reports at once; Google loads only after the visitor allows it.
  const {visitor, hits} = await visitorFor(width)
  const tab = await visitor.newPage()
  await tab.goto(origin + '/site', {waitUntil: 'networkidle'})
  assert.ok(hits.vane.some(hit => hit.door === '/api/vane/collect' && hit.site === siteId), 'Vane receives the page view with the connected site ID')
  const banner = tab.locator('[data-analytics-consent]')
  await banner.waitFor({state: 'visible'})
  assert.deepEqual([hits.google.length, hits.tag.length], [0, 0], 'No Google request before the visitor chooses')
  await capture(tab, 'analytics-consent-' + width)
  assert.deepEqual(await unnamed(tab), [], 'Every icon-only public control has a tooltip')
  const social = tab.getByRole('link', {name: 'Yelp'})
  for (let step = 0; step < 40 && !await social.evaluate(element => element === document.activeElement); step++) await tab.keyboard.press('Tab')
  assert.equal(await social.evaluate(element => element === document.activeElement), true, 'Tab navigation reaches the social profile link')
  assert.equal(await tab.locator('.pane-tooltip').innerText(), 'Yelp profile', 'The tooltip shows at once on keyboard focus')
  assert.equal(await social.getAttribute('data-tip'), 'Yelp profile')
  await tab.keyboard.press('Escape')
  await tab.getByRole('button', {name: 'No thanks'}).click()
  await tab.reload({waitUntil: 'networkidle'})
  assert.equal(await banner.getAttribute('data-choice'), 'deny', 'The refusal is remembered')
  assert.deepEqual([hits.google.length, hits.tag.length], [0, 0], 'A refusal keeps Google off across loads')
  await tab.getByRole('button', {name: 'Allow analytics'}).click()
  await tab.waitForFunction(() => document.querySelector('[data-analytics-status]').textContent.includes('is on'))
  await tab.waitForTimeout(300)
  assert.deepEqual(hits.tag, ['https://www.googletagmanager.com/gtag/js?id=' + measurement])
  const view = hits.google.find(hit => hit.en === 'page_view')
  assert.ok(view && view.tid === measurement, 'Allowing sends the page view to the connected measurement ID')
  assert.deepEqual(JSON.parse(view.gcs), {analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'}, 'Only analytics storage is granted')
  assert.equal(view.signals, 'false')
  await tab.reload({waitUntil: 'networkidle'})
  assert.equal(hits.google.filter(hit => hit.en === 'page_view').length, 2, 'An allowed choice is remembered')
  await phoneTap(tab)
  await tab.waitForTimeout(300)
  assert.ok(hits.google.some(hit => hit.en === 'phone_calls' && hit.goal === 'Phone calls'), 'The phone-click goal reaches Google')
  assert.ok(hits.vane.some(hit => hit.door === '/api/vane/custom' && hit.name === 'Phone calls' && hit.site === siteId), 'The phone-click goal reaches Vane')
  // A refused post stores nothing, so no provider hears of it.
  const refused = await visitor.newPage(), custom = () => hits.vane.filter(hit => hit.name === 'Quote request').length
  await refused.goto(origin + '/site/contact', {waitUntil: 'networkidle'})
  await refused.getByLabel('Your name').fill('Synthetic Pane'); await refused.getByLabel('Email address').fill('synthetic-pane@example'); await refused.getByRole('textbox', {name: 'Message'}).fill('Refused')
  const [answer] = await Promise.all([refused.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/site/contact'), refused.getByRole('button', {name: 'Send message'}).click()])
  assert.equal(answer.status(), 400)
  await refused.waitForTimeout(300)
  assert.deepEqual([custom(), hits.google.filter(hit => hit.en === 'quote_request').length], [0, 0], 'A refused form sends no goal')
  await refused.close()
  const quote = await visitor.newPage()
  await quote.goto(origin + '/site/contact', {waitUntil: 'networkidle'})
  await sendQuote(quote)
  await quote.waitForTimeout(300)
  assert.equal(new URL(quote.url()).search, '', 'The thank-you marker is dropped once the Google goal is sent')
  assert.ok(hits.google.some(hit => hit.en === 'quote_request' && hit.goal === 'Quote request'), 'The form goal reaches Google')
  assert.ok(hits.vane.some(hit => hit.door === '/api/vane/custom' && hit.name === 'Quote request'), 'The form goal reaches Vane')
  assert.equal(hits.vane.filter(hit=>hit.door==='/api/vane/custom'&&hit.name==='Quote request').length,1,'Verification and the accepted submit produce one Vane form goal')
  const quotes = () => hits.google.filter(hit => hit.en === 'quote_request').length
  assert.equal(quotes(), 1)
  await quote.reload({waitUntil: 'networkidle'}); await quote.waitForTimeout(300)
  assert.deepEqual([quotes(), custom()], [1, 1], 'Reloading the thank-you page does not repeat the goal')
  assert.ok((await visitor.cookies()).some(cookie => cookie.name === '_ga'), 'The allowed tag set its analytics cookie')
  await tab.getByRole('button', {name: 'No thanks'}).click()
  assert.deepEqual((await visitor.cookies()).filter(cookie => cookie.name.startsWith('_ga')), [], 'Withdrawing consent clears the analytics cookies')
  const after = hits.google.length, vaneAfter = hits.vane.length
  await phoneTap(tab); await tab.waitForTimeout(300)
  assert.equal(hits.google.length, after, 'No Google event after withdrawal')
  assert.equal(hits.vane.length, vaneAfter + 1, 'Vane keeps counting cookie-free goals')
  await capture(tab, 'analytics-withdrawn-' + width)
  await visitor.close()

  // GPC (even with an allow choice saved earlier): no Vane, Google, banner or loader at all.
  for (const saved of [undefined, 'allow']) {
   const {visitor: private_, hits: none} = await visitorFor(width, {gpc: true, saved})
   const quiet = await private_.newPage()
   await quiet.goto(origin + '/site', {waitUntil: 'networkidle'})
   assert.equal(await quiet.locator('[data-analytics-consent], script[src*="vane"]').count(), 0)
   await phoneTap(quiet)
   await quiet.goto(origin + '/site/contact', {waitUntil: 'networkidle'}); await sendQuote(quiet); await quiet.waitForTimeout(300)
   assert.deepEqual([none.vane.length, none.google.length, none.tag.length, none.loader], [0, 0, 0, 0], 'GPC visitors load and send nothing third-party (saved: ' + saved + ')')
   assert.deepEqual(await private_.cookies(), [])
   await private_.close()
  }
 }
 // Custom code shares the page with analytics. Neither may stop the other.
 const {draft} = await (await context.request.get(origin + '/api/pane')).json()
 const coded = await context.request.post(origin + '/api/pane/prepare', {headers: {Origin: origin}, data: {base: draft.id, site: {...draft.site, customCode: {html: '<p>Synthetic code</p>'}}}})
 assert.equal(coded.status(), 200, await coded.text())
 assert.equal((await context.request.post(origin + '/api/pane/publish', {headers: {Origin: origin}, data: {revision: (await coded.json()).id}})).status(), 200)
 const {visitor: both, hits: beside} = await visitorFor(390), reader = await both.newPage()
 await reader.goto(origin + '/site/contact', {waitUntil: 'networkidle'})
 await reader.locator('[data-analytics-consent]').waitFor({state: 'visible'})
 await sendQuote(reader); await reader.waitForTimeout(300)
 assert.equal(beside.vane.filter(hit => hit.name === 'Quote request').length, 1, 'Vane hears of the form goal beside custom code')
 assert.equal(beside.vane.filter(hit => hit.door === '/api/vane/collect').length, 2, 'The form page and its thank-you view are one page load each')
 await both.close()
 console.log('Analytics browser journey passed: published Vane and GA4 connections, Vane page views and goals, zero Google requests before consent or after refusal, consented GA4 page views and goals with advertising storage denied, cookie clearing on withdrawal, zero third-party requests under GPC, and tooltips on icon-only controls at 1440 and 390.')
} finally { await browser.close(); if (ownsFixture) await fixture.stop() }
