import type { Page, Site } from './model'
import type { MenuItem } from './navigation'

export const starterLayouts = {
 landing: {title:'Landing page', body:'Welcome\nIntroduce your business and the people you help.\n\nWhy choose us\nExplain what makes your service useful.\n\nGet started\nTell visitors how to take the next step.'},
 service: {title:'Service detail', body:'About this service\nDescribe what is included.\n\nHow it works\nExplain the steps and what customers can expect.\n\nRequest this service\nAdd your contact details or a link to your contact page.'},
 team: {title:'Team', body:'Meet our team\nIntroduce your people and their experience.\n\nTeam member\nReplace this with a name, role and biography.'},
 menu: {title:'Menu', body:'Our menu\nDescribe your menu and any dietary information.\n\nMenu item\nReplace this with an item description and price.'},
 pricing: {title:'Pricing', body:'Choose your service\nExplain what your prices include.\n\nPricing option\nReplace this with a package, price and included services.'},
 faq: {title:'FAQ', body:'What should I know?\nReplace this with an answer to a common question.\n\nHow do I get started?\nExplain the next step for your customers.'},
 location: {title:'Location', body:'Visit us\nReplace this with your business address.\n\nOpening hours\nAdd your opening hours and holiday information.\n\nGetting here\nExplain directions, parking and accessibility.'},
} as const
export type StarterLayout = keyof typeof starterLayouts
export function starterPage(layout: unknown): Pick<Page,'body'|'layout'> {
 if (typeof layout !== 'string' || !Object.hasOwn(starterLayouts,layout)) throw Error('Choose a supported starter layout.')
 return {layout:layout as StarterLayout,body:starterLayouts[layout as StarterLayout].body}
}
export const pageId = (page: Page) => page.id ?? page.slug
export const activePages = (site: Site) => site.pages.filter(page => !page.deleted)
export const homeSlug = (site: Site) => site.home ?? site.pages.find(page => !page.deleted && !page.translationOf && page.slug === 'home')?.slug ?? site.pages.find(page => !page.deleted && !page.translationOf)?.slug
export const pageRouteSlug = (page: Page) => page.translationOf ? 'es/' + page.slug : page.slug
export function pagePath(site: Site, slug: string): string {
 if (slug === homeSlug(site)) return '/site'
 const page = site.pages.find(page => page.slug === slug && !page.deleted)
 return '/site/' + (page ? pageRouteSlug(page) : slug).split('/').map(encodeURIComponent).join('/')
}
export function pageForRoute(site: Site, slug: string): Page | undefined {
 const pages = activePages(site)
 return slug ? pages.find(page => pageRouteSlug(page) === slug) : pages.find(page => page.slug === homeSlug(site))
}
export function cleanSlug(value: unknown): string {
 if (typeof value !== 'string' || value.length > 240 || !/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(value) || ['search','visit'].includes(value.split('/')[0])) throw Error('Use a clean lowercase URL with letters, numbers, hyphens and optional folders; search and visit are reserved.')
 return value
}
export function folderName(value: unknown): string {
 if (typeof value !== 'string' || value.length > 120 || /[\u0000-\u001f]/.test(value)) throw Error('Folder names need text up to 120 characters.')
 return value.normalize('NFC').trim()
}
export function normalizePageOrganization(input: Site, pages: Page[]): Partial<Site> {
 const ids = pages.map(pageId)
 if (new Set(ids).size !== ids.length) throw Error('Every page needs a unique identity.')
 const active = pages.filter(page => !page.deleted)
 if (!active.length) throw Error('Keep at least one page in the site.')
 if (new Set(active.map(page => page.slug)).size !== active.length) throw Error('Each live page needs a unique URL.')
 if (new Set(active.map(pageRouteSlug)).size !== active.length) throw Error('A Spanish URL would replace an existing page.')
 const byId = new Map(pages.map(page => [pageId(page),page]))
 const translated = new Set<string>()
 for (const page of active) {
  const source = page.translationOf
  if (!source) continue
  const english = byId.get(source)
  if (!english || english.translationOf) throw Error('Choose an existing English page for the Spanish translation.')
  if (translated.has(source)) throw Error('Each English page can have one Spanish translation.')
  translated.add(source)
 }
 if (!active.some(page => !page.translationOf)) throw Error('Keep at least one English page in the site.')
 for (const name of ['home','notFound'] as const) if (input[name] !== undefined && !active.some(page => page.slug === input[name])) throw Error(`Choose an existing page for ${name}.`)
 if (active.some(page => page.translationOf && (page.slug === input.home || page.slug === input.notFound))) throw Error('Choose English pages for the default home and not-found pages.')
 if (input.home && input.home === input.notFound) throw Error('Choose different home and not-found pages.')
 if (input.folders !== undefined && (!Array.isArray(input.folders) || input.folders.some(value => typeof value !== 'string'))) throw Error('Provide a list of folders.')
 const folders = [...new Set([...(input.folders ?? []).map(folderName), ...pages.map(page => page.folder ?? '')].filter(Boolean))]
 return {...(input.home ? {home: input.home} : {}), ...(input.notFound ? {notFound: input.notFound} : {}), ...(folders.length ? {folders} : {})}
}
/** The organizer edits stable IDs while URLs, order and folder membership change. */
export function structureFromForm(base: Site, raw: unknown): Site {
 if (raw === undefined) return base
 if (typeof raw !== 'string') throw Error('Page organization must be text.')
 const structure = JSON.parse(raw)
 if (!structure || !Array.isArray(structure.pages) || !Array.isArray(structure.folders)) throw Error('Provide pages and folders.')
 const original = new Map(base.pages.map(page => [pageId(page), page]))
 const pages: Page[] = structure.pages.map((entry: any) => {
  if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 240 || typeof entry.title !== 'string' || !entry.title.trim()) throw Error('Each page needs a title and identity.')
  const old = original.get(entry.id)
  const source = entry.sourceId === undefined ? undefined : original.get(entry.sourceId)
  if (entry.sourceId !== undefined && (!source || source.deleted)) throw Error('Choose an active page to duplicate.')
  const initial = source ? {...source, ...(source.slug === 'contact' ? {kind:'contact' as const} : {})} : entry.layout ? starterPage(entry.layout) : {body:entry.title}
  if ('translationOf' in initial) delete initial.translationOf
  return {...(old ?? initial), id: entry.id, slug: cleanSlug(entry.slug), title: entry.title, folder: folderName(entry.folder ?? ''), hidden: entry.hidden === true, deleted: entry.deleted === true, ...(old?.slug === 'contact' ? {kind: 'contact' as const} : {})}
 })
 // Undoing an already-saved addition removes it from the organizer without
 // losing its body: the immutable draft keeps a recoverable deleted entry.
 for (const [id,page] of original) if (!pages.some(candidate=>pageId(candidate)===id)) pages.push({...page,deleted:true})
 const selected = (id: unknown) => id ? pages.find(page => pageId(page) === id && !page.deleted)?.slug : undefined
 const home = selected(structure.home), notFound = selected(structure.notFound)
 if (!home || (structure.notFound && !notFound)) throw Error('Choose existing active home and not-found pages.')
 const remap = new Map(base.pages.map(old => [old.slug, pages.find(page => pageId(page) === pageId(old))]))
 const menu = (items: MenuItem[]): MenuItem[] => items.flatMap(item => {
  const page = item.page ? remap.get(item.page) : undefined
  if (item.page && (!page || page.deleted)) return []
  const children = item.children ? menu(item.children) : undefined
  if (!item.page && !item.url && !children?.length) return []
  return [{...item, ...(page ? {page: page.slug} : {}), ...(children ? {children} : {})}]
 })
 return {...base, pages, home, notFound, folders: structure.folders.map(folderName), ...(base.navigation ? {navigation: {...base.navigation, main: menu(base.navigation.main), footer: menu(base.navigation.footer)}} : {})}
}

/** Offers compare the draft's identities with the current published routes. */
export function redirectOffers(site: Site, live: Site | null): NonNullable<Site['redirectOffers']> {
 if (!live) return []
 const routes = new Set(activePages(site).map(page => pagePath(site,page.slug)))
 const offers=activePages(live).flatMap(old => {
  const page = site.pages.find(page => pageId(page) === pageId(old)), from = pagePath(live,old.slug)
  if (routes.has(from) || site.redirects?.some(redirect => redirect.from === from)) return []
  return [{from, to: page && !page.deleted ? pagePath(site,page.slug) : '/site', reason: page && !page.deleted ? 'renamed' as const : 'deleted' as const}]
 })
 for(const old of live.blogPosts??[]){
  const priorBlog=live.blogs?.find(blog=>blog.id===old.blog),blog=site.blogs?.find(blog=>blog.id===old.blog)
  if(!priorBlog||!blog)continue
  const from='/site/'+priorBlog.prefix+'/'+old.content.slug,post=site.blogPosts?.find(post=>post.id===old.id),to=post?'/site/'+blog.prefix+'/'+post.content.slug:'/site/'+blog.prefix
  if(from===to||site.redirects?.some(redirect=>redirect.from===from)||offers.some(offer=>offer.from===from))continue
  offers.push({from,to,reason:post?'renamed':'deleted'})
 }
 return offers
}
