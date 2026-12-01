import {isCollectionListField,type CollectionListContext} from '../../public/pane-collection-list.mjs'
import type {Site} from './model'
import {localAt} from './schedule-time'

export function collectionListContext(site:Site,selected?:Set<string>):CollectionListContext {
 const collections=(site.collections??[]).filter(collection=>!selected||selected.has(collection.id)).map(collection=>{
  const fields=collection.fields.filter(isCollectionListField)
  return {...collection,fields,items:collection.items.map(item=>({...item,values:Object.fromEntries(fields.filter(field=>Object.hasOwn(item.values,field.id)).map(field=>[field.id,item.values[field.id]]))}))}
 })
 return {collections,today:localAt(Date.now(),site.automations?.timeZone??'America/New_York').slice(0,10),locale:site.locale?.locale}
}
