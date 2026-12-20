import { isProtected } from './access'
import type { Page, Site } from './model'

export class PublishingError extends Error {
 constructor(message:string, public status=409){super(message)}
}

const editable=(site:Site,page:Page)=>!page.deleted&&!page.hidden&&!isProtected(site,page)

/** Never hand a publisher a full workspace snapshot, even on a conflict. */
export function publisherCopy(site:Site){
 if(isProtected(site))throw new PublishingError('The site has restricted access.',403)
 return {name:site.name,description:site.description,pages:site.pages.filter(page=>editable(site,page))
  .map(({slug,title,body,business})=>({slug,title,body,business}))}
}

export function onlyFields(value:unknown,allowed:string[]){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(field=>!allowed.includes(field)))
  throw new PublishingError('Unsupported fields for this action.',400)
}

/** Overlay public copy on the server. Keep owner settings, forms, consent,
 * code, access rules, private posts and all other page data out of the input. */
export function applyCopy(base:Site|null, input:Site){
 onlyFields(input,['schemaVersion','name','description','pages'])
 if(!Array.isArray(input.pages)||!input.pages.length)throw new PublishingError('Supply page copy.',400)
 const edits=new Map<string,Page>()
 for(const page of input.pages){
  onlyFields(page,['slug','title','body','business'])
  if(typeof page.slug!=='string'||edits.has(page.slug))throw new PublishingError('Choose each page once.',400)
  edits.set(page.slug,page)
 }
 if(!base)return input
 const pages=base.pages.map(page=>{
  const edit=edits.get(page.slug)
  if(!edit||!editable(base,page))return page
  edits.delete(page.slug)
  return {...page,...edit}
 })
 if(edits.size)throw new PublishingError('Choose existing public pages.',403)
 return {...base,...input,pages}
}

// A whole-site rollback must not undo a later access restriction, opt-in
// wording, code setting or another independent publication.
function outsideCopy(site:Site){
 const {name,description,pages,...rest}=site
 return JSON.stringify({...rest,pages:pages.map(page=>{
  if(!editable(site,page))return page
  const {title,body,business,...fixed}=page
  return fixed
 })})
}
export function checkPublicationScope(target:Site,live:Site|null){
 if(isProtected(target)||live&&outsideCopy(target)!==outsideCopy(live))
  throw new PublishingError('This change includes content or settings outside delegated page copy. Ask the owner to review it in Sites.',403)
}

export function publicationClasses(target:Site,live?:Site){
 const commitment=[target,live].some(site=>site?.pages.some(page=>editable(site,page)&&page.business?.prices.length))
 return commitment?['external','live','commitment']:['external','live']
}
