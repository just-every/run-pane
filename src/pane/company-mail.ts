import type {Bindings} from '../auth.server'
import {mailOn} from './followups'

/** Whether mail leaves through the company's Business. Its relay takes a mail first and decides again before each attempt. */
export const throughBusiness=(env:Bindings)=>mailOn(env)&&env.MAIL_PROVIDER==='rer'
export const optedOutWhy='This person opted out of the company’s mail. The mail service refused this mail and sent nothing.'
/** A failed answer without a known cause. A mail service answers an opt-out, an expired key and an unknown sender alike, so this names them all. */
const causes='This person may have opted out of the company’s mail, so do not send them the same from another mail tool. The address may also be wrong, or the owner has not allowed mail to people outside the company. When every mail fails, the mail key (MAIL_API_KEY) has expired or been withdrawn, or the sender (MAIL_FROM) is not verified there. Once that is mended, send the answer again as a new reply.'
export const refusedMail='The mail service did not take this mail and gives Pane no cause. Nothing was sent. '+causes
/** The same, read later: the record of a reply keeps that it failed and not why. */
export const unsentReply='Nothing was sent. Either Pane held this reply back, because nobody could say then whether this person had told the company to stop writing, or the mail service did not take it. '+causes
/** Pane holds no way to read the outcome, so it says where it stands and never calls such a mail sent. */
export const notYetSent='This mail goes through the company’s Business. accepted means that the Business took it, not that it was sent. Before each attempt the Business checks its mail switch, Stop and opt-outs again, so it can still refuse the mail. Before you tell anybody that it was sent, read the outcome in the Business under outside/status with the email address and the messageKey (https://app.runeditrun.com/agents/mail-relay.md). The same place shows what became of an unknown or uncertain one. Mail that Pane sent before it gave each one a messageKey is not found there.'
export const businessFooter='The Business adds a footer with the company, its postal address and an unsubscribe link to each mail. Write none of these in the text.'
