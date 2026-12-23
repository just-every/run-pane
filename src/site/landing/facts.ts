// 03 · Build: the business-facts form Naomi fills in, beside the private draft
// Pane writes from it (a home page, one page per service and the hours).
import { eyebrow, heading, ok, picture, tick } from './parts'

const answer = (label: string, value: string) => `<div class="pn-fact"><dt>${label}</dt><dd>${value}</dd></div>`
const chip = (text: string) => `<span class="pn-src">${text}</span>`

export function facts(): string {
  return `<section class="pn-sec pn-build" aria-labelledby="pn-build-title">
  <div class="pn-wrap">
    <div class="pn-split-head">
      <div>${eyebrow('leaf', ['Build', 'Brightside Yoga'])}${heading('pn-build-title', 'One form,', 'one whole site.')}</div>
      <p class="pn-lede">Naomi typed in her studio's name, what she offers, her prices and her hours. Pane drafted the pages from exactly that, with no AI account and nothing made up.</p>
    </div>
    <div class="pn-build-grid">
      <article class="pn-card pn-facts" aria-label="The business facts form">
        <h3 class="pn-card-title">Draft a site from your business facts</h3>
        <dl class="pn-fact-list">
          ${answer('Business name', 'Brightside Yoga')}
          ${answer('Service area', 'Asheville, NC')}
          ${answer('Service 1 · price', 'Drop-in class · 20.00')}
          ${answer('Service 2 · price', 'Ten classes · 170.00')}
          ${answer('Service 3 · price', 'Unlimited month · 129.00')}
          ${answer('Monday', '06:00-20:00')}
          ${answer('Saturday', '09:00-13:00')}
          ${answer('Sunday', 'Closed')}
        </dl>
        <p class="pn-fact-confirm">${tick('pn-tick-green')}<span>I confirm these facts are ready to use in the draft.</span></p>
        <span class="pn-btn-fu pn-fact-go">Create private draft</span>
      </article>
      <article class="pn-card pn-draft" aria-label="The drafted site">
        <h3 class="pn-card-title">Private draft · 5 pages</h3>
        <ul class="pn-tabs" aria-label="Drafted pages"><li class="is-on">Home</li><li>Drop-in class</li><li>Ten classes</li><li>Unlimited month</li><li>Hours and service area</li></ul>
        <div class="pn-draft-body">
          <div class="pn-draft-site">
            <div class="pn-draft-chips pn-draft-chips-top">${chip('Name · from the form')}${chip("Naomi's own picture")}</div>
            <div class="pn-yoga-site">
              <div class="pn-yoga-bar" aria-hidden="true"><span></span><i></i><i></i><i></i><i></i></div>
              <p class="pn-yoga-name">Brightside Yoga</p>
              <p class="pn-yoga-services">Services</p>
              <ul class="pn-yoga-list"><li>Drop-in class</li><li>Ten classes</li><li>Unlimited month</li></ul>
              ${picture('yoga', '', 200, 288, { className: 'pn-yoga-art' })}
            </div>
            <div class="pn-draft-chips pn-draft-chips-bottom">${chip('One page per service')}${chip('Hours on a page of their own')}</div>
          </div>
          <div class="pn-draft-notes">
            <p class="pn-note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4.5h18v15h-18z M3 16l5-5 4 4 3-3 6 6 M15.5 9.5a1.5 1.5 0 1 0 0-.01"/></svg><span>The draft marks where a photo goes. Naomi put in her own ${ok}</span></p>
            <p class="pn-note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5h18v13h-18z M3 6l9 7 9-7"/></svg><span>The draft has no contact page. Naomi added one with a form, her sixth page ${ok}</span></p>
            <p class="pn-note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2.5h8l4.5 4.5v14.5h-12.5z M14 2.5v4.5h4.5 M9 11h6 M9 14.5h6 M9 18h4"/></svg><span>Rather start from a layout? There are 40 templates.</span></p>
          </div>
        </div>
      </article>
    </div>
    <p class="pn-strip">Visitors never see a draft. The owner publishes it, or an agent the owner allows to</p>
  </div>
</section>`
}
