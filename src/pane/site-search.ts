import { pageRules } from './access'
import {brandHeader} from './brand'
import { collectionItemPath } from './collection-page'
import { templateDescription } from './collection-template'
import { activePages, pagePath } from './pages'
import { blogPostPath } from './post-links'
import { renderNavigation, renderFooter } from './navigation'
import type { Site } from './model'
import { escape } from './ui/kit'

const comparable = (value: string) => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('en-US')
type SearchResult = { title: string; body: string; path: string }

/** Every word has to be there, in any order. What holds them side by side comes first. */
function matchingResults(site: Site, term: string): SearchResult[] {
 const words = term.split(' '), matches = (text: string) => words.every(word => comparable(text).includes(word))
 const results: SearchResult[] = []
 for (const page of activePages(site)) {
  if (!page.hidden && page.slug !== site.notFound && matches(`${page.title} ${page.body}`)) {
   results.push({title: page.title, body: page.body, path: pagePath(site, page.slug)})
  }
 }
 for (const post of site.blogPosts ?? []) {
  const {title, body} = post.content
  if (matches(`${title} ${body}`) || post.tags.some(matches)) {
   results.push({title, body, path: blogPostPath(site, post)})
  }
 }
 for (const collection of site.collections ?? []) {
  const {titleField, descriptionField, fields} = collection.template ?? {}
  const textFields = (fields ?? collection.fields.map(field => field.id)).filter(id =>
   id !== titleField && collection.fields.some(field => field.id === id && (field.type === 'text' || field.type === 'richText')))
  const descriptions = new Set(descriptionField ? [descriptionField, ...textFields] : textFields)
  for (const item of collection.items) {
   const title = titleField ? item.values[titleField] as string : item.title
   const body = [...descriptions].map(id => templateDescription(item.values[id])).filter(Boolean).join('\n\n')
   if (matches(title) || matches(item.title) || matches(body)) {
    results.push({title, body, path: collectionItemPath(collection, item)})
   }
  }
 }
 // Public routing honors redirects before serving content at the matched path.
 const redirectedPaths = new Set(site.redirects?.map(redirect => redirect.from))
 const apart = ({title, body}: SearchResult) => words.length < 2 || comparable(`${title} ${body}`).includes(term) ? 0 : 1
 return results.filter(result => !redirectedPaths.has(result.path)).sort((a, b) => apart(a) - apart(b))
}

/** Search only the immutable live snapshot supplied by publicResponse. */
export function siteSearch(site: Site, query: string): string {
 // Keep page identities for saved menu references while hiding gated destinations.
 const discoverySite = {...site, pages: site.pages.map(page => pageRules(site, page).length ? {...page, hidden: true} : page)}
 const term = comparable(query)
 const invalid = query.length > 200
 const results = !term || invalid ? [] : matchingResults(discoverySite, term)
 const message = invalid ? 'Enter a search up to 200 characters.' : !term ? 'Enter a word or phrase to search this website.' : results.length ? `${results.length} ${results.length === 1 ? 'result' : 'results'} found.` : 'No results found. Try another word or phrase.'
 const list = results.map(({title, body, path}) =>
  `<li><h2><a href="${escape(path)}">${escape(title)}</a></h2>${body ? `<p>${escape(body.slice(0, 160))}${body.length > 160 ? '…' : ''}</p>` : ''}</li>`).join('')
 return `<div class="public-site"><div class="public-shell"><header class="public-header"><a class="public-brand"${site.brand?.logo?' data-tip="Website home"':''} href="/site">${brandHeader(site)}</a>${renderNavigation(discoverySite,'search',slug=>pagePath(site,slug))}</header><main class="public-main" id="main"><div class="public-copy"><h1>Search this website</h1><form method="get" action="/site/search" class="contact-form" role="search"><label>Search words<input type="search" name="q" value="${escape(query.slice(0, 200))}" maxlength="200"></label><button type="submit">Search</button></form><p role="status">${message}</p>${list ? `<ul aria-label="Search results">${list}</ul>` : ''}</div></main>${renderFooter(discoverySite,slug=>pagePath(site,slug))}</div></div><script src="/pane-tooltip.js" defer></script>`
}
