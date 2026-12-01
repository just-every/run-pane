import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { parse } from 'parse5'
import { runtime, origin, settings } from './runtime.mjs'
import {postProvider} from './ai-post-proof.mjs'
import {auditMetadata} from './browser-ai-riders.mjs'
import { createOperatorAuth } from '../src/modules/operator-auth/index.mjs'
let f, owner, first
const fixture = JSON.parse(await readFile('fixtures/static-site.json', 'utf8'))
const post = (path, body, cookie = owner, headers = {}) => f.request(path, {method: 'POST', headers: {Cookie: cookie ?? '', Origin: origin, 'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)})
const dashboard = async () => (await f.request('/api/pane', {headers: {Cookie: owner}})).json()
const save = (base, fields = {}, cookie = owner, headers = {}) => f.request('/app/search', {method: 'POST', headers: {Cookie: cookie ?? '', Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', ...headers}, body: new URLSearchParams({base, robots: 'User-agent: *\nDisallow: /site/hours\n', ...fields})})
const page = async path => (await f.request(path, {headers: {Cookie: owner}})).text()
before(async () => {
 f = await runtime()
 const signIn = await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Riverbend owner'}, '')
 owner = signIn.headers.get('set-cookie').split(';')[0]
 await f.request('/setup', {method: 'POST', headers: {Cookie: owner, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})
})
after(async () => { await f?.mf.dispose() })

test('health identifies the local deployment and unknown installed paths return 404', async () => {
 const record = {sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim(), fingerprint: createHash('sha256').update(await readFile('deploy.json')).digest('hex'), versionId: randomUUID()}
 const local = await runtime({bindings: {RER_DEPLOY_SOURCE: record.sourceSha, RER_DEPLOY_FINGERPRINT: record.fingerprint, RER_VERSION: {id: record.versionId}}})
 try {
  const response = await local.request('/health')
  assert.equal(response.status, 200)
  const health = await response.json()
  assert.equal(health.ok, true)
  assert.deepEqual(health.deployment, record)
  assert.equal((await local.request('/unknown-installed-path')).status, 404)
  assert.equal((await f.request('/app/unknown-page', {headers: {Cookie: owner}})).status, 404)
  assert.equal((await f.request('/site/unknown-page')).status, 404)
 } finally { await local.mf.dispose() }
})

test('SEO-001 SEO-003 SEO-004: search drafts, index output, page editing and rollback use the published revision', async () => {
 assert.equal((await f.request('/sitemap.xml')).status, 404)
 first = await (await post('/api/pane/prepare', {site: fixture})).json()
 await post('/api/pane/publish', {revision: first.id})
 const before = await page('/sitemap.xml')
 assert.equal((before.match(/<url>/g) ?? []).length, fixture.pages.length)
 assert.match(before, /<loc>http:\/\/127.0.0.1:8787\/site<\/loc>/)
 assert.match(before, /<lastmod>\d{4}-\d\d-\d\dT/)
 assert.match(await page('/site/services'), new RegExp(`<title>${fixture.name}</title>`))
 const title = 'Furniture repairs & handmade commissions', description = 'Fresh pastries for "your" studio & team.'
 const fields = {'services.title': title, 'services.description': description, 'services.canonical': 'https://cedar-street.example/workshop', 'hours.noindex': 'on'}
 assert.equal((await save(first.id, fields)).status, 303)
 let draft = (await dashboard()).draft
 assert.equal((await page('/sitemap.xml')), before, 'An unpublished draft must not change the index')
 assert.doesNotMatch(await page('/site/services'), /cedar-street.example\/workshop/)
 const preview = await f.request(`/preview/${draft.id}/services`, {headers: {Cookie: owner}})
 assert.match(preview.headers.get('x-robots-tag'), /noindex/)
 assert.match(await preview.text(), /name="robots" content="noindex/)
 const signedOut = await f.request(`/preview/${draft.id}/services`)
 assert.match(signedOut.headers.get('x-robots-tag'), /noindex/)
 const settingsHtml = await page('/app/search')
 assert.ok(settingsHtml.includes(`aria-label="Search preview for ${fixture.pages.find(p => p.slug === 'services').title}"`))
 assert.ok(settingsHtml.includes('Furniture repairs &amp; handmade commissions'))
 // Editing body content via the regular page form must retain search settings.
 const edited = await f.request('/app/prepare', {method: 'POST', headers: {Cookie: owner, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({base: draft.id, slug: 'services', 'page.services.body': 'Repairs and custom furniture for neighborhood homes.'})})
 assert.equal(edited.status, 303)
 draft = (await dashboard()).draft
 assert.equal((await post('/api/pane/publish', {revision: draft.id})).status, 200)
 const html = await page('/site/services')
 assert.ok(html.includes('<title>Furniture repairs &amp; handmade commissions</title>'))
 assert.ok(html.includes('name="description" content="Fresh pastries for &quot;your&quot; studio &amp; team."'))
 assert.ok(html.includes('rel="canonical" href="https://cedar-street.example/workshop"'))
 assert.match(await page('/site/contact'), /rel="canonical" href="http:\/\/127.0.0.1:8787\/site\/contact"/)
 const staging = await f.request('http://staging.example/site/services')
 assert.match(staging.headers.get('x-robots-tag'), /noindex/, 'Staging origins never index the business site')
 assert.match(await staging.text(), /rel="canonical" href="https:\/\/cedar-street.example\/workshop"/)
 const excluded = await f.request('/site/hours')
 assert.match(excluded.headers.get('x-robots-tag'), /noindex/)
 assert.match(await excluded.text(), /name="robots" content="noindex/)
 const sitemap = await page('/sitemap.xml')
 assert.doesNotMatch(sitemap, /\/site\/hours/)
 assert.equal((sitemap.match(/<url>/g) ?? []).length, fixture.pages.length - 1)
 assert.match(sitemap, /\/site\/services/)
 assert.match(await page('/robots.txt'), /Disallow: \/site\/hours/)
 assert.equal((await f.request('/sitemap.xml', {method: 'HEAD'})).status, 200)
 assert.equal((await f.request('/sitemap.xml', {method: 'HEAD'})).headers.get('content-type'), 'application/xml; charset=utf-8')
 const bad = await save(draft.id, {'services.canonical': 'javascript:alert(1)'})
 assert.equal(bad.status, 400)
 assert.equal((await dashboard()).draft.id, draft.id)
 assert.equal((await save(first.id, fields)).status, 409, 'Stale settings cannot replace a newer page draft')
 await post('/api/pane/rollback', {revision: first.id})
 assert.equal(await page('/sitemap.xml'), before)
 assert.doesNotMatch(await page('/robots.txt'), /Disallow: \/site\/hours/)
 assert.doesNotMatch(await page('/site/services'), /cedar-street.example\/workshop/)
 assert.equal((await f.request('/site/hours')).headers.get('x-robots-tag'), null)
})

test('SEO-005: published FAQ, article and breadcrumb JSON-LD matches the public pages and canonical links', async () => {
 const app = await runtime({isolatedLive: true})
 const send = (path, body, cookie = '') => app.request(path, {method: 'POST', headers: {Origin: origin, Cookie: cookie, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})
 const ok = async response => {
  assert.equal(response.status, 200, await response.clone().text())
  return response.json()
 }
 const descendants = (node, tag) => (node.childNodes ?? []).flatMap(child =>
  [...(child.tagName === tag ? [child] : []), ...descendants(child, tag)])
 const attr = (node, name) => node.attrs.find(attribute => attribute.name === name)?.value
 const text = node => node.value ?? (node.childNodes ?? []).map(text).join('')
 const structuredData = doc => descendants(doc, 'script').filter(node => attr(node, 'type') === 'application/ld+json')
  .map(node => JSON.parse(text(node)))
 const schema = (doc, type) => structuredData(doc).filter(data => data['@type'] === type)
 const canonical = doc => attr(descendants(doc, 'link').find(link => attr(link, 'rel') === 'canonical'), 'href')
 const checkTrail = (doc, names, urls, hrefs) => {
  const nav = descendants(doc, 'nav').find(node => attr(node, 'aria-label') === 'Breadcrumb')
  assert.ok(nav, 'The same trail is visible to visitors')
  const items = descendants(nav, 'li')
  assert.deepEqual(items.map(text), names)
  assert.deepEqual(descendants(nav, 'a').map(node => attr(node, 'href')), hrefs)
  assert.equal(attr(items.at(-1), 'aria-current'), 'page')
  assert.deepEqual(schema(doc, 'BreadcrumbList'), [{
   '@context': 'https://schema.org', '@type': 'BreadcrumbList',
   itemListElement: names.map((name, index) => ({'@type': 'ListItem', position: index + 1, name, item: urls[index]})),
  }])
 }
 const faq = {slug: 'guides/faq', title: 'Repair FAQ', layout: 'faq',
  body: 'What about brakes & gears?\nBring both wheels.\nTell us if the chain says </script>.\n\nCan I walk in?\nYes, after noon.\n\nAn unanswered question?',
  search: {title: 'Search title', canonical: 'https://studio.example/repair-faq'}}
 const staff = {...faq, search: undefined, slug: 'guides/private', title: 'Internal repair FAQ', body: 'What is the staff schedule?\nInternal fixture answer.'}
 const postPath = '/site/journal/wheel-care', postCanonical = 'https://studio.example/reading/wheel-care'
 try {
  const signIn = await send('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Fixture owner'})
  assert.equal(signIn.status, 303)
  const owner = signIn.headers.get('set-cookie').split(';')[0]
  const form = (path, body, cookie = owner) => app.request(path, {method: 'POST', headers: {Origin: origin, Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(body)})
  assert.equal((await form('/setup', {confirm: 'yes'})).status, 303)
  const state = async () => ok(await app.request('/api/pane', {headers: {Cookie: owner}}))
  const site = structuredClone(fixture)
  site.pages.push({slug: 'guides', title: 'Repair guides', body: 'How to look after your bike.'}, faq, staff,
   {slug: 'guides/private/tips', title: 'Public tips', body: 'Pump your tyres regularly.'},
   {...faq, slug: 'quiet-faq', search: {noindex: true}}, {...faq, slug: 'unlisted-faq', search: undefined, hidden: true})
  site.blogs = [{id: 'journal', prefix: 'journal', title: 'Workshop journal'}]
  site.collections = [{
   id: 'repairs', prefix: 'repairs', title: 'Repairs',
   fields: [{id: 'description', type: 'text', label: 'Description', required: true}],
   template: {fields: ['description'], descriptionField: 'description'},
   items: [{id: 'brakes', slug: 'brakes', title: 'Brake repairs', values: {description: 'Replace worn brake pads.'}}],
  }]
  const prepare = async site => ok(await send('/api/pane/prepare', {site}, owner))
  const publish = async revision => ok(await send('/api/pane/publish', {revision}, owner))
  const setAccess = async (base, gateMode) => {
   const fields = Object.fromEntries(site.pages.map((page, i) => [`page.${i}.mode`, page.slug === staff.slug ? 'password' : 'public']))
   const response = await form('/app/access', {...fields, base, gateMode, gateTitle: 'Private workshop',
    [`page.${site.pages.indexOf(staff)}.password`]: 'fixture-page-password', sitePassword: 'fixture-site-password'})
   assert.equal(response.status, 303, await response.text())
   const {draft} = await state()
   await publish(draft.id)
  }
  await setAccess((await prepare(site)).id, 'open')
  const read = async (path, cookie = '', status = 200) => {
   const response = await app.request(path, {headers: {Cookie: cookie}})
   assert.equal(response.status, status)
   return {doc: parse(await response.text()), robots: response.headers.get('x-robots-tag')}
  }
  const homeTitle = fixture.pages.find(page => page.slug === 'home').title
  const {doc} = await read('/site/' + faq.slug)
  const questions = descendants(doc, 'details').filter(node => descendants(node, 'summary').length && descendants(node, 'p').length)
  assert.equal(questions.length, 2)
  assert.equal(canonical(doc), faq.search.canonical)
  assert.deepEqual(schema(doc, 'FAQPage'), [{
   '@context': 'https://schema.org', '@type': 'FAQPage', url: canonical(doc),
   mainEntity: questions.map(question => ({
    '@type': 'Question', name: text(descendants(question, 'summary')[0]),
    acceptedAnswer: {'@type': 'Answer', text: descendants(question, 'p').map(text).join('\n')},
   })),
  }])
  assert.match(schema(doc, 'FAQPage')[0].mainEntity[0].acceptedAnswer.text, /<\/script>/)
  checkTrail(doc, [homeTitle, 'Repair guides', faq.title], [origin + '/site', origin + '/site/guides', canonical(doc)], ['/site', '/site/guides'])
  const aliasFaq = await read('https://alias.example/site/' + faq.slug)
  assert.match(aliasFaq.robots, /noindex/)
  assert.deepEqual(structuredData(aliasFaq.doc), structuredData(doc))
  const otherInstallation = await f.request('/site/' + faq.slug)
  assert.equal(otherInstallation.status, 404)
  assert.deepEqual(structuredData(parse(await otherInstallation.text())), [])
  const tips = (await read('/site/guides/private/tips')).doc
  checkTrail(tips, [homeTitle, 'Repair guides', 'Public tips'], [origin + '/site', origin + '/site/guides', canonical(tips)], ['/site', '/site/guides'])
  for (const slug of [staff.slug, 'quiet-faq', 'unlisted-faq']) {
   const {doc, robots} = await read('/site/' + slug)
   assert.deepEqual(structuredData(doc), [])
   if (slug !== 'unlisted-faq') assert.match(robots, /noindex/)
   if (slug === staff.slug) assert.doesNotMatch(text(doc), /Internal fixture answer/)
  }
  const unlock = async (path, password) => {
   const response = await form(path + '?unlock=1', {password}, '')
   assert.equal(response.status, 303)
   return response.headers.get('set-cookie').split(';')[0]
  }
  const unlocked = await read('/site/' + staff.slug, await unlock('/site/' + staff.slug, 'fixture-page-password'))
  assert.match(text(unlocked.doc), /Internal fixture answer/)
  assert.match(unlocked.robots, /noindex/)
  assert.deepEqual(structuredData(unlocked.doc), [])
  assert.equal((await form('/app/prepare', {
   base: (await state()).draft.id, slug: faq.slug,
   [`page.${faq.slug}.body`]: 'What do I bring?\nUnpublished fixture answer.',
  })).status, 303)
  const preview = await read(`/preview/${(await state()).draft.id}/${faq.slug}`, owner)
  assert.match(text(preview.doc), /Unpublished fixture answer/)
  assert.match(preview.robots, /noindex/)
  assert.deepEqual(structuredData(preview.doc), [])
  assert.deepEqual(structuredData((await read('/site/' + faq.slug)).doc), structuredData(doc))
  const repairPath = '/site/repairs/brakes'
  const repair = (await read('https://alias.example' + repairPath))
  assert.match(repair.robots, /noindex/)
  assert.equal(canonical(repair.doc), origin + repairPath)
  assert.equal(schema(repair.doc, 'Service')[0].url, canonical(repair.doc))

  const saved = await ok(await send('/api/pane/posts/save', {base: (await state()).draft.id, blog: 'journal',
   byline: 'Taylor & Rivera', authorSlug: 'taylor-rivera', excerpt: 'Index excerpt',
   content: {slug: 'wheel-care', title: 'Wheel care </script> & repairs', body: 'Check the spokes.', search: {canonical: postCanonical}}}, owner))
  const {id} = saved.posts[0]
  const submitted = await ok(await send('/api/pane/posts/submit', {base: saved.base, id}, owner))
  assert.deepEqual(schema((await read(postPath, '', 404)).doc, 'Article'), [])
  await ok(await send('/api/pane/posts/publish', {base: submitted.base, id, review: submitted.posts[0].review}, owner))
  const {doc: article} = await read(postPath)
  const postTitle = text(descendants(article, 'h1')[0])
  const byline = descendants(article, 'a').find(node => attr(node, 'href') === '/site/journal/author/taylor-rivera')
  assert.equal(canonical(article), postCanonical)
  assert.deepEqual(schema(article, 'Article'), [{
   '@context': 'https://schema.org', '@type': 'Article', url: canonical(article), mainEntityOfPage: canonical(article),
   headline: postTitle, datePublished: attr(descendants(article, 'time')[0], 'datetime'),
   author: {'@type': 'Person', name: text(byline), url: origin + attr(byline, 'href')},
  }])
  assert.match(postTitle, /<\/script>/)
  checkTrail(article, [homeTitle, 'Workshop journal', postTitle], [origin + '/site', origin + '/site/journal', canonical(article)], ['/site', '/site/journal'])
  const alias = await read('https://alias.example' + postPath)
  assert.match(alias.robots, /noindex/)
  assert.equal(canonical(alias.doc), postCanonical)
  assert.deepEqual(schema(alias.doc, 'Article'), schema(article, 'Article'))

  const current = (await state()).draft
  const withRedirect = await ok(await send('/api/pane/prepare', {base: current.id, site: {
   ...current.site, redirects: [{from: '/site/journal', to: '/site/guides', status: 301}],
  }}, owner))
  await publish(withRedirect.id)
  const redirect = await app.request('/site/journal')
  assert.equal(redirect.status, 301)
  checkTrail((await read(postPath)).doc, [homeTitle, postTitle], [origin + '/site', postCanonical], ['/site'])

  await setAccess((await state()).draft.id, 'password')
  const gated = await read(postPath)
  assert.doesNotMatch(text(gated.doc), /Check the spokes/)
  assert.match(gated.robots, /noindex/)
  assert.deepEqual(schema(gated.doc, 'Article'), [])
  const siteCookie = await unlock(postPath, 'fixture-site-password')
  const protectedPost = await read(postPath, siteCookie)
  assert.match(text(protectedPost.doc), /Check the spokes/)
  assert.match(protectedPost.robots, /noindex/)
  assert.deepEqual(structuredData(protectedPost.doc), [])
  assert.ok(!descendants(protectedPost.doc, 'meta').some(node => attr(node, 'property')?.startsWith('og:')))
  const protectedRepair = await read(repairPath, siteCookie)
  assert.match(text(protectedRepair.doc), /Replace worn brake pads/)
  assert.match(protectedRepair.robots, /noindex/)
  assert.deepEqual(structuredData(protectedRepair.doc), [])
  const feed = await app.request('/site/journal/feed.xml', {headers: {Cookie: siteCookie}})
  assert.equal(feed.status, 200)
  assert.match(feed.headers.get('x-robots-tag'), /noindex/)
 } finally { await app.mf.dispose() }
})

test('search settings enforce native roles and canonical origin through the installed route', async () => {
 assert.equal((await f.request('/app/search')).status, 303)
 const latest = (await dashboard()).draft.id
 assert.equal((await save(latest, {}, owner, {Origin: 'https://foreign.example'})).status, 403)
 let delivered
 const auth = createOperatorAuth({db: f.db, config: {...settings, origin, local: true}, clientIp: () => '127.0.0.1', mailSender: {send: async mail => {delivered = mail; return {status: 'accepted', provider: 'test-network-edge', providerMessageId: null}}}})
 await auth.invite(new Request(origin + '/auth/invite', {method: 'POST', headers: {Host: new URL(origin).host, Origin: origin, Cookie: owner}}), {email: 'member@example.test', displayName: 'Riverbend member', role: 'member'})
 const token = new URL(delivered.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
 const confirmed = await post('/auth/confirm', {token}, '')
 const member = confirmed.headers.get('set-cookie').split(';')[0]
 assert.equal((await f.request('/app/search', {headers: {Cookie: member}})).status, 403)
 assert.equal((await save(latest, {'home.title': 'Unauthorized'}, member)).status, 403)
 assert.equal((await dashboard()).draft.id, latest)
})


test('CMS-008: visitors search published pages, follow results, and never find unpublished edits', async () => {
 const site = structuredClone(fixture)
 site.pages.find(p => p.slug === 'services').body = 'Café furniture repairs. Local cedar restoration.'
 site.pages.find(p => p.slug === 'about').body = 'Our cedar workshop team.'
 const live = await (await post('/api/pane/prepare', {site})).json()
 assert.equal((await post('/api/pane/publish', {revision: live.id})).status, 200)
 const search = async query => {
  const response = await f.request('/site/search?q=' + encodeURIComponent(query))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return response.text()
 }
 const matches = await search(' ＣＥＤＡＲ ')
 assert.match(matches, /3 pages found/)
 assert.match(matches, /<h2><a href="\/site\/services">/)
 assert.match(matches, /<h2><a href="\/site">/)
 assert.match(matches, /<h2><a href="\/site\/about">/)
 assert.match(await search('CAFE\u0301'), /1 page found/)
 assert.match(await search('furniture   repairs'), /1 page found/)
 for (const path of [...matches.matchAll(/<h2><a href="([^"]+)"/g)].map(m => m[1])) assert.equal((await f.request(path)).status, 200)
 assert.match(await search(''), /Enter a word or phrase/)
 assert.doesNotMatch(await search(''), /aria-label="Search results"/)
 assert.match(await search('nonexistent-phrase'), /No pages found/)
 const hostile = await search('<img src=x onerror=alert(1)>')
 assert.doesNotMatch(hostile, /<img src=x/)
 assert.match(hostile, /&lt;img src=x onerror=alert\(1\)&gt;/)
 assert.doesNotMatch(matches, /pane-tracker|name="email"|name="message"/)
 const oversize = await f.request('/site/search?q=' + 'x'.repeat(201))
 assert.equal(oversize.status, 400)
 assert.match(await oversize.text(), /up to 200 characters/)
 assert.equal((await post('/site/search', {})).status, 405)
 const unpublished = structuredClone(site)
 unpublished.pages.find(p => p.slug === 'services').body = 'unpublished-secret-phrase'
 const draft = await (await post('/api/pane/prepare', {site: unpublished})).json()
 assert.match(await search('unpublished-secret-phrase'), /No pages found/)
 assert.match(await search('cedar'), /3 pages found/)
 assert.equal((await dashboard()).draft.id, draft.id, 'CMS-008: a search never changes the draft')
 assert.equal((await post('/api/pane/publish', {revision: draft.id})).status, 200)
 assert.match(await search('unpublished-secret-phrase'), /1 page found/)
 assert.equal((await post('/api/pane/rollback', {revision: live.id})).status, 200)
 assert.match(await search('unpublished-secret-phrase'), /No pages found/)
 assert.match(await search('cedar'), /3 pages found/)
 for (const p of site.pages) assert.match(await page(p.slug === 'home' ? '/site' : '/site/' + p.slug), /href="\/site\/search">Search<\/a>/)
})

test('PRIV-004: current Pane workspace, preview, live, search and not-found documents retain their security headers', async () => {
 const draft = (await dashboard()).draft
 for (const path of ['/app', '/app/sites', '/app/inquiries', '/app/moves', '/app/search', `/preview/${draft.id}/home`, ...fixture.pages.map(p => p.slug === 'home' ? '/site' : '/site/' + p.slug), '/site/search?q=cedar', '/site/unknown-page']) {
  const response = await f.request(path, {headers: {Cookie: owner}})
  assert.equal(response.status, path === '/site/unknown-page' ? 404 : 200, path)
  assert.match(response.headers.get('content-type'), /text\/html/, path)
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path)
  assert.equal(response.headers.get('x-frame-options'), 'DENY', path)
  assert.equal(response.headers.get('referrer-policy'), 'same-origin', path)
  assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()', path)
  const csp = response.headers.get('content-security-policy')
  const challenge=path==='/site/contact'?' https://challenges.cloudflare.com':''
  for (const directive of ["default-src 'none'", "script-src 'self'"+challenge, "connect-src 'self'"+challenge, "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'",...(challenge?['frame-src https://challenges.cloudflare.com']:[])]) assert.ok(csp.split(';').map(s => s.trim()).includes(directive), path + ': ' + directive)
  assert.deepEqual(csp.match(/https?:\/\/[^ ;]+/g)??[],challenge?Array(3).fill('https://challenges.cloudflare.com'):[],path+': only the mandatory contact verifier may add an external host')
  assert.doesNotMatch(csp, /unsafe-|\*/, path + ': no unsafe or wildcard sources')
 }
})

test('shared entry documents deny device permissions while native authentication and origin refusals remain intact', async () => {
 const entry = await runtime()
 const secure = async (path, cookie = '') => {
  const response = await entry.request(path, {headers: {Cookie: cookie}})
  assert.match(response.headers.get('content-type'), /text\/html/, path)
  assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()', path)
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path)
  assert.ok(response.headers.get('referrer-policy'), path)
  const csp = response.headers.get('content-security-policy')
  assert.match(csp, /frame-ancestors 'none'/, path)
  assert.doesNotMatch(csp, /https?:|unsafe-|\*/, path)
  return response
 }
 try {
  assert.equal((await secure('/')).status, 200)
  assert.equal((await secure('/signin')).status, 200)
  assert.equal((await secure('/auth/confirm?token=synthetic-pane-1')).status, 400)
  const refused = await entry.request('/setup')
  assert.equal(refused.status, 303)
  assert.equal(refused.headers.get('location'), '/signin?returnTo=%2Fsetup')
  assert.equal((await entry.request('https://foreign.example/')).status, 404)
  assert.equal((await entry.request('/api/pane')).status, 401)
  const bootstrap = await entry.request('/auth/bootstrap', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify({token: settings.SETUP_TOKEN, displayName: 'Security proof owner'})})
  const cookie = bootstrap.headers.get('set-cookie').split(';')[0]
  assert.equal((await secure('/')).status, 200)
  assert.equal((await secure('/signin')).status, 200)
  assert.equal((await secure('/setup', cookie)).status, 200)
  assert.equal((await entry.request('/setup', {method: 'HEAD', headers: {Cookie: cookie}})).headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()')
  assert.equal((await entry.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: 'https://foreign.example', 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})).status, 403)
  assert.equal((await secure('/setup', cookie)).status, 200, 'Foreign-origin POST did not complete setup')
  assert.equal((await entry.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})).status, 303)
  assert.equal((await entry.request('/app', {headers: {Cookie: cookie}})).status, 200, 'The header wrapper preserves native sign-in and setup')
 } finally { await entry.mf.dispose() }
})

test('only an approved page embed widens its frame policy and workspace previews stay inert', async () => {
 const initial = (await dashboard()).live.id
 const site = structuredClone(fixture)
 site.pages[0].embed = {title: 'Visit our workshop', url: 'https://www.youtube-nocookie.com/embed/synthetic-pane-1'}
 const prepared = await (await post('/api/pane/prepare', {site})).json()
 assert.doesNotMatch((await f.request('/site')).headers.get('content-security-policy'), /youtube/)
 for (const path of ['/app', `/preview/${prepared.id}/home`]) {
  const response = await f.request(path, {headers: {Cookie: owner}})
  assert.doesNotMatch(response.headers.get('content-security-policy'), /youtube|frame-src/)
  assert.doesNotMatch(await response.text(), /<iframe|data-embed /)
 }
 assert.equal((await post('/api/pane/publish', {revision: prepared.id})).status, 200)
 const response = await f.request('/site')
 const csp = response.headers.get('content-security-policy')
 assert.ok(csp.split(';').map(value => value.trim()).includes('frame-src https://www.youtube-nocookie.com'))
 assert.doesNotMatch(csp, /frame-src https:;|\*|unsafe-/)
 assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()')
 const html = await response.text()
 assert.match(html, /data-url="https:\/\/www.youtube-nocookie.com\/embed\/synthetic-pane-1"/)
 assert.doesNotMatch(html, /<iframe/)
 assert.match(html, /Allow external content/)
 assert.doesNotMatch((await f.request('/site/about')).headers.get('content-security-policy'), /youtube|frame-src/)
 const gpc = await f.request('/site', {headers: {'Sec-GPC': '1'}})
 assert.match(await gpc.text(), /data-gpc="1"/)
 for (const url of [origin + '/api/pane', 'http://www.youtube-nocookie.com/embed/a', 'https://evil.example/embed/a', 'https://user@www.youtube-nocookie.com/embed/a']) {
  const invalid = structuredClone(site); invalid.pages[0].embed.url = url
  assert.equal((await post('/api/pane/prepare', {site: invalid})).status, 400)
 }
 const removed = await f.request('/app/prepare', {method: 'POST', headers: {Cookie: owner, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({base: prepared.id, slug: 'home', 'page.home.embed.url': ''})})
 assert.equal(removed.status, 303)
 const draft = (await dashboard()).draft
 assert.equal(draft.site.pages[0].embed, undefined)
 assert.equal((await post('/api/pane/publish', {revision: draft.id})).status, 200)
 assert.doesNotMatch((await f.request('/site')).headers.get('content-security-policy'), /youtube|frame-src/)
 assert.equal((await post('/api/pane/rollback', {revision: prepared.id})).status, 200)
 assert.match((await f.request('/site')).headers.get('content-security-policy'), /frame-src https:\/\/www.youtube-nocookie.com/)
 await post('/api/pane/rollback', {revision: initial})
})

test('published URL changes offer explicit redirects and each revision owns its exact status and target map', async () => {
 const initial = {...structuredClone(fixture), pages: fixture.pages.map(page => ({...page, id: page.slug}))}
 const before = await (await post('/api/pane/prepare', {site: initial})).json()
 await post('/api/pane/publish', {revision: before.id})
 const site = structuredClone(initial)
 site.pages.find(page => page.id === 'about').slug = 'our-story'
 site.pages.find(page => page.id === 'hours').deleted = true
 let draft = await (await post('/api/pane/prepare', {site})).json()
 assert.deepEqual(draft.site.redirectOffers.map(row => [row.from, row.reason]).sort(), [['/site/about', 'renamed'], ['/site/hours', 'deleted']])
 const fields = {base: draft.id, 'redirects.csv': 'from,to,status\n/site/temporary,/site/contact,302'}
 for (const offer of draft.site.redirectOffers) {
  const prefix = 'redirect.offer.' + encodeURIComponent(offer.from)
  fields[prefix + '.accept'] = 'yes'; fields[prefix + '.status'] = '301'; fields[prefix + '.to'] = offer.reason === 'deleted' ? '/site/contact' : offer.to
 }
 const accepted = await f.request('/app/autosave', {method: 'POST', headers: {Cookie: owner, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(fields)})
 assert.equal(accepted.status, 200, await accepted.clone().text()); draft = await accepted.json()
 assert.equal((await f.request('/site/about')).status, 200, 'Draft redirects do not change a published route')
 await post('/api/pane/publish', {revision: draft.id})
 for (const [from,to,status] of [['/site/about','/site/our-story',301], ['/site/hours','/site/contact',301], ['/site/temporary','/site/contact',302]]) {
  for (const method of ['GET','HEAD']) {const response = await f.request(from + '?source=old-link', {method}); assert.equal(response.status,status); assert.equal(response.headers.get('location'),to)}
 }
 for (const redirects of [[{from:'/site/contact',to:'/site',status:301}], [{from:'/site/a',to:'/site/b',status:301},{from:'/site/b',to:'/site/a',status:302}], [{from:'/site/old',to:'//elsewhere.invalid',status:302}], [{from:'/site/old',to:'javascript:alert(1)',status:301}]]) assert.equal((await post('/api/pane/prepare',{site:{...draft.site,redirects}})).status,400)
 const prior=(await dashboard()).draft
 const bad=await f.request('/app/autosave',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:prior.id,'redirects.import':'from,to,status\n/site/valid,/site/contact,301\n/site/invalid,/site/services,999'})})
 assert.equal(bad.status,400)
 assert.equal((await dashboard()).draft.id,prior.id,'A malformed CSV never saves a partial map')
 await post('/api/pane/rollback', {revision: before.id})
 assert.equal((await f.request('/site/about')).status, 200)
 assert.equal((await f.request('/site/temporary')).status, 404)
})

test('native page references follow renamed URLs and report a deleted destination before publication',async()=>{
 const site={name:'Riverbend Bakery',description:'Fresh bread and cakes.',pages:[{id:'synthetic-pane-home',slug:'home',title:'Welcome',body:'Our local bakery.',links:[{label:'Our cakes',url:'page:synthetic-pane-cakes'}]},{id:'synthetic-pane-cakes',slug:'cakes',title:'Celebration cakes',body:'Made for your occasion.'}]}
 let response=await post('/api/pane/prepare',{site});assert.equal(response.status,200,await response.clone().text());let draft=await response.json();await post('/api/pane/publish',{revision:draft.id});assert.match(await page('/site'),/href="\/site\/cakes">Our cakes/)
 const renamed=structuredClone(draft.site);renamed.pages[1].slug='celebrations'
 response=await post('/api/pane/prepare',{site:renamed,base:draft.id});assert.equal(response.status,200,await response.clone().text());draft=await response.json();assert.equal((await post('/api/pane/publish',{revision:draft.id})).status,200);assert.match(await page('/site'),/href="\/site\/celebrations">Our cakes/,'A reference resolves the new URL without a redirect hop')
 const removed=structuredClone(draft.site);removed.pages[1].deleted=true
 response=await post('/api/pane/prepare',{site:removed,base:draft.id});assert.equal(response.status,200,await response.clone().text());const checks=await page('/app/search');assert.match(checks,/Broken internal page reference/);assert.match(checks,/href="\/app\?page=home"/,'The finding links to the native link editor');assert.match(await page('/site'),/href="\/site\/celebrations">Our cakes/,'A deletion draft cannot change the approved site')
})

async function aiWorkspace(respond) {
 const hosted='https://pane.example.test',mail=[],requests=[],outbounds=[]
 let observeEdge,failProvider=false,edgeError
 const app=await runtime({bindings:{AUTH_ORIGIN:hosted,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-5',AI_ENABLED:'true',AI_API_KEY:'synthetic-pane-4',AI_MODEL:'gpt-4.1-mini'},observeOutbound:request=>{outbounds.push({origin:new URL(request.url).origin,path:new URL(request.url).pathname,method:request.method})},outboundService:async request=>{
  if(new URL(request.url).hostname==='api.sendgrid.com'){mail.push(await request.json());return new Response(null,{status:202})}
  assert.equal(new URL(request.url).origin,'https://api.openai.com')
  const input=await request.json(),content=input.messages.find(message=>message.role==='user').content
  const context=JSON.parse(content.find(part=>part.type==='text').text)
  const logged=await app.request(hosted+'/api/pane/activity',{headers:{Cookie:cookie}})
  assert.equal(logged.status,200)
  const click=(await logged.json()).filter(event=>event.action==='ai.request').at(-1),details=JSON.parse(click.details)
  assert.equal(click.actor,expectedActor);assert.equal(details.operation,context.mode)
  assert.equal(details.provider,'OpenAI');assert.equal(details.model,input.model)
  assert.equal(click.subject,'proposal:'+details.request);assert.ok(details.sourceRevision)
  assert.deepEqual(details.images,context.images.map(image=>image.target),'The generation click names the exact inputs before the provider receives them')
  assert.ok(!JSON.stringify(click).includes(context.page.body),'The generation audit contains no page content')
  requests.push(context)
  if(observeEdge)try{await observeEdge(input,click)}catch(error){edgeError=error;throw error}
  if(failProvider)return new Response('synthetic-pane-raw-provider-error',{status:502})
  const suggestions=await respond(context,content)
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(context.mode==='translate'?{translations:Object.fromEntries(suggestions.map(item=>[item.target,item.after]))}:{suggestions})}}],usage:{prompt_tokens:70,completion_tokens:40,total_tokens:110}})
 }})
 let cookie,expectedActor='Synthetic owner'
 const call=async(path,body,session=cookie,headers={})=>{const response=await app.request(hosted+path,{method:'POST',headers:{Cookie:session??'',Origin:hosted,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});if(edgeError)throw edgeError;return response}
 const get=(path,session=cookie)=>app.request(hosted+path,{headers:{Cookie:session??''}})
 const state=async()=>{const response=await get('/api/pane');assert.equal(response.status,200);return response.json()}
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 try{
  const signedIn=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Synthetic owner'},'')
  assert.equal(signedIn.status,303)
  cookie=signedIn.headers.get('set-cookie').split(';')[0]
  const setup=await app.request(hosted+'/setup',{method:'POST',headers:{Cookie:cookie,Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  assert.equal(setup.status,303)
 }catch(error){await app.mf.dispose();throw error}
 const propose=async(base,mode,fields={})=>ok(await call('/api/pane/ai/propose',{base,slug:'home',mode,consent:true,...fields}))
 const decide=async(proposal,accept)=>ok(await call('/api/pane/ai/decide',{id:proposal.id,base:proposal.base,decisions:proposal.suggestions.map((suggestion,index)=>({id:suggestion.id,accept:accept(suggestion,index)}))}))
 return {app,call,get,state,ok,propose,decide,requests,outbounds,observe(fn){observeEdge=fn},failProvider(value){failProvider=value},expectActor(name){expectedActor=name},async person(roles,name,email){
  const invitation=await ok(await call('/api/pane/roles/invite',{email,displayName:name,roles}))
  const text=mail.at(-1).content.find(part=>part.type==='text/plain').value
  const token=new URL(text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')
  const confirmed=await call('/auth/confirm',{token},'');assert.equal(confirmed.status,303,await confirmed.clone().text())
  return {...invitation,cookie:confirmed.headers.get('set-cookie').split(';')[0]}
 },async admin(){
  assert.equal((await call('/auth/invite',{email:'synthetic-pane-6@example.test',displayName:'Synthetic administrator',role:'admin'})).status,202)
  const text=mail.at(-1).content.find(part=>part.type==='text/plain').value
  const token=new URL(text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')
  const confirmed=await call('/auth/confirm',{token},'');assert.equal(confirmed.status,303)
  return confirmed.headers.get('set-cookie').split(';')[0]
 }}
}

test('Pane AI search decisions require the native owner, preserve rejected edits and publish approved native links',async()=>{
 const proposedTitle='Careful repairs for everyday furniture',proposedDescription='Visit our independent furniture workshop.',rejectedHeading='Unapproved workshop heading',linkLabel='Meet our workshop team'
 const workspace=await aiWorkspace(context=>[
  {kind:'search-title',label:'Improve search title',target:'title',after:proposedTitle},
  {kind:'search-description',label:'Describe the workshop',target:'description',after:proposedDescription},
  {kind:'heading',label:'Clarify the heading',target:'title',after:rejectedHeading},
  {kind:'link',label:'Connect the studio page',target:context.destinations.find(page=>page.title===fixture.pages[1].title).id,after:linkLabel},
  {kind:'finding',label:'Review structured data',target:'structured-data',after:'Consider reviewing the business information.'},
 ])
 const {app,call,get,state,ok,propose,decide,requests}=workspace
 try{
  const source=structuredClone(fixture);source.pages=source.pages.map(page=>({...page,id:page.slug}));source.pages.find(page=>page.slug==='home').links=[{label:fixture.pages[1].title,url:'page:about'}];source.pages.find(page=>page.slug==='about').title='Private unrelated title';source.pages.find(page=>page.slug==='about').body='Private unrelated material that must never reach the model.'
  const shared={id:'synthetic-pane-shared',name:'Workshop introduction',section:{id:'shared-intro',kind:'text',blocks:[{id:'shared-text',kind:'text',text:source.pages.find(page=>page.slug==='home').body,column:1,span:12,row:1}]}}
  source.components=[shared];source.pages.find(page=>page.slug==='home').sections=[{...structuredClone(shared.section),id:'home-intro',component:shared.id}]
  const publishedBase=await ok(await call('/api/pane/prepare',{site:source}))
  await ok(await call('/api/pane/publish',{revision:publishedBase.id}))
  const renamed=structuredClone(publishedBase.site);renamed.pages.find(page=>page.id==='about').slug='our-studio'
  const initial=await ok(await call('/api/pane/prepare',{base:publishedBase.id,site:renamed}))
  assert.ok(initial.site.redirectOffers.some(offer=>offer.from==='/site/about'))
  const originalHtml=await(await get('/site','')).text(),proposal=await propose(initial.id,'search')
  assert.equal(proposal.base,initial.id);assert.equal(proposal.slug,'home');assert.equal(proposal.mode,'search')
  assert.equal(proposal.suggestions.length,5)
  assert.ok(!JSON.stringify(requests).includes('Private unrelated'),'Only selected-page material crosses the provider edge')
  assert.equal((await state()).draft.id,initial.id,'Generating suggestions does not save a draft')
  const decisionBody={id:proposal.id,base:proposal.base,decisions:proposal.suggestions.map(s=>({id:s.id,accept:s.kind.startsWith('search-')}))}
  const administrator=await workspace.admin()
  for(const [session,headers,status] of [['',{},401],[administrator,{},403],[undefined,{Origin:'https://foreign.example'},403]]){
   for(const [path,body] of [['/api/pane/ai/propose',{base:initial.id,slug:'home',mode:'search',consent:true}],['/api/pane/ai/decide',decisionBody],['/api/pane/ai/undo',{id:proposal.id,base:initial.id}]]){
    assert.equal((await call(path,body,session,headers)).status,status,path)
   }
  }
  assert.equal(requests.length,1,'Refused requests do not send page data to the model')
  assert.equal((await call('/api/pane/ai/propose',{base:initial.id,slug:'home',mode:'search',consent:false})).status,400)
  assert.equal((await call('/api/pane/ai/decide',{...decisionBody,decisions:decisionBody.decisions.slice(1)})).status,400,'Every suggestion needs an explicit decision')
  const finding=proposal.suggestions.find(s=>s.kind==='finding')
  assert.equal((await call('/api/pane/ai/decide',{...decisionBody,decisions:decisionBody.decisions.map(row=>row.id===finding.id?{...row,accept:true}:row)})).status,400,'Findings cannot be applied as content')
  const applied=await ok(await call('/api/pane/ai/decide',decisionBody)),accepted=(await state()).draft
  assert.equal(applied.revision.id,accepted.id)
  const expected=structuredClone(initial.site);expected.pages.find(page=>page.slug==='home').search={...(expected.pages.find(page=>page.slug==='home').search??{}),title:proposedTitle,description:proposedDescription}
  assert.deepEqual(accepted.site,expected,'Rejected headings, links and findings never enter the draft')
  assert.equal(await(await get('/site','')).text(),originalHtml,'Accepting suggestions does not publish')
  assert.ok((await call('/api/pane/ai/decide',decisionBody)).status>=400,'A consumed proposal cannot be applied again')
  const undo=await ok(await call('/api/pane/ai/undo',{id:proposal.id,base:accepted.id}))
  assert.equal((await state()).draft.id,undo.revision.id);assert.deepEqual((await state()).draft.site,initial.site)
  const redo=await ok(await call('/api/pane/ai/undo',{id:proposal.id,base:undo.revision.id}))
  assert.equal((await state()).draft.id,redo.revision.id);assert.deepEqual((await state()).draft.site,accepted.site)
  await ok(await call('/api/pane/publish',{revision:redo.revision.id}))
  const published=await(await get('/site','')).text()
  assert.ok(published.includes('<title>'+proposedTitle+'</title>'));assert.ok(published.includes('name="description" content="'+proposedDescription+'"'))
  assert.ok(!published.includes(rejectedHeading));assert.ok(!published.includes(linkLabel))
  const links=await propose(redo.revision.id,'search'),linked=await decide(links,s=>['link','heading'].includes(s.kind)),draft=(await state()).draft
  const home=draft.site.pages.find(page=>page.slug==='home'),destination=draft.site.pages.find(page=>page.id==='about')
  assert.equal(home.title,rejectedHeading,'An explicitly accepted heading changes only its named page')
  assert.ok(home.links.some(link=>link.label===linkLabel&&link.url==='page:'+(destination.id??destination.slug)))
  assert.ok(!(await(await get('/site','')).text()).includes(linkLabel))
  await ok(await call('/api/pane/publish',{revision:linked.revision.id}))
  assert.match(await(await get('/site','')).text(),/href="\/site\/our-studio">Meet our workshop team/)
  assert.equal((await get('/site/our-studio','')).status,200)
  const activity=await (await get('/api/pane/activity')).json()
  for(const action of ['ai.request','ai.propose','ai.decide','ai.undo','ai.redo'])assert.ok(activity.some(event=>event.action===action),'The owner can trace '+action)
  for(const event of activity.filter(event=>event.action.startsWith('ai.')))assert.ok(!JSON.stringify(event).includes(proposedDescription),'Activity contains metadata only')
  const privacy=await ok(await call('/api/pane/policies/generate',{base:draft.id}))
  assert.ok(privacy.site.pages.find(page=>page.policyStarter==='privacy').body.includes('OpenAI'))
 }finally{await app.mf.dispose()}
})

test('Pane AI writing modes change selected text only and fence both saved and in-flight stale revisions',async()=>{
 let hold=false,entered,release
 const waiting=new Promise(resolve=>{entered=resolve})
 const workspace=await aiWorkspace(async context=>{
  if(hold){entered();await new Promise(resolve=>{release=resolve})}
  return [{kind:'text',label:'Revise the selection',target:'selection',after:{rewrite:'We repair furniture with care.',shorten:'Careful furniture repairs.',tone:'Bring your favorite furniture to our workshop.'}[context.mode]}]
 })
 const {app,call,get,state,ok,propose,decide,requests}=workspace
 try{
  const initial=await ok(await call('/api/pane/prepare',{site:fixture}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  const live=await(await get('/site','')).text();let base=initial.id,selection='We repair well-loved furniture and build practical pieces for everyday life.'
  const acceptedStates=[]
  for(const mode of ['rewrite','shorten','tone','rewrite','shorten']){
   const before=(await state()).draft;acceptedStates.push(before.site);const proposal=await propose(base,mode,{selection,...(mode==='tone'?{tone:'Warm and welcoming'}:{})})
   assert.equal(proposal.suggestions.length,1);assert.equal(proposal.suggestions[0].before,selection)
   assert.equal((await state()).draft.id,base)
   if(mode==='rewrite'){
    await decide(proposal,()=>false);assert.deepEqual((await state()).draft.site,before.site)
   }
   const acceptedProposal=mode==='rewrite'?await propose(base,mode,{selection}):proposal
   const applied=await decide(acceptedProposal,()=>true),after=(await state()).draft
   const expected=structuredClone(before.site);expected.pages.find(page=>page.slug==='home').body=expected.pages.find(page=>page.slug==='home').body.replace(selection,acceptedProposal.suggestions[0].after)
   assert.deepEqual(after.site,expected,'Unselected content survives each writing mode')
   assert.equal(await(await get('/site','')).text(),live)
   base=applied.revision.id;selection=acceptedProposal.suggestions[0].after
  }
  const acceptedFinal=(await state()).draft.site
  for(let index=4;index>=0;index--){
   const history=await (await get('/api/pane/ai/history')).json()
   const undone=await ok(await call('/api/pane/ai/undo',{id:history.undo.id,base:history.base,direction:'undo'}))
   assert.deepEqual(undone.revision.site,acceptedStates[index]);base=undone.revision.id
  }
  assert.equal((await (await get('/api/pane/ai/history')).json()).undo,null)
  for(let index=0;index<5;index++){
   const history=await (await get('/api/pane/ai/history')).json()
   const redone=await ok(await call('/api/pane/ai/undo',{id:history.redo.id,base:history.base,direction:'redo'}))
   base=redone.revision.id
  }
  assert.deepEqual((await state()).draft.site,acceptedFinal,'Five durable redo steps restore the accepted draft')
  assert.equal(requests.find(context=>context.mode==='tone').tone,'Warm and welcoming')
  const savedProposal=await propose(base,'rewrite',{selection}),changed=structuredClone((await state()).draft.site)
  changed.pages.find(page=>page.slug==='about').body='A newer owner edit in the studio page.'
  const newer=await ok(await call('/api/pane/prepare',{base,site:changed}))
  assert.equal((await call('/api/pane/ai/decide',{id:savedProposal.id,base,decisions:savedProposal.suggestions.map(s=>({id:s.id,accept:true}))})).status,409)
  assert.equal((await call('/api/pane/ai/propose',{base,slug:'home',mode:'rewrite',selection,consent:true})).status,409)
  assert.deepEqual((await state()).draft.site,newer.site)
  hold=true
  const pending=call('/api/pane/ai/propose',{base:newer.id,slug:'home',mode:'shorten',selection,consent:true})
  try{
   await waiting
   const latestSite=structuredClone(newer.site);latestSite.pages.find(page=>page.slug==='about').body='An owner edit while the model is still responding.'
   const latest=await ok(await call('/api/pane/prepare',{base:newer.id,site:latestSite}))
   release();assert.equal((await pending).status,409)
   assert.equal((await state()).draft.id,latest.id);assert.deepEqual((await state()).draft.site,latest.site)
  }finally{release?.();await pending}
  assert.equal(await(await get('/site','')).text(),live)
  hold=false
  const imported=structuredClone(fixture),importedHome=imported.pages.find(page=>page.slug==='home')
  importedHome.importedHtml='<p>We repair <strong>well-loved furniture</strong> with care.</p><p>Visit <a href="/site/about">our studio</a>.</p>'
  importedHome.body='We repair well-loved furniture with care. Visit our studio.'
  const importedBase=await ok(await call('/api/pane/prepare',{site:imported}))
  const importedProposal=await propose(importedBase.id,'rewrite',{selection:'We repair well-loved furniture with care.'})
  await decide(importedProposal,()=>true)
  const importedDraft=(await state()).draft.site.pages.find(page=>page.slug==='home')
  assert.ok(importedDraft.importedHtml.includes('<strong>'))
  assert.ok(importedDraft.importedHtml.includes('<a href="/site/about">our studio</a>'))
  assert.ok(importedDraft.body.startsWith(importedProposal.suggestions[0].after))
 }finally{release?.();await app.mf.dispose()}
})

test('Pane AI reviews five real page images individually and creates a hidden translated draft without changing its source',async()=>{
 const png=await readFile('public/brand/icon-192.png'),src='data:image/png;base64,'+png.toString('base64')
 const workspace=await aiWorkspace((context,content)=>{
  if(context.mode==='alt'){
   assert.equal(context.images.length,5)
   assert.deepEqual(content.filter(part=>part.type==='image_url').map(part=>part.image_url.url),Array(5).fill(src),'The model receives the saved raster bytes')
   return context.images.map((image,index)=>({kind:'alt',label:'Describe image '+(index+1),target:image.target,after:'A bakery emblem in image '+(index+1)+'.'}))
  }
  assert.equal(context.mode,'translate');assert.ok(['Spanish','French'].includes(context.language))
  assert.ok(context.texts.some(entry=>entry.target==='title'))
  return context.texts.map((entry,index)=>({kind:'translation',label:'Translate page text',target:entry.target,after:entry.text?(context.language==='Spanish'?'Texto de la panadería ':'Texte de la boulangerie ')+(index+1)+'.':''}))
 })
 const {app,call,get,state,ok,propose,decide}=workspace
 try{
  const site=structuredClone(fixture),home=site.pages.find(page=>page.slug==='home')
  home.body='Fresh bread and cakes.'
  home.sections=[{id:'synthetic-pane-10',kind:'text',blocks:[{id:'synthetic-pane-11',kind:'text',text:home.body,column:1,span:12,row:1},...Array.from({length:6},(_,index)=>({id:'synthetic-pane-'+(12+index),kind:'image',text:'Existing bakery description '+(index+1)+'.',image:{src,width:png.readUInt32BE(16),height:png.readUInt32BE(20),decorative:false,alt:'Existing bakery description '+(index+1)+'.'},column:1,span:12,row:index+2}))]}]
  home.body=home.sections.flatMap(section=>section.blocks.map(block=>block.text).filter(Boolean)).join('\n\n')
  const initial=await ok(await call('/api/pane/prepare',{site}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  assert.equal((await call('/api/pane/ai/propose',{base:initial.id,slug:'home',mode:'alt',consent:true,images:['block:unselected-image']})).status,400)
  assert.equal(workspace.requests.length,0,'An unselected image identifier never starts a model request')
  const live=await(await get('/site','')).text(),proposal=await propose(initial.id,'alt',{images:Array.from({length:5},(_,index)=>'block:synthetic-pane-'+(12+index))})
  assert.equal(proposal.suggestions.length,5)
  const applied=await decide(proposal,(_,index)=>index%2===0),draft=(await state()).draft
  const expected=structuredClone(initial.site),images=expected.pages.find(page=>page.slug==='home').sections[0].blocks.filter(block=>block.kind==='image')
  for(const index of [0,2,4])images[index].text=images[index].image.alt='A bakery emblem in image '+(index+1)+'.'
  expected.pages.find(page=>page.slug==='home').body=expected.pages.find(page=>page.slug==='home').sections.flatMap(section=>section.blocks.map(block=>block.text).filter(Boolean)).join('\n\n')
  assert.deepEqual(draft.site,expected,'Rejected images and the sixth image retain their existing descriptions')
  assert.equal(await(await get('/site','')).text(),live)
  await ok(await call('/api/pane/publish',{revision:applied.revision.id}))
  const published=await(await get('/site','')).text()
  for(const index of [0,2,4])assert.ok(published.includes('alt="A bakery emblem in image '+(index+1)+'."'))
  for(const index of [1,3,5])assert.ok(published.includes('alt="Existing bakery description '+(index+1)+'."'))
  const rejected=await propose(draft.id,'translate',{language:'Spanish'})
  assert.equal(rejected.suggestions.length,1);assert.equal(rejected.suggestions[0].kind,'translation')
  await decide(rejected,()=>false);assert.deepEqual((await state()).draft.site,draft.site)
  const translated=await propose(draft.id,'translate',{language:'Spanish'}),translation=await decide(translated,()=>true),latest=(await state()).draft
  assert.equal(latest.site.pages.length,draft.site.pages.length+1)
  for(const page of draft.site.pages)assert.deepEqual(latest.site.pages.find(candidate=>candidate.slug===page.slug),page)
  const spanish=latest.site.pages.find(page=>!draft.site.pages.some(source=>source.slug===page.slug))
  assert.equal(spanish.hidden,true);assert.ok(spanish.title.includes('Texto de la panadería'));assert.ok(spanish.body.includes('Texto de la panadería'))
  assert.equal((await get('/site/'+spanish.slug,'')).status,404,'Translated content stays private until publication')
  assert.equal(await(await get('/site','')).text(),published)
  await ok(await call('/api/pane/publish',{revision:translation.revision.id}))
  assert.ok((await(await get('/site/'+spanish.slug,'')).text()).includes('Texto de la panadería'))
  assert.ok(!(await(await get('/sitemap.xml','')).text()).includes('/site/'+spanish.slug))
  assert.equal(await(await get('/site','')).text(),published,'Publishing the translated page preserves the original page')
  const frenchProposal=await propose(latest.id,'translate',{language:'French'});await decide(frenchProposal,()=>true)
  const french=(await state()).draft.site.pages.find(page=>page.title.startsWith('Texte de la boulangerie'))
  assert.ok(french&&french.hidden&&french.slug!==spanish.slug,'Another requested language has its own private page')
  assert.deepEqual((await state()).draft.site.pages.find(page=>page.slug==='home'),latest.site.pages.find(page=>page.slug==='home'))
 }finally{await app.mf.dispose()}
})


test('native page writers initiate private assistance within their current grant and retain actor-owned decisions',async()=>{
 const workspace=await aiWorkspace(context=>{
  if(context.mode==='search')return [
   {kind:'search-title',label:'Search title',target:'title',after:'Workshop search title'},
   {kind:'search-description',label:'Description',target:'description',after:'Workshop search description'},
   {kind:'heading',label:'Heading',target:'title',after:'Workshop heading'},
   {kind:'finding',label:'Finding',target:'structured-data',after:'Review business facts'},
  ]
  if(context.mode==='alt')return context.images.map((image,index)=>({kind:'alt',label:'Image '+index,target:image.target,after:'Synthetic workshop image '+index}))
  if(context.mode==='translate')return context.texts.map((entry,index)=>({kind:'translation',target:entry.target,after:entry.text?'Texto del taller '+index:''}))
  return [{kind:'text',label:'Revise the selection',target:'selection',after:context.mode==='shorten'?'Furniture care.':context.mode==='tone'?'Bring your furniture to our friendly workshop.':'We repair furniture carefully.'}]
 })
 const {app,call,get,state,ok,requests}=workspace
 try{
  const initial=await ok(await call('/api/pane/prepare',{site:fixture}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  const ownerProposal=await workspace.propose(initial.id,'search')
  const editor=await workspace.person(['editor'],'Synthetic editor','synthetic-pane-editor@example.test')
  const colleague=await workspace.person(['editor'],'Synthetic colleague','synthetic-pane-colleague@example.test')
  const author=await workspace.person(['author'],'Synthetic author','synthetic-pane-author@example.test')
  const reader=await workspace.person(['inbox','reporting','comment-moderator'],'Synthetic reader','synthetic-pane-reader@example.test')
  const decisions=proposal=>({id:proposal.id,base:proposal.base,decisions:proposal.suggestions.map(item=>({id:item.id,accept:true}))})
  const writing={base:initial.id,slug:'home',mode:'rewrite',selection:initial.site.pages.find(page=>page.slug==='home').body.split(/\n\s*\n/)[0],consent:true}
  for(const person of [author,reader]){
   for(const [path,input] of [['propose',writing],['decide',decisions(ownerProposal)],['undo',{id:ownerProposal.id,base:initial.id}]])assert.equal((await call('/api/pane/ai/'+path,input,person.cookie)).status,403)
   assert.equal((await get('/api/pane/ai/history',person.cookie)).status,403)
   assert.ok(!(await (await get('/app',person.cookie)).text()).includes('data-ai-assist'))
  }
  assert.equal((await call('/api/pane/posts/save',{base:initial.id,content:{slug:'story',title:'Story',body:'Synthetic story'}},reader.cookie)).status,403)
  const scoped=await ok(await call('/api/pane/tokens/create',{name:'Synthetic writer token',scopes:['draft:write','pages:read'],days:1}))
  for(const path of ['propose','decide','undo'])assert.equal((await call('/api/pane/ai/'+path,writing,'',{Authorization:'Bearer '+scoped.token})).status,403)
  assert.equal((await get('/api/pane/ai/history','')).status,401)
  assert.equal((await call('/api/pane/ai/propose',{...writing,mode:'search'},editor.cookie)).status,403)
  assert.equal((await call('/api/pane/ai/decide',{...decisions(ownerProposal),mode:'rewrite'},editor.cookie)).status,403,'Claimed mode cannot confer ownership or search authority')
  assert.equal((await call('/api/pane/ai/propose',writing,editor.cookie,{Origin:'https://foreign.example'})).status,403)
  assert.equal((await call('/api/pane/ai/propose',{...writing,consent:false},editor.cookie)).status,400)
  assert.equal(requests.length,1,'Refusals never send content to OpenAI')
  workspace.expectActor('Synthetic editor')
  const before=(await state()).draft
  const proposal=await ok(await call('/api/pane/ai/propose',writing,editor.cookie))
  assert.equal((await state()).draft.id,before.id,'Editor generation creates no draft')
  assert.equal((await call('/api/pane/ai/decide',decisions(proposal),colleague.cookie)).status,403)
  const emptyHistory=await ok(await get('/api/pane/ai/history',colleague.cookie));assert.equal(emptyHistory.undo,null)
  const accepted=await ok(await call('/api/pane/ai/decide',decisions(proposal),editor.cookie))
  const expected=structuredClone(before.site);expected.pages.find(page=>page.slug==='home').body=expected.pages.find(page=>page.slug==='home').body.replace(writing.selection,proposal.suggestions[0].after)
  assert.deepEqual(accepted.revision.site,expected,'Editor assistance changes only selected content, never settings or other pages')
  assert.equal((await state()).live.id,initial.id)
  for(const action of ['publish','page-publish','rollback'])assert.equal((await call('/api/pane/'+action,{revision:accepted.revision.id,base:accepted.revision.id,page:'home'},editor.cookie)).status,403)
  const history=await ok(await get('/api/pane/ai/history',editor.cookie));assert.equal(history.undo.id,proposal.id)
  const undone=await ok(await call('/api/pane/ai/undo',{id:proposal.id,base:accepted.revision.id},editor.cookie));assert.deepEqual(undone.revision.site,before.site)
  const redone=await ok(await call('/api/pane/ai/undo',{id:proposal.id,base:undone.revision.id},editor.cookie));assert.deepEqual(redone.revision.site,expected)
  const next={...writing,base:redone.revision.id,selection:proposal.suggestions[0].after,mode:'tone',tone:'Friendly'}
  const pending=await ok(await call('/api/pane/ai/propose',next,editor.cookie)),requestCount=requests.length
  await ok(await call('/api/pane/roles/set',{operatorId:editor.operatorId,roles:['reporting']}))
  for(const [path,input] of [['propose',next],['decide',decisions(pending)],['undo',{id:proposal.id,base:redone.revision.id}]])assert.equal((await call('/api/pane/ai/'+path,input,editor.cookie)).status,403,'Revocation applies on the next '+path+' request')
  assert.equal((await get('/api/pane/ai/history',editor.cookie)).status,403)
  assert.equal(requests.length,requestCount);assert.equal((await state()).draft.id,redone.revision.id)
  await ok(await call('/api/pane/roles/set',{operatorId:editor.operatorId,roles:['editor']}))
  const rejected=await ok(await call('/api/pane/ai/decide',{...decisions(pending),decisions:pending.suggestions.map(item=>({id:item.id,accept:false}))},editor.cookie));assert.equal(rejected.accepted,0)
  const stale=await ok(await call('/api/pane/ai/propose',next,editor.cookie))
  const newer=await ok(await call('/api/pane/prepare',{base:redone.revision.id,site:redone.revision.site}))
  assert.equal((await call('/api/pane/ai/decide',decisions(stale),editor.cookie)).status,409)
  assert.equal((await state()).draft.id,newer.id)
  await ok(await call('/auth/operator/status',{operatorId:editor.operatorId,status:'inactive'}))
  assert.equal((await call('/api/pane/ai/propose',{...next,base:newer.id},editor.cookie)).status,401)
  assert.equal((await get('/api/pane/ai/history',editor.cookie)).status,401)
  assert.equal((await state()).live.id,initial.id)
  const coded=structuredClone((await state()).draft.site);coded.pages.find(page=>page.slug==='home').customCode={html:'<p>Owner code</p>'}
  const codedBase=await ok(await call('/api/pane/prepare',{site:coded})),beforeCodeRequest=requests.length
  assert.equal((await call('/api/pane/ai/propose',{base:codedBase.id,slug:'home',mode:'translate',language:'Spanish',consent:true},colleague.cookie)).status,403)
  assert.equal(requests.length,beforeCodeRequest)
  const log=await ok(await get('/api/pane/activity'))
  for(const action of ['ai.request','ai.propose','ai.decide','ai.undo','ai.redo'])assert.ok(log.some(event=>event.actor==='Synthetic editor'&&event.action===action),'Editor attribution for '+action)
 }finally{await app.mf.dispose()}
})

test('native authors write and submit only own posts and use assistance without exposing other content',async()=>{
 const workspace=await aiWorkspace(context=>context.mode==='translate'?context.texts.map((text,index)=>({kind:'translation',target:text.target,after:text.text?'Texto del taller '+index:''})):context.mode==='alt'?context.images.map((image,index)=>({kind:'alt',label:'Describe image '+index,target:image.target,after:'Synthetic post image '+index})): [{kind:'text',label:'Revise this post',target:'selection',after:context.mode==='shorten'?'Post summary.':context.mode==='tone'?'Welcome to our workshop story.':'A carefully rewritten workshop story.'}])
 const {app,call,get,state,ok,requests}=workspace
 try{
  const privatePage='synthetic-pane-unrelated-page',otherPost='synthetic-pane-other-author-post',source=structuredClone(fixture)
  source.pages.find(page=>page.slug==='about').body=privatePage
  let base=await ok(await call('/api/pane/prepare',{site:source}));await ok(await call('/api/pane/publish',{revision:base.id}))
  const live=base.id,author=await workspace.person(['author'],'Synthetic author','synthetic-pane-author-1@example.test'),other=await workspace.person(['author'],'Other author','synthetic-pane-author-2@example.test'),editor=await workspace.person(['editor'],'Synthetic editor','synthetic-pane-editor-1@example.test')
  const traces=new Map(),forbidden=[privatePage,otherPost,'synthetic-pane-4','synthetic-pane-5','synthetic-pane-raw-provider-error']
  let selected,post
  workspace.observe((payload,click)=>{
   assert.ok(selected,'An explicit author request selects its current post before transmission')
   postProvider(payload,selected.page,selected.site,selected.input,forbidden)
   const details=JSON.parse(click.details)
   traces.set(details.request,{base:selected.base,page:selected.page.slug,mode:selected.input.mode,images:selected.input.mode==='alt'?selected.input.images:[],results:{}})
   auditMetadata([click],traces,forbidden,'Synthetic author')
  })
  const authorCall=async(path,body)=>{
   const outboundBefore=workspace.outbounds.length,sequence=(await ok(await get('/api/pane/activity'))).at(-1)?.sequence??0
   if(path==='/api/pane/ai/propose'&&body.post===post?.id){
    const current=await state()
    const target=current.draft.site.posts.find(item=>item.id===body.post)
    selected={base:body.base,site:{...current.draft.site,media:target.media},page:target.content,input:body}
   }
   const response=await call(path,body,author.cookie)
   if(path.startsWith('/api/pane/ai/')){
    const events=(await ok(await get('/api/pane/activity'))).filter(event=>event.sequence>sequence&&event.action.startsWith('ai.'))
    const sent=workspace.outbounds.slice(outboundBefore)
    if(path.endsWith('/propose')&&[200,400].includes(response.status)){
     assert.deepEqual(sent,[{origin:'https://api.openai.com',path:'/v1/chat/completions',method:'POST'}],'Author generation sends exactly one model request and no other outbound action')
     assert.deepEqual(events.map(event=>event.action),['ai.request',response.status===200?'ai.propose':'ai.failed'],'Author generation audits exactly the request and sanitized outcome')
    }else{
     assert.deepEqual(sent,[],'Author decisions and history send zero outbound requests')
     const action=path.endsWith('/undo')?'ai.'+body.direction:'ai.decide'
     assert.deepEqual(events.map(event=>event.action),response.status===200?[action]:[],'Author lifecycle audits exactly its successful outcome')
     if(response.status===200){
      const result=await response.clone().json(),trace=traces.get(body.id)
      trace.results[action]=action==='ai.decide'&&!result.accepted?null:result.revision.base
      if(action==='ai.decide')trace.decisions=body.decisions
     }
    }
    auditMetadata(events,traces,forbidden,'Synthetic author')
   }
   return response
  },authorGet=path=>get(path,author.cookie)
  const read=async()=>ok(await authorGet('/api/pane/posts'))
  const write=async(input,cookie=author.cookie)=>ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,...input},cookie))
  await write({blog:'news',content:{slug:['news','private-story'].join('/'),title:'Private story',body:otherPost}},other.cookie)
  for(const blog of ['news','recipes'])for(let index=0;index<3;index++){
   const result=await write({blog,content:{slug:blog+'/story-'+index,title:blog+' story '+index,body:'We care for workshop furniture and share the story behind each carefully restored piece.'}})
   const post=result.posts.at(-1)
   assert.equal(post.author,author.operatorId);assert.equal(post.state,'draft');assert.equal(post.content.hidden,true)
   const submitted=await ok(await authorCall('/api/pane/posts/submit',{base:result.base,id:post.id}))
   assert.equal(submitted.posts.find(item=>item.id===post.id).state,'review')
  }
  let own=await read();assert.equal(own.posts.length,6);assert.deepEqual(new Set(own.posts.map(post=>post.blog)),new Set(['news','recipes']))
  assert.ok(!JSON.stringify(own).includes(otherPost));assert.ok(!JSON.stringify(own).includes(privatePage))
  const foreign=(await ok(await get('/api/pane/posts',other.cookie))).posts[0];post=own.posts[0];const content=post.content
  const allowed={base:own.base,id:post.id,blog:post.blog,content}
  const before=(await state()).draft.id,calls=requests.length
  for(const [path,input] of [['/posts/save',{...allowed,id:foreign.id}],['/posts/submit',{base:own.base,id:foreign.id}],['/posts/save',{...allowed,author:other.operatorId}],['/posts/save',{...allowed,content:{...content,customCode:{html:'<p>code</p>'}}}],['/ai/propose',{base:own.base,post:foreign.id,slug:foreign.content.slug,mode:'rewrite',selection:foreign.content.body,consent:true}],['/ai/propose',{base:own.base,slug:'home',mode:'rewrite',selection:source.pages[0].body,consent:true}]])assert.equal((await authorCall('/api/pane'+path,input)).status,403,path)
  for(const path of ['prepare','autosave','publish','page-publish','rollback',['roles','set'].join('/')])assert.equal((await authorCall('/api/pane/'+path,{base:own.base,revision:own.base,site:source,operatorId:author.operatorId,roles:['editor']})).status,403)
  assert.equal((await call('/api/pane/posts/save',allowed,editor.cookie)).status,403)
  assert.equal((await authorGet('/api/pane/ai/history?post='+foreign.id)).status,403)
  assert.equal((await state()).draft.id,before);assert.equal(requests.length,calls)
  assert.equal((await authorCall('/api/pane/posts/save',{...allowed,base:'synthetic-pane-stale'})).status,409)
  const conflict=await (await authorCall('/api/pane/posts/submit',{base:'synthetic-pane-stale',id:post.id})).json()
  assert.ok(!JSON.stringify(conflict).includes(otherPost));assert.ok(!JSON.stringify(conflict).includes(privatePage))
  workspace.expectActor('Synthetic author')
  const decision=(proposal,accept=true)=>({id:proposal.id,base:proposal.base,post:post.id,decisions:proposal.suggestions.map(item=>({id:item.id,accept}))})
  let selection=content.body
  const acceptedStates=[]
  for(const mode of ['rewrite','shorten','tone','rewrite','shorten']){
   own=await read();acceptedStates.push(structuredClone(own.posts))
   const proposal=await ok(await authorCall('/api/pane/ai/propose',{base:own.base,post:post.id,mode,selection,tone:'Friendly',consent:true}))
   assert.equal((await read()).base,own.base);assert.equal(proposal.post,post.id)
   assert.equal((await call('/api/pane/ai/decide',decision(proposal),other.cookie)).status,403)
   assert.equal((await authorCall('/api/pane/ai/decide',{...decision(proposal),post:foreign.id})).status,403)
   const result=await ok(await authorCall('/api/pane/ai/decide',decision(proposal)))
   assert.ok(!JSON.stringify(result).includes(privatePage));assert.ok(!JSON.stringify(result).includes(otherPost))
   const revised=(await read()).posts.find(item=>item.id===post.id)
   assert.equal(revised.content.body,proposal.suggestions[0].after);assert.equal(revised.state,'draft');selection=revised.content.body
   assert.deepEqual((await read()).posts.filter(item=>item.id!==post.id),acceptedStates.at(-1).filter(item=>item.id!==post.id),'Assistance leaves every unselected own post unchanged')
   assert.deepEqual((await state()).draft.site.posts.find(item=>item.id===foreign.id),foreign,'Assistance leaves the other author post unchanged')
   assert.equal((await state()).live.id,live)
  }
  const final=(await read()).posts
  for(let index=4;index>=0;index--){
   const history=await ok(await authorGet('/api/pane/ai/history?post='+post.id))
   const result=await ok(await authorCall('/api/pane/ai/undo',{base:history.base,id:history.undo.id,post:post.id,direction:'undo'}))
   assert.deepEqual(result.revision.posts,acceptedStates[index]);assert.ok(!JSON.stringify(result).includes(otherPost))
  }
  for(let index=0;index<5;index++){
   const history=await ok(await authorGet('/api/pane/ai/history?post='+post.id))
   await ok(await authorCall('/api/pane/ai/undo',{base:history.base,id:history.redo.id,post:post.id,direction:'redo'}))
  }
  assert.deepEqual((await read()).posts,final)
  const png=await readFile('public/brand/icon-192.png'),image={src:'data:image/png;base64,'+png.toString('base64'),width:192,height:192,alt:'Existing image',decorative:false}
  const images=Array.from({length:4},(_,index)=>({id:'image-'+index,kind:'image',image:{...image},text:image.alt,column:1,span:12,row:index+2}))
  const gallery={id:'gallery',kind:'gallery',text:'Workshop photograph',column:1,span:12,row:6,gallery:{layout:'grid',columns:1,phoneColumns:1,gap:12,phoneGap:12,lightbox:false,items:[{asset:'synthetic-pane-own-photo',caption:'Workshop photograph'}]}}
  const quote={id:'quote',kind:'quote',text:'Care keeps useful objects in service.',attribution:'Workshop team',column:1,span:12,row:7}
  const imageContent={...(await read()).posts.find(item=>item.id===post.id).content,sections:[{id:'post-body',kind:'text',blocks:[{id:'intro',kind:'text',text:selection,column:1,span:12,row:1},...images,gallery,quote]}],body:[selection,...images.map(item=>item.text),gallery.text,quote.text+'\n'+quote.attribution].join('\n\n')}
  await write({id:post.id,blog:post.blog,content:imageContent,media:[{id:'synthetic-pane-own-photo',name:'Workshop photo',image:{...image}}]})
  const alt=await ok(await authorCall('/api/pane/ai/propose',{base:(await read()).base,post:post.id,mode:'alt',images:[...images.map(item=>'block:'+item.id),'asset:synthetic-pane-own-photo'],consent:true}))
  const mixed=decision(alt);mixed.decisions=mixed.decisions.map((item,index)=>({...item,accept:index<2}))
  await ok(await authorCall('/api/pane/ai/decide',mixed))
  for(const [index,item] of (await read()).posts.find(item=>item.id===post.id).content.sections[0].blocks.filter(item=>item.image).entries())assert.equal(item.image.alt,index<2?alt.suggestions[index].after:'Existing image')
  assert.equal((await read()).posts.find(item=>item.id===post.id).media[0].image.alt,'Existing image','A rejected owned gallery image remains unchanged')
  const untranslated=structuredClone((await read()).posts)
  const translated=await ok(await authorCall('/api/pane/ai/propose',{base:(await read()).base,post:post.id,mode:'translate',language:'Spanish',consent:true}))
  await ok(await authorCall('/api/pane/ai/decide',decision(translated)))
  const spanish=(await read()).posts.find(item=>item.content.slug.startsWith('es/'))
  assert.match(spanish.content.sections[0].blocks.find(block=>block.kind==='quote').text,/^Texto del taller /);assert.match(spanish.content.sections[0].blocks.find(block=>block.kind==='quote').attribution,/^Texto del taller /);assert.match(spanish.media[0].image.alt,/^Texto del taller /)
  assert.equal(spanish.author,author.operatorId);assert.equal(spanish.state,'draft');assert.ok(spanish.content.hidden)
  for(const original of untranslated)assert.deepEqual((await read()).posts.find(item=>item.id===original.id),original)
  assert.equal((await authorGet('/site/'+spanish.content.slug)).status,404)
  const rejected=await ok(await authorCall('/api/pane/ai/propose',{base:(await read()).base,post:post.id,mode:'tone',selection,tone:'Friendly',consent:true}))
  const rejectedBase=(await read()).base;await ok(await authorCall('/api/pane/ai/decide',decision(rejected,false)));assert.equal((await read()).base,rejectedBase)
  const failedBefore=await read();workspace.failProvider(true)
  const failed=await authorCall('/api/pane/ai/propose',{base:rejectedBase,post:post.id,mode:'rewrite',selection,consent:true})
  assert.equal(failed.status,400);assert.ok(!(await failed.text()).includes('synthetic-pane-raw-provider-error'));workspace.failProvider(false)
  assert.deepEqual(await read(),failedBefore,'Failed author generation leaves the private draft unchanged')
  const pending=await ok(await authorCall('/api/pane/ai/propose',{base:rejectedBase,post:post.id,mode:'rewrite',selection,consent:true}))
  await write({id:post.id,blog:post.blog,content:{slug:content.slug,title:content.title,body:'A separately saved author draft.'}})
  const stale=await authorCall('/api/pane/ai/decide',decision(pending));assert.equal(stale.status,409);assert.ok(!JSON.stringify(await stale.json()).includes(otherPost))
  assert.ok(requests.every(request=>!JSON.stringify(request).includes(privatePage)&&!JSON.stringify(request).includes(otherPost)),'No unrelated page or other author content reaches the model')
  const editorState=await ok(await get('/api/pane',editor.cookie));assert.equal(editorState.draft.site.posts,undefined);assert.ok(!JSON.stringify(editorState).includes(otherPost))
  const pageEdit=await ok(await call('/api/pane/prepare',{base:(await state()).draft.id,site:source},editor.cookie));assert.equal(pageEdit.site.posts,undefined)
  assert.equal((await read()).posts.length,7,'A page editor cannot remove private posts by omitting them from a snapshot')
  const composite=await ok(await call('/api/pane/roles/set',{operatorId:author.operatorId,roles:['author','editor']}))
  assert.ok(composite.roles.includes('author'))
  const compositeState=await ok(await authorGet('/api/pane'));assert.equal(compositeState.draft.site.posts.length,7);assert.ok(!JSON.stringify(compositeState).includes(otherPost))
  await ok(await call('/api/pane/roles/set',{operatorId:author.operatorId,roles:['reporting']}))
  for(const path of ['/api/pane/posts','/api/pane/ai/history?post='+post.id,'/app/posts','/app/posts/canvas?id='+post.id])assert.equal((await authorGet(path)).status,403)
  assert.equal((await authorCall('/api/pane/ai/decide',decision(pending))).status,403)
  assert.equal((await state()).live.id,live)
  // Approving the ordinary website pages cannot expose the private post store.
  await ok(await call('/api/pane/publish',{revision:(await state()).draft.id}))
  const published=await (await get('/site','')).text(),sitemap=await (await get('/sitemap.xml','')).text()
  assert.ok(!published.includes(otherPost));assert.ok(!published.includes('A separately saved author draft.'))
  for(const item of (await state()).draft.site.posts){assert.equal((await get('/site/'+item.content.slug,'')).status,404);assert.ok(!sitemap.includes('/site/'+item.content.slug))}
  const log=await ok(await get('/api/pane/activity'))
  auditMetadata(log.filter(event=>event.actor==='Synthetic author'),traces,forbidden,'Synthetic author')
  for(const action of ['ai.request','ai.propose','ai.decide','ai.undo','ai.redo','ai.failed'])assert.ok(log.some(event=>event.actor==='Synthetic author'&&event.action===action))
  assert.ok(!JSON.stringify(log).includes(otherPost));assert.ok(!JSON.stringify(log).includes(selection))
 }finally{await app.mf.dispose()}
})
