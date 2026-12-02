import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { createPortability, readArchive } from '@runeditrun/rer/modules/portability'
import { runnerImport } from 'vite'
import { adapter } from '../scripts/installer/local.mjs'
import { productPolicy } from '../scripts/pane-policy.mjs'
import { runtime, origin, settings } from './runtime.mjs'

const { module: { applyFirstRun } } = await runnerImport('./src/pane/first-run.ts', { configFile: false })
const company = { name: 'Alder Cycle Workshop', locale: 'en-US', currency: 'USD' }

async function installation(t, options) {
 const app = await runtime(options)
 t.after(() => app.mf.dispose())
 return app
}

async function snapshot(db) {
 return Object.fromEntries(await Promise.all(
  ['pane_revisions', 'pane_activity', 'pane_state', 'pane_approvals'].map(async table =>
   [table, (await db.prepare('SELECT * FROM ' + table).all()).results]
  )
 ))
}

async function seed(db, content = company, bindings = {}) {
 const worker = withFirstRun({ fetch() {} }, { content, apply: applyFirstRun })
 await worker.fetch(new Request(origin + '/health'), { DB: db, ...bindings })
}

async function starterPage(db, slug) {
 const row = await db.prepare('SELECT site FROM pane_revisions').first()
 return JSON.parse(row.site).pages.find(page => page.slug === slug)
}

test('company setup keeps only the offer and team fields Pane uses in tracked content', async t => {
 const root = await mkdtemp(join(tmpdir(), 'pane-first-run-'))
 t.after(() => rm(root, { recursive: true, force: true }))
 await mkdir(join(root, 'src'))
 const path = join(root, 'src', 'first-run.json')
 const offers = [{ name: 'Tune-up', minutes: 45, price: 75 }]
 const people = [{ name: 'Theo Alder', role: 'Mechanic' }]
 const manifest = {
  opens: 'a site draft',
  takes: { people: { label: 'team members' }, offers: { label: 'services' } },
  content: {
   ...company,
   offers: [{ ...offers[0], margin: 10 }],
   people: [{ ...people[0], email: 'staff-only@example.test', hours: { mon: ['09:00-17:00'] } }],
  },
 }
 await writeFile(path, JSON.stringify(manifest))
 const prepare = () => adapter.hooks.prepare({
  root, input: { APP_NAME: company.name, PRIMARY_COLOR: '#356c60' }, store: { async step() {} },
 })
 await prepare()
 const first = await readFile(path, 'utf8')
 assert.deepEqual(JSON.parse(first), { ...manifest, content: { ...company, offers, people } })
 await prepare()
 assert.equal(await readFile(path, 'utf8'), first)
})

test('a long valid business mailbox retains its complete email link', async t => {
 const { db } = await installation(t)
 const email = 'booking%repairs@' + 'a'.repeat(60) + '.' + 'b'.repeat(60) + '.test'
 await seed(db, { ...company, email })
 const page = await starterPage(db, 'contact')
 assert.equal(page.links[0].url, 'mailto:' + email.replace('%', '%25'))
 assert.ok(page.body.includes(email) || page.links.some(link => link.label === email))
})

test('a price outside the finite number range cannot produce a zero-price draft', async t => {
 const { db } = await installation(t)
 // The setup JSON writer serializes a numeric overflow as null.
 const offers = JSON.parse(JSON.stringify(JSON.parse('[{"name":"Tune-up","price":1e309}]')))
 await assert.rejects(seed(db, { ...company, offers }), /finite nonnegative price/)
 assert.equal((await snapshot(db)).pane_revisions.length, 0)
})

test('very small positive offer prices keep their digits and currency', async t => {
 const { db } = await installation(t)
 await seed(db, { ...company, offers: [{ name: 'Metered support', price: 1.2345e-21 }, { name: 'Tune-up', price: 75 }] })
 const page = await starterPage(db, 'services')
 assert.equal(page.body, 'Metered support · $1.2345E-21\n\nTune-up · $75.00')
})

test('Australian dollar offers identify their currency when Pane settings default to US dollars', async t => {
 const { db } = await installation(t)
 await seed(db, { ...company, locale: 'en-AU', currency: 'AUD', offers: [{ name: 'Tune-up', price: 125.5 }] })
 assert.match((await starterPage(db, 'services')).body, /AUD\s+125\.50/)
})

test('company setup keeps complete team roles when the page has space', async t => {
 const { db } = await installation(t)
 const role = 'Lead technician for mobility aids, family cargo cycles, electric commuter bikes, safety inspections, and custom adaptive fittings'
 await seed(db, { ...company, people: [{ name: 'Theo Alder', role }] })
 assert.equal((await starterPage(db, 'about')).body, 'Theo Alder · ' + role)
})

test('company setup names opening hours when they exceed the page limit', async t => {
 const { db } = await installation(t)
 await assert.rejects(seed(db, {
  ...company, hours: { mon: Array(1600).fill('09:00-17:00') },
 }), /company opening hours.*20,000 characters/i)
 assert.equal((await snapshot(db)).pane_revisions.length, 0)
})

test('a seeded installation restores into a fresh database with its draft and audit intact', async t => {
 const src = await installation(t)
 const dst = await installation(t)
 await seed(src.db)
 const source = await createPortability({ db: src.db, policy: productPolicy })
 const target = await createPortability({ db: dst.db, policy: productPolicy })
 const id = await source.exports.create()
 while ((await source.exports.advance(id, { maxParts: 100 })).phase === 'building') {}
 const records = []
 for await (const record of readArchive(await source.exports.download(id))) records.push(record)
 const manifest = records[0], closing = records.at(-1)
 const restoreId = await target.imports.create(manifest)
 for (const part of records.filter(record => record.kind === 'part')) await target.imports.uploadPart(restoreId, part.index, part)
 await target.imports.finalize(restoreId, { contentHash: closing.contentHash, archiveHash: closing.archiveHash })
 assert.deepEqual(await snapshot(dst.db), await snapshot(src.db))
 assert.ok(!manifest.tables.some(table => table.name === 'rer_first_run'))
 await seed(dst.db, { ...company, name: 'Subsequent setup' })
 assert.deepEqual(await snapshot(dst.db), await snapshot(src.db))
})

test('a company draft is isolated, idempotent and public only after owner approval', async t => {
 const app = await installation(t, { isolatedLive: true })
 const other = await installation(t)
 const demo = await installation(t, { bindings: { RER_DEMO: '1' } })
 const content = {
  ...company,
  about: 'Independent bicycle repairs.',
  offers: [{ name: 'Tune-up', minutes: 45, price: 75 }, { name: 'Fitting', price: 0 }],
  people: [{ name: 'Theo Alder', role: 'Mechanic' }],
  hours: { mon: ['09:00-12:00', '13:00-17:00'], sun: [] },
  timeZone: 'America/Denver',
  email: 'booking@example.test',
  phone: '+1 (303) 555-0100',
  address: '123 Test Lane',
  website: 'https://example.test',
 }
 await Promise.all([seed(app.db, content), seed(app.db, content), seed(demo.db, content, { RER_DEMO: '1' })])
 assert.deepEqual(await snapshot(other.db), await snapshot(demo.db))
 assert.equal((await snapshot(other.db)).pane_revisions.length, 0)
 const initial = await snapshot(app.db)
 assert.equal(initial.pane_revisions.length, 1)
 const [draft] = initial.pane_revisions
 assert.deepEqual(initial.pane_activity.map(({ action, subject }) => [action, subject]), [['first-run.prepare', 'revision:' + draft.id]])
 assert.deepEqual(initial.pane_state, [])
 assert.deepEqual(initial.pane_approvals, [])
 await seed(app.db, { ...content, name: 'Subsequent setup' })
 assert.deepEqual(await snapshot(app.db), initial)
 const request = app.request
 assert.equal((await request('/api/pane')).status, 401)
 assert.equal((await request('/preview/' + draft.id + '/home')).status, 303)
 assert.ok(!(await (await request('/site')).text()).includes(company.name))

 const post = (path, body, cookie = '') => request(path, {
  method: 'POST',
  headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
 })
 const owner = await post('/auth/bootstrap', { token: settings.SETUP_TOKEN, displayName: 'Alder owner' })
 assert.equal(owner.status, 303)
 const cookie = owner.headers.get('set-cookie').split(';')[0]
 const data = async () => (await request('/api/pane', { headers: { Cookie: cookie } })).json()
 const workspace = await data()
 assert.equal(workspace.draft.id, draft.id)
 assert.equal(workspace.live, null)
 assert.equal(workspace.people[draft.actor], 'Company setup')
 assert.equal((await post('/api/pane/publish', { revision: draft.id }, cookie)).status, 200)
 const published = await data()
 assert.equal(published.live.id, draft.id)
 assert.equal(published.approvals[0].revision, draft.id)
 assert.equal(published.people[published.approvals[0].actor], 'Alder owner')

 for (const [path, expected] of [
  ['/site', [company.name]],
  ['/site/about', [content.about, 'Theo Alder · Mechanic']],
  ['/site/services', ['Tune-up · 45 min · $75.00', 'Fitting · $0.00']],
  ['/site/hours', ['Monday: 09:00-12:00, 13:00-17:00', 'Sunday: Closed', 'America/Denver']],
  ['/site/contact', [content.address, 'mailto:booking@example.test', 'tel:+13035550100', content.website]],
 ]) {
  const response = await request(path)
  assert.equal(response.status, 200)
  const html = await response.text()
  for (const value of expected) assert.ok(html.includes(value), path + ' should contain ' + value)
 }
 const submitted = await request('/site/contact', {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
   idempotency: crypto.randomUUID(), name: 'Alder customer', email: 'customer@example.test',
   message: 'Can you service a cargo bike?', website: '', 'cf-turnstile-response': 'synthetic-pane-3',
  }),
 })
 assert.equal(submitted.status, 303)
 assert.equal((await (await app.mf.getWorker()).scheduled({ scheduledTime: new Date(), cron: '* * * * *' })).outcome, 'ok')
 assert.equal((await data()).messages[0].message, 'Can you service a cargo bike?')
 assert.equal((await post('/site/visit', { path: 'services' })).status, 204)
 assert.ok((await data()).visits.some(visit => visit.path === 'services' && visit.count === 1))
 const final = await snapshot(app.db)
 await seed(app.db, { ...content, name: 'Third setup' })
 assert.deepEqual(await snapshot(app.db), final)
})
