import type { Goal, GoalType } from './goals'
import type { VisitDimensions } from './visit-dimensions'
import { namedReferrer } from './visit-data'

export type GoalRow = { label: string; visits: number; conversions: number }
export type GoalReport = { id: string; name: string; type: GoalType; page?: string; visits: number; conversions: number; rate: number | null; byPage: GoalRow[]; bySource: GoalRow[]; byCampaign: GoalRow[] }

/** Resolve compact signed renders against the immutable copy, never a newer draft. */
export async function revisionGoals(db: D1Database, revision: string): Promise<Goal[]> {
  const row = await db.prepare("SELECT json_extract(site,'$.goals') AS goals FROM pane_revisions WHERE id=?")
    .bind(revision).first<{goals: string | null}>()
  if (!row) throw Error('Rendered revision unavailable.')
  return JSON.parse(row.goals ?? '[]')
}

/** One guarded insert for all goals on a receipt. The preceding outcome write
 * changes one row on acceptance and zero on replay. Clicks are independent. */
export const goalStatement = (db: D1Database, ids: string[], path: string, dimensions: VisitDimensions, receiptDay?: string) =>
  db.prepare(`INSERT INTO pane_goals(day,goal,path,source,device,country,region,campaign,referrer,medium,campaign_source,count)
    SELECT ?1,value,?2,?3,?4,?5,?6,?7,${namedReferrer('pane_goals','?1','?8')},?9,?10,1 FROM json_each(?11) WHERE ?12 OR changes()=1
    ON CONFLICT DO UPDATE SET count=count+1`)
    .bind(receiptDay ?? new Date().toISOString().slice(0, 10), path, dimensions.source, dimensions.device, dimensions.country, dimensions.region, dimensions.campaign, dimensions.referrer, dimensions.medium, dimensions.campaignSource, JSON.stringify(ids), receiptDay ? 0 : 1)

type Counts = Map<string, number>
const breakdowns = () => ({byPage: new Map<string, number>(), bySource: new Map<string, number>(), byCampaign: new Map<string, number>()})
type Breakdown = ReturnType<typeof breakdowns>
type Count = {path: string; source: string; campaign: string; count: number}

function add(index: Map<string, Breakdown>, key: string, row: Count) {
  const totals = index.get(key) ?? breakdowns()
  index.set(key, totals)
  const increment = (map: Counts, label: string) => map.set(label, (map.get(label) ?? 0) + row.count)
  increment(totals.byPage, row.path)
  increment(totals.bySource, row.source)
  increment(totals.byCampaign, row.campaign)
}

function merge(visits: Counts, conversions: Counts): GoalRow[] {
  const labels = new Set([...visits.keys(), ...conversions.keys()])
  return [...labels].map(label => ({label, visits: visits.get(label) ?? 0, conversions: conversions.get(label) ?? 0}))
    .sort((a, b) => b.conversions - a.conversions || b.visits - a.visits || a.label.localeCompare(b.label))
}

/** Read each aggregate table once. Goals on the same page share a visit pool. */
export async function goalReports(db: D1Database, goals: readonly Goal[] = []): Promise<GoalReport[]> {
  if (!goals.length) return []
  const [traffic, hits] = await Promise.all([
    db.prepare('SELECT path,source,campaign,SUM(count) AS count FROM pane_visits GROUP BY path,source,campaign').all<Count>(),
    db.prepare('SELECT goal,path,source,campaign,SUM(count) AS count FROM pane_goals GROUP BY goal,path,source,campaign').all<Count & {goal: string}>(),
  ])
  const scopes = new Set(goals.map(goal => goal.page ?? ''))
  const active = new Map(goals.map(goal => [goal.id, goal]))
  const pools = new Map<string, Breakdown>(), results = new Map<string, Breakdown>()
  for (const row of traffic.results) {
    if (scopes.has('')) add(pools, '', row)
    if (scopes.has(row.path)) add(pools, row.path, row)
  }
  for (const row of hits.results) {
    const goal = active.get(row.goal)
    if (goal && (!goal.page || goal.page === row.path)) add(results, goal.id, row)
  }
  return goals.map(goal => {
    const pool = pools.get(goal.page ?? '') ?? breakdowns(), hits = results.get(goal.id) ?? breakdowns()
    const byPage = merge(pool.byPage, hits.byPage)
    const visits = byPage.reduce((sum, row) => sum + row.visits, 0), conversions = byPage.reduce((sum, row) => sum + row.conversions, 0)
    return {id: goal.id, name: goal.name, type: goal.type, ...(goal.page ? {page: goal.page} : {}), visits, conversions, rate: visits ? conversions / visits : null,
      byPage, bySource: merge(pool.bySource, hits.bySource), byCampaign: merge(pool.byCampaign, hits.byCampaign)}
  })
}
