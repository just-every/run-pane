// 07 · Domain & places: brightsideyoga.com pinned onto the studio's tile, the
// launch rail, and Saturday's class as Places counts it (16 places, 14 taken).
import { eyebrow, heading, nb, ok, picture } from './parts'

const stops: [string, string][] = [
  ['Domain', "Registered in Naomi's own account"],
  ['Online', '<code>rer deploy</code> puts Pane in her own Cloudflare account'],
  ['Address', 'She adds the domain to the spam check, deploys again with it and connects it at Cloudflare, which makes the HTTPS certificate'],
  ['Publish', `Approve &amp; publish · live ${ok}`],
  ['Search', 'A sitemap and her business details are there for search engines to read'],
]
const money: [string, number][] = [['received', 220], ['not confirmed', 60]]

export function launch(): string {
  const places = Array.from({ length: 16 }, (_, index) => `<i class="${index < 14 ? 'is-taken' : 'is-open'}"></i>`).join('')
  return `<section class="pn-sec pn-launch" aria-labelledby="pn-launch-title">
  <div class="pn-wrap pn-center">
    ${eyebrow('violet', ['Domain &amp; places', 'Brightside Yoga'])}
    ${heading('pn-launch-title', 'Live Friday.', 'Busy Saturday.')}
    <p class="pn-lede"><strong>brightsideyoga.com</strong> runs in an account Naomi owns. Visitors take a place in a class right on her page and pay on her own payment page. When a class is full, Pane keeps the waiting list. She, or her agent, writes to the next person when a place comes free.</p>
    <div class="pn-domain">
      ${picture('tile-brightside', '', 189, 192, { className: 'pn-domain-tile' })}
      <p class="pn-domain-pill"><span>https://brightsideyoga.com</span><span class="pn-gdisc" aria-label="live"></span></p>
    </div>
  </div>
  <div class="pn-wrap">
    <ol class="pn-rail">${stops.map(([name, what]) => `<li><span class="pn-gdisc" aria-hidden="true"></span><strong>${name}</strong><span>${what}</span></li>`).join('')}</ol>
    <article class="pn-card pn-class" aria-label="Saturday Community Flow">
      <h3 class="pn-class-head">Places · Saturday Community Flow · ${nb('Sat Oct 24')} · ${nb('9:00 AM')}</h3>
      <div class="pn-class-body">
        <div><p class="pn-class-label">14 of 16 places taken · 2 free · 0 waiting</p><div class="pn-places" role="img" aria-label="14 of 16 places taken">${places}</div></div>
        <div><p class="pn-class-label">14 places at $20</p>
          <p class="pn-split" role="img" aria-label="$220 received, $60 not confirmed">${money.map(([, amount], index) => `<span class="pn-split-${index}" style="flex-grow:${amount}"></span>`).join('')}</p>
          <ul class="pn-split-key">${money.map(([name, amount], index) => `<li><i class="pn-split-${index}"></i><b>$${amount}</b> ${name}</li>`).join('')}</ul>
          <p class="pn-class-note">A payment counts once Stripe confirms it or Naomi records it. Pane never sees a card.</p>
        </div>
      </div>
    </article>
  </div>
</section>`
}
