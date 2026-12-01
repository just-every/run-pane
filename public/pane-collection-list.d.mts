import type {CollectionField,CollectionItem} from '../src/pane/collection-types'
export type CollectionListContext={
 today:string;locale?:string;
 collections:{id:string;title:string;fields:CollectionField[];items:(Pick<CollectionItem,'id'|'title'|'featured'|'values'>&{href:string})[]}[];
}
export function isCollectionListField(field:CollectionField):boolean
export function collectionListItems(context:CollectionListContext|undefined,settings:import('../src/pane/sections').CollectionList):{title:string;href:string;date?:string}[]
