// Pane's first-run hook: the company an installing agent described to `rer setup`
// (src/first-run.json "content", written from the answers file's "company") becomes
// the website's first published version: Home, About, Services, Hours and location,
// Contact with its form, and (when bookingUrl is given) Booking at /site/booking
// with clickable safe http(s) links and a Book navigation link.
// @runeditrun/rer/modules/first-run runs it once per content before the Worker
// serves. It publishes only while nothing has ever been published, recorded as
// the installer's version; the owner edits, republishes or rolls back from
// Versions as with any other. With "draft": true in "company" it publishes
// nothing and keeps the same pages as a private draft.
import type { Bindings } from '../auth.server'
import { approvalStatements, draftRevision, revisionStatement } from './content'
import { buildFirstSite, type FirstRunContent } from './first-run-site.mjs'
import { withReplySentences } from './reply-sentence'
import { supportedCurrencies, supportedLocales, usDefaults } from './locale'

export function firstSite(content: FirstRunContent) {
  return buildFirstSite(content, {
    supportedLocales,
    supportedCurrencies,
    defaultLocale: usDefaults.locale,
    defaultCurrency: usDefaults.currency,
  })
}

export async function applyFirstRun(env: Bindings, given: Record<string, unknown>) {
  const db = env.DB
  // Publish only while nothing was ever published or prepared: the owner's work always wins.
  if (await db.prepare('SELECT 1 FROM pane_revisions LIMIT 1').first()) return
  const at = new Date().toISOString(), revision = await draftRevision(crypto.randomUUID(), 'installer', withReplySentences(firstSite(given as FirstRunContent)), at)
  // The owner asked to see it first: it stays a private draft, and /site says that the website is getting ready.
  const asDraft = given.draft !== undefined && given.draft !== false
  await db.batch([revisionStatement(db, revision), ...asDraft ? [] : approvalStatements(db, { id: crypto.randomUUID(), action: 'publish', revision: revision.id, actor: 'installer', created_at: at })])
}
