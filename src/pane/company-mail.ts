import type {Bindings} from '../auth.server'
import {mailOn} from './followups'

/** Whether mail leaves through the company's Business. Its relay takes a mail first and decides again before each attempt. */
export const throughBusiness=(env:Bindings)=>mailOn(env)&&env.MAIL_PROVIDER==='rer'
export const optedOutWhy='This person opted out of the company’s mail. The mail service refused this mail and sent nothing.'
/** Pane holds no way to read the outcome, so it says where it stands and never calls such a mail sent. */
export const notYetSent='This mail goes through the company’s Business. accepted means that the Business took it, not that it was sent. Before each attempt the Business checks its mail switch, Stop and opt-outs again, so it can still refuse the mail. Before you tell anybody that it was sent, read the outcome in the Business under outside/status with the email address and the messageKey (https://app.runeditrun.com/agents/mail-relay.md). The same place shows what became of an unknown or uncertain one. Mail that Pane sent before it gave each one a messageKey is not found there.'
export const businessFooter='The Business adds a footer with the company, its postal address and an unsubscribe link to each mail. Write none of these in the text.'
