import type { Placement } from './render-attribution'
import type { VisitDimensions } from './visit-dimensions'

const otherReferrers = 'Other websites'
/** Whoever sends a visit names the referrer. After 200 different ones in a day, new ones share a row: invented names
 * would otherwise add one for every request, for good. The visit itself is always counted. */
export const namedReferrer = (table: 'pane_visits' | 'pane_goals', day: string, referrer: string) =>
  `CASE WHEN ${referrer}='' OR EXISTS(SELECT 1 FROM ${table} WHERE day=${day} AND referrer=${referrer}) OR (SELECT COUNT(DISTINCT referrer) FROM ${table} WHERE day=${day})<200 THEN ${referrer} ELSE '${otherReferrers}' END`

export function recordVisit(db: D1Database, path: string, dimensions: VisitDimensions, page?: Placement) {
  const {source, device, country, region, campaign, referrer, medium, campaignSource} = dimensions
  const day = new Date().toISOString().slice(0,10)
  const visit = db.prepare(`INSERT INTO pane_visits(day,path,source,device,country,region,campaign,referrer,medium,campaign_source,count)
    VALUES(?1,?2,?3,?4,?5,?6,?7,${namedReferrer('pane_visits','?1','?8')},?9,?10,1) ON CONFLICT(day,path,source,device,country,region,campaign,referrer,medium,campaign_source)
    DO UPDATE SET count=count+1`)
    .bind(day, path, source, device, country, region, campaign, referrer, medium, campaignSource)
  const placement = [page?.revisionId ?? '', page?.pageId ?? '', path, source, campaign, medium, campaignSource]
  const byDevice = db.prepare(`INSERT INTO pane_device_visits(day,revision_id,page_id,path,source,campaign,medium,campaign_source,device,count)
    VALUES(?,?,?,?,?,?,?,?,?,1) ON CONFLICT DO UPDATE SET count=count+1`)
    .bind(day, ...placement, device)
  const daily = db.prepare(`INSERT INTO pane_daily_visits(day,revision_id,page_id,path,source,campaign,medium,campaign_source,count)
    VALUES(?,?,?,?,?,?,?,?,1) ON CONFLICT DO UPDATE SET count=count+1`)
    .bind(day, ...placement)
  if (!page) return db.batch([visit, daily, byDevice])

  // Commit the signed view and all visit counters together.
  const rendered = db.prepare(`INSERT INTO pane_rendered_visits(revision_id,page_id,path,source,campaign,medium,campaign_source,count)
    VALUES(?,?,?,?,?,?,?,1) ON CONFLICT DO UPDATE SET count=count+1`)
    .bind(...placement)
  return db.batch([visit, daily, byDevice, rendered])
}

export type TrafficCount = { label: string; count: number }
export type TrafficBreakdowns = Record<'day' | 'source' | 'device' | 'location' | 'campaign' | 'referrer' | 'medium' | 'campaignSource', TrafficCount[]>

export async function trafficBreakdowns(db: D1Database): Promise<TrafficBreakdowns> {
  const [day, source, device, location, campaign, referrer, medium, campaignSource] = await Promise.all([
    db.prepare('SELECT day AS label,SUM(count) AS count FROM pane_visits GROUP BY day ORDER BY day').all<TrafficCount>(),
    db.prepare('SELECT source AS label,SUM(count) AS count FROM pane_visits GROUP BY source ORDER BY count DESC,source').all<TrafficCount>(),
    db.prepare('SELECT device AS label,SUM(count) AS count FROM pane_visits GROUP BY device ORDER BY count DESC,device').all<TrafficCount>(),
    db.prepare("SELECT CASE WHEN country='' THEN 'Unknown' WHEN region='' THEN country ELSE country||'-'||region END AS label,SUM(count) AS count FROM pane_visits GROUP BY country,region ORDER BY count DESC,country,region").all<TrafficCount>(),
    db.prepare('SELECT campaign AS label,SUM(count) AS count FROM pane_visits GROUP BY campaign ORDER BY count DESC,campaign').all<TrafficCount>(),
    // The 100 most frequent by name, all others as one sum, so that the totals stay right.
    db.prepare(`WITH ranked AS (SELECT referrer,SUM(count) AS count,ROW_NUMBER() OVER (ORDER BY SUM(count) DESC,referrer) AS place FROM pane_visits GROUP BY referrer)
      SELECT CASE WHEN place<=100 THEN referrer ELSE '${otherReferrers}' END AS label,SUM(count) AS count FROM ranked GROUP BY label ORDER BY MIN(place)`).all<TrafficCount>(),
    ...['medium', 'campaign_source'].map(column => db.prepare(`SELECT ${column} AS label,SUM(count) AS count FROM pane_visits GROUP BY ${column} ORDER BY count DESC,${column}`).all<TrafficCount>()),
  ])
  return { day: day.results, source: source.results, device: device.results, location: location.results, campaign: campaign.results, referrer: referrer.results, medium: medium.results, campaignSource: campaignSource.results }
}
