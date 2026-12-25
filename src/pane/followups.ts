import type { Bindings } from '../auth.server'
import { recorded } from './mail-record'
import { addBusinessDays, localInstant, spokenTime } from './schedule-time'
import { mailOperator, operators, siteOwner, type Operator } from './team-mail'
import type { Site } from './model'
import { mailName } from './visitor-text'
import { noticeStatus, type NoticeStatus } from './form-notices'
export { mailOn } from './team-mail'

export const inquiryStatuses = ['new', 'replied', 'booked', 'closed', 'spam'] as const
export type InquiryStatus = typeof inquiryStatuses[number]
type Window = { zone: string; days: number }
type Due = { id: string; name: string; created_at: string; assignee: string | null; follow_up_at: number; reminded_at: number | null; notice_status: string | null }

/** The business's own clock: its schedule time zone, else US Eastern, and a default of one business day. */
export const responseWindow = (site?: Site | null): Window => ({zone: site?.automations?.timeZone ?? 'America/New_York', days: site?.responseDays ?? 1})
export const followUpDue = (site: Site | null | undefined, receivedAt: number) => { const {zone, days} = responseWindow(site); return addBusinessDays(receivedAt, days, zone) }

export function normalizeResponseDays(value: unknown): number | undefined {
 if (value === undefined || value === '') return undefined
 const days = typeof value === 'string' ? Number(value) : value
 if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 10) throw Error('Reply within 1 to 10 business days.')
 return days === 1 ? undefined : days
}

/** The caller is an owner or admin; enquiries are assigned only to people who can act on them. */
export async function updateInquiry(db: D1Database, input: Record<string, unknown>, site: Site | null | undefined, now = Date.now()) {
 const id = String(input.id ?? ''), row = await db.prepare('SELECT status FROM pane_messages WHERE id=?').bind(id).first<{status: InquiryStatus}>()
 if (!row) throw Error('Enquiry not found.')
 const sets: string[] = [], values: unknown[] = []
 let status = row.status
 // Whoever wants no more mail waits for none.
 if (input.stopMail === 'yes' && row.status === 'new' && (input.status ?? 'new') === 'new') input = {...input, status: 'closed'}
 // The inbox sends back the status it showed. Unchanged there, it is no choice,
 // even when the sales tool or an answer moved the inquiry on meanwhile.
 if (input.status !== undefined && input.status !== '' && input.status !== input.shown) {
  if (!inquiryStatuses.includes(input.status as InquiryStatus)) throw Error('Choose new, replied, booked, closed or spam.')
  status = input.status as InquiryStatus
 }
 if (input.assignee !== undefined) {
  const assignee = String(input.assignee)
  if (assignee && !(await operators(db)).some(operator => operator.id === assignee && operator.role !== 'member')) throw Error('Assign an enquiry to an active owner or admin.')
  sets.push('assignee=?'); values.push(assignee || null)
 }
 let followUp: number | null | undefined
 if (typeof input.followUp === 'string' && input.followUp) followUp = localInstant(input.followUp, responseWindow(site).zone)
 if (status !== row.status) {
  sets.push('status=?'); values.push(status)
  // Reopening restarts the window and the reminder chain; any other status ends it.
  if (status === 'new') { sets.push('reminded_at=NULL,reminder_to=NULL,reminder_status=NULL,escalated_at=NULL,escalated_to=NULL,escalation_status=NULL'); followUp ??= followUpDue(site, now) }
 }
 if (followUp !== undefined) { sets.push('follow_up_at=?'); values.push(followUp) }
 if (!sets.length) return {id, status}
 await db.batch([db.prepare(`UPDATE pane_messages SET ${sets.join(',')} WHERE id=?`).bind(...values, id),
  // A chosen status, unlike a new owner or date, also settles an answer that nobody knows the outcome of.
  ...(status !== row.status ? [db.prepare(`UPDATE pane_activity SET details=? WHERE changes()=1 AND sequence=(SELECT MAX(sequence) FROM pane_activity) AND subject='enquiry:'||?`).bind(JSON.stringify({status}), id)] : [])])
 return {id, status}
}

/** email: about an inquiry nobody answered in time. onArrival: about each new one, from any form without a list of its own. */
export type ReminderStatus = { email: boolean; onArrival: boolean; replyWindow: ReplyWindow; note: string }
/** The company's own number of business days for an answer. companySet is false while Pane's standard applies, businessDays null without a live website. */
export type ReplyWindow = { businessDays: number | null; companySet: boolean; note: string }

const businessDays = (days: number) => `${days} business ${days === 1 ? 'day' : 'days'}`
async function replyWindow(db: D1Database): Promise<ReplyWindow> {
 const live = await db.prepare("SELECT json_extract(r.site,'$.responseDays') AS responseDays FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1").first<{responseDays: number | null}>()
 if (!live) return {businessDays: null, companySet: false, note: 'No website is live, so no number of days for an answer applies yet.'}
 // A chosen 1 is stored like no choice, so nobody can tell the two apart.
 const {days} = responseWindow({responseDays: live.responseDays ?? undefined} as Site), companySet = live.responseDays !== null
 return {businessDays: days, companySet, note: companySet ? `The company set ${businessDays(days)} for an answer to a new inquiry, Monday to Friday.`
  : `The company has not set another number of days for an answer, so Pane’s standard of ${businessDays(days)} applies, Monday to Friday. Do not promise it to anybody as the company’s own.`}
}
/** Whether a new or an unanswered enquiry makes Pane email anyone here, and after how long. */
export async function reminderStatus(env: Bindings, notices?: NoticeStatus): Promise<ReminderStatus> {
 const {email, forms, otherForms} = notices ?? await noticeStatus(env), onArrival = email && otherForms.length > 0, window = await replyWindow(env.DB)
 return email ? {email, onArrival, replyWindow: window, note: `Pane emails the person responsible about an inquiry nobody answered ${window.businessDays ? `within ${businessDays(window.businessDays)}, or by the time a person chose for it` : 'in time'}. The Inquiries screen shows whether the mail service accepted each reminder. ${onArrival ? 'It also emails somebody as soon as an inquiry arrives.' : forms.some(form => form.recipients.length) ? 'When an inquiry arrives it emails somebody for some forms only.' : 'It emails nobody when an inquiry arrives. The owner can choose who in Inquiries, under Email when a form arrives.'}`}
  : {email, onArrival, replyWindow: window, note: 'Mail is off here, so Pane reminds nobody about an unanswered inquiry. Look at the inbox regularly.'}
}

const notify = (env: Bindings, to: Operator, {id, name, notice_status}: Due, kind: 'reminder' | 'escalation', receivedAt: string) => mailOperator(env, to, {
 deliveryId: `pane-followup:${id}:${kind}`, subject: kind === 'escalation' ? 'Unanswered enquiry escalated' : 'Enquiry needs a reply',
 words: `${kind === 'escalation' ? 'Escalation: an' : 'Reminder: an'} enquiry from ${mailName(name, 'a visitor')} (received ${receivedAt}) has had no reply within the response window.${
  notice_status === 'failed' || notice_status === 'uncertain' ? ' The email that Pane sends when an enquiry arrives may not have reached anybody for this one, so perhaps nobody knows of it yet.' : ''}`,
})

/**
 * Trusted-clock sweep: a new enquiry past its follow-up time reminds its
 * assignee (the site owner when unassigned); one window later, if an assignee
 * was reminded, the site owner is told. So is a site owner whose own reminder
 * the mail service did not accept. Each step is claimed once.
 */
export async function runFollowUps(env: Bindings, now: number) {
 const db = env.DB
 const live = await db.prepare('SELECT r.site FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first<{site: string}>()
 const site: Site | null = live ? JSON.parse(live.site) : null, {zone, days} = responseWindow(site)
 const pending = await db.prepare("SELECT id,created_at FROM pane_messages WHERE status='new' AND follow_up_at IS NULL LIMIT 100").all<{id: string; created_at: string}>()
 for (const row of pending.results) await db.prepare('UPDATE pane_messages SET follow_up_at=? WHERE id=? AND follow_up_at IS NULL').bind(followUpDue(site, Date.parse(row.created_at)), row.id).run()
 const all = await operators(db), owner = siteOwner(all)
 if (!owner) return {reminded: 0, escalated: 0}
 // An enquiry the site owner was reminded of has nobody further to tell, unless that mail did not get out.
 // First those nobody was told about: the others may only be waiting for their time to escalate.
 const due = (await db.prepare("SELECT id,name,created_at,assignee,follow_up_at,reminded_at,notice_status FROM pane_messages WHERE status='new' AND follow_up_at<=? AND escalated_at IS NULL AND (reminded_at IS NULL OR reminder_to!=? OR reminder_status IN ('failed','uncertain','sending')) ORDER BY reminded_at IS NOT NULL,follow_up_at,id LIMIT 50").bind(now, owner.id).all<Due>()).results
 let reminded = 0, escalated = 0
 for (const row of due) {
  const received = spokenTime(Date.parse(row.created_at), zone)
  if (row.reminded_at === null) {
   const to = all.find(operator => operator.id === row.assignee) ?? owner
   const claim = await db.prepare("UPDATE pane_messages SET reminded_at=?,reminder_to=?,reminder_status='sending' WHERE id=? AND status='new' AND reminded_at IS NULL").bind(now, to.id, row.id).run()
   if (!claim.meta.changes) continue
   const status = await notify(env, to, row, 'reminder', received)
   await recorded(() => db.prepare('UPDATE pane_messages SET reminder_status=? WHERE id=?').bind(status, row.id).run())
   reminded++
  } else if (addBusinessDays(row.follow_up_at, days, zone) <= now) {
   const claim = await db.prepare("UPDATE pane_messages SET escalated_at=?,escalated_to=?,escalation_status='sending' WHERE id=? AND status='new' AND escalated_at IS NULL").bind(now, owner.id, row.id).run()
   if (!claim.meta.changes) continue
   const status = await notify(env, owner, row, 'escalation', received)
   await recorded(() => db.prepare('UPDATE pane_messages SET escalation_status=? WHERE id=?').bind(status, row.id).run())
   escalated++
  }
 }
 return {reminded, escalated}
}
