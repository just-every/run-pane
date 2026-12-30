import {autosave} from './pane-draft.mjs'

for (const form of document.querySelectorAll('form[data-autosave]')) {
 const bar = document.querySelector('[data-live]'), note = bar?.querySelector('[data-publication-note]')
 // Leave the publication context and its preview link intact while editing.
 const cue = document.createTextNode('')
 note?.prepend(cue)
 // Keep the original links. Updating pathname makes href absolute, and the
 // publication note can remove a clicked link while navigation is waiting.
 const previews = document.querySelectorAll('a[href^="/preview/"]')
 const slug = form.elements.slug?.value, id = form.elements.pageId?.value ?? slug
 const title = form.elements['page.' + slug + '.title'], text = form.elements['page.' + slug + '.body']
 // "Start your site" shows every page at once and names its fields by page, whatever address the page has now.
 const starting = form.elements.fieldNames?.value === 'page-id'
 function startValues({site}) {
  const values = new Map([['name', {value: site.name}], ['description', {value: site.description}]])
  for (const page of site.pages) if (!page.deleted) {
   const name = 'page.' + (page.id ?? page.slug)
   values.set(name + '.title', {value: page.title})
   // Words arranged on the canvas or imported are only shown here, as in the page editor.
   values.set(name + '.body', {value: page.body, readOnly: Boolean(page.sections || page.importedHtml)})
  }
  return values
 }
 const latestPage = latest => latest.site.pages.find(item => (item.id ?? item.slug) === id && !item.deleted)
 // Links, previews and the other forms on this screen name pages by address.
 const structure = form.elements.structure
 const addresses = new Map(structure ? JSON.parse(structure.defaultValue).pages.map(page => [page.id, page.slug]) : [[id, slug]])
 function follow({pages}) {
  const moved = new Map()
  for (const page of pages) {
   const key = page.id ?? page.slug, old = addresses.get(key)
   if (!page.deleted && old !== undefined && old !== page.slug) moved.set(old, page.slug)
   addresses.set(key, page.slug)
  }
  if (!moved.size) return
  const at = href => {
   const url = new URL(href), page = url.searchParams.get('page'), [, preview, address] = url.pathname.match(/^(\/preview\/[^/]+\/)(.+)$/) ?? []
   if (moved.has(page)) url.searchParams.set('page', moved.get(page))
   if (preview) url.pathname = preview + (moved.get(decodeURIComponent(address)) ?? decodeURIComponent(address)).split('/').map(encodeURIComponent).join('/')
   return url.href
  }
  for (const link of document.querySelectorAll('a[href*="page="],a[href*="/preview/"]')) if (link.origin === location.origin && /^\/(app|preview)\b/.test(link.pathname)) link.href = at(link.href)
  for (const field of document.querySelectorAll('input[name=slug]')) if (field.form !== form && moved.has(field.value)) field.value = moved.get(field.value)
  for (const panel of document.querySelectorAll('[data-ai-assist]')) panel.dataset.slug = moved.get(panel.dataset.slug) ?? panel.dataset.slug
  // Reload and Back return to the page itself, not to whatever has its old address.
  if (at(location.href) !== location.href) history.replaceState(history.state, '', at(location.href))
 }
 function adopt(revision) {
  follow(revision.site)
  if (bar && bar.dataset.live !== revision.id) {
   const action = bar.querySelector('[data-publication-action]')
   if (action) action.hidden = false
   const badge = document.querySelector('.pagebar .pill-state')
   if (badge) badge.textContent = 'Draft'
   if (note) note.replaceChildren(cue, 'The owner approves publication.')
  }
  for (const field of document.querySelectorAll('form[action="/app/page-request-review"] input[name=base],form[action="/app/component-create"] input[name=base]')) field.value = revision.id
  for (const action of document.querySelectorAll('form[action="/app/page-publish"]')) action.hidden = true
  // Publication and preview actions must follow the saved draft, never a stale revision.
  for (const field of document.querySelectorAll('form[action="/app/publish"] input[name=revision]')) field.value = revision.id
  for (const link of previews) link.pathname = link.pathname.replace(/^\/preview\/[^/]+/, '/preview/' + revision.id)
 }
 function describe(latest) {
  const page = latestPage(latest)
  // Matching words alone say nothing about the rest of this form.
  if (!page || !title || !text) return 'Compare the saved version below with your fields.'
  return page.title === title.value && page.body === text.value
   ? 'The title and text match this tab. Check your other fields too.'
   : 'The saved title or text differs from this tab.'
 }
 function comparison(latest) {
  const page = latestPage(latest)
  const words = page ? page.title + '\n\n' + page.body + '\n\nFull draft\n' : ''
  return words + JSON.stringify(latest.site, null, 2)
 }
 autosave(form, {
  saveURL: '/app/autosave', readURL: '/api/pane', filename: 'page-draft.json', submitSaved: true,
  revision(result, reading) {
   const draft = reading ? result.draft : result
   if (reading && draft === null) return null
   if (typeof draft?.id === 'string' && draft.id && Array.isArray(draft.site?.pages)) return draft
  },
  // The same page in the newer draft, wherever it lives now.
  address(latest) {
   const page = latestPage(latest), url = new URL(location.href)
   if (id !== undefined && !page) return
   if (page) url.searchParams.set('page', page.slug)
   return url
  },
  ...(starting ? {values: startValues} : {}),
  gone: starting
   ? 'Something you changed here has no place in the saved draft: its page was deleted, or its text is now edited on the canvas. Undo that change, or restore the page in Page trash in another tab, then check again.'
   : 'This page is deleted in the saved draft. To keep your changes, restore it in Page trash in another tab, then check again.',
  describe, comparison, adopt,
  report(summary) { if (note) cue.data = summary + ' ' },
  saved(revision) { form.dispatchEvent(new CustomEvent('panedraftsaved',{detail:revision})) },
 })
}
