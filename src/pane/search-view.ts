import { activePages, pageId, pagePath } from './pages'
import { translationPages } from './page-translations'
import type { Revision, Site } from './model'
import { escape, hidden, key } from './ui/kit'
import { searchCheckView } from './search-checks'

function translationSettings(draft: Revision): string {
 const site = draft.site
 const {english, spanish} = translationPages(site)
 const paired = new Map(site.pageTranslations?.map(pair => [pair.english,pair.spanish]))
 const missing = english.filter(page => !paired.has(pageId(page)))
 const selectors = spanish.length ? english.map(page => {
  const id = pageId(page), slug = escape(page.slug)
  const options = spanish.map(translation => {
   const translationId = pageId(translation)
   return `<option value="${escape(translationId)}"${paired.get(id)===translationId?' selected':''}>${escape(translation.title)} (${escape(pagePath(site,translation.slug))})</option>`
  }).join('')
  return `<div class="field"><label for="translation-${slug}">Spanish page for ${escape(page.title)}</label><select id="translation-${slug}" name="${slug}.spanish"><option value="">No Spanish page linked</option>${options}</select></div>`
 }).join('') : ''
 return `<section class="card translation-settings" aria-labelledby="translation-settings"><h2 id="translation-settings">English and Spanish pages</h2>
 <p>Create a Spanish page with an address such as <code>es/servicios</code> in <a href="/app">Pages</a>, or use Translate this page in AI help. Both pages must be visible in Pages to appear in the language switcher. Publish the site from Sites, or send the Spanish page for individual review after the English page is live.</p>
 <h3>Missing Spanish translations</h3>${missing.length ? `<ul aria-label="Missing Spanish translations">${missing.map(page => `<li><a href="/app?page=${encodeURIComponent(page.slug)}">${escape(page.title)}</a></li>`).join('')}</ul>` : '<p>Every English page has a Spanish draft linked.</p>'}
 ${selectors ? `<form method="post" action="/app/search" class="edit-form">${key()}${hidden('base',draft.id)}${hidden('translations','yes')}${selectors}<button type="submit">Save translation links</button></form>` : ''}
 </section>`
}

export function searchView(draft: Revision, origin: string, notice: string, canSettings = true): string {
 const site = draft.site
 return `<link rel="stylesheet" href="/pane-search.css"><main id="main" class="search-settings"><p><a href="/app/sites">Back to Sites</a></p><h1>Search settings</h1><p>Prepare a draft, then preview and approve it from Sites. Search titles and descriptions default to the site name and description when left empty.</p>${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}${translationSettings(draft)}${searchCheckView(site)}<form method="post" action="/app/search" class="edit-form">${key()}${hidden('base', draft.id)}${activePages(site).map(page => {
 const search = page.search ?? {}, title = search.title || site.name, description = search.description || site.description
 return `<section class="card"><h2>${escape(page.title)}</h2><p>${escape(pagePath(site,page.slug))}</p><label>Search title for ${escape(page.title)}<input id="search-${page.slug}-title" name="${page.slug}.title" value="${escape(search.title)}" maxlength="120"></label><div class="field"><label for="search-${page.slug}-description">Search description for ${escape(page.title)}</label><textarea id="search-${page.slug}-description" name="${page.slug}.description" maxlength="500" rows="3">${escape(search.description)}</textarea></div><label>Canonical URL for ${escape(page.title)}<input type="url" name="${page.slug}.canonical" value="${escape(search.canonical)}" placeholder="${escape(origin + pagePath(site,page.slug))}" maxlength="2048"></label><label><input id="search-${page.slug}-noindex" type="checkbox" name="${page.slug}.noindex"${search.noindex ? ' checked' : ''}> Keep ${escape(page.title)} out of search results</label><div aria-label="Search preview for ${escape(page.title)}"><h3>${escape(title)}</h3><p>${escape(search.canonical || origin + pagePath(site,page.slug))}</p><p>${escape(description)}</p></div></section>`
 }).join('')}${canSettings?`<section class="card"><h2>Robots rules</h2><p>Served at <a href="/robots.txt">/robots.txt</a> after publication. These crawler instructions do not restrict access to a page.</p><div class="field"><label for="search-robots">robots.txt</label><textarea id="search-robots" name="robots" maxlength="10000" rows="5">${escape(site.robots ?? 'User-agent: *\nAllow: /site\n')}</textarea></div></section>`:''}<button type="submit">Prepare search draft</button></form><p><a href="/sitemap.xml">View published sitemap</a></p></main>`
}
