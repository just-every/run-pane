import { isProtected } from './access'
import { importedDestinations, importedParagraphs, rewriteImported } from './imported-copy'
import { importedText } from './import-body'
import { homeSlug, pageId, pagePath } from './pages'
import { standardReplySentence } from './reply-sentence'
import type { SiteForm } from './forms'
import { normalizeSite } from './content'
import { formLabel, label, normalizeForms, ownerOnly } from './form-rules'
import { normalizePageLinks } from './page-extras'
import { normalizeTimeZone } from './schedule-time'
import { normalizeSections, sectionText, type TextBlock } from './sections'
import type { Page, Site } from './model'
import { applyMeasurement, fixedMeasurement, measurementCopy, measurementFields, measures, namesMeasurement, revivesVane, type Measured } from './publisher-measurement'
import { explained, onlyFields, PublishingError, written } from './publishing-errors'
export { explained, onlyFields, PublishingError, written }

export const editable=(site:Site,page:Page)=>!page.deleted&&!page.hidden&&!isProtected(site,page)
const publicPage=(site:Site)=>(slug:string)=>site.pages.some(page=>page.slug===slug&&editable(site,page))

// Forms with any private placement and unused definitions stay entirely owner-managed.
export function publicForm(site:Site,id:string){
 const placements=site.pages.filter(page=>page.formId===id)
 return placements.length>0&&placements.every(page=>editable(site,page))
}
export const ordinary=(form:SiteForm)=>!ownerOnly(form)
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

// A button leads only where a page link may, and needs the same permission.
const linkable=({text,link}:TextBlock)=>{try{return normalizePageLinks([{label:text,url:link?.href}]).length===1}catch{return false}}

/** The library files a person linked from a button of this page. An agent keeps them there, and links no other. */
const linkedFiles=(page:Page|undefined)=>new Set(page?.sections?.flatMap(section=>section.blocks).flatMap(block=>block.kind==='button'&&block.link?.href.startsWith('file:')?[block.link.href]:[]))

// Only self-contained text and image sections. Never resolve an agent-supplied
// component, private library reference, original image, PDF or embed.
const inline=(page:Page,gallery:ReadonlyMap<string,unknown>,scopes:string[],files=linkedFiles(page))=>!page.layout&&page.importedHtml===undefined&&(!page.sections||page.sections.every(section=>
 !section.component&&!section.backgroundImage&&section.blocks.every(block=>
  !block.content&&(block.kind==='button'?scopes.includes('site:upkeep')&&(linkable(block)||files.has(block.link?.href??'')):!block.link)&&(block.kind==='button'||block.kind==='text'||block.kind==='image'&&!block.image?.original||
   block.kind==='gallery'&&block.gallery?.items.every(item=>!item.href&&gallery.has(item.asset))))))

/** A picture reads as its alt text, so an agent gives those words once. */
function namePictures(sections:unknown){
 if(Array.isArray(sections))for(const block of sections.flatMap(section=>Array.isArray(section?.blocks)?section.blocks:[]))
  if(block?.kind==='image'&&block.text===undefined)block.text=block.image?.decorative?'':block.image?.alt
}

/** Never hand a publisher a full workspace snapshot, even on a conflict. */
export function publisherCopy(site:Site,scopes:string[]){
 if(isProtected(site))throw new PublishingError('The site has restricted access.',403)
 const gallery=publicGallery(site)
 return {name:site.name,description:site.description,
  ...(scopes.includes('site:forms')?{forms:site.forms?.filter(form=>publicForm(site,form.id))}:{}),
  ...(measures(scopes)?measurementCopy(site,publicPage(site)):{}),
  pages:site.pages.filter(page=>editable(site,page)).map(page=>{
   const {slug,title,body,business,search,searchBox,links,sections,formId,kind}=page
   return {slug,title,...(kind==='service'?{kind}:{}),body:page.importedHtml===undefined?body:importedParagraphs(page.importedHtml),business,
    ...(scopes.includes('site:upkeep')?{search,searchBox,links}:{}),
    ...(scopes.includes('site:media')&&inline(page,gallery,scopes)?{sections}:{}),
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

/** Which pages earlierCopy leaves out, each counted once under the first reason that applies.
 * Numbers only: a title or an address may be what the owner keeps private. */
export function leftOutOfEarlier(earlier:Site,current:Site){
 const kinds=new Map<string,number>()
 for(const page of earlier.pages){
  if(editable(earlier,page)&&current.pages.some(now=>now.slug===page.slug&&editable(current,now)))continue
  const now=current.pages.find(now=>pageId(now)===pageId(page))??current.pages.find(now=>now.slug===page.slug)
  const kind=page.deleted?'in the trash in that version':page.hidden?'hidden in that version':isProtected(earlier,page)?'behind a password or a sign-in in that version':
   !now?'not on the website any more':now.deleted?'in the trash now':now.hidden?'hidden now':isProtected(current,now)?'behind a password or a sign-in now':'at another address now'
  kinds.set(kind,(kinds.get(kind)??0)+1)
 }
 const count=[...kinds.values()].reduce((sum,pages)=>sum+pages,0)
 return {count,kinds:[...kinds].map(([kind,count])=>({kind,count})),
  note:(count?`${count} ${count===1?'page':'pages'} of that version ${count===1?'is':'are'} not in this list: ${[...kinds].map(([kind,count])=>count+' '+kind).join(', ')}. The owner can look at them in Pane.`:'Every page of that version is in this list.')+
   ' Its forms, goals, posts and collection items are never here and are not counted.'}
}

/** True when a private draft adds nothing to a snapshot except writers' posts. */
export function onlyPostWork(draft:Site,snapshot:Site){
 const pages=({posts,blogPosts,blogs,...site}:Site)=>JSON.stringify(Object.entries({...site,
  blogs:[...(blogs??[])].sort((a,b)=>a.id.localeCompare(b.id))})
  .filter(([,value])=>value!==undefined&&!(Array.isArray(value)&&!value.length)).sort(([a],[b])=>a<b?-1:1))
 return pages(draft)===pages(snapshot)
}

/** The company's time zone, while nobody has named one. Later planned banners and the reply window follow it, so then only a person changes it. */
export function firstClock(site:Site|undefined,timeZone:unknown):Pick<Site,'automations'>{
 const zone=written(()=>normalizeTimeZone(timeZone),'site.timeZone: '),known=site?.automations?.timeZone
 if(known===zone)return {}
 if(known)throw new PublishingError(`The company’s time zone is ${known}, and only a person changes it: in Pane under Pages, in Settings, under Schedules as Business time zone. Leave timeZone out.`,403)
 return {automations:{timeZone:zone,banners:[]}}
}
const onlyNamesClock=(target:Site,live:Site)=>!live.automations&&!!target.automations&&!target.automations.banners.length&&!target.automations.review

/** The draft without pages that are only in it. What the website already has, also hidden or in the trash, stays with the owner. */
export function withoutDrafted(base:Site|null,live:Site|null,slugs:unknown,scopes:string[]):Site|null{
 if(!Array.isArray(slugs)||!slugs.length||slugs.length>100||slugs.some(slug=>typeof slug!=='string'))throw new PublishingError('site.leaveOut must be a list of page slugs, such as ["summer-course"].',400)
 if(!scopes.includes('site:pages'))throw new PublishingError('Taking a new page out of the draft needs a grant that can add pages.',403)
 if(!base)throw new PublishingError('There is no draft to take a page out of. Send the pages the website needs.',400)
 const leaving=new Set<Page>()
 for(const slug of slugs){
  if(live?.pages.some(page=>page.slug===slug||pageId(page)===slug))throw new PublishingError(label('Page','under leaveOut',slug)+' is already part of the website. Only the owner takes it away, in Sites.',403)
  const page=base.pages.find(page=>page.slug===slug)
  if(page&&!editable(base,page))throw new PublishingError(label('Page','under leaveOut',slug)+' is not one you can change.',403)
  if(page)leaving.add(page)
 }
 const pages=base.pages.filter(page=>!leaving.has(page)),placed=new Set(pages.map(page=>page.formId)),gone=new Set([...leaving].map(page=>page.formId))
 return {...base,pages,...(base.forms?{forms:base.forms.filter(form=>!gone.has(form.id)||placed.has(form.id)||live?.forms?.some(old=>old.id===form.id))}:{})}
}

/** Who can free an address that a page in the trash holds. A page that was closed to visitors is not named to an agent. */
const inTrash=(site:Site,page:Page)=>` A page in the trash${editable(site,{...page,deleted:false})?`, “${page.title}”,`:''} holds it, and only a person can free it. Choose another address, or ask an owner, admin or editor: in Pane under Pages, in “Pages and folders”, they add a page with this address and choose “Free this address” there. Once the owner has published that, read the pages again and write the page.`

/** Overlay only named public pages, forms and what the website counts. All other data stays server-side. */
export function applyCopy(base:Site|null, supplied:Site&Measured, scopes:string[], website:string, unchanged=false):Site{
 const forms=scopes.includes('site:forms'),measuring=measures(scopes)
 onlyFields(supplied,['schemaVersion','name','description','pages',...(forms?['forms']:[]),...(measuring?measurementFields:[])],'site')
 const {campaigns:_,...input}=supplied
 if(!Array.isArray(input.pages)||!input.pages.length&&!unchanged&&!(base&&measuring&&namesMeasurement(supplied)))throw new PublishingError('site.pages must be a list with at least one page, such as [{slug, title, body}].',400)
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
   namePictures(page.sections)
   const sections=written(()=>normalizeSections(page.sections),place+': ')
   // The plain text of a page is what its blocks say, so nobody has to write it twice.
   if(sections&&page.body===undefined)page.body=sectionText(sections)
   const old=base?.pages.find(old=>old.slug===page.slug)
   if(!inline(page,gallery,scopes,linkedFiles(old)))throw new PublishingError(place+': Supply text, inline images, current public gallery images and, with permission for page links, buttons to a /site path, an https address, tel: or mailto: only. A button to a library file stays only where a person placed it.',403)
   if(old&&editable(base!,old)&&!inline(old,gallery,scopes))throw new PublishingError(place+': the owner manages the layout here. Leave sections out.',403)
  }
  edits.set(page.slug,page)
 }
 const given=forms?written(()=>normalizeForms(input.forms)):undefined
 const measured=(site:Site)=>measuring?applyMeasurement(base,supplied,publicPage(site),website):{}
 if(!base)return {...input,...(given?{forms:mergeForms(null,input,given)}:{}),...measured(input)}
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
  const holders=base.pages.filter(old=>old.slug===page.slug||pageId(old)===page.slug)
  if(holders.length)throw new PublishingError('This page address is not available: '+page.slug.slice(0,100)+'.'+(holders.every(old=>old.deleted)?inTrash(base,holders[0]):''),403)
  if(page.slug==='contact'&&!forms)throw new PublishingError('A page at contact opens a public form. That needs a grant that can also manage forms.',403)
  pages.push(page)
 }
 if(homeSlug({...base,pages})!==homeSlug(base))throw new PublishingError('A page at home would replace the front page. Choose another address.',403)
 const result={...base,...input,pages,...measured({...base,pages})}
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
 const {name,description,pages,posts,forms:definitions,goals,analytics,analyticsCampaigns,...rest}=site
 const forms=scopes.includes('site:forms')
 const fixedForms=forms?(definitions??[]).flatMap(form=>{
  if(!publicForm(whole,form.id))return [form]
  if(ordinary(form))return []
  return [fixedParts(form)]
 }):definitions
 return JSON.stringify({...rest,forms:fixedForms,...fixedMeasurement(site,scopes,publicPage(whole)),pages:pages.map(page=>{
  if(!editable(site,page))return page
  const {title,body,business,...fixed}=page
  if(fixed.importedHtml!==undefined)fixed.importedHtml=importedDestinations(fixed.importedHtml)
  if(scopes.includes('site:upkeep')){
   delete fixed.search
   delete fixed.searchBox
   delete fixed.links
  }
  if(scopes.includes('site:media')&&inline(page,gallery,scopes))delete fixed.sections
  if(forms&&ordinaryForm(whole,page))delete fixed.formId
  // Pane adds its own standard sentence. The company's words stay protected.
  if(forms&&fixed.replySentence===standardReplySentence(site,page))delete fixed.replySentence
  return fixed
 })})
}
// Plain text, facts, links and search only, at an address live does not use.
// Never the front page, and only an ordinary form, with the forms permission.
function withoutAdded(target:Site,live:Site,scopes:string[],gallery:ReadonlyMap<string,unknown>){
 const forms=scopes.includes('site:forms'),media=scopes.includes('site:media')
 const used=new Set(live.pages.flatMap(page=>[pageId(page),page.slug])),front=homeSlug(target)
 const plain=['slug','title','body','business','kind','search','searchBox','links',...(forms?['replySentence']:[])]
 return {...target,pages:target.pages.filter(page=>used.has(pageId(page))||used.has(page.slug)||page.slug===front||page.kind==='contact'||page.slug==='contact'&&!forms||
  Object.keys(page).some(key=>!plain.includes(key)&&!(key==='formId'&&forms&&ordinaryForm(target,page))&&!(key==='sections'&&media&&inline(page,gallery,scopes))))}
}
/** An imported text keeps its links and pictures. Which one a change of its words would take away, by the page and the address. */
function lostDestination(target:Site,live:Site):string{
 for(const page of live.pages){
  const now=target.pages.find(other=>pageId(other)===pageId(page))
  if(now?.importedHtml===undefined||page.importedHtml===undefined)continue
  const kept=importedDestinations(now.importedHtml).split('\n'),lost=importedDestinations(page.importedHtml).split('\n').find(entry=>entry&&!kept.includes(entry))
  if(!lost)continue
  const [tag,attributes]=JSON.parse(lost) as [string,[string,string][]],leads=new Map(attributes).get(tag==='a'?'href':'alt')
  return `Page "${page.slug}" came with an import, and its text keeps its links and pictures. This change would take away ${tag==='a'?'the link to '+leads:'the picture '+(leads||'without a description')}. Keep the words of a link in the text. A text without it needs a new page at another address: ask the owner first.`
 }
 return ''
}
export function checkPublicationScope(target:Site,live:Site|null,scopes:string[],action?:'publish'|'rollback'){
 const gallery=live?publicGallery(live):new Map()
 const own=live&&onlyNamesClock(target,live)?{...target,automations:undefined}:target
 const compared=live&&scopes.includes('site:pages')?withoutAdded(own,live,scopes,gallery):own
 if(isProtected(target)||live&&outsideCopy(compared,scopes,gallery,target)!==outsideCopy(live,scopes,gallery)
    ||live&&action==='rollback'&&revivesVane(target,live)
    ||!live&&target.forms?.some(form=>!ordinary(form)||!publicForm(target,form.id)))
  throw new PublishingError((live&&lostDestination(target,live)||'This revision changes protected content or settings outside the publishing grant.')+
   (action==='rollback'?' To take back page copy only, read pages with this revision and prepare that copy.':''),403)
}

export function publicationClasses(target:Site,live?:Site){
 const commitment=[target,live].some(site=>site?.pages.some(page=>editable(site,page)&&page.business?.prices.length))
 return commitment?['external','live','commitment']:['external','live']
}
