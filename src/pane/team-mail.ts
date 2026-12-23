// Mail to the people who run the site, about an inquiry waiting in the inbox.
import type { Bindings } from '../auth.server'
import { operatorMail } from '../mail.server.mjs'

export type Operator = { id: string; email: string; display_name: string; role: string }
export type TeamDelivery = 'accepted' | 'suppressed' | 'failed' | 'uncertain'

export const operators = async (db: D1Database) => (await db.prepare("SELECT id,email,display_name,role FROM oa_operators WHERE status='active' ORDER BY created_at,id").all<Operator>()).results
export const siteOwner = (all: Operator[]) => all.find(operator => operator.role === 'owner')

/** One attempt. The words may name the enquirer but never carry their message or contact details. */
export async function mailOperator(env: Bindings, to: Operator, mail: { deliveryId: string; subject: string; words: string }): Promise<TeamDelivery> {
 let sender: ReturnType<typeof operatorMail>
 try { sender = operatorMail(env) } catch { return 'failed' }
 if (!sender || !env.MAIL_FROM?.trim()) return 'failed'
 const text = `${mail.words}\n\nOpen the inbox: ${new URL('/app/inquiries', env.AUTH_ORIGIN).href}`
 const html = `<p>${text.replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]!)).replace(/\n/g, '<br>')}</p>`
 try {
  const result = await sender.send({deliveryId: mail.deliveryId, from: env.MAIL_FROM, to: [to.email], subject: mail.subject, text, html, headers: {}})
  return result.status === 'accepted' ? 'accepted' : result.status === 'development' ? 'suppressed' : result.status === 'uncertain' ? 'uncertain' : 'failed'
 } catch (error) {
  return error instanceof Error && error.name === 'MailValidationError' ? 'failed' : 'uncertain'
 }
}
