// Whether visitors can send a message now, above the inbox it would arrive in.
import type { Dashboard } from '../model'
import { escape } from './kit'

const titles = {closed: 'Your forms are closed', unknown: 'Pane does not know whether your forms work', open: 'Your forms take messages', none: 'No form on your website'}

export function formStatusCard({forms}: Dashboard): string {
  if (!forms) return ''
  const pages = forms.pages?.length ? `<p class="help">Pages with a form: ${forms.pages.map(path => `<a href="${escape(path)}">${escape(path)}</a>`).join(', ')}</p>` : ''
  return `<section class="card submission-export" aria-label="Form status" data-forms="${forms.state}"><h2>${titles[forms.state]}</h2><p>${escape(forms.reason)}</p>${forms.next ? `<p><strong>Next:</strong> ${escape(forms.next)}</p>` : ''}${forms.who ? `<p><strong>Who:</strong> ${escape(forms.who)}</p>` : ''}${pages}</section>`
}
