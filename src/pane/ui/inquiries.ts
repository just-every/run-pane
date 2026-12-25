// Inquiries: what the live Contact page has sent, newest first, as one stream.
import { consentDetails } from './marketing-consent'
import { formStatusCard } from './form-status'
import { spamReview } from './spam-review'
import { personPrivacy } from './person-privacy'
import { deliveryDetails, salesToolCard } from './sales-tool'
import { formNoticesCard } from './form-notices'
import { can } from '../roles'
import type { Dashboard } from '../model'
import type { Submission } from '../submission-export'
import { inquiryStatuses } from '../followups'
import { unsentReply } from '../company-mail'
import { mailOutcome } from '../mail-record'
import { noticeOutcome } from '../form-notices'
import { localAt } from '../schedule-time'
import { escape, icon, initials, key, hidden, form, when } from './kit'

const tints = ['gallery', 'contact', 'booking', 'map', 'blog']

const statusNames: Record<string, string> = {new: 'Needs reply', replied: 'Replied', booked: 'Booked', closed: 'Closed', spam: 'Spam'}
const delivery = (said?: string | null, at?: number | null) => { const status = said && at ? mailOutcome(said, at) : said; return status === 'accepted' ? 'accepted by the mail service' : status === 'suppressed' ? 'not sent in development or demo' : status === 'failed' ? 'could not be sent' : status === 'uncertain' ? 'perhaps not delivered, the mail service gave no clear answer' : 'sending' }

const isImported = ({submission}: Dashboard['messages'][number]) => !!submission && 'imported' in JSON.parse(submission)

/** Who owns an enquiry, when a reply is due and what the reminders did. */
function followUp(data: Dashboard, message: Dashboard['messages'][number], manager: boolean): string {
  const status = message.status ?? 'new', people = data.people, zone = data.replyWindow.zone
  const due = message.follow_up_at ? new Date(message.follow_up_at) : null, overdue = status === 'new' && due !== null && due.getTime() < Date.now()
  const facts = [
    `<span class="pill pill-state">${escape(statusNames[status] ?? status)}</span>`,
    `<span class="pill pill-state">${message.assignee ? 'Owner ' + escape(people[message.assignee] ?? 'a former team member') : 'Unassigned'}</span>`,
    // Somebody who reopens an old inquiry starts a new time to reply. How long the person has waited stays in sight.
    status === 'new' && due && (due.getTime() - Date.parse(message.created_at) > 14 * 86_400_000 || isImported(message)) ? `<span class="pill pill-live-state">Wrote on ${when(message.created_at, 'day',data.timeZone,data.locale)}</span>` : '',
    status === 'new' && due ? `<span class="pill ${overdue ? 'pill-live-state' : 'pill-state'}">${overdue ? 'Overdue · ' : 'Reply by '}${when(due, 'short',data.timeZone,data.locale)}</span>` : '',
  ].join('')
  const notice = message.noticed_at ? noticeOutcome(message.notice_status ?? '', status, message.created_at, message.noticed_at) : undefined
  const sent = [
    message.noticed_at ? `<li>Notice to ${message.notice_to ? escape(people[message.notice_to] ?? 'a former team member') : 'the people chosen for this form'} ${notice?.said === 'pending' ? 'refused by the mail service, Pane tries again' : notice?.said === 'failed' && !message.notice_to ? 'could not be sent to every address, so somebody may not know' : delivery(notice?.said) + (notice?.again ? '. Pane sends it once more when the mail service answers again' : '')} ·${when(new Date(message.noticed_at), 'short',data.timeZone,data.locale)}</li>` : '',
    message.reminded_at ? `<li>Reminder to ${escape(people[message.reminder_to ?? ''] ?? 'a former team member')} ${delivery(message.reminder_status, message.reminded_at)} · ${when(new Date(message.reminded_at), 'short',data.timeZone,data.locale)}</li>` : '',
    message.escalated_at ? `<li>Escalated to ${escape(people[message.escalated_to ?? ''] ?? 'the site owner')} ${delivery(message.escalation_status, message.escalated_at)} · ${when(new Date(message.escalated_at), 'short',data.timeZone,data.locale)}</li>` : '',
  ].join('')
  const id = escape(message.id)
  const controls = manager ? `<form method="post" action="/app/messages/update" class="followup-form">${key()}${hidden('id', message.id)}${hidden('shown', status)}<div><label for="status-${id}">Status</label><select id="status-${id}" name="status">${inquiryStatuses.map(name => `<option value="${name}"${name === status ? ' selected' : ''}>${statusNames[name]}</option>`).join('')}</select></div>${`<div><label for="owner-${id}">Owner</label><select id="owner-${id}" name="assignee"><option value="">Unassigned</option>${data.assignees.map(person => `<option value="${escape(person.id)}"${person.id === message.assignee ? ' selected' : ''}>${escape(person.name)}</option>`).join('')}</select></div>`}<div><label for="due-${id}">Follow up by (${escape(zone)})</label><input id="due-${id}" type="datetime-local" name="followUp" value="${message.follow_up_at ? localAt(message.follow_up_at, zone) : ''}"></div>${message.stop?.holds || !message.email ? '' : `<label><input type="checkbox" name="stopMail" value="yes">This person wants no more mail from us</label>`}<button type="submit" class="secondary small">Save</button></form>` : ''
  return `<div class="followup"><div class="actions">${facts}</div>${sent ? `<ul class="decisions" aria-label="Follow-up">${sent}</ul>` : ''}${controls}</div>`
}

/** The sentence this person saw beside the send button, word for word. */
function agreedDetails(data: Dashboard, message: Dashboard['messages'][number]): string {
  const agreed = message.submission ? (JSON.parse(message.submission) as Submission).agreed : undefined
  return agreed ? `<p class="help">Agreed by sending the form: <q>${escape(agreed.text)}</q> · ${when(agreed.at, 'short', data.timeZone, data.locale)}</p>` : ''
}

function replies(data:Dashboard,message:Dashboard['messages'][number],manager:boolean):string {
 const history=data.replies.filter(reply=>reply.message_id===message.id)
 return `${history.length?`<h3>Replies</h3><ul>${history.map(reply=>`<li><strong>${escape(reply.subject)}</strong> · ${reply.status==='reported by agent'?reply.status:escape(delivery(reply.status,Date.parse(reply.created_at)))} · ${when(reply.created_at,'short',data.timeZone,data.locale)} · ${reply.status==='reported by agent'?'for':reply.by_agent?'sent by an agent for':'sent by'} ${escape(data.people[reply.actor??'']??'a former team member')}<p class="plain-text">${escape(reply.body)}</p>${reply.status==='failed'?`<p class="help">${escape(unsentReply)}</p>`:''}</li>`).join('')}</ul>`:''}${message.stop?`<p class="help">${message.stop.holds?'<strong>No mail to this person.</strong> ':''}${escape(message.stop.why)} ${message.stop.holds?'Pane sends no reply to this message. Ring them, or speak with them.':'They wrote again since, so you may answer this message.'}</p>`:''}${manager&&!message.stop?.holds?`<details><summary>Reply to enquiry</summary><form method="post" action="/app/messages/reply" class="edit-form">${key()}${hidden('id',message.id)}${hidden('confirm','send-reply')}<label>Reply subject<input name="subject" required maxlength="200" value="Re: Your enquiry"></label><label>Reply text<textarea name="body" rows="3" required maxlength="10000"></textarea></label><p class="help">Send this text to the enquirer. Accepted means that the mail service took it, not that it was sent or read. Development and demo mail is suppressed; failed or unconfirmed sends are retained without automatic retries.</p><button type="submit" class="secondary small">Send reply</button></form></details>`:''}`
}

export function inquiries(data: Dashboard): string {
  const role = data.role.toLowerCase(), owner = role === 'owner', manager = can(data,'inbox:write')
  const {total,open:waiting,overdue,recent,offset,find,found}=data.inbox!,search=find?`&find=${encodeURIComponent(find)}`:''
  const pages=offset||found>100?`<nav aria-label="Inquiry pages">${offset?`<a href="/app/inquiries?offset=${Math.max(0,offset-100)}${search}">Newer inquiries</a> `:''}
    ${offset+100<found?`<a href="/app/inquiries?offset=${offset+100}${search}">Older inquiries</a>`:''}</nav>`:''
  const finder=total?`<form method="get" action="/app/inquiries" role="search" class="followup-form"><div><label for="find-inquiry">Find an inquiry</label><input id="find-inquiry" type="search" name="find" maxlength="200" value="${escape(find)}" placeholder="Name, email address or words of the message"></div><button type="submit" class="small secondary">Find</button></form>${find?`<p role="status">${found} of ${total} messages have “${escape(find)}”. <a href="/app/inquiries">Show all</a></p>`:''}`:''
  const open = data.messages.filter(message => (message.status ?? 'new') === 'new').sort((a, b) => (a.follow_up_at ?? Infinity) - (b.follow_up_at ?? Infinity))
  const handled = data.messages.filter(message => (message.status ?? 'new') !== 'new')
  const card = (message: Dashboard['messages'][number], index: number) => `<li class="card message"><span class="message-avatar tile-${tints[index % tints.length]}" aria-hidden="true">${initials(message.name)}</span><div class="message-body"><div class="message-head"><h2>${escape(message.name)}</h2><span class="message-meta">${escape(message.email)} · ${when(message.created_at, 'short',data.timeZone,data.locale)}</span></div><p class="plain-text">${escape(message.message)}</p>${message.files?.length?`<ul aria-label="Private uploads">${message.files.map(file=>`<li><a href="/app/files/${escape(file.id)}">${escape(file.name)}</a> · ${Math.ceil(file.size/1024)} KB · Private</li>`).join('')}</ul>`:''}${agreedDetails(data, message)}${consentDetails(message.marketing_consent)}${followUp(data, message, manager)}${deliveryDetails(data, message, manager)}${replies(data,message,manager)}${message.acknowledgment_status && message.acknowledgment_status !== 'not_requested' ? `<p class="help">Acknowledgment: <strong>${escape(message.acknowledgment_status === 'accepted' ? 'Accepted by provider' : message.acknowledgment_status === 'suppressed' ? 'Suppressed in development or demo' : message.acknowledgment_status === 'sending' ? 'Sending — outcome not yet confirmed' : message.acknowledgment_status)}</strong>${message.acknowledgment_provider ? ` · ${escape(message.acknowledgment_provider)}` : ''}. The enquiry is stored independently.</p>` : ''}${owner ? `<details class="erase"><summary>Erase personal data</summary><p>This permanently erases this contact message and the sender's personal data. This cannot be undone.${message.salesTool?.copies ? escape(` ${Object.entries(message.salesTool.copies).map(([host, held]) => `${host} ${held === 'held' ? 'holds' : 'may hold'} a copy`).join('. ')}. Pane cannot erase it there. Ask for its erasure in that tool (inquiry ID ${message.id}).`) : ''}</p>${form('/app/messages/erase', hidden('id', message.id), 'Permanently erase message', 'danger')}</details>` : ''}</div></li>`
  const list = (title: string, id: string, messages: Dashboard['messages'][number][], empty: string) => `<section aria-labelledby="${id}"><h2 id="${id}" class="queue-title">${title} <span class="pill pill-state">${messages.length}</span></h2>${messages.length ? `<ol class="stream">${messages.map(card).join('')}</ol>` : `<p class="help">${empty}</p>`}</section>`
  const exports=data.submissionForms?`<section class="card submission-export" aria-label="Submission export"><details><summary>Download submissions</summary><form method="get" action="/app/submissions/export" class="edit-form"><label>Form<select name="form" aria-label="Form" required>${data.submissionForms.map(form=>`<option value="${escape(form.id)}">${escape(form.name)} · ${escape(form.id)}</option>`).join('')}</select></label><label>From date (UTC)<input type="date" name="from"></label><label>Through date (UTC)<input type="date" name="to"></label><p class="help">Includes every matching structured submission, across all inbox pages. Dates include the whole day in UTC. Earlier unstructured inquiries remain in installation archives.</p><button type="submit" class="secondary">Download CSV</button></form></details></section>`:''
  const spam=spamReview(data)
  const stream = data.messages.length
    ? `${list('Needs reply', 'queue-open', open, 'No open inquiries on this page.')}${list('Handled', 'queue-handled', handled, 'Replied, booked, closed and spam enquiries are listed here.')}`
    : find ? '' : `<div class="card empty empty-inbox"><img src="/brand/mark.svg" alt="" width="96" height="70">${data.formStatus?.state === 'closed' ? '<strong>No message can arrive yet</strong><p>Your forms are closed. The reason is above.</p>' : '<strong>Your inbox is clear</strong><p>Messages submitted through the live contact page will appear here.</p>'}</div>`
  const reminders = data.reminders && !data.reminders.email ? `<p class="help">${escape(data.reminders.note)}</p>` : ''
  return `<div class="screen-head"><div><h1>Inquiries</h1><p>Messages from your Contact page. ${data.salesTool ? `Each one is kept here and sent to ${escape(data.salesTool.receiver)}.` : data.notices?.email && (data.notices.otherForms.length || data.notices.forms.some(form => form.recipients.length)) ? 'Each one is kept here. The people chosen for its form also get an email.' :'Each one lands here and nowhere else.'}</p></div></div><div class="inquiries-body">${formStatusCard(data)}${formNoticesCard(data)}${salesToolCard(data)}${exports}<div class="queues">${reminders}${finder}${pages}${stream}</div>${spam}${personPrivacy(data)}<aside class="card summary-card" aria-label="Inbox summary"><dl><div><dt>Needs reply</dt><dd>${waiting}</dd></div><div><dt>Overdue</dt><dd>${overdue}</dd></div><div><dt>Last seven days</dt><dd>${recent}</dd></div><div><dt>All messages</dt><dd>${total}</dd></div></dl><p class="help">${icon('contact')}<span>From the form at <a href="/site/contact">/site/contact</a>. Showing up to 100 per page.</span></p></aside></div>`
}
