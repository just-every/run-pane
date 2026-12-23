import { localAt } from './schedule-time'

export type LocalWindow = {timeZone: string; begins: string; ends: string}

/** Counts are kept by UTC day and cannot be split later. Where the live site names
 * its own time zone, say which local times a window of those days covers. */
export async function localWindow(db: D1Database, {from, to}: {from: string; to: string}): Promise<LocalWindow | undefined> {
  const row = await db.prepare(`SELECT json_extract(r.site,'$.automations.timeZone') AS zone
    FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1`).first<{zone: string | null}>()
  if (!row?.zone || row.zone === 'UTC') return undefined
  return {timeZone: row.zone, begins: localAt(Date.parse(from), row.zone), ends: localAt(Date.parse(to) + 86400000, row.zone)}
}
