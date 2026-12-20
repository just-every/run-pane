import type { Placement } from './render-attribution'
import type { VisitDimensions } from './visit-dimensions'

export type Outcome = { page?: Placement; entry?: Placement }

const traffic = 'path,source,campaign,medium,campaign_source'
const placement = 'revision_id,page_id,' + traffic
const submission = placement + ',form_revision_id,form_page_id,form_path,form_id'

// Each statement immediately follows a guarded insert in the same D1 batch.
// Both propagate changes()=0 to the next counter on replay or erasure.
export function outcomeStatements(db: D1Database, outcome: Outcome, form: {page: string; formId: string}, dimensions: VisitDimensions, day: string) {
  const entry = outcome.entry ?? outcome.page
  const values = [
    entry?.revisionId ?? '', entry?.pageId ?? '', entry?.path ?? form.page,
    entry ? dimensions.source : '', entry ? dimensions.campaign : '', entry ? dimensions.medium : '', entry ? dimensions.campaignSource : '',
    outcome.page?.revisionId ?? '', outcome.page?.pageId ?? '', form.page, form.formId,
  ]
  return [
    db.prepare(`INSERT INTO pane_inquiry_outcomes (${submission},count)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,1 WHERE changes()=1 ON CONFLICT DO UPDATE SET count=count+1`).bind(...values),
    db.prepare(`INSERT INTO pane_daily_inquiries (day,${submission},count)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,1 WHERE changes()=1 ON CONFLICT DO UPDATE SET count=count+1`).bind(day, ...values),
  ]
}

type Bucket = {
  revisionId: string | null; pageId: string | null; path: string
  source: string | null; campaign: string | null; medium: string | null; campaignSource: string | null
}
type Aggregate = {
  revision_id: string; page_id: string; path: string
  source: string; campaign: string; medium: string; campaign_source: string
  form_revision_id: string; form_page_id: string; form_path: string; form_id: string
  visits: number; inquiries: number; remaining: number
}
type FormCount = Pick<Bucket, 'revisionId' | 'pageId' | 'path'> & { formId: string; inquiries: number }
type Row = Bucket & { visits: number; inquiries: number; forms: FormCount[] }
const rate = (row: {visits: number; inquiries: number}) => row.visits ? row.inquiries / row.visits : null

export function isUtcDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
    && new Date(value).toISOString().slice(0,10) === value
}

function reportWindow(query: URLSearchParams) {
  if (!query.size) return
  const from = query.get('from'), to = query.get('to')
  if (query.size !== 2 || !from || !to || !isUtcDay(from) || !isUtcDay(to) || from > to) {
    throw Error('Supply both from and to once as inclusive UTC dates (YYYY-MM-DD), with from no later than to.')
  }
  return {from, to, timeZone: 'UTC'}
}

type History = {firstRecordedDay: string | null; lifetimeOnlyInquiries: number}

/** Read only aggregate tables. No joins to today's site, goals, or inbox. */
export async function outcomes(db: D1Database, query: URLSearchParams) {
  const window = reportWindow(query)
  const scope = window ? 'WHERE day BETWEEN ?1 AND ?2' : ''
  // Subtract only counts for the requested period at shared dimensions.
  // Lifetime records signed views, daily records signed AND unsigned views.
  // The daily remainder therefore identifies traffic from older Workers.
  const counts = db.prepare(`
    WITH recorded AS (
      SELECT ${placement},SUM(count) AS count
      FROM ${window ? 'pane_daily_visits' : 'pane_rendered_visits'} ${scope} GROUP BY ${placement}
    ), remaining AS (
      SELECT ${traffic},count FROM pane_visits ${scope}
      UNION ALL
      SELECT ${traffic},-count FROM recorded
    ), visits_by_render AS (
      SELECT '' AS revision_id,'' AS page_id,${traffic},SUM(count) AS count,1 AS remaining
      FROM remaining GROUP BY ${traffic} HAVING SUM(count)>0
      UNION ALL
      SELECT ${placement},count,0 FROM recorded
    )
    SELECT ${placement},
      '' AS form_revision_id, '' AS form_page_id, '' AS form_path, '' AS form_id, count AS visits, 0 AS inquiries, remaining
    FROM visits_by_render
    UNION ALL
    SELECT ${submission},0,SUM(count),0
    FROM ${window ? 'pane_daily_inquiries' : 'pane_inquiry_outcomes'} ${scope} GROUP BY ${submission}
    ORDER BY path,revision_id,page_id,campaign,source,medium,campaign_source,form_path,form_revision_id,form_page_id,form_id`)

  // Read coverage in the same snapshot, even for an empty window. An undated
  // 0041 receipt cannot be assigned to any date or recovered from the inbox.
  const [buckets, history] = window ? await db.batch([
    counts.bind(window.from, window.to),
    db.prepare(`SELECT
      (SELECT MIN(day) FROM (SELECT MIN(day) AS day FROM pane_daily_visits
        UNION ALL SELECT MIN(day) FROM pane_daily_inquiries)) AS firstRecordedDay,
      (SELECT COALESCE(SUM(count),0) FROM pane_inquiry_outcomes) -
      (SELECT COALESCE(SUM(count),0) FROM pane_daily_inquiries) AS lifetimeOnlyInquiries`),
  ]) as [D1Result<Aggregate>, D1Result<History>] : [await counts.all<Aggregate>()]
  let legacyVisits = 0
  const incomplete = new Set<Row>()
  const rows = new Map<string, Row>()
  const totals = {visits: 0, inquiries: 0}
  for (const item of buckets.results) {
    const bucket: Bucket = {
      revisionId: item.revision_id || null, pageId: item.page_id || null, path: item.path,
      source: item.source || null, campaign: item.campaign || null,
      medium: item.medium || null, campaignSource: item.campaign_source || null,
    }
    const key = JSON.stringify(bucket)
    const row: Row = rows.get(key) ?? {...bucket, visits: 0, inquiries: 0, forms: []}
    if (window && item.remaining) {
      legacyVisits += item.visits
      incomplete.add(row)
    }
    row.visits += item.visits
    row.inquiries += item.inquiries
    totals.visits += item.visits
    totals.inquiries += item.inquiries
    if (item.inquiries) row.forms.push({
      revisionId: item.form_revision_id || null, pageId: item.form_page_id || null,
      path: item.form_path, formId: item.form_id, inquiries: item.inquiries,
    })
    rows.set(key, row)
  }
  const report = {
    totals: {...totals, rate: legacyVisits ? null : rate(totals)},
    rows: [...rows.values()].map(row => ({...row, rate: incomplete.has(row) ? null : rate(row)})),
  }
  if (!window || !history) return report
  const {firstRecordedDay, lifetimeOnlyInquiries} = history.results[0]
  const today = new Date().toISOString().slice(0,10)
  const status = !firstRecordedDay || window.to < firstRecordedDay || window.from > today ? 'unavailable'
    : window.from < firstRecordedDay || window.to > today || legacyVisits ? 'partial' : 'recorded'
  return {window, coverage: {status, firstRecordedDay, legacyVisits, lifetimeOnlyInquiries}, ...report}
}
