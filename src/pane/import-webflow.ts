import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { normalizeSite } from './content'
import { importedBody, importedText } from './import-body'
import { htmlFidelity } from './import-html'
import type { ImportDocument, InventoryItem } from './import-report'
import type { Page } from './model'
import { cleanSlug } from './pages'

const required = ['name', 'slug', 'collection id', 'item id', 'archived', 'draft', 'published on']
const metadata = new Set([...required, 'locale id', 'created on', 'updated on', 'page url'])
const bodyColumns = ['body', 'post body', 'content', 'copy', 'description', 'summary', 'post summary', 'excerpt']
const fieldName = (name: string) => name.trim().toLowerCase()

export function isWebflowCsv(source: string): boolean {
  const header = source.split(/\r?\n|\r/, 1)[0].split(',').map(value => fieldName(value.trim().replace(/^"|"$/g, '')))
  return header.includes('collection id') && header.includes('item id')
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
  const itemIds = new Set<string>(), slugs = new Set<string>()

  for (const [index, row] of rows.entries()) {
    const label = `Webflow record ${index + 2}`
    const item: InventoryItem = { id: `webflow-row-${index + 2}`, kind: 'page', title: label }
    items.push(item)
    const fields = Object.fromEntries(header.map((name, column) => [name, row[column]?.trim() ?? '']))
    assertNoCredentials(fields)
    if (row.length !== header.length) {
      assertNoCredentials(row.slice(header.length).map(value => value.trim()))
      item.reason = `${label} has ${row.length} fields. The header has ${header.length}.`
      continue
    }
    item.fields = Object.fromEntries(header.map((name, column) => [name, row[column]]))
    item.title = get(fields, 'name') || label
    const collection = get(fields, 'collection id'), locale = get(fields, 'locale id'), id = get(fields, 'item id')
    if (collection) collections.add(collection)
    if (locale) locales.add(locale)
    if (collections.size > 1 || locales.size > 1) throw Error('Import one Webflow collection and locale per CSV.')

    const archived = get(fields, 'archived').toLowerCase(), draft = get(fields, 'draft').toLowerCase()
    const published = get(fields, 'published on'), oldUrl = get(fields, 'page url')
    if (/^https?:\/\//i.test(oldUrl) && URL.canParse(oldUrl)) item.oldUrl = new URL(oldUrl).href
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
      const bodyColumn = bodyColumns.find(column => get(fields, column))
      if (!bodyColumn) throw Error('No page body text in a supported Webflow content column.')
      const value = get(fields, bodyColumn)
      const rich = /^\s*<(?:[a-z][a-z\d-]*(?=[\s/>])|!--)/i.test(value)
      const body = rich ? importedText(importedBody(value, { base: item.oldUrl })) : value.replace(/\r\n?/g, '\n')
      if (!get(fields, 'name') || !body) throw Error('A page needs a name and visible body text.')
      if (item.title.length > 120 || body.length > 20000) throw Error('Page exceeds Pane’s 120-character title or 20,000-character body limit.')
      if (rich) item.fidelity = htmlFidelity(value, item.oldUrl ?? 'https://source.invalid')
      const unmapped = header.filter(name => !metadata.has(fieldName(name)) && fieldName(name) !== bodyColumn && fields[name])
      const notes = [
        rich ? 'Rich text was converted to editable text. Formatting, inline links and embeds stay in the source.' : '',
        unmapped.length ? `Fields retained in the report only: ${unmapped.join(', ')}.` : '',
        oldUrl && !item.oldUrl ? 'Page URL needs an absolute HTTP(S) address.' : '',
      ].filter(Boolean)
      if (notes.length) item.reason = notes.join(' ')
      pages.push({ slug, title: item.title, body })
      item.targetSlug = slug
      itemIds.add(id)
      slugs.add(slug)
    } catch (error) {
      item.reason = (error as Error).message
    }
    if (item.fidelity) assertNoCredentials([...item.fidelity.links, ...item.fidelity.images])
  }

  const site = pages.length ? normalizeSite({ name: 'Imported Webflow site', description: '', pages }) : null
  return { format: 'webflow-cms-csv', site, items }
}
