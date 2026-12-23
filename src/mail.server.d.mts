import type { MailSender } from './modules/operator-auth/index.mjs'
import type { Bindings } from './auth.server'
export function operatorMail(env: Bindings): MailSender | undefined
export function stopMail(env: Bindings, email: string): Promise<boolean>
export function operatorAuthMail(env: Bindings): MailSender | undefined
export const optedOut: 'business_mail_recipient_opted_out'
