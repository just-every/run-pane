import {siteStyleCss} from './site-styles'
import {adobeMarkup} from './adobe-fonts'
import {bodyLinkResolver} from './post-links'
import {brandHeader} from './brand'
import {tagMarkup} from './tags'
import {layoutCss,layoutMarkup} from '../../public/pane-layout.mjs'
import { customCodeMarkup, thankGoals } from './custom-code'
import { closedForm, formMarkup, replyPrompt, typedForm, type FormState } from './forms'
import { asksForEmail } from './reply-sentence'
import { businessMarkup } from './locale'
import { importedBody, opensWithHeadline } from './import-body'
import { pdfLink, pictureMarkup } from './imported-files'
import { knownVisitSources, visitMediums } from './visit-dimensions'
import { homeSlug, pagePath } from './pages'
import { isSpanishPage, publishedTranslation } from './page-translations'
import { goalsOnPage } from './goals'
import {editorPageUrl,referenceUrl} from './page-link-references'
import { pageExtras } from './page-extras'
import { renderNavigation, renderFooter } from './navigation'
import { embedMarkup } from './embeds'
import { analyticsMarkup } from './analytics'
import type { Site } from './model'
import { escape, hidden, key } from './ui/kit'

/** Paragraphs are separated by blank lines; line breaks inside one are kept. */
export const paragraphs = (body: string) => body.split(/\n\s*\n/).map(text => text.trim()).filter(Boolean)
/** Plain words for a visitor, in which a whole web address opens what it names. Closing punctuation belongs to the sentence. */
export const plainWords = (text: string) => text.split(/(https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/).map((part, index) => index % 2 ? `<a href="${escape(part)}">${escape(part)}</a>` : escape(part)).join('')

/** Resolve from the address the browser opened, including a revision without a page suffix. */
export function previewPageUrl(pathname: string) {
  const [, , revisionId, ...path] = pathname.split('/')
  const prefix = path.length > 1 ? '../'.repeat(path.length - 1) : revisionId && !path.length ? `./${revisionId}/` : './'
  return (slug: string) => prefix + slug.split('/').map(encodeURIComponent).join('/')
}

/**
 * One business page. `live` is the published site at /site; `preview` is a
 * revision at /preview/<id>/<slug> under the draft banner; `frame` is the same
 * page inside the editor's desktop preview, linking back to the editor.
 * `quiet` is a visitor who sends Global Privacy Control or Do Not Track.
 */
export function publicPage(site: Site, slug: string, mode: 'live' | 'preview' | 'frame', gpc = false, quiet = false, turnstileKey?: string | null, formState?: FormState, fontBase?:string, renderProof?: string, places = ''): string {
  const page = site.pages.find(candidate => candidate.slug === slug && !candidate.deleted)
  const pageUrl = mode === 'preview' ? previewPageUrl(fontBase ?? '') : (value: string) => mode === 'frame' ? `/app?page=${encodeURIComponent(value)}` : pagePath(site,value)
  const words = mode === 'frame' ? escape : plainWords
  let body = page?.importedHtml ? importedBody(page.importedHtml,{navigation:mode!=='live',prefixIds:mode==='frame'?'pn-imported-':'',picture:pictureMarkup(site,mode==='live'?(id,width)=>pagePath(site,slug)+'?pane-image='+id+'&width='+width:undefined),link:old=>{
   const href=pdfLink(site,old)
   if(!/^\/site(?:[/?#]|$)/.test(href)||mode==='live')return href
   const url=new URL(href,'https://destination.invalid'),target=site.pages.find(candidate=>pagePath(site,candidate.slug)===url.pathname)
   return target?pageUrl(target.slug)+url.search+(mode==='frame'&&url.hash?'#pn-imported-'+url.hash.slice(1):url.hash):href
  }}) : (page ? paragraphs(page.body) : []).map(paragraph => `<p>${words(paragraph)}</p>`).join('')
  if(page?.sections){
    const resolve=bodyLinkResolver(site,mode,slug)
    const resolveLink=(href:string)=>{
      // Use the same page path as the page picker. The draft preview maps
      // it to this revision from both the front page and nested pages.
      if(mode==='preview'&&href.startsWith('page:'))return referenceUrl(site,href)??undefined
      const url=resolve(href)
      return mode==='frame'&&url?editorPageUrl(site,url):url
    }
    body=`<style data-pane-layout>${layoutCss(page.sections)}</style>${layoutMarkup(page.sections,mode==='live'?(id:string,width:number)=>pagePath(site,slug)+'?pane-image='+encodeURIComponent(id)+'&width='+width:undefined,site.media,{resolveLink,embedMarkup:embed=>embedMarkup(embed,mode==='live',gpc||quiet)})}`
  }
  if (page?.layout && !page.importedHtml) body = paragraphs(page.body).map(paragraph => {
   const [heading,...lines] = paragraph.split('\n'), text = lines.map(line=>`<p>${words(line)}</p>`).join('')
   return page.layout === 'faq' ? `<details><summary>${escape(heading)}</summary>${text}</details>` : `<section><h2>${escape(heading)}</h2>${text}</section>`
  }).join('')
  const form=typedForm(site,slug),closed=mode==='live'&&turnstileKey===null
  // Live words are shown only together with the proof that records them.
  const sentence = page && asksForEmail(site,page) && (mode !== 'live' || renderProof) ? page.replySentence : undefined
  const contact = form ? formMarkup(form,pagePath(site,slug),slug,mode==='live',turnstileKey,formState,renderProof,sentence) : (slug === 'contact'||page?.kind==='contact') && page ? closed ? closedForm('Send a message') : `<section class="contact-section" aria-label="Send a message"><h2>Send a message</h2>${mode === 'preview' ? '<p class="notice">This is a draft preview. Contact messages can be sent from the live website.</p>' : ''}<form method="post" action="${escape(pagePath(site,slug))}" class="contact-form"${mode==='live' ? ` data-turnstile-key="${escape(turnstileKey??'')}" data-form="${escape(slug)}"` : ''}>${key()}${renderProof?hidden('pane-render',renderProof):''}${mode === 'live' ? '<input type="hidden" name="attribution">' : ''}<fieldset${mode === 'live' ? '' : ' disabled'}><label>Your name<input name="name" required maxlength="120" autocomplete="name"></label><label>Email address<input type="email" name="email" required maxlength="254" autocomplete="email"></label><label>Message<textarea name="message" rows="6" required maxlength="5000"></textarea></label><div class="honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabindex="-1" autocomplete="off"></label></div>${mode==='live'?'<p class="help">Sending uses Cloudflare Turnstile to prevent spam without image puzzles.</p><div data-turnstile-slot></div><p role="status" data-verification-status></p>':''}${replyPrompt(sentence)}<button type="submit"${sentence?' aria-describedby="reply-sentence"':''}>Send message</button></fieldset></form></section>` : ''
  const banner = mode === 'preview' ? '<div class="preview-banner" role="region" aria-label="Draft preview"><img src="/brand/mark.svg" alt="" width="34" height="25"><strong>Draft preview</strong><span>This revision is not the live website.</span><a href="/app">Back to workspace</a></div>' : ''
  const tracker = mode === 'live' && !quiet && !gpc ? `<script src="/pane-tracker.js" ${renderProof ? 'data-render="' + escape(renderProof) + '" ' : ''}data-sources="${escape(JSON.stringify(knownVisitSources))}" data-mediums="${escape(JSON.stringify(visitMediums))}" data-campaigns="${escape(JSON.stringify(site.analyticsCampaigns ?? []))}" data-goals="${escape(JSON.stringify(goalsOnPage(site.goals, slug)))}" data-page="${escape(slug)}" defer></script>` : ''
  // An imported page that opens with its own headline never showed its name, such as Home, above it.
  const ownHeadline=mode!=='frame'&&opensWithHeadline(page?.importedHtml)&&![...(site.blogPosts??[]),...(site.posts??[])].some(post=>post.id===page?.id)
  const footer = renderFooter(site,pageUrl)
  const pair = mode === 'live' && page ? publishedTranslation(site,page) : undefined
  const languageSwitcher = pair && page ? (isSpanishPage(page)
    ? `<nav aria-label="Idioma"><a href="${escape(pageUrl(pair.english.slug))}" hreflang="en" lang="en">English</a></nav>`
    : `<nav aria-label="Language"><a href="${escape(pageUrl(pair.spanish.slug))}" hreflang="es" lang="es">Español</a></nav>`) : ''
  return `${banner}${mode!=='live'?adobeMarkup(site.styles):''}${site.styles&&mode!=='live'?`<style data-pane-layout>${siteStyleCss(site.styles,fontBase??pagePath(site,slug))}</style>`:''}<div class="public-site"${site.styles?' data-site-styles':''}><div class="public-shell"><header class="public-header"><a class="public-brand"${site.brand?.logo?' data-tip="Website home"':''} href="${mode==='frame'&&site.posts?.some(post=>post.content.id===page?.id)?'/site':pageUrl(homeSlug(site)!)}">${brandHeader(site)}</a>${renderNavigation(site,slug,pageUrl)}${languageSwitcher}</header><${mode === 'frame' ? 'div' : 'main'} class="public-main${(slug === 'contact'||page?.kind==='contact') ? ' public-contact' : ''}"${mode === 'frame' ? '' : ' id="main"'}><div class="public-copy"><div class="eyebrow">${escape(site.name)}</div>${ownHeadline?'':`<h1>${escape(page?.title ?? 'Page not found')}</h1>`}${slug === homeSlug(site) && site.description ? `<p class="public-description">${escape(site.description)}</p>` : ''}<div class="public-content">${page?.policyStarter?'<p class="notice">Starter for owner review — not legal advice.</p>':''}${page ? body+businessMarkup(site,page) : '<p>This page is not available.</p>'}${page ? pageExtras(page,mode==='live',site,mode==='frame') : ''}${page ? customCodeMarkup(site,page,mode==='live',quiet||gpc) : ''}${tagMarkup(site,mode==='live',quiet||gpc)}${page?.embed ? embedMarkup(page.embed, mode === 'live', gpc) : ''}</div></div>${places}${contact}</${mode === 'frame' ? 'div' : 'main'}>${footer}</div></div>${page?.sections?'<link rel="stylesheet" href="/pane-gallery.css"><script type="module" src="/pane-gallery.mjs"></script><script type="module" src="/pane-reading-order.mjs"></script>':''}${mode !== 'frame' ? '<script src="/pane-tooltip.js" defer></script>' : ''}${mode === 'live' ? `${tracker}${page?.embed||page?.sections?.some(section=>section.blocks.some(block=>block.kind==='video')) ? '<script src="/pane-embeds.js" defer></script>' : ''}${contact&&!closed ? '<script src="/pane-turnstile.js" defer></script>' : ''}${form&&!closed?'<script src="/pane-forms.js" defer></script>':''}${analyticsMarkup(site.analytics, quiet, slug, page ? thankGoals(site,page) : [])}` : ''}`
}
