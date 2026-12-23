import type { Bindings } from '../auth.server'
import { revision } from './content'
import type { FormRejection } from './form-protection'
import type { Site } from './model'
import { liveStore } from './outage'
import { editable } from './publisher-content'
import { clock, stoppedJob } from './schedules'

/** Whether visitors can send a message. `pages` are the slugs of live pages with a form, null when Pane could not read them. */
export type FormStatus = { state: 'closed' | 'open' | 'unknown' | 'none'; pages: string[] | null; reason: string; next: string | null; who: string | null }

// An older message says too little about today.
const recentDays = 30

const formPages = (site: Site) => site.pages.filter(page => editable(site, page) &&
 (page.formId ? site.forms?.some(form => form.id === page.formId) : page.kind === 'contact' || page.slug === 'contact')).map(page => page.slug)

/** The last message a visitor really sent here. Imported ones and rescued
 * refusals never passed the spam check of this website. */
async function lastMessage(db: D1Database, since: string) {
 // The activity log is long and has no index on these, so the rescued ones are read once, not per message.
 const row = await db.prepare(`SELECT created_at AS at FROM pane_messages m WHERE created_at>=? AND json_extract(submission,'$.imported') IS NULL
  AND 'rejection:'||m.id NOT IN (SELECT subject FROM pane_activity WHERE action='spam.rescue' AND subject IS NOT NULL)
  ORDER BY created_at DESC LIMIT 1`).bind(since).first<{ at: string }>()
 return row?.at ?? null
}

/** The last time a message was refused because the spam check gave no answer. */
async function lastOutage(env: Bindings) {
 if (!env.PANE_LIVE) return (await env.DB.prepare("SELECT MAX(created_at) AS at FROM pane_form_rejections WHERE reason='unavailable'").first<{ at: string | null }>())?.at ?? null
 const { formRejections } = await (await liveStore(env).fetch('https://pane.internal/review')).json() as { formRejections: FormRejection[] }
 return formRejections.find(row => row.reason === 'unavailable')?.created_at ?? null
}

/** For whoever decides whether a version goes live. Nothing when it has no form or its forms work. */
export function formWarning({ state, pages, reason, next, who }: FormStatus): string {
 if (!pages?.length || state !== 'closed' && state !== 'unknown') return ''
 return [state === 'closed' ? 'The forms are closed: visitors cannot send a message once this is live.' : 'It is not known whether visitors can send a message once this is live.',
  reason, ...(next ? ['What to do: ' + next] : []), ...(who ? ['Who: ' + who] : [])].join(' ')
}

/** Only what this installation knows: a missing key closes every form, and only
 * a message that came in shows that they work. `version` asks for the forms of a version that is not live yet. */
export async function formStatus(env: Bindings, now = Date.now(), version?: Site): Promise<FormStatus> {
 const missing = (['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET'] as const).filter(name => !env[name]), asked = version && formPages(version)
 // This answer travels with others, such as a publication that already happened. A failed read must not hide them.
 const known = await (async () => {
  const row = asked ? null : await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
  const pages = asked ?? (row ? formPages(revision(row).site) : [])
  if (missing.length || !pages.length) return { pages, message: null, outage: null, stopped: null }
  const [message, outage, lastTick] = await Promise.all([lastMessage(env.DB, new Date(now - recentDays * 86_400_000).toISOString()), lastOutage(env), clock(env.DB)])
  return { pages, message, outage, stopped: stoppedJob(lastTick, now) }
 })().catch(() => null)
 const pages = known?.pages ?? asked ?? null
 if (missing.length) return {
  state: 'closed', pages,
  reason: `The website’s spam check is not set up, so every form refuses every message. Missing on the Worker: ${missing.join(' and ')}.`,
  next: 'Run rer deploy, which makes the Cloudflare Turnstile widget and sets both. Its last lines name anything it still needs. Then send one message from the live page and look for it in Inquiries. Until then, put a phone number or an email address on the page.',
  who: 'The person who runs this website’s hosting. No Pane tool or screen can do it.',
 }
 if (!known) return { state: 'unknown', pages, reason: 'Pane could not read whether messages come in.', next: 'Ask again in a few minutes.', who: null }
 if (!known.pages.length) return { state: 'none', pages, reason: 'No public page has a form.', next: null, who: null }
 const { message, outage, stopped } = known
 if (stopped) return { state: 'unknown', pages, ...stopped }
 if (message && !(outage && outage > message)) return { state: 'open', pages, reason: `A visitor’s message came in on ${message.slice(0, 10)} (UTC).`, next: null, who: null }
 return {
  state: 'unknown', pages,
  reason: outage && (!message || outage > message) ? `The spam check gave no answer on ${outage.slice(0, 10)} (UTC), so a message was refused. None has come in since.`
   : `The spam check has its keys, but no message has come in during the last ${recentDays} days to show that it works.`,
  next: 'Send one message from the live page in a browser and look for it in Inquiries. It arrives within a minute or two.',
  who: 'A person with a browser. The spam check may ask them to tick a box.',
 }
}
