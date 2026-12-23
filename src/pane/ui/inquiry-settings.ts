import type { Site } from '../model'
import { escape } from './kit'

export function inquirySettings(site: Site): string {
 return `<label for="inquiry-notice">Email the site owner when an enquiry arrives</label><select id="inquiry-notice" name="inquiryNotice" aria-describedby="notice-help"><option value="on"${site.inquiryNotice ? ' selected' : ''}>On</option><option value="off"${site.inquiryNotice ? '' : ' selected'}>Off</option></select><p class="help" id="notice-help">The email names the sender and links to the inbox. With mail off nobody is told. Publish to apply it to new enquiries.</p><label for="response-days">Reply window (business days)</label><input id="response-days" name="responseDays" type="number" min="1" max="10" step="1" value="${escape(site.responseDays ?? 1)}" aria-describedby="response-help"><p class="help" id="response-help">An enquiry with no reply after this many weekdays, counted in the business time zone from Schedules (US Eastern until one is set), reminds its owner, then the site owner, by email. With mail off nobody is reminded. Publish to apply it to new enquiries.</p>`
}
