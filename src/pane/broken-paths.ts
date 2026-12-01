import type { Site } from './model'
import { activePages, pageId, pagePath } from './pages'

export type BrokenPath = { path: string; count: number }
export type BrokenPathFinding = BrokenPath & { destination?: string; status?: string }
export type BrokenPathReport = { day: string; today: string; findings: BrokenPathFinding[]; hasMore: boolean }

export const utcDay = () => new Date().toISOString().slice(0, 10)

export function isUtcDay(day: string): boolean {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
 const time = Date.parse(day)
 return Number.isFinite(time) && new Date(time).toISOString().startsWith(day)
}

export async function recordBrokenPath(db: D1Database, path: string): Promise<void> {
 await db.prepare(`INSERT INTO pane_broken_paths(day,path,count) VALUES(?,?,1)
  ON CONFLICT(day,path) DO UPDATE SET count=count+1`).bind(utcDay(), path).run()
}

export function recoveryStatus(path: string, draft: Site, live?: Site): string | undefined {
 if (live?.redirects?.some(redirect => redirect.from === path)) return 'Redirect is live.'
 if (draft.redirects?.some(redirect => redirect.from === path)) return 'Redirect is in the draft.'
 const slug = decodeURIComponent(path.slice('/site/'.length))
 if (live && activePages(live).some(page => page.slug === slug)) return 'Page is live.'
 if (activePages(draft).some(page => page.slug === slug)) return 'Page is in the draft.'
}

export async function brokenPathReport(db: D1Database, day: string, today: string, draft: Site, live?: Site): Promise<BrokenPathReport> {
 const limit = 50
 const { results } = await db.prepare('SELECT path,count FROM pane_broken_paths WHERE day=? ORDER BY count DESC,path LIMIT ?')
  .bind(day, limit + 1).all<BrokenPath>()
 const findings: BrokenPathFinding[] = results.slice(0, limit).map(row => ({...row, status: recoveryStatus(row.path, draft, live)}))
 const open = findings.filter(finding => !finding.status)
 if (open.length) {
  const slugs = [...new Set(open.map(finding => decodeURIComponent(finding.path.slice('/site/'.length))))]
  // A day-level count cannot distinguish pages that shared a URL before that day ended.
  const nextDay = new Date(Date.parse(day) + 86_400_000).toISOString()
  const { results: history } = await db.prepare(`SELECT slug,min(id) AS id FROM (
    SELECT json_extract(page.value,'$.slug') AS slug,
           coalesce(json_extract(page.value,'$.id'),json_extract(page.value,'$.slug')) AS id
    FROM pane_approvals a JOIN pane_revisions r ON r.id=a.revision
    JOIN json_each(r.site,'$.pages') page
    WHERE a.created_at<?
      AND coalesce(json_extract(page.value,'$.deleted'),0)=0
      AND json_extract(page.value,'$.slug') IN (SELECT value FROM json_each(?))
  ) GROUP BY slug HAVING count(DISTINCT id)=1`).bind(nextDay, JSON.stringify(slugs)).all<{ slug: string; id: string }>()
  const identities = new Map(history.map(page => [page.slug, page.id]))
  const destinations = new Map(activePages(draft).filter(page => page.slug !== draft.notFound)
   .map(page => [pageId(page), pagePath(draft, page.slug)]))
  for (const finding of open) {
   const id = identities.get(decodeURIComponent(finding.path.slice('/site/'.length)))
   if (id) finding.destination = destinations.get(id)
  }
 }
 return {day, today, findings, hasMore: results.length > limit}
}
