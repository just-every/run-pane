import type {CollectionField,CollectionItem} from '../src/pane/collection-types'
type ListItem=Pick<CollectionItem,'id'|'title'|'featured'|'values'>&{href:string}
export type CollectionListContext={
 today:string;locale?:string;
 collections:{id:string;title:string;fields:CollectionField[];items:ListItem[]}[];
}
export function isCollectionListField(field:CollectionField):boolean
export function collectionListItems(context:CollectionListContext|undefined,settings:import('../src/pane/sections').CollectionList):ListItem[]
