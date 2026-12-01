import {isProtected} from './access'
import type {Page, Site} from './model'
import {activePages, homeSlug, pageId} from './pages'

export type PageTranslation = {english: string; spanish: string}
export const isSpanishPage = (page: Page) => page.slug.startsWith('es/')
export const translationSource = (site: Site | undefined, spanish: string) =>
 site?.pageTranslations?.find(pair => pair.spanish === spanish)?.english

export function translationPages(site: Site) {
 const pages = activePages(site).filter(page => page.slug !== site.notFound)
 return {
  english: pages.filter(page => !isSpanishPage(page)),
  spanish: pages.filter(page => isSpanishPage(page) && page.slug !== homeSlug(site)),
 }
}

export function normalizePageTranslations(site: Site, value: unknown): PageTranslation[] {
 if (value === undefined) return []
 if (!Array.isArray(value)) throw Error('Provide a list of English and Spanish page pairs.')
 const pages = translationPages(site)
 const englishIds = new Set(pages.english.map(pageId)), spanishIds = new Set(pages.spanish.map(pageId))
 const englishUsed = new Set<string>(), spanishUsed = new Set<string>()
 return value.flatMap(pair => {
  if (typeof pair?.english !== 'string' || typeof pair?.spanish !== 'string') throw Error('Each translation pair needs two page identities.')
  const {english, spanish} = pair
  // Removing a page or moving it out of its language retires the pair in this revision.
  if (!englishIds.has(english) || !spanishIds.has(spanish)) return []
  if (englishUsed.has(english) || spanishUsed.has(spanish)) throw Error('A page can only be in one English and Spanish pair.')
  englishUsed.add(english)
  spanishUsed.add(spanish)
  return [{english, spanish}]
 })
}

export function publishedTranslation(site: Site, page: Page) {
 const id = pageId(page)
 const pair = site.pageTranslations?.find(pair => pair.english === id || pair.spanish === id)
 if (!pair) return
 const pages = activePages(site).filter(page => !page.hidden && page.slug !== site.notFound && !isProtected(site,page))
 const english = pages.find(page => pageId(page) === pair.english)
 const spanish = pages.find(page => pageId(page) === pair.spanish)
 if (english && spanish) return {english, spanish}
}
