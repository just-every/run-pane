import {brandHead} from './brand'
import { isProtected } from './access'
import { liveSnapshot } from './outage'
import { capabilities } from './roles'
import { activePages, homeSlug, pageId, pagePath } from './pages'
import { publishedTranslation, translationPages } from './page-translations'
import { blogPostPath } from './post-links'
import { collectionItemPath } from './collection-page'
import { libraryFilePrefix } from './library-files'
import { operatorAuth, runtimeBindings, type Bindings } from '../auth.server'
import { DraftConflict, prepare, revision } from './content'
import type { Page, Revision, Site } from './model'
import { document } from './views'
import { escape } from './ui/kit'
import { searchView } from './search-view'

async function liveRevision(env: Bindings): Promise<Revision | null> {
 if(env.PANE_LIVE)return liveSnapshot(env)
 const row = await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 return row ? revision(row) : null
}
/** The first site as the installer left it. Search engines wait until a person or
 * an agent publishes anything. Every other site is answered without a read. */
async function untouchedStarter(env: Bindings, live: {actor?: unknown}): Promise<boolean> {
 if (live.actor !== 'installer') return false
 // During a database outage nobody can say. A site somebody published must not drop out of search then.
 try { return !await env.DB.prepare("SELECT 1 FROM pane_approvals WHERE actor!='installer' LIMIT 1").first() } catch { return false }
}
const text = (body: string, type: string, status = 200) => new Response(body, {status, headers: {'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}})

function alternates(site: Site, page: Page, origin: string, element: 'link' | 'xhtml:link') {
 const pair = publishedTranslation(site, page)
 if (!pair || pair.english.search?.noindex || pair.spanish.search?.noindex) return ''
 const english = origin + pagePath(site,pair.english.slug), spanish = origin + pagePath(site,pair.spanish.slug)
 if ((pair.english.search?.canonical ?? english) !== english || (pair.spanish.search?.canonical ?? spanish) !== spanish) return ''
 const close = element === 'link' ? '>' : '/>'
 return Object.entries({en:english, es:spanish, 'x-default':english}).map(([language,href]) =>
  `<${element} rel="alternate" hreflang="${language}" href="${escape(href)}"${close}`).join('')
}

function sitemap(live: Revision, origin: string, listed: boolean): string {
 const site = live.site
 const urls: string[] = []
 const redirects = new Set(site.redirects?.map(redirect => redirect.from))
 const add = (path: string, lastmod = live.created_at, alternateLinks = '') => {
  if (!redirects.has(path)) urls.push(`<url><loc>${escape(origin + path)}</loc><lastmod>${escape(lastmod)}</lastmod>${alternateLinks}</url>`)
 }
 if (listed && !isProtected(site)) {
  for (const page of activePages(site)) {
   if (!page.hidden && page.slug !== site.notFound && !page.search?.noindex && !isProtected(site, page)) {
    add(pagePath(site, page.slug), live.created_at, alternates(site,page,origin,'xhtml:link'))
   }
  }
  for (const post of site.blogPosts ?? []) {
   const {content} = post
   if (content.hidden || content.deleted || content.search?.noindex || isProtected(site, content)) continue
   const path = blogPostPath(site, post)
   if (path.startsWith(libraryFilePrefix)) continue
   const updated = Date.parse(post.updatedAt)
   add(path, Number.isFinite(updated) ? new Date(updated).toISOString() : live.created_at)
  }
  for (const collection of site.collections ?? []) {
   for (const item of collection.items) add(collectionItemPath(collection, item))
  }
 }
 return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join('')}</urlset>`
}

function translationSettings(site: Site, form: FormData) {
 const {english, spanish} = translationPages(site)
 const choices = new Set(spanish.map(pageId))
 return english.flatMap(page => {
  const english = pageId(page), field = `${page.slug}.spanish`
  const spanish = form.has(field) ? form.get(field) : site.pageTranslations?.find(pair => pair.english === english)?.spanish
  if (!spanish) return []
  if (typeof spanish !== 'string' || !choices.has(spanish)) throw Error('Choose a Spanish draft page from this site.')
  return [{english, spanish}]
 })
}

export async function searchResponse(request: Request, original: Bindings): Promise<Response | null> {
 const url = new URL(request.url), path = url.pathname
 if (!['/sitemap.xml', '/robots.txt', '/app/search'].includes(path)) return null
 const env = runtimeBindings(original), origin = new URL(env.AUTH_ORIGIN).origin
 if (path !== '/app/search') {
  if (!['GET', 'HEAD'].includes(request.method)) return text('Method not allowed.', 'text/plain', 405)
  const live = await liveRevision(env)
  if (!live) return text('Website not published.', 'text/plain', 404)
  const body = path === '/robots.txt' ? (live.site.robots ?? 'User-agent: *\nAllow: /site\n') + `\nSitemap: ${origin}/sitemap.xml\n` : sitemap(live, origin, !await untouchedStarter(env, live))
  return text(request.method === 'HEAD' ? '' : body, path === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8')
 }
 if (request.method === 'POST' && (url.origin !== origin || request.headers.get('Origin') !== origin)) return text('Same-origin request required.', 'text/plain', 403)
 const session = await operatorAuth(env).getSession(request)
 if (!session) return new Response(null, {status: 303, headers: {location: '/signin?returnTo=%2Fapp%2Fsearch'}})
 const caps=await capabilities(env.DB,session.operator)
 if (!caps.includes('pages:write')) return text('Page editing access is required to edit search settings.', 'text/plain', 403)
 if (!['GET', 'POST'].includes(request.method)) return text('Method not allowed.', 'text/plain', 405)
 if (request.method === 'POST') {
  if (Number(request.headers.get('content-length') ?? 0) > 40000) return text('Search settings too large.', 'text/plain', 413)
  try {
   const form = await request.formData(), base = String(form.get('base') ?? '')
   const latest = await env.DB.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
   if (!latest || latest.id !== base) return text('A newer draft exists. Reload search settings before saving.', 'text/plain', 409)
   const draft = revision(latest)
   if(!caps.includes('settings:write')&&form.has('robots')&&String(form.get('robots'))!==(draft.site.robots??''))return text('Only owners and admins can change robots rules.','text/plain',403)
   if (form.get('translations') === 'yes') {
    await prepare(env.DB, session.operator.id, {...draft.site, pageTranslations:translationSettings(draft.site,form)},base)
    return new Response(null, {status:303, headers:{location:'/app/search?saved=translations#translation-settings'}})
   }
   const site = {...draft.site, ...(caps.includes('settings:write')?{robots:String(form.get('robots')??'')}:{}), pages: draft.site.pages.map(page => page.deleted ? page : ({...page, search: {title: String(form.get(`${page.slug}.title`) ?? ''), description: String(form.get(`${page.slug}.description`) ?? ''), canonical: String(form.get(`${page.slug}.canonical`) ?? ''), noindex: form.has(`${page.slug}.noindex`)}}))}
   await prepare(env.DB, session.operator.id, site,base)
   return new Response(null, {status: 303, headers: {location: '/app/search?saved=1'}})
  } catch (error) {
   if (error instanceof DraftConflict) return text('A newer draft exists. Reload search settings before saving.', 'text/plain', 409)
   return text(error instanceof Error ? error.message : 'Invalid search settings.', 'text/plain', 400)
  }
 }
 const row = await env.DB.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
 if (!row) return document('Search settings', '<main id="main" class="public-shell"><h1>Search settings</h1><p><a href="/app">Prepare your first site</a> before editing search settings.</p></main>')
 const saved = url.searchParams.get('saved')
 const notice = saved === 'translations' ? 'Translation links saved in the draft.' : saved ? 'Search draft prepared. Review and publish it from Sites.' : ''
 return document('Search settings', searchView(revision(row), origin, notice,caps.includes('settings:write')))
}

/** Live metadata uses the very same revision as the rendered page. */
export async function searchMetadata(request: Request, response: Response, original: Bindings, live?: {site: Site; page: Page; actor?: unknown}): Promise<Response> {
 const url = new URL(request.url), preview = url.pathname.startsWith('/preview/')
 if (preview) { const headers = new Headers(response.headers); headers.set('x-robots-tag', 'noindex, nofollow'); response = new Response(response.body, {status: response.status, headers}) }
 if ((!preview && !live) || request.method !== 'GET' || response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response
 const env = runtimeBindings(original), origin = new URL(env.AUTH_ORIGIN).origin
 let site = live?.site, page = live?.page
 if (preview) {
  const parts = url.pathname.split('/')
  const row = await env.DB.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(parts[2].split('.')[0]).first()
  if (!row) return response
  site = revision(row).site
  const slug = decodeURIComponent(parts.slice(3).join('/')) || homeSlug(site)
  page = activePages(site).find(page => page.slug === slug)
 }
 if (!site || !page) return response
 const search = page.search ?? {}, canonical = search.canonical || new URL(pagePath(site,page.slug), original.AUTH_ORIGIN).href
 if(!preview&&response.headers.get('x-robots-tag')?.includes('noindex'))return response
 const noindex = isProtected(site,page) || preview || url.origin !== origin || !!original.RER_DEV_ORIGIN || search.noindex || !!live && await untouchedStarter(env, live)
 const headers = new Headers(response.headers)
 if(site.brand)headers.set('content-security-policy',(headers.get('content-security-policy')??'').replace("img-src 'self'","img-src 'self' data:"))
 if (noindex) headers.set('x-robots-tag', 'noindex, nofollow')
 const title = search.title || site.name
 const description = search.description || site.description
 const languageLinks = !preview && url.origin === origin ? alternates(site,page,origin,'link') : ''
 const metadata = `${brandHead(site,url.origin,title,description,canonical,preview||!isProtected(site,page)?page:undefined)}<meta name="description" content="${escape(description)}"><link rel="canonical" href="${escape(canonical)}">${languageLinks}${noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}`
 const updated = new Response(response.body, {status: response.status, headers})
 return new HTMLRewriter().on('title', {element(element) {element.setInnerContent(title)}}).on('head', {element(element) {
  element.append(metadata, {html: true})
 }}).transform(updated)
}
