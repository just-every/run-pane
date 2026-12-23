import { isProtected } from './access'
import { importedDestinations, importedParagraphs, rewriteImported } from './imported-copy'
import { importedText } from './import-body'
import { homeSlug, pageId, pagePath } from './pages'
import { standardReplySentence } from './reply-sentence'
import type { SiteForm } from './forms'
import { normalizeSite } from './content'
import { formLabel, label, normalizeForms, ownerOnly } from './form-rules'
import { normalizeSections } from './sections'
import type { Page, Site } from './model'
import { normalizeGoals } from './goals'
import { normalizeCampaigns } from './visit-dimensions'

export class PublishingError extends Error {
 constructor(message:string, public status=409){super(message)}
}

/** Pane's own checks throw a plain Error written for the person who sent the
 * input. Pass those words on, with the place they are about. A database or
 * runtime error is not about the input and stays as it is, for the last catch. */
export function explained(error:unknown,status=400,place=''):unknown{
 return error instanceof Error&&error.name==='Error'&&!(error instanceof PublishingError)&&!error.message.includes('D1_')
  ?new PublishingError(place+error.message,status):error
}
export function written<T>(check:()=>T,place=''):T{
 try{return check()}catch(error){throw explained(error,400,place)}
}

export const editable=(site:Site,page:Page)=>!page.deleted&&!page.hidden&&!isProtected(site,page)

// Forms with any private placement and unused definitions stay entirely owner-managed.
function publicForm(site:Site,id:string){
 const placements=site.pages.filter(page=>page.formId===id)
 return placements.length>0&&placements.every(page=>editable(site,page))
}
const ordinary=(form:SiteForm)=>!ownerOnly(form)
const ordinaryForm=(site:Site,page:Page)=>!!page.formId&&publicForm(site,page.formId)&&!!site.forms?.some(form=>form.id===page.formId&&ordinary(form))
// What stays fixed on a public form that holds consent, a file or a redirect.
const fixedParts=(form:SiteForm)=>({...form,name:'',submit:'',confirmation:'',
 fields:form.fields.filter(field=>!['text','choice','date'].includes(field.type)||field.key==='name')})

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
  ...(scopes.includes('site:upkeep')?{campaigns:site.analyticsCampaigns??[],goals:(site.goals??[]).filter(({page})=>!page||site.pages.some(at=>at.slug===page&&editable(site,at)))}:{}),
  pages:site.pages.filter(page=>editable(site,page)).map(page=>{
   const {slug,title,body,business,search,searchBox,links,sections,formId,kind}=page
   return {slug,title,...(kind==='service'?{kind}:{}),body:page.importedHtml===undefined?body:importedParagraphs(page.importedHtml),business,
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

export function onlyFields(value:unknown,allowed:string[],place='The input'){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new PublishingError(`${place} ${value===undefined?'is missing. Send':'must be'} an object with ${allowed.join(', ')}.`,400)
 const other=Object.keys(value).filter(field=>!allowed.includes(field))
 if(other.length)throw new PublishingError((place==='The input'?'':place+': ')+'Unsupported fields for this action: '+other.join(', ').slice(0,200)+'. Allowed here: '+allowed.join(', ')+'.',400)
}

/** The labels a site has and the supplied ones after them. A publisher adds a label and never removes one. */
function withCampaigns(base:Site|null,campaigns:unknown){
 if(!Array.isArray(campaigns))throw new PublishingError('site.campaigns must be a list of campaign labels, such as ["spring-sale"].',400)
 return written(()=>normalizeCampaigns([...(base?.analyticsCampaigns??[]),...campaigns]),'site.campaigns: ')
}

/** The goals a site has and the supplied ones after them. One that is there already may be sent again unchanged. */
function withGoals(site:Site,goals:unknown){
 if(!Array.isArray(goals))throw new PublishingError('site.goals must be a list of conversion goals, such as [{name:"Quote", type:"form", page:"contact"}].',400)
 for(const [index,goal] of goals.entries())onlyFields(goal,['id','name','type','page','target'],`goals[${index}]`)
 const had=site.goals??[],fresh=goals.filter(goal=>!had.some(old=>old.name===goal.name&&old.type===goal.type&&old.page===goal.page&&old.target===goal.target))
 for(const {page} of fresh)if(page!==undefined&&!site.pages.some(old=>old.slug===page&&editable(site,old)))throw new PublishingError('site.goals: a goal can name only a public page.',400)
 return fresh.length?written(()=>normalizeGoals([...had,...fresh],site.pages),'site.goals: '):site.goals
}

/** Overlay only named public pages, forms, and added campaign labels and goals. All other data stays server-side. */
export function applyCopy(base:Site|null, supplied:Site&{campaigns?:unknown}, scopes:string[]){
 if(supplied?.goals===undefined||!scopes.includes('site:upkeep'))return overlay(base,supplied,scopes)
 const {goals,...rest}=supplied,result=overlay(base,rest,scopes)
 return {...result,goals:withGoals(result,goals)}
}
function overlay(base:Site|null, supplied:Site&{campaigns?:unknown}, scopes:string[]):Site{
 const forms=scopes.includes('site:forms'),upkeep=scopes.includes('site:upkeep')
 onlyFields(supplied,['schemaVersion','name','description','pages',...(forms?['forms']:[]),...(upkeep?['campaigns','goals']:[])],'site')
 const {campaigns,...copy}=supplied
 const input:Site=campaigns===undefined?copy:{...copy,analyticsCampaigns:withCampaigns(base,campaigns)}
 if(!Array.isArray(input.pages)||!input.pages.length)throw new PublishingError('site.pages must be a list with at least one page, such as [{slug, title, body}].',400)
 const gallery=base?publicGallery(base):new Map()
 const adding=scopes.includes('site:pages')
 const edits=new Map<string,Page>()
 for(const [index,page] of input.pages.entries()){
  const place=pageLabel(page,index)
  const present=base?.pages.find(old=>old.slug===page?.slug&&editable(base,old))
  // A new page may say it is a service. One that already is may say so again.
  onlyFields(page,['slug','title','body','business',...(present?present.kind==='service':adding)?['kind']:[],...(forms?['formId']:[]),
   ...(scopes.includes('site:upkeep')?['search','searchBox','links']:[]),
   ...(scopes.includes('site:media')?['sections']:[])],place)
  if(typeof page.slug!=='string')throw new PublishingError(place+` needs a slug, the page's address, such as about.`,400)
  if(edits.has(page.slug))throw new PublishingError(place+' is in the list twice. Send each page once.',400)
  if(page.kind!==undefined&&page.kind!=='service')throw new PublishingError(place+': a new page can only have the kind service. Leave kind out for an ordinary page.',400)
  if(page.sections!==undefined){
   written(()=>normalizeSections(page.sections),place+': ')
   if(!inline(page,gallery))throw new PublishingError(place+': Supply text, inline images or current public gallery images only.',403)
   const old=base?.pages.find(old=>old.slug===page.slug)
   if(old&&editable(base!,old)&&!inline(old,gallery))throw new PublishingError(place+': the owner manages the layout here. Leave sections out.',403)
  }
  edits.set(page.slug,page)
 }
 const given=forms?written(()=>normalizeForms(input.forms)):undefined
 if(!base)return given?{...input,forms:mergeForms(null,input,given)}:input
 const pages=base.pages.map(page=>{
  const edit=edits.get(page.slug)
  if(!edit||!editable(base,page))return page
  edits.delete(page.slug)
  if(page.importedHtml===undefined||typeof edit.body!=='string')return {...page,...edit}
  const importedHtml=written(()=>rewriteImported(page.importedHtml!,edit.body),`Page "${page.slug}": `)
  return {...page,...edit,importedHtml,body:importedText(importedHtml)}
 })
 // A new address only. A hidden, deleted or restricted page is still taken.
 for(const page of edits.values()){
  if(!adding)throw new PublishingError(label('Page','under pages',page.slug)+' is not one you can change. Choose existing public pages. A new page needs a grant that can add pages.',403)
  if(base.pages.some(old=>old.slug===page.slug||pageId(old)===page.slug))throw new PublishingError('This page address is not available: '+page.slug.slice(0,100)+'.',403)
  if(page.slug==='contact'&&!forms)throw new PublishingError('A page at contact opens a public form. That needs a grant that can also manage forms.',403)
  pages.push(page)
 }
 if(homeSlug({...base,pages})!==homeSlug(base))throw new PublishingError('A page at home would replace the front page. Choose another address.',403)
 const result={...base,...input,pages}
 if(given)result.forms=mergeForms(base,result,given)
 if(forms)checkPlacements(base,result)
 return result
}

const pageLabel=(page:Page,index:number)=>label('Page',`pages[${index}]`,page?.slug)

/** Validate the merged copy. When it is refused, say which supplied page is the
 * cause, and which part of it when that part does not even have its shape. */
export function checkedCopy(site:Site,input:Site){
 try{return normalizeSite(site)}catch(error){
  const {components,media,forms}=site
  const check=(page:Page)=>normalizeSite({name:'Site',description:'',components,media,forms,pages:[page]})
  const passes=(page:Page)=>{try{check(page);return true}catch{return false}}
  for(const [index,{slug}] of input.pages.entries()){
   const page=site.pages.find(page=>page.slug===slug)
   if(page)try{check(page)}catch(cause){
    const place=pageLabel(page,index)+': ',told=explained(cause,400,place)
    if(told instanceof PublishingError)throw new PublishingError(told.message.replace(`Page "${slug}": `,''),told.status)
    const part=(['business','search','links'] as const).find(key=>passes({...page,[key]:undefined}))
    throw part?new PublishingError(place+part+' does not have the right shape. Read a page that has it, or see docs/AGENT.md.',400):cause
   }
  }
  throw explained(error)
 }
}

/** Put each supplied form over the one it replaces, or say why it cannot. */
function mergeForms(base:Site|null,result:Site,given:SiteForm[]){
 const merged=new Map(base?.forms?.map(form=>[form.id,form]))
 for(const [index,form] of given.entries()){
  const refuse=(reason:string)=>{throw new PublishingError(formLabel(form,index)+': '+reason,403)}
  const prior=merged.get(form.id)
  if(prior&&!publicForm(base!,form.id))refuse('this id belongs to a form the owner manages. Choose another id.')
  if(!publicForm(result,form.id))refuse(`it is on no public page. Send a public page under pages with formId "${form.id}".`)
  const reason=ownerOnly(form)
  if(!prior||ordinary(prior)){
   if(reason)refuse(reason)
  }else if(!reason||JSON.stringify(fixedParts(form))!==JSON.stringify(fixedParts(prior)))
   refuse('the owner manages part of this form. Change only its name, submit, confirmation and its text, choice and date questions. Send its redirect, its field "name" and every other field exactly as pages returns them, in the same order.')
  merged.set(form.id,form)
 }
 return [...merged.values()]
}

// A form keeps a public page, and a form the owner manages keeps the pages it has.
function checkPlacements(base:Site,result:Site){
 for(const [index,page] of result.pages.entries()){
  const before=base.pages[index]?.formId,next=page.formId
  if(before===next)continue
  const from=base.forms?.find(form=>form.id===before),to=base.forms?.find(form=>form.id===next)
  const refuse=(reason:string)=>{throw new PublishingError(`Page "${page.slug}": ${reason}`,403)}
  if(from&&(!publicForm(base,from.id)||!ordinary(from)))refuse('the owner manages the form here. Leave formId out.')
  if(to&&(!publicForm(base,to.id)||!ordinary(to)))refuse('the owner decides where this form goes. Choose another formId or leave it out.')
  if(from&&!publicForm(result,from.id))refuse(`its form "${from.id}" would be on no page. Keep it here or place it on another public page.`)
 }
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
  return [fixedParts(form)]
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
 const paged=live&&scopes.includes('site:pages')?withoutAdded(target,live,scopes.includes('site:forms')):target
 // Labels and goals this grant may add. Losing or changing one that is live stays a protected change.
 const upkeep=live&&scopes.includes('site:upkeep')
 const labelled=upkeep&&(live.analyticsCampaigns??[]).every(label=>target.analyticsCampaigns?.includes(label))
 const counted=upkeep&&(live.goals??[]).every(goal=>target.goals?.some(kept=>JSON.stringify(kept)===JSON.stringify(goal)))
 const compared={...paged,...(labelled?{analyticsCampaigns:live.analyticsCampaigns}:{}),...(counted?{goals:live.goals}:{})}
 if(isProtected(target)||live&&outsideCopy(compared,scopes,gallery,target)!==outsideCopy(live,scopes,gallery)
    ||!live&&target.forms?.some(form=>!ordinary(form)||!publicForm(target,form.id)))
  throw new PublishingError('This revision changes protected content or settings outside the publishing grant.'+
   (action==='rollback'?' To take back page copy only, read pages with this revision and prepare that copy.':''),403)
}

export function publicationClasses(target:Site,live?:Site){
 const commitment=[target,live].some(site=>site?.pages.some(page=>editable(site,page)&&page.business?.prices.length))
 return commitment?['external','live','commitment']:['external','live']
}
