import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { normalizeSite } from './content'
import { csvRows } from './import-csv'
import type { ImportDocument, InventoryItem } from './import-report'
import type { Page } from './model'
import { cleanSlug } from './pages'

export const wixCmsFormat = 'wix-cms-csv'

function validSlug(candidate: string): string | undefined {
  try { return cleanSlug(candidate) } catch { return undefined }
}

function pageLink(value: string): { oldUrl: string; path: string } | undefined {
  const relative = /^\/(?![/\\])/.test(value)
  if (!relative && !/^https?:\/\//i.test(value)) return undefined
  try {
    const url = new URL(value, 'https://source.invalid')
    if (url.username || url.password) return undefined
    return {
      oldUrl: relative ? url.pathname + url.search + url.hash : url.href,
      path: url.pathname.replace(/^\/|\/$/g, '') || 'home',
    }
  } catch {
    return undefined
  }
}

/** Parse the dashboard's CSV directly. The collection supplies the text fields. */
export function wixCmsCsv(source: string): ImportDocument {
  const [header = [], ...rows] = csvRows(source)
  const columns = header.map(name => name.trim())
  const keys = columns.map(name => name.toLowerCase())
  if (keys.some(key => !key) || new Set(keys).size !== keys.length) {
    throw Error('Wix CMS CSV needs unique, nonempty column names.')
  }
  if (!['id', 'created date', 'updated date', 'owner'].every(key => keys.includes(key))) {
    throw Error('Expected a Wix CMS CSV with the ID, Created Date, Updated Date and Owner system columns.')
  }

  const titleColumn = keys.indexOf('title')
  const bodyColumn = ['body', 'content', 'description'].map(key => keys.indexOf(key)).find(index => index >= 0)
  if (titleColumn < 0 || bodyColumn === undefined) {
    throw Error('Wix CMS CSV needs a Title column and a Body, Content or Description text column.')
  }
  if (!rows.length || rows.length > 1000) throw Error('Wix CMS CSV needs 1 to 1,000 collection rows.')

  const idColumn = keys.indexOf('id')
  const statusColumn = keys.indexOf('status')
  const slugColumns = ['item slug', 'slug'].map(key => keys.indexOf(key))
  const linkColumns = keys.flatMap((key, index) => key === 'page link' || key.endsWith(' (item)') ? [index] : [])
  const pages: Page[] = []
  const items: InventoryItem[] = []
  const seenIds = new Set<string>()
  const seenSlugs = new Set<string>()
  const pageColumns = new Set([titleColumn, bodyColumn, ...slugColumns, ...linkColumns])
  const retainedColumns = header.filter((_, index) => !pageColumns.has(index))
  items.push({
    id: 'wix-cms-fields',
    kind: 'unsupported',
    title: 'Wix CMS source fields',
    reason: 'These columns stay in the import report and original CSV: ' + retainedColumns.join(', ') + '.',
  })

  for (const [index, row] of rows.entries()) {
    const rowNumber = index + 2
    const title = row[titleColumn]?.trim() ?? ''
    const item: InventoryItem = {
      id: 'wix-cms-row-' + rowNumber,
      kind: 'page',
      title: title ? `Row ${rowNumber}: ${title.slice(0, 120)}` : `Row ${rowNumber}`,
    }
    items.push(item)
    if (row.length !== header.length) {
      // A misaligned record has no trustworthy field names. The original CSV stays in custody.
      assertNoCredentials(row)
      item.reason = 'Column count differs from the header.'
      continue
    }
    const fields = Object.fromEntries(columns.map((key, column) => [key, row[column].trim()]))
    try {
      assertNoCredentials(fields)
    } catch (error) {
      if (error instanceof TypeError) throw Error(`Wix CMS CSV row ${rowNumber} contains a malformed URL.`)
      throw error
    }
    item.fields = Object.fromEntries(header.map((key, column) => [key, row[column]]))
    const id = row[idColumn].trim()
    const body = row[bodyColumn].trim()
    const status = row[statusColumn]?.trim()
    const links = [...new Set(linkColumns.map(column => row[column].trim()).filter(Boolean))]
    const link = links.length === 1 ? pageLink(links[0]) : undefined
    if (link) item.oldUrl = link.oldUrl
    if (status) item.state = status

    const duplicateId = seenIds.has(id)
    if (id) seenIds.add(id)
    if (!id) item.reason = 'Missing Wix item ID.'
    else if (duplicateId) item.reason = 'Duplicate Wix item ID. The first row with this ID takes precedence.'
    else if (status && status.toLowerCase() !== 'published') item.reason = 'The Wix item status is not Published.'
    else if (!title || !body) item.reason = 'A page needs a title and body text.'
    else if (title.length > 120 || body.length > 20000) item.reason = 'Page exceeds Pane’s title or body limit.'
    if (item.reason) continue

    const explicitSlug = slugColumns.map(column => row[column]?.trim()).find(Boolean)
    const titleSlug = title.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const idSlug = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 230).replace(/-$/, '')
    const slug = explicitSlug
      ? validSlug(explicitSlug)
      : (link && validSlug(link.path)) || validSlug(titleSlug) || validSlug('wix-' + idSlug)
    if (!slug || seenSlugs.has(slug)) {
      item.reason = slug ? 'Duplicate Pane page address: ' + slug + '.' : 'No valid Pane page address. Check the Item slug or Slug field.'
      continue
    }
    if (links.length > 1) item.reason = 'Multiple Wix item links were retained as fields. Choose the old URL manually.'
    else if (links.length && !link) item.reason = 'The Wix item link is invalid. Its original value remains in the source fields.'
    seenSlugs.add(slug)
    item.targetSlug = slug
    item.fidelity = { text: body, links: [], headings: [], lists: [], images: [], buttons: [], formatting: [] }
    pages.push({ slug, title, body })
  }

  const site = pages.length ? normalizeSite({ name: 'Imported Wix site', description: '', pages }) : null
  return { site, items, format: wixCmsFormat }
}
