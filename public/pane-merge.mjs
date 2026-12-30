// "Save merged draft" starts from the newer saved draft and adds only what this
// tab changed. `known` holds the values this tab last saw saved, `mine` holds its
// values now, `saved` those of the newer draft. `attempted` is a write whose
// reply was lost: it may be in the draft, so undoing it is a change as well.
const brandImages = {logo: 'Logo', favicon: 'Favicon', social: 'Social image'}
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const blank = value => [undefined, null, false, ''].includes(value)
const words = value => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').normalize('NFC').trim() : value
/** Compare as the server stores: trimmed words, and an unset field is an empty one. */
function same(a, b) {
 if (blank(a) && blank(b)) return true
 if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => same(value, b[index]))
 if (plain(a) && plain(b)) return Object.keys({...a, ...b}).every(key => same(a[key], b[key]))
 return words(a) === words(b)
}
const all = (values, test) => values.every(value => value === undefined || test(value))
const listed = value => Array.isArray(value) && value.every(item => plain(item) && typeof item.id === 'string')
const names = value => Array.isArray(value) && value.every(item => typeof item === 'string')
// Pages, sections and brand images merge part by part. A block, an image or any other entry
// stays whole, so its words, formatting and position always belong together.
// So does a list that was replaced and shares no entry with the one opened here.
const parted = value => plain(value) && (!Object.keys(value).length || Array.isArray(value.pages) || Array.isArray(value.blocks) || typeof value.slug === 'string' || Object.hasOwn(brandImages, Object.keys(value)[0]))

const related = (known, saved) => !known?.length || saved.some(item => known.some(other => other.id === item.id))

/** `note(path, saved, both)` hears each change this tab adds, and whether the newer draft changed the same thing.
 * A step of Undo or Redo is `past`: where both changed the same thing it takes the newer words, never this tab's older ones. */
const merge = ({known, attempted = known, mine, saved}, note = () => {}, past = false) => combine({known, attempted, mine, saved}, note, [], past)
function combine(versions, note, path, past) {
 const {known, attempted, mine, saved} = versions, values = Object.values(versions)
 if (same(mine, saved) || same(mine, known) && same(mine, attempted)) return saved
 const part = (key, read) => combine(Object.fromEntries(Object.entries(versions).map(([name, value]) => [name, value && read(value)])), note, [...path, key], past)
 if (mine && saved && all(values, parted)) {
  const result = {}
  // A page this tab had taken off the list is kept as deleted. Listing it again, with Redo, brings it back.
  const listedAgain = path[0] === 'pages' && path.length === 2 && !known && !attempted
  for (const key of Object.keys({...saved, ...mine})) {
   const value = listedAgain && key === 'deleted' ? mine.deleted : part(key, version => version[key])
   if (value !== undefined) result[key] = value
  }
  return result
 }
 if (mine && saved && all(values, listed) && related(known, saved)) {
  const kept = [...new Set([...saved, ...mine].map(item => item.id))]
   .map(id => [id, part(id, version => version.find(item => item.id === id))]).filter(([, value]) => value !== undefined)
  return arrange(new Map(kept), versions, both => note([...path, 'order'], undefined, both), past)
 }
 if (mine && saved && names(mine) && names(saved)) {
  const before = [...known ?? [], ...attempted ?? []]
  return [...saved.filter(name => mine.includes(name) || !before.includes(name)), ...mine.filter(name => !saved.includes(name) && !(known ?? []).includes(name))]
 }
 const both = !same(saved, known) && !same(saved, attempted)
 note(path, saved, both)
 return both && past ? saved : mine
}
// Keep the newer order unless this tab moved something, then place what only the other list has after its neighbour.
function arrange(items, {known = [], attempted = [], mine, saved}, moved, past) {
 const ids = list => list.map(item => item.id)
 const differs = (one, other) => !same(ids(one).filter(id => ids(other).includes(id)), ids(other).filter(id => ids(one).includes(id)))
 const both = differs(saved, known) && differs(saved, attempted)
 const mineMoved = (differs(mine, known) || differs(mine, attempted)) && !(past && both)
 if (mineMoved && differs(mine, saved)) moved(both)
 const [first, second] = (mineMoved ? [mine, saved] : [saved, mine]).map(ids)
 const order = first.filter(id => items.has(id))
 for (const [index, id] of second.entries()) if (items.has(id) && !order.includes(id)) {
  const before = second.slice(0, index).findLast(other => order.includes(other))
  order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id)
 }
 return order.map(id => items.get(id))
}

const pageParts = {title: 'Title', slug: 'Address', folder: 'Folder', hidden: 'Hidden from menus', deleted: 'Deleted'}
const structureParts = {home: 'Home page', notFound: 'Not-found page'}
const short = value => value.length > 200 ? value.slice(0, 200) + '…' : value
const read = value => value ? JSON.parse(value) : undefined
// Menu lines name a page by its address, so they follow the page when the draft moves it.
const menus = ['navigation.main', 'navigation.footer']
const pageAddresses = structure => new Map(read(structure)?.pages.filter(page => !page.deleted).map(page => [page.id, page.slug]))
function follow(text, from, to) {
 const moved = new Map([...from].filter(([id]) => to.has(id)).map(([id, slug]) => [slug, to.get(id)]))
 return text.replace(/^([^|\n]*\|\s*page:\s*)([^|\n]*?)(?=\s*(?:\||$))/gm, (line, start, slug) => start + (moved.get(slug) ?? slug))
}
// These settings change other fields of the page form as well: a new address rewrites menu lines,
// an accepted redirect leaves the suggestions, a linked section becomes part of the page text.
const reaching = /^(structure$|navigation[.]|redirect|placement[.]|component[.]|page[.].*[.]outline$)/
export const editable = root => [...root.querySelectorAll('input[name]:not([type=hidden]), textarea[name], select[name]')]

/** This form beside the same form opened on a newer draft. */
export function draftFields(form, fields) {
 const address = form.elements.namedItem('slug')?.value, pageId = form.elements.namedItem('pageId')?.value
 let known, lost, newer, draft, addresses, newerAddresses
 // The outline says which sections this page has and which are linked. With one, the page text only repeats what they say.
 const outlineName = 'page.' + address + '.outline', bodyName = 'page.' + address + '.body', placementName = 'placement.' + address + '.'
 const outlined = fields.some(field => field.name === outlineName), placements = fields.map(field => field.name).filter(name => name.startsWith(placementName))
 const repeated = new Set(), repeats = field => { if (field?.readOnly) repeated.add(words(field.value)) }
 const linked = (outline, name) => outline.some(section => section.component === name.slice(placementName.length))
 const silent = values => outlined && read(values[outlineName]).length > 0 && repeated.has(words(values[bodyName]))
 repeats(form.elements.namedItem(bodyName))
 const untouched = (name, mine) => same(mine[name], known[name]) && same(mine[name], (lost ?? known)[name])
 const alike = (field, one, other) => field.hidden ? same(read(one), read(other)) : same(one, other)
 const group = name => name.startsWith('page.') ? name : name.split('.')[0]
 /** Values of this tab, with menu lines under the addresses of the newer draft. */
 const current = values => values && newerAddresses && addresses ? {...values, ...Object.fromEntries(menus.filter(name => name in values).map(name => [name, follow(values[name], addresses, newerAddresses)]))} : values

 /** Name a change as the editor sees it. An empty name belongs to a change already listed. */
 function label(field, path, mine) {
  const [first, id, key] = path
  if (field.name === 'structure') {
   if (first !== 'pages') return structureParts[first]
   if (id === 'order') return 'Page order'
   const title = [newer.get(field.name)?.value, mine].map(value => read(value)?.pages.find(page => page.id === id)?.title).find(Boolean) ?? id
   if (!key) return 'Page “' + title + '”'
   // The page being edited has its own fields for these.
   return key in pageParts && !(id === pageId && ['title', 'hidden'].includes(key)) ? title + ': ' + pageParts[key] : ''
  }
  if (field.name === outlineName) return 'Section'
  if (field.name === 'sections') return first === 'order' ? 'Section order' : key === 'order' ? 'Block order' : path.length === 3 ? 'Text block' : 'Section'
  if (field.name === 'media') return 'Image library'
  if (field.name === 'brand') return brandImages[first] ?? 'Brand images'
  const own = field.labels?.[0], group = field.closest('fieldset')?.querySelector('legend')?.textContent.trim()
  const text = [...own?.childNodes ?? []].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.data).join(' ').trim() || field.getAttribute('aria-label') || field.name
  return group ? group + ': ' + text : text
 }
 function shown(field, path, value) {
  if (field.tagName === 'SELECT') return newer.get(field.name)?.selectedOptions[0]?.textContent ?? ''
  if (['home', 'notFound'].includes(path[0])) return read(newer.get(field.name).value).pages.find(page => page.id === value)?.title ?? 'None'
  if (field.name === outlineName) return newer.get(bodyName)?.value ?? ''
  if (value === undefined) return path.at(-1) === 'order' ? 'A different order' : ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return typeof value === 'string' ? value || 'Empty' : value?.text ?? ''
 }
 function combine(values, note, past) {
  const mine = current(values), before = current(known), sent = placed(current(lost ?? known))
  const combined = Object.fromEntries(fields.map(field => {
   const name = field.name, other = newer.get(name), tell = note && !(name === bodyName && silent(mine)) ? (path, saved, both) => note(field, path, saved, both) : undefined
   // What reads the same as the newer draft keeps its wording here, so typing is never disturbed.
   if (other && alike(field, mine[name], other.value)) return [name, mine[name]]
   if (same(mine[name], before[name]) && same(mine[name], sent[name])) return [name, other ? other.value : mine[name]]
   // The newer form has no such field, for example because another page is the home page now.
   if (!other) { tell?.([], undefined, true); return [name, mine[name]] }
   const versions = {known: before[name], attempted: sent[name], mine: mine[name], saved: other.value}
   if (!field.hidden) return [name, merge(versions, tell, past)]
   const parsed = Object.fromEntries(Object.entries(versions).map(([version, value]) => [version, read(value)])), merged = merge(parsed, tell, past)
   return [name, same(merged, parsed.saved) ? other.value : JSON.stringify(merged)]
  }))
  return outlined && newer.has(outlineName) ? outlineFields(combined, mine, past) : combined
 }
 // The reply to a save was lost. If the draft has the sections it asked for, they came from here, and Undo can take them off.
 function placed(sent) {
  if (!lost || !outlined || !newer.has(outlineName)) return sent
  const had = read(sent[outlineName]), has = read(newer.get(outlineName).value)
  const asked = placements.filter(name => sent[name] === 'shared' && !linked(had, name))
  return asked.length && asked.every(name => linked(has, name)) ? {...sent, [outlineName]: newer.get(outlineName).value} : sent
 }
 // The placement choices and the page text go with the outline: one that only shows what a page has is never sent as a new wish.
 function outlineFields(combined, mine, past) {
  const had = read(mine[outlineName]), has = read(combined[outlineName]), result = {...combined}
  for (const name of placements) if (newer.has(name) && (mine[name] === 'shared' ? linked(had, name) : mine[name] !== 'detach' || !linked(had, name)))
   result[name] = linked(has, name) ? 'shared' : 'none'
  const text = newer.get(bodyName)
  if (!text) return result
  if (has.length) {
   if (!past && !repeated.has(words(mine[bodyName]))) return result
   result[bodyName] = text.value; repeated.add(words(text.value))
  } else if (read(newer.get(outlineName).value).length) result[bodyName] = mine[bodyName]
  return result
 }
 return {
  combine,
  /** This tab's own save changed the sections. A step that asked for just that now has them, every other step keeps the page it had. */
  settle(values) {
   const next = combine(values), names = [outlineName, ...placements]
   if (!outlined || !newer.has(outlineName)) return next
   if (names.every(name => same(values[name], known[name]))) return {...next, ...Object.fromEntries(names.filter(name => newer.has(name)).map(name => [name, newer.get(name).value]))}
   return {...next, ...Object.fromEntries([...names, bodyName].map(name => [name, values[name]]))}
  },
  /** Undo and Redo can cross several steps in one save. Say which words the page and its own sections had on the way, from the steps up to this one. */
  prepare(body, steps) {
   const values = steps.at(-1)
   if (!silent(values)) return
   const entry = (step, id) => read(step[outlineName]).find(section => section.id === id)
   // Text that only repeats the sections is not an edit. A page that is plain text now gets its sections from the plain text it had.
   const plain = read(known[outlineName]).length ? undefined : steps.findLast(step => !read(step[outlineName]).length)
   if (plain) body.set(bodyName, plain[bodyName]); else body.delete(bodyName)
   body.set(outlineName, JSON.stringify(read(values[outlineName]).map(section => {
    const at = steps.findLastIndex(step => entry(step, section.id)?.component), from = steps[at] && entry(steps[at], section.id).component
    if (section.component || !from || entry(known, section.id)?.mark) return section
    for (const [name, text] of Object.entries(steps[at + 1])) if (name.startsWith('component.' + from + '.')) body.set('detached.' + section.id + name.slice(9), text)
    return {...section, from}
   })))
  },
  get known() { return known },
  get lost() { return lost },
  /** The page addresses that menu lines in this form use. */
  get addresses() { return addresses },
  /** The draft holds these values. A form that was just opened also says which addresses its menus use. */
  confirm(values, named = addresses ?? pageAddresses(values.structure)) { known = values; lost = undefined; addresses = named },
  /** The draft may hold these values. */
  doubt(values) { lost = values },
  /** Read the same editor from the newer draft. */
  async open(url, revision) {
   const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(20000)})
   const other = response.ok ? new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('form[data-autosave]') : null
   if (other?.elements.namedItem('base')?.value !== revision.id) throw Error()
   draft = revision
   // Someone may have changed the page's address. This tab keeps the names it opened with.
   const moved = other.elements.namedItem('slug')?.value
   const named = name => ['page.', 'placement.'].reduce((name, kind) => name.startsWith(kind + moved + '.') ? kind + address + name.slice(kind.length + moved.length) : name, name)
   newer = new Map(editable(other).map(field => [named(field.name), field]))
   newerAddresses = newer.has('structure') ? pageAddresses(newer.get('structure').value) : undefined
   repeats(newer.get(bodyName))
  },
  /** The same for a form that no page repeats: its values, straight from the newer draft. False when a field changed here has no place in it. */
  read(values, revision) {
   draft = revision; newer = values; newerAddresses = undefined
   const mine = Object.fromEntries(fields.map(field => [field.name, field.value]))
   return fields.every(({name}) => untouched(name, mine) || newer.has(name) && !(newer.get(name).readOnly && !same(mine[name], newer.get(name).value)))
  },
  /** Whether saving these values may have changed other fields too. */
  reaches: values => fields.some(field => reaching.test(field.name) && !untouched(field.name, values)),
  /** Leaving a field out of a save keeps its stored value. Send it again once it is edited here. */
  include(mine) {
   const edited = new Set(fields.filter(field => !untouched(field.name, mine)).map(field => group(field.name)))
   for (const field of fields) if (edited.has(group(field.name))) field.disabled = false
  },
  /** List what a merge adds, and the saved values it replaces: those both sides changed, and the text of a page deleted here. */
  changes(mine) {
   const added = new Set(), replaced = new Map()
   combine(mine, (field, path, saved, conflict) => {
    const name = label(field, path, mine[field.name])
    // The placement choice already names a section that was linked, detached or taken off here.
    if (!name || field.name === outlineName && !conflict) return
    added.add(name)
    const deleting = field.name === 'structure' && path[2] === 'deleted' && !saved
    if (deleting) replaced.set(name, short(draft.site.pages.find(page => (page.id ?? page.slug) === path[1]).body))
    else if (conflict) replaced.set(name, short(shown(field, path, saved)))
   })
   return {added: [...added], replaced: [...replaced]}
  },
  /** From here on, this form posts what a fresh tab would, plus the changes made here. */
  take(mine, merged = combine(mine)) {
   const kept = new Set(fields.filter(field => !newer.has(field.name) && !untouched(field.name, mine)).map(field => group(field.name)))
   for (const old of form.querySelectorAll('[data-newer-field]')) old.remove()
   for (const field of fields) {
    const other = newer.get(field.name)
    // Leaving a field out keeps its saved value.
    field.disabled = !other && !kept.has(group(field.name))
    // The text of a page with a linked section is only shown here. Words typed before that stay editable.
    if (other && !field.hidden && 'readOnly' in field) field.readOnly = other.readOnly && same(merged[field.name], other.value)
    if (field.tagName === 'SELECT' && other) for (const option of other.options) if (![...field.options].some(own => own.value === option.value)) field.append(option.cloneNode(true))
   }
   const own = new Set(fields.map(field => field.name))
   for (const [name, other] of newer) if (!own.has(name)) {
    const field = document.createElement('input')
    field.type = 'hidden'; field.name = name; field.value = other.value; field.dataset.newerField = ''
    form.append(field)
   }
   const before = current(known)
   known = Object.fromEntries(fields.map(field => {
    const other = newer.get(field.name)
    return [field.name, !other || alike(field, before[field.name], other.value) ? before[field.name] : other.value]
   }))
   lost = undefined; addresses = newerAddresses ?? addresses
  },
 }
}
