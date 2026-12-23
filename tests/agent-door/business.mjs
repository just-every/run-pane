import { randomBytes, randomUUID, webcrypto } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { ownerSigninDigest } from '../../src/modules/operator-auth/owner-signin-grant.mjs'
import { accessToken, autonomousPolicy, policyEnvelope, renewalEnvelope, signJws, seconds } from '../../src/modules/agent-door/conformance/crypto.mjs'

const surface = JSON.parse(await readFile(new URL('../../agent-surface.json', import.meta.url), 'utf8'))

/** A synthetic Business key ring: the Worker bindings that trust it, for runtime({bindings}). */
export async function businessRing(origin = 'http://127.0.0.1:8787') {
  const kid = randomUUID(), installationId = randomUUID(), issuer = `https://synthetic-business-${randomUUID()}.invalid`
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const { kty, crv, x, y } = await webcrypto.subtle.exportKey('jwk', pair.publicKey)
  const publicKeys = { [kid]: { kty, crv, x, y, kid, alg: 'ES256', use: 'sig' } }
  const signer = { issuer, installationId, kid, privateKey: pair.privateKey }
  const vars = { RER_OWNER_CLAIM_ISSUER: issuer, RER_OWNER_CLAIM_INSTALLATION_ID: installationId, RER_OWNER_CLAIM_APP_ORIGIN: origin, RER_OWNER_CLAIM_PUBLIC_KEYS: JSON.stringify(publicKeys) }
  return { signer, vars }
}

/** Pairs the installation with the Business (owner, plus `team` people who already hold native Pane accounts), adopts an
 * autonomous policy and returns a company agent's MCP door per sponsor: `call` for the owner, `as(email)` for a member.
 * `now` is the Business's clock, for a Worker whose clock a test moves. */
export async function companyAgent(a, { signer }, { email = 'owner@example.test', business = 'synthetic-business', team = [], beforePolicy, now } = {}) {
  const sub = `person-${randomUUID()}`, iat = seconds(now), members = team.map(address => ({ id: `person-${randomUUID()}`, email: address, name: address.split('@')[0], role: 'member', invite: 1 }))
  const settings = await signJws(signer.privateKey, signer.kid, 'rer-business-settings+jwt', { v: 1, iss: signer.issuer, aud: a.origin, sub: signer.installationId, business, email, owner_id: sub,
    jti: randomUUID(), iat, exp: iat + 300, rev: 1, values: {}, logo: null, team: members.length ? members : null })
  const paired = await a.post('/api/rer/business-settings', { settings })
  if (!paired.ok) throw new Error(`Business pairing refused: HTTP ${paired.status} ${await paired.text()}`)
  const base = { now, signer, origin: a.origin, business, revision: 0, seq: 0, person: { sub, email }, agentId: `company-agent-${randomUUID().slice(0, 8)}`, surface, consent: randomUUID() }
  await beforePolicy?.()
  const { policy } = await policyEnvelope(base, autonomousPolicy())
  const adopted = await a.post('/api/rer/agent-policy', { policy })
  if (!adopted.ok) throw new Error(`Policy adoption refused: HTTP ${adopted.status} ${await adopted.text()}`)
  let id = 0
  // An agent acts for one sponsor: each person's agent is its own.
  const door = (person, agentId) => {
    // Reuse one signed credential across discovery, calls and native role changes.
    const connect = async (claims = {}) => {
      const bearer = await accessToken({ ...base, person, agentId }, claims)
      const exchange = async (method, params = {}, version = '2025-06-18') => {
        const modern = version === '2026-07-28'
        if (modern) params = { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': version } }
        const response = await a.request('/mcp', { method: 'POST', headers: { origin: a.origin, accept: 'application/json, text/event-stream', 'content-type': 'application/json',
          'mcp-protocol-version': version, ...(modern ? { 'mcp-method': method, 'mcp-name': params.name } : {}), authorization: `Bearer ${bearer}` }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })
        return { status: response.status, body: await response.json() }
      }
      const rpc = async (method, params) => {
        const { status, body } = await exchange(method, params)
        if (body.error) return { isError: true, status, error: body.error.data?.code ?? body.error.message }
        return body.result
      }
      const call = async (name, args) => {
        const result = await rpc('tools/call', { name, arguments: args })
        if (result.status) return result
        const approval = result._meta?.['com.runeditrun/approval'] ?? result._meta?.['com.runeditrun/error']?.approval
        if (approval) return { pending: approval.id, asked: result._meta?.['com.runeditrun/error']?.business_request?.arguments }
        return result.isError ? { isError: true, error: result._meta?.['com.runeditrun/error']?.code ?? result.content?.[0]?.text, result } : result.structuredContent
      }
      return { rpc, call, exchange }
    }
    const call = async (name, args = {}, claims) => (await connect(claims)).call(name, args)
    const issue = async claims => {
      const { call, rpc } = await connect(claims)
      call.list = async () => {
        const result = await rpc('tools/list')
        if (result.status) return result
        return { cacheScope: result.cacheScope, names: result.tools.map(t => t.name).sort() }
      }
      return call
    }
    return Object.assign(call, { connect, issue })
  }
  const call = door({ sub, email }, base.agentId)
  call.as = address => door({ sub: members.find(member => member.email === address).id, email: address }, `company-agent-${randomUUID().slice(0, 8)}`)
  let revision = 1
  let adoptedPayload
  const push = async ({ payload, policy }) => {
    const r = await a.post('/api/rer/agent-policy', { policy })
    if (!r.ok) throw new Error('Policy refused: ' + r.status)
    adoptedPayload = payload
  }
  call.policy = async (document, options = {}) => push(await policyEnvelope(base, document, { revision: ++revision, seq: revision, ...options }))
  // The Business signs the same policy again when its five-minute envelope runs out.
  call.renew = async () => push(await renewalEnvelope(base, adoptedPayload))
  call.revoke = () => call.policy(autonomousPolicy(), { revoked: { agents: [], consents: [base.consent] } })
  call.retire = async ({ jti, exp }) => {
    const iat = seconds(now)
    const revocation = await signJws(signer.privateKey, signer.kid, 'rer-agent-access-revocation+jwt', {
      iss: signer.issuer, aud: a.origin, installation_id: signer.installationId, business, token_id: jti, token_exp: exp, iat, exp: iat + 300 })
    const r = await a.post('/api/rer/agent-access/revoke', { revocation })
    if (!r.ok) throw new Error('Token retirement refused: ' + r.status)
  }
  let settingsRevision = 1
  call.settings = async (installationId = signer.installationId, stop = false) => {
    const iat = seconds(now)
    const update = await signJws(signer.privateKey, signer.kid, 'rer-business-settings+jwt', {
      v: 1, iss: signer.issuer, aud: a.origin, sub: installationId, business, email, owner_id: sub,
      jti: randomUUID(), iat, exp: iat + 300, rev: ++settingsRevision, values: {}, logo: null, team: null, ...(stop ? { detached: true } : {}) })
    const r = await a.post('/api/rer/business-settings', { settings: update })
    if (!r.ok) throw new Error('Settings refused: ' + r.status)
  }
  // What the Business itself reads: a request it was told of, and the lasting yeses of its owner.
  const pull = async (path, type, claims) => {
    const iat = seconds(now)
    const r = await a.request(path, { method: 'POST', headers: { 'content-type': 'application/json', 'rer-business-today': 'v1', 'rer-native-approval-owner-authority': 'v1', 'rer-native-approval-policy-change': 'v1' },
      body: JSON.stringify({ pull: await signJws(signer.privateKey, signer.kid, type, { v: 1, iss: signer.issuer, aud: a.origin, sub: signer.installationId, business, owner: sub, jti: randomUUID(), iat, exp: iat + 60, ...claims }) }) })
    return r.ok ? r.json() : { status: r.status }
  }
  call.today = asked => pull('/api/rer/native-approval-read', 'rer-native-approval-read+jwt', { manager: asked.actor, approval: asked.id, decision: asked.decision })
  call.standing = async () => (await pull('/api/rer/standing-approvals-read', 'rer-standing-approvals-read+jwt', {})).standing
  call.stop = () => call.settings(signer.installationId, true)
  // Open in the Business: its one-time row in Pane's store, its signed statement, and the two forms the owner's browser sends.
  call.open = async db => {
    const openId = `business_open:${randomUUID()}`, token = randomBytes(32).toString('base64url'), at = Date.now(), iat = seconds(at)
    await db.prepare('INSERT INTO oa_business_opens(id,token_hash,operator_id,operator_version,created_at,expires_at,issuer_origin,tool_origin) SELECT ?,?,o.id,o.version,?,?,?,? FROM oa_operators o JOIN oa_bootstrap b ON b.claim_id=o.id')
      .bind(openId, await ownerSigninDigest(token), at, at + 60000, signer.issuer, a.origin).run()
    const signed = await signJws(signer.privateKey, signer.kid, 'rer-business-open+jwt', { v: 1, iss: signer.issuer, aud: a.origin, installationId: signer.installationId, sub, jti: openId, iat, exp: iat + 60 })
    const form = async (path, origin, fields, cookie, status) => {
      const r = await a.request(path, { method: 'POST', redirect: 'manual', headers: { origin, 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams({ ...fields, signed }).toString() })
      if (r.status !== status) throw new Error(`Open refused at ${path}: HTTP ${r.status} ${await r.text()}`)
      return r.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    }
    return form('/auth/owner-signin', a.origin, { businessOpen: openId }, await form('/auth/business-open', signer.issuer, { token }, '', 200), 303)
  }
  return call
}
