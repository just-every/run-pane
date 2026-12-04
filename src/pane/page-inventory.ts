import { revision } from './content'
import { activePages } from './pages'

export async function listDraftPages(db: D1Database) {
  const row = await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
  return { revision: row?.id ?? null, pages: row ? activePages(revision(row).site) : [] }
}
