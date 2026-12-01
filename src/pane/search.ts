import {brandHead} from './brand'
import { isProtected } from './access'
import { liveSnapshot } from './outage'
import { capabilities } from './roles'
import { activePages, homeSlug, pagePath } from './pages'
import { operatorAuth, runtimeBindings, type Bindings } from '../auth.server'
import { prepare, revision } from './content'
import type { Page, Revision, Site } from './model'
import { document } from './views'
import { escape } from './ui/kit'
import { searchView } from './search-view'
import { visibleTranslationPair } from './translations'

async function liveRevision(env: Bindings): Promise<Revision | null> {
 if(env.PANE_LIVE)return liveSnapshot(env)
 const row = await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 return row ? revision(row) : null
}
const text = (body: string, type: string, status = 200) => new Response(body, {status, headers: {'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'}})
const indexable = (site: Site, page: Page) => !isProtected(site,page) && !page.hidden && page.slug !== site.notFound && !page.search?.noindex

function alternates(site: Site, page: Page, origin: string, xml = false): string {
 const pair = visibleTranslationPair(site,page)
 if (!pair) return ''
 const url = (candidate: Page) => new URL(pagePath(site,candidate.slug),origin).href
 if ([pair.en,pair.es].some(candidate => candidate.search?.noindex || (candidate.search?.canonical && candidate.search.canonical !== url(candidate)))) return ''
 return ([['en', pair.en], ['es', pair.es], ['x-default', pair.en]] as const).map(([language, candidate]) =>
  `<${xml ? 'xhtml:' : ''}link rel="alternate" hreflang="${language}" href="${escape(url(candidate))}"${xml ? ' />' : '>'}`).join('')
}

function sitemap(live: Revision, origin: string): string {
 const {site} = live
 const entries = activePages(site).filter(page => indexable(site,page)).map(page =>
  `<url><loc>${escape(origin + pagePath(site,page.slug))}</loc><lastmod>${escape(live.created_at)}</lastmod>${alternates(site,page,origin,true)}</url>`)
 return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${entries.join('')}</urlset>`
}

export async function searchResponse(request: Request, original: Bindings): Promise<Response | null> {
 const url = new URL(request.url), path = url.pathname
 if (!['/sitemap.xml', '/robots.txt', '/app/search'].includes(path)) return null
 const env = runtimeBindings(original), origin = new URL(env.AUTH_ORIGIN).origin
 if (path !== '/app/search') {
  if (!['GET', 'HEAD'].includes(request.method)) return text('Method not allowed.', 'text/plain', 405)
  const live = await liveRevision(env)
  if (!live) return text('Website not published.', 'text/plain', 404)
  const body = path === '/robots.txt' ? (live.site.robots ?? 'User-agent: *\nAllow: /site\n') + `\nSitemap: ${origin}/sitemap.xml\n` : sitemap(live,origin)
  return text(request.method === 'HEAD' ? '' : body, path === '/robots.txt' ? 'text/plain; charset=utf-8' : 'application/xml; charset=utf-8')
 }
 if (request.method === 'POST' && (url.origin !== origin || request.headers.get('Origin') !== origin)) return text('Same-origin request required.', 'text/plain', 403)
 const session = await operatorAuth(env).getSession(request)
 if (!session) return new Response(null, {status: 303, headers: {location: '/signin?returnTo=%2Fapp%2Fsearch'}})
 const caps=await capabilities(env.DB,session.operator)
 if (!caps.includes('pages:write')) return text('An owner or admin must edit search settings.', 'text/plain', 403)
 if (!['GET', 'POST'].includes(request.method)) return text('Method not allowed.', 'text/plain', 405)
 if (request.method === 'POST') {
  if (Number(request.headers.get('content-length') ?? 0) > 40000) return text('Search settings too large.', 'text/plain', 413)
  try {
   const form = await request.formData(), base = String(form.get('base') ?? '')
   const latest = await env.DB.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC LIMIT 1').first()
   if (!latest || latest.id !== base) return text('A newer draft exists. Reload search settings before saving.', 'text/plain', 409)
   const draft = revision(latest)
   if(!caps.includes('settings:write')&&form.has('robots')&&String(form.get('robots'))!==(draft.site.robots??''))return text('Only owners and admins can change robots rules.','text/plain',403)
   const site = {...draft.site, ...(caps.includes('settings:write')?{robots:String(form.get('robots')??'')}:{}), pages: draft.site.pages.map(page => page.deleted ? page : ({...page, search: {title: String(form.get(`${page.slug}.title`) ?? ''), description: String(form.get(`${page.slug}.description`) ?? ''), canonical: String(form.get(`${page.slug}.canonical`) ?? ''), noindex: form.has(`${page.slug}.noindex`)}}))}
   await prepare(env.DB, session.operator.id, site,base)
   return new Response(null, {status: 303, headers: {location: '/app/search?saved=1'}})
  } catch (error) { return text(error instanceof Error ? error.message : 'Invalid search settings.', 'text/plain', 400) }
 }
 const row = await env.DB.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC LIMIT 1').first()
 if (!row) return document('Search settings', '<main id="main" class="public-shell"><h1>Search settings</h1><p><a href="/app">Prepare your first site</a> before editing search settings.</p></main>')
 return document('Search settings', searchView(revision(row), origin, url.searchParams.has('saved') ? 'Search draft prepared. Review and publish it from Sites.' : '',caps.includes('settings:write')))
}

/** Decorate the document using the same snapshot that supplied its body. */
export function pageSearchMetadata(request: Request, response: Response, original: Bindings, site: Site, page: Page, preview = false): Response {
 if (request.method !== 'GET' || response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response
 if (!preview && response.headers.get('x-robots-tag')?.includes('noindex')) return response
 const origin = new URL(runtimeBindings(original).AUTH_ORIGIN).origin, url = new URL(request.url)
 const canonicalOrigin = new URL(original.AUTH_ORIGIN).origin
 const search = page.search ?? {}, canonical = search.canonical || new URL(pagePath(site,page.slug),canonicalOrigin).href
 const noindex = isProtected(site,page) || preview || url.origin !== origin || !!original.RER_DEV_ORIGIN || search.noindex
 const headers = new Headers(response.headers)
 if(site.brand)headers.set('content-security-policy',(headers.get('content-security-policy')??'').replace("img-src 'self'","img-src 'self' data:"))
 if (noindex) headers.set('x-robots-tag', 'noindex, nofollow')
 const title = search.title || (page.translationOf ? page.title : site.name)
 const description = search.description || (page.translationOf ? '' : site.description)
 const links = preview ? '' : alternates(site,page,canonicalOrigin)
 const updated = new Response(response.body, {status: response.status, headers})
 return new HTMLRewriter().on('title', {element(element) {element.setInnerContent(title)}}).on('head', {element(element) {
  element.append(`${brandHead(site,url.origin,title,description,canonical)}${description || !page.translationOf ? `<meta name="description" content="${escape(description)}">` : ''}<link rel="canonical" href="${escape(canonical)}">${links}${noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}`, {html: true})
 }}).transform(updated)
}

export async function previewSearchMetadata(request: Request, response: Response, original: Bindings): Promise<Response> {
 const url = new URL(request.url)
 if (!url.pathname.startsWith('/preview/')) return response
 const headers = new Headers(response.headers)
 headers.set('x-robots-tag', 'noindex, nofollow')
 response = new Response(response.body, {status: response.status, headers})
 if (request.method !== 'GET' || response.status !== 200 || !headers.get('content-type')?.includes('text/html')) return response
 const [, , id, ...parts] = url.pathname.split('/')
 const row = await runtimeBindings(original).DB.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first()
 if (!row) return response
 const {site} = revision(row)
 const slug = decodeURIComponent(parts.join('/')) || homeSlug(site)
 const page = activePages(site).find(page => page.slug === slug)
 return page ? pageSearchMetadata(request,response,original,site,page,true) : response
}
