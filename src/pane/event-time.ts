import type {Collection,CollectionEventTime,CollectionItem} from './collection-types'
import {localInstant,nextLocalDay} from './schedule-time'

export const eventTimeField=(collection:Collection)=>collection.fields.find(field=>field.type==='eventTime')

export function eventTiming(collection:Collection,item:CollectionItem):CollectionEventTime|undefined{
 const field=eventTimeField(collection)
 return field?item.values[field.id] as CollectionEventTime:undefined
}

/** The owner enters the last included day. The day after it is the event's exclusive end. */
export function eventBounds(timing:CollectionEventTime){
 const {allDay,start,end,timeZone}=timing
 const localStart=allDay?start+'T00:00':start
 const localEnd=allDay?nextLocalDay(end+'T00:00'):end
 return {start:localInstant(localStart,timeZone),end:localInstant(localEnd,timeZone),localEnd}
}

export function eventRange(timing:CollectionEventTime,bounds:ReturnType<typeof eventBounds>,locale:string){
 const {allDay,start,end,timeZone}=timing
 if(allDay){
  const format=new Intl.DateTimeFormat(locale,{timeZone:'UTC',dateStyle:'medium'})
  const first=format.format(new Date(start+'T00:00Z'))
  return (start===end?first:first+' to '+format.format(new Date(end+'T00:00Z')))+' (all day)'
 }
 const format=new Intl.DateTimeFormat(locale,{timeZone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
 return format.format(bounds.start)+' to '+format.format(bounds.end)
}
