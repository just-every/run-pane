import assert from 'node:assert/strict'
import { randomUUID, webcrypto } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { accessToken, autonomousPolicy, policyEnvelope, signJws } from '../src/modules/agent-door/conformance/crypto.mjs'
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
