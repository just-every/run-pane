// 13 · What you need: the accounts and tools Pane works with, the room a site
// has and what is not in Pane yet, over the one-line start.
import { eyebrow, heading } from './parts'

const cards: [when: string, what: string, why: string][] = [
  ['To try it', 'Your computer', 'A Mac, Linux or Windows with WSL2, and Git. One line in a terminal starts Pane. Only you can open it there. Its forms stay closed, and you set up classes, email notices and the sales tool once it is online.'],
  ['To go online', 'Your own Cloudflare account', 'You or your agent run <code>rer deploy</code>. It puts the site online and sets up the spam check your forms need. Pane costs nothing. If Cloudflare charges you, you pay Cloudflare.'],
  ['For email', 'A mail service', 'For notices, reminders and replies: Resend, SendGrid or Cloudflare Email, in an account of your own. You choose it when you set Pane up.'],
  ['If you like', 'Your own agent', 'Give Claude Code, Codex or another agent a key: Look only, or Look and work. Stop ends it at once. It publishes by itself until you choose Ask first.'],
]

// The one start line every Run Edit Run page shows (the Copy button copies it), and the alternative for people who already have Node.
const START = 'curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-pane'
const ALTERNATIVE = 'Already have Node 22 or later? npx -y @runeditrun/rer dev just-every/run-pane'
// Words stay whole when a line wraps, and the installer's `install.sh | sh` stays together.
const words = (line: string) => line.split(/(\S*install\.sh \| sh|\S+)/).map(part => {
  const pipe = /^(.*\/)(install\.sh \| sh)$/.exec(part)
  return pipe ? `<span class="pn-nb">${pipe[1]}</span><wbr><span class="pn-nb">${pipe[2]}</span>` : part.trim() ? `<span class="pn-nb">${part}</span>` : part
}).join('')

export function needs(): string {
  return `<section class="pn-sec pn-tint pn-needs" aria-labelledby="pn-needs-title">
  <div class="pn-wrap pn-center">
    ${eyebrow('fuchsia', ['What you need'])}
    ${heading('pn-needs-title', 'Free to use.', 'Yours to host.')}
  </div>
  <div class="pn-wrap">
    <ol class="pn-need-grid">${cards.map(([when, what, why]) => `<li class="pn-card pn-need"><p class="pn-need-when">${when}</p><h3>${what}</h3><p>${why}</p></li>`).join('')}</ol>
    <ul class="pn-need-more">
      <li><b>Room</b><span>One site holds 1.75 MB of text, pictures and PDFs. That is about 45 pages and posts with 40 pictures made small for the web.</span></li>
      <li><b>AI help</b><span>Translations, picture descriptions and rewriting in the editor are off until you add your own OpenAI key. Everything else works without it.</span></li>
      <li class="is-next"><b>Next</b><span>Not in Pane yet: a daily test of your forms, a warning when a notice bounces, and booking blocks for Dial, Calendly and Acuity.</span></li>
    </ul>
    <div class="pn-term" aria-label="Start Pane on your computer">
      <div class="pn-term-dots" aria-hidden="true"><i></i><i></i><i></i></div>
      <pre><code><span class="pn-term-prompt" aria-hidden="true">$ </span>${words(START)}
<span class="pn-term-note"># ${words('installs rer, then gets and starts Pane on your computer')}</span>
<span class="pn-term-note"># ${words(ALTERNATIVE)}</span></code></pre>
      <button class="pn-copy" type="button" data-copy="${START}">Copy</button>
    </div>
  </div>
</section>`
}
