import type { Goal, GoalType } from './goals'
import type { VisitDimensions } from './visit-dimensions'

export type GoalRow = { label: string; visits: number; conversions: number }
export type GoalReport = { id: string; name: string; type: GoalType; page?: string; visits: number; conversions: number; rate: number | null; byPage: GoalRow[]; bySource: GoalRow[]; byCampaign: GoalRow[] }

/** One completion, kept only as the same coarse dimensions a visit keeps. */
export const recordGoal = (db: D1Database, goal: string, path: string, dimensions: VisitDimensions) =>
  db.prepare('INSERT INTO pane_goals(day,goal,path,source,device,country,region,campaign,referrer,medium,campaign_source,count) VALUES(?,?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(day,goal,path,source,device,country,region,campaign,referrer,medium,campaign_source) DO UPDATE SET count=count+1')
    .bind(new Date().toISOString().slice(0, 10), goal, path, dimensions.source, dimensions.device, dimensions.country, dimensions.region, dimensions.campaign, dimensions.referrer, dimensions.medium, dimensions.campaignSource).run()

const columns = {byPage: 'path', bySource: 'source', byCampaign: 'campaign'} as const

/** Conversions and rate by page, channel and campaign; a visit pool is the goal's page, or the whole site. */
export async function goalReports(db: D1Database, goals: readonly Goal[] = []): Promise<GoalReport[]> {
  return Promise.all(goals.map(async goal => {
    const scope = goal.page ? ' WHERE path=?' : '', bind = goal.page ? [goal.page] : []
    const rows = Object.fromEntries(await Promise.all(Object.entries(columns).map(async ([name, column]) => {
      const [visits, conversions] = await Promise.all([
        db.prepare(`SELECT ${column} AS label,SUM(count) AS count FROM pane_visits${scope} GROUP BY ${column}`).bind(...bind).all<{label: string; count: number}>(),
        db.prepare(`SELECT ${column} AS label,SUM(count) AS count FROM pane_goals WHERE goal=?${goal.page ? ' AND path=?' : ''} GROUP BY ${column}`).bind(goal.id, ...bind).all<{label: string; count: number}>(),
      ])
      const merged = new Map<string, GoalRow>()
      for (const row of visits.results) merged.set(row.label, {label: row.label, visits: row.count, conversions: 0})
      for (const row of conversions.results) merged.set(row.label, {...(merged.get(row.label) ?? {label: row.label, visits: 0}), conversions: row.count})
      return [name, [...merged.values()].sort((a, b) => b.conversions - a.conversions || b.visits - a.visits || a.label.localeCompare(b.label))]
    }))) as Record<keyof typeof columns, GoalRow[]>
    const visits = rows.byPage.reduce((sum, row) => sum + row.visits, 0), conversions = rows.byPage.reduce((sum, row) => sum + row.conversions, 0)
    return {id: goal.id, name: goal.name, type: goal.type, ...(goal.page ? {page: goal.page} : {}), visits, conversions, rate: visits ? conversions / visits : null, ...rows}
  }))
}

export type ContactArm = 'A' | 'B'
export type ContactAttribution = { trial: string; arm: ContactArm }
export type ContactTrial = {
 id: string; revision: string; page_id: string; control: string; challenger: string; hypothesis: string;
 challenger_share: number; started_at: number; ends_at: number; stopped_at: number | null; interrupted: number;
 views_a: number; views_b: number; enquiries_a: number; enquiries_b: number;
}
export type ContactTrialReport = {
 id: string; revision: string; pageId: string; hypothesis: string; startedAt: number; endsAt: number;
 status: 'running' | 'expired' | 'stopped' | 'revision changed';
 variants: {arm: ContactArm; headline: string; share: number; views: number; enquiries: number; rate: number | null}[];
 confidence: {level: 95; low: number; high: number} | null;
 recommendation: ContactArm | null;
}

export const trialStatus = (trial: ContactTrial, now: number): ContactTrialReport['status'] =>
 trial.stopped_at !== null ? 'stopped' : trial.interrupted ? 'revision changed' : now >= trial.ends_at ? 'expired' : 'running'

export const activeContactTrial = (db: D1Database, revision: string, now: number) => db.prepare(`SELECT t.* FROM pane_contact_trials t
 JOIN pane_state s ON s.id=1 AND s.live=t.revision
 WHERE t.revision=? AND t.started_at<=? AND t.ends_at>? AND t.stopped_at IS NULL AND t.interrupted=0`).bind(revision,now,now).first<ContactTrial>()

export async function countContactView(db: D1Database, assignment: ContactAttribution, now: number) {
 const result = await db.prepare(`UPDATE pane_contact_trials SET views_a=views_a+(?='A'), views_b=views_b+(?='B')
 WHERE id=? AND started_at<=? AND ends_at>? AND stopped_at IS NULL AND interrupted=0
 AND revision=(SELECT live FROM pane_state WHERE id=1)`).bind(assignment.arm,assignment.arm,assignment.trial,now,now).run()
 return result.meta.changes > 0
}

/** Place directly after the enquiry INSERT in the same batch. SQLite changes()
 * gates on that insert, so existing and erased receipts cannot count again. */
export function contactConversion(db: D1Database, assignment: ContactAttribution, received: number, queued = false) {
 return db.prepare(`UPDATE pane_contact_trials SET enquiries_a=enquiries_a+(?='A'), enquiries_b=enquiries_b+(?='B')
 WHERE changes()>0 AND id=? AND started_at<=? AND ends_at>? AND (stopped_at IS NULL OR stopped_at>?)
 ${queued ? '' : 'AND interrupted=0 AND revision=(SELECT live FROM pane_state WHERE id=1)'}`).bind(assignment.arm,assignment.arm,assignment.trial,received,received,received)
}

// Wilson score limits work for zero and perfect conversion rates as well.
function wilson(successes: number, total: number) {
 const rate = successes / total, z = 1.959963984540054, adjustment = z * z / total
 const centre = (rate + adjustment / 2) / (1 + adjustment)
 const margin = z * Math.sqrt(rate * (1 - rate) / total + adjustment / (4 * total)) / (1 + adjustment)
 return {rate, low: Math.max(0, centre - margin), high: Math.min(1, centre + margin)}
}

function differenceInterval(trial: ContactTrial): ContactTrialReport['confidence'] {
 if (!trial.views_a || !trial.views_b) return null
 const a = wilson(trial.enquiries_a, trial.views_a), b = wilson(trial.enquiries_b, trial.views_b)
 const difference = b.rate - a.rate
 // Newcombe's interval for B minus A, combining independent Wilson limits.
 return {level: 95, low: difference - Math.hypot(b.rate - b.low, a.high - a.rate), high: difference + Math.hypot(b.high - b.rate, a.rate - a.low)}
}

export async function contactTrialReports(db: D1Database, now = Date.now()): Promise<ContactTrialReport[]> {
 const rows = await db.prepare(`SELECT * FROM pane_contact_trials
 ORDER BY (stopped_at IS NULL AND interrupted=0 AND ends_at>?) DESC, started_at DESC, rowid DESC LIMIT 20`).bind(now).all<ContactTrial>()
 return rows.results.map(trial => {
  const status = trialStatus(trial,now), confidence = differenceInterval(trial)
  return {id:trial.id, revision:trial.revision, pageId:trial.page_id, hypothesis:trial.hypothesis, startedAt:trial.started_at, endsAt:trial.ends_at, status,
   variants:[
    {arm:'A',headline:trial.control,share:100-trial.challenger_share,views:trial.views_a,enquiries:trial.enquiries_a,rate:trial.views_a ? trial.enquiries_a/trial.views_a : null},
    {arm:'B',headline:trial.challenger,share:trial.challenger_share,views:trial.views_b,enquiries:trial.enquiries_b,rate:trial.views_b ? trial.enquiries_b/trial.views_b : null},
   ],confidence,recommendation:status!=='expired'||!confidence ? null : confidence.low>0 ? 'B' : confidence.high<0 ? 'A' : null}
 })
}
