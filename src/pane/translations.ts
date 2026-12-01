import { isProtected } from './access'
import type { Page, Site } from './model'
import { activePages, pageId } from './pages'

export function translationPair(site: Site, page: Page): {en: Page; es: Page} | undefined {
 const pages = activePages(site)
 const en = page.translationOf ? pages.find(candidate => pageId(candidate) === page.translationOf && !candidate.translationOf) : page
 const es = page.translationOf ? page : pages.find(candidate => candidate.translationOf === pageId(page))
 if (en && es) return {en, es}
}

export function visibleTranslationPair(site: Site, page: Page): ReturnType<typeof translationPair> {
 const pair = translationPair(site,page)
 if (pair && [pair.en,pair.es].every(candidate => !candidate.hidden && candidate.slug !== site.notFound && !isProtected(site,candidate))) return pair
}
