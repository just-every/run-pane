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
 const latestPage = latest => latest.site.pages.find(item => (item.id ?? item.slug) === id && !item.deleted)
 function adopt(revision) {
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
  gone: 'This page is deleted in the saved draft. To keep your changes, restore it in Page trash in another tab, then check again.',
  describe, comparison, adopt,
  report(summary) { if (note) cue.data = summary + ' ' },
  saved(revision) { form.dispatchEvent(new CustomEvent('panedraftsaved',{detail:revision})) },
 })
}
