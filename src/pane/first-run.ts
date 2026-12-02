import type { FirstRunContent } from '@runeditrun/rer/modules/first-run'
import { draftRevision, pageBodyLimit } from './content'
import { paneCurrencies, paneLocales, usDefaults } from './locale'
import { supportsScheduleTimeZone } from './schedule-time'
import type { Page, Site } from './model'

export const firstRunActor = 'pane:first-run'

const weekdays = [
 ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'],
 ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'],
] as const

const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
type Offer = { name: string; minutes?: number; price?: number | null }
type Person = { name: string; role?: unknown }

function paragraphs(lines: string[], field: string) {
 const body = lines.filter(Boolean).join('\n\n')
 if (body.length > pageBodyLimit) throw Error(`Company ${field} exceed the page limit of ${pageBodyLimit.toLocaleString('en-US')} characters. Shorten them in the setup answers.`)
 return body
}

function offerPrice({ name, price }: Offer, locale: string, currency: string) {
 if (price === undefined) return ''
 if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) throw Error(`Company offer ${JSON.stringify(name)} needs a finite nonnegative price.`)
 if (!currency) throw Error('Company offer prices need a currency.')
 const decimal = String(price)
 const scientific = decimal.includes('e') || (decimal.split('.')[1]?.length ?? 0) > 20
 return new Intl.NumberFormat(locale || usDefaults.locale, {
  style: 'currency', currency,
  currencyDisplay: paneCurrencies.includes(currency) ? 'symbol' : 'code',
  ...(scientific ? { notation: 'scientific', maximumSignificantDigits: 21 } : { maximumFractionDigits: 20 }),
 }).format(price)
}

function starterSite(content: FirstRunContent, name: string): Site {
 const about = text(content.about), timeZone = text(content.timeZone)
 const locale = text(content.locale), currency = text(content.currency)
 const offers = (content.offers ?? []) as Offer[]
 const people = (content.people ?? []) as Person[]
 const hours = (content.hours ?? {}) as Record<string, string[] | undefined>
 const email = text(content.email), phone = text(content.phone), address = text(content.address)
 const website = text(content.website)

 const services = offers.map(offer => [
  offer.name, offer.minutes === undefined ? '' : `${offer.minutes} min`,
  offerPrice(offer, locale, currency),
 ].filter(Boolean).join(' · '))
 const team = people.map(person => [person.name, text(person.role)].filter(Boolean).join(' · '))
 const openingHours = weekdays.flatMap(([day, label]) => {
  const ranges = hours[day]
  return ranges === undefined ? [] : [`${label}: ${ranges.length ? ranges.join(', ') : 'Closed'}`]
 })

 const links: NonNullable<Page['links']> = []
 const longEmail = email.length > 120
 if (email) links.push({ label: longEmail ? 'Email us' : email, url: 'mailto:' + email.replaceAll('%', '%25') })
 const dial = phone.replace(/[\s().-]/g, '')
 const dialable = /^\+?\d{6,30}$/.test(dial)
 if (dialable) links.push({ label: phone, url: 'tel:' + dial })
 if (website && !/\s/.test(website) && !website.includes('\\')) links.push({ label: 'Company website', url: website })

 const pages: Page[] = [
  { slug: 'home', title: name, body: services.length ? 'Explore our services or get in touch.' : 'Find our hours and how to get in touch.' },
  { slug: 'about', title: 'About', body: paragraphs([about, ...team], 'about text and team roles') || `Learn more about ${name} by getting in touch.` },
  { slug: 'services', title: 'Services', body: paragraphs(services, 'service details') || 'Contact us to ask about our services.' },
  { slug: 'hours', title: 'Hours', body: openingHours.length
   ? paragraphs([...openingHours, timeZone && `Time zone: ${timeZone}`], 'opening hours') : 'Contact us for our current hours.' },
  { slug: 'contact', title: 'Contact', kind: 'contact',
   body: paragraphs([`Get in touch with ${name}.`, address, longEmail ? email : '', dialable ? '' : phone], 'contact details'), links },
 ]

 return {
  name, description: about, pages,
  ...(supportsScheduleTimeZone(timeZone) ? { automations: { timeZone, banners: [] } } : {}),
  locale: {
   ...usDefaults,
   locale: paneLocales.includes(locale) ? locale : usDefaults.locale,
   currency: paneCurrencies.includes(currency) ? currency : usDefaults.currency,
  },
 }
}

export async function applyFirstRun({DB: db}: {DB: D1Database}, content: FirstRunContent) {
 const name = text(content.name)
 if (!name || await db.prepare('SELECT 1 FROM pane_revisions LIMIT 1').first()) return

 const row = await draftRevision(crypto.randomUUID(), firstRunActor, starterSite(content, name), new Date().toISOString())
 // The empty-site check must also hold inside the batch. A simultaneous first
 // request or editor save can win, and its revision must be left alone.
 await db.batch([
  db.prepare(`INSERT INTO pane_revisions(id,site,hash,actor,created_at)
   SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM pane_revisions)`)
   .bind(row.id, JSON.stringify(row.site), row.hash, row.actor, row.created_at),
  db.prepare(`INSERT INTO pane_activity(actor,action,subject,created_at)
   SELECT NULL,'first-run.prepare','revision:'||id,created_at FROM pane_revisions WHERE id=?`).bind(row.id),
 ])
}
