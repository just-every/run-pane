import {isProtected} from './access'
import {bodyMarkup} from './blog-public'
import type {Revision} from './model'
import {activePages,pagePath} from './pages'
import {blogPostPath} from './post-links'

const xmlText = (value: string) => value.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
const tag = (name: string, value: string) => '<' + name + '><![CDATA[' + xmlText(value).replaceAll(']]>', ']]]]><![CDATA[>') + ']]></' + name + '>'

export function siteWxr({site,created_at}: Revision, origin: string): string {
 const siteUrl = new URL('/site', origin).href
 const pages = activePages(site).map(page => ({page, path:pagePath(site,page.slug), type:'page', date:created_at}))
 const posts = (site.blogPosts ?? []).map(post => ({page:post.content, path:blogPostPath(site,post), type:'post', date:post.publishedAt}))
 const items = [...pages,...posts].map(({page,path,type,date}, index) => {
  const url = new URL(path, origin).href, published = new Date(date)
  const timestamp = published.toISOString().slice(0,19).replace('T',' ')
  return '<item>' + [
   tag('title', page.title),
   tag('link', url),
   tag('guid', url),
   tag('pubDate', published.toUTCString()),
   tag('content:encoded', bodyMarkup(site,page,url)),
   tag('wp:post_id', String(index+1)),
   tag('wp:post_name', page.slug.split('/').at(-1)!),
   tag('wp:post_date', timestamp),
   tag('wp:post_date_gmt', timestamp),
   tag('wp:post_type', type),
   tag('wp:status', isProtected(site,page) ? 'private' : 'publish'),
   tag('wp:post_parent', '0'),
  ].join('') + '</item>'
 })
 return '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>' +
  tag('title', site.name) + tag('link', siteUrl) + tag('description', site.description) +
  tag('wp:wxr_version', '1.2') + tag('wp:base_site_url', siteUrl) + tag('wp:base_blog_url', siteUrl) +
  items.join('') + '</channel></rss>'
}
