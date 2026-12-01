import type {Collection,CollectionEventTime,CollectionItem} from './collection-types'
import {localAt,localDayStart,localInstant,nextLocalDay} from './schedule-time'

export function normalizeEventTimeZone(value:unknown):string{
 if(typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_+/-]{0,79}$/.test(value)){
  try{return new Intl.DateTimeFormat('en',{timeZone:value}).resolvedOptions().timeZone}catch{}
 }
 throw Error('Choose an IANA time zone, such as America/Chicago or Europe/London.')
}

export const eventTimeField=(collection:Collection)=>collection.fields.find(field=>field.type==='eventTime')

export function eventTiming(collection:Collection,item:CollectionItem):CollectionEventTime|undefined{
 const field=eventTimeField(collection)
 return field?item.values[field.id] as CollectionEventTime:undefined
}

/** The owner enters the last included day. The day after it is the event's exclusive end. */
export function eventBounds(timing:CollectionEventTime){
 const {allDay,start,end,timeZone}=timing
 if(!allDay)return {start:localInstant(start,timeZone),end:localInstant(end,timeZone),localEnd:end}
 const first=localDayStart(start,timeZone),last=start===end?first:localDayStart(end,timeZone)
 if(localAt(first,timeZone).slice(0,10)!==start||localAt(last,timeZone).slice(0,10)!==end)throw Error('Choose calendar dates that exist in the event time zone.')
 const localEnd=nextLocalDay(end+'T00:00')
 return {start:first,end:localDayStart(localEnd.slice(0,10),timeZone),localEnd}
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
