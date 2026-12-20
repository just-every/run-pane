import type { Placement } from './render-attribution'
import type { VisitDimensions } from './visit-dimensions'

export function recordVisit(db: D1Database, path: string, dimensions: VisitDimensions, page?: Placement) {
  const {source, device, country, region, campaign, referrer, medium, campaignSource} = dimensions
  const day = new Date().toISOString().slice(0,10)
  const visit = db.prepare(`INSERT INTO pane_visits(day,path,source,device,country,region,campaign,referrer,medium,campaign_source,count)
    VALUES(?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(day,path,source,device,country,region,campaign,referrer,medium,campaign_source)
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
    ...['referrer', 'medium', 'campaign_source'].map(column => db.prepare(`SELECT ${column} AS label,SUM(count) AS count FROM pane_visits GROUP BY ${column} ORDER BY count DESC,${column}`).all<TrafficCount>()),
  ])
  return { day: day.results, source: source.results, device: device.results, location: location.results, campaign: campaign.results, referrer: referrer.results, medium: medium.results, campaignSource: campaignSource.results }
}
