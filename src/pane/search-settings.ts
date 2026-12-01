import type { Page, SearchSettings, SocialCardSettings } from './model'

export const socialNetworks = ['og', 'x'] as const
export type SocialNetwork = typeof socialNetworks[number]

function normalizeCard(input: SocialCardSettings): SocialCardSettings {
 if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid social card.')
 const card: SocialCardSettings = {}
 for (const [field, limit] of [['title', 120], ['description', 500]] as const) {
  const value = input[field]
  if (value === undefined) continue
  if (typeof value !== 'string' || value.length > limit) throw Error(`Invalid social card ${field}.`)
  const normalized = value.replace(/\r\n?/g, '\n').normalize('NFC').trim()
  if (normalized) card[field] = normalized
 }
 if (input.image !== undefined && input.image !== '') {
  if (typeof input.image !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.image)) throw Error('Choose a social image from the media library.')
  card.image = input.image
 }
 return card
}

/** Search settings live in the immutable revision alongside the page content. */
export function normalizeSearch(input: SearchSettings): SearchSettings {
 if (!input || typeof input !== 'object') throw new Error('Invalid search settings.')
 const result: SearchSettings = {}
 for (const [field, limit] of [['title', 120], ['description', 500], ['canonical', 2048]] as const) {
  const value = input[field]
  if (value === undefined || value === '') continue
  if (typeof value !== 'string' || value.length > limit) throw new Error(`Invalid search ${field}.`)
  const normalized = value.replace(/\r\n?/g, '\n').normalize('NFC').trim()
  if (normalized) result[field] = normalized
 }
 if (result.canonical) {
  let url: URL
  try { url = new URL(result.canonical) } catch { throw new Error('Canonical URL must be an absolute HTTP or HTTPS URL.') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) throw new Error('Canonical URL must be HTTP or HTTPS, without credentials or a fragment.')
  result.canonical = url.href
 }
 if (input.noindex !== undefined) {
  if (typeof input.noindex !== 'boolean') throw new Error('Invalid indexing setting.')
  if (input.noindex) result.noindex = true
 }
 if (input.social !== undefined) {
  if (!input.social || typeof input.social !== 'object' || Array.isArray(input.social)) throw Error('Invalid social cards.')
  const social: NonNullable<SearchSettings['social']> = {}
  for (const network of socialNetworks) {
   const inputCard = input.social[network]
   if (inputCard === undefined) continue
   const card = normalizeCard(inputCard)
   if (Object.keys(card).length) social[network] = card
  }
  if (Object.keys(social).length) result.social = social
 }
 return result
}
export function normalizeRobots(value: unknown): string {
 if (typeof value !== 'string' || value.length > 10000 || /\0/.test(value)) throw new Error('Robots rules must be text up to 10,000 characters.')
 return value.replace(/\r\n/g, '\n')
}

export function searchFromForm(form: FormData, page: Page): SearchSettings {
 const search = page.search ?? {}
 const value = (field: string, fallback?: string) => {
  const input = form.get(`${page.slug}.${field}`)
  if (input === null) return fallback
  if (typeof input !== 'string') throw Error('Invalid search setting.')
  return input
 }
 const social: NonNullable<SearchSettings['social']> = {}
 for (const network of socialNetworks) {
  const card = search.social?.[network]
  social[network] = {
   title: value(`${network}.title`, card?.title),
   description: value(`${network}.description`, card?.description),
   image: value(`${network}.image`, card?.image),
  }
 }
 return normalizeSearch({
  title: value('title', search.title),
  description: value('description', search.description),
  canonical: value('canonical', search.canonical),
  noindex: form.has(`${page.slug}.noindex`) || (!form.has(`${page.slug}.title`) && search.noindex),
  social,
 })
}
export const sitePath = (slug: string) => slug === 'home' ? '/site' : `/site/${encodeURIComponent(slug)}`
