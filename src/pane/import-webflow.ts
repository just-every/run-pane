import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { normalizeSite } from './content'
import { importedBody, importedText } from './import-body'
import { htmlFidelity, htmlForms } from './import-html'
import type { ImportDocument, InventoryItem } from './import-report'
import type { Page } from './model'
import { cleanSlug, pagePath } from './pages'

const required = ['name', 'slug', 'collection id', 'item id', 'archived', 'draft', 'published on']
const bodyColumns = ['body', 'post body', 'content', 'copy', 'description', 'summary', 'post summary', 'excerpt']
const fieldName = (name: string) => name.trim().toLowerCase()
const unknownBase = 'https://source.invalid'

export function isWebflowCsv(header: string[] = []): boolean {
  const names = header.map(fieldName)
  return names.includes('collection id') && names.includes('item id')
}

function publishedDate(value: string): boolean {
  // Webflow uses JavaScript-style GMT timestamps in its downloads.
  return /^(?:[A-Za-z]{3} [A-Za-z]{3} \d{2} \d{4} \d{2}:\d{2}:\d{2} GMT[+-]\d{4}(?: \([^\r\n]*\))?|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))$/.test(value)
    && Number.isFinite(Date.parse(value))
}

export function webflowCsv([header, ...rows]: string[][]): ImportDocument {
  const columns = new Map(header?.map(name => [fieldName(name), name]))
  if (!header || columns.size !== header.length || columns.has('') || required.some(name => !columns.has(name))) {
    throw Error('Expected a Webflow CMS CSV with unique headers including Name, Slug, Collection ID, Item ID, Archived, Draft and Published On.')
  }
  if (rows.length > 2000) throw Error('Webflow CMS imports accept up to 2,000 rows at a time.')

  const get = (fields: Record<string, string>, name: string) => (fields[columns.get(name) ?? ''] ?? '').trim()
  const collections = new Set<string>(), locales = new Set<string>()
  const pages: Page[] = [], items: InventoryItem[] = []
  const itemIds = new Set<string>(), slugs = new Set<string>(), oldUrls = new Set<string>()
  const references: InventoryItem[] = []
  const richPages = new Map<string, { raw: string; item: InventoryItem }>()

  for (const [index, row] of rows.entries()) {
    const label = `Webflow record ${index + 2}`
    const fields = Object.fromEntries(header.slice(0, row.length).map((name, column) => [name, row[column]]))
    for (let column = header.length; column < row.length; column++) {
      let name = `Column ${column + 1} (no header)`
      while (Object.hasOwn(fields, name)) name = `Extra ${name}`
      fields[name] = row[column]
    }
    assertNoCredentials(Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, value.trim()])))
    const item: InventoryItem = { id: `webflow-row-${index + 2}`, kind: 'collection-item', title: get(fields, 'name') || label, fields }
    items.push(item)
    const oldUrl = get(fields, 'page url')
    if (/^https?:\/\//i.test(oldUrl) && URL.canParse(oldUrl) && !oldUrl.includes('#')) item.oldUrl = new URL(oldUrl).href
    if (row.length !== header.length) {
      item.reason = `${label} has ${row.length} fields. The header has ${header.length}.`
      continue
    }
    const collection = get(fields, 'collection id'), locale = get(fields, 'locale id'), id = get(fields, 'item id')
    if (collection) collections.add(collection)
    if (locale) locales.add(locale)
    if (collections.size > 1 || locales.size > 1) throw Error('Import one Webflow collection and locale per CSV.')

    const archived = get(fields, 'archived').toLowerCase(), draft = get(fields, 'draft').toLowerCase()
    const published = get(fields, 'published on')
    if (!collection || !id || (columns.has('locale id') && !locale)) item.reason = 'Missing Webflow collection, item or locale ID.'
    else if (archived === 'true') { item.state = 'archived'; item.reason = 'Archived Webflow item.' }
    else if (draft === 'true') { item.state = 'draft'; item.reason = 'Draft Webflow item.' }
    else if (archived !== 'false' || draft !== 'false') item.reason = 'Webflow Archived and Draft fields must both be true or false.'
    else if (!published) item.reason = 'No Webflow publication date. Only published items can become draft pages.'
    else if (!publishedDate(published)) item.reason = 'Invalid Webflow Published On timestamp.'
    if (item.reason) continue
    item.state = 'published'

    try {
      const rawSlug = get(fields, 'slug')
      if (rawSlug.includes('/')) throw Error('Expected a single Webflow item slug.')
      const slug = cleanSlug(rawSlug)
      if (itemIds.has(id)) throw Error('Duplicate Webflow Item ID. The first eligible row was used.')
      if (slugs.has(slug)) throw Error('Duplicate page slug. The first eligible row was used.')
      if (item.oldUrl && oldUrls.has(item.oldUrl)) throw Error('Duplicate Page URL. The first eligible row was used.')
      const bodyColumn = bodyColumns.find(column => get(fields, column))
      if (!bodyColumn) throw Error('No page body text in a supported Webflow content column.')
      const value = get(fields, bodyColumn)
      const rich = /^\s*<(?:[a-z][a-z\d-]*(?=[\s/>])|!--)/i.test(value)
      const body = rich ? importedText(importedBody(value)) : value.replace(/\r\n?/g, '\n')
      if (!get(fields, 'name') || !body) throw Error('A page needs a name and visible body text.')
      if (item.title.length > 120 || body.length > 20000) throw Error('Page exceeds Pane’s 120-character title or 20,000-character body limit.')
      const unmapped = header.filter(name => !['name', 'slug', 'page url', bodyColumn].includes(fieldName(name)) && get(fields, fieldName(name)))
      const notes = [
        rich ? 'Supported rich text is preserved with Pane styling. Source layout and interactive widgets stay in the export.' : '',
        unmapped.length ? `Fields retained in the report only: ${unmapped.join(', ')}.` : '',
        oldUrl && !item.oldUrl ? 'Page URL needs an absolute HTTP(S) address without a fragment.' : '',
      ].filter(Boolean)
      if (notes.length) item.reason = notes.join(' ')
      pages.push({ slug, title: item.title, body })
      item.targetSlug = slug
      if (rich) richPages.set(slug, { raw: value, item })
      else item.fidelity = { text: body, links: [], headings: [], lists: [], images: [], buttons: [], formatting: [] }
      itemIds.add(id)
      slugs.add(slug)
      if (item.oldUrl) oldUrls.add(item.oldUrl)
    } catch (error) {
      item.reason = (error as Error).message
    }
  }

  if (!pages.length) return { format: 'webflow-cms-csv', site: null, items }
  const site = normalizeSite({ name: 'Imported Webflow site', description: '', pages })
  const mappedUrls = new Map<string, string>()
  for (const item of items) {
    if (item.targetSlug && item.oldUrl) mappedUrls.set(item.oldUrl, pagePath(site, item.targetSlug))
  }
  const origins = new Set([...mappedUrls.keys()].map(url => new URL(url).origin))
  const origin = origins.size === 1 ? origins.values().next().value : undefined
  for (const page of site.pages) {
    const rich = richPages.get(page.slug)
    if (!rich) continue
    const { raw, item } = rich
    const base = item.oldUrl ?? unknownBase
    const fidelity = htmlFidelity(raw, base), forms = htmlForms(raw, base)
    assertNoCredentials([...fidelity.links, ...fidelity.images, ...forms.map(value => value.trim())])
    item.fidelity = fidelity
    for (const [index, url] of fidelity.images.entries()) {
      references.push({ id: `${item.id}-image-${index}`, kind: 'media', title: `Image on ${item.title}`, oldUrl: url, reason: 'Source image was not fetched. Keep or download the original asset.' })
    }
    for (const [index, destination] of forms.entries()) {
      references.push({ id: `${item.id}-form-${index}`, kind: 'form', title: `Form on ${item.title}`, destination, reason: 'Source forms and their destinations were not activated.' })
    }
    const unresolved = [...(fidelity.unresolved ?? [])]
    page.importedHtml = importedBody(raw, { base, retainMedia: true, link: href => {
      if (!URL.canParse(href)) return undefined
      const url = new URL(href)
      const target = mappedUrls.get(url.href.split('#')[0])
      if (target && origin === url.origin) return target + url.hash
      if (url.origin === origin || url.origin === unknownBase) {
        unresolved.push(`Source link has no mapped Pane destination: ${href}`)
        return undefined
      }
      return href
    } })
    page.body = importedText(page.importedHtml)
    if (unresolved.length) item.reason += ' ' + [...new Set(unresolved)].join(' ')
  }
  return { format: 'webflow-cms-csv', site: normalizeSite(site), items: [...items, ...references], ...(origin ? { origin } : {}) }
}
