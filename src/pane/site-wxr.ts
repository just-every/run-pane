import { isProtected } from './access'
import { publishedBodyMarkup } from './blog-public'
import type { Page, Revision } from './model'
import { activePages, pagePath } from './pages'
import { blogPostPath } from './post-links'
import { escape } from './ui/kit'

const tag = (name: string, text: string) => `<${name}>${escape(text)}</${name}>`
const cdata = (text: string) => '<![CDATA[' + text.replaceAll(']]>', ']]]]><![CDATA[>') + ']]>'

export function siteWxr(live: Revision, origin: string): string {
 const site = live.site
 const siteUrl = new URL('/site', origin).href
 const pages = activePages(site)
 const pageIds = new Map(pages.map((page, index) => [page.slug, index + 1]))

 function item(id: number, type: 'page' | 'post', page: Page, path: string, date: string, metadata = '') {
  const link = new URL(path, origin).href
  const body = publishedBodyMarkup(site, page, link)
  const segments = page.slug.split('/')
  const name = segments.pop()!
  const parent = type === 'page' ? pageIds.get(segments.join('/')) : undefined
  return '<item>' + [
   tag('title', page.title), tag('link', link), tag('pubDate', new Date(date).toUTCString()),
   `<guid isPermaLink="true">${escape(link)}</guid>`, metadata,
   '<content:encoded>' + cdata(body) + '</content:encoded>',
   tag('wp:post_id', String(id)), tag('wp:post_name', name), tag('wp:post_type', type),
   tag('wp:post_date_gmt', new Date(date).toISOString().slice(0, 19).replace('T', ' ')),
   tag('wp:post_parent', String(parent ?? 0)), tag('wp:status', isProtected(site, page) ? 'private' : 'publish'),
  ].join('') + '</item>'
 }

 const items = pages.map((page, index) => item(index + 1, 'page', page, pagePath(site, page.slug), live.created_at))
 for (const post of site.blogPosts ?? []) {
  const metadata = tag('dc:creator', post.byline) + tag('excerpt:encoded', post.excerpt)
  items.push(item(items.length + 1, 'post', post.content, blogPostPath(site, post), post.publishedAt, metadata))
 }
 const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"><channel>\n' +
  [tag('title', site.name), tag('link', siteUrl), tag('description', site.description), tag('wp:wxr_version', '1.2'),
   tag('wp:base_site_url', siteUrl), tag('wp:base_blog_url', siteUrl), ...items].join('\n') + '\n</channel></rss>'
 // XML 1.0 excludes a few code points that the page editor can store as text.
 return xml.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\ufffd')
}
