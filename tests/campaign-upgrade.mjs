// Supply the built 0.1.17 dist/server. One installation, migrated only on first open.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {migrate, runtime, settings} from './runtime.mjs'

const parent = process.argv[2]
assert.ok(parent, 'Supply the saved 0.1.17 server directory')
const fixture = JSON.parse(await readFile('fixtures/static-site.json', 'utf8'))
const installation = await mkdtemp(join(tmpdir(), 'pane-campaign-'))
let substitutePath
let app, cookie, manager, instant = Date.parse('2032-02-28T23:57:00Z')
const server = createServer(async (req, res) => {
  const {host, ...headers} = req.headers
  const response = await request(substitutePath ?? req.url, {headers})
  res.writeHead(response.status)
  res.end(Buffer.from(await response.arrayBuffer()))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
async function open(server) {
  await app?.mf.dispose()
  app = await runtime({server, installation, isolatedLive: true, now: () => instant, bindings: {AUTH_ORIGIN: origin}})
}
const request = (path, init) => app.request(origin + path, init)
const post = (path, body, headers = {}) => request(path, {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)})
async function owner(path, body) {
  const response = await post('/api/pane/' + path, body, {Cookie: cookie})
  assert.equal(response.status, 200, path)
  return response.json()
}
const grant = scope => owner('tokens/create', {name: 'Synthetic manager', scopes: [scope]})
const analytics = '/api/pane/analytics'
const read = (query, auth = manager) => request(analytics + query, {headers: {Authorization: 'Bearer ' + auth.token}})
async function report(query = '') {
  const response = await read(query)
  assert.equal(response.status, 200, query)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const text = await response.text()
  assert.doesNotMatch(text, /private-text|example\.org|example\.test|idempotency|receipt|target|draft-only/)
  return JSON.parse(text)
}
const file = join(installation, 'synthetic')
async function cli(...args) {
  const {stdout} = await promisify(execFile)(process.execPath, ['scripts/pane.mjs', 'analytics', '--origin', origin, '--token-file', file, ...args])
  return JSON.parse(stdout)
}
const page = async (path, label) => (await request('/site/' + path + (label ? '?utm_campaign=' + encodeURIComponent(label) : ''))).text()
async function event(html, path, goal, headers = {}) {
  const proof = html.match(/data-render="([^"]+)"/)[1]
  const response = await post('/site/visit' + (goal ? '/goal' : ''), {path, goal}, {'X-Pane-Render': proof, ...headers})
  assert.equal(response.status, 204)
}
const bytes = data => Buffer.byteLength(JSON.stringify(data))
const labels = Array.from({length: 400}, (_, i) => 'Workshop ' + i)
const goals = Array.from({length: 258}, (_, i) => ({name: 'Partner ' + i, type: 'outbound', target: 'shop.example.org', page: 'contact'}))
goals.push({name: 'Contact form', type: 'form', page: 'contact'}, {name: '全店 Phone', type: 'phone'})
const site = {...fixture, goals, analyticsCampaigns: labels}
const first = '2032-02-28', leap = '2032-02-29', last = '2032-03-01'
const click = 'partner-257', phone = '全店-phone', form = 'contact-form'
const directory = '?view=goals&limit=100'
try {
  await open(parent)
  await migrate(app.db)
  cookie = (await post('/auth/bootstrap', {token: settings.SETUP_TOKEN, displayName: 'Synthetic owner'})).headers.get('set-cookie').split(';')[0]
  manager = await grant('analytics:read')
  const other = await grant('reports:read')
  await writeFile(file, manager.token, {mode: 0o600})
  const {id: revision} = await owner('prepare', {site})
  await owner('publish', {revision})
  const query = (goal, from = first, to = last, rev = revision) => '?' + new URLSearchParams({view: 'campaigns', revision: rev, goal, from, to, limit: 100})
  const args = ['--view', 'campaigns', '--revision', revision, '--goal', click, '--from', first, '--to', last, '--limit', '100']
  for (const [i, label] of labels.entries()) {
    if (i === 200) instant += 60000
    await event(await page('contact', label), 'contact')
  }
  const previous = await report()
  assert.equal(previous.goals.reduce((n, g) => n + g.byCampaign.length, 0), 104000)
  assert.equal((await read(directory)).status, 400)
  await assert.rejects(cli(...args), {code: 1})
  await open()
  for (const path of [directory, query(click)]) {
    assert.equal((await request(analytics + path)).status, 401)
    assert.equal((await read(path, other)).status, 403)
  }
  for (const path of ['/inquiries', '/outcomes', '/pages', '/submissions/export?form=native:contact']) {
    assert.equal((await request('/api/pane' + path, {headers: {Authorization: 'Bearer ' + manager.token}})).status, 403)
  }
  // A proxy drops or changes selectors. All responses still come from the built Worker.
  for (const path of ['', query('partner-1'), query(click, leap), directory]) {
    substitutePath = analytics + path
    await assert.rejects(cli(...args), error => error.code === 1 && !error.stdout && /did not confirm/.test(error.stderr))
  }
  substitutePath = undefined
  const defaults = await cli('--view', 'goals')
  assert.equal(defaults.goals.length, 50)
  assert.equal(defaults.limit, 50)
  const catalog = [], campaigns = []
  for (const [options, pages] of [[['--view', 'goals', '--limit', '100'], catalog], [args, campaigns]]) {
    let cursor
    do {
      const data = await cli(...options, ...(cursor ? ['--cursor', cursor] : []))
      assert.equal(data.revision, revision)
      assert.ok(bytes(data) < 20000)
      assert.doesNotMatch(JSON.stringify(data), /example\.org|target|traffic|byPage/)
      pages.push(data)
      cursor = data.next
      assert.ok(pages.length <= 4)
    } while (cursor)
  }
  assert.deepEqual(catalog.flatMap(p => p.goals), previous.goals.map(({id, name, type, page}) => ({id, name, type, ...(page ? {page} : {})})))
  const sort = rows => [...rows].sort((a, b) => a.label.localeCompare(b.label))
  assert.deepEqual(sort(campaigns.flatMap(p => p.byCampaign)), sort(previous.goals[257].byCampaign))
  assert.ok(campaigns.every(p => p.total === 400 && p.visits === 400 && !p.conversions && p.rate === 0))
  console.log('Compact JSON bytes', {lifetime: bytes(previous), directory: catalog.map(bytes), campaigns: campaigns.map(bytes)})
  const controls = async verb => {
    const {generation} = await (await request('/api/pane/publishers', {headers: {Cookie: cookie}})).json()
    await owner('publishers/' + verb, {generation})
  }
  await controls('stop')
  assert.equal((await read(directory)).status, 401)
  assert.equal((await read(query(click))).status, 401)
  await controls('resume')
  const continuation = '&cursor=' + campaigns[0].next
  for (const path of [query('missing'), query(click, last, first), query(click, '2031-02-29'), query(click, '2032-2-28'),
    query(click, first, ''), query(click) + '&goal=x', query(click) + '&page=home', directory + '&from=' + first,
    '?view=goals&limit=101', '?view=goals&limit=0', '?view=campaigns', '?from=' + first,
    query('partner-1') + continuation, query(click, leap) + continuation, directory + continuation,
    query(click).replace('limit=100', 'limit=50') + continuation, query(click) + '&cursor=bad']) {
    assert.equal((await read(path)).status, 400, path)
  }
  for (const extra of [['--goal', click], ['--limit', '1'], ['--page', 'home']]) await assert.rejects(cli(...args, ...extra), {code: 1})
  assert.deepEqual(await report(query(click) + continuation), campaigns[1])
  const html = await page('contact', labels[399])
  instant = Date.parse(first + 'T23:59:59.999Z')
  await event(html, 'contact', click)
  assert.equal((await read(query(click) + continuation)).status, 400)
  await assert.rejects(cli(...args, '--cursor', campaigns[0].next), {code: 1})
  const fields = Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map(([, key, value]) => [key, value]))
  const submit = () => request('/site/contact', {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({...fields, name: 'Synthetic visitor', email: 'visitor@example.test', message: 'private-text', 'cf-turnstile-response': 'synthetic-pane-3'})})
  assert.equal((await submit()).status, 303)
  instant++
  await event(html, 'contact', click)
  const drain = async () => assert.equal((await (await app.mf.getWorker()).scheduled({scheduledTime: instant, cron: '* * * * *'})).outcome, 'ok')
  await drain()
  const daily = (goal, day) => report(query(goal, day, day))
  assert.equal((await daily(form, first)).conversions, 1)
  assert.equal((await daily(form, leap)).conversions, 0)
  assert.equal((await daily(click, first)).conversions, 1)
  const only = await daily(click, leap)
  assert.deepEqual(only.byCampaign, [{label: labels[399], visits: 0, conversions: 1}])
  assert.equal(only.rate, null)
  const none = await daily(phone, last)
  assert.deepEqual([none.total, none.visits, none.conversions, none.rate, none.byCampaign, none.next], [0, 0, 0, null, [], null])
  await owner('messages/erase', {id: fields.idempotency})
  assert.equal((await submit()).status, 303)
  await drain()
  assert.equal((await daily(form, first)).conversions, 1)
  const home = await page('home', 'private-text')
  await event(home, 'home')
  await event(home, 'home', phone)
  await event(await page('contact'), 'contact')
  await event(html, 'contact', click, {DNT: '1'})
  await event(html, 'contact', undefined, {'Sec-GPC': '1'})
  assert.deepEqual((await daily(phone, leap)).byCampaign, [
    {label: 'Unapproved campaign tag', visits: 1, conversions: 1}, {label: '', visits: 1, conversions: 0}])
  assert.deepEqual((await daily(click, leap)).byCampaign, [...only.byCampaign, {label: '', visits: 1, conversions: 0}])
  const lifetime = await report()
  for (const id of [phone, click, form]) {
    const expected = lifetime.goals.find(g => g.id === id)
    const actual = await report(query(id))
    for (const key of ['visits', 'conversions', 'rate']) assert.equal(actual[key], expected[key])
    const rows = [...actual.byCampaign]
    let next = actual.next
    while (next) {
      const more = await report(query(id) + '&cursor=' + next)
      rows.push(...more.byCampaign)
      next = more.next
    }
    assert.deepEqual(sort(rows), sort(expected.byCampaign))
  }
  console.log('UTC rollover, delayed drain, erasure, replay, privacy and both visit pools matched lifetime.')
  const changed = await owner('prepare', {site: {...site, goals: [{...goals[257], page: 'home'}, {name: 'Draft only', type: 'phone'}], analyticsCampaigns: []}})
  assert.equal((await read(query('draft-only'))).status, 400)
  assert.equal((await report(directory)).total, 260)
  await owner('publish', {revision: changed.id})
  assert.equal((await read(query(click))).status, 400)
  assert.equal((await read(directory + '&cursor=' + catalog[0].next)).status, 400)
  assert.equal((await read(query(click, first, last, changed.id) + continuation)).status, 400)
  const moved = await report(query(click, first, last, changed.id))
  assert.deepEqual([moved.goal.page, moved.visits, moved.conversions], ['home', 1, 0])
  await owner('rollback', {revision})
  assert.deepEqual(await report(), lifetime)
  await open(parent)
  assert.deepEqual(await report(), lifetime)
  await event(html, 'contact', click)
  const reversed = await report()
  assert.equal(reversed.goals[257].conversions, 3)
  await open()
  assert.deepEqual(await report(), reversed)
  assert.equal((await cli(...args)).conversions, 3)
  await owner('publication-revoke', {revision, confirm: 'revoke-publication'})
  assert.deepEqual((await report(directory)).goals, [])
  assert.equal((await read(query(click))).status, 400)
  await owner('tokens/revoke', {id: manager.id})
  assert.equal((await read(directory)).status, 401)
  assert.equal((await read(query(click))).status, 401)
  await assert.rejects(cli('--view', 'goals'), {code: 1})
  console.log('Publication change, retained parent reversal and return, withdrawal and revocation passed.')
} finally {
  await new Promise(resolve => server.close(resolve))
  await app?.mf.dispose()
  await rm(installation, {recursive: true, force: true})
}
