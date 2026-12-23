import { localWindow } from './local-window'
import type { Placement } from './render-attribution'
import type { VisitDevice, VisitDimensions } from './visit-dimensions'

export type Outcome = { page?: Placement; entry?: Placement }

const traffic = 'path,source,campaign,medium,campaign_source'
const placement = 'revision_id,page_id,' + traffic
const submission = placement + ',form_revision_id,form_page_id,form_path,form_id'

// Each statement immediately follows a guarded insert in the same D1 batch.
// All propagate changes()=0 to the next counter on replay or erasure.
export function outcomeStatements(db: D1Database, messageId: string, outcome: Outcome, form: {page: string; formId: string}, dimensions: VisitDimensions, day: string) {
  const entry = outcome.entry ?? outcome.page
  const values = [
    entry?.revisionId ?? '', entry?.pageId ?? '', entry?.path ?? form.page,
    entry ? dimensions.source : '', entry ? dimensions.campaign : '', entry ? dimensions.medium : '', entry ? dimensions.campaignSource : '',
    outcome.page?.revisionId ?? '', outcome.page?.pageId ?? '', form.page, form.formId,
  ]
  const cohort = [day, ...values, dimensions.device]
  const placeholders = cohort.map(() => '?').join(',')
  return [
    db.prepare(`INSERT INTO pane_inquiry_outcomes (${submission},count)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,1 WHERE changes()=1 ON CONFLICT DO UPDATE SET count=count+1`).bind(...values),
    db.prepare(`INSERT INTO pane_daily_inquiries (day,${submission},count)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,1 WHERE changes()=1 ON CONFLICT DO UPDATE SET count=count+1`).bind(day, ...values),
    db.prepare(`INSERT INTO pane_device_inquiries (day,${submission},device,count,tracked,booking_bucket)
      SELECT ${placeholders},1,1,? WHERE changes()=1
      ON CONFLICT(day,${submission},device) DO UPDATE SET count=count+1, tracked=tracked+1,
        booking_bucket=COALESCE(booking_bucket,excluded.booking_bucket)`).bind(...cohort, crypto.randomUUID()),
    db.prepare(`INSERT INTO pane_booking_links (message_id,booking_bucket)
      SELECT ?,booking_bucket FROM pane_device_inquiries
      WHERE changes()=1 AND (day,${submission},device)=(${placeholders})`).bind(messageId, ...cohort),
  ]
}

const counterKey = 'day,' + submission + ',device'
// Spam that still has its private link, at the exact counter it raised. Without
// a link (older Workers, erased messages) the counter cannot be corrected.
const spam = `SELECT ${counterKey.split(',').map(name => 'd.' + name)},COUNT(*) AS count
  FROM pane_messages m JOIN pane_booking_links l ON l.message_id=m.id
  JOIN pane_device_inquiries d ON d.booking_bucket=l.booking_bucket
  WHERE m.status='spam'`

/** Before spam is erased, in the same batch: keep it out of the counts for good. */
export function discountSpam(db: Pick<D1Database, 'prepare'>, ids: string[]) {
  const values = JSON.stringify(ids)
  const lower = (table: string, key: string, tracked = '') => db.prepare(`UPDATE ${table} AS o SET count=o.count-s.count${tracked}
    FROM (${spam} AND m.id IN (SELECT value FROM json_each(?)) GROUP BY ${key.split(',').map(name => 'd.' + name)}) s
    WHERE (${key.split(',').map(name => 'o.' + name)})=(${key.split(',').map(name => 's.' + name)})`).bind(values)
  return [
    lower('pane_inquiry_outcomes', submission),
    lower('pane_daily_inquiries', 'day,' + submission),
    lower('pane_device_inquiries', counterKey, ',tracked=o.tracked-s.count'),
    // The erase trigger follows this link. It has nothing left to lower.
    db.prepare(`DELETE FROM pane_booking_links WHERE message_id IN
      (SELECT id FROM pane_messages WHERE status='spam' AND id IN (SELECT value FROM json_each(?)))`).bind(values),
  ]
}

type Bucket = {
  device?: VisitDevice | null
  revisionId: string | null; pageId: string | null; path: string
  source: string | null; campaign: string | null; medium: string | null; campaignSource: string | null
}
type Aggregate = {
  device?: VisitDevice | null
  revision_id: string; page_id: string; path: string
  source: string; campaign: string; medium: string; campaign_source: string
  form_revision_id: string; form_page_id: string; form_path: string; form_id: string
  visits: number; inquiries: number; legacy_visits: number
  tracked?: number | null; booked?: number | null
}
type FormCount = Pick<Bucket, 'revisionId' | 'pageId' | 'path'> & { formId: string; inquiries: number }
type Counts = { visits: number; inquiries: number; tracked: number; booked: number }
type Row = Bucket & Counts & { forms: FormCount[] }
const empty = (): Counts => ({visits: 0, inquiries: 0, tracked: 0, booked: 0})
function add(counts: Counts, item: Aggregate) {
  counts.visits += item.visits
  counts.inquiries += item.inquiries
  counts.tracked += item.tracked ?? 0
  counts.booked += item.booked ?? 0
}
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

/** Read aggregate tables, less what the inbox now holds as spam. No joins to
 * today's site or goals. */
export async function outcomes(db: D1Database, query: URLSearchParams) {
  const filters = new URLSearchParams(query)
  const split = filters.has('breakdown')
  if (split) {
    if (filters.getAll('breakdown').length !== 1 || filters.get('breakdown') !== 'device') {
      throw Error('Use breakdown=device once.')
    }
    filters.delete('breakdown')
  }
  const bookings = filters.has('bookings')
  if (bookings) {
    if (filters.getAll('bookings').length !== 1 || filters.get('bookings') !== 'current') {
      throw Error('Use bookings=current once.')
    }
    filters.delete('bookings')
  }
  const window = reportWindow(filters)
  const scope = window ? 'WHERE day BETWEEN ?1 AND ?2' : ''
  const counted = `(
      SELECT ${counterKey},count,tracked,booked FROM pane_device_inquiries
      UNION ALL
      SELECT ${counterKey},-count,-count,0 FROM (${spam} GROUP BY l.booking_bucket)
    )`
  // Subtract only counts for the requested period at shared dimensions.
  // Lifetime records signed views, daily records signed AND unsigned views.
  // The daily remainder therefore identifies traffic from older Workers.
  const combined = `
    WITH recorded AS (
      SELECT ${placement},SUM(count) AS count
      FROM ${window ? 'pane_daily_visits' : 'pane_rendered_visits'} ${scope} GROUP BY ${placement}
    ), remaining AS (
      SELECT ${traffic},count FROM pane_visits ${scope}
      UNION ALL
      SELECT ${traffic},-count FROM recorded
    ), visits_by_render AS (
      SELECT '' AS revision_id,'' AS page_id,${traffic},SUM(count) AS count,SUM(count) AS legacy_visits
      FROM remaining GROUP BY ${traffic} HAVING SUM(count)>0
      UNION ALL
      SELECT ${placement},count,0 FROM recorded
    )
    SELECT ${placement},
      '' AS form_revision_id, '' AS form_page_id, '' AS form_path, '' AS form_id, count AS visits, 0 AS inquiries, legacy_visits
    FROM visits_by_render
    UNION ALL
    SELECT ${submission},0,SUM(count),0 FROM (
      SELECT ${window ? 'day,' : ''}${submission},count FROM ${window ? 'pane_daily_inquiries' : 'pane_inquiry_outcomes'}
      UNION ALL
      SELECT ${window ? 'day,' : ''}${submission},-count FROM (${spam} GROUP BY l.booking_bucket)
    ) ${scope} GROUP BY ${submission} HAVING SUM(count)>0
  `
  // Subtract measured counts at the original dimensions, including the form.
  // Traffic alone cannot tell us which revision a historical device saw.
  const byDevice = `
    WITH combined AS (${combined}), measured AS (
      SELECT ${placement}, '' AS form_revision_id, '' AS form_page_id, '' AS form_path, '' AS form_id,
        SUM(count) AS visits, 0 AS inquiries, device
      FROM pane_device_visits ${scope} GROUP BY ${placement},device
      UNION ALL
      SELECT ${submission},0,SUM(count),device
      FROM ${counted} ${scope} GROUP BY ${submission},device HAVING SUM(count)>0
    ), difference AS (
      SELECT * FROM combined
      UNION ALL
      SELECT ${submission},-visits,-inquiries,0 FROM measured
    )
    SELECT ${submission},visits,inquiries,0 AS legacy_visits,device FROM measured
    UNION ALL
    SELECT ${submission},SUM(visits),SUM(inquiries),SUM(legacy_visits),NULL
    FROM difference GROUP BY ${submission} HAVING SUM(visits)>0 OR SUM(inquiries)>0
  `
  // Join at full form granularity. The device table also carries the
  // acceptance day. Unmeasured history cannot match an observed device.
  const base = split ? byDevice : combined
  const dimensions = submission + (split ? ',device' : '')
  const withBookings = `
    WITH base AS (${base}), current_bookings AS (
      SELECT ${dimensions},SUM(tracked) AS tracked,SUM(booked) AS booked
      FROM ${counted} ${scope} GROUP BY ${dimensions}
    )
    SELECT base.*,tracked,booked FROM base LEFT JOIN current_bookings USING (${dimensions})
  `
  const counts = db.prepare(`${bookings ? withBookings : base}
    ORDER BY path,revision_id,page_id,campaign,source,medium,campaign_source,${split ? 'device,' : ''}form_path,form_revision_id,form_page_id,form_id`)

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
  const missingDevice = {visits: 0, inquiries: 0}
  let legacyVisits = 0
  const incomplete = new Set<Row>()
  const rows = new Map<string, Row>()
  const totals = empty()
  function bookingCounts({inquiries, tracked, booked}: Pick<Aggregate, 'inquiries' | 'tracked' | 'booked'>) {
    return bookings ? {booked: tracked ? booked : null, untracked: inquiries - (tracked ?? 0)} : {}
  }
  function summary<T extends Counts>(counts: T, incomplete: boolean) {
    const {tracked, booked, ...rest} = counts
    return {...rest, ...bookingCounts(counts), rate: incomplete ? null : rate(counts)}
  }
  for (const item of buckets.results) {
    const bucket: Bucket = {
      ...(split ? {device: item.device} : {}),
      revisionId: item.revision_id || null, pageId: item.page_id || null, path: item.path,
      source: item.source || null, campaign: item.campaign || null,
      medium: item.medium || null, campaignSource: item.campaign_source || null,
    }
    const key = JSON.stringify(bucket)
    const row: Row = rows.get(key) ?? {...bucket, ...empty(), forms: []}
    if (split && item.device === null) {
      missingDevice.visits += item.visits
      missingDevice.inquiries += item.inquiries
      incomplete.add(row)
    }
    if (window && item.legacy_visits) {
      legacyVisits += item.legacy_visits
      incomplete.add(row)
    }
    add(row, item)
    add(totals, item)
    if (item.inquiries) row.forms.push({
      ...bookingCounts(item),
      revisionId: item.form_revision_id || null, pageId: item.form_page_id || null,
      path: item.form_path, formId: item.form_id, inquiries: item.inquiries,
    })
    rows.set(key, row)
  }
  const report = {
    ...(split ? {breakdown: 'device', missingDevice} : {}),
    ...(bookings ? {bookings: 'current'} : {}),
    totals: summary(totals, legacyVisits > 0),
    rows: [...rows.values()].map(row => summary(row, incomplete.has(row))),
  }
  if (!window || !history) return report
  const {firstRecordedDay, lifetimeOnlyInquiries} = history.results[0]
  const today = new Date().toISOString().slice(0,10)
  const status = !firstRecordedDay || window.to < firstRecordedDay || window.from > today ? 'unavailable'
    : window.from < firstRecordedDay || window.to > today || legacyVisits ? 'partial' : 'recorded'
  const local = await localWindow(db, window)
  return {window, ...(local ? {localWindow: local} : {}), coverage: {status, firstRecordedDay, legacyVisits, lifetimeOnlyInquiries}, ...report}
}
