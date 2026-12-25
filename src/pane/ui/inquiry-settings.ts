import type { Site } from '../model'
import { escape } from './kit'

export function inquirySettings(site: Site): string {
 return `<p class="help">Who gets an email when an enquiry arrives is chosen in <a href="/app/inquiries#form-notices">Inquiries, under Email when a form arrives</a>.</p><label for="response-days">Reply window (business days)</label><input id="response-days" name="responseDays" type="number" min="1" max="10" step="1" value="${escape(site.responseDays ?? 1)}" aria-describedby="response-help"><p class="help" id="response-help">An enquiry with no reply after this many days from Monday to Friday, public holidays included, counted in the business time zone from Schedules (US Eastern until one is set), reminds its owner, then the site owner, by email. With mail off nobody is reminded. Publish to apply it to new enquiries.</p>`
}
