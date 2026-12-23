// 10 · Results: the numbers Pane keeps for each of the five, fanned like paper,
// over the 221-inquiries ribbon.
import { eyebrow, heading, nb } from './parts'

type Sheet = { key: string; name: string; lines: [string, string][]; note?: string }
const sheets: Sheet[] = [
  { key: 'ortega', name: 'Ortega Bakery', lines: [['Visits', '9,840'], ['Inquiries', '64'], ['Last seven days', '15'], ['Overdue', '0']],
    note: `Thanksgiving banner planned · on the site from ${nb('Mon Nov 23')} to ${nb('Thu Nov 26')}` },
  { key: 'delgado', name: 'Delgado Plumbing', lines: [['Visits', '4,120'], ['Inquiries', '87'], ['Phone number clicks', '142'], ['Overdue', '0']] },
  { key: 'brightside', name: 'Brightside Yoga', lines: [['Visits', '1,260'], ['Inquiries', '9'], ['Overdue', '0']],
    note: `${nb('Sat Nov 7')} class: 16 of 16 places taken, 3 waiting` },
  { key: 'kim', name: 'Kim Law', lines: [['Visits', '2,050'], ['Inquiries', '38'], ['Booked', '17'], ['Overdue', '0']],
    note: '1 late reply, escalated to Grace' },
  { key: 'hollis', name: 'Hollis &amp; Pine Florist', lines: [['Visits', '3,880'], ['New inquiries', '23'], ['Moved in, closed', '940'], ['Overdue', '0']] },
]

export function results(): string {
  return `<section class="pn-sec pn-tint pn-results" aria-labelledby="pn-results-title">
  <div class="pn-wrap pn-center">
    ${eyebrow('lemon', ['Results'])}
    ${heading('pn-results-title', 'October,', 'counted in inquiries.')}
    <p class="pn-lede">Open Pane any day to see who still needs a reply, what is overdue and which pages people open. These are our five after October.</p>
  </div>
  <div class="pn-wrap">
    <ol class="pn-sheets">${sheets.map(sheet => `<li class="pn-sheet pn-sheet-${sheet.key}"><article aria-label="${sheet.name}">`
      + `<header><h3>${sheet.name}</h3></header>`
      + `<dl>${sheet.lines.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}<div class="pn-sheet-zero"><dt>Needs reply</dt><dd>0</dd></div></dl>`
      + `${sheet.note ? `<p class="pn-sheet-note">${sheet.note}</p>` : ''}</article></li>`).join('')}</ol>
    <p class="pn-ribbon pn-ribbon-big">221 inquiries · none left waiting</p>
  </div>
</section>`
}
