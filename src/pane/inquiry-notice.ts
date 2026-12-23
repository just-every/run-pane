// The email that tells the site owner at once that an inquiry arrived.
import type { Bindings } from '../auth.server'
import { mailOperator, operators, siteOwner } from './team-mail'

/** Off unless the published site asks for it, so an installation that never chose it mails nobody more. */
export function normalizeInquiryNotice(value: unknown): true | undefined {
 if (value === undefined || value === false || value === 'off') return undefined
 if (value === true || value === 'on') return true
 throw Error('Set the notice about new inquiries to on or off.')
}

/** One durable claim, one attempt. An inquiry somebody already dealt with needs no notice. */
export async function deliverInquiryNotice(env: Bindings, id: string) {
 const owner = siteOwner(await operators(env.DB))
 if (!owner) return
 const claimed = await env.DB.prepare(`UPDATE pane_messages SET notice_status='sending',notice_to=?,noticed_at=?
  WHERE id=? AND notice_status='pending' AND status='new' RETURNING name,created_at`)
  .bind(owner.id, Date.now(), id).first<{ name: string; created_at: string }>()
 if (!claimed) return
 const status = await mailOperator(env, owner, {deliveryId: `pane-notice:${id}`, subject: 'New enquiry from your website', words: `${claimed.name} sent an enquiry through your website (received ${new Date(claimed.created_at).toUTCString()}).`})
 await env.DB.prepare("UPDATE pane_messages SET notice_status=? WHERE id=? AND notice_status='sending'").bind(status, id).run()
}
