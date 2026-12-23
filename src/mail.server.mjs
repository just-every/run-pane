import { createMailSender } from './modules/mail/index.mjs'

const disabledSender = Object.freeze({
 async send() {
  return { status: 'rejected', provider: 'none', providerMessageId: null, code: 'mail_off' }
 },
})

const mailOff = env => env.MAIL_PROVIDER === 'none' && env.RER_DEMO !== '1'

export function operatorAuthMail(env) {
 return mailOff(env) ? undefined : operatorMail(env)
}

/** Tell the Business's mail service that a person wants no more mail from the company, whichever tool writes.
 * It keeps the address for good. True only when it said so. */
export async function stopMail(env, email) {
 const url = new URL('/api/managed-mail/outside/opt-outs', env.MAIL_RELAY_URL)
 const answer = await fetch(url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000),
  headers: { Authorization: 'Bearer ' + env.MAIL_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ emails: [email] }) }).catch(() => null)
 const said = answer?.status === 200 ? await answer.json().catch(() => null) : null
 return !!said && !said.invalid?.length
}

export function operatorMail(env) {
 if (mailOff(env)) return disabledSender
 if (env.RER_DEMO === '1' || env.AUTH_LOCAL === 'true') {
  return createMailSender({ provider: 'development', mode: 'development' })
 }
 if (!env.MAIL_PROVIDER || env.MAIL_PROVIDER === 'development') return undefined
 return {
  async send(message) {
   const sender = createMailSender({ provider: env.MAIL_PROVIDER, mode: 'production', apiKey: env.MAIL_API_KEY, ...(env.MAIL_PROVIDER === 'rer' ? { relayUrl: env.MAIL_RELAY_URL } : {}), ...(env.MAIL_PROVIDER === 'cloudflare' ? { accountId: env.MAIL_ACCOUNT_ID } : {}) })
   const result = await sender.send(message)
   if (env.MAIL_PROVIDER !== 'rer' || message.kind === undefined || result.code !== 'provider_rejected') return result
   // An older relay refuses a message that names its kind, and a refused message was not sent. It goes once more, as it always went.
   const { kind: _, ...unnamed } = message
   return sender.send(unnamed)
  },
 }
}
