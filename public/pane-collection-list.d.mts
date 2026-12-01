import type {CollectionField,CollectionItem} from '../src/pane/collection-types'
export type CollectionListContext={
 today:string;locale?:string;
 collections:{id:string;prefix:string;title:string;fields:CollectionField[];items:CollectionItem[]}[];
}
export function isCollectionListField(field:CollectionField):boolean
export function collectionListItems(context:CollectionListContext|undefined,settings:import('../src/pane/sections').CollectionList):{title:string;href:string;date?:string}[]
