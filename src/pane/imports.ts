import type { D1Database } from '../modules/import-kit/src/d1/types.ts'
import { planD1Import, createD1ImportJob, applyD1ImportBatches, undoD1Import, readD1ImportOriginals, readD1ImportJob } from '../modules/import-kit/src/d1/index.ts'
import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { importTarget, moveInSource } from './import-source'
import { wordpressBundle } from './import-wordpress-source'
import { inquiriesBundle } from './import-inquiries-csv'
import { moveInContext, type ImportActor } from './import-authority'
import { migrationReport } from './import-report'
import { countPastEnquiries, removePastEnquiries, storePastEnquiries } from './import-enquiries'
import { followUpDue } from './followups'
import { latestContent } from './posts'
import { replacedBy } from './import-replaces'
import { keepOwn, withoutOwn } from './import-keeps'
import { Buffer } from 'node:buffer'

async function sourceWithReceipt(db:D1Database,source:string,actor:string,retained=false,openSince?:unknown) {
 // A repeated import compares with the draft it made, not with what the owner changed since.
 const input=await moveInSource(source,actor,retained,async(site,targetId)=>{
  const row=await db.prepare('SELECT site FROM pane_revisions ORDER BY id=? DESC,created_at DESC,id DESC LIMIT 1').bind(targetId).first<{site:string}>()
  return row?keepOwn(JSON.parse(row.site),site):site
 },openSince)
 const receipt=await db.prepare('SELECT origin,verified_at FROM pane_import_crawls WHERE hash=? AND actor=?').bind(sha256(input.reviewed),actor).first<{origin:string;verified_at:string}>()
 if(receipt){input.document.crawl={origin:receipt.origin,verifiedAt:receipt.verified_at};input.document.items=input.document.items.filter(item=>item.id!=='crawl-authority')}
 return input
}

/** SELECT-only dry run. The complete Base plan carries the reviewed fingerprint. */
export async function planMoveIn(db: D1Database, actor: ImportActor, source: string, openSince?: unknown) {
  const context = await moveInContext(db, actor)
  const input = await sourceWithReceipt(db,source,actor.id,false,openSince)
  const report = migrationReport(input.document,undefined,'preflight',undefined,input.document.enquiries&&await countPastEnquiries(db as any,input.document.enquiries,input.targetId,input.enquiries))
  const current = input.document.site && await latestContent(db as any)
  const replaces = current && current.id !== input.targetId ? replacedBy(current.site, input.document.site!) : undefined
  if (replaces) report.summary = {replaces, ...report.summary}
  return {...await planD1Import(input.source, input.mapping, context), site: input.document.site, report}
}

export async function applyMoveIn(db: D1Database, actor: ImportActor, source: string, reviewedFingerprint: string, openSince?: unknown) {
  const context = await moveInContext(db, actor)
  const input = await sourceWithReceipt(db,source,actor.id,false,openSince)
  const plan = await planD1Import(input.source, input.mapping, context)
  const reviewed = { ...context, reviewedFingerprint }
  const job = await createD1ImportJob(plan, reviewed)
  if (['undoing','undone','rolling_back','rolled_back'].includes(job.state)) throw new Error('This import was undone, so the same file cannot be applied again. Download a fresh export from the old site and review that.')
  const applied = await applyD1ImportBatches(job.id, reviewed)
  const live = await db.prepare('SELECT r.site FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first<{site:string}>()
  await storePastEnquiries(db as any, actor.id, input.enquiries, input.targetId, followUpDue(live && JSON.parse(live.site), Date.now()))
  const row = await db.prepare('SELECT site FROM pane_revisions WHERE id=?').bind(input.targetId).first<{site:string}>()
  return {...applied, report: migrationReport(input.document,row ? withoutOwn(JSON.parse(row.site),input.document.site) : null,applied.state==='undone'?'undone':'applied',input.targetId,await pastCounts(db,input))}
}

export async function undoMoveIn(db: D1Database, actor: ImportActor, job: string) {
  const context = await moveInContext(db, actor)
  await readD1ImportJob(job, context)
  const published = await db.prepare(`SELECT 1 FROM ik_provenance p JOIN pane_state s ON s.live=p.target_id
    WHERE p.job_id=? AND p.destination=? AND p.target_kind='site-revision' AND p.reversed=0`)
    .bind(job, context.destination).first()
  if (published) throw new Error('This imported revision is published. Publish another revision before undoing this import.')
  const newer = await db.prepare(`SELECT 1 FROM ik_provenance p
    WHERE p.job_id=? AND p.destination=? AND p.target_kind='site-revision' AND p.reversed=0
    AND p.target_id<>(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)`)
    .bind(job, context.destination).first()
  if (newer) throw new Error('A newer draft was saved after this import. Keep those edits; this import cannot be undone.')
  // A later release may read the same export differently, or not at all. Undo needs only its bytes.
  const source = await retainedSource(job, context)
  const undone = await undoD1Import(job, context)
  const past = (wordpressBundle(source) ?? inquiriesBundle(source))?.enquiries
  return past ? {...undone, enquiries: await removePastEnquiries(db as any, importTarget(source, actor.id).targetId, !!past.openSince)} : undone
}
const pastCounts = async (db: D1Database, input: Awaited<ReturnType<typeof moveInSource>>) =>
  input.document.enquiries && countPastEnquiries(db as any, input.document.enquiries, input.targetId, input.enquiries)

async function retainedSource(id: string, context: Awaited<ReturnType<typeof moveInContext>>) {
  const originals = await readD1ImportOriginals(id, context)
  const original = originals.find(item => item.kind === 'artifact')
  if (!original || original.original.status !== 'retained') throw Error('Import source is unavailable after erasure.')
  return Buffer.from(original.original.base64, 'base64').toString('utf8')
}

/** Re-open the retained report without trusting a resubmitted source. Base's
 * reader checks current authority, job ownership, fingerprint and byte custody. */
export async function readMoveInReport(db:D1Database,actor:ImportActor,id:string) {
 const context=await moveInContext(db,actor)
 const job=await readD1ImportJob(id,context)
 const input=await sourceWithReceipt(db,await retainedSource(id,context),actor.id,true)
 const row=await db.prepare('SELECT site FROM pane_revisions WHERE id=?').bind(input.targetId).first<{site:string}>()
 return {id, state:job.state, fingerprint:job.fingerprint, report:migrationReport(input.document,row?withoutOwn(JSON.parse(row.site),input.document.site):null,job.state==='undone'?'undone':'applied',input.targetId,await pastCounts(db,input))}
}
