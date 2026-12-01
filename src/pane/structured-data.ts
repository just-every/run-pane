import { isProtected } from './access'
import type { Blog, PublishedPost } from './blogs'
import type { Page, Site } from './model'
import { activePages, homeSlug, pagePath } from './pages'
import { escape } from './ui/kit'

type Breadcrumb = { name: string; path: string; canonical: string }
type FaqEntry = { heading: string; lines: string[] }

export const canonicalUrl = (page: Page, origin: string, path: string) =>
 page.search?.canonical || new URL(path, origin).href

export const allowsStructuredData = (site: Site, page: Page) =>
 !page.deleted && !page.hidden && !page.search?.noindex && page.slug !== site.notFound && !isProtected(site, page)

function webUrl(value: string): boolean {
 const url = URL.parse(value)
 return !!url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.hash
}

function script(type: string, properties: Record<string, unknown>): string {
 const json = JSON.stringify({'@context': 'https://schema.org', '@type': type, ...properties})
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
 return `<script type="application/ld+json">${json}</script>`
}

export function faqData(canonical: string, entries: FaqEntry[]): string {
 if (!webUrl(canonical)) return ''
 const mainEntity = entries.filter(({heading, lines}) => heading.trim() && lines.some(line => line.trim()))
  .map(({heading, lines}) => ({
   '@type': 'Question', name: heading,
   acceptedAnswer: {'@type': 'Answer', text: lines.join('\n')},
  }))
 return mainEntity.length ? script('FAQPage', {url: canonical, mainEntity}) : ''
}

export function articleData(post: PublishedPost, canonical: string, authorUrl: string): string {
 const published = new Date(post.publishedAt)
 if (!post.content.title.trim() || !post.byline.trim() || !Number.isFinite(published.getTime()) || !webUrl(canonical) || !webUrl(authorUrl)) return ''
 return script('Article', {
  url: canonical, mainEntityOfPage: canonical, headline: post.content.title, datePublished: published.toISOString(),
  author: {'@type': 'Person', name: post.byline, url: authorUrl},
 })
}

/** Use real public pages for ancestor links, including the blog index for a post. */
export function breadcrumbTrail(site: Site, page: Page, origin: string, path: string, blog?: Blog): Breadcrumb[] {
 const home = homeSlug(site)
 if (!blog && page.slug === home) return []
 const pages = new Map(activePages(site).map(candidate => [candidate.slug, candidate]))
 const slugs = new Set(home ? [home] : [])
 if (!blog) {
  const segments = page.slug.split('/')
  for (let length = 1; length < segments.length; length++) slugs.add(segments.slice(0, length).join('/'))
 }
 const ancestors = [...slugs].flatMap(slug => {
  const candidate = pages.get(slug)
  if (!candidate || !allowsStructuredData(site, candidate)) return []
  const path = pagePath(site, slug)
  return [{name: candidate.title, path, canonical: canonicalUrl(candidate, origin, path)}]
 })
 if (blog) {
  const path = '/site/' + blog.prefix
  ancestors.push({name: blog.title, path, canonical: new URL(path, origin).href})
 }
 const current = {name: page.title, path, canonical: canonicalUrl(page, origin, path)}
 if (!current.name.trim() || !webUrl(current.canonical)) return []
 const redirected = new Set(site.redirects?.map(redirect => redirect.from))
 const seen = new Set([current.canonical])
 const links = ancestors.filter(({name, canonical, path}) => {
  if (redirected.has(path) || !name.trim() || !webUrl(canonical) || seen.has(canonical)) return false
  seen.add(canonical)
  return true
 })
 return links.length ? [...links, current] : []
}

export function breadcrumbData(trail: Breadcrumb[]): string {
 return trail.length < 2 ? '' : script('BreadcrumbList', {
  itemListElement: trail.map(({name, canonical}, index) => ({
   '@type': 'ListItem', position: index + 1, name, item: canonical,
  })),
 })
}

export function breadcrumbMarkup(trail: Breadcrumb[]): string {
 if (trail.length < 2) return ''
 const links = trail.map(({name, path}, index) => index === trail.length - 1
  ? `<li aria-current="page">${escape(name)}</li>`
  : `<li><a href="${escape(path)}">${escape(name)}</a></li>`)
 return `<nav class="public-breadcrumbs" aria-label="Breadcrumb"><ol role="list">${links.join('')}</ol></nav>`
}
