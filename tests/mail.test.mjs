import {test} from 'node:test';
import assert from 'node:assert/strict';
import {operatorMail} from '../src/mail.server.mjs';

test('operator mail submits to the configured managed relay and suppresses development delivery', async () => {
 const original = globalThis.fetch;
 const requests = [];
 globalThis.fetch = async (url, init) => {
  requests.push({url, init});
  return new Response(JSON.stringify({messageId:'synthetic-pane-1',id:'synthetic-pane-1'}), {status: url.includes('resend.com') ? 200 : 202});
 };
 const message = {deliveryId:'synthetic-pane-2', from:'sender@example.test', to:['recipient@example.test'], subject:'Pane enquiry', text:'A synthetic enquiry', headers:{}};
 try {
  const env = {MAIL_PROVIDER:'rer', MAIL_API_KEY:'synthetic-pane-3', MAIL_RELAY_URL:'https://relay.example.test/send'};
  const result = await operatorMail(env).send(message);
  assert.equal(result.status, 'accepted');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, env.MAIL_RELAY_URL);
  assert.equal(requests[0].init.headers.Authorization, 'Bearer synthetic-pane-3');
  assert.equal(JSON.parse(requests[0].init.body).to, 'recipient@example.test');
  assert.equal(Object.hasOwn(JSON.parse(requests[0].init.body), 'from'), false);
  for (const local of [{AUTH_LOCAL:'true'}, {RER_DEMO:'1'}]) {
   assert.equal((await operatorMail({...env,...local}).send(message)).status, 'development');
  }
  assert.equal(requests.length, 1);
  await assert.rejects(operatorMail({...env,MAIL_RELAY_URL:''}).send(message), {code:'rer_relay_url_required'});
  assert.equal(requests.length, 1);
  const direct = await operatorMail({...env,MAIL_PROVIDER:'resend'}).send(message);
  assert.equal(direct.status, 'accepted');
  assert.equal(requests[1].url, 'https://api.resend.com/emails');
 } finally {globalThis.fetch = original;}
});

test('the hosted owner-mail proof distinguishes an empty binding, explicit mail-off, and recorder acceptance', async () => {
 const { runtime, settings } = await import('./runtime.mjs')
 const { mailProofSignature } = await import('@runeditrun/rer/internal/modules/operator-auth/mail-proof.mjs')
 const { randomBytes, randomUUID } = await import('node:crypto')
 const origin = 'https://pane.example.test'
 const relay = 'https://127.0.0.1:24443/api/managed-mail/send'
 const path = '/auth/rer-mail-proof'
 const versionId = randomUUID()
 const fingerprint = 'synthetic-pane-deployment'
 const messageId = '<pane-owner-proof@recorder.invalid>'
 const deliveries = []
 for (const [provider, availability] of [['', 'unverifiable'], ['none', 'none'], ['rer', 'available']]) {
  const before = deliveries.length
  const app = await runtime({
   bindings: {
    AUTH_ORIGIN: origin, AUTH_LOCAL: 'false', MAIL_PROVIDER: provider, MAIL_RELAY_URL: relay,
    MAIL_API_KEY: 'synthetic-pane-fixture', RER_DEPLOY_FINGERPRINT: fingerprint,
    RER_DEPLOY_VERSION: '0.1.6', RER_VERSION: {id: versionId},
   },
   outboundService: async request => {
    assert.equal(request.url, relay)
    assert.equal(request.method, 'POST')
    deliveries.push(await request.json())
    return Response.json({messageId}, {status: 202})
   },
  })
  try {
   const proofHeaders = {'rer-mail-proof': 'rer-mail-proof/1'}
   const capability = await app.request(origin + path, {method: 'HEAD', headers: proofHeaders})
   assert.equal(capability.status, 200)
   assert.equal(capability.headers.get('rer-mail-proof'), 'rer-mail-proof/1')
   assert.equal(capability.headers.get('rer-mail-proof-availability'), availability)
   const nonce = randomBytes(32).toString('base64url'), expiresAt = Date.now() + 45000
   const signature = await mailProofSignature(settings.SESSION_SECRET, {origin, fingerprint, versionId, nonce, expiresAt})
   const send = body => app.request(origin + path, {
    method: 'POST', headers: {...proofHeaders, Origin: origin, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
   })
   const rejected = await send({nonce, expiresAt, signature: 'invalid'})
   assert.equal(rejected.status, 403)
   assert.equal(deliveries.length, before)
   const response = await send({nonce, expiresAt, signature})
   assert.equal(response.status, 200)
   assert.deepEqual(await response.json(), {
    protocol: 'rer-mail-proof/1', versionId, version: '0.1.6',
    ...(provider === 'rer' ? {status: 'accepted', mode: 'recorder', providerMessageId: messageId} : {status: availability}),
   })
   assert.equal(deliveries.length, before + (provider === 'rer' ? 1 : 0))
   if (provider === 'rer') {
    assert.equal(deliveries.at(-1).to, settings.OWNER_EMAIL)
    assert.equal(deliveries.at(-1).subject, 'Run Edit Run mail check')
   }
  } finally { await app.mf.dispose() }
 }
})
