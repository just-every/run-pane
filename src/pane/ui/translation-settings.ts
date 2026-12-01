import type { Page, Site } from '../model'
import { activePages, homeSlug, pageId } from '../pages'
import { translationPair } from '../translations'
import { escape } from './kit'

const editLink = (page: Page) => `<a href="/app?page=${encodeURIComponent(page.slug)}">${escape(page.title)}</a>`

export function translationFields(site: Site, page: Page): string {
 const pair = translationPair(site,page)
 const report = '<p><a href="/app/sites#translations">See missing Spanish translations</a></p>'
 if (!page.translationOf && (pair || page.slug === homeSlug(site) || page.slug === site.notFound)) {
  return `<details><summary>Spanish translation</summary>${pair ? `<p>Spanish page: ${editLink(pair.es)}</p>` : ''}${report}</details>`
 }
 const pages = activePages(site)
 const paired = new Set(pages.filter(candidate => candidate !== page).map(candidate => candidate.translationOf))
 const sources = pages.filter(candidate => candidate !== page && !candidate.translationOf && !paired.has(pageId(candidate)))
 const options = sources.map(source => `<option value="${escape(pageId(source))}"${page.translationOf === pageId(source) ? ' selected' : ''}>${escape(source.title)}</option>`).join('')
 const deletedSource = page.translationOf && !pair ? `<option value="${escape(page.translationOf)}" selected>Deleted English page</option>` : ''
 return `<details><summary>Spanish translation</summary><label>Spanish translation of<select name="page.${escape(page.slug)}.translationOf"><option value="">English page</option>${options}${deletedSource}</select></label><p class="help">Choose the English page this draft translates. The Spanish address starts with /site/es/ after approval. Keep both pages visible for the language switcher and sitemap.</p>${report}</details>`
}

export function translationCoverage(site: Site): string {
 const pages = activePages(site)
 const translated = new Set(pages.map(page => page.translationOf))
 const missing = pages.filter(page => !page.translationOf && page.slug !== site.notFound && !translated.has(pageId(page)))
 return `<section class="card" id="translations" aria-labelledby="missing-translations"><h2 id="missing-translations">Missing Spanish translations</h2><p>Open a Spanish draft in the editor and choose its English page under Spanish translation.</p>${missing.length ? `<ul>${missing.map(page => `<li>${editLink(page)}</li>`).join('')}</ul>` : '<p>Every English page has a Spanish draft.</p>'}</section>`
}
