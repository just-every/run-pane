import { activePages, pagePath } from './pages'
import type { Revision } from './model'
import { escape, hidden, key } from './ui/kit'
import { searchCheckView } from './search-checks'
import type { BrokenPathReport } from './broken-paths'

function brokenPathsView(report: BrokenPathReport, base: string): string {
 const rows = report.findings.map(({path, count, destination, status}) => `<li>
  <h3><code>${escape(path)}</code></h3>
  <p>${count} ${count === 1 ? 'hit' : 'hits'}</p>
  ${status ? `<p>${escape(status)}</p>` : `<form method="post" action="/app/search/redirect" class="edit-form" aria-label="Redirect ${escape(path)}">
   ${hidden('base', base)}${hidden('day', report.day)}${hidden('redirect.from', path)}
   <label>${destination ? 'Destination suggested from publication history' : 'Redirect destination'}
    <input name="redirect.to" value="${escape(destination)}" required placeholder="/site/new-page" autocomplete="off">
   </label>
   <button type="submit">Prepare 301 redirect draft</button>
  </form>`}
 </li>`).join('')
 return `<section class="card" id="broken-paths">
  <h2>Broken paths</h2>
  <p>Live site paths that returned a page not found (404), ranked by hits. Redirect drafts take effect after you publish from Sites.</p>
  <form method="get" action="/app/search#broken-paths" class="edit-form">
   <label>Report day (UTC)<input type="date" name="day" value="${escape(report.day)}" max="${escape(report.today)}" required></label>
   <button type="submit">Show report</button>
  </form>
  ${rows ? `<ol class="broken-paths">${rows}</ol>` : '<p>No broken paths recorded for this day.</p>'}
  ${report.hasMore ? '<p>Showing the first 50 paths by hits.</p>' : ''}
 </section>`
}

export function searchView(draft: Revision, origin: string, notice: string, canSettings = true, report?: BrokenPathReport): string {
 const site = draft.site
 return `<link rel="stylesheet" href="/pane-search.css"><main id="main" class="search-settings"><p><a href="/app/sites">Back to Sites</a></p><h1>Search settings</h1><p>Prepare a draft, then preview and approve it from Sites. Search titles and descriptions default to the site name and description when left empty.</p>${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}${report ? brokenPathsView(report, draft.id) : ''}${searchCheckView(site)}<form method="post" action="/app/search" class="edit-form">${key()}${hidden('base', draft.id)}${activePages(site).map(page => {
 const search = page.search ?? {}, title = search.title || site.name, description = search.description || site.description
 return `<section class="card"><h2>${escape(page.title)}</h2><p>${escape(pagePath(site,page.slug))}</p><label>Search title for ${escape(page.title)}<input id="search-${page.slug}-title" name="${page.slug}.title" value="${escape(search.title)}" maxlength="120"></label><div class="field"><label for="search-${page.slug}-description">Search description for ${escape(page.title)}</label><textarea id="search-${page.slug}-description" name="${page.slug}.description" maxlength="500" rows="3">${escape(search.description)}</textarea></div><label>Canonical URL for ${escape(page.title)}<input type="url" name="${page.slug}.canonical" value="${escape(search.canonical)}" placeholder="${escape(origin + pagePath(site,page.slug))}" maxlength="2048"></label><label><input id="search-${page.slug}-noindex" type="checkbox" name="${page.slug}.noindex"${search.noindex ? ' checked' : ''}> Keep ${escape(page.title)} out of search results</label><div aria-label="Search preview for ${escape(page.title)}"><h3>${escape(title)}</h3><p>${escape(search.canonical || origin + pagePath(site,page.slug))}</p><p>${escape(description)}</p></div></section>`
 }).join('')}${canSettings?`<section class="card"><h2>Robots rules</h2><p>Served at <a href="/robots.txt">/robots.txt</a> after publication. These crawler instructions do not restrict access to a page.</p><div class="field"><label for="search-robots">robots.txt</label><textarea id="search-robots" name="robots" maxlength="10000" rows="5">${escape(site.robots ?? 'User-agent: *\nAllow: /site\n')}</textarea></div></section>`:''}<button type="submit">Prepare search draft</button></form><p><a href="/sitemap.xml">View published sitemap</a></p></main>`
}
