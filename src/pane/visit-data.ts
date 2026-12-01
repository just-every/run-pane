export type TrafficCount = { label: string; count: number }
export type DayRange = { from: string; until: string }
export type TrafficBreakdowns = Record<'day' | 'source' | 'device' | 'location' | 'campaign' | 'referrer' | 'medium' | 'campaignSource', TrafficCount[]>

export async function visitsByPage(db: D1Database, days?: DayRange) {
  const scope = days ? ' WHERE day>=? AND day<?' : ''
  return (await db.prepare(`SELECT path,SUM(count) AS count FROM pane_visits${scope} GROUP BY path ORDER BY path`)
    .bind(...(days ? [days.from, days.until] : [])).all<{path: string; count: number}>()).results
}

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
