import type { Placement } from './render-attribution'
import type { VisitDimensions } from './visit-dimensions'

export type Outcome = { page?: Placement; entry?: Placement }

// Immediately follows the guarded receipt insert in the same D1 batch. An
// existing receipt or erasure fence makes changes() zero, including on redrain.
export function outcomeStatement(db: D1Database, outcome: Outcome, form: {page: string; formId: string}, dimensions: VisitDimensions) {
  const entry = outcome.entry ?? outcome.page
  return db.prepare(`INSERT INTO pane_inquiry_outcomes
    (revision_id,page_id,path,source,campaign,medium,campaign_source,form_revision_id,form_page_id,form_path,form_id,count)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,1 WHERE changes()=1 ON CONFLICT DO UPDATE SET count=count+1`)
    .bind(entry?.revisionId ?? '', entry?.pageId ?? '', entry?.path ?? form.page,
      entry ? dimensions.source : '', entry ? dimensions.campaign : '', entry ? dimensions.medium : '', entry ? dimensions.campaignSource : '',
      outcome.page?.revisionId ?? '', outcome.page?.pageId ?? '', form.page, form.formId)
}

type Bucket = {
  revisionId: string | null; pageId: string | null; path: string
  source: string | null; campaign: string | null; medium: string | null; campaignSource: string | null
}
type Aggregate = {
  revision_id: string; page_id: string; path: string
  source: string; campaign: string; medium: string; campaign_source: string
  form_revision_id: string; form_page_id: string; form_path: string; form_id: string
  visits: number; inquiries: number
}
type FormCount = Pick<Bucket, 'revisionId' | 'pageId' | 'path'> & { formId: string; inquiries: number }
type Row = Bucket & { visits: number; inquiries: number; forms: FormCount[] }
const rate = (row: {visits: number; inquiries: number}) => row.visits ? row.inquiries / row.visits : null

/** Read only aggregate tables. No joins to today's site, goals, or inbox. */
export async function outcomes(db: D1Database) {
  // Old Workers can add visits at any time. Subtract signed counts at the
  // report's shared dimensions in the same snapshot, leaving only unknowns.
  const buckets = await db.prepare(`
    WITH remaining AS (
      SELECT path,source,campaign,medium,campaign_source,count FROM pane_visits
      UNION ALL
      SELECT path,source,campaign,medium,campaign_source,-count FROM pane_rendered_visits
    ), visits_by_render AS (
      SELECT '' AS revision_id,'' AS page_id,path,source,campaign,medium,campaign_source,SUM(count) AS count
      FROM remaining GROUP BY path,source,campaign,medium,campaign_source HAVING SUM(count)>0
      UNION ALL
      SELECT revision_id,page_id,path,source,campaign,medium,campaign_source,count FROM pane_rendered_visits
    )
    SELECT revision_id, page_id, path, source, campaign, medium, campaign_source,
      '' AS form_revision_id, '' AS form_page_id, '' AS form_path, '' AS form_id, count AS visits, 0 AS inquiries
    FROM visits_by_render
    UNION ALL
    SELECT revision_id,page_id,path,source,campaign,medium,campaign_source,
      form_revision_id,form_page_id,form_path,form_id,0,count FROM pane_inquiry_outcomes
    ORDER BY path,revision_id,page_id,campaign,source,medium,campaign_source,form_path,form_revision_id,form_page_id,form_id`)
    .all<Aggregate>()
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
  return {totals: {...totals, rate: rate(totals)}, rows: [...rows.values()].map(row => ({...row, rate: rate(row)}))}
}
