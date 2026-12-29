import { translationSource } from '../page-translations'
import { homeSlug, pageId } from '../pages'
// What a draft changes against the live site, page by page and paragraph by
// paragraph (by position), so the editor marks exactly what publishing changes.
import type { Page, Site } from '../model'
import { usDefaults } from '../locale'
import { normalizeNavigation } from '../navigation'
import { paragraphs } from '../public-view'
import { normalizeSearch } from '../search-settings'

export type Mark = 'same' | 'changed' | 'new'
export type PageChange = { styles?:boolean; changed: boolean; title: boolean; search: boolean; embed: boolean; acknowledgment: boolean; replySentence?: boolean; analytics: boolean; goals?: boolean; structure: boolean; marks: Mark[]; removed: number }

export function pageChange(draft: Page, live: Page | undefined, translationChanged = false): PageChange {
  const after = paragraphs(draft.body)
  if (!live) return { changed: true, title: true, search: false, embed: false, acknowledgment: false, analytics: false, structure:true, marks: after.map(() => 'new'), removed: 0 }
  const before = paragraphs(live.body)
  const marks: Mark[] = after.map((text, index) => index >= before.length ? 'new' : text === before[index] ? 'same' : 'changed')
  const removed = Math.max(0, before.length - after.length), title = draft.title !== live.title
  const search = JSON.stringify(normalizeSearch(draft.search ?? {})) !== JSON.stringify(normalizeSearch(live.search ?? {}))
  const embed = JSON.stringify(draft.embed) !== JSON.stringify(live.embed)
  const organization = (page: Page) => JSON.stringify([page.slug,page.folder,page.hidden,page.deleted,page.searchBox,page.links ?? [],page.layout,page.business,page.access,page.formId,page.sections,page.customCode])
  const structure = translationChanged || organization(draft) !== organization(live)
    // The words of an imported page are counted as paragraphs. Only its headings, links and pictures are something else.
    || draft.body === live.body && draft.importedHtml !== live.importedHtml
  const acknowledgment = JSON.stringify(draft.acknowledgment) !== JSON.stringify(live.acknowledgment)
  const replySentence = draft.replySentence !== live.replySentence
  return { structure,search, embed, acknowledgment, replySentence, analytics: false, changed: structure || acknowledgment || replySentence || embed || search || title || removed > 0 || marks.some(mark => mark !== 'same'), title, marks, removed }
}

// The first edit can spell out defaults that the public page already uses.
// Compare them here only. Revision identity and review still use the saved data.
function sharedSettings(site: Site, other: Site, pages = site.pages) {
  const navigation = site.navigation ?? (other.navigation && {
    ...normalizeNavigation(undefined, site.pages), details: site.description,
  })
  return JSON.stringify([site.name, site.description, site.media, site.brand, site.forms, site.access,
    site.locale ?? usDefaults, navigation, site.socials ?? {}, homeSlug(site), site.notFound,
    site.folders, site.redirects ?? [], pages.map(pageId)])
}

/** Every page's change, keyed by slug; all unchanged when the draft is the live site. */
export function siteChanges(draft: Site | undefined, live: Site | undefined, same: boolean): Record<string, PageChange> {
  const stylesChanged=!same&&JSON.stringify(draft?.styles??null)!==JSON.stringify(live?.styles??null)
  const campaigns = !same && JSON.stringify(draft?.analyticsCampaigns ?? []) !== JSON.stringify(live?.analyticsCampaigns ?? [])
  const goals = !same && JSON.stringify(draft?.goals ?? []) !== JSON.stringify(live?.goals ?? [])
  const home = draft && homeSlug(draft)
  const shared = !same && draft && live && sharedSettings(draft, live,
    draft.pages.filter(page => live.pages.some(old => pageId(old) === pageId(page)))) !== sharedSettings(live, draft)
  // A page that went to the trash before it was ever public changes nothing for a visitor.
  return Object.fromEntries((draft?.pages ?? []).filter(page => !page.deleted || live?.pages.some(old => pageId(old) === pageId(page) && !old.deleted)).map(page => [page.slug, {
    ...pageChange(page, same ? page : live?.pages.find(candidate => pageId(candidate) === pageId(page)), !same && translationSource(draft,pageId(page)) !== translationSource(live,pageId(page))),
    ...(stylesChanged ? {styles:true, changed:true} : {}),
    ...(page.slug === home && shared ? {structure:true, changed:true} : {}),
    ...((campaigns || goals) && page.slug === home ? {analytics: campaigns, goals, changed: true} : {}),
  }]))
}

/** "the title and 2 paragraphs": what one page's change touches, for a sentence. */
export function changeSummary(change: PageChange): string {
  const count = change.marks.filter(mark => mark !== 'same').length + change.removed, parts = []
  if (change.styles) parts.push('site styles')
  if (change.structure) parts.push('page organization or shared settings')
  if (change.goals) parts.push('the conversion goals')
  if (change.analytics) parts.push('the campaign labels')
  if (change.acknowledgment) parts.push('the acknowledgment email')
  if (change.replySentence) parts.push('the reply sentence beside the send button')
  if (change.embed) parts.push('the external embed')
  if (change.search) parts.push('search settings')
  if (change.title) parts.push('the title')
  if (count) parts.push(`${count} paragraph${count === 1 ? '' : 's'}`)
  return parts.join(' and ')
}
