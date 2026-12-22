// Whether visitors can send a message now, above the inbox it would arrive in.
import type { Dashboard } from '../model'
import { pagePath } from '../pages'
import { escape } from './kit'

const titles = {closed: 'Your forms are closed', unknown: 'Pane does not know whether your forms work', open: 'Your forms take messages', none: 'No form on your website'}

export function formStatusCard({formStatus: status, live}: Dashboard): string {
  if (!status) return ''
  const paths = live ? status.pages?.map(slug => escape(pagePath(live.site, slug))) : undefined
  const pages = paths?.length ? `<p class="help">Pages with a form: ${paths.map(path => `<a href="${path}">${path}</a>`).join(', ')}</p>` : ''
  return `<section class="card submission-export" aria-label="Form status" data-form-status="${status.state}"><h2>${titles[status.state]}</h2><p>${escape(status.reason)}</p>${status.next ? `<p><strong>Next:</strong> ${escape(status.next)}</p>` : ''}${status.who ? `<p><strong>Who:</strong> ${escape(status.who)}</p>` : ''}${pages}</section>`
}
