// Mail to the people who run the site, about an inquiry waiting in the inbox.
import type { Bindings } from '../auth.server'
import { operatorMail } from '../mail.server.mjs'

export type Operator = { id: string; email: string; display_name: string; role: string }
export type TeamDelivery = 'accepted' | 'suppressed' | 'failed' | 'uncertain'

export const operators = async (db: D1Database) => (await db.prepare("SELECT id,email,display_name,role FROM oa_operators WHERE status='active' ORDER BY created_at,id").all<Operator>()).results
export const siteOwner = (all: Operator[]) => all.find(operator => operator.role === 'owner')

/** Whether mail really leaves this installation. */
export const mailOn = (env: Bindings) => env.RER_DEMO !== '1' && env.AUTH_LOCAL !== 'true' && !!env.MAIL_FROM?.trim() && !!env.MAIL_PROVIDER && !['none', 'development'].includes(env.MAIL_PROVIDER)
export const inboxLink = (env: Bindings) => `Open the inbox: ${new URL('/app/inquiries', env.AUTH_ORIGIN).href}`

/** The words may name the enquirer but never carry their message or contact details. */
export const mailOperator = (env: Bindings, to: Operator, mail: { deliveryId: string; subject: string; words: string }) =>
 mailTeam(env, to.email, {deliveryId: mail.deliveryId, subject: mail.subject, text: `${mail.words}\n\n${inboxLink(env)}`})

/** One attempt. */
export async function mailTeam(env: Bindings, to: string, mail: { deliveryId: string; subject: string; text: string; replyTo?: string }): Promise<TeamDelivery> {
 let sender: ReturnType<typeof operatorMail>
 try { sender = operatorMail(env) } catch { return 'failed' }
 if (!sender || !env.MAIL_FROM?.trim()) return 'failed'
 const html = `<p>${mail.text.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]!)).replace(/\n/g, '<br>')}</p>`
 try {
  const result = await sender.send({...mail, from: env.MAIL_FROM, to: [to], html, headers: {}})
  return result.status === 'accepted' ? 'accepted' : result.status === 'development' ? 'suppressed' : result.status === 'uncertain' ? 'uncertain' : 'failed'
 } catch (error) {
  return error instanceof Error && error.name === 'MailValidationError' ? 'failed' : 'uncertain'
 }
}
