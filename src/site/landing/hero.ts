// 01 · The worktable hero: the art as a plate, with the header, copy
// and the five record cards set as HTML at the desk's positions.
import { actions, lockup, nb, ok, picture, tick } from './parts'

const card = (key: string, title: string, body: string, extra = '') =>
  `<li class="pn-hcard pn-hcard-${key}">${tick()}<div><p class="pn-hcard-title">${title}${extra}</p><p>${body}</p></div></li>`

const cards = [
  card('hollis', 'Hollis &amp; Pine Florist', `Squarespace export · 18 pages · ${nb(`96 old links → 301 ${ok}`)}`),
  card('kim', 'Kim Law', `Marcus Bell's inquiry · no reply yet → escalated to Grace Kim → ${nb(`replied 11:42 AM ${ok}`)} · ${nb('Wed Oct 21')}`, '<span class="pn-pill">replied</span>'),
  card('ortega', 'Ortega Bakery', 'wedding cakes page published, in English and Spanish'),
  card('places', 'Places taken', `Brightside Yoga · ${nb('Sat Oct 24')} · ${nb('9:00 AM')} · ${nb('14 of 16')}`),
  card('delgado', 'Delgado Plumbing', `Text of 31 pages from Wix · ${nb(`mail records kept ${ok}`)}`),
].join('')

// The word on the tray's violet brick, set as HTML over the plate.
const brick = '<span class="pn-hero-brick" aria-hidden="true">places</span>'

export function hero(source: string): string {
  return `<section class="pn-hero" aria-labelledby="pn-title">
  <div class="pn-hero-stage"><div class="pn-hero-frame">
    ${picture('hero', 'Five small-business homepages on a worktable: Ortega Bakery, Delgado Plumbing, Brightside Yoga, Kim Law and Hollis & Pine Florist, with hands dropping menu, gallery, places and photo blocks into them.', 1536, 1024, { widths: [768, 1152, 1536], sizes: '(max-width: 860px) 1px, min(150vh, 100vw, 1620px)', className: 'pn-hero-art', eager: true })}${brick}
    <header class="pn-header">${lockup(true)}<nav aria-label="Site"><a href="/docs">Docs</a><a href="/contract">Contract</a><a href="${source}">Source</a></nav></header>
    <div class="pn-hero-copy">
      <h1 id="pn-title"><span>Your</span> <span>website,</span> <span>finally</span> <span>yours.</span></h1>
      <p class="pn-hero-sub">Build your business site block by block, bring your pages and old links with you, and keep every inquiry in one inbox.</p>
      <p class="pn-hero-alt">100% free, open source alternative to <strong>Squarespace</strong>, <strong>Wix</strong> and <strong>WordPress.com</strong></p>
      ${actions(true)}
    </div>
    <ul class="pn-hcards" aria-label="Five example businesses">${cards}</ul>
  </div></div>
  <div class="pn-hero-phone">${picture('hero-phone', '', 1084, 776, { widths: [640, 1084], sizes: '(max-width: 860px) 100vw, 1px' })}${brick}</div>
</section>`
}
