// Who gets an email when a form arrives. The owner decides, for each form and for all others at once.
import type { Dashboard } from '../model'
import { everyOther, ownerOnly } from '../form-notices'
import { escape, hidden, key } from './kit'

export function formNoticesCard({notices, noticeForms, role}: Dashboard): string {
  if (!notices) return ''
  const trouble = notices.trouble ? `<p class="notice" role="alert">${escape(notices.trouble)}</p>` : '', note = `<p class="help">${escape(notices.note)}</p>`
  if (role !== 'owner' || !noticeForms) return trouble + note
  const own = new Map(notices.forms.map(entry => [entry.form, entry.recipients]))
  const words = (recipients: string[]) => !recipients.length ? 'nobody' : recipients[0] === ownerOnly ? 'the site owner' : recipients.join(', ')
  const row = (id: string, name: string, recipients: string[] | undefined) => {
    const people = recipients?.length && recipients[0] !== ownerOnly ? recipients.join(', ') : '', now = !recipients ? 'same' : !recipients.length ? 'nobody' : people ? 'people' : 'owner'
    const choice = (value: string, label: string) => `<option value="${value}"${value === now ? ' selected' : ''}>${label}</option>`
    return `<form method="post" action="/app/form-notices" class="edit-form" aria-label="${escape(name)}">${key()}${hidden('form', id)}<label>${escape(name)}<select name="who">${id === everyOther ? '' : choice('same', 'Same as every other form')}${choice('people', 'The addresses below, with the answers')}${choice('owner', 'The site owner, with the sender’s name and a link only')}${choice('nobody', 'Nobody')}</select></label><label>Addresses<input name="recipients" maxlength="1300" autocomplete="off" placeholder="name@example.com, second@example.com" value="${escape(people)}"></label><button type="submit" class="secondary small">Save</button></form>`
  }
  return `${trouble}<section class="card submission-export" id="form-notices" aria-label="Email when a form arrives"><details><summary>Email when a form arrives · ${escape(words(notices.otherForms))}${own.size ? `, and ${own.size} ${own.size === 1 ? 'form has' : 'forms have'} a choice of ${own.size === 1 ? 'its' : 'their'} own` : ''}</summary>${note}${row(everyOther, 'Every form without a choice of its own', notices.otherForms)}${noticeForms.map(entry => row(entry.id, entry.name, own.get(entry.id))).join('')}<p class="help">Up to five addresses for each. An email with the answers leaves your installation, so name only people who may read them. Uploaded files stay here. The message is kept in Inquiries whether or not the email arrives.</p></details></section>`
}
