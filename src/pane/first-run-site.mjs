import { phoneNumber } from './phone.mjs'

const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
// Pane keeps one opening range per day; a split day shows its first opening to its last closing.
const span = ranges => {
  const list = ranges === null || ranges === undefined || ranges === 'closed' ? [] : Array.isArray(ranges) ? ranges : [ranges]
  return list.length ? `${list[0].split('-')[0]}-${list[list.length - 1].split('-')[1]}` : ''
}
const money = (amount, currency, locale) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount)

// First-run links accept safe http(s) URLs only (no credentials, control chars, or non-http schemes).
export function safeHttpUrl(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2000 || !/^https?:\/\//i.test(trimmed) || /[\u0000-\u0020\u007f\\]/.test(trimmed)) return undefined
  let url
  try { url = new URL(trimmed) } catch { return undefined }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname) return undefined
  return url.href
}

function safeLabel(value, fallback = '') {
  const clean = text => text.normalize('NFC').replace(/[\u0000-\u001f\u007f|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  return (typeof value === 'string' ? clean(value) : '') || clean(fallback)
}

// A name such as "Tea Co." already ends its sentence.
const sentence = text => /[.!?]$/.test(text) ? text : text + '.'

function pushLink(list, label, url) {
  if (!label || !url || list.length >= 50) return
  if (list.some(item => item.url === url && item.label === label)) return
  list.push({ label, url })
}

const sameHost = (one, other) => new URL(one).hostname.replace(/^www\./, '') === new URL(other).hostname.replace(/^www\./, '')

// A company that goes to its customers has to know where the work is, and a number to call from the road.
const visitForm = {
  id: 'visit-request', name: 'Ask for a visit', submit: 'Send', confirmation: 'Thank you. Your message has been received.',
  fields: [
    { key: 'name', type: 'text', label: 'Your name', required: true },
    { key: 'email', type: 'email', label: 'Email address', required: true },
    { key: 'phone', type: 'phone', label: 'Phone number', required: true },
    { key: 'address', type: 'address', label: 'Address where you need us', required: true },
    { key: 'message', type: 'text', label: 'How can we help?', required: true },
  ].map(field => ({ help: '', placeholder: '', error: '', ...field })),
}

export function buildFirstSite(content, { supportedLocales, supportedCurrencies, defaultLocale, defaultCurrency, origin }) {
  // The front page shows the description right below the name, so it never repeats it.
  const name = content.name ?? 'Our business', about = content.about ?? (content.address ? sentence(`Find us at ${content.address}`) : 'Welcome to our website.')
  const locale = content.locale && supportedLocales.includes(content.locale) ? content.locale : defaultLocale
  const currency = content.currency && supportedCurrencies.includes(content.currency) ? content.currency : defaultCurrency
  const offers = content.offers ?? [], hours = days.map(day => span(content.hours?.[day]))
  const offerLine = offer => [offer.name, offer.minutes ? `${offer.minutes} minutes` : '', offer.price !== undefined ? money(offer.price, currency, locale) : ''].filter(Boolean).join(' · ') + (offer.description ? `\n${offer.description}` : '')
  const reach = [content.phone && `Phone: ${content.phone}`, content.email && `Email: ${content.email}`, content.address && `Address: ${content.address}`].filter(Boolean).join('\n')
  const business = { hours, prices: offers.filter(offer => offer.price !== undefined).slice(0, 30).map(offer => ({ label: offer.name.slice(0, 120), cents: Math.round(offer.price * 100) })),
    phone: phoneNumber(content.phone ?? '') ? content.phone : '', street: (content.address ?? '').slice(0, 200), city: '', region: '', postal: '', country: '' }
  const bookingUrl = safeHttpUrl(content.bookingUrl)
  // This website never offers a link to itself.
  const givenWebsite = safeHttpUrl(content.website), websiteUrl = givenWebsite && origin && sameHost(givenWebsite, origin) ? undefined : givenWebsite
  const visits = content.visits !== undefined && content.visits !== false
  const pageLinks = new Map()
  const linksFor = slug => {
    let list = pageLinks.get(slug)
    if (!list) { list = []; pageLinks.set(slug, list) }
    return list
  }
  if (websiteUrl) pushLink(linksFor('about'), 'Website', websiteUrl)
  if (bookingUrl) {
    pushLink(linksFor('home'), 'Book online', bookingUrl)
    pushLink(linksFor('services'), 'Book online', bookingUrl)
    pushLink(linksFor('booking'), 'Book online', bookingUrl)
  }
  for (const offer of offers) {
    const url = safeHttpUrl(offer.url)
    if (url) pushLink(linksFor('services'), safeLabel(`Book ${offer.name}`, safeLabel(offer.name, 'Book online')), url)
  }
  const basePages = [
    // The site's description already introduces the business above Home's body.
    { slug: 'home', title: name, body: [offers.length ? sentence(`What we offer: ${offers.map(offer => offer.name).join(', ')}`) : '', bookingUrl ? 'Book online using the link below, or get in touch from the Contact page.' : 'Get in touch from the Contact page.'].filter(Boolean).join('\n\n') },
    { slug: 'about', title: `About ${name}`, body: [about, websiteUrl ? `Website: ${websiteUrl}` : ''].filter(Boolean).join('\n\n') },
    { slug: 'services', title: 'Services', body: offers.length ? offers.map(offerLine).join('\n\n') : `Ask ${name} about what we offer from the Contact page.` },
    // The page's business details list the hours by day and the address below the body. A company that gave neither, such as
    // one that sells software, has no opening hours to ask about, and Services already names its prices.
    ...(hours.some(Boolean) || content.address ? [{ slug: 'hours', title: 'Hours and location', body: hours.some(Boolean) ? `When ${name} is open, and where to find us.` : 'Ask us for our opening hours from the Contact page.', business }] : []),
    // Nothing here knows whether the form or mail works, so no answer is promised.
    { slug: 'contact', kind: 'contact', ...(visits ? { formId: visitForm.id } : {}), title: 'Contact us', body: [sentence(`Get in touch with ${name}`), reach].filter(Boolean).join('\n\n') },
  ]
  if (bookingUrl) {
    const offerSummary = offers.map(offer => offer.minutes ? `${offer.name} (${offer.minutes} minutes)` : offer.name).join(', ')
    basePages.push({
      slug: 'booking',
      title: 'Book an appointment',
      body: [
        sentence(offerSummary ? `Book online with ${name}: ${offerSummary}` : `Book online with ${name}`),
        content.phone ? `Prefer to call? Reach us on ${content.phone}.` : '',
      ].filter(Boolean).join('\n\n'),
    })
  }
  const validSlugs = new Set(basePages.map(page => page.slug))
  if (Array.isArray(content.links)) {
    for (const entry of content.links.slice(0, 50)) {
      const url = safeHttpUrl(entry?.url)
      const label = safeLabel(entry?.label)
      if (!url || !label) continue
      const requested = typeof entry?.page === 'string' ? entry.page.trim().toLowerCase() : ''
      const target = validSlugs.has(requested) ? requested : 'home'
      pushLink(linksFor(target), label, url)
    }
  }
  const pages = basePages.map(page => {
    const links = pageLinks.get(page.slug)
    const search = { title: (page.title.includes(name) ? page.title : `${page.title} · ${name}`).slice(0, 120) }
    return { ...page, search, ...(links?.length ? { links } : {}) }
  })
  const navigation = bookingUrl ? {
    main: [...pages.map(page => ({ label: safeLabel(page.title, page.slug), page: page.slug })), { label: 'Book', url: bookingUrl, cta: true }],
    footer: [],
    details: about.slice(0, 500),
    headerSocials: false,
    footerSocials: false,
  } : undefined
  return {
    name,
    description: about.slice(0, 500),
    locale: { locale, currency, phoneFormat: locale === 'en-US' || locale === 'es-US' ? 'US' : 'international', addressFormat: locale === 'en-US' || locale === 'es-US' ? 'US' : 'international', weekStart: locale === 'en-US' || locale === 'es-US' ? 0 : 1 },
    ...(content.timeZone ? { automations: { timeZone: content.timeZone, banners: [] } } : {}),
    ...(navigation ? { navigation } : {}),
    ...(visits ? { forms: [structuredClone(visitForm)] } : {}),
    // A company that has just opened has nobody watching an inbox yet.
    inquiryNotice: true,
    pages,
  }
}
