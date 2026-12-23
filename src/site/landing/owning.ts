// 11 · Interlude (Saturday's class from overhead) and 12 · Owning it: versions,
// exports, the old site and updates, one card per business.
import { eyebrow, heading, nb, ok, picture, tick } from './parts'

export function interlude(): string {
  return `<section class="pn-interlude" aria-label="Saturday Community Flow at Brightside Yoga">
  ${picture('interlude-plate', 'Overhead view of a yoga studio floor: a teacher on a pink mat and sixteen mats in four rows, fourteen with students and two empty.', 1536, 1024, { widths: [1152, 1536], sizes: '100vw', className: 'pn-interlude-plate' })}
  ${picture('interlude', '', 1536, 905, { widths: [768, 1152, 1536], sizes: '100vw', className: 'pn-interlude-art' })}
  ${picture('interlude-phone', '', 671, 905, { widths: [448, 671], sizes: '100vw', className: 'pn-interlude-phone' })}
  <p class="pn-interlude-card"><span>Saturday Community Flow · ${nb('9:00 AM')} · ${nb('14 of 16')}<small>Brightside Yoga · ${nb('Sat Oct 24')} · its first Saturday live</small></span>${tick()}</p>
</section>`
}

const versions: [id: string, live: boolean][] = [['9782ffb7', false], ['4d40800b', true], ['ee075573', false]]
const files: [string, string][] = [
  ['WXR', "Pages, posts and comments, in WordPress's format"],
  ['CSV', 'Every message from your forms, one file per form'],
  ['CSV', 'The list of old addresses'],
  ['SQL', 'The whole Pane, pictures and inbox included, exported from your Cloudflare account'],
]
const update = ['Back up', 'Get the release', '<code>rer deploy</code>']

export function owning(): string {
  return `<section class="pn-sec pn-own" aria-labelledby="pn-own-title">
  <div class="pn-wrap">
    <div class="pn-split-head">
      <div>${eyebrow('sky', ['Owning it'])}${heading('pn-own-title', 'Every page, every version,', 'theirs.')}</div>
      <p class="pn-lede">Each business keeps every version of its site, goes back to an earlier one in one step, takes its content out in open formats and closes the old site on its own day.</p>
    </div>
    <div class="pn-own-grid">
      <article class="pn-card pn-own-card pn-own-ortega"><div><p class="pn-biz pn-biz-ortega">Ortega Bakery</p><p class="pn-own-title">Restore live</p>
        <p>A wrong price went out. Elena put the whole site back to the version before. The newer one is still in the list ${ok}</p></div>
        <ol class="pn-revs" aria-label="Versions">${versions.map(([id, live]) => `<li${live ? ' class="is-on"' : ''}><span class="pn-doc" aria-hidden="true"></span>${id}${live ? '<span class="pn-revs-back" aria-hidden="true">↺</span>' : ''}</li>`).join('')}</ol>
      </article>
      <article class="pn-card pn-own-card pn-own-kim"><div><p class="pn-biz pn-biz-kim">Kim Law</p><p class="pn-own-title">Take it with you</p>
        <ul class="pn-files">${files.map(([type, what]) => `<li><span class="pn-file">${type}</span><span>${what}</span></li>`).join('')}</ul></div>
      </article>
      <article class="pn-card pn-own-card pn-own-hollis"><div><p class="pn-biz pn-biz-hollis">Hollis &amp; Pine Florist</p><p class="pn-own-title">Old site kept until you close it</p>
        <p>Pane never touches the old site. June ended her Squarespace plan two weeks after the switch, when nothing new arrived there ${ok}</p></div>
        <div class="pn-oldsite">${picture('tile-hollis', 'The old Squarespace site of Hollis & Pine Florist', 201, 189)}<span class="pn-stamp">closed ${nb('Mon Nov 2')}</span></div>
      </article>
      <article class="pn-card pn-own-card pn-own-delgado"><div><p class="pn-biz pn-biz-delgado">Delgado Plumbing</p><p class="pn-own-title">Updates when you choose</p>
        <p>No plugins to update. You or your agent put a new release on with a few commands, and the guide has the way back.</p></div>
        <ol class="pn-update" aria-label="How an update goes">${update.map((step, index) => `<li><b>${index + 1}</b><span>${step}</span></li>`).join('')}</ol>
      </article>
    </div>
  </div>
</section>`
}
