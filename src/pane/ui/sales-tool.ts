// The one sales tool: the owner connects it, and each inquiry shows what became of its delivery.
import type { Dashboard } from '../model'
import { escape, form, hidden, key, when } from './kit'

const names = {waiting: 'Waiting', delivered: 'Delivered', retrying: 'Retrying', failed: 'Failed', 'not sent': 'Not sent'}
const outcomes: Record<string, string> = {received: 'received, nothing done yet', held: 'held for review', answered: 'answered', booked: 'booked', won: 'won', lost: 'lost', unknown: 'not known there'}

/** Delivery of one inquiry, with the reason, what to do and what the other tool reported. */
export function deliveryDetails(data: Dashboard, message: Dashboard['messages'][number], manager: boolean): string {
  const view = message.salesTool
  if (!view) return ''
  const at = (value: string) => when(value, 'short', data.timeZone, data.locale)
  const again = manager && data.salesTool && (view.state === 'retrying' || view.state === 'failed') && !view.next?.startsWith('Only the owner')
  return `<div class="followup"><p class="help"><strong>Sales tool: ${names[view.state]}</strong>${view.at ? ` · ${view.state === 'delivered' ? '' : 'last attempt '}${at(view.at)}` : ''}${view.nextAttempt ? ` · next attempt ${at(view.nextAttempt)}` : ''}${view.attempts > 1 ? ` · ${view.attempts} attempts` : ''}${view.reason ? `<br>${escape(view.reason)}` : ''}${view.next ? `<br>${escape(view.next)}` : ''}${view.outcome ? `<br>Reported there: <strong>${escape(outcomes[view.outcome.state])}</strong>${view.outcome.at ? ` · ${at(view.outcome.at)}` : ''}` : ''}</p>${again ? form('/app/messages/send', hidden('id', message.id), 'Send again', 'secondary small') : ''}</div>`
}

export function salesToolCard(data: Dashboard): string {
  if (data.role !== 'owner') return ''
  const tool = data.salesTool, waiting = tool?.undelivered
  const connect = `<form method="post" action="/app/sales-tool" class="edit-form">${key()}<label>HTTPS address<input type="url" name="address" required maxlength="2000" autocomplete="off" value="${escape(tool?.address ?? '')}"></label><label>Signing secret<input type="password" name="secret" required minlength="8" maxlength="500" autocomplete="new-password"></label><p class="help">Both come from your sales tool. Pane stores the secret encrypted and never shows it again. ${tool ? 'Saving the same address with a new secret sends refused inquiries again. Another address starts a new connection.' : 'Only inquiries received from now on are sent.'} Each accepted inquiry leaves with its name, contact details, message, page, campaign and the words the person agreed to: the reply sentence they saw and any marketing box they ticked. Uploaded files stay here. Name the tool in your privacy policy.</p><button type="submit" class="secondary">${tool ? 'Save connection' : 'Connect sales tool'}</button></form>`
  return `<section class="card submission-export" aria-label="Sales tool"><details${waiting && waiting.failed ? ' open' : ''}><summary>Sales tool${tool ? ` · ${escape(tool.receiver)}` : ''}</summary>${tool ? `<p>Connected ${when(tool.connectedAt, 'short', data.timeZone, data.locale)}. Waiting ${waiting!.waiting} · Retrying ${waiting!.retrying} · Failed ${waiting!.failed} · Not sent ${waiting!.notSent}. Outcomes: ${escape(tool.outcomes)}.</p>` : '<p>Send each accepted inquiry to your sales tool within a minute and see what became of it here. Pane keeps its own copy.</p>'}${connect}${tool ? `<form method="post" action="/app/sales-tool/send" class="edit-form">${key()}<label>Send earlier inquiries received since (UTC)<input type="date" name="since" required></label><p class="help">Sends stored inquiries from that day on that this tool has not accepted, including failed ones. Spam and inquiries imported from an old website are left out.</p><button type="submit" class="secondary">Send earlier inquiries</button></form>${form('/app/sales-tool/disconnect', hidden('confirm', 'disconnect'), 'Disconnect sales tool', 'danger')}` : ''}</details></section>`
}
