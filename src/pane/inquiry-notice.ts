// The email that tells the site owner at once that an inquiry arrived.
import type { Bindings } from '../auth.server'
import { mailOperator, operators, siteOwner } from './team-mail'
import { mailName } from './visitor-text'

/** Off unless the published site asks for it, so an installation that never chose it mails nobody more. */
export function normalizeInquiryNotice(value: unknown): true | undefined {
 if (value === undefined || value === false || value === 'off') return undefined
 if (value === true || value === 'on') return true
 throw Error('Set the notice about new inquiries to on or off.')
}

/** Tells the owner of what the last drain stored, after it let go of the public site, and never a day late or from a restored archive. */
export async function sendInquiryNotices(env: Bindings): Promise<void> {
 const waiting = (await env.DB.prepare(`SELECT id FROM pane_messages WHERE notice_status='pending' AND status='new' AND created_at>? ORDER BY created_at,id LIMIT 100`)
  .bind(new Date(Date.now() - 86400000).toISOString()).all<{ id: string }>()).results
 await Promise.all(waiting.map(({ id }) => deliverInquiryNotice(env, id)))
}

/** One durable claim, one attempt. An inquiry somebody already dealt with needs no notice. */
export async function deliverInquiryNotice(env: Bindings, id: string) {
 const owner = siteOwner(await operators(env.DB))
 if (!owner) return
 const claimed = await env.DB.prepare(`UPDATE pane_messages SET notice_status='sending',notice_to=?,noticed_at=?
  WHERE id=? AND notice_status='pending' AND status='new' RETURNING name,created_at`)
  .bind(owner.id, Date.now(), id).first<{ name: string; created_at: string }>()
 if (!claimed) return
 const status = await mailOperator(env, owner, {deliveryId: `pane-notice:${id}`, subject: 'New enquiry from your website', words: `${mailName(claimed.name, 'A visitor')} sent an enquiry through your website (received ${new Date(claimed.created_at).toUTCString()}).`})
 await env.DB.prepare("UPDATE pane_messages SET notice_status=? WHERE id=? AND notice_status='sending'").bind(status, id).run()
}
