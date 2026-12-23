// Who gets an email when a form arrives. The owner decides, one form at a time.
import type { Dashboard } from '../model'
import { escape, hidden, key } from './kit'

export function formNoticesCard({notices, submissionForms, live, role}: Dashboard): string {
  if (!notices) return ''
  const note = `<p class="help">${escape(notices.note)}</p>`
  if (role !== 'owner') return note
  const told = new Map(notices.forms.map(entry => [entry.form, entry.recipients.join(', ')]))
  // Forms that only past answers came from receive nothing new.
  const forms = (submissionForms ?? []).filter(entry => entry.id === 'native:contact' || told.has(entry.id) || live?.site.forms?.some(form => form.id === entry.id))
  const count = [...told.keys()].length
  return `<section class="card submission-export" aria-label="Email when a form arrives"><details><summary>Email when a form arrives · ${count ? `${count} of ${forms.length} forms` : 'nobody yet'}</summary>${note}${forms.map(entry => `<form method="post" action="/app/form-notices" class="edit-form">${key()}${hidden('form', entry.id)}<label>${escape(entry.name)}<input name="recipients" maxlength="1300" autocomplete="off" placeholder="name@example.com, second@example.com" value="${escape(told.get(entry.id) ?? '')}"></label><button type="submit" class="secondary small">Save</button></form>`).join('')}<p class="help">Up to five addresses for each form. The email holds the person’s answers and leaves your installation, so name only people who may read them. Uploaded files stay here. The message is kept in Inquiries whether or not the email arrives.</p></details></section>`
}
