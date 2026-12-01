import type { MailMessage, MailSender } from './modules/operator-auth/index.mjs'
import type { Bindings } from './auth.server'
export function operatorMail(env: Bindings): {send(message: MailMessage & {replyTo?: string}): ReturnType<MailSender['send']>} | undefined
export function operatorAuthMail(env: Bindings): MailSender | undefined
