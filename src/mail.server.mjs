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
