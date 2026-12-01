import {isCollectionListField,type CollectionListContext} from '../../public/pane-collection-list.mjs'
import {collectionItemPath} from './collection-page'
import type {Site} from './model'
import {defaultBusinessTimeZone,localAt} from './schedule-time'

export function collectionListContext(site:Site,selected?:Set<string>,previewRoot?:string):CollectionListContext {
 const collections=(site.collections??[]).filter(collection=>!selected||selected.has(collection.id)).map(collection=>{
  const fields=collection.fields.filter(isCollectionListField)
  const items=collection.items.map(item=>{
   const path=collectionItemPath(collection,item)
   const values=Object.fromEntries(fields.filter(field=>Object.hasOwn(item.values,field.id)).map(field=>[field.id,item.values[field.id]]))
   return {id:item.id,title:item.title,featured:item.featured,href:previewRoot?previewRoot+path.slice('/site'.length):path,values}
  })
  return {id:collection.id,title:collection.title,fields,items}
 })
 return {collections,today:localAt(Date.now(),site.automations?.timeZone??defaultBusinessTimeZone).slice(0,10),locale:site.locale?.locale}
}
