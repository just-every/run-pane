import { isIP } from 'node:net'
import type { Bindings } from '../auth.server'
import type { Site } from './model'
import { requirePublicAddresses } from './import-crawl'
import type { Submission } from './submission-export'

export type WebhookStatus = 'pending' | 'retrying' | 'delivered' | 'failed'
type Mapping = { source: string; target: string }[]
export type WebhookSettings = { form_id: string; version: string; host: string; mapping: Mapping }
type Destination = { endpoint: string; secret: string }
type SavedWebhook = Omit<WebhookSettings, 'mapping'> & { mapping: string; credentials: string }
type ClaimedEnquiry = { id: string; form_id: string; submission: string; created_at: string; webhook_version: string; webhook_attempts: number }
const encoder = new TextEncoder()
const retryDelays = [60_000, 300_000]
const maxAttempts = retryDelays.length + 1
const claimLease = 60_000

export const nativeContactId = 'native:contact'
export const nativeContactKeys = ['name', 'email', 'message']
const privateFields = ['file', 'consent', 'email-consent', 'sms-consent']
export const leadField = (field: { type: string }) => !privateFields.includes(field.type)

function publicEndpoint(value: string, origin: string) {
 const url = URL.canParse(value) ? new URL(value) : null
 if (!url || value.length > 2048 || url.protocol !== 'https:' || url.username || url.password || url.hash || url.port ||
     isIP(url.hostname.replace(/^\[|\]$/g, '')) || !url.hostname.includes('.') || url.hostname.endsWith('.') ||
     /\.(?:localhost|local|internal|test|invalid|example)$/.test(url.hostname) || url.hostname === new URL(origin).hostname) {
  throw Error('Enter a public HTTPS webhook URL, without a port, sign-in details or fragment.')
 }
 return url
}

function fieldMapping(value: unknown, sources: readonly string[]): Mapping {
 if (typeof value !== 'string' || value.length > 5000) throw Error('Enter a webhook field mapping.')
 const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
 if (!lines.length || lines.length > sources.length) throw Error('Map between one and all eligible form fields.')
 const mapping = lines.map(line => {
  const [source, target, extra] = line.split('=').map(part => part.trim())
  if (!sources.includes(source) || extra !== undefined || !/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(target ?? '')) {
   throw Error('Map each eligible field as field_key = output_key. Output keys start with a letter.')
  }
  return { source, target }
 })
 if (new Set(mapping.map(row => row.source)).size !== mapping.length || new Set(mapping.map(row => row.target)).size !== mapping.length) {
  throw Error('Use each form field and output key only once.')
 }
 return mapping
}

async function encryptionKey(secret: string) {
 if (!/^[a-f0-9]{64}$/.test(secret)) throw Error('Webhook credential storage is unavailable.')
 const digest = await crypto.subtle.digest('SHA-256', encoder.encode('pane-lead-webhooks-v1\0' + secret))
 return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function sealDestination(env: Bindings, version: string, destination: Destination) {
 const iv = crypto.getRandomValues(new Uint8Array(12))
 const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(version) },
  await encryptionKey(env.INSTALLATION_KEY), encoder.encode(JSON.stringify(destination)))
 return btoa(String.fromCharCode(...iv, ...new Uint8Array(data)))
}

async function openDestination(env: Bindings, row: SavedWebhook): Promise<Destination> {
 const encrypted = Uint8Array.from(atob(row.credentials), char => char.charCodeAt(0))
 for (const secret of [env.INSTALLATION_KEY, env.INSTALLATION_KEY_PREVIOUS]) {
  if (!secret) continue
  try {
   const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: encrypted.slice(0, 12), additionalData: encoder.encode(row.version) },
    await encryptionKey(secret), encrypted.slice(12))
   return JSON.parse(new TextDecoder().decode(data))
  } catch { /* A retained previous installation key may open the destination. */ }
 }
 throw Error('Webhook credentials are unavailable. Re-enter the URL and signing secret.')
}

export async function webhookSettings(db: D1Database): Promise<WebhookSettings[]> {
 const rows = await db.prepare('SELECT form_id,version,host,mapping FROM pane_form_webhooks')
  .all<Omit<SavedWebhook, 'credentials'>>()
 return rows.results.map(row => ({ ...row, mapping: JSON.parse(row.mapping) }))
}

export function webhookFormIds(site: Site) {
 const pages = site.pages.filter(page => !page.deleted)
 const ids = new Set(pages.flatMap(page => page.formId ? [page.formId] : []))
 if (pages.some(page => !page.formId && (page.slug === 'contact' || page.kind === 'contact'))) ids.add(nativeContactId)
 return ids
}

export async function saveLeadWebhook(env: Bindings, actor: { id: string; version: number }, input: Record<string, unknown>, draft?: Site, live?: Site) {
 const formId = String(input.formId ?? '')
 const current = await env.DB.prepare('SELECT * FROM pane_form_webhooks WHERE form_id=?').bind(formId).first<SavedWebhook>()
 if (String(input.webhookVersion ?? '') !== (current?.version ?? '')) throw Error('Webhook settings changed. Reload the Sites page.')
 const owner = "EXISTS (SELECT 1 FROM oa_operators WHERE id=? AND version=? AND role='owner' AND status='active')"
 if (input.webhookAction === 'disable') {
  if (!current) return
  const retire = env.DB.prepare(`UPDATE pane_form_webhook_history SET retired_at=?
   WHERE version=? AND retired_at IS NULL AND ${owner}`)
   .bind(Date.now(), current.version, actor.id, actor.version)
  const disconnect = env.DB.prepare(`DELETE FROM pane_form_webhooks WHERE form_id=? AND version=? AND ${owner}`)
   .bind(formId, current.version, actor.id, actor.version)
  const [, removed] = await env.DB.batch([retire, disconnect])
  if (!removed.meta.changes) throw Error('Webhook settings or owner access changed. Reload the Sites page.')
  return
 }
 const form = live?.forms?.find(form => form.id === formId) ?? draft?.forms?.find(form => form.id === formId)
 if (!form && formId !== nativeContactId) throw Error('Choose an existing form.')
 const mapping = JSON.stringify(fieldMapping(input.webhookMapping, form ? form.fields.filter(leadField).map(field => field.key) : nativeContactKeys))
 const endpointInput = typeof input.webhookEndpoint === 'string' ? input.webhookEndpoint.trim() : ''
 const secretInput = typeof input.webhookSecret === 'string' ? input.webhookSecret : ''
 const retained = current && (!endpointInput || !secretInput) ? await openDestination(env, current) : null
 const endpoint = publicEndpoint(endpointInput || retained?.endpoint || '', env.AUTH_ORIGIN)
 const secret = secretInput || (endpoint.href === retained?.endpoint ? retained.secret : '')
 if (!/^[\x21-\x7e]{32,256}$/.test(secret)) throw Error('Enter a signing secret of 32 to 256 printable characters with no spaces. Re-enter it when changing the URL.')
 if (current && retained?.endpoint === endpoint.href && retained.secret === secret && current.mapping === mapping) return
 const version = crypto.randomUUID()
 const credentials = await sealDestination(env, version, { endpoint: endpoint.href, secret })
 const saved = await env.DB.prepare(`INSERT INTO pane_form_webhooks(form_id,version,host,credentials,mapping,enabled_at)
  SELECT ?,?,?,?,?,? WHERE ${owner} AND COALESCE((SELECT version FROM pane_form_webhooks WHERE form_id=?),'')=?
  ON CONFLICT(form_id) DO UPDATE SET version=excluded.version,host=excluded.host,credentials=excluded.credentials,
   mapping=excluded.mapping,enabled_at=excluded.enabled_at`)
  .bind(formId, version, endpoint.hostname, credentials, mapping, Date.now(), actor.id, actor.version, formId, current?.version ?? '').run()
 if (!saved.meta.changes) throw Error('Webhook settings or owner access changed. Reload the Sites page.')
}

async function sendLead(env: Bindings, enquiry: ClaimedEnquiry, now: number, claimUntil: number): Promise<WebhookStatus> {
 const config = await env.DB.prepare('SELECT * FROM pane_form_webhooks WHERE version=? AND form_id=?')
  .bind(enquiry.webhook_version, enquiry.form_id).first<SavedWebhook>()
 if (!config || env.RER_DEMO === '1') return 'failed'
 try {
  const { endpoint, secret } = await openDestination(env, config)
  const url = publicEndpoint(endpoint, env.AUTH_ORIGIN)
  const submission = JSON.parse(enquiry.submission) as Submission
  const answers = new Map(submission.fields.filter(leadField).map(field => [field.key, field.value]))
  const mapping = JSON.parse(config.mapping) as Mapping
  // A later publication can remove or change a field. Use only the received, eligible answers.
  const fields = Object.fromEntries(mapping.filter(row => answers.has(row.source)).map(row => [row.target, answers.get(row.source)!]))
  if (!Object.keys(fields).length) return 'failed'
  const body = JSON.stringify({ id: enquiry.id, formId: submission.formId, submittedAt: enquiry.created_at, fields })
  const timestamp = String(Math.floor(now / 1000))
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(timestamp + '.' + body)))
  const signature = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  await requirePublicAddresses(url.hostname)
  // A deleted enquiry, replaced destination or superseded claim cannot start a request after DNS.
  const eligible = await env.DB.prepare(`SELECT 1 FROM pane_messages m JOIN pane_form_webhooks w ON w.version=m.webhook_version
   WHERE m.id=? AND m.webhook_version=? AND m.webhook_attempts=? AND m.webhook_due_at=?`)
   .bind(enquiry.id, enquiry.webhook_version, enquiry.webhook_attempts, claimUntil).first()
  if (!eligible) return 'failed'
  const response = await fetch(url, {
   method: 'POST', body, redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(5000),
   headers: {
    'Content-Type': 'application/json',
    'Idempotency-Key': enquiry.id,
    'X-Pane-Timestamp': timestamp,
    'X-Pane-Signature': 'v1=' + signature,
   },
  })
  const delivered = response.ok
  void response.body?.cancel().catch(() => {})
  return delivered ? 'delivered' : 'retrying'
 } catch {
  // Provider response bodies, endpoint paths and signing material stay out of logs and inbox receipts.
  return 'retrying'
 }
}

export async function runLeadWebhooks(env: Bindings, now: number) {
 const db = env.DB
 await db.prepare(`UPDATE pane_messages SET webhook_status='failed',webhook_due_at=NULL
  WHERE id IN (SELECT m.id FROM pane_messages m WHERE m.webhook_due_at<=?
   AND NOT EXISTS (SELECT 1 FROM pane_form_webhooks w WHERE w.version=m.webhook_version AND w.form_id=m.form_id)
   ORDER BY m.webhook_due_at,m.id LIMIT 10)`).bind(now).run()
 const due = await db.prepare('SELECT id FROM pane_messages WHERE webhook_due_at<=? ORDER BY webhook_due_at,id LIMIT 10')
  .bind(now).all<{ id: string }>()
 for (const { id } of due.results) {
  const attemptedAt = Math.max(now, Date.now())
  const claimUntil = attemptedAt + claimLease
  const claimed = await db.prepare(`UPDATE pane_messages SET webhook_attempts=webhook_attempts+1,webhook_due_at=?
   WHERE id=? AND webhook_due_at<=? AND webhook_attempts<? RETURNING id,form_id,submission,created_at,webhook_version,webhook_attempts`)
   .bind(claimUntil, id, now, maxAttempts).first<ClaimedEnquiry>()
  if (!claimed) {
   await db.prepare("UPDATE pane_messages SET webhook_status='failed',webhook_due_at=NULL WHERE id=? AND webhook_due_at<=? AND webhook_attempts>=?")
    .bind(id, now, maxAttempts).run()
   continue
  }
  let status = await sendLead(env, claimed, attemptedAt, claimUntil)
  const delay = retryDelays[claimed.webhook_attempts - 1]
  if (status === 'retrying' && delay === undefined) status = 'failed'
  await db.prepare(`UPDATE pane_messages SET webhook_status=?,webhook_due_at=?
   WHERE id=? AND webhook_attempts=? AND webhook_due_at=?`)
   .bind(status, status === 'retrying' ? attemptedAt + delay : null, id, claimed.webhook_attempts, claimUntil).run()
 }
}
