import type {Site} from './model'
import {PublishingError} from './publisher-content'

const pattern=/^(?:post:(?:[\w-]{1,80}|\*)|item:(?:[\w-]{1,80}|\*):(?:[\w-]{1,80}|\*))$/
export function dateScopes(input:unknown){
 if(input===undefined)return []
 if(!Array.isArray(input)||!input.length||input.length>100||input.some(t=>typeof t!=='string'||!pattern.test(t)))
  throw new PublishingError('Specify post:ID or item:COLLECTION:ID permissions. Use * for an entire segment.',400)
 return [...new Set(input.map(t=>'date:'+t))]
}
export const concreteTarget=(target:string)=>pattern.test(target)&&!target.includes('*')
export function permits(scopes:string[],target:string){
 if(!concreteTarget(target))return false
 const parts=('date:'+target).split(':')
 return scopes.some(scope=>{
  const grant=scope.split(':')
  return scope.startsWith('date:')&&grant.length===parts.length&&grant.every((s,i)=>s===parts[i]||i>=2&&s==='*')
 })
}
export function selectedCopy(site:Site,target:string){
 const [kind,parent,id]=target.split(':')
 if(kind==='post'){
  const post=site.posts?.find(p=>p.id===parent&&!p.deleted&&p.state==='review'&&p.review)
  if(post){
   const {author,media,...copy}=post
   const blog=site.blogs?.find(b=>b.id===post.blog)
   return {...copy,blogSettings:blog}
  }
 }else{
  const collection=site.collections?.find(c=>c.id===parent)
  const item=collection?.items.find(i=>i.id===id)
  if(collection&&item)return {...item,collection:{id:parent,title:collection.title,prefix:collection.prefix}}
 }
 throw new PublishingError('Select a submitted post or an existing item.')
}
