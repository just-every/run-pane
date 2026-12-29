// One serialized structure participates in the existing autosave/undo history.
for (const organizer of document.querySelectorAll('[data-page-organization]')) {
 const structure = organizer.querySelector('[data-page-structure]')
 const list = organizer.querySelector('[data-page-list]')
 const status = organizer.querySelector('[data-organization-status]')
 const folderOptions = organizer.querySelector('[data-folder-options]')
 const folderList = organizer.querySelector('[data-folder-list]')
 const showDeleted = organizer.querySelector('[data-show-deleted]')
 let state = JSON.parse(structure.value)
 const form = organizer.closest('form')
 const savedSlugs = new Map(state.pages.map(page => [page.id, page.slug]))
 const text = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]))
 const cleanSlug = value => value.split('/').map(part=>part.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')).filter(Boolean).join('/').slice(0,240).replace(/[-/]+$/g,'')
 const activePages = () => state.pages.filter(page => !page.deleted)
 const announce = message => { status.textContent = message }

 function choices() {
  for (const select of organizer.querySelectorAll('[data-page-role]')) {
   const role = select.dataset.pageRole
   select.innerHTML = `${role === 'notFound' ? '<option value="">Default not-found page</option>' : ''}${activePages().map(page => `<option value="${text(page.id)}">${text(page.title || page.slug || 'Untitled page')}</option>`).join('')}`
   select.value = state[role]
  }
 }

 function folders() {
  folderOptions.innerHTML = state.folders.map(folder => `<option value="${text(folder)}"></option>`).join('')
  folderList.innerHTML = state.folders.length ? state.folders.map(folder => `<li>${text(folder)}</li>`).join('') : '<li>No folders yet.</li>'
 }

 // A saved deletion always goes through the same review as Page trash.
 let savedDeleted = new Set(state.pages.filter(page => page.deleted).map(page => page.id))
 const deletedPaths = new Map(JSON.parse(organizer.dataset.deletedPaths))
 const wanted = new Map()
 const named = page => `“${page.title || page.slug}”`
 function unused(address, ending = '') {
  const fit = end => end ? address.slice(0, 240 - end.length).replace(/[-/]+$/g, '') + end : address
  let slug = fit(ending), suffix = 2
  while (state.pages.some(page => page.slug === slug)) slug = fit(`${ending}-${suffix++}`)
  return slug
 }
 const holder = (slug, id) => state.pages.find(page => page.deleted && page.id !== id && page.slug === slug)

 function validateSlugs() {
  for (const field of list.querySelectorAll('[data-page-field="slug"]')) {
   const row = field.closest('[data-page-id]'), id = row.dataset.pageId, note = row.querySelector('[data-address-held]')
   const other = activePages().find(page => page.id !== id && page.slug === field.value), trashed = holder(field.value, id)
   field.setCustomValidity(other ? `The page ${named(other)} already has this address.` : trashed ? `The page ${named(trashed)} in the trash holds this address. Free it below or choose another.` : '')
   if (!note) continue
   const address = trashed ? field.value : wanted.get(id), held = !other && address && holder(address, id)
   note.hidden = !held
   note.innerHTML = held ? `<p class="help">The page ${text(named(held))} in the trash holds the address ${text(address)}. If you free it, that page stays in the trash. You can restore it at a different address.</p><button type="button" class="secondary small" data-page-action="free" data-address="${text(address)}">Free this address</button>` : ''
  }
 }

 function commit() {
  const selected = state.pages.find(page => page.id === form.elements.pageId?.value)
  if (selected) {
   const title = form.elements.namedItem(`page.${form.elements.slug.value}.title`)
   const hidden = form.elements.namedItem(`page.${form.elements.slug.value}.hidden`)
   if (title) title.value = selected.title
   if (hidden) hidden.value = selected.hidden ? 'yes' : 'no'
  }
  structure.value = JSON.stringify(state)
  structure.dispatchEvent(new Event('input', { bubbles: true }))
 }

 function render() {
  const active = activePages()
  const visible = state.pages.filter(page => !page.deleted || showDeleted.checked)
  list.innerHTML = visible.map(page => {
   const index = active.findIndex(item => item.id === page.id)
   const savedSlug = savedSlugs.get(page.id)
   const deletedPath = deletedPaths.get(page.id)
   const recovery = !savedDeleted.has(page.id)
    ? '<button type="button" class="secondary small" data-page-action="restore">Undo deletion</button>'
    : deletedPath ? `<a class="text-link" href="/app/content/trash?kind=page#restore-page-${encodeURIComponent(page.id)}">Review and restore</a>`
    : '<p class="help">This page is no longer available in Page trash.</p>'
   const pageLabel = page.title || page.slug || 'Untitled page'
   return `<li class="page-organization-row${page.deleted ? ' is-deleted' : ''}" data-page-id="${text(page.id)}">
   <div class="page-organization-row-head"><strong>${text(pageLabel)}</strong><a href="/app/content/history?kind=page&id=${encodeURIComponent(page.id)}">History</a>${page.deleted ? '<span class="page-organization-deleted">Deleted</span>' : ''}${savedSlug !== undefined && !page.deleted ? `<a href="/app?page=${encodeURIComponent(savedSlug)}">Open saved page</a>` : ''}</div>
   ${page.deleted ? `<p class="help">${deletedPath ? 'Address at deletion ' + text(deletedPath) : 'Page removed from the draft.'}${page.folder ? ' · Folder ' + text(page.folder) : ''}</p>` : `<div class="page-organization-fields">
   <label>Title<input data-page-field="title" value="${text(page.title)}" maxlength="120" required></label>
   <label>Address<input data-page-field="slug" value="${text(page.slug)}" pattern="[a-z0-9]+(-[a-z0-9]+)*(\\x2f[a-z0-9]+(-[a-z0-9]+)*)*" maxlength="240" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
   <label>Folder<input data-page-field="folder" value="${text(page.folder)}" list="${text(folderOptions.id)}" maxlength="120" autocomplete="off"></label>
   </div><div data-address-held role="status" hidden></div>`}
   <div class="page-organization-row-actions">${page.deleted ? recovery : `<label class="page-organization-check"><input type="checkbox" data-page-field="hidden"${page.hidden ? ' checked' : ''}>Hidden from menus</label>
   <button type="button" class="secondary small" data-page-action="up" aria-label="Move up: ${text(pageLabel)}"${index === 0 ? ' disabled' : ''}>Move up</button>
   <button type="button" class="secondary small" data-page-action="down" aria-label="Move down: ${text(pageLabel)}"${index === active.length - 1 ? ' disabled' : ''}>Move down</button>
   <button type="button" class="secondary small" data-page-action="duplicate" aria-label="Duplicate page: ${text(pageLabel)}">Duplicate page</button>
   <button type="button" class="secondary small" data-page-action="delete" aria-label="Delete page: ${text(pageLabel)}">Delete page</button>`}</div></li>`
  }).join('') || '<li class="help">No pages to show.</li>'
  choices()
  folders()
  validateSlugs()
 }

 function addPage() {
  const titleField = organizer.querySelector('[data-new-page-title]')
  const slugField = organizer.querySelector('[data-new-page-slug]')
  const title = titleField.value.trim()
  const address = cleanSlug(slugField.value || title)
  if (!title) { announce('Enter a title for the new page.'); titleField.focus(); return }
  if (!address) { announce('Enter a page address using letters or numbers.'); slugField.focus(); return }
  const slug = unused(address), held = holder(address)
  const layout = organizer.querySelector('[data-new-page-layout]').value
  const page = { id: crypto.randomUUID(), slug, title, ...(layout ? {layout} : {}) }
  state.pages.push(page)
  if (held) wanted.set(page.id, address)
  if (!state.home) state.home = page.id
  titleField.value = ''; slugField.value = ''
  render(); commit()
  const row = [...list.querySelectorAll('[data-page-id]')].find(item => item.dataset.pageId === page.id)
  row.querySelector('[data-page-field="title"]').focus()
  announce(`Added ${title}${held ? ` at ${slug}, because the page ${named(held)} in the trash holds ${address}. You can free that address on the new page` : ''}. Save and reload to edit its text.`)
 }

 function addFolder() {
  const field = organizer.querySelector('[data-new-folder]')
  const folder = field.value.trim()
  if (!folder) { announce('Enter a folder name.'); field.focus(); return }
  if (state.folders.includes(folder)) { announce('That folder is already available.'); field.focus(); return }
  state.folders.push(folder)
  field.value = ''
  folders(); commit(); field.focus()
  announce(`Added folder ${folder}. Choose it on a page to move that page into it.`)
 }

 organizer.addEventListener('input', event => {
  const field = event.target
  if (field === showDeleted) { render(); return }
  if (field.matches('[data-page-role]')) {
   state[field.dataset.pageRole] = field.value
   commit(); return
  }
  if (!field.matches('[data-page-field]')) return
  const page = state.pages.find(item => item.id === field.closest('[data-page-id]').dataset.pageId)
  const name = field.dataset.pageField
  if (name === 'hidden') page.hidden = field.checked
  else page[name] = field.value
  const heading = field.closest('[data-page-id]').querySelector('.page-organization-row-head strong')
  heading.textContent = page.title || page.slug || 'Untitled page'
  choices(); validateSlugs(); commit()
 })

 organizer.addEventListener('change', event => {
  const field = event.target
  if (!field.matches('[data-page-field="slug"], [data-page-field="folder"]')) return
  const page = state.pages.find(item => item.id === field.closest('[data-page-id]').dataset.pageId)
  const name = field.dataset.pageField
  field.value = name === 'slug' ? cleanSlug(field.value) : field.value.trim()
  page[name] = field.value
  if (name === 'folder' && field.value && !state.folders.includes(field.value)) state.folders.push(field.value)
  folders(); validateSlugs(); commit()
 })

 organizer.addEventListener('click', event => {
  const button = event.target.closest('button')
  if (!button || !organizer.contains(button)) return
  if (button.matches('[data-add-page]')) { addPage(); return }
  if (button.matches('[data-add-folder]')) { addFolder(); return }
  const action = button.dataset.pageAction
  if (!action) return
  const page = state.pages.find(item => item.id === button.closest('[data-page-id]').dataset.pageId)
  if (action === 'duplicate') {
   const title = (page.title + ' copy').slice(0,120), address = page.slug + '-copy'
   let slug = address, suffix = 2
   while (state.pages.some(item=>item.slug === slug)) slug = address + '-' + suffix++
   state.pages.push({id:crypto.randomUUID(),slug,title,sourceId:page.sourceId ?? page.id, ...(page.folder ? {folder:page.folder} : {})})
  } else if (action === 'free') {
   // The page in the trash only gives up its address. Its text, its history and its place in the trash stay.
   const address = button.dataset.address, held = holder(address, page.id)
   if (!held) return
   held.slug = unused(address, '-old')
   page.slug = address
   wanted.delete(page.id)
   render(); commit()
   list.querySelector(`[data-page-id="${CSS.escape(page.id)}"] [data-page-field="slug"]`).focus()
   announce(`${page.title} now has the address ${address}. The page ${named(held)} stays in the trash.`)
   return
  } else if (action === 'delete') {
   page.deleted = true
   if (state.home === page.id) state.home = activePages()[0]?.id ?? ''
   if (state.notFound === page.id) state.notFound = ''
  } else if (action === 'restore') {
   delete page.deleted
   if (!state.home) state.home = page.id
  } else {
   const active = activePages()
   const next = active[active.indexOf(page) + (action === 'up' ? -1 : 1)]
   if (!next) return
   const index = state.pages.indexOf(page), nextIndex = state.pages.indexOf(next)
   ;[state.pages[index], state.pages[nextIndex]] = [state.pages[nextIndex], state.pages[index]]
  }
  render(); commit()
  const row = [...list.querySelectorAll('[data-page-id]')].find(item => item.dataset.pageId === page.id)
  const focus = row?.querySelector(`[data-page-action="${action === 'delete' ? 'restore' : action === 'restore' ? 'delete' : action}"]:not(:disabled)`)
  ;(focus ?? row?.querySelector('input:not(:disabled)') ?? showDeleted).focus()
  announce(action === 'delete' ? `Deleted ${page.title}. After the draft saves, open Page trash to review and restore it.` : action === 'restore' ? `Undid deletion of ${page.title}.` : `Moved ${page.title} ${action}.`)
 })

 organizer.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing) return
  if (event.target.matches('[data-new-page-title], [data-new-page-slug]')) { event.preventDefault(); addPage() }
  else if (event.target.matches('[data-new-folder]')) { event.preventDefault(); addFolder() }
 })

 function restore({detail} = {}) {
  // A save can rebuild this list while someone is working in it.
  const at = document.activeElement, row = list.contains(at) && at.closest('[data-page-id]')
  const control = at?.dataset.pageField ? `[data-page-field="${at.dataset.pageField}"]` : `[data-page-action="${at?.dataset.pageAction}"]`
  try {
   state = JSON.parse(structure.value); render()
   const again = row && list.querySelector(`[data-page-id="${CSS.escape(row.dataset.pageId)}"] ${control}`)
   if (again) { again.focus(); if (at.type === 'text') again.setSelectionRange(at.selectionStart, at.selectionEnd) }
   if (detail !== 'saved') announce('Page organization restored.')
  }
  catch { announce('Page organization could not be restored. Reload the saved draft to continue.') }
 }
 form.addEventListener('input', event => {
  const selected = state.pages.find(page => page.id === form.elements.pageId?.value)
  if (!selected) return
  if (event.target.name === `page.${form.elements.slug.value}.title`) selected.title = event.target.value
  else if (event.target.name === `page.${form.elements.slug.value}.hidden`) selected.hidden = event.target.value === 'yes'
  else return
  structure.value = JSON.stringify(state)
  render()
 }, true)
 form.addEventListener('panedraftsaved', event => {
  for (const page of event.detail.site.pages) savedSlugs.set(page.id ?? page.slug, page.slug)
  const deleted = new Set(event.detail.site.pages.filter(page => page.deleted).map(page => page.id ?? page.slug))
  for (const entry of event.detail.site.trash ?? []) {
   if (entry.kind === 'page' && !entry.restoredAt && !savedDeleted.has(entry.id)) deletedPaths.set(entry.id,entry.path)
  }
  for (const id of deletedPaths.keys()) if (!deleted.has(id)) deletedPaths.delete(id)
  const changed = deleted.size !== savedDeleted.size || [...deleted].some(id => !savedDeleted.has(id))
  savedDeleted = deleted
  if (changed && showDeleted.checked) render()
 })
 structure.addEventListener('draftrestore', restore)
 organizer.closest('form')?.addEventListener('draftrestore', event => { if (event.target !== structure) restore(event) })
 render()
}

// Keep a second address or placement attempt on the review screen. The
// restore itself checks the saved revision again before writing anything.
for (const addressBook of document.querySelectorAll('[data-restore-addresses]')) {
 const addresses = new Map(JSON.parse(addressBook.textContent))
 for (const form of document.querySelectorAll('form.page-recovery')) {
  const field = form.elements.restoreSlug, status = form.querySelector('[data-restore-status]')
  const menu = form.querySelector('[data-restore-menu]')
  const split = form.querySelector('[data-restore-split]')
  const variants = [...form.querySelectorAll('[data-restore-variants]')].map(row => [...row.children])
  const placements = [...form.querySelectorAll('[data-restore-placement]')].map(row => ({
   row, added: row.querySelector('[data-restore-new]'), matches: [...row.querySelectorAll('[data-restore-match]')]
  }))
  function review(slug = field.value, placement = form.elements.restoreMenu?.value) {
   if (!menu) return
   menu.hidden = placement === 'omit'
   const path = field.validity.customError ? '' : slug ? '/site/' + slug : menu.dataset.restoreMenu
   if (split) {
    const blocked = (split.dataset.default === 'true') !== split.dataset.restoreSplit.split(' ').includes(path)
    split.hidden = !blocked
    menu.querySelector('ul').hidden = blocked
    form.elements.restoreMenu.setCustomValidity(blocked && !menu.hidden ? split.textContent : '')
   }
   for (const rows of variants) {
    const selected = rows.find(row => row.dataset.restoreAt.split(' ').includes(path)) ?? rows[0]
    for (const row of rows) row.hidden = row !== selected
   }
   for (const {row, added, matches} of placements) {
    // Reuse only the link the server matched in this dropdown.
    const kept = matches.find(link => link.dataset.restoreMatch === path)
    for (const link of matches) link.hidden = link === kept
    row.querySelector('span').textContent = kept?.dataset.restoreKeep ?? row.dataset.restorePlacement
    added.hidden = !!kept
    added.querySelector('bdi').textContent = path || 'the address you choose'
   }
  }
  if (menu) form.elements.restoreMenu.addEventListener('change', () => review())
  field.addEventListener('input', () => {
   const slug = field.value, other = addresses.get(slug)
   let problem = ''
   if (other && other !== form.elements.id.value) problem = 'Another page holds this address. Choose an unused address.'
   else if (slug && (!/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(slug) || ['search','visit'].includes(slug.split('/')[0])))
    problem = 'Use a lowercase page address without a leading slash. Search and visit are reserved.'
   field.setCustomValidity(problem)
   review()
   status.textContent = problem || (slug ? 'The page will use /site/' + slug : '')
  })
  form.addEventListener('reset', () => {
   field.setCustomValidity('')
   review(field.defaultValue, 'saved')
   status.textContent = ''
  })
  review()
 }
}
