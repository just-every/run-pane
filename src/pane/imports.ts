import type { D1Database } from '../modules/import-kit/src/d1/types.ts'
import { planD1Import, createD1ImportJob, applyD1ImportBatches, undoD1Import, readD1ImportOriginals, readD1ImportJob } from '../modules/import-kit/src/d1/index.ts'
import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { moveInSource } from './import-source'
import { moveInContext, type ImportActor } from './import-authority'
import { migrationReport } from './import-report'
import { countPastEnquiries, removePastEnquiries, storePastEnquiries } from './import-enquiries'
import type { Site } from './model'
import { Buffer } from 'node:buffer'

async function sourceWithReceipt(db:D1Database,source:string,actor:string,retained=false) {
 const input=await moveInSource(source,actor,retained)
 const receipt=await db.prepare('SELECT origin,verified_at FROM pane_import_crawls WHERE hash=? AND actor=?').bind(sha256(input.reviewed),actor).first<{origin:string;verified_at:string}>()
 if(receipt){input.document.crawl={origin:receipt.origin,verifiedAt:receipt.verified_at};input.document.items=input.document.items.filter(item=>item.id!=='crawl-authority')}
 return input
}

/** SELECT-only dry run. The complete Base plan carries the reviewed fingerprint. */
export async function planMoveIn(db: D1Database, actor: ImportActor, source: string) {
  const context = await moveInContext(db, actor)
  const input = await sourceWithReceipt(db,source,actor.id)
  return {...await planD1Import(input.source, input.mapping, context), site: input.document.site, report: migrationReport(input.document,undefined,'preflight',undefined,input.document.enquiries&&await countPastEnquiries(db as any,input.document.enquiries,input.targetId,input.enquiries))}
}

export async function applyMoveIn(db: D1Database, actor: ImportActor, source: string, reviewedFingerprint: string) {
  const context = await moveInContext(db, actor)
  const input = await sourceWithReceipt(db,source,actor.id)
  const plan = await planD1Import(input.source, input.mapping, context)
  const reviewed = { ...context, reviewedFingerprint }
  const job = await createD1ImportJob(plan, reviewed)
  if (['undoing','undone','rolling_back','rolled_back'].includes(job.state)) throw new Error('This import was undone, so the same file cannot be applied again. Download a fresh export from the old site and review that.')
  const applied = await applyD1ImportBatches(job.id, reviewed)
  await storePastEnquiries(db as any, actor.id, input.enquiries, input.targetId)
  const row = await db.prepare('SELECT site FROM pane_revisions WHERE id=?').bind(input.targetId).first<{site:string}>()
  return {...applied, report: migrationReport(input.document,row ? JSON.parse(row.site) : null,applied.state==='undone'?'undone':'applied',input.targetId,await pastCounts(db,input))}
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
  const undone = await undoD1Import(job, context)
  const input = await retainedInput(db, job, context, actor)
  return input.document.enquiries ? {...undone, enquiries: await removePastEnquiries(db as any, input.targetId)} : undone
}
const pastCounts = async (db: D1Database, input: Awaited<ReturnType<typeof moveInSource>>) =>
  input.document.enquiries && countPastEnquiries(db as any, input.document.enquiries, input.targetId, input.enquiries)

async function retainedInput(db: D1Database, id: string, context: Awaited<ReturnType<typeof moveInContext>>, actor: ImportActor) {
  const originals = await readD1ImportOriginals(id, context)
  const original = originals.find(item => item.kind === 'artifact')
  if (!original || original.original.status !== 'retained') throw Error('Import source is unavailable after erasure.')
  return sourceWithReceipt(db, Buffer.from(original.original.base64, 'base64').toString('utf8'), actor.id, true)
}

/** Re-open the retained report without trusting a resubmitted source. Base's
 * reader checks current authority, job ownership, fingerprint and byte custody. */
export async function readMoveInReport(db:D1Database,actor:ImportActor,id:string) {
 const context=await moveInContext(db,actor)
 const job=await readD1ImportJob(id,context)
 const input=await retainedInput(db,id,context,actor)
 const row=await db.prepare('SELECT site FROM pane_revisions WHERE id=?').bind(input.targetId).first<{site:string}>()
 return {id, state:job.state, fingerprint:job.fingerprint, report:migrationReport(input.document,row?JSON.parse(row.site) as Site:null,job.state==='undone'?'undone':'applied',input.targetId,await pastCounts(db,input))}
}
