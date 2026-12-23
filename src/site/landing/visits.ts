// 09 · Visits: Delgado's page views by day beside where they came from, what
// they led to and what the search checks found before publishing.
import { eyebrow, heading, nb, tick } from './parts'

// Oct 5 … Oct 19: page views by day. The five sources below add up to the same 2,060.
const days = [140, 152, 149, 138, 161, 98, 91, 144, 157, 163, 150, 168, 104, 96, 149]
const top = 200
const labels: Record<number, string> = { 0: 'Oct 5', 3: 'Oct 8', 7: 'Oct 12', 10: 'Oct 15', 14: 'Oct 19' }
const total = days.reduce((sum, count) => sum + count, 0).toLocaleString('en-US')

export function visits(): string {
  const bars = days.map((count, index) => `<li><span class="pn-bar" style="--v:${count / top}" title="${count} visits"></span>`
    + (labels[index] ? `<span class="pn-bar-x">${labels[index]}</span>` : '') + '</li>').join('')
  return `<section class="pn-sec pn-visits" aria-labelledby="pn-visits-title">
  <div class="pn-wrap">
    <div class="pn-split-head">
      <div>${eyebrow('sky', ['Visits &amp; search', 'Delgado Plumbing'])}${heading('pn-visits-title', 'See what works,', 'without cookies.')}</div>
      <p class="pn-lede">Pane counts page views, where they came from and what they led to: a form, a phone number, an email address. It sets no cookies for that and stores no visitor IDs.</p>
    </div>
    <div class="pn-visits-grid">
      <article class="pn-card pn-chart" aria-label="Visits by day, October 5 to 19">
        <h3>Visits by day · all pages</h3>
        <div class="pn-chart-area">
          <ul class="pn-chart-y" aria-hidden="true"><li>${top}</li><li>150</li><li>100</li><li>50</li><li>0</li></ul>
          <div class="pn-chart-plot"><ol class="pn-bars">${bars}</ol></div>
        </div>
        <p class="pn-chart-sum">${total} visits in 15 days · a visit is a page view, and the count is approximate</p>
      </article>
      <article class="pn-card pn-find" aria-label="Sources, goals and search checks">
        <h3>On the Sites screen</h3>
        <ul>
          <li>${tick()}<p><b>Where from</b> · Search 1,174 · Direct 486 · Local and review 231 · Social 112 · ${nb('AI assistants 57')}</p></li>
          <li>${tick()}<p><b>Goals</b> · 68 phone number clicks · 41 quote forms, each by page and source</p></li>
          <li>${tick()}<p><b>Search checks</b> · 2 pages share a search title, 1 link leads nowhere. Fixed before publishing</p></li>
          <li>${tick()}<p><b>Old addresses</b> · a list of redirects you edit yourself, and a not-found page of your own</p></li>
        </ul>
      </article>
    </div>
  </div>
</section>`
}
