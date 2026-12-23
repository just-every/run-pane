// 14 · Closing: "Every site, its own." over an ink-line map of the lower 48
// (public/site/us-map.svg: us-atlas states with Natural Earth's Great Lakes,
// Albers projection, 1200 x 760) with five pins at the real cities, then the footer.
import { actions, esc, lockup, nb, ok, tick } from './parts'

// Pin positions in the map's 1200 x 760 projection (San Antonio, Albuquerque,
// Asheville, Chicago, Portsmouth NH), and each card's offset from its pin.
const pins: [key: string, name: string, line: string, x: number, y: number][] = [
  ['hollis', 'Hollis &amp; Pine Florist', `96 old links lead to new pages ${ok}`, 1125.7, 181.1],
  ['kim', 'Kim Law', '38 inquiries · 0 need a reply', 787.7, 275.9],
  ['delgado', 'Delgado Plumbing', '87 inquiries · 0 need a reply', 368.7, 464],
  ['brightside', 'Brightside Yoga', `${nb('Sat Nov 7')} · 16 of 16 places taken`, 918.5, 441.4],
  ['ortega', 'Ortega Bakery', `Thanksgiving banner planned for ${nb('Mon Nov 23')} ${ok}`, 551.3, 637.8],
]

export function closing(): string {
  const pct = (value: number, of: number) => `${(value / of * 100).toFixed(2)}%`
  return `<section class="pn-close" aria-labelledby="pn-close-title">
  <div class="pn-wrap pn-center">
    <h2 class="pn-h pn-h-close" id="pn-close-title"><span class="pn-h1">Every site</span> <span class="pn-h2">its own.</span></h2>
    <p class="pn-close-sub">100% free and open source. MIT licensed.</p>
    ${actions(false)}
  </div>
  <div class="pn-map">
    <img class="pn-map-art" src="/site/us-map.svg" width="1200" height="760" alt="Map of the United States with the five example businesses' towns pinned." loading="lazy" decoding="async">
    ${pins.map(([key, name, line, x, y]) => `<div class="pn-pin pn-pin-${key}" style="--x:${pct(x, 1200)};--y:${pct(y, 760)}"><span class="pn-pin-dot" aria-hidden="true"></span><div class="pn-pin-card"><p class="pn-pin-head">${tick('pn-tick-sm')}${name}</p><p>${line}</p></div></div>`).join('')}
    <img class="pn-map-mark" src="/brand/mark.svg" width="136" height="100" alt="" loading="lazy">
  </div>
  <ul class="pn-map-legend" aria-label="The five example businesses">${pins.map(([key, name, line]) => `<li class="pn-pin-${key}"><div class="pn-pin-card"><p class="pn-pin-head">${tick('pn-tick-sm')}${name}</p><p>${line}</p></div></li>`).join('')}</ul>
</section>`
}

export function footer(source: string): string {
  return `<footer class="pn-footer"><div class="pn-wrap pn-footer-row">${lockup()}<p class="pn-footer-tag">Free, open source website builder<br><a href="https://justevery.com/pane/">Part of JustEvery</a></p><nav aria-label="Footer"><a href="/docs">Docs</a><a href="${esc(source)}">Source</a><a href="${esc(source)}/blob/main/LICENSE">MIT licensed</a></nav></div></footer>`
}
