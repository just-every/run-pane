// 05 · Move in: what Hollis & Pine's Squarespace files bring, what they leave
// out, the old-to-new address map and the four steps to the new address.
import { eyebrow, heading, nb, ok, picture } from './parts'

const brought: [string, string][] = [
  ['Pages', '18, with their headings, lists and links'],
  ['Journal', '27 posts, with date, author, categories and tags'],
  ['Old links', '96, each leading to its new page'],
  ['Past messages', '940 from the form files, stored as closed. Nobody is written to'],
  ['Pictures, PDFs', '40, made smaller and put in place afterwards by June\'s agent'],
]
const left = [
  'Shop, events, forms and menu are not in Squarespace\'s file. You or your agent make them again',
  'Comments are listed. You bring them in post by post',
  'The mailing list and visitor statistics stay in their own files',
]
const map: [string, string][] = [
  ['/weddings-2024', '/site/weddings'],
  ['/events/wreath-making-workshop', '/site/workshops'],
  ['/shop/p/autumn-market-bouquet', '/site/bouquets'],
  ['/new-page-2', '/site/about'],
]
// An address wraps only after a "/" or "." and never inside a name: "wreath-making-workshop" stays whole.
const path = (value: string) => `<code>${(value.match(/\/?[^/.]+[/.]?|[/.]/g) ?? [value]).map(token => `<span class="pn-nb">${token}</span>`).join('<wbr>')}</code>`

export function movein(): string {
  return `<section class="pn-sec pn-move" aria-labelledby="pn-move-title">
  ${picture('05-left', '', 180, 800, { className: 'pn-move-art-left' })}${picture('05-right', '', 183, 355, { className: 'pn-move-art-right' })}
  <div class="pn-wrap">
    <div class="pn-split-head">
      <div>${eyebrow('mint', ['Move in', 'Hollis &amp; Pine Florist'])}${heading('pn-move-title', '18 pages moved.', '96 old links kept.')}</div>
      <p class="pn-lede">June downloaded her files from Squarespace. Her own agent, such as Claude Code or Codex, brought them in with Pane's guide. She saw what comes, what stays behind and why, before anything changed.</p>
    </div>
    <div class="pn-move-grid">
      <article class="pn-card pn-report" aria-label="Migration report">
        <header class="pn-report-head"><h3>Migration report · ${nb('hollisandpineflorist.com')}</h3><p>From the site's export, its URL mappings and its form files</p></header>
        <dl class="pn-report-rows">${brought.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd><span class="pn-gtick" aria-label="brought"></span></div>`).join('')}</dl>
        <div class="pn-report-left"><h4>Left behind</h4><ul>${left.map(line => `<li>${line}</li>`).join('')}</ul></div>
      </article>
      <article class="pn-card pn-urlmap" aria-label="Old address to new address">
        <h3>Old address → new address</h3>
        <ul class="pn-url-rows">${map.map(([from, to]) => `<li><span class="pn-url-old">${path(from)}</span><span class="pn-url-code"><span>301</span><span class="pn-url-arrow" aria-hidden="true">→</span></span><span class="pn-url-new">${path(to)}</span></li>`).join('')}</ul>
        <div class="pn-ring-wrap"><div class="pn-ring" role="img" aria-label="96 redirects"><strong>96</strong><span>redirects</span></div><p>on once you publish ${ok}</p></div>
      </article>
    </div>
    <ol class="pn-timeline">
      <li><strong>Check</strong> · a report, nothing changed yet</li>
      <li><strong>Apply</strong> · a private draft you can undo until its pictures go in</li>
      <li><strong>Publish</strong> · at a test address, while the old site stays up</li>
      <li><strong>Switch</strong> · you point your domain ${nb(`here ${ok}`)}</li>
    </ol>
    <p class="pn-strip">WordPress exports work the same way. From Wix, Webflow, Framer and Durable, Pane reads the text of up to 100 pages. Your agent runs the commands, and you add a record to your domain that shows the site is yours.</p>
    <p class="pn-fine">All of this is tested with sample files so far, not with a real account at any of them. Compare the counts with your old site before you switch. <a href="/docs/move-from-squarespace">Read the guide</a></p>
  </div>
</section>`
}
