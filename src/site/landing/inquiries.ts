// 08 · Inquiries: the page's one dark band. Marcus Bell's message to Kim Law,
// from the form through the reminder and the escalation to Grace's reply
// (red only on the escalation).
import { eyebrow, heading, nb, ok } from './parts'

type Kind = 'ok' | 'reminder' | 'escalated'
const log: [time: string, kind: Kind, text: string][] = [
  ['Mon 10:14', 'ok', `Marcus Bell · 'Wills and a trust for our family' · stored ${ok} · notice to Dana Wu accepted by the mail service`],
  ['Mon 10:30', 'ok', `Owner Dana Wu · reply by ${nb('Tue 10:14 AM')}`],
  ['Tue 10:14', 'reminder', 'No reply yet · reminder to Dana: “Enquiry needs a reply”'],
  ['Wed 10:14', 'escalated', 'Still no reply · email to Grace, who owns the site: “Unanswered enquiry escalated”'],
  ['Wed 11:42', 'ok', `Grace replied from Pane ${ok} · status Replied · the reminders stop`],
  ['Thu 14:00', 'ok', 'Marcus chose a day · Grace set the status to Booked'],
]
const route = ['Stored in your own Pane', 'Email to up to five people', 'A reminder, then the site owner', 'Your sales tool, Orbit or Glove, if you use one']

export function inquiries(): string {
  return `<section class="pn-sec pn-night" aria-labelledby="pn-inq-title">
  <div class="pn-wrap pn-inq">
    <div class="pn-inq-main">
      ${eyebrow('teal', ['Inquiries', 'Kim Law'])}
      ${heading('pn-inq-title', 'A reply was late.', 'Grace sent it by 11:42.')}
      <ol class="pn-log" aria-label="What happened to Marcus Bell's inquiry">${log.map(([time, kind, text]) => `<li class="pn-log-${kind}"><time>${time}</time><span class="pn-log-dot" aria-hidden="true"></span><p>${text}</p></li>`).join('')}</ol>
    </div>
    <div class="pn-inq-side">
      <p class="pn-lede">Every message has a status, an owner and a time to reply by. When Dana didn't answer, Pane reminded her once. A business day later it told Grace.</p>
      <div class="pn-push" aria-label="The email on Grace's phone">
        <div class="pn-push-phone"><div class="pn-push-screen"><div class="pn-push-note"><img src="/brand/mark.svg" width="27" height="20" alt=""><p><strong>Unanswered enquiry escalated</strong>An email that names Marcus Bell and links to the inbox</p></div></div></div>
        <p class="pn-push-done">Replied ${nb(`11:42 AM ${ok}`)}</p>
      </div>
      <article class="pn-card pn-route" aria-label="Where a message goes">
        <h3>Where a message goes</h3>
        <ol>${route.map((step, index) => `<li><span class="pn-gdisc pn-gdisc-sm" aria-hidden="true"></span><b>${index + 1}</b>${step}</li>`).join('')}</ol>
      </article>
    </div>
  </div>
  <p class="pn-inq-next">The emails need a mail service of yours. Without one, every message still waits in the inbox.</p>
</section>`
}
