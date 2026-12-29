import {autosave} from './pane-draft.mjs'
import {sectionText} from './pane-layout.mjs'

for (const form of document.querySelectorAll('form[data-post-editor],form[data-collection-editor]')) {
 const collection = form.hasAttribute('data-collection-editor'), fields = form.elements
 // "item" is also a method on form.elements.
 const targetId = fields.namedItem(collection ? 'item' : 'id').value
 // Omit an unchanged library so a text merge keeps newer image descriptions.
 // Posts first need their own copy of any images borrowed from the site.
 let hasLibrary = collection, savedMedia = fields.media.defaultValue
 form.addEventListener('formdata', ({formData}) => {
  if (hasLibrary && fields.media.value === savedMedia) formData.delete('media')
 })
 // Native list reads and post saves use {base, posts/collections}. Collection
 // writes and an owner's post conflict carry a site revision instead.
 function revision(value) {
  const id = value?.site ? value.id : value?.base, site = value?.site ?? value
  if (typeof id !== 'string' || !id) return
  let content, post
  if (collection) {
   const group = site.collections?.find(group => group.id === fields.collection.value)
   const item = group?.items.find(item => item.id === targetId)
   const field = group?.fields.find(field => field.id === fields.field.value)
   if (!item || field?.type !== 'richText') return
   content = item.values[field.id]
   if (content === undefined && !field.required) content = {body: ''}
  } else {
   post = site.posts?.find(post => post.id === targetId && !post.deleted)
   content = post?.content
   if (typeof content?.title !== 'string' || typeof content.slug !== 'string') return
  }
  if (typeof content?.body === 'string') return {id, content, hasLibrary: collection || Array.isArray(post.media)}
 }
 function describe({content}, attempted) {
  // Matching words alone don't establish authorship, formatting or media.
  const matches = (sections, title, slug) => sectionText(JSON.parse(sections)).normalize('NFC').trim() === content.body &&
   (collection || title.normalize('NFC').trim() === content.title && slug === content.slug)
  if (matches(fields.sections.value, fields.title?.value, fields.slug?.value))
   return collection ? 'The description text matches this tab. Check formatting and images too.'
    : 'The title, URL and text match this tab. Check formatting and images too.'
  if (attempted && matches(attempted.sections, attempted.title, attempted.slug))
   return 'The saved words match your last save attempt. Your edits in this tab differ.'
  return collection ? 'The saved description differs from this tab.' : 'The saved title, URL or text differs from this tab.'
 }
 function comparison({content}) {
  const words = collection ? content.body || 'Empty description' : content.title + '\nPost URL · ' + content.slug + '\n\n' + content.body
  return words + '\n\nSaved fields\n' + JSON.stringify(content, null, 2)
 }
 autosave(form, {
  saveURL: form.action, readURL: collection ? '/api/pane/collections' : '/api/pane/posts',
  filename: collection ? 'my-item-description.json' : 'my-post-draft.json',
  revision, describe, comparison, address: () => location.href,
  adopt(revision) { hasLibrary = revision.hasLibrary },
  saved(revision, sent) { savedMedia = sent.media },
  // The draft may now hold these images, so undoing the change must send them again.
  unconfirmed(sent) { if (sent.media !== savedMedia) savedMedia = null },
 })
}
