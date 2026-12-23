import { createHash } from 'node:crypto'
import type { GoalRow } from './goal-data'
import type { Goal } from './goals'
import { isUtcDay } from './outcomes'
import { localWindow } from './local-window'

type PublishedGoal = Omit<Goal, 'target'>
type Bucket = GoalRow & { total: number; allVisits: number; allConversions: number }

const live = 'FROM pane_state s JOIN pane_revisions r ON s.live=r.id WHERE s.id=1'
const goals = `SELECT json_extract(g.value,'$.id') AS id, json_extract(g.value,'$.name') AS name,
  json_extract(g.value,'$.type') AS type, json_extract(g.value,'$.page') AS page
  FROM pane_state s JOIN pane_revisions r ON s.live=r.id, json_each(r.site,'$.goals') g WHERE s.id=1`

function describe({id, name, type, page}: PublishedGoal) {
  return {id, name, type, ...(page ? {page} : {})}
}

export async function campaignReport(db: D1Database, query: URLSearchParams) {
  const view = query.get('view')
  if (view !== 'goals' && view !== 'campaigns') throw Error('Use view=goals or view=campaigns.')
  const allowed = ['view', 'cursor', 'limit']
  if (view === 'campaigns') allowed.push('revision', 'goal', 'from', 'to')
  for (const key of query.keys()) {
    if (!allowed.includes(key) || query.getAll(key).length !== 1) throw Error('Unexpected or repeated analytics option.')
  }
  const size = query.get('limit') ?? '50', cursor = query.get('cursor')
  if (!/^(?:[1-9]\d?|100)$/.test(size)) throw Error('Choose a limit from 1 to 100.')
  if (cursor !== null && !/^[1-9]\d{0,14}\.[a-f0-9]{64}$/.test(cursor)) throw Error('Invalid analytics cursor.')
  const limit = Number(size), offset = cursor ? Number(cursor.split('.')[0]) : 0
  // Counts only increase. An intervening event invalidates the entire traversal,
  // including when it reorders labels without adding a new one.
  function pagination(revision: string | null, total: number, selection?: object) {
    const at = (position: number) => position + '.' + createHash('sha256')
      .update(JSON.stringify([view, revision, selection, limit, total, position])).digest('hex')
    if (cursor && (offset >= total || cursor !== at(offset))) throw Error('Selection or counts changed. Restart without a cursor.')
    return {view, revision, total, limit, cursor, next: offset + limit < total ? at(offset + limit) : null}
  }

  if (view === 'goals') {
    const [info, list] = await db.batch([
      db.prepare(`SELECT r.id, json_array_length(r.site,'$.goals') AS total ${live}`),
      db.prepare(`${goals} ORDER BY g.key LIMIT ? OFFSET ?`).bind(limit, offset),
    ])
    const current = info.results[0] as {id: string; total: number} | undefined
    return {...pagination(current?.id ?? null, current?.total ?? 0), goals: (list.results as PublishedGoal[]).map(describe)}
  }

  const revision = query.get('revision'), id = query.get('goal')
  const from = query.get('from'), to = query.get('to')
  if (!revision || !id || !from || !to || !isUtcDay(from) || !isUtcDay(to) || from > to) {
    throw Error('Supply a published revision, goal ID and ordered inclusive UTC dates from and to (YYYY-MM-DD).')
  }
  const selected = await db.prepare(`${goals} AND r.id=? AND json_extract(g.value,'$.id')=?`)
    .bind(revision, id).first<PublishedGoal>()
  if (!selected) throw Error('Check the published revision and goal ID with view=goals.')
  const goal = describe(selected), window = {from, to, timeZone: 'UTC'}
  const scope = 'day BETWEEN ?1 AND ?2' + (goal.page ? ' AND path=?4' : '')
  // Independent pools preserve visit-only and conversion-only labels, including ''.
  // Recheck the immutable definition's publication in the same snapshot as the counts.
  const [check, page] = await db.batch<{id: string} | Bucket>([
    db.prepare(`SELECT r.id ${live}`),
    db.prepare(`WITH pools AS (
        SELECT campaign AS label, count AS visits, 0 AS conversions FROM pane_visits WHERE ${scope}
        UNION ALL
        SELECT campaign, 0, count FROM pane_goals WHERE ${scope} AND goal=?3
      ), grouped AS (
        SELECT label, SUM(visits) AS visits, SUM(conversions) AS conversions FROM pools GROUP BY label
      )
      SELECT *, COUNT(*) OVER () AS total, SUM(visits) OVER () AS allVisits,
        SUM(conversions) OVER () AS allConversions FROM grouped
      ORDER BY conversions DESC, visits DESC, label LIMIT ? OFFSET ?`)
      .bind(from, to, id, ...(goal.page ? [goal.page] : []), limit, offset),
  ])
  if ((check.results[0] as {id: string} | undefined)?.id !== revision) throw Error('Publication changed. Read view=goals again.')
  const rows = page.results as Bucket[]
  const {total = 0, allVisits: visits = 0, allConversions: conversions = 0} = rows[0] ?? {}
  const local = await localWindow(db, window)
  return {...pagination(revision, total, {goal, window, visits, conversions}), goal, window, ...(local ? {localWindow: local} : {}),
    visits, conversions, rate: visits ? conversions / visits : null,
    byCampaign: rows.map(({label, visits, conversions}) => ({label, visits, conversions}))}
}
