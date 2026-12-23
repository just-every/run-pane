import { pageChanges, samePage, siteChanges, values } from '../agent-door/differences'
import { usDefaults } from '../locale'
import type { Page, Site } from '../model'
import { activePages, pageId, pagePath } from '../pages'
import { escape } from './kit'

/** Everything one yes to this draft changes for visitors, old beside new, in the words an agent's request uses. The draft
 * holds the work of everybody, so what somebody else or an agent left in it is named here too. */
export function draftChanges(draft: Site, live: Site): string[] {
  const before = new Map(activePages(live).map(page => [pageId(page), page])), after = activePages(draft), kept = new Set(after.map(pageId))
  const forms = new Map([...live.forms ?? [], ...draft.forms ?? []].map(form => [form.id, form.name])), currency = draft.locale?.currency ?? usDefaults.currency
  const place = (old: Page, now: Page) => values([[`Address of ${now.title}`, pagePath(live, old.slug), pagePath(draft, now.slug)], [`${now.title} is hidden from menus`, old.hidden ? 'yes' : 'no', now.hidden ? 'yes' : 'no']])
  return [
    // A second import can bring back what the owner put in the trash. That is no new page.
    ...after.filter(page => !before.has(pageId(page))).map(page => `${live.pages.some(old => old.deleted && (pageId(old) === pageId(page) || old.slug === page.slug)) ? 'Back from the trash' : 'New page'}: ${page.title}, ${pagePath(draft, page.slug)}`),
    ...[...before].filter(([id]) => !kept.has(id)).flatMap(([, page]) => {
      const path = pagePath(live, page.slug), old = (draft.redirects ?? []).filter(row => row.to === path).map(row => row.from)
      return [`No longer on the website: ${page.title}, ${path}`, ...(old.length ? [`These forwarded addresses led to ${page.title} and then find nothing: ${old.join(', ')}`] : [])]
    }),
    ...after.flatMap(page => {
      const old = before.get(pageId(page))
      if (!old) return []
      return [...place(old, page), ...(samePage(old, page) ? [] : pageChanges(old, page, currency, forms))]
    }),
    ...siteChanges(live, draft),
  ]
}

/** The pages that differ themselves. What belongs to the whole website stands in the lines below them. */
export const changedPages = (draft: Site, live: Site) => activePages(draft).filter(page => {
  const old = activePages(live).find(other => pageId(other) === pageId(page))
  return !old || pagePath(live, old.slug) !== pagePath(draft, page.slug) || !old.hidden !== !page.hidden || !samePage(old, page)
})

/** A no ends the agent's request. What it asked for stays in the draft, and the owner's own yes to the draft would publish it. */
export const declinedNote = (lines: string[] = []) => lines.length ? `<div class="notice" role="alert"><strong>You said no to this, and it is still in the draft</strong><ul>${lines.map(line => `<li>${escape(line)}</li>`).join('')}</ul><p>“Approve &amp; publish” would publish it. To take it out, ask your agent, or change it back under Pages.</p></div>` : ''

const open = 12
export function changeList(lines: string[]): string {
  if (!lines.length) return ''
  const list = `<ul class="change-list">${lines.map(line => `<li>${escape(line)}</li>`).join('')}</ul>`
  return `<p>What approving changes for visitors:</p>${lines.length > open ? `<details><summary>${lines.length} lines, old and new side by side</summary>${list}</details>` : list}`
}
