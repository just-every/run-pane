// Pane's first-run hook: the company an installing agent described to `rer setup`
// (src/first-run.json "content", written from the answers file's "company") becomes
// the website's first published version: Home, About, Services, Hours and location,
// and Contact with its form, in the company's own words. @runeditrun/rer/modules/first-run
// runs it once per content before the Worker serves. It publishes only while nothing
// has ever been published, recorded as the installer's version; the owner edits,
// republishes or rolls back from Versions as with any other.
import type { Bindings } from '../auth.server'
import { approvalStatements, draftRevision, revisionStatement } from './content'
import { supportedCurrencies, supportedLocales, usDefaults, type BusinessContent } from './locale'

type Ranges = string | string[] | null
interface Content {
  name?: string; about?: string; timeZone?: string; locale?: string; currency?: string
  email?: string; phone?: string; address?: string; website?: string
  offers?: { name: string; minutes?: number; price?: number; description?: string }[]
  hours?: Partial<Record<'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat', Ranges>>
}
const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
// Pane keeps one opening range per day; a split day shows its first opening to its last closing.
const span = (ranges: Ranges | undefined) => {
  const list = ranges === null || ranges === undefined || ranges === 'closed' ? [] : Array.isArray(ranges) ? ranges : [ranges]
  return list.length ? `${list[0].split('-')[0]}-${list[list.length - 1].split('-')[1]}` : ''
}
const money = (amount: number, currency: string, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount)
// Ten US digits or + and international digits, as Pane's business details take them.
const phoneDigits = (phone?: string) => { const digits = (phone ?? '').replace(/[^\d+]/g, '').replace(/^1(\d{10})$/, '$1'); return /^(?:\d{10}|\+[1-9]\d{7,14})$/.test(digits) ? digits : '' }

export function firstSite(content: Content) {
  const name = content.name ?? 'Our business', about = content.about ?? `${name}${content.address ? `, ${content.address}` : ''}.`
  const locale = content.locale && supportedLocales.includes(content.locale) ? content.locale : usDefaults.locale
  const currency = content.currency && supportedCurrencies.includes(content.currency) ? content.currency : usDefaults.currency
  const offers = content.offers ?? [], hours = days.map(day => span(content.hours?.[day]))
  const offerLine = (offer: typeof offers[number]) => [offer.name, offer.minutes ? `${offer.minutes} minutes` : '', offer.price !== undefined ? money(offer.price, currency, locale) : ''].filter(Boolean).join(' · ') + (offer.description ? `\n${offer.description}` : '')
  const reach = [content.phone && `Phone: ${content.phone}`, content.email && `Email: ${content.email}`, content.address && `Address: ${content.address}`].filter(Boolean).join('\n')
  const business: BusinessContent = { hours, prices: offers.filter(offer => offer.price !== undefined).slice(0, 30).map(offer => ({ label: offer.name.slice(0, 120), cents: Math.round(offer.price! * 100) })),
    phone: phoneDigits(content.phone), street: (content.address ?? '').slice(0, 200), city: '', region: '', postal: '', country: '' }
  const pages = [
    // The site's description already introduces the business above Home's body.
    { slug: 'home', title: name, body: [offers.length ? `What we offer: ${offers.map(offer => offer.name).join(', ')}.` : '', 'Send us a message from the Contact page and we will reply by email.'].filter(Boolean).join('\n\n') },
    { slug: 'about', title: `About ${name}`, body: [about, content.website ? `Website: ${content.website}` : ''].filter(Boolean).join('\n\n') },
    { slug: 'services', title: 'Services', body: offers.length ? offers.map(offerLine).join('\n\n') : `Ask ${name} about what we offer from the Contact page.` },
    // The page's business details list the hours by day and the address below the body.
    { slug: 'hours', title: 'Hours and location', body: hours.some(Boolean) ? `When ${name} is open, and where to find us.` : 'Ask us for our opening hours from the Contact page.', business },
    { slug: 'contact', kind: 'contact' as const, title: 'Contact us', body: [`Send ${name} a message and we will reply by email.`, reach].filter(Boolean).join('\n\n') },
  ]
  return { name, description: about.slice(0, 500), locale: { locale, currency, phoneFormat: locale === 'en-US' || locale === 'es-US' ? 'US' : 'international', addressFormat: locale === 'en-US' || locale === 'es-US' ? 'US' : 'international', weekStart: locale === 'en-US' || locale === 'es-US' ? 0 : 1 },
    ...(content.timeZone ? { automations: { timeZone: content.timeZone, banners: [] } } : {}), pages }
}

export async function applyFirstRun(env: Bindings, given: Record<string, unknown>) {
  const db = env.DB
  // Publish only while nothing was ever published or prepared: the owner's work always wins.
  if (await db.prepare('SELECT 1 FROM pane_revisions LIMIT 1').first()) return
  const at = new Date().toISOString(), revision = await draftRevision(crypto.randomUUID(), 'installer', firstSite(given as Content), at)
  await db.batch([revisionStatement(db, revision), ...approvalStatements(db, { id: crypto.randomUUID(), action: 'publish', revision: revision.id, actor: 'installer', created_at: at })])
}
