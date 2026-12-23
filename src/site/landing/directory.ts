// 02 · Five example businesses: the lobby directory board on the fuchsia field,
// with a hand sliding the Hollis & Pine row into place.
import { eyebrow, heading, nb, picture } from './parts'

const rows: [key: string, name: string, trade: string, from: string, pages: string, work: string][] = [
  ['ortega', 'Ortega Bakery', `Bakery and catering · ${nb('San Antonio, TX')}`, 'WordPress export', '24 · English and Spanish', 'One new page, reviewed and published alone'],
  ['delgado', 'Delgado Plumbing', `Plumbing and water heaters · ${nb('Albuquerque, NM')}`, 'Page text from Wix', '31', 'Visits, phone clicks and quote requests'],
  ['brightside', 'Brightside Yoga', `Yoga studio · ${nb('Asheville, NC')}`, 'A new site', '6', `${nb('14 of 16')} places taken on Saturday`],
  ['kim', 'Kim Law', `Estate planning · ${nb('Chicago, IL')}`, 'A new site', '9', 'A late reply, escalated and sent'],
  ['hollis', 'Hollis &amp; Pine Florist', `Flowers and weddings · ${nb('Portsmouth, NH')}`, 'Squarespace export', '18', '96 old links kept'],
]

// The hand slides the Hollis & Pine row into place: it rides on the row and grips its right edge.
const hand = picture('02-hand', '', 138, 166, { className: 'pn-dir-hand' })

export function directory(): string {
  const body = rows.map(([key, name, trade, from, pages, work]) => `<div class="pn-dir-row pn-dir-${key}" role="row">`
    + `<div class="pn-dir-biz" role="rowheader">${picture(`thumb-${key}`, '', 158, 100, { className: `pn-thumb pn-bg-${key}` })}<strong>${name}</strong></div>`
    + `<div role="cell"><span class="pn-dir-label">Trade · city</span>${trade}</div><div role="cell"><span class="pn-dir-label">Came from</span>${from}</div>`
    + `<div role="cell"><span class="pn-dir-label">Pages</span>${pages}</div><div role="cell" class="pn-dir-work"><span class="pn-dir-label">In Pane</span><span>${work}</span><span class="pn-dir-go" aria-hidden="true">→</span></div>${key === 'hollis' ? hand : ''}</div>`).join('')
  return `<section class="pn-sec pn-dir" aria-labelledby="pn-dir-title">
  <div class="pn-wrap pn-center">
    ${eyebrow('lemon', ['Five example businesses'])}
    ${heading('pn-dir-title', 'Five trades.', 'Five sites of their own.')}
    <p class="pn-lede">A bakery, a plumber, a yoga studio, a law office and a florist. We made them up to show you around. What they do on this page, you can do in Pane today.</p>
  </div>
  <div class="pn-dir-field">
    <div class="pn-dir-board" role="table" aria-label="Five example businesses and what they do in Pane">
      <div class="pn-dir-head" role="row"><span role="columnheader">Business</span><span role="columnheader">Trade · city</span><span role="columnheader">Came from</span><span role="columnheader">Pages</span><span role="columnheader">In Pane</span></div>
      ${body}
    </div>
  </div>
</section>`
}
