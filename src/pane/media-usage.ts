import {collectionItemPage,collectionRichSections} from './collection-page'
import {postFiles} from './library-files'
import {showsImported} from './imported-files'
import {sectionMediaReferences} from './sections'
import type {Page,Site} from './model'

export type MediaUse={page:string;title:string;slug:string;kind:'page'|'post'|'item'|'component'}
export type MediaKind='image'|'pdf'

/** Include unpublished, protected and retained content; never infer use from a filename. */
export function mediaUses(site:Site,kind:MediaKind,id:string):MediaUse[]{
 const uses:MediaUse[]=[]
 const inspect=(page:Page,type:MediaUse['kind'],identity=page.id??page.slug,additionalImageUse=false)=>{
  const used=kind==='image'?additionalImageUse||showsImported(page,id)||page.sections?.some(section=>sectionMediaReferences(section).some(item=>item.asset===id)):postFiles(site,page).some(file=>file.id===id)||page.links?.some(link=>link.url==='file:'+id||link.url==='/site/files/'+id)
  if(used)uses.push({page:identity,title:page.title,slug:page.slug,kind:type})
 }
 for(const page of site.pages)inspect(page,'page')
 for(const post of [...(site.posts??[]),...(site.blogPosts??[])])inspect(post.content,'post',post.id)
 for(const collection of site.collections??[])for(const item of collection.items){
  const page=collectionItemPage(site,collection,item)
  inspect(page,'item',page.id,kind==='image'&&collectionRichSections(collection,item).some(section=>section.backgroundImage?.asset===id))
 }
 for(const component of site.components??[])inspect({slug:component.id,title:component.name,body:'',sections:[component.section]},'component',component.id)
 return distinctUses(uses)
}

export function distinctUses(uses:MediaUse[]):MediaUse[]{
 return [...new Map(uses.map(use=>[JSON.stringify([use.kind,use.page,use.slug]),use])).values()]
}

export class MediaInUse extends Error {
 constructor(public uses:MediaUse[]){super('This file is still in use. Remove every placement before deleting it.')}
}
