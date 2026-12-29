// Drafts use the same native session, origin checks and immutable revisions as Prepare.
for (const form of document.querySelectorAll('form[data-autosave]')) {
 const fields = [...form.querySelectorAll('input[name]:not([type=hidden]), textarea[name], select[name]')]
 const state = () => Object.fromEntries(fields.map(field => [field.name, field.value]))
 const signature = value => JSON.stringify(value)
 const status = form.querySelector('[data-save-status]'), conflict = form.querySelector('[data-conflict]')
 const undo = form.querySelector('[data-undo]'), redo = form.querySelector('[data-redo]')
 const comparison = conflict.querySelector('[data-latest]'), merge = conflict.querySelector('[data-merge]'), load = conflict.querySelector('[data-load]')
 const guidance = conflict.querySelector('p') ?? document.createElement('p')
 comparison.tabIndex = 0
 comparison.before(guidance)
 const check = document.createElement('button'), copy = conflict.querySelector('[data-copy]'), mergeLabel = merge.textContent
 check.type = 'button'; check.className = merge.className; check.textContent = 'Check latest draft'
 merge.before(check)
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
  if (blocked) { if (latest) describeComparison(); return }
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
 const revisionAvailable = revision => typeof revision?.id === 'string' && revision.id && Array.isArray(revision.site?.pages)
 const slug = form.elements.slug?.value, id = form.elements.pageId?.value ?? slug
 const title = form.elements['page.' + slug + '.title'], text = form.elements['page.' + slug + '.body']
 const latestPage = () => latest?.site.pages.find(item => (item.id ?? item.slug) === id && !item.deleted)
 function describeComparison() {
  const page = latestPage()
  // Matching words alone say nothing about the rest of this form.
  let summary = 'Compare the saved version below with your fields.'
  if (page && title && text) summary = page.title === title.value && page.body === text.value
   ? 'The title and text match this tab. Check your other fields too.'
   : 'The saved title or text differs from this tab.'
  guidance.textContent = summary + ' “Save merged draft” writes your fields over this version. “Use latest draft” discards your local edits.'
 }
 function compare(revision) {
  // An interrupted write may itself be the latest revision. Never guess who saved it.
  blocked = true; latest = revision
  conflict.querySelector('h2,h3').textContent = latest ? 'Latest saved draft' : latest === null ? 'No saved draft yet' : 'Check what was saved'
  if (latest) describeComparison()
  else guidance.textContent = 'Your edits are still in this tab. Download a copy before closing it.'
  check.hidden = latest !== undefined
  load.hidden = !latest
  merge.hidden = latest === undefined
  merge.textContent = latest === null ? 'Save my draft' : mergeLabel
  const page = latestPage()
  const words = page ? page.title + '\n\n' + page.body + '\n\nFull draft\n' : ''
  comparison.textContent = latest ? words + JSON.stringify(latest.site, null, 2) : ''
  comparison.scrollTop = 0
  comparison.hidden = !latest
  conflict.hidden = false
 }
 check.addEventListener('click', async () => {
  check.disabled = true
  report('Checking the latest draft…')
  try {
   const response = await fetch('/api/pane', {cache:'no-store', headers:{Accept:'application/json'}})
   if (!response.ok) throw Error()
   const {draft} = await response.json()
   if (!revisionAvailable(draft) && !(draft === null && !base.value)) throw Error()
   compare(draft)
   if (draft) report('Compare before leaving.', 'The latest draft is shown below. Autosave is paused.')
   else report('No saved draft found.', 'Your edits are still here. Choose Save my draft to try again.')
  } catch {
   report('Could not check the latest draft.', 'Keep this tab open. Try checking again or download your copy.')
  } finally {
   check.disabled = false
   if (document.activeElement === document.body) (latest ? comparison : check.hidden ? copy : check).focus()
  }
 })
 async function write() {
  const sent = signature(state()), body = new FormData(form)
  // Once sent, this write may commit even if we lose the response. Undoing to
  // the old value is no longer evidence that the draft is saved.
  saved = null
  report('Saving draft…')
  try {
   const response = await fetch('/app/autosave', {method: 'POST', body, headers: {Accept: 'application/json'}})
   const result = await response.json()
   if (response.status === 409 && revisionAvailable(result.latest)) {
    compare(result.latest)
    report('Conflict: your changes have not replaced the newer draft.', 'Compare both versions.')
    return false
   }
   if (response.status >= 400 && response.status < 500 && ![408,409].includes(response.status) && typeof result?.error === 'string') {
    report('Draft not saved.', result.error || 'Check your changes, then try again.')
    return false
   }
   if (!response.ok || !revisionAvailable(result)) throw Error()
   adopt(result); saved = sent
   form.dispatchEvent(new CustomEvent('panedraftsaved',{detail:result}))
   const unchanged = signature(state()) === sent
   reportChanges(unchanged)
   if (!unchanged) timer = setTimeout(save, 600)
   return true
  } catch {
   compare()
   report('Save not confirmed.', 'Autosave is paused. Keep this tab open and check the latest draft or download your copy.')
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
 copy.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state(), null, 2)], {type: 'application/json'}))
  const link = document.createElement('a'); link.href = url; link.download = 'page-draft.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
 })
 merge.addEventListener('click', () => {
  if (!blocked || latest === undefined || !form.reportValidity()) return
  if (latest) adopt(latest)
  blocked = false; conflict.hidden = true; save()
 })
 load.addEventListener('click', () => {
  if (!blocked || !latest) return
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
  if (blocked) { conflict.scrollIntoView({block: 'nearest'}); return }
  if (await flush()) location.href = link.href
 })
 window.addEventListener('beforeunload', event => {
  if (!isSaved()) { event.preventDefault(); event.returnValue = '' }
 })
}
