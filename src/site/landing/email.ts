// 06 · Email kept: the records a domain keeps when its website moves, and the
// forwarding that has to be set up again first. Pane changes no DNS itself.
import { eyebrow, heading, ok, tick } from './parts'

const dns: [type: string, name: string, to: string, todo: 'keep' | 'change'][] = [
  ['MX', '@', 'smtp.google.com', 'keep'],
  ['TXT', '@', 'v=spf1 include:_spf.google.com ~all', 'keep'],
  ['TXT', 'google._domainkey', 'Google DKIM key', 'keep'],
  ['TXT', '_dmarc', 'v=DMARC1; p=quarantine', 'keep'],
  ['TXT', '@', 'google-site-verification', 'keep'],
  ['A', '@', 'Wix → the new site', 'change'],
  ['CNAME', 'www', 'Wix → the new site', 'change'],
]
const aliases: [string, string][] = [['orders@', "Theo's Gmail"], ['weddings@', "June's Gmail"], ['catch-all', "June's Gmail"]]

export function email(): string {
  return `<section class="pn-sec pn-tint pn-mail" aria-labelledby="pn-mail-title">
  <div class="pn-wrap pn-center">
    ${eyebrow('teal', ['Email kept', 'Delgado Plumbing', 'Hollis &amp; Pine'])}
    ${heading('pn-mail-title', 'New site,', 'same inboxes.')}
    <p class="pn-lede">Your mail depends on your domain's records, not on your website. Pane never changes them. You move the domain yourself, and the guide says which records to keep and in which order.</p>
  </div>
  <div class="pn-wrap pn-mail-grid">
    <article class="pn-card pn-rec pn-rec-delgado" aria-label="Delgado Plumbing's domain records">
      <h3 class="pn-rec-head">delgadoplumbingabq.com</h3>
      <p class="pn-rec-sub">Mailboxes at Google · 7 records · keep 5, change 2</p>
      <div class="pn-dns" role="table" aria-label="Domain records">
        <div class="pn-dns-row pn-dns-th" role="row"><span role="columnheader">Type</span><span role="columnheader">Name</span><span role="columnheader">Points to</span><span role="columnheader">To do</span></div>
        ${dns.map(([type, name, to, todo]) => `<div class="pn-dns-row${todo === 'change' ? ' is-changed' : ''}" role="row"><span role="cell"><b>${type}</b></span><span role="cell">${name}</span><span role="cell" class="pn-dns-to">${to}</span><span role="cell" class="pn-dns-st">${todo}${tick('pn-tick-sm')}</span></div>`).join('')}
      </div>
      <p class="pn-rec-foot">Tina copied every record to Cloudflare and compared them one by one. Only then did she change the two for the website.</p>
    </article>
    <article class="pn-card pn-rec pn-rec-hollis" aria-label="Hollis &amp; Pine forwarding">
      <h3 class="pn-rec-head">hollisandpineflorist.com</h3>
      <p class="pn-rec-sub">Squarespace forwarded their mail. That stops when the domain leaves.</p>
      <ul class="pn-alias">${aliases.map(([from, to]) => `<li><b>${from}</b><span class="pn-alias-arrow" aria-hidden="true">→</span><span>${to}</span><span class="pn-first">set up first</span></li>`).join('')}</ul>
      <p class="pn-rec-foot">June set the forwarding up again at her new provider and only then moved the domain. A test message to each address showed that it works.</p>
    </article>
  </div>
  <div class="pn-wrap"><p class="pn-ribbon">Mail records first · website last ${ok}</p></div>
</section>`
}
