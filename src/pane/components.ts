import { createHash } from 'node:crypto'
import type { Site, Page } from './model'
import { fieldSlug, pageId } from './pages'
import { normalizeSections, sectionText, type Section } from './sections'
export type Component = {id:string; name:string; section:Section}
export function normalizeComponents(value:unknown):Component[]|undefined {
 if(value===undefined)return undefined
 if(!Array.isArray(value)||value.length>100)throw Error('Use at most 100 reusable components.')
 const ids=new Set<string>()
 return value.map(raw=>{
  if(!raw||typeof raw.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(raw.id)||ids.has(raw.id)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120)throw Error('Components need unique identities and names.')
  ids.add(raw.id)
  const section=normalizeSections([raw.section])![0]
  if(section.component)throw Error('Components cannot contain component references.')
  return {id:raw.id,name:raw.name.trim(),section}
 })
}
export function resolveComponents(page:Page,components:Component[]):Page {
 if(!page.sections?.some(section=>section.component))return page
 const sections=page.sections.map(section=>resolveSection(section,components))
 return {...page,sections,body:sectionText(sections)}
}
function resolveSection(section:Section,components:Component[]):Section {
 if(!section.component)return section
 const component=components.find(item=>item.id===section.component)
 if(!component)throw Error('A component is still used by a page. Detach its copies before removing it.')
 return {...component.section,id:section.id,component:component.id,blocks:component.section.blocks.map(block=>({...block,id:'cb-'+createHash('sha256').update(section.id+'\0'+block.id).digest('hex')}))}
}
/** An independent copy starts from the shared words as this save leaves them. */
const detached=(section:Section,components:Component[]):Section=>{const {component:_,...own}=resolveSection(section,components);return own}
/** The same for every tab, so a page that is arranged, undone and arranged again keeps its identities. */
export const startId=(page?:string,collection?:string,post?:string)=>createHash('sha256').update(JSON.stringify([collection,post,page])).digest('hex').slice(0,32)
/** The words of an unarranged page as its first section. */
function firstSection(page:Page):Section {
 const start=startId(pageId(page))
 return {id:'s-'+start,kind:'text',ratio:'1:1',gap:24,paddingTop:32,paddingBottom:32,blocks:[{id:'b-'+start,kind:'text',text:page.body,column:1,span:12,row:1,order:0,align:'left',vertical:'start'}]}
}
const linkedSection=(component:Component,id:string):Section=>({...component.section,id,component:component.id})
type OutlineEntry={id:string;component?:string;mark?:string;from?:string}
/** Which sections a page has, in order, and which of them are linked. It holds no words, only a mark that changes with a section's own content. */
export const sectionOutline=(page:Page):OutlineEntry[]=>(page.sections??[]).map(section=>section.component?{id:section.id,component:section.component}:{id:section.id,mark:createHash('sha256').update(JSON.stringify(section)).digest('hex').slice(0,16)})
/** Undo and Redo send the outline a page had. A section keeps the words it has in this draft. A section that is detached here starts `from` its shared one, with the words `copies` has for it. */
export function outlineFromForm(page:Page,raw:unknown,components:Component[],copies:(id:string)=>Component[]=()=>components):Page {
 if(raw===undefined)return page
 const wanted:OutlineEntry[]=JSON.parse(String(raw)),shape=(entries:OutlineEntry[])=>JSON.stringify(entries.map(({id,component})=>[id,component??'']))
 if(!Array.isArray(wanted)||wanted.length>100||wanted.some(entry=>typeof entry?.id!=='string'||entry.component!==undefined&&typeof entry.component!=='string'))throw Error('Provide the sections of this page.')
 if(shape(wanted)===shape(sectionOutline(page)))return page
 const current=page.sections??[firstSection(page)]
 const link=(id:string,component:string)=>{
  const shared=components.find(item=>item.id===component)
  if(!shared)throw Error('A shared section of this page is not in the draft any more. Use Undo or Redo again, or reload the page.')
  return linkedSection(shared,id)
 }
 const sections=wanted.flatMap(({id,component,from})=>{
  const own=current.find(section=>section.id===id)??(from===undefined?undefined:link(id,from))
  if(!component)return own?[detached(own,copies(id))]:[]
  return [own?.component===component?own:link(id,component)]
 })
 // The page's own first words always stay. They become plain text again below.
 const own=current.find(section=>section.id==='s-'+startId(pageId(page))&&!section.component)
 if(own&&!wanted.some(entry=>entry.id===own.id))sections.unshift(own)
 const [only]=sections,[block]=only?.blocks??[]
 if(!sections.length)return page
 // Without its linked sections, a page that was plain text is plain text again.
 if(!wanted.length&&sections.length===1&&only.blocks.length===1&&block.kind==='text'&&!block.content&&!block.format){
  const {sections:_,...plain}=page
  return {...plain,body:block.text}
 }
 return {...page,sections,body:sectionText(sections)}
}
export function createComponent(site:Site,slug:string,sectionId:string,name:string):Site {
 const page=site.pages.find(page=>page.slug===slug)
 if(!page)throw Error('Choose a page.')
 const section=sectionId==='body'&&!page.sections?firstSection(page):page.sections?.find(section=>section.id===sectionId)
 if(!section)throw Error('Choose a section to save.')
 const id=crypto.randomUUID(),copy={...section};delete copy.component
 return {...site,components:[...(site.components??[]),{id,name,section:copy}],pages:site.pages.map(item=>item===page?{...page,sections:(page.sections??[section]).map(item=>item===section?{...section,component:id}:item)}:item)}
}
/** Shared sections with the words this form holds for them. */
export const componentTexts=(site:Pick<Site,'components'>,input:Record<string,unknown>,prefix='component.')=>site.components?.map(component=>({...component,section:{...component.section,blocks:component.section.blocks.map(block=>{const value=input[prefix+component.id+'.'+block.id];if(typeof value!=='string'||value===block.text)return block;const copy={...block,text:value};delete copy.content;return copy})}}))
export function componentsFromForm(site:Site,input:Record<string,unknown>):Site {
 const components=componentTexts(site,input)
 const pages=site.pages.map(page=>{
  let sections=page.sections
  for(const component of components??[]){
   const choice=input['placement.'+fieldSlug(input,page)+'.'+component.id]
   if(choice===undefined)continue
   const existing=sections?.find(section=>section.component===component.id)
   if(choice==='detach'&&existing)sections=sections!.map(section=>section===existing?detached(section,components!):section)
   else if(choice==='shared'&&!existing){
    sections=[...sections??[firstSection(page)],linkedSection(component,crypto.randomUUID())]
   }
  }
  return sections?{...page,sections,body:sectionText(sections)}:page
 })
 return {...site,components,pages}
}
