import { translationSource } from '../page-translations'
import { homeSlug, pageId } from '../pages'
// What a draft changes against the live site, page by page and paragraph by
// paragraph (by position), so the editor marks exactly what publishing changes.
import type { Page, Site } from '../model'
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
  const structure = translationChanged || JSON.stringify([draft.slug,draft.folder,draft.hidden,draft.deleted,draft.searchBox,draft.links,draft.layout,draft.business,draft.access,draft.formId,draft.sections,draft.customCode]) !==JSON.stringify([live.slug,live.folder,live.hidden,live.deleted,live.searchBox,live.links,live.layout,live.business,live.access,live.formId,live.sections,live.customCode])
    // The words of an imported page are counted as paragraphs. Only its headings, links and pictures are something else.
    || draft.body === live.body && draft.importedHtml !== live.importedHtml
  const acknowledgment = JSON.stringify(draft.acknowledgment) !== JSON.stringify(live.acknowledgment)
  const replySentence = draft.replySentence !== live.replySentence
  return { structure,search, embed, acknowledgment, replySentence, analytics: false, changed: structure || acknowledgment || replySentence || embed || search || title || removed > 0 || marks.some(mark => mark !== 'same'), title, marks, removed }
}

/** Every page's change, keyed by slug; all unchanged when the draft is the live site. */
export function siteChanges(draft: Site | undefined, live: Site | undefined, same: boolean): Record<string, PageChange> {
  const stylesChanged=!same&&JSON.stringify(draft?.styles??null)!==JSON.stringify(live?.styles??null)
  const campaigns = !same && JSON.stringify(draft?.analyticsCampaigns ?? []) !== JSON.stringify(live?.analyticsCampaigns ?? [])
  const goals = !same && JSON.stringify(draft?.goals ?? []) !== JSON.stringify(live?.goals ?? [])
  // A page that went to the trash before it was ever public changes nothing for a visitor.
  return Object.fromEntries((draft?.pages ?? []).filter(page => !page.deleted || live?.pages.some(old => pageId(old) === pageId(page) && !old.deleted)).map(page => [page.slug, {...pageChange(page, same ? page : live?.pages.find(candidate => pageId(candidate) === pageId(page)), !same && translationSource(draft,pageId(page)) !== translationSource(live,pageId(page))), ...(stylesChanged?{styles:true,changed:true}:{}), ...(page.slug === homeSlug(draft!) && !same && JSON.stringify([draft?.media,draft?.brand,draft?.forms,draft?.access,draft?.locale,draft?.navigation,draft?.socials,draft?.home,draft?.notFound,draft?.folders,draft?.redirects,draft?.pages.filter(page=>live?.pages.some(old=>pageId(old)===pageId(page))).map(p=>p.id ?? p.slug)]) !== JSON.stringify([live?.media,live?.brand,live?.forms,live?.access,live?.locale,live?.navigation,live?.socials,live?.home,live?.notFound,live?.folders,live?.redirects,live?.pages.map(p=>p.id ?? p.slug)]) ? {structure:true,changed:true} : {}), ...((campaigns || goals) && page.slug === homeSlug(draft!) ? {analytics: campaigns, goals, changed: true} : {})}]))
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
