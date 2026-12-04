import { ToolRefusal, type ToolDefinition } from '../modules/agent-door/index.ts'
import { capabilities } from './roles'
import { listDraftPages } from './page-inventory'
import { pageId } from './pages'

const readOnly: Pick<ToolDefinition, 'readOnly' | 'classes' | 'inputSchema' | 'classify'> = {
  readOnly: true,
  classes: ['standard'],
  inputSchema: { type: 'object', additionalProperties: false },
  async classify(_args, { db, person }) {
    if (person.role !== 'owner' || !(await capabilities(db, person)).includes('pages:read')) throw new ToolRefusal('native_access_denied')
    return [{ class: 'standard', facts: { measure: 1 } }]
  },
}
const revision = { type: ['string', 'null'] }
const status: ToolDefinition = {
  name: 'pane.sites.status',
  title: 'Read site status',
  description: 'Read the draft and live revision identifiers and whether they differ.',
  scope: 'status:read',
  clauses: ['PUBLISH-001', 'SURFACE-001'],
  ...readOnly,
  outputSchema: {
    type: 'object', additionalProperties: false, required: ['draft', 'live', 'unpublishedChanges'],
    properties: { draft: revision, live: revision, unpublishedChanges: { type: 'boolean' } },
  },
  async run(_args, { db }) {
    const row = await db.prepare(`SELECT
      (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1) AS draft,
      (SELECT live FROM pane_state WHERE id=1) AS live`).first<{ draft: string | null; live: string | null }>()
    if (!row) throw new Error('Site status query returned no row')
    const { draft, live } = row
    return { result: { draft, live, unpublishedChanges: draft !== live } }
  },
}
const pages: ToolDefinition = {
  name: 'pane.pages.list',
  title: 'List draft pages',
  description: 'List active pages in the latest workspace revision.',
  scope: 'pages:read',
  clauses: ['PAGE-002', 'SURFACE-001'],
  ...readOnly,
  untrusted: true,
  outputSchema: {
    type: 'object', additionalProperties: false, required: ['revision', 'pages'],
    properties: {
      revision,
      pages: { type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['id', 'slug', 'title'],
        properties: { id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' } },
      } },
    },
  },
  async run(_args, { db }) {
    const draft = await listDraftPages(db)
    return { result: {
      revision: draft.revision,
      pages: draft.pages.map(page => ({ id: pageId(page), slug: page.slug, title: page.title })),
    } }
  },
}
export const paneAgentTools = [pages, status]
