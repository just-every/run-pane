import {siteStyleCss} from './site-styles'
import {adobeMarkup} from './adobe-fonts'
import {bodyLinkResolver} from './post-links'
import {brandHeader} from './brand'
import {tagMarkup} from './tags'
import {layoutCss,layoutMarkup} from '../../public/pane-layout.mjs'
import { customCodeMarkup } from './custom-code'
import { formMarkup, typedForm, type FormState } from './forms'
import { businessMarkup } from './locale'
import { importedBody } from './import-body'
import { knownVisitSources, visitMediums } from './visit-dimensions'
import { homeSlug, pageId, pagePath } from './pages'
import { holidayClosureBanner, holidayClosureLabel, type HolidayClosure } from './schedules'
import { goalsOnPage } from './goals'
import { pageExtras } from './page-extras'
import { renderNavigation, renderFooter } from './navigation'
import { embedMarkup } from './embeds'
import { analyticsMarkup } from './analytics'
import type { Site } from './model'
import { escape, form as actionForm, hidden, key } from './ui/kit'

/** Paragraphs are separated by blank lines; line breaks inside one are kept. */
export const paragraphs = (body: string) => body.split(/\n\s*\n/).map(text => text.trim()).filter(Boolean)

/**
 * One business page. `live` is the published site at /site; `preview` is a
 * revision at /preview/<id>/<slug> under the draft banner; `frame` is the same
 * page inside the editor's desktop preview, linking back to the editor.
 * `quiet` is a visitor who sends Global Privacy Control or Do Not Track.
 */
export function publicPage(site: Site, slug: string, mode: 'live' | 'preview' | 'frame', gpc = false, quiet = false, turnstileKey?: string, formState?: FormState, fontBase?:string, options:{now?:number;closure?:HolidayClosure;approveRevision?:string}={}): string {
  const page = site.pages.find(candidate => candidate.slug === slug && !candidate.deleted)
  const id = page && pageId(page), active = options.closure
  const closedToday = active !== undefined && active.page === id
  const closures = mode === 'live' ? (closedToday ? [active] : []) : site.automations?.closures?.filter(closure => closure.page === id) ?? []
  const holidayHours = closures.length ? `<section aria-label="Holiday hours"><h2>Holiday hours</h2>${closures.map(({date}) => `<p>Closed <time datetime="${escape(date)}">${escape(holidayClosureLabel(site,date))}</time></p>${mode==='live'?'':`<p>Scheduled banner: ${escape(holidayClosureBanner(site,date))}</p>`}`).join('')}<p>These dates override regular opening hours (${escape(site.automations!.timeZone)}).</p></section>` : ''
  const pageUrl = (value: string) => mode === 'preview' ? `./${encodeURIComponent(value)}` : mode === 'frame' ? `/app?page=${encodeURIComponent(value)}` : pagePath(site,value)
  let body = page?.importedHtml ? importedBody(page.importedHtml,{navigation:mode!=='live',prefixIds:mode==='frame'?'pn-imported-':'',link:href=>{
   if(!/^\/site(?:[/?#]|$)/.test(href)||mode==='live')return href
   const url=new URL(href,'https://destination.invalid'),target=site.pages.find(candidate=>pagePath(site,candidate.slug)===url.pathname)
   return target?pageUrl(target.slug)+url.search+(mode==='frame'&&url.hash?'#pn-imported-'+url.hash.slice(1):url.hash):href
  }}) : (page ? paragraphs(page.body) : []).map(paragraph => `<p>${escape(paragraph)}</p>`).join('')
  if(page?.sections)body=`<style data-pane-layout>${layoutCss(page.sections)}</style>${layoutMarkup(page.sections,mode==='live'?(id:string,width:number)=>pagePath(site,slug)+'?pane-image='+encodeURIComponent(id)+'&width='+width:undefined,site.media,{resolveLink:bodyLinkResolver(site,mode,slug),embedMarkup:embed=>embedMarkup(embed,mode==='live',gpc||quiet)})}`
  if (page?.layout && !page.importedHtml) body = paragraphs(page.body).map(paragraph => {
   const [heading,...lines] = paragraph.split('\n'), text = lines.map(line=>`<p>${escape(line)}</p>`).join('')
   return page.layout === 'faq' ? `<details><summary>${escape(heading)}</summary>${text}</details>` : `<section><h2>${escape(heading)}</h2>${text}</section>`
  }).join('')
  const form=typedForm(site,slug)
  const contact = form ? formMarkup(form,pagePath(site,slug),mode==='live',turnstileKey,formState) : (slug === 'contact'||page?.kind==='contact') && page ? `<section class="contact-section" aria-label="Send a message"><h2>Send a message</h2>${mode === 'preview' ? '<p class="notice">This is a draft preview. Contact messages can be sent from the live website.</p>' : ''}<form method="post" action="${escape(pagePath(site,slug))}" class="contact-form"${mode==='live' ? ` data-turnstile-key="${escape(turnstileKey??'')}" data-form="${escape(slug)}"` : ''}>${key()}${mode === 'live' ? '<input type="hidden" name="attribution">' : ''}<fieldset${mode === 'live' ? '' : ' disabled'}><label>Your name<input name="name" required maxlength="120" autocomplete="name"></label><label>Email address<input type="email" name="email" required maxlength="254" autocomplete="email"></label><label>Message<textarea name="message" rows="6" required maxlength="5000"></textarea></label><div class="honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabindex="-1" autocomplete="off"></label></div>${mode==='live'?'<p class="help">Sending uses Cloudflare Turnstile to prevent spam without image puzzles.</p><div data-turnstile-slot></div><p role="status" data-verification-status></p>':''}<button type="submit">Send message</button></fieldset></form></section>` : ''
  const approval = options.approveRevision ? actionForm('/app/publish',hidden('revision',options.approveRevision),'Approve & publish this site revision','primary') : ''
  const banner = mode === 'preview' ? `<div class="preview-banner"><img src="/brand/mark.svg" alt="" width="34" height="25"><strong>Draft preview</strong><span>This revision is not the live website.</span>${approval}<a href="/app?page=${encodeURIComponent(slug)}">Back to workspace</a></div>` : ''
  const footer = renderFooter(site,pageUrl)
  return `${banner}${mode!=='live'?adobeMarkup(site.styles):''}${site.styles&&mode!=='live'?`<style data-pane-layout>${siteStyleCss(site.styles,fontBase??pagePath(site,slug))}</style>`:''}<div class="public-site"${site.styles?' data-site-styles':''}><div class="public-shell"><header class="public-header"><a class="public-brand"${site.brand?.logo?' data-tip="Website home"':''} href="${mode==='frame'&&site.posts?.some(post=>post.content.id===page?.id)?'/site':pageUrl(homeSlug(site)!)}">${brandHeader(site)}</a>${renderNavigation(site,slug,pageUrl)}</header><${mode === 'frame' ? 'div' : 'main'} class="public-main${(slug === 'contact'||page?.kind==='contact') ? ' public-contact' : ''}"${mode === 'frame' ? '' : ' id="main"'}><div class="public-copy"><div class="eyebrow">${escape(site.name)}</div><h1>${escape(page?.title ?? 'Page not found')}</h1>${slug === homeSlug(site) && site.description ? `<p class="public-description">${escape(site.description)}</p>` : ''}<div class="public-content">${page?.policyStarter?'<p class="notice">Starter for owner review — not legal advice.</p>':''}${page ? holidayHours+body+businessMarkup(site,page,options.now,closedToday) : '<p>This page is not available.</p>'}${page ? pageExtras(page,mode==='live',site) : ''}${page ? customCodeMarkup(site,page,mode==='live',quiet||gpc) : ''}${tagMarkup(site,mode==='live',quiet||gpc)}${page?.embed ? embedMarkup(page.embed, mode === 'live', gpc) : ''}</div></div>${contact}</${mode === 'frame' ? 'div' : 'main'}>${footer}</div></div>${page?.sections?'<link rel="stylesheet" href="/pane-gallery.css"><script type="module" src="/pane-gallery.mjs"></script><script type="module" src="/pane-reading-order.mjs"></script>':''}${mode !== 'frame' ? '<script src="/pane-tooltip.js" defer></script>' : ''}${mode === 'live' ? `<script src="/pane-tracker.js" data-sources="${escape(JSON.stringify(knownVisitSources))}" data-mediums="${escape(JSON.stringify(visitMediums))}" data-campaigns="${escape(JSON.stringify(site.analyticsCampaigns ?? []))}" data-goals="${escape(JSON.stringify(goalsOnPage(site.goals, slug)))}" data-page="${escape(slug)}" defer></script>${page?.embed||page?.sections?.some(section=>section.blocks.some(block=>block.kind==='video')) ? '<script src="/pane-embeds.js" defer></script>' : ''}${contact ? '<script src="/pane-turnstile.js" defer></script>' : ''}${form?'<script src="/pane-forms.js" defer></script>':''}${analyticsMarkup(site.analytics, quiet)}` : ''}`
}
