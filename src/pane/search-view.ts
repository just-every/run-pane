import { socialCard, socialDefaults, socialPreviewImagePath } from './brand'
import { activePages, pagePath } from './pages'
import type { Page, Revision } from './model'
import { escape, hidden, key } from './ui/kit'
import { searchCheckView } from './search-checks'
import { socialNetworks } from './search-settings'

function socialControls(draft: Revision, page: Page) {
 const {site} = draft, defaults = socialDefaults(site, page), imagePath = socialPreviewImagePath(draft.id)
 const labels = {og: 'Open Graph', x: 'X'}
 return `<details class="search-social" data-social-settings data-page-title="${escape(defaults.title)}" data-page-description="${escape(defaults.description)}" data-brand-image="${site.brand?.social ? escape(imagePath) : ''}" data-brand-alt="${escape(site.name)}">
 <summary>Social cards</summary><p>Clear a field to use its default. Images come from the media library.</p>
 ${socialNetworks.map(network => {
  const name = labels[network], prefix = `${page.slug}.${network}`, settings = page.search?.social?.[network], card = socialCard(site, page, network)
  const options = (site.media ?? []).map(asset => `<option value="${escape(asset.id)}" data-alt="${escape(asset.image.alt)}"${settings?.image === asset.id ? ' selected' : ''}>${escape(asset.name)}</option>`).join('')
  const image = card.image ? socialPreviewImagePath(draft.id, settings?.image) : undefined
  return `<fieldset data-social-card><legend>${name}</legend>
   <label>${name} title<input data-social-title name="${prefix}.title" maxlength="120" value="${escape(settings?.title)}"></label>
   <label>${name} description<textarea data-social-description name="${prefix}.description" maxlength="500" rows="3">${escape(settings?.description)}</textarea></label>
   <div class="field"><label for="${prefix}.image">${name} image</label><select id="${prefix}.image" data-social-image name="${prefix}.image"><option value="">${site.brand?.social ? 'Use brand social image' : 'No brand social image'}</option>${options}</select></div>
   <section class="search-social-preview" aria-label="${name} preview">
    <img data-card-image data-image-path="${escape(imagePath)}" alt="${escape(card.image?.alt)}" loading="lazy"${image ? ` src="${escape(image)}"` : ' hidden'}>
    <div><strong data-card-title>${escape(card.title)}</strong><p data-card-description>${escape(card.description)}</p></div>
   </section>
  </fieldset>`
 }).join('')}</details>`
}

export function searchView(draft: Revision, origin: string, notice: string, canSettings = true): string {
 const site = draft.site
 return `<link rel="stylesheet" href="/pane-search.css"><main id="main" class="search-settings"><p><a href="/app/sites">Back to Sites</a></p><h1>Search settings</h1><p>Prepare a draft, then preview and approve it from Sites. Search titles and descriptions default to the site name and description when left empty.</p>${notice ? `<p class="notice" role="status">${escape(notice)}</p>` : ''}${searchCheckView(site)}<form method="post" action="/app/search" class="edit-form">${key()}${hidden('base', draft.id)}${activePages(site).map(page => {
 const search = page.search ?? {}, title = search.title || site.name, description = search.description || site.description
 return `<section class="card" data-search-page><h2>${escape(page.title)}</h2><p>${escape(pagePath(site,page.slug))}</p><label>Search title for ${escape(page.title)}<input data-page-search-title id="search-${page.slug}-title" name="${page.slug}.title" value="${escape(search.title)}" maxlength="120"></label><div class="field"><label for="search-${page.slug}-description">Search description for ${escape(page.title)}</label><textarea data-page-search-description id="search-${page.slug}-description" name="${page.slug}.description" maxlength="500" rows="3">${escape(search.description)}</textarea></div><label>Canonical URL for ${escape(page.title)}<input type="url" name="${page.slug}.canonical" value="${escape(search.canonical)}" placeholder="${escape(origin + pagePath(site,page.slug))}" maxlength="2048"></label><label><input id="search-${page.slug}-noindex" type="checkbox" name="${page.slug}.noindex"${search.noindex ? ' checked' : ''}> Keep ${escape(page.title)} out of search results</label><div aria-label="Search preview for ${escape(page.title)}"><h3>${escape(title)}</h3><p>${escape(search.canonical || origin + pagePath(site,page.slug))}</p><p>${escape(description)}</p></div>${socialControls(draft,page)}</section>`
 }).join('')}${canSettings?`<section class="card"><h2>Robots rules</h2><p>Served at <a href="/robots.txt">/robots.txt</a> after publication. These crawler instructions do not restrict access to a page.</p><div class="field"><label for="search-robots">robots.txt</label><textarea id="search-robots" name="robots" maxlength="10000" rows="5">${escape(site.robots ?? 'User-agent: *\nAllow: /site\n')}</textarea></div></section>`:''}<button type="submit">Prepare search draft</button></form><p><a href="/sitemap.xml">View published sitemap</a></p></main><script type="module" src="/pane-social-cards.mjs"></script>`
}
