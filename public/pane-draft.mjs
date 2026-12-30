// Drafts use the same native session, origin checks and immutable revisions as Prepare.
// Each editor selects the revision it can compare. Only a new page with no
// base can accept a null draft. An unreadable revision never enables a merge.
import {draftFields, editable} from './pane-merge.mjs'

export function autosave(form, editor) {
 const values = fields => Object.fromEntries(fields.map(field => [field.name, field.value]))
 const fields = editable(form), state = () => values(fields)
 const signature = value => JSON.stringify(value)
 const status = form.querySelector('[data-save-status]'), conflict = form.querySelector('[data-conflict]')
 const undo = form.querySelector('[data-undo]'), redo = form.querySelector('[data-redo]')
 const comparison = conflict.querySelector('[data-latest]'), merge = conflict.querySelector('[data-merge]'), load = conflict.querySelector('[data-load]')
 const guidance = conflict.querySelector('p') ?? document.createElement('p')
 comparison.tabIndex = 0
 const replaced = document.createElement('div')
 replaced.className = 'draft-replaced'
 comparison.before(guidance, replaced)
 const check = document.createElement('button'), copy = conflict.querySelector('[data-copy]'), mergeLabel = merge.textContent
 check.type = 'button'; check.className = merge.className; check.textContent = 'Check latest draft'
 merge.before(check)
 let base = form.querySelector('[name=base]')
 if (!base) { base = document.createElement('input'); base.type = 'hidden'; base.name = 'base'; form.append(base) }
 // Someone may type before this script arrives. Start from the draft the server
 // sent, so those first words count as an edit.
 const original = form.cloneNode(true)
 original.reset()
 let history = [values(editable(original))], index = 0, saved = signature(history[0]), timer, pending, latest, mergeable, attempted, noted, unsettled, blocked = false
 const edits = draftFields(form, fields)
 edits.confirm(history[0])
 let returning = performance.getEntriesByType('navigation')[0]?.type === 'back_forward'
 const isSaved = () => !pending && !blocked && signature(state()) === saved
 const buttons = () => { undo.disabled = index === 0; redo.disabled = index === history.length - 1 }
 function report(summary, detail) {
  const message = detail ? summary + ' ' + detail : summary
  if (status.textContent !== message) status.textContent = message
  editor.report?.(summary)
 }
 // Leave a note for Back: which draft holds these words, or that none does, and
 // the values last seen saved, which tell an edit from an older saved value.
 function remember(draft) {
  const {known, lost, addresses} = edits
  if (noted?.draft === draft && noted.known === known && noted.lost === lost) return
  noted = {draft, known, lost, addresses}
  window.history.replaceState({...window.history.state, paneDraft: noted}, '')
 }
 function reportChanges(unchanged) {
  remember(unchanged ? base.value : null)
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
 function show(value, rebuild) {
  // Writing the same words again would still move the caret.
  const set = field => { const next = value[field.name] ?? ''; if (field.value !== next) field.value = next }
  for (const field of fields) if (field.tagName !== 'SELECT') set(field)
  // Restore revision data before rebuilding choices that depend on that data.
  if (rebuild) form.dispatchEvent(rebuild)
  for (const field of fields) if (field.tagName === 'SELECT') set(field)
 }
 function restore(value) {
  show(value, new Event('draftrestore'))
  changed(false)
 }
 function adopt(revision) {
  base.value = revision.id
  editor.adopt?.(revision)
 }
 function save() {
  clearTimeout(timer)
  if (pending) return pending
  compareReturned()
  if (blocked) return false
  if (isSaved()) return true
  if (!form.checkValidity()) { report('Complete the required fields to save your draft.'); return false }
  pending = write().finally(() => { pending = null })
  return pending
 }
 function describeComparison() {
  replaced.replaceChildren()
  if (!mergeable) { guidance.textContent = editor.gone + ' “Use latest draft” discards your local edits.'; return }
  const {added, replaced: values} = edits.changes(state())
  guidance.textContent = editor.describe(latest, attempted) + ' “Save merged draft” keeps this saved version' +
   (added.length ? ' and adds your changes: ' + added.join(', ') + '.' : '. This tab has no other changes to add.') + ' “Use latest draft” discards your local edits.'
  if (!values.length) return
  const lead = document.createElement('strong'), list = document.createElement('ul')
  lead.textContent = '“Save merged draft” replaces these saved values with yours.'
  for (const [name, value] of values) {
   const item = document.createElement('li')
   item.textContent = name + (value ? '. Saved: ' + value : '')
   list.append(item)
  }
  replaced.append(lead, list)
 }
 // The same editor, opened on the newer draft, shows what a merge starts from.
 async function open(revision) {
  if (editor.values) return edits.read(editor.values(revision), revision)
  const address = editor.address(revision)
  if (address) await edits.open(address, revision)
  return Boolean(address)
 }
 // The saved draft can hold more than this tab posted: menu lines follow a page to its new address,
 // a suggestion that was accepted is gone. Hold what a fresh tab would, plus any edit made since,
 // so the next save never posts the old form back. Undo and Redo move along.
 async function settle(revision) {
  unsettled = revision
  try { if (!await open(revision)) { unsettled = undefined; return } } catch { return }
  history = history.map(values => edits.settle(values))
  edits.take(state(), edits.settle(state()))
  const next = history[index], rebuilt = fields.some(field => field.hidden && field.value !== next[field.name])
  show(next, rebuilt && new CustomEvent('draftrestore', {detail: 'saved'}))
  saved = signature(edits.known); unsettled = undefined
 }
 function compare(revision, open = false) {
  // An interrupted write may itself be the latest revision. Never guess who saved it.
  blocked = true; latest = revision; mergeable = open
  conflict.querySelector('h2,h3').textContent = latest ? 'Latest saved draft' : latest === null ? 'No saved draft yet' : 'Check what was saved'
  if (latest) describeComparison()
  else { replaced.replaceChildren(); guidance.textContent = 'Your edits are still in this tab. Download a copy before closing it.' }
  merge.hidden = latest === undefined || Boolean(latest) && !mergeable
  check.hidden = !merge.hidden
  load.hidden = !latest
  merge.textContent = latest === null ? 'Save my draft' : mergeLabel
  comparison.textContent = latest ? editor.comparison(latest) : ''
  comparison.scrollTop = 0
  comparison.hidden = !latest
  conflict.hidden = false
 }
 // After Back, the browser puts this tab's words over the draft the server just
 // sent. If someone has saved since, or the words were never saved, show them
 // and let the writer compare first.
 function compareReturned() {
  if (!returning) return
  returning = false
  const words = state(), sent = history[0], note = window.history.state?.paneDraft
  history = [words]
  if (signature(words) === saved || note?.draft === base.value) {
   saved = signature(words); edits.confirm(words)
   ready()
   return
  }
  edits.confirm(Object.fromEntries(Object.entries(sent).map(([name, value]) => [name, words[name] === value ? value : note?.known?.[name] ?? value])), note?.addresses)
  if (note?.lost) edits.doubt(note.lost)
  compare()
  restore(words)
  report('Your earlier edits are back in this tab.', 'Autosave is paused. Check the latest draft before saving them.')
 }
 check.addEventListener('click', checkLatest)
 async function checkLatest() {
  check.disabled = true
  report('Checking the latest draft…')
  try {
   const response = await fetch(editor.readURL, {cache:'no-store', headers:{Accept:'application/json'}})
   if (!response.ok) throw Error()
   const draft = editor.revision(await response.json(), true)
   if (!draft && !(draft === null && !base.value)) throw Error()
   compare(draft, Boolean(draft) && await open(draft))
   if (draft) report('Compare before leaving.', 'The latest draft is shown below. Autosave is paused.')
   else report('No saved draft found.', 'Your edits are still here. Choose Save my draft to try again.')
  } catch {
   report('Could not check the latest draft.', 'Keep this tab open. Try checking again or download your copy.')
  } finally {
   check.disabled = false
   if (document.activeElement === document.body) (latest ? comparison : check.hidden ? copy : check).focus()
  }
 }
 async function write() {
  // The read after the last save failed, or someone saved in between. Try again, or compare before posting.
  if (unsettled) await settle(unsettled)
  if (unsettled) { compare(); await checkLatest(); return false }
  attempted = state()
  edits.include(attempted)
  const sent = signature(attempted), body = new FormData(form)
  edits.prepare(body, [...history.slice(0, index), attempted])
  // Once sent, this write may commit even if we lose the response. Undoing to
  // the old value is no longer evidence that the draft is saved.
  saved = null
  report('Saving draft…')
  try {
   const response = await fetch(editor.saveURL, {method: 'POST', body, headers: {Accept: 'application/json'}})
   const result = await response.json()
   if (response.status === 409) {
    let newer = editor.revision(result?.latest), ready = false
    try { ready = Boolean(newer) && await open(newer) } catch { newer = undefined }
    compare(newer, ready)
    if (newer) report('Conflict: your changes have not replaced the newer draft.', 'Compare both versions.')
    else report('Draft not saved.', 'The latest version is unavailable. Check again or download your copy.')
    return false
   }
   if (response.status >= 400 && response.status < 500 && response.status !== 408 && typeof result?.error === 'string') {
    report('Draft not saved.', result.error || 'Check your changes, then try again.')
    return false
   }
   const revision = response.ok && editor.revision(result)
   if (!revision) throw Error()
   const reaches = edits.reaches(attempted)
   adopt(revision); saved = sent
   edits.confirm(attempted)
   editor.saved?.(revision, attempted)
   if (reaches) await settle(revision)
   const unchanged = signature(state()) === saved
   reportChanges(unchanged)
   if (!unchanged) timer = setTimeout(save, 600)
   return true
  } catch {
   editor.unconfirmed?.(attempted)
   edits.doubt(attempted); remember(null)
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
  const link = document.createElement('a'); link.href = url; link.download = editor.filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
 })
 merge.addEventListener('click', () => {
  if (!blocked || latest === undefined || !form.reportValidity()) return
  if (latest) {
   // Undo and Redo keep what the newer draft changed as well.
   history = history.map((values, step) => edits.combine(values, undefined, step !== index))
   edits.take(state())
   adopt(latest); saved = signature(edits.known); unsettled = undefined
   editor.saved?.(latest, edits.known)
  }
  blocked = false; conflict.hidden = true
  if (latest) restore(history[index])
  save()
 })
 load.addEventListener('click', () => {
  if (!blocked || !latest) return
  // Explicitly discard only after the visitor has compared the retained edits.
  blocked = false; saved = signature(state())
  // The page may have a new address in that draft.
  const address = String(editor.address(latest) ?? location.href)
  if (address === location.href) location.reload(); else location.replace(address)
 })
 form.addEventListener('submit', async event => {
  clearTimeout(timer)
  if (blocked) { event.preventDefault(); conflict.scrollIntoView({block: 'nearest'}); return }
  if (editor.submitSaved && isSaved()) return
  event.preventDefault()
  if (await flush() && editor.submitSaved) form.requestSubmit()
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
 function ready() { status.textContent = 'Changes save automatically as a draft.' }
 if (returning) window.addEventListener('pageshow', compareReturned)
 else if (isSaved()) ready()
 else changed()
}
