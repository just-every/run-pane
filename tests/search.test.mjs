import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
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

test('SEO-003: the sitemap lists live posts and collection items through publication and rollback', async () => {
 const app = await runtime({isolatedLive: true})
 let cookie = ''
 const call = (path, input) => app.request(path, {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(input)})
 const ok = async response => {
  assert.equal(response.status, 200, await response.clone().text())
  return response.json()
 }
 const sitemap = async () => {
  const response = await app.request('/sitemap.xml')
  assert.equal(response.status, 200)
  const xml = await response.text()
  assert.equal(XMLValidator.validate(xml), true)
  return new XMLParser().parse(xml).urlset.url ?? []
 }
 const entry = (path, lastmod) => ({loc: origin + path, lastmod})
 const pages = lastmod => ['/site', '/site/contact'].map(path => entry(path, lastmod))
 const draft = async () => (await ok(await app.request('/api/pane', {headers: {Cookie: cookie}}))).draft
 const savePost = async (slug, body, id, search, blog = 'news') => ok(await call('/api/pane/posts/save', {
  base: (await draft()).id, id, blog, byline: 'Workshop team', content: {slug, title: 'Workshop story', body, search},
 }))
 const publishPost = async (saved, id) => {
  const submitted = await ok(await call('/api/pane/posts/submit', {base: saved.base, id}))
  return ok(await call('/api/pane/posts/publish', {base: submitted.base, id, review: submitted.posts.find(post => post.id === id).review}))
 }
 try {
  const signedIn = await call('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Workshop owner'})
  assert.equal(signedIn.status, 303)
  cookie = signedIn.headers.get('set-cookie').split(';')[0]
  assert.equal((await app.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})).status, 303)

  const site = structuredClone(fixture)
  site.pages.find(page => page.slug === 'about').hidden = true
  site.pages.find(page => page.slug === 'services').access = {mode: 'members'}
  site.pages.find(page => page.slug === 'hours').search = {noindex: true}
  site.blogs = [{id: 'news', prefix: 'workshop-news', title: 'Workshop news'}, {id: 'files', prefix: 'files', title: 'Files'}]
  const initial = await ok(await call('/api/pane/prepare', {site}))
  await ok(await call('/api/pane/publish', {revision: initial.id}))
  assert.deepEqual(await sitemap(), pages(initial.created_at))

  const postPath = '/site/workshop-news/workshop-story'
  const saved = await savePost('workshop-story', 'The first story from our workshop.')
  const id = saved.posts[0].id
  assert.deepEqual(await sitemap(), pages(initial.created_at))
  const firstPost = await publishPost(saved, id)
  assert.deepEqual(await sitemap(), [...pages(firstPost.created_at), entry(postPath, firstPost.created_at)])
  const updated = await publishPost(await savePost('workshop-story', 'An updated story from our workshop.', id), id)
  assert.notEqual(updated.created_at, firstPost.created_at)
  await savePost('draft-story', 'A private draft from our workshop.')
  const unlisted = await savePost('unlisted-story', 'A public story kept out of search results.', undefined, {noindex: true})
  await publishPost(unlisted, unlisted.posts.find(post => post.content.slug === 'unlisted-story').id)
  const fileStory = await savePost('file-story', 'A story at a reserved file URL.', undefined, undefined, 'files')
  await publishPost(fileStory, fileStory.posts.find(post => post.content.slug === 'file-story').id)

  const latest = await draft()
  const collection = {
   id: 'work', prefix: 'recent-work', title: 'Recent work',
   fields: [{id: 'name', label: 'Name', type: 'text', required: true}],
   template: {fields: ['name'], titleField: 'name'},
   items: [{id: 'desk', slug: 'oak-desk', title: 'Oak desk', values: {name: 'Oak desk'}}],
  }
  const itemPath = '/site/recent-work/oak-desk'
  const stock = {
   id: 'stock', prefix: 'stock', title: 'Stock', fields: collection.fields,
   items: [{id: 'shelf', slug: 'pine-shelf', title: 'Pine shelf', values: {name: 'Pine shelf'}}],
  }
  const stockPath = '/site/stock/pine-shelf'
  const beforeItem = await sitemap()
  const withItem = await ok(await call('/api/pane/prepare', {base: latest.id, site: {...latest.site, collections: [collection, stock]}}))
  assert.deepEqual(await sitemap(), beforeItem)
  assert.equal((await app.request(itemPath)).status, 404)
  await ok(await call('/api/pane/publish', {revision: withItem.id}))
  const items = lastmod => [entry(itemPath, lastmod), entry(stockPath, lastmod)]
  const published = [...pages(withItem.created_at), entry(postPath, updated.created_at), ...items(withItem.created_at)]
  assert.deepEqual(await sitemap(), published)
  assert.doesNotMatch(await (await f.request('/sitemap.xml')).text(), /workshop-news|recent-work|pine-shelf/)
  for (const path of [postPath, itemPath, stockPath]) {
   const response = await app.request(path)
   assert.equal(response.status, 200)
   if (path === stockPath) assert.doesNotMatch(response.headers.get('content-security-policy'), /frame-src/)
   assert.ok((await response.text()).includes(`rel="canonical" href="${origin + path}"`))
   const staging = await app.request('http://staging.example' + path)
   assert.equal(staging.status, 200)
   assert.match(staging.headers.get('x-robots-tag'), /noindex/)
   assert.ok((await staging.text()).includes(`rel="canonical" href="${origin + path}"`))
  }
  assert.equal((await app.request('/site/workshop-news/draft-story')).status, 404)
  const unlistedPage = await app.request('/site/workshop-news/unlisted-story')
  assert.equal(unlistedPage.status, 200)
  assert.match(unlistedPage.headers.get('x-robots-tag'), /noindex/)
  assert.equal((await app.request('/site/files/file-story')).status, 404)

  const redirected = await ok(await call('/api/pane/prepare', {base: withItem.id, site: {...withItem.site, redirects: [{from: postPath, to: '/site', status: 301}]}}))
  await ok(await call('/api/pane/publish', {revision: redirected.id}))
  assert.equal((await app.request(postPath)).status, 301)
  assert.deepEqual(await sitemap(), [...pages(redirected.created_at), ...items(redirected.created_at)])

  const gated = await ok(await call('/api/pane/prepare', {base: redirected.id, site: {...withItem.site, access: {
   mode: 'coming-soon', title: 'Coming soon', message: 'See you soon.', folders: {}, members: [],
  }}}))
  await ok(await call('/api/pane/publish', {revision: gated.id}))
  assert.deepEqual(await sitemap(), [])
  await ok(await call('/api/pane/rollback', {revision: withItem.id}))
  assert.deepEqual(await sitemap(), published)
  await ok(await call('/api/pane/rollback', {revision: firstPost.id}))
  assert.deepEqual(await sitemap(), [...pages(firstPost.created_at), entry(postPath, firstPost.created_at)])
  await ok(await call('/api/pane/rollback', {revision: initial.id}))
  assert.deepEqual(await sitemap(), pages(initial.created_at))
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

test('SEO-010: editors pair Spanish drafts and published pages have reciprocal language links', async () => {
 const app = await runtime({isolatedLive: true})
 let owner = '', editor = ''
 const get = (path, cookie = '') => app.request(path, {headers: {Cookie: cookie}})
 const submit = (path, fields, cookie = owner) => app.request(path, {method: 'POST', headers: {
  Origin: origin, Cookie: cookie, 'Content-Type': fields instanceof URLSearchParams ? 'application/x-www-form-urlencoded' : 'application/json',
 }, body: fields instanceof URLSearchParams ? fields : JSON.stringify(fields)})
 const ok = async (response, status = 200) => {
  if (response.status !== status) assert.equal(response.status,status,await response.text())
  return response
 }
 const html = async (path, cookie, status) => (await ok(await get(path,cookie),status)).text()
 const latest = async () => (await (await ok(await get('/api/pane',owner))).json()).draft
 const savePairs = (base, links, cookie = editor) => submit('/app/search',new URLSearchParams({base,translations:'yes',...links}),cookie)
 const missing = async () => (await html('/app/search',editor)).match(/<ul aria-label="Missing Spanish translations">([\s\S]*?)<\/ul>/)?.[1]
 const publish = async revision => ok(await submit('/api/pane/publish',{revision}))
 const variants = [
  {english: 'home', id: 'spanish-home', slug: 'es/inicio', title: 'Muebles duraderos', body: 'Bienvenidos al taller.'},
  {english: 'services', id: 'spanish-services', slug: 'es/servicios/reparaciones', title: 'Reparaciones', body: 'Restauramos muebles de cedro.'},
  {english: 'about', id: 'spanish-about', slug: 'es/nosotros', title: 'Nuestro taller', body: 'Somos un taller independiente.'},
 ]
 const parser = new XMLParser({ignoreAttributes: false})
 const switcher = /<nav aria-label="(?:Language|Idioma)"><a href="([^"]+)" hreflang="(en|es)" lang="\2">/
 const alternateLinks = source => Object.fromEntries([...source.split('</head>')[0].matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(([,lang,url]) => [lang,url]))
 const sitemap = async () => parser.parse(await html('/sitemap.xml')).urlset
 try {
  const bootstrap = await ok(await submit('/auth/bootstrap',{token: settings.SETUP_TOKEN,displayName: 'Owner'}),303)
  owner = bootstrap.headers.get('set-cookie').split(';')[0]
  await ok(await submit('/setup',new URLSearchParams({confirm:'yes'})),303)
  let delivered
  const auth = createOperatorAuth({db: app.db, config: {...settings, origin, local: true}, clientIp: () => '127.0.0.1', mailSender: {send: async mail => {delivered = mail; return {status: 'accepted', provider: 'test-network-edge', providerMessageId: null}}}})
  await auth.invite(new Request(origin + '/auth/invite', {method: 'POST', headers: {Host: new URL(origin).host, Origin: origin, Cookie: owner}}), {email: 'translator@example.test', displayName: 'Translator', role: 'member'})
  const token = new URL(delivered.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const confirmed = await submit('/auth/confirm',{token},'')
  editor = confirmed.headers.get('set-cookie').split(';')[0]
  const operator = await app.db.prepare('SELECT id FROM oa_operators WHERE email=?').bind('translator@example.test').first()
  await ok(await submit('/api/pane/roles/set',{operatorId: operator.id,roles:['editor']}))

  const siteLocale = {locale:'es-US',currency:'USD',phoneFormat:'US',addressFormat:'US',weekStart:0}
  const originalSite = structuredClone(fixture)
  originalSite.pages.find(page => page.slug === 'hours').search = {title:'Workshop opening hours'}
  originalSite.robots = 'User-agent: *\nDisallow: /site/private\n'
  const initial = await (await ok(await submit('/api/pane/prepare',{site:{...originalSite,locale:siteLocale}}))).json()
  await publish(initial.id)
  assert.equal((await missing()).match(/<li>/g).length,5)
  const structure = {home:'home',folders:[],pages:[...initial.site.pages.map(page => ({...page,id:page.slug})), ...variants]}
  await ok(await submit('/app/prepare',new URLSearchParams({base:initial.id,slug:'home',structure:JSON.stringify(structure)}),editor),303)
  let prepared = await latest()
  for (const {slug,body} of variants) {
   await ok(await submit('/app/prepare',new URLSearchParams({base:prepared.id,slug,[`page.${slug}.body`]:body}),editor),303)
   prepared = await latest()
  }
  const searchPage = await html('/app/search',editor)
  assert.match(searchPage, /<label for="translation-services">Spanish page for [^<]+<\/label><select id="translation-services" name="services\.spanish">.*<option value="spanish-services">Reparaciones \(\/site\/es\/servicios\/reparaciones\)<\/option>/)
  assert.match(searchPage, /<button type="submit">Save translation links<\/button>/)
  await ok(await savePairs(prepared.id,{'services.spanish':'other-company-page'}),400)
  await ok(await savePairs(prepared.id,{'services.spanish':'spanish-home','home.spanish':'spanish-home'}),400)
  assert.equal((await latest()).id,prepared.id)
  await ok(await savePairs(prepared.id,Object.fromEntries(variants.map(({english,id}) => [english+'.spanish',id]))),303)
  let translationDraft = await latest()
  assert.deepEqual(translationDraft.site.pages,prepared.site.pages,'Pairing preserves all page content and search settings')
  assert.equal(translationDraft.site.robots,originalSite.robots)
  const missingPages = await missing()
  assert.equal(missingPages.match(/<li>/g).length,2)
  assert.match(missingPages,/href="\/app\?page=hours"/)
  assert.match(missingPages,/href="\/app\?page=contact"/)
  await ok(await submit('/api/pane/publish',{revision:translationDraft.id},editor),403)
  await html('/site/es/servicios/reparaciones','',404)
  assert.match(await html('/site/search?q=Restauramos'),/No results found/)
  assert.doesNotMatch(await html('/sitemap.xml'),/\/site\/es\/|hreflang=/)
  assert.doesNotMatch(await html('/site/services'),/hreflang=/)
  assert.doesNotMatch(await html('/preview/'+translationDraft.id+'/services',editor),/hreflang=/)
  const spanishPreview = `/preview/${translationDraft.id}/${variants[1].slug}`
  assert.ok((await html(spanishPreview,editor)).includes(variants[1].body))
  assert.doesNotMatch(await html(spanishPreview,'',303),/Restauramos/)

  assert.match(await html('/app?page=es%2Fservicios%2Freparaciones',editor), /href="\/app\/search#translation-settings">Spanish translations/)
  const spanish = 'spanish-services'
  const requestReview = async base => (await ok(await submit('/api/pane/page-request-review',{base,page:spanish},editor))).json()
  const approvePage = (base,request) => submit('/api/pane/page-publish',{base,page:spanish,request})
  const firstReview = await requestReview(translationDraft.id)
  const spanishEditor = '/app?page=es%2Fservicios%2Freparaciones'
  let reviewScreen = await html(spanishEditor,owner)
  assert.match(reviewScreen,/Spanish translation of .* <code>\/site\/services<\/code>/)
  assert.match(reviewScreen,/Page publication schedule/)
  await ok(await savePairs(translationDraft.id,{'services.spanish':'','hours.spanish':spanish}),303)
  const relinked = await latest()
  reviewScreen = await html(spanishEditor,owner)
  assert.match(reviewScreen,/Spanish translation of .* <code>\/site\/hours<\/code>/)
  assert.doesNotMatch(reviewScreen,/Approve this page|Page publication schedule/)
  assert.match(await (await ok(await approvePage(relinked.id,firstReview.id),400)).text(),/Request review again/)
  await html('/site/es/servicios/reparaciones','',404)
  await ok(await savePairs(relinked.id,{'services.spanish':spanish,'hours.spanish':''},owner),303)
  const ready = await latest()
  assert.equal(ready.site.robots,originalSite.robots,'The owner’s pairing form does not overwrite robots rules')
  const review = await requestReview(ready.id)
  await ok(await approvePage(ready.id,review.id))
  assert.deepEqual((await html('/site/services')).match(switcher)?.slice(1),['/site/es/servicios/reparaciones','es'])
  assert.deepEqual((await html('/site/es/servicios/reparaciones')).match(switcher)?.slice(1),['/site/services','en'])
  await html('/site/es/inicio','',404)
  await html('/site/es/nosotros','',404)
  assert.match(await html('/sitemap.xml'), /hreflang="es" href="[^"]+\/site\/es\/servicios\/reparaciones"/)
  assert.doesNotMatch(await html('/sitemap.xml'), /\/site\/es\/(?:inicio|nosotros)/)

  translationDraft = await latest()
  await publish(translationDraft.id)
  const index = await sitemap()
  assert.equal(index['@_xmlns:xhtml'],'http://www.w3.org/1999/xhtml')
  assert.equal(index.url.length,8)
  for (const {english,slug,body} of variants) {
   const en = english === 'home' ? '/site' : '/site/'+english, es = '/site/'+slug
   const original = await html(en), translation = await html(es)
   assert.deepEqual(original.match(switcher)?.slice(1),[es,'es'])
   assert.deepEqual(translation.match(switcher)?.slice(1),[en,'en'])
   assert.match(original,/<html lang="en"/)
   assert.match(translation,/<html lang="es"/)
   assert.ok(translation.includes(body))
   const alternates = {en:origin+en,es:origin+es,'x-default':origin+en}
   for (const [path,source] of [[en,original],[es,translation]]) {
    assert.deepEqual(alternateLinks(source),alternates)
    assert.ok(source.includes('<link rel="canonical" href="'+origin+path+'">'))
    const listing = index.url.find(url => url.loc === origin+path)
    assert.deepEqual(Object.fromEntries(listing['xhtml:link'].map(link => [link['@_hreflang'],link['@_href']])),alternates)
    assert.ok(listing['xhtml:link'].every(link => link['@_rel'] === 'alternate'))
   }
  }
  assert.match(await html('/site/search?q=Restauramos'),/href="\/site\/es\/servicios\/reparaciones">Reparaciones/)
  assert.doesNotMatch(await html('/site/contact'),/hreflang=/)

  const revised = structuredClone(translationDraft.site)
  revised.pages.find(page => page.id === 'spanish-services').slug = 'es/restauracion'
  revised.pages.find(page => page.id === 'spanish-about').access = {mode:'members'}
  const changed = await (await ok(await submit('/api/pane/prepare',{site:revised,base:translationDraft.id}))).json()
  assert.deepEqual((await html('/site/services')).match(switcher)?.slice(1),['/site/es/servicios/reparaciones','es'])
  await publish(changed.id)
  assert.deepEqual((await html('/site/services')).match(switcher)?.slice(1),['/site/es/restauracion','es'])
  assert.doesNotMatch(await html('/site/about'),/hreflang=/)
  assert.doesNotMatch(await html('/site/es/nosotros','',403),/Somos un taller independiente\./)
  assert.doesNotMatch(await html('/sitemap.xml'),/\/site\/es\/nosotros/)
  await ok(await submit('/api/pane/rollback',{revision:initial.id}))
  await html('/site/es/restauracion','',404)
  assert.doesNotMatch(await html('/site/services'),/hreflang=/)
  assert.doesNotMatch(await html('/sitemap.xml'),/\/site\/es\/|hreflang=/)
 } finally { await app.mf.dispose() }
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
 assert.match(matches, /3 results found/)
 assert.match(matches, /<h2><a href="\/site\/services">/)
 assert.match(matches, /<h2><a href="\/site">/)
 assert.match(matches, /<h2><a href="\/site\/about">/)
 assert.match(await search('CAFE\u0301'), /1 result found/)
 assert.match(await search('furniture   repairs'), /1 result found/)
 // Words that stand apart are found too, and a page that holds them side by side comes first.
 assert.match(await search('restoration furniture'), /1 result found/)
 assert.match(await search('cedar workshop'), /<ul aria-label="Search results"><li><h2><a href="\/site\/about">/)
 for (const path of [...matches.matchAll(/<h2><a href="([^"]+)"/g)].map(m => m[1])) assert.equal((await f.request(path)).status, 200)
 assert.match(await search(''), /Enter a word or phrase/)
 assert.doesNotMatch(await search(''), /aria-label="Search results"/)
 assert.match(await search('nonexistent-phrase'), /No results found/)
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
 assert.match(await search('unpublished-secret-phrase'), /No results found/)
 assert.match(await search('cedar'), /3 results found/)
 assert.equal((await dashboard()).draft.id, draft.id, 'CMS-008: a search never changes the draft')
 assert.equal((await post('/api/pane/publish', {revision: draft.id})).status, 200)
 assert.match(await search('unpublished-secret-phrase'), /1 result found/)
 assert.equal((await post('/api/pane/rollback', {revision: live.id})).status, 200)
 assert.match(await search('unpublished-secret-phrase'), /No results found/)
 assert.match(await search('cedar'), /3 results found/)
 for (const p of site.pages) assert.match(await page(p.slug === 'home' ? '/site' : '/site/' + p.slug), /href="\/site\/search">Search<\/a>/)
})

test('CMS-008: signed-out search finds approved post and service URLs and excludes drafts, deletions and gated pages', async () => {
 const app = await runtime({isolatedLive: true})
 const call = (path, body, cookie = '') => app.request(path, {
  method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body)
 })
 const ok = async response => {
  assert.equal(response.status, 200, await response.clone().text())
  return response.json()
 }
 try {
  const signIn = await call('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Riverbend owner'})
  assert.equal(signIn.status, 303)
  const cookie = signIn.headers.get('set-cookie').split(';')[0]
  assert.equal((await app.request('/setup', {method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'}, body: 'confirm=yes'})).status, 303)
  const draft = async () => (await ok(await app.request('/api/pane', {headers: {Cookie: cookie}}))).draft
  const edit = async (path, input) => ok(await call('/api/pane/' + path, {...input, base: (await draft()).id}, cookie))
  const publish = async revision => ok(await call('/api/pane/publish', {revision}, cookie))
  const search = async (query, paths) => {
   const response = await app.request('/site/search?q=' + encodeURIComponent(query))
   assert.equal(response.status, 200, query)
   assert.equal(response.headers.get('cache-control'), 'no-store')
   const html = await response.text()
   assert.deepEqual([...html.matchAll(/<h2><a href="([^"]+)"/g)].map(match => match[1]), paths, query)
   return html
  }

  const site = structuredClone(fixture)
  const about = site.pages.find(page => page.slug === 'about')
  about.title = 'Password-only workshop'
  about.body = 'Joinery: password-only bench notes.'
  const hours = site.pages.find(page => page.slug === 'hours')
  hours.body = 'Joinery: members-only bench notes.'
  hours.folder = 'Members'
  site.navigation = {main: [{label: about.title, page: about.slug}], footer: [{label: hours.title, page: hours.slug}]}
  site.blogs = [{id: 'news', prefix: 'workshop-journal', title: 'Workshop journal'}]
  const initial = await ok(await call('/api/pane/prepare', {site}, cookie))
  const access = await app.request('/app/access', {
   method: 'POST', headers: {Cookie: cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'},
   body: new URLSearchParams({
    base: initial.id, gateMode: 'open', gateTitle: 'Opening soon', gateMessage: '',
    ...Object.fromEntries(site.pages.map((_, index) => ['page.' + index + '.mode', 'public'])),
    'folder.0.mode': 'members', ['page.' + site.pages.indexOf(about) + '.mode']: 'password',
    ['page.' + site.pages.indexOf(about) + '.password']: 'test-workshop-passphrase'
   })
  })
  assert.equal(access.status, 303, await access.clone().text())
  await publish((await draft()).id)
  assert.match(await (await app.request('/site/about')).text(), /This page is protected/)
  assert.equal((await app.request('/site/hours')).status, 403)

  const richBody = body => ({body, sections: [{id: 'body', kind: 'text', blocks: [{
   id: 'paragraph', kind: 'text', text: body, content: [{tag: 'strong', children: [{tag: 'text', text: body}]}]
  }]}]})
  const writePost = (slug, title, body, tags) => edit('posts/save', {blog: 'news', content: {slug, title, ...richBody(body)}, tags, byline: 'Riverbend team'})
  const postPath = '/site/workshop-journal/working-with-oak'
  const saved = await writePost('working-with-oak', 'Working with oak', 'We use a dovetail jig.', ['Joinery', 'Ateliér'])
  const id = saved.posts.at(-1).id
  const submitted = await edit('posts/submit', {id})
  await search('Ateliér', [])
  await edit('posts/publish', {id, review: submitted.posts.find(post => post.id === id).review})
  await writePost('private-post', 'Draft project notes', 'Private joinery draft.', ['Joinery'])

  await edit('collections/schema', {id: 'services', prefix: 'service-directory', title: 'Services', fields: [{id: 'details', label: 'Description', type: 'richText'}]})
  const writeService = (id, title, body) => edit('collections/items/save', {collection: 'services', id, slug: id, title, values: {details: richBody(body)}})
  const servicePath = '/site/service-directory/frame-care'
  await writeService('frame-care', 'Frame restoration', 'We repair loose joinery.')
  await writeService('private-service', 'Draft joinery service', 'Private restoration methods.')
  await search('Frame restoration', [])
  await edit('collections/items/publish', {collection: 'services', id: 'frame-care'})

  const results = await search('joinery', [postPath, servicePath])
  assert.match(results, /2 results found/)
  assert.doesNotMatch(results, /Password-only workshop|password-only bench notes|members-only bench notes|Private joinery draft|Draft joinery service/)
  assert.match(await search('ATELIE\u0301R', [postPath]), /Working with oak/)
  assert.match(await search('dovetail   jig', [postPath]), /We use a dovetail jig/)
  assert.match(await search('Frame restoration', [servicePath]), /Frame restoration/)
  assert.match(await search('repair loose', [servicePath]), /We repair loose joinery/)
  for (const [path, title] of [[postPath, 'Working with oak'], [servicePath, 'Frame restoration']]) {
   const response = await app.request(path)
   assert.equal(response.status, 200)
   assert.match(await response.text(), new RegExp('<h1>' + title + '</h1>'))
  }

  const live = (await ok(await app.request('/api/pane', {headers: {Cookie: cookie}}))).live
  const redirected = await ok(await call('/api/pane/prepare', {
   site: {...(await draft()).site, redirects: [{from: postPath, to: '/site/services', status: 301}]}
  }, cookie))
  await publish(redirected.id)
  const redirect = await app.request(postPath)
  assert.equal(redirect.status, 301)
  assert.equal(redirect.headers.get('location'), '/site/services')
  await search('dovetail jig', [])
  await search('repair loose', [servicePath])
  await ok(await call('/api/pane/rollback', {revision: live.id}, cookie))
  await search('joinery', [postPath, servicePath])

  await edit('content/delete', {kind: 'post', id})
  await edit('content/delete', {kind: 'item', collection: 'services', id: 'frame-care'})
  await edit('content/delete', {kind: 'item', collection: 'services', id: 'private-service'})
  await search('joinery', [postPath, servicePath])
  await publish((await draft()).id)
  assert.match(await search('joinery', []), /No results found/)
 } finally { await app.mf.dispose() }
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
 const entry = await runtime({bindings: {RER_REVIEW_FIRST_RUN: '1'}})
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
  // Only the signed view changes when publishing a translation of the same home page.
  const republished=await(await get('/site','')).text()
  const tracker=/<script src="\/pane-tracker\.js" data-render="([^"]+)"/
  const before=published.match(tracker)[1],after=republished.match(tracker)[1]
  assert.equal(republished.replace(after,before),published,'Publishing the translated page preserves the original page')
  for(const proof of [before,after]){
   assert.equal((await call('/site/visit',{path:'home'},'',{'X-Pane-Render':proof})).status,204)
  }
  const report=await ok(await get('/api/pane/outcomes'))
  assert.deepEqual(report.rows.map(row=>[row.path,row.revisionId,row.visits]),
   [applied.revision.id,translation.revision.id].sort().map(id=>['home',id,1]))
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
