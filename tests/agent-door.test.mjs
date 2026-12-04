import assert from 'node:assert/strict'
import { randomUUID, webcrypto } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { accessToken, autonomousPolicy, policyEnvelope, signJws } from '../src/modules/agent-door/conformance/crypto.mjs'
import { createOperatorAuth } from '../src/modules/operator-auth/index.mjs'
import { agentAttributionFixture } from './agent-attribution-fixture.mjs'
import { origin, runtime, settings } from './runtime.mjs'

const surface = JSON.parse(await readFile('agent-surface.json', 'utf8'))
const site = JSON.parse(await readFile('fixtures/static-site.json', 'utf8'))

test('Pane MCP challenges anonymous clients and lists the declared tools for a consented owner sponsor', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const issuer = 'https://business.example.test'
  const signer = { issuer, installationId: randomUUID(), kid: 'pane-test', privateKey: pair.privateKey }
  const keys = { [signer.kid]: await webcrypto.subtle.exportKey('jwk', pair.publicKey) }
  const email = settings.OWNER_EMAIL
  const context = {
    origin, signer, surface, revision: 0, seq: 0, business: randomUUID(),
    person: { sub: randomUUID(), email }, agentId: randomUUID(), consent: randomUUID(),
  }
  const app = await runtime({ bindings: {
    RER_OWNER_CLAIM_ISSUER: issuer,
    RER_OWNER_CLAIM_INSTALLATION_ID: signer.installationId,
    RER_OWNER_CLAIM_PUBLIC_KEYS: JSON.stringify(keys),
    RER_BUSINESS_TRUST: JSON.stringify({ v: 1, issuer, audience: origin, subject: signer.installationId, keys, email }),
  } })
  const post = (path, body, headers = {}) => app.request(path, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body), redirect: 'manual',
  })
  const rpc = (method, headers, params) => post('/mcp', { jsonrpc: '2.0', id: 1, method, params }, headers)
  try {
    const anonymous = await rpc('tools/list')
    assert.equal(anonymous.status, 401)
    const metadataPath = '/.well-known/oauth-protected-resource/mcp'
    assert.equal(anonymous.headers.get('www-authenticate'), `Bearer resource_metadata="${origin}${metadataPath}"`)
    const metadata = await app.request(metadataPath)
    assert.equal(metadata.status, 200)
    assert.deepEqual(await metadata.json(), {
      resource: origin + '/mcp', authorization_servers: [issuer],
      scopes_supported: ['pages:read', 'status:read'], bearer_methods_supported: ['header'],
    })

    const claimed = await post('/auth/bootstrap', { token: settings.SETUP_TOKEN, displayName: 'Pane owner' })
    assert.equal(claimed.status, 303)
    const Cookie = claimed.headers.get('set-cookie').split(';')[0]
    assert.equal((await rpc('tools/list', { Cookie })).status, 401)
    const setup = await app.request('/setup', {
      method: 'POST', headers: { Cookie, Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'confirm=yes', redirect: 'manual',
    })
    assert.equal(setup.status, 303)

    const iat = Math.floor(Date.now() / 1000)
    const businessSettings = await signJws(pair.privateKey, signer.kid, 'rer-business-settings+jwt', {
      v: 1, iss: issuer, aud: origin, sub: signer.installationId, business: context.business,
      email, owner_id: context.person.sub, jti: randomUUID(), iat, exp: iat + 300,
      rev: 1, values: {}, logo: null, team: null,
    })
    const paired = await post('/api/rer/business-settings', { settings: businessSettings })
    assert.equal(paired.status, 200)
    const policy = await policyEnvelope(context, autonomousPolicy())
    assert.equal((await post('/api/rer/agent-policy', { policy: policy.policy })).status, 200)
    const Authorization = 'Bearer ' + await accessToken(context)
    const discovery = await rpc('tools/list', { Authorization })
    assert.equal(discovery.status, 200)
    assert.deepEqual((await discovery.json()).result.tools.map(tool => tool.name).sort(), surface.tools.map(tool => tool.name).sort())

    const prepared = await post('/api/pane/prepare', { site }, { Cookie })
    assert.equal(prepared.status, 200)
    const draft = await prepared.json()
    const native = await app.request('/api/pane/pages', { headers: { Cookie } })
    assert.equal(native.status, 200)
    const inventory = await native.json()
    const call = async name => {
      const response = await rpc('tools/call', { Authorization }, { name, arguments: {} })
      assert.equal(response.status, 200)
      const payload = (await response.json()).result
      assert.equal(payload.isError, false)
      return payload.structuredContent
    }
    assert.deepEqual(await call('pane.sites.status'), { draft: draft.id, live: null, unpublishedChanges: true })
    assert.deepEqual(await call('pane.pages.list'), {
      revision: inventory.revision,
      pages: inventory.pages.map(({ id, slug, title }) => ({ id: id ?? slug, slug, title })),
    })
    const withoutConsent = 'Bearer ' + await accessToken(context, { consent: null })
    assert.equal((await rpc('tools/list', { Authorization: withoutConsent })).status, 401)
    const limited = 'Bearer ' + await accessToken(context, { scope: 'status:read' })
    assert.equal((await rpc('tools/call', { Authorization: limited }, { name: 'pane.pages.list', arguments: {} })).status, 403)
  } finally {
    await app.mf.dispose()
  }
})

for (const formerOwner of [true, false]) {
  const subjectKind = formerOwner ? 'former owner' : 'ordinary actor'
  test(`Native person export and erasure cover the ${subjectKind}'s MCP sponsorship, approval and review`, async () => {
    const app = await runtime({ isolatedLive: !formerOwner })
    const { db } = app
    const post = (path, body, cookie) => app.request(path, {
      method: 'POST', headers: { Origin: origin, Cookie: cookie ?? '', 'Content-Type': 'application/json' },
      body: JSON.stringify(body), redirect: 'manual',
    })
    const inviteRequest = cookie => new Request(origin + '/auth/invite', {
      method: 'POST', headers: { Origin: origin, Host: new URL(origin).host, Cookie: cookie ?? '' },
    })
    let delivery
    const auth = createOperatorAuth({
      db, config: { ...settings, origin, local: true }, clientIp: () => '127.0.0.1',
      mailSender: { send: async value => { delivery = value; return { status: 'accepted', provider: 'test-network-edge' } } },
    })
    const consume = async () => {
      const link = new URL(delivery.text.match(/http:\/\/[^\s]+/)[0])
      const response = await post('/auth/confirm', { token: link.searchParams.get('token') })
      assert.equal(response.status, 303)
      return response.headers.get('set-cookie').split(';')[0]
    }
    const signIn = async email => {
      await auth.requestMagicLink(inviteRequest(), { email, returnTo: '/app' })
      return consume()
    }
    const actor = email => db.prepare('SELECT id,email,display_name AS name FROM oa_operators WHERE email=?').bind(email).first()
    try {
      const boot = await post('/auth/bootstrap', { token: settings.SETUP_TOKEN, displayName: 'Original owner' })
      assert.equal(boot.status, 303)
      let ownerCookie = await signIn(settings.OWNER_EMAIL)
      const teammateEmail = 'privacy-member@example.test'
      await auth.invite(inviteRequest(ownerCookie), { email: teammateEmail, displayName: 'Synthetic member', role: 'member' })
      const teammateCookie = await consume()
      const owner = await actor(settings.OWNER_EMAIL)
      const teammate = await actor(teammateEmail)
      const subject = formerOwner ? owner : teammate
      const peer = formerOwner ? teammate : owner
      const history = await agentAttributionFixture(db, subject, peer)
      if (formerOwner) {
        const transfer = await post('/api/pane/ownership/transfer', {
          operatorId: teammate.id, email: teammate.email, confirm: 'transfer-ownership',
        }, ownerCookie)
        assert.equal(transfer.status, 200)
        ownerCookie = await signIn(teammateEmail)
      }

      const exportPath = '/api/pane/privacy/export'
      assert.equal((await post(exportPath, { email: subject.email }, await signIn(subject.email))).status, 403)
      const exported = await post(exportPath, { email: subject.email }, ownerCookie)
      assert.equal(exported.status, 200, exported.ok ? undefined : (await exported.clone().json()).error)
      assert.equal(exported.headers.get('content-disposition'), 'attachment; filename="pane-person.json"')
      const json = await exported.text()
      for (const value of [...history.privateValues, settings.SESSION_SECRET, settings.SETUP_TOKEN, teammateCookie.split('=')[1]]) {
        assert.equal(json.includes(value), false, 'Export omits private credential and replay material')
      }
      const attribution = JSON.parse(json).mcpAttribution
      const { unrelated, ...affected } = history.decisions
      assert.deepEqual(attribution.decisions.map(row => row.id).sort(), Object.values(affected).sort())
      assert.equal(attribution.decisions.find(row => row.id === affected.sponsored).sponsored, 1)
      assert.equal(attribution.decisions.find(row => row.id === affected.execution).approved, 1)
      assert.deepEqual(attribution.approvals.map(row => [row.id, row.sponsored, row.approved]), [[history.approval, 0, 1]])
      assert.deepEqual(attribution.reviews.map(row => [row.id, row.sponsored, row.reviewed]), [[history.review, 0, 1]])
      assert.ok(attribution.events.some(row => row.id === history.event))
      assert.equal(attribution.agents.length, 1)

      const path = formerOwner ? '/api/pane/people/erase' : '/api/pane/privacy/erase'
      const body = formerOwner ? { id: subject.id, confirm: 'erase-person' } : { email: subject.email, confirm: 'erase-person-data' }
      const readAudit = async () => (await db.prepare('SELECT id,row FROM agent_door_audit ORDER BY sequence').all()).results
      const before = await readAudit()
      const readEpoch = async () => (await db.prepare('SELECT epoch FROM rer_portability_state WHERE id=1').first())?.epoch ?? 0
      const epoch = await readEpoch()
      await db.prepare(`CREATE TRIGGER synthetic_abort_mcp_erasure BEFORE UPDATE ON agent_door_reviews
        BEGIN SELECT RAISE(ABORT,'synthetic mcp erasure failure'); END`).run()
      assert.ok((await post(path, body, ownerCookie)).status >= 400)
      assert.deepEqual(await readAudit(), before, 'MCP audit and backup fence roll back with the failed erasure')
      assert.equal(await readEpoch(), epoch)
      assert.ok(await actor(subject.email), 'The native account is also preserved on failure')
      assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM agent_door_replay_aliases').first()).n, 0)
      await db.prepare('DROP TRIGGER synthetic_abort_mcp_erasure').run()

      const erased = await post(path, body, ownerCookie)
      assert.equal(erased.status, 200, await erased.clone().text())
      const after = await readAudit()
      assert.deepEqual(after.find(row => row.id === unrelated), before.find(row => row.id === unrelated))
      const tombstones = after.filter(row => row.id !== unrelated).map(row => JSON.parse(row.row).tombstone?.erasure_id)
      assert.ok(tombstones.every(id => id && id === tombstones[0]), 'All linked records share one operation')
      assert.ok(await readEpoch() > epoch)
      assert.equal(await actor(subject.email), null)
      const redacted = await db.prepare('SELECT marked_by FROM agent_door_reviews WHERE id=?').bind(history.review).first()
      assert.equal(redacted.marked_by, null)
      const marks = await db.prepare('SELECT approvals,result FROM agent_door_approvals WHERE id=?').bind(history.approval).first()
      assert.ok(!JSON.stringify(marks).includes(subject.id))
      const replay = await db.prepare('SELECT key,outcome FROM agent_door_calls WHERE decision_id=?').bind(affected.approved).first()
      assert.equal(replay.key, 'erased:' + affected.approved)
      assert.equal(JSON.parse(replay.outcome).code, 'subject_erased')
      assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM agent_door_replay_aliases').first()).n, 1)
      const event = await db.prepare('SELECT event FROM agent_door_events WHERE id=?').bind(history.event).first()
      assert.equal(JSON.parse(event.event).tombstone.erasure_id, tombstones[0])
      const again = await post(exportPath, { email: subject.email }, ownerCookie)
      assert.equal(again.status, 200)
      for (const records of Object.values((await again.json()).mcpAttribution)) assert.deepEqual(records, [])
    } finally {
      await app.mf.dispose()
    }
  })
}
