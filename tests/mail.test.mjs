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

test('a message says what it is, and none is lost where a relay or provider does not know that', async () => {
 const original = globalThis.fetch;
 let sent = [], answer = () => 202, refusal = {messageId:'synthetic-pane-1',id:'synthetic-pane-1'};
 globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  sent.push(body);
  return new Response(JSON.stringify(refusal), {status: answer(body)});
 };
 let last;
 const send = async (provider, kind) => {
  sent = [];
  const result = last = await operatorMail({MAIL_PROVIDER:provider, MAIL_API_KEY:'synthetic-pane-3', MAIL_RELAY_URL:'https://relay.example.test/send'})
   .send({deliveryId:'synthetic-pane-2', from:'sender@example.test', to:['recipient@example.test'], subject:'Thank you', text:'We have your request.', headers:{}, ...(kind ? {kind} : {})});
  return [result.status, ...sent.map(body => body.kind ?? 'none')];
 };
 try {
  assert.deepEqual(await send('rer', 'transactional'), ['accepted', 'transactional']);
  assert.deepEqual(await send('rer'), ['accepted', 'none']);
  answer = body => body.kind ? 400 : 202;
  assert.deepEqual(await send('rer', 'auth'), ['accepted', 'auth', 'none']);
  // A message that may have left is never sent twice.
  answer = () => 503;
  assert.deepEqual(await send('rer', 'auth'), ['uncertain', 'auth']);
  // Told that the person opted out, Pane passes that on and does not ask again without the kind.
  answer = () => 403; refusal = {error:'business_mail_recipient_opted_out'};
  assert.deepEqual(await send('rer', 'transactional'), ['rejected', 'transactional']);
  assert.equal(last.code, 'business_mail_recipient_opted_out');
  refusal = {error:'business_mail_off', detail:'synthetic-pane-9'};
  assert.deepEqual(await send('rer'), ['rejected', 'none']);
  assert.equal(last.code, 'provider_rejected', 'Nothing else of a refusal is passed on');
  answer = () => 200; refusal = {messageId:'synthetic-pane-1',id:'synthetic-pane-1'};
  assert.deepEqual(await send('resend', 'transactional'), ['accepted', 'none']);
  answer = () => 202;
  assert.deepEqual(await send('sendgrid', 'transactional'), ['accepted', 'none']);
 } finally {globalThis.fetch = original;}
});
