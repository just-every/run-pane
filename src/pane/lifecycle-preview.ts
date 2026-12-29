import type {CollectionRichText} from './collection-types'
import type {ImageContent} from './images'
import type {LifecycleSite,LifecycleTarget} from './lifecycle-types'
import type {Section} from './sections'
import {itemHistoryText} from './lifecycle-item-store'
import {lifecycleItemPath} from './lifecycle-items'
import {blogPostPath} from './post-links'

export type PostOrItem=Exclude<LifecycleTarget,{kind:'page'}>
type Picture={label:string;difference?:string;image?:Pick<ImageContent,'src'|'width'|'height'|'alt'|'decorative'>}
export type RestoreCopy={
 title:string
 body:string
 address:string
 details:{label:string;value?:string|string[]}[]
 pictures:Picture[]
 changes:string[]
 unshown:string[]
}

/** Project only the authorized target. An author's dashboard can have no pages
 * or revisions. The draft behind the form also owns the blog prefixes. */
export function restoreCopy(draft:LifecycleSite,target:PostOrItem,source:LifecycleSite):RestoreCopy|undefined{
 const changes:string[]=[],unshown=new Set<string>(),pictures:Picture[]=[]
 const differs=(a:unknown,b:unknown)=>a!==b&&JSON.stringify(a)!==JSON.stringify(b)
 const compare=(label:string,current:unknown,saved:unknown)=>{if(differs(current,saved))changes.push(label)}
 // Compare the complete saved value, including same-size picture swaps with
 // identical descriptions. Only prepared PNGs go to the comparison screen.
 function picture(label:string,image?:ImageContent,current?:ImageContent){
  if(!image){pictures.push({label});return}
  const {src,width,height,alt,decorative}=image
  let difference
  if(current?.src){
   if(current.src!==src)difference='Different picture'
   else if(current.original!==image.original)difference='Different original image file'
   else if(current.rotation!==image.rotation||differs(current.crop,image.crop))difference='Different crop or rotation'
   else if(differs(current.renditions,image.renditions))difference='Different image sizes'
  }
  pictures.push({label,image:{src,width,height,alt,decorative},difference})
  if(image.original)unshown.add('original image files')
  if(image.crop||image.rotation!==undefined)unshown.add('crop and rotation settings')
  if(image.renditions)unshown.add('other image sizes')
 }
 function blocks(label:string,sections?:Section[],current?:Section[]){
  if(!sections)return
  unshown.add('layout, text formatting, links and phone settings')
  // Both cards number inline images in reading order within this field.
  const images=current?.flatMap(section=>section.blocks).filter(block=>block.image)
  let count=0
  for(const section of sections){
   if(section.backgroundImage)unshown.add('background images')
   for(const block of section.blocks){
    if(block.gallery)unshown.add('galleries')
    if(block.embed)unshown.add('video')
    if(block.image){
     picture(label+' image '+(count+1),block.image,images?.[count]?.image)
     count++
    }
   }
  }
 }
 if(target.kind==='post'){
  const current=draft.posts?.find(row=>row.id===target.id)
  const post=source.posts?.find(row=>row.id===target.id&&row.author===current?.author&&!row.deleted)
  if(!post||!current)return
  const {content}=post
  const address=draft.blogs?.some(blog=>blog.id===post.blog)?blogPostPath(draft,post):'Blog unavailable'
  compare('Title',current.content.title,content.title)
  compare('URL',[current.blog,current.content.slug],[post.blog,content.slug])
  compare('Body text',current.content.body,content.body)
  const details=([['Excerpt','excerpt'],['Public byline','byline'],['Categories','categories'],['Tags','tags']] as const).map(([label,field])=>{
   compare(label,current[field],post[field])
   return {label,value:post[field]}
  })
  compare('Featured image',current.featuredImage,post.featuredImage)
  picture('Featured image',post.featuredImage,current.deleted?undefined:current.featuredImage)
  compare('Body blocks',current.content.sections,content.sections)
  blocks('Body',content.sections,current.deleted?undefined:current.content.sections)
  for(const [label,field] of [['Imported HTML','importedHtml'],['Additional links','links'],['Search settings','search']] as const){
   if(content[field])unshown.add(label)
   compare(label,current.content[field],content[field])
  }
  if(post.media?.length)unshown.add('post media library')
  compare('Post media',current.media??[],post.media??[])
  return {title:content.title,body:content.body,address,details,pictures,changes,unshown:[...unshown]}
 }
 const collection=source.collections?.find(row=>row.id===target.collection)
 const item=collection?.items.find(row=>row.id===target.id)
 if(!collection||!item)return
 const latest=draft.collections?.find(row=>row.id===target.collection)
 const current=latest?.items.find(row=>row.id===target.id)
 const value=(values:Record<string,unknown>,id:string)=>Object.hasOwn(values,id)?values[id]:undefined
 // Values follow field ids, even if the labels or order have changed.
 const labels=new Map([...collection.fields,...(latest?.fields??[])].map(field=>[field.id,field.label]))
 if(current){
  compare('Title',current.title,item.title)
  compare('URL',current.slug,item.slug)
  for(const [id,label] of labels){
   const saved=value(item.values,id)
   compare(saved===undefined?label+' (cleared)':label,value(current.values,id),saved)
  }
 }
 const fields=collection.fields.map(field=>{
  const label=labels.get(field.id)
  return label&&label!==field.label?{...field,label:field.label+' (now '+label+')'}:field
 })
 for(const field of fields){
  const saved=value(item.values,field.id),now=current&&value(current.values,field.id)
  if(field.type==='image')picture(field.label,saved as ImageContent|undefined,now as ImageContent|undefined)
  if(field.type==='richText')blocks(field.label,(saved as CollectionRichText|undefined)?.sections,(now as CollectionRichText|undefined)?.sections)
 }
 return {title:item.title,body:itemHistoryText({...collection,fields},item),address:lifecycleItemPath(collection,item),details:[],pictures,changes,unshown:[...unshown]}
}
