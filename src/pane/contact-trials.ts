import { isProtected } from './access'
import { DraftConflict, prepare, revision } from './content'
import { activeContactTrial, countContactView, trialStatus, type ContactAttribution, type ContactTrial } from './goal-data'
import type { Bindings } from '../auth.server'
import type { Revision, Site } from './model'
import { activePages, pageId, pagePath } from './pages'

const liveRevision = (db: D1Database) => db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()

export function trialContactPage(site: Site) {
 const pages = activePages(site)
 const page = pages.find(page => page.slug === 'contact') ?? pages.find(page => page.kind === 'contact')
 if (page && !isProtected(site,page) && !site.redirects?.some(redirect => redirect.from === pagePath(site,page.slug))) return page
}

export function contactWinnerPage(draft: Site, live: Site, trial: Pick<ContactTrial,'page_id'|'control'|'challenger'>) {
 const page = trialContactPage(live)
 if (!page || pageId(page) !== trial.page_id || page.title !== trial.control) return
 return activePages(draft).find(candidate => pageId(candidate) === trial.page_id && candidate.slug === page.slug && [trial.control,trial.challenger].includes(candidate.title))
}

const day = 86_400_000
const boundedText = (value: unknown, maximum: number) => {
 const text = typeof value === 'string' ? value.normalize('NFC').trim() : ''
 return text.length <= maximum && !/[\u0000-\u001f]/.test(text) ? text : ''
}

export async function approveContactTrial(db: D1Database, input: Record<string, unknown>) {
 const liveRow = await liveRevision(db)
 if (!liveRow || liveRow.id !== input.revision) throw Error('The published revision changed. Review the current Contact headline first.')
 const page = trialContactPage(revision(liveRow).site)
 if (!page) throw Error('Publish an unrestricted Contact page first.')
 const challenger = boundedText(input.challenger,120), hypothesis = boundedText(input.hypothesis,300)
 if (!challenger || challenger === page.title || !hypothesis) throw Error('Enter a different headline and a hypothesis.')
 const [share, duration] = [input.share,input.days].map(value => typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN)
 if (!Number.isInteger(share) || share < 1 || share > 99 || !Number.isInteger(duration) || duration < 1 || duration > 30) throw Error('Choose a challenger share of 1–99% and a duration of 1–30 days.')
 const now = Date.now(), id = crypto.randomUUID(), endsAt = now + duration * day
 const result = await db.prepare(`INSERT INTO pane_contact_trials(id,revision,page_id,control,challenger,hypothesis,challenger_share,started_at,ends_at)
  SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT live FROM pane_state WHERE id=1)=?
  AND NOT EXISTS(SELECT 1 FROM pane_contact_trials WHERE revision=? AND ends_at>? AND stopped_at IS NULL AND interrupted=0)`)
  .bind(id,liveRow.id,pageId(page),page.title,challenger,hypothesis,share,now,endsAt,liveRow.id,liveRow.id,now).run()
 if (!result.meta.changes) throw Error('A trial is already running or the published revision changed.')
 return {id,endsAt}
}

export async function stopContactTrial(db: D1Database, id: string) {
 const now = Date.now()
 const result = await db.prepare(`UPDATE pane_contact_trials SET stopped_at=?
  WHERE id=? AND started_at<=? AND ends_at>? AND stopped_at IS NULL AND interrupted=0`).bind(now,id,now,now).run()
 if (!result.meta.changes) throw Error('Choose a running Contact headline trial.')
 return {id,stoppedAt:now}
}

export async function prepareContactWinner(db: D1Database, actor: string, input: Record<string, unknown>) {
 const [trial, liveRow, latest] = await Promise.all([
  db.prepare('SELECT * FROM pane_contact_trials WHERE id=?').bind(String(input.id??'')).first<ContactTrial>(),
  liveRevision(db),
  db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first(),
 ])
 if (!trial || (input.arm !== 'A' && input.arm !== 'B') || trialStatus(trial,Date.now()) === 'running') throw Error('Choose a headline from a finished trial.')
 if (!latest || latest.id !== input.base) throw new DraftConflict(latest ? revision(latest) : null)
 const draft = revision(latest)
 const candidate = liveRow && contactWinnerPage(draft.site,revision(liveRow).site,trial)
 const headline = input.arm === 'A' ? trial.control : trial.challenger
 if (!candidate) throw Error('The Contact page or headline changed. Review it in the editor before publishing a headline.')
 if (candidate.title === headline) return {draft,slug:candidate.slug}
 const prepared = await prepare(db,actor,{...draft.site,pages:draft.site.pages.map(item=>item===candidate?{...item,title:headline}:item)},draft.id)
 return {draft:prepared,slug:candidate.slug}
}

export type ContactTrialView = { headline: string; receipt: string; token: string }
const encoder = new TextEncoder()
const proofKey = (secret: string) => crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
const proofMessage = (trial: string, arm: string, receipt: string) => encoder.encode(`pane-contact-trial-v1:${trial}:${arm}:${receipt}`)

/** Faults in optional measurement must leave the durable Contact door available. */
async function measureContact<T>(env: Bindings, operation: () => Promise<T>): Promise<T | undefined> {
 try { return await operation() } catch (error) { if (!env.PANE_LIVE) throw error }
}

export function assignContactView(env: Bindings, revision: Pick<Revision,'id'|'site'>, slug: string) {
 if (trialContactPage(revision.site)?.slug !== slug) return
 return measureContact(env,async () => {
  const trial = await activeContactTrial(env.DB,revision.id,Date.now())
  if (!trial) return
  const roll = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * 100
  const arm = roll < trial.challenger_share ? 'B' : 'A', receipt = crypto.randomUUID()
  const proof = await crypto.subtle.sign('HMAC',await proofKey(env.SESSION_SECRET),proofMessage(trial.id,arm,receipt))
  if (!await countContactView(env.DB,{trial:trial.id,arm},Date.now())) return
  return {headline:arm === 'A' ? trial.control : trial.challenger,receipt,token:`${trial.id}.${arm}.${btoa(String.fromCharCode(...new Uint8Array(proof)))}`}
 })
}

export async function readContactView(env: Bindings, revision: Pick<Revision,'id'|'site'>, slug: string, receipt: string, token: FormDataEntryValue | null, now: number): Promise<{attribution: ContactAttribution; view: ContactTrialView} | undefined> {
 if (typeof token !== 'string' || !/^[a-f0-9-]{36}$/.test(receipt) || trialContactPage(revision.site)?.slug !== slug) return
 const proof = /^([a-f0-9-]{36})\.([AB])\.([A-Za-z0-9+/]{43}=)$/.exec(token)
 if (!proof) return
 const [,id,variant,signature] = proof, arm = variant === 'A' ? 'A' : 'B'
 if (!await crypto.subtle.verify('HMAC',await proofKey(env.SESSION_SECRET),Uint8Array.from(atob(signature),character=>character.charCodeAt(0)),proofMessage(id,arm,receipt))) return
 return measureContact(env,async () => {
  const trial = await activeContactTrial(env.DB,revision.id,now)
  if (trial?.id === id) return {attribution:{trial:id,arm},view:{headline:arm === 'A' ? trial.control : trial.challenger,receipt,token}}
 })
}
