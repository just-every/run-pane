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
   if (env.MAIL_PROVIDER === 'rer') return relayed(env, message)
   return createMailSender({ provider: env.MAIL_PROVIDER, mode: 'production', apiKey: env.MAIL_API_KEY, ...(env.MAIL_PROVIDER === 'cloudflare' ? { accountId: env.MAIL_ACCOUNT_ID } : {}) }).send(message)
  },
 }
}

/** The company relay's own word for a person who opted out. It sent nothing. */
export const optedOut = 'business_mail_recipient_opted_out'
async function relayed(env, message) {
 let forbidden
 const sender = createMailSender({ provider: 'rer', mode: 'production', apiKey: env.MAIL_API_KEY, relayUrl: env.MAIL_RELAY_URL }, { fetch: async (url, init) => {
  const response = await globalThis.fetch(url, init)
  forbidden = response.status === 403 ? response.clone() : undefined
  return response
 } })
 // The shared module never reads a refusal. Only this one fixed word is looked for, and nothing else of the answer is kept.
 const send = async mail => {
  const result = await sender.send(mail)
  return result.code === 'provider_rejected' && (await forbidden?.text().catch(() => ''))?.includes(`"${optedOut}"`) ? { ...result, code: optedOut } : result
 }
 // The relay finds what became of a mail by its address and this key. Pane's own mails have one id each.
 const keyed = /^pane-[A-Za-z0-9._:-]{1,195}$/.test(message.deliveryId) ? { messageKey: message.deliveryId, ...message } : message
 const result = await send(keyed)
 if (message.kind === undefined || result.code !== 'provider_rejected') return result
 // An older relay refuses a message that names its kind, and a refused message was not sent. It goes once more, as it always went.
 const { kind: _, ...unnamed } = keyed
 return send(unnamed)
}
