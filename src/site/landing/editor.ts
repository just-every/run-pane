// 04 · Edit & publish: the visual canvas for Ortega Bakery's wedding cakes page
// with the brick tray, five labelled parts, the layout settings, Elena's phone
// approval and the publish strip. Every block, field and chip is HTML; only the
// hands and the cake drawings are art.
import { eyebrow, heading, nb, ok, picture, tick } from './parts'

const block = (label: string, body: string) => `<div class="pn-blk"><span class="pn-blk-tag">${label}</span>${body}</div>`
const field = (label: string, kind: 'text' | 'date' | 'select' | 'file') => `<span class="pn-field"><span class="pn-field-label">${label}</span>`
  + (kind === 'file' ? '<span class="pn-input pn-input-file">Choose file</span>' : `<span class="pn-input pn-input-${kind}"></span>`) + '</span>'
const cakes = [1, 2, 3, 4, 5, 6].map(n => picture(`cake-${n}`, '', 101, 74, { className: `pn-cake pn-cake-${n}` })).join('')
const settings: [string, string][] = [['Focal point', '52% / 38%'], ['Overlay', '20%'], ['Top padding', '96'], ['Minimum height', 'large']]

export function editor(): string {
  const canvas = [
    block('Section · background image · height large', `<div class="pn-ed-hero"><div><p class="pn-ed-hero-title">Wedding cakes</p><span class="pn-btn-fu">Ask for a tasting</span></div>${picture('cake-hero', '', 180, 94, { className: 'pn-ed-hero-cake' })}</div>`),
    block('Columns 2:1', `<div class="pn-ed-cols"><div><p class="pn-ed-h">Tastings Tuesday to Saturday</p><span class="pn-ed-link">Wedding cake price list (PDF)</span></div><div class="pn-ed-slice">${picture('04-slice', '', 104, 82)}</div></div>`),
    block('Gallery · 6 photos · 3 columns · click to enlarge', `<div class="pn-ed-gal">${cakes}</div>`),
    block('FAQ · 6 questions', `<div class="pn-ed-faq">${[62, 48].map(w => `<span class="pn-faq-row"><i style="width:${w}%"></i></span>`).join('')}<span class="pn-faq-more">and 4 more questions</span></div>`),
    block('Below the blocks · Cake inquiry, the form chosen under Form placement', `<div class="pn-ed-form">${field('Names', 'text')}${field('Wedding date', 'date')}${field('Guests', 'select')}${field('Tiers', 'select')}${field('Flavors', 'select')}${field('Inspiration photo', 'file')}</div><p class="pn-ed-route">→ Inquiries, your inbox in Pane</p>`),
  ].join('')
  return `<section class="pn-sec pn-tint pn-edit" aria-labelledby="pn-edit-title">
  <div class="pn-wrap pn-center">
    ${eyebrow('fuchsia', ['Edit &amp; publish', 'Ortega Bakery'])}
    ${heading('pn-edit-title', 'A new page,', 'block by block.')}
    <p class="pn-lede">Mateo built the wedding cakes page on the visual canvas with photos already on the site, gave it its own phone layout and sent it for review. Elena opened Pane on her phone and approved that one page.</p>
  </div>
  <div class="pn-wrap pn-ed-stage">
    <div class="pn-ed" aria-label="Pane's visual canvas with Ortega Bakery's wedding cakes page">
      <div class="pn-ed-bar"><p><strong>Visual canvas</strong> · ${nb('/site/wedding-cakes')} · Ortega Bakery</p><span class="pn-seg"><span class="is-on">Desktop</span><span>Phone</span></span></div>
      <div class="pn-ed-cols3">
        <div class="pn-tray" aria-label="Blocks">
          <span class="pn-brick pn-brick-gallery pn-brick-held">gallery</span>
          <span class="pn-brick pn-brick-text">text</span>
          <span class="pn-brick pn-brick-image">image</span>
          <span class="pn-brick pn-brick-button">button</span>
          <span class="pn-brick pn-brick-video">video</span>
          <span class="pn-brick pn-brick-faq">FAQ</span>
        </div>
        <div class="pn-canvas">${canvas}</div>
        <aside class="pn-insp" aria-label="Layout settings">
          <p class="pn-insp-title">Layout settings</p>
          <table class="pn-insp-table"><tbody><tr><td colspan="2">Background image</td></tr>${settings.map(([name, value]) => `<tr><td>${name}</td><td>${value}</td></tr>`).join('')}</tbody></table>
          <p class="pn-insp-chip">${tick()}<span>Phone layout of its own · gallery 1 column</span></p>
          <p class="pn-insp-chip">${tick()}<span>Every picture has a description. Pane won't publish without ${ok}</span></p>
        </aside>
      </div>
      <div class="pn-ed-held" aria-hidden="true">${picture('04-hand', '', 1265, 809)}<span>gallery</span></div>
    </div>
    <div class="pn-approve">
      ${picture('04-phone', '', 376, 433, { className: 'pn-approve-art' })}
      <div class="pn-approve-screen">
        <p class="pn-approve-app"><img src="/brand/mark.svg" width="27" height="20" alt="">Pane</p>
        <p class="pn-approve-msg"><b>Needs review</b> · ${nb('/site/wedding-cakes')}</p>
        <div class="pn-approve-mini" aria-hidden="true"><span class="pn-mini-hero"><b>Wedding cakes</b><i></i></span><span class="pn-mini-gal"><i></i><i></i><i></i><i></i><i></i></span></div>
        <p class="pn-approve-btns"><span class="pn-btn-fu">Approve this page</span><span class="pn-btn-ghost">Preview this page</span></p>
      </div>
    </div>
    <p class="pn-publish">${tick()}<span>Published on its own ${ok} · other changes stay a private draft · its Spanish page is linked for visitors and search engines</span></p>
    <p class="pn-fine">New pictures go live with the whole site. After that, a page that uses them can go live alone.</p>
  </div>
</section>`
}
