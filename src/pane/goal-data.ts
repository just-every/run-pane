import type { Goal, GoalType } from './goals'
import type { VisitDimensions } from './visit-dimensions'
import type { DayRange, TrafficCount } from './visit-data'

export type GoalRow = { label: string; visits: number; conversions: number }
export type GoalReport = { id: string; name: string; type: GoalType; page?: string; visits: number; conversions: number; rate: number | null; byPage: GoalRow[]; bySource: GoalRow[]; byCampaign: GoalRow[] }

/** For enquiries, run before the receipt insert in the same D1 batch. */
export function goalStatement(db: D1Database, goal: string, path: string, dimensions: VisitDimensions, day: string, enquiryId?: string) {
  const guard = enquiryId === undefined ? '' : 'AND NOT EXISTS(SELECT 1 FROM pane_messages WHERE id=?) AND NOT EXISTS(SELECT 1 FROM pane_erased_messages WHERE id=?)'
  return db.prepare(`INSERT INTO pane_goals(day,goal,path,source,device,country,region,campaign,referrer,medium,campaign_source,count)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,1 WHERE true ${guard}
    ON CONFLICT(day,goal,path,source,device,country,region,campaign,referrer,medium,campaign_source) DO UPDATE SET count=count+1`)
    .bind(day, goal, path, dimensions.source, dimensions.device, dimensions.country, dimensions.region, dimensions.campaign, dimensions.referrer, dimensions.medium, dimensions.campaignSource,
      ...(enquiryId === undefined ? [] : [enquiryId, enquiryId]))
}

/** One completion, kept only as the same coarse dimensions a visit keeps. */
export const recordGoal = (db: D1Database, goal: string, path: string, dimensions: VisitDimensions) =>
  goalStatement(db, goal, path, dimensions, new Date().toISOString().slice(0, 10)).run()

const columns = {byPage: 'path', bySource: 'source', byCampaign: 'campaign'} as const

async function goalCounts(db: D1Database, goal: Goal, column: typeof columns[keyof typeof columns], days?: DayRange) {
  const pageScope = goal.page ? ' AND path=?' : ''
  const dateScope = days ? ' AND day>=? AND day<?' : ''
  return (await db.prepare(`SELECT ${column} AS label,SUM(count) AS count FROM pane_goals WHERE goal=?${pageScope}${dateScope} GROUP BY ${column}`)
    .bind(goal.id, ...(goal.page ? [goal.page] : []), ...(days ? [days.from, days.until] : [])).all<TrafficCount>()).results
}

export async function formGoalCompletions(db: D1Database, goals: readonly Goal[] = [], days: DayRange) {
  const forms = goals.filter(goal => goal.type === 'form')
  if (!forms.length) return null
  const counts = await Promise.all(forms.map(goal => goalCounts(db, goal, 'path', days)))
  return counts.flat().reduce((total, row) => total + row.count, 0)
}

/** Conversions and rate by page, channel and campaign; a visit pool is the goal's page, or the whole site. */
export async function goalReports(db: D1Database, goals: readonly Goal[] = []): Promise<GoalReport[]> {
  return Promise.all(goals.map(async goal => {
    const scope = goal.page ? ' WHERE path=?' : '', bind = goal.page ? [goal.page] : []
    const rows = Object.fromEntries(await Promise.all(Object.entries(columns).map(async ([name, column]) => {
      const [visits, conversions] = await Promise.all([
        db.prepare(`SELECT ${column} AS label,SUM(count) AS count FROM pane_visits${scope} GROUP BY ${column}`).bind(...bind).all<{label: string; count: number}>(),
        goalCounts(db, goal, column),
      ])
      const merged = new Map<string, GoalRow>()
      for (const row of visits.results) merged.set(row.label, {label: row.label, visits: row.count, conversions: 0})
      for (const row of conversions) merged.set(row.label, {...(merged.get(row.label) ?? {label: row.label, visits: 0}), conversions: row.count})
      return [name, [...merged.values()].sort((a, b) => b.conversions - a.conversions || b.visits - a.visits || a.label.localeCompare(b.label))]
    }))) as Record<keyof typeof columns, GoalRow[]>
    const visits = rows.byPage.reduce((sum, row) => sum + row.visits, 0), conversions = rows.byPage.reduce((sum, row) => sum + row.conversions, 0)
    return {id: goal.id, name: goal.name, type: goal.type, ...(goal.page ? {page: goal.page} : {}), visits, conversions, rate: visits ? conversions / visits : null, ...rows}
  }))
}
