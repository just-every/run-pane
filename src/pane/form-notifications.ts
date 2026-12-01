import type { Bindings } from '../auth.server'
import { operatorMail } from '../mail.server.mjs'
import type { Site } from './model'
import { escape } from './ui/kit'

export const maxNotificationRecipients = 10
export const defaultContactFormId = 'native:contact'

export function normalizeNotificationRecipients(value: unknown): string[] | undefined {
 if (value === undefined) return undefined
 if (!Array.isArray(value) || value.length > maxNotificationRecipients) throw Error(`Enter up to ${maxNotificationRecipients} notification email addresses.`)
 const recipients = new Map<string, string>()
 for (const raw of value) {
  if (typeof raw !== 'string') throw Error('Enter valid notification email addresses.')
  const address = raw.trim(), [local, domain, extra] = address.split('@')
  if (!local || !domain || extra !== undefined || local.length > 64 || address.length > 254 ||
   /[\s\x00-\x1f\x7f<>(),:;"\\]|^\.|\.\.|\.$/.test(local) ||
   !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(domain)) throw Error('Enter valid notification email addresses.')
  const key = address.toLowerCase()
  if (!recipients.has(key)) recipients.set(key, address)
 }
 return recipients.size ? [...recipients.values()] : undefined
}

export function notificationRecipientsFromForm(value: unknown) {
 return normalizeNotificationRecipients(typeof value === 'string' ? value.split(/[\n,]/).map(address => address.trim()).filter(Boolean) : value)
}

export function notificationSettings(site?: Site | null) {
 return JSON.stringify([site?.contactNotificationRecipients ?? [], (site?.forms ?? [])
  .filter(form => form.notificationRecipients?.length)
  .sort((a, b) => a.id.localeCompare(b.id))
  .map(form => [form.id, form.notificationRecipients])])
}

export type NotificationStatus = 'pending' | 'sending' | 'accepted' | 'failed' | 'uncertain' | 'suppressed'
export type FormNotification = { recipient: string; status: NotificationStatus; provider?: string; providerMessageId?: string | null }

export function pendingNotifications(recipients?: string[]) {
 return recipients?.length ? JSON.stringify(recipients.map(recipient => ({recipient, status: 'pending'}))) : null
}

/** Claim each address once, keeping the first receipt's settings across retries. */
export async function deliverFormNotifications(env: Bindings, id: string) {
 const pending = await env.DB.prepare(`SELECT entry.key AS position FROM pane_messages AS message, json_each(message.notifications) AS entry
  WHERE message.id=? AND json_extract(entry.value,'$.status')='pending'`).bind(id).all<{position: number}>()
 await Promise.all(pending.results.map(async ({position}) => {
  const path = `$[${position}]`
  const row = await env.DB.prepare(`UPDATE pane_messages SET notifications=json_set(notifications,?,'sending')
   WHERE id=? AND json_extract(notifications,?)='pending'
   RETURNING email, json_extract(notifications,?) AS recipient`)
   .bind(path+'.status', id, path+'.status', path+'.recipient').first<{email: string; recipient: string}>()
  if (!row) return

  const outcome: FormNotification = {recipient: row.recipient, status: 'failed'}
  const sender = operatorMail(env)
  if (sender && env.MAIL_FROM?.trim()) {
   const inbox = new URL('/app/inquiries#inquiry-' + id, env.AUTH_ORIGIN).href
   try {
    const message = {
     deliveryId: `pane-form-notification:${id}:${position}`,
     from: env.MAIL_FROM,
     to: [row.recipient],
     ...(row.email ? {replyTo: row.email} : {}),
     subject: 'New website inquiry',
     text: `A new inquiry was stored in Pane. Open Inquiries to read it.\n\n${inbox}`,
     html: `<p>A new inquiry was stored in Pane.</p><p><a href="${escape(inbox)}">Open Inquiries</a></p>`,
     headers: {},
    }
    const result = await sender.send(message)
    outcome.status = result.status === 'development' ? 'suppressed'
     : result.status === 'accepted' || result.status === 'uncertain' ? result.status : 'failed'
    outcome.provider = result.provider
    outcome.providerMessageId = result.providerMessageId
   } catch (error) {
    // Only persist the outcome. Exceptions and provider response bodies can contain private data.
    const invalidResult = ['invalid_send_result', 'invalid_provider_message_id', 'invalid_result_code', 'invalid_recipient_results', 'invalid_recipient_status']
    outcome.status = error instanceof Error && error.name === 'MailValidationError' && 'code' in error &&
     typeof error.code === 'string' && !invalidResult.includes(error.code) ? 'failed' : 'uncertain'
   }
  }
  // A stranded claim remains unconfirmed, and an erasure cannot be undone by a late outcome.
  await env.DB.prepare(`UPDATE pane_messages SET notifications=json_set(notifications,?,json(?))
   WHERE id=? AND json_extract(notifications,?)='sending'`)
   .bind(path, JSON.stringify(outcome), id, path+'.status').run()
 }))
}
