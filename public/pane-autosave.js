// Drafts use the same native session, origin checks and immutable revisions as Prepare.
for (const form of document.querySelectorAll('form[data-autosave]')) {
 const fields = [...form.querySelectorAll('input[name]:not([type=hidden]), textarea[name], select[name]')]
 const state = () => Object.fromEntries(fields.map(field => [field.name, field.value]))
 const signature = value => JSON.stringify(value)
 const status = form.querySelector('[data-save-status]'), conflict = form.querySelector('[data-conflict]')
 const undo = form.querySelector('[data-undo]'), redo = form.querySelector('[data-redo]')
 const bar = document.querySelector('[data-live]'), note = bar?.querySelector('[data-publication-note]')
 // Leave the publication context and its preview link intact while editing.
 const cue = document.createTextNode('')
 note?.prepend(cue)
 // Keep the original links. Updating pathname makes href absolute, and the
 // publication note can remove a clicked link while navigation is waiting.
 const previews = document.querySelectorAll('a[href^="/preview/"]')
 let base = form.querySelector('[name=base]')
 if (!base) { base = document.createElement('input'); base.type = 'hidden'; base.name = 'base'; form.append(base) }
 let history = [state()], index = 0, saved = signature(state()), timer, pending, latest, blocked = false
 const isSaved = () => !pending && !blocked && signature(state()) === saved
 const buttons = () => { undo.disabled = index === 0; redo.disabled = index === history.length - 1 }
 function report(summary, detail) {
  const message = detail ? summary + ' ' + detail : summary
  if (status.textContent !== message) status.textContent = message
  if (note) cue.data = summary + ' '
 }
 function reportChanges(unchanged) {
  if (unchanged) report('Draft saved.', 'Not published.')
  else report('Unsaved changes.')
 }
 function changed(record = true) {
  if (record && signature(state()) !== signature(history[index])) { history = history.slice(0, index + 1); history.push(state()); index++ }
  buttons(); clearTimeout(timer)
  if (blocked) return
  const unchanged = isSaved()
  reportChanges(unchanged)
  if (!pending && !unchanged) timer = setTimeout(save, 600)
 }
 function restore(value) {
  for (const field of fields) if (field.tagName !== 'SELECT') field.value = value[field.name] ?? ''
  // Restore revision data before rebuilding choices that depend on that data.
  form.dispatchEvent(new Event('draftrestore'))
  for (const field of fields) if (field.tagName === 'SELECT') field.value = value[field.name] ?? ''
  changed(false)
 }
 function adopt(revision) {
  base.value = revision.id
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
 function save() {
  clearTimeout(timer)
  if (pending) return pending
  if (blocked) return false
  if (isSaved()) return true
  if (!form.checkValidity()) { report('Complete the required fields to save your draft.'); return false }
  pending = write().finally(() => { pending = null })
  return pending
 }
 async function write() {
  const sent = signature(state()), body = new FormData(form)
  // Once sent, this write may commit even if we lose the response. Undoing to
  // the old value is no longer evidence that the draft is saved.
  saved = null
  report('Saving draft…')
  try {
   const response = await fetch('/app/autosave', {method: 'POST', body, headers: {Accept: 'application/json'}})
   const result = await response.json()
   if (response.status === 409) {
    blocked = true; latest = result.latest; conflict.hidden = false
    const slug = form.elements.slug?.value
    const other = latest?.site.pages.find(page => page.slug === slug)
    form.querySelector('[data-latest]').textContent = form.querySelector('[name=structure], [name=sections]') ? JSON.stringify(latest?.site, null, 2) : other ? [latest.site.name, latest.site.description, other.title, other.body].join('\n\n') : JSON.stringify(latest?.site, null, 2)
    report('Conflict: your changes have not replaced the newer draft.', 'Compare both versions.')
    return false
   }
   if (!response.ok) throw Error(result.error ?? 'Draft could not be saved.')
   adopt(result); saved = sent
   form.dispatchEvent(new CustomEvent('panedraftsaved',{detail:result}))
   const unchanged = signature(state()) === sent
   reportChanges(unchanged)
   if (!unchanged) timer = setTimeout(save, 600)
   return true
  } catch (error) {
   report('Draft not saved.', error.message || 'Check your connection, then edit or prepare again.')
   return false
  }
 }
 // Each acknowledgement supplies the base for any edit made while waiting.
 async function flush() {
  while (!isSaved()) {
   if (!(await save())) return false
  }
  return true
 }
 for (const field of fields) field.addEventListener('input', () => changed())
 undo.addEventListener('click', () => { if (index) restore(history[--index]) })
 redo.addEventListener('click', () => { if (index < history.length - 1) restore(history[++index]) })
 form.querySelector('[data-copy]').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state(), null, 2)], {type: 'application/json'}))
  const link = document.createElement('a'); link.href = url; link.download = 'page-draft.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
 })
 form.querySelector('[data-merge]').addEventListener('click', () => {
  if (!latest) return
  adopt(latest); blocked = false; conflict.hidden = true; save()
 })
 form.querySelector('[data-load]').addEventListener('click', () => {
  // Explicitly discard only after the visitor has compared the retained edits.
  blocked = false; saved = signature(state()); location.reload()
 })
 form.addEventListener('submit', async event => {
  clearTimeout(timer)
  if (blocked) { event.preventDefault(); conflict.scrollIntoView({block: 'nearest'}); return }
  if (isSaved()) return
  event.preventDefault()
  if (await flush()) form.requestSubmit()
 })
 // Navigation waits for a durable draft. A failed save leaves the fields available.
 document.addEventListener('click', async event => {
  const link = event.target.closest('a[href]')
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download') || isSaved()) return
  event.preventDefault()
  if (await flush()) location.href = link.href
 })
 window.addEventListener('beforeunload', event => {
  if (!isSaved()) { event.preventDefault(); event.returnValue = '' }
 })
}
