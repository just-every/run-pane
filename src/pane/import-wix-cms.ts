import { assertNoCredentials } from '../modules/import-kit/src/provenance/identity.ts'
import { normalizeSite } from './content'
import { importedBody, importedText } from './import-body'
import { csvRows } from './import-csv'
import type { ImportDocument, InventoryItem } from './import-report'
import type { Page } from './model'
import { cleanSlug } from './pages'

export const wixCmsFormat = 'wix-cms-csv'

function validSlug(candidate: string): string | undefined {
  try { return cleanSlug(candidate) } catch { return undefined }
}

function pageLink(value: string): { oldUrl: string; path: string } | undefined {
  if (/[\u0000-\u0020\\]/.test(value)) return undefined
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

// Wix Rich Text fields may carry HTML. Keep it in the source report and draft its visible text.
const richText = /^<(?:p|h[1-6]|ul|ol|div|blockquote|span|a|strong|em|img)[\s/>]/i
const publicStatuses = new Set(['published', 'visible'])

/** Parse the dashboard's CSV directly. The collection supplies the text fields. */
export function wixCmsCsv(source: string): ImportDocument {
  const [header = [], ...rows] = csvRows(source, true)
  const columns = header.map(name => name.trim())
  const keys = columns.map(name => name.toLowerCase())
  if (keys.some(key => !key) || new Set(keys).size !== keys.length) {
    throw Error('Wix CMS CSV needs unique, nonempty column names.')
  }
  if (!['id', 'created date', 'updated date', 'owner'].every(key => keys.includes(key))) {
    throw Error('Expected a Wix CMS CSV with the ID, Created Date, Updated Date and Owner system columns.')
  }

  const titleColumns = ['title', 'name'].map(key => keys.indexOf(key)).filter(index => index >= 0)
  const bodyColumns = ['body', 'content', 'description'].map(key => keys.indexOf(key)).filter(index => index >= 0)
  if (!titleColumns.length || !bodyColumns.length) {
    throw Error('Wix CMS CSV needs a Title or Name column and a Body, Content or Description text column.')
  }
  if (!rows.length || rows.length > 1000) throw Error('Wix CMS CSV needs 1 to 1,000 collection rows.')

  const idColumn = keys.indexOf('id')
  const statusColumn = keys.indexOf('status')
  const slugColumns = ['item slug', 'slug'].map(key => keys.indexOf(key))
  const linkColumns = keys.flatMap((key, index) => key === 'page link' || key.endsWith(' (item)') ? [index] : [])
  const otherLinkColumns = keys.flatMap((key, index) => / \((?:list|manage item)\)$/.test(key) ? [index] : [])
  const pages: Page[] = []
  const items: InventoryItem[] = []
  const seenIds = new Set<string>()
  const seenSlugs = new Set<string>()
  const routedLinks = new Map<string, InventoryItem[]>()
  const unmappedLinks = new Map<string, InventoryItem>()
  const reportLink = (oldUrl: string, reason: string) => {
    const key = reason + '\n' + oldUrl
    if (!unmappedLinks.has(key)) unmappedLinks.set(key, {
      id: 'wix-cms-url-' + (unmappedLinks.size + 1),
      kind: 'unsupported',
      title: 'Wix page link',
      oldUrl,
      reason,
    })
  }
  items.push({
    id: 'wix-cms-fields',
    kind: 'unsupported',
    title: 'Wix CMS source fields',
    reason: 'Pane uses the first populated title and body fields for page copy and uses item slugs or links for addresses. All original fields, including alternate copy, media references and system fields, stay in the report and source export.',
  })

  for (const [index, row] of rows.entries()) {
    const rowNumber = index + 2
    const firstValue = (indexes: number[]) => indexes.map(column => row[column]?.trim()).find(Boolean) ?? ''
    const title = firstValue(titleColumns)
    const item: InventoryItem = {
      id: 'wix-cms-row-' + rowNumber,
      kind: 'page',
      title: title ? `Row ${rowNumber}: ${title.slice(0, 120)}` : `Row ${rowNumber}`,
    }
    items.push(item)
    try {
      assertNoCredentials(Object.fromEntries(columns.map((key, column) => [key, row[column]?.trim() ?? ''])))
      if (row.length > header.length) assertNoCredentials(row.slice(header.length).map(value => value.trim()))
    } catch (error) {
      if (error instanceof TypeError) throw Error(`Wix CMS CSV row ${rowNumber} contains a malformed URL.`)
      throw error
    }
    if (row.length !== header.length) {
      item.fields = Object.fromEntries(row.map((value, column) => ['Column ' + (column + 1), value]))
      item.reason = 'Column count differs from the header. Source cells are listed in their original order.'
      continue
    }
    item.fields = Object.fromEntries(header.map((key, column) => [key, row[column]]))
    const id = row[idColumn].trim()
    const sourceBody = firstValue(bodyColumns)
    const status = row[statusColumn]?.trim()
    const links = [...new Set(linkColumns.map(column => row[column].trim()).filter(Boolean))]
    const validLinks = links.map(pageLink).filter(link => link !== undefined)
    const itemLinks = [...new Map(validLinks.map(link => [link.oldUrl, link])).values()]
    const link = itemLinks.length === 1 ? itemLinks[0] : undefined
    if (link) item.oldUrl = link.oldUrl
    if (status) item.state = status
    for (const alternative of itemLinks) {
      if (!link) reportLink(alternative.oldUrl, 'Several item URLs were exported for a row. Choose a redirect destination during cutover.')
    }
    for (const column of otherLinkColumns) {
      const other = pageLink(row[column].trim())
      if (other) reportLink(other.oldUrl, 'The Wix collection list or item management page has no destination in this import.')
    }

    const duplicateId = seenIds.has(id)
    if (id) seenIds.add(id)
    if (!id) item.reason = 'Missing Wix item ID.'
    else if (duplicateId) item.reason = 'Duplicate Wix item ID. The first row with this ID takes precedence.'
    else if (status && !publicStatuses.has(status.toLowerCase())) item.reason = 'The Wix item status is neither Published nor Visible.'
    else if (!title || !sourceBody) item.reason = 'A page needs a title and body text.'
    else if (title.length > 120 || sourceBody.length > 20000) item.reason = 'Page exceeds Pane’s title or body limit.'
    if (item.reason) continue

    const hasRichText = richText.test(sourceBody)
    let body = sourceBody
    if (hasRichText) {
      try { body = importedText(importedBody(sourceBody)) }
      catch { item.reason = 'The rich-text body exceeds Pane’s import complexity limit.'; continue }
      if (!body) { item.reason = 'The rich-text body has no visible text.'; continue }
    }
    const explicitSlug = firstValue(slugColumns)
    const titleSlug = title.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const idSlug = id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 230).replace(/-$/, '')
    const slug = explicitSlug
      ? validSlug(explicitSlug)
      : (link && validSlug(link.path)) || validSlug(titleSlug) || validSlug('wix-' + idSlug)
    if (!slug || seenSlugs.has(slug)) {
      item.reason = slug ? 'Duplicate Pane page address: ' + slug + '.' : 'No valid Pane page address. Check the Item slug or Slug field.'
      continue
    }
    const warnings = []
    if (itemLinks.length > 1) warnings.push('Multiple Wix item links were retained. Choose the old URL manually.')
    if (links.length !== validLinks.length) warnings.push('A Wix item link is invalid. Its original value remains in the source fields.')
    if (hasRichText) warnings.push('Rich text was converted to editable plain text. Original formatting, links and media remain in the source field.')
    if (warnings.length) item.reason = warnings.join(' ')
    seenSlugs.add(slug)
    item.targetSlug = slug
    if (link) routedLinks.set(link.oldUrl, [...(routedLinks.get(link.oldUrl) ?? []), item])
    item.fidelity = { text: body, links: [], headings: [], lists: [], images: [], buttons: [], formatting: [] }
    pages.push({ slug, title, body })
  }

  for (const [oldUrl, linkedItems] of routedLinks) {
    if (linkedItems.length < 2) continue
    const reason = 'Several Wix items share this URL. Choose one redirect destination during cutover.'
    reportLink(oldUrl, reason)
    for (const item of linkedItems) {
      delete item.oldUrl
      item.reason = item.reason ? item.reason + ' ' + reason : reason
    }
  }
  const site = pages.length ? normalizeSite({ name: 'Imported Wix site', description: '', pages }) : null
  return { site, items: [...items, ...unmappedLinks.values()], format: wixCmsFormat }
}
