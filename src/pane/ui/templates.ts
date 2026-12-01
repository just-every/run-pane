import {templates,templateCategories,templatePreviewPath,templateReviewPath,templateSwitch} from '../templates'
import {activePages,pagePath} from '../pages'
import type {Dashboard,Revision} from '../model'
import {escape,form,hidden,key} from './kit'

export function templateCatalog(data:Dashboard):string {
 const current = data.draft ?? data.live
 const switching = current && data.role === 'owner'
 const currentName = templates.find(template => template.id === current?.site.template)?.name
 const title = switching ? 'Switch templates' : 'Choose a starting template'
 const intro = switching
  ? 'Preview a new design using the content in your latest draft. Review what keeps its layout before saving the switch.'
  : '40 editable starting points for your business. Replace the sample content, preview, then publish when you are ready.'
 return `<div class="screen-head"><div><h1>${title}</h1><p>${intro}</p></div></div>
 ${switching ? `<p>Current design · ${escape(currentName ?? 'Original layout')}</p>` : current ? '<p class="notice">The owner can switch the existing site to another template.</p>' : ''}
 <nav class="template-categories" aria-label="Template categories">${templateCategories.map(category=>`<a href="#category-${category.id}">${escape(category.name)}</a>`).join('')}</nav>
 ${templateCategories.map(category=>`<section id="category-${category.id}" aria-labelledby="title-${category.id}" data-template-category="${category.id}"><h2 id="title-${category.id}">${escape(category.name)}</h2><div class="template-grid">${templates.filter(template=>template.category===category.id).map(template=>{
  const action = switching
   ? current.site.template === template.id ? '<p>Current design</p>' : `<a class="button secondary" href="${escape(templateReviewPath(current.id,template.id))}">Preview ${escape(template.name)}</a>`
   : current ? '' : `<p>Home · ${escape(template.offering)} · Visit and contact</p><details><summary>Start with ${escape(template.name)}</summary><p>This creates three unpublished pages. Every section, text block and destination is editable in the visual canvas.</p><form method="post" action="/app/templates/start">${key()}<input type="hidden" name="template" value="${template.id}"><label>Your business name<input name="name" required maxlength="120" autocomplete="organization"></label><button type="submit" class="secondary">Create draft site</button></form></details>`
  return `<article class="card template-card" data-template-id="${template.id}"><div class="template-sample template-sample-${template.variant}" aria-hidden="true"><span></span><div><i></i><i></i><i></i></div><b></b></div><h3>${escape(template.name)}</h3>${action}</article>`
 }).join('')}</div></section>`).join('')}`
}

export function templateReview(base:Revision, result:ReturnType<typeof templateSwitch>):string {
 const {template,retained,site} = result
 const preview = (slug:string) => templatePreviewPath(base.id,template.id,slug)
 const items = site.collections?.flatMap(collection => collection.items.map(item => ({
  title: item.title, slug: collection.prefix + '/' + item.slug,
 }))) ?? []
 return `<div class="screen-head"><div><h1>Preview ${escape(template.name)}</h1><p>See how your existing pages look in this design. Saving creates an unpublished draft for your approval.</p></div></div>
 <section class="card"><h2>Content keeping its layout</h2>
 ${retained.length ? `<p>These parts could not be placed in the new template’s sections. They stay in their current locations.</p><ul>${retained.map(item=>`<li><a href="${escape(preview(item.slug))}">${escape(item.title)}</a> · ${escape(item.label)}. ${escape(item.reason)}</li>`).join('')}</ul>` : '<p>All page sections fit the new template.</p>'}
 <p>Page addresses, collection items, images and forms carry over.</p></section>
 <section class="card"><h2>Preview pages</h2><ul>${activePages(site).map(page=>`<li><a href="${escape(preview(page.slug))}">${escape(page.title)}</a> <small>${escape(pagePath(site,page.slug))}</small></li>`).join('')}</ul>
 ${items.length ? `<details><summary>Preview collection items</summary><ul>${items.map(item=>`<li><a href="${escape(preview(item.slug))}">${escape(item.title)}</a> <small>${escape(pagePath(site,item.slug))}</small></li>`).join('')}</ul></details>` : ''}</section>
 <div class="actions">${form('/app/templates/switch',hidden('base',base.id)+hidden('template',template.id),'Save as draft','primary')}<a class="button secondary" href="/app/templates">Choose another template</a></div>`
}
