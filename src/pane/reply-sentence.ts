import type { Page, Site } from './model'
import { isSpanishPage } from './page-translations'
import { pageId } from './pages'

/** What a visitor agreed to by sending a form: the exact words beside its send button. */
export type Agreed = { text: string; at: string }

// It asks for an answer and nothing else. Marketing has its own separate box.
// The view pane_revision_parts knows these sentences too: another one here needs a migration of that view.
const standard: Record<string, string> = {
 'en-US': 'Please reply to me by email about this inquiry.',
 en: 'Please reply to me by email about this enquiry.',
 es: 'Por favor, respóndanme por correo electrónico sobre esta consulta.',
 fr: 'Veuillez me répondre par courriel au sujet de cette demande.',
}

/** The language one page is written in, which can differ from the site's. */
export function pageLocale(site: Site, page: Page | undefined) {
 const locale = site.locale?.locale
 if (page && isSpanishPage(page)) return 'es'
 if (page && locale && !locale.startsWith('en-') && site.pageTranslations?.some(pair => pair.english === pageId(page))) return 'en'
 return locale
}
const language = (locale = 'en') => locale.slice(0, 2)
/** Pane gave the page this sentence by itself, in one language or another. */
export const givenReplySentence = (page: Page | undefined) => !!page?.replySentence && Object.values(standard).includes(page.replySentence)
export const standardReplySentence =(site: Site, page: Page) => { const locale = pageLocale(site, page) ?? 'en'; return standard[locale] ?? standard[language(locale)] }

export function normalizeReplySentence(value: unknown): string | undefined {
 if (value === undefined || value === null) return undefined
 const text = typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim() : null
 if (text === null || text.length > 300 || /[\x00-\x1f\x7f]/.test(text)) throw Error('Write the reply sentence as plain text, up to 300 characters.')
 return text || undefined
}

/** True for the built-in contact form and any reusable form with an email field. */
export function asksForEmail(site: Site, page: Page) {
 if (page.formId) return !!site.forms?.find(form => form.id === page.formId)?.fields.some(field => field.type === 'email')
 return page.kind === 'contact' || page.slug === 'contact'
}

/** Give each form that asks for an email address its sentence when a draft is
 * saved. Published revisions stay as they are. The site's own words are kept, and
 * so is a standard sentence that already stands there in the language of the page. */
export function withReplySentences(site: Site, include: (page: Page) => boolean = () => true): Site {
 const spoken = new Map(Object.entries(standard).map(([locale, words]) => [words, language(locale)]))
 const kept = (page: Page) => !!page.replySentence && (spoken.get(page.replySentence) ?? language(pageLocale(site, page))) === language(pageLocale(site, page))
 return {...site, pages: site.pages.map(page => page.deleted || !include(page) || !asksForEmail(site, page) || kept(page) ? page : {...page, replySentence: standardReplySentence(site, page)})}
}
