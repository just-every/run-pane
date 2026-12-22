import { isProtected } from './access'
import { importedDestinations, importedParagraphs, rewriteImported } from './imported-copy'
import { importedText } from './import-body'
import { homeSlug, pageId, pagePath } from './pages'
import { standardReplySentence } from './reply-sentence'
import type { SiteForm } from './forms'
import type { Page, Site } from './model'

export class PublishingError extends Error {
 constructor(message:string, public status=409){super(message)}
}

export const editable=(site:Site,page:Page)=>!page.deleted&&!page.hidden&&!isProtected(site,page)

// Forms with any private placement and unused definitions stay entirely owner-managed.
function publicForm(site:Site,id:string){
 const placements=site.pages.filter(page=>page.formId===id)
 return placements.length>0&&placements.every(page=>editable(site,page))
}
const ordinary=(form:SiteForm)=>!form.redirect&&form.fields.some(field=>field.type==='email'&&field.required)
 &&form.fields.every(field=>['text','choice','date','email','phone','address'].includes(field.type))
const ordinaryForm=(site:Site,page:Page)=>!!page.formId&&publicForm(site,page.formId)&&!!site.forms?.some(form=>form.id===page.formId&&ordinary(form))

// Only reference images that visitors can already fetch from a public gallery.
// Never return the library's private filenames, folders or original bytes.
export function publicGallery(site:Site){
 const images=new Map<string,{id:string;alt:string;decorative:boolean;path:string}>()
 const library=new Map(site.media?.map(asset=>[asset.id,asset.image]))
 for(const page of site.pages){
  if(!editable(site,page))continue
  for(const section of page.sections??[])for(const block of section.blocks)for(const {asset} of block.gallery?.items??[]){
   const image=library.get(asset)
   if(image)images.set(asset,{id:asset,alt:image.alt??'',decorative:image.decorative,
    path:pagePath(site,page.slug)+'?pane-image='+encodeURIComponent(block.id+':'+asset)+'&width=0'})
  }
 }
 return images
}

// Only self-contained text and image sections. Never resolve an agent-supplied
// component, private library reference, original image, PDF or embed.
const inline=(page:Page,gallery:ReadonlyMap<string,unknown>)=>!page.layout&&page.importedHtml===undefined&&(!page.sections||page.sections.every(section=>
 !section.component&&!section.backgroundImage&&section.blocks.every(block=>
  !block.link&&!block.content&&(block.kind==='text'||block.kind==='image'&&!block.image?.original||
   block.kind==='gallery'&&block.gallery?.items.every(item=>!item.href&&gallery.has(item.asset))))))

/** Never hand a publisher a full workspace snapshot, even on a conflict. */
export function publisherCopy(site:Site,scopes:string[]){
 if(isProtected(site))throw new PublishingError('The site has restricted access.',403)
 const gallery=publicGallery(site)
 return {name:site.name,description:site.description,
  ...(scopes.includes('site:forms')?{forms:site.forms?.filter(form=>publicForm(site,form.id))}:{}),
  pages:site.pages.filter(page=>editable(site,page)).map(page=>{
   const {slug,title,body,business,search,searchBox,links,sections,formId}=page
   return {slug,title,body:page.importedHtml===undefined?body:importedParagraphs(page.importedHtml),business,
    ...(scopes.includes('site:upkeep')?{search,searchBox,links}:{}),
    ...(scopes.includes('site:media')&&inline(page,gallery)?{sections}:{}),
    ...(scopes.includes('site:forms')&&formId&&publicForm(site,formId)?{formId}:{})}
  })}
}

/** Earlier copy for pages that are public now. Empty values are explicit, so
 * preparing it also removes facts that were added since. */
export function earlierCopy(earlier:Site,current:Site,scopes:string[]){
 const {name,description,pages}=publisherCopy(earlier,scopes)
 const open=new Set(current.pages.filter(page=>editable(current,page)).map(page=>page.slug))
 return {name,description,pages:pages.filter(page=>open.has(page.slug)).map(({slug,title,body,business,search,searchBox,links,sections})=>
  ({slug,title,body,business:business??null,...(sections?{sections}:{}),
   ...(scopes.includes('site:upkeep')?{search:search??null,searchBox:searchBox??false,links:links??[]}:{})}))}
}

/** True when a private draft adds nothing to a snapshot except writers' posts. */
export function onlyPostWork(draft:Site,snapshot:Site){
 const pages=({posts,blogPosts,blogs,...site}:Site)=>JSON.stringify(Object.entries({...site,
  blogs:[...(blogs??[])].sort((a,b)=>a.id.localeCompare(b.id))})
  .filter(([,value])=>value!==undefined&&!(Array.isArray(value)&&!value.length)).sort(([a],[b])=>a<b?-1:1))
 return pages(draft)===pages(snapshot)
}

export function onlyFields(value:unknown,allowed:string[]){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new PublishingError('Unsupported fields for this action.',400)
 const other=Object.keys(value).filter(field=>!allowed.includes(field))
 if(other.length)throw new PublishingError('Unsupported fields for this action: '+other.join(', ').slice(0,200)+'. Allowed here: '+allowed.join(', ')+'.',400)
}

/** Overlay only named public pages and forms. All other data stays server-side. */
export function applyCopy(base:Site|null, input:Site, scopes:string[]){
 const forms=scopes.includes('site:forms')
 onlyFields(input,['schemaVersion','name','description','pages',...(forms?['forms']:[])])
 if(!Array.isArray(input.pages)||!input.pages.length)throw new PublishingError('Supply page copy.',400)
 const gallery=base?publicGallery(base):new Map()
 const adding=scopes.includes('site:pages')
 const edits=new Map<string,Page>()
 for(const page of input.pages){
  const added=adding&&!!base&&!base.pages.some(old=>old.slug===page?.slug&&editable(base,old))
  onlyFields(page,['slug','title','body','business',...(added?['kind']:[]),...(forms?['formId']:[]),
   ...(scopes.includes('site:upkeep')?['search','searchBox','links']:[]),
   ...(scopes.includes('site:media')?['sections']:[])])
  if(page.sections&&!inline(page,gallery))throw new PublishingError('Supply text, inline images or current public gallery images only.',403)
  if(typeof page.slug!=='string'||edits.has(page.slug))throw new PublishingError('Choose each page once.',400)
  edits.set(page.slug,page)
 }
 if(!base)return input
 const pages=base.pages.map(page=>{
  const edit=edits.get(page.slug)
  if(!edit||!editable(base,page))return page
  edits.delete(page.slug)
  if(page.importedHtml===undefined||typeof edit.body!=='string')return {...page,...edit}
  const importedHtml=rewriteImported(page.importedHtml,edit.body)
  return {...page,...edit,importedHtml,body:importedText(importedHtml)}
 })
 // A new address only. A hidden, deleted or restricted page is still taken.
 for(const page of edits.values()){
  if(!adding)throw new PublishingError('Choose existing public pages. A new page needs a grant that can add pages.',403)
  if(base.pages.some(old=>old.slug===page.slug||pageId(old)===page.slug))throw new PublishingError('This page address is not available: '+page.slug.slice(0,100)+'.',403)
  if(page.kind!==undefined&&page.kind!=='service')throw new PublishingError('A new page can only have the kind service.',400)
  if(page.slug==='contact'&&!forms)throw new PublishingError('A page at contact opens a public form. That needs a grant that can also manage forms.',403)
  pages.push(page)
 }
 if(homeSlug({...base,pages})!==homeSlug(base))throw new PublishingError('A page at home would replace the front page. Choose another address.',403)
 const result={...base,...input,pages}
 if(input.forms!==undefined){
  const merged=new Map(base.forms?.map(form=>[form.id,form]))
  const seen=new Set<string>()
  for(const form of input.forms){
   if(seen.has(form.id)||merged.has(form.id)&&!publicForm(base,form.id)||!publicForm(result,form.id))
    throw new PublishingError('Choose each public form once and place new forms on a public page.',403)
   seen.add(form.id)
   merged.set(form.id,form)
  }
  result.forms=[...merged.values()]
 }
 return result
}

// Compare both snapshots at prepare, approval, autonomous publication and
// rollback. Keep sensitive fields and their placements in the comparison.
// `whole` also has the pages this grant added, where a new form may stand.
function outsideCopy(site:Site,scopes:string[],gallery:ReadonlyMap<string,unknown>,whole=site){
 // Private posts never reach the public site. Their own grants protect them.
 const {name,description,pages,posts,forms:definitions,...rest}=site
 const forms=scopes.includes('site:forms')
 const fixedForms=forms?(definitions??[]).flatMap(form=>{
  if(!publicForm(whole,form.id))return [form]
  if(ordinary(form))return []
  return [{...form,name:'',submit:'',confirmation:'',
   fields:form.fields.filter(field=>!['text','choice','date'].includes(field.type)||field.key==='name')}]
 }):definitions
 return JSON.stringify({...rest,forms:fixedForms,pages:pages.map(page=>{
  if(!editable(site,page))return page
  const {title,body,business,...fixed}=page
  if(fixed.importedHtml!==undefined)fixed.importedHtml=importedDestinations(fixed.importedHtml)
  if(scopes.includes('site:upkeep')){
   delete fixed.search
   delete fixed.searchBox
   delete fixed.links
  }
  if(scopes.includes('site:media')&&inline(page,gallery))delete fixed.sections
  if(forms&&ordinaryForm(whole,page))delete fixed.formId
  // Pane adds its own standard sentence. The company's words stay protected.
  if(forms&&fixed.replySentence===standardReplySentence(site,page))delete fixed.replySentence
  return fixed
 })})
}
// Plain text, facts, links and search only, at an address live does not use.
// Never the front page, and only an ordinary form, with the forms permission.
function withoutAdded(target:Site,live:Site,forms:boolean){
 const used=new Set(live.pages.flatMap(page=>[pageId(page),page.slug])),front=homeSlug(target)
 const plain=['slug','title','body','business','kind','search','searchBox','links',...(forms?['replySentence']:[])]
 return {...target,pages:target.pages.filter(page=>used.has(pageId(page))||used.has(page.slug)||page.slug===front||page.kind==='contact'||page.slug==='contact'&&!forms||
  Object.keys(page).some(key=>!plain.includes(key)&&!(key==='formId'&&forms&&ordinaryForm(target,page))))}
}
export function checkPublicationScope(target:Site,live:Site|null,scopes:string[],action?:'publish'|'rollback'){
 const gallery=live?publicGallery(live):new Map()
 const compared=live&&scopes.includes('site:pages')?withoutAdded(target,live,scopes.includes('site:forms')):target
 if(isProtected(target)||live&&outsideCopy(compared,scopes,gallery,target)!==outsideCopy(live,scopes,gallery)
    ||!live&&target.forms?.some(form=>!ordinary(form)||!publicForm(target,form.id)))
  throw new PublishingError('This revision changes protected content or settings outside the publishing grant.'+
   (action==='rollback'?' To take back page copy only, read pages with this revision and prepare that copy.':''),403)
}

export function publicationClasses(target:Site,live?:Site){
 const commitment=[target,live].some(site=>site?.pages.some(page=>editable(site,page)&&page.business?.prices.length))
 return commitment?['external','live','commitment']:['external','live']
}
