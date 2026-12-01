import {collectionItemPath} from './collection-page'
import type {Collection,CollectionEventTime,CollectionItem,CollectionRichText} from './collection-types'
import {eventBounds,eventRange,eventTiming} from './event-time'
import {normalizeLocale} from './locale'
import type {Site} from './model'
import {addMonths,localAt} from './schedule-time'
import {escape} from './ui/kit'

const isMonth=(value:string)=>/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)
const monthURL=(path:string,month:string)=>path+'?view=month&month='+month
export const eventDownload='?pane-calendar=ics'

function listEvents(events:ReturnType<typeof eventsFor>,label:string,id:string,locale:string):string{
 const rows=events.map(({name,href,timing,bounds})=>
  `<li><a href="${escape(href)}">${escape(name)}</a><br>${escape(eventRange(timing,bounds,locale))}</li>`).join('')
 return `<section aria-labelledby="${id}"><h2 id="${id}">${label}</h2>${rows?`<ul>${rows}</ul>`:'<p>No '+label.toLowerCase()+' events.</p>'}</section>`
}

function eventsFor(collection:Collection,now:number){
 return collection.items.map(item=>{
  const timing=eventTiming(collection,item)!
  const bounds=eventBounds(timing)
  const name=collection.template?.titleField?String(item.values[collection.template.titleField]):item.title
  return {name,href:collectionItemPath(collection,item),timing,bounds,past:bounds.end<=now}
 }).sort((a,b)=>a.bounds.start-b.bounds.start||a.name.localeCompare(b.name))
}

function monthCalendar(path:string,month:string,events:ReturnType<typeof eventsFor>,locale:string,weekStart:number):string{
 const [year,number]=month.split('-').map(Number)
 const first=new Date(Date.UTC(year,number-1,1))
 const length=new Date(Date.UTC(year,number,0)).getUTCDate()
 const offset=(first.getUTCDay()-weekStart+7)%7
 const monthName=new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'long',year:'numeric'}).format(first)
 const weekday=new Intl.DateTimeFormat(locale,{timeZone:'UTC',weekday:'short'})
 const weekdays=Array.from({length:7},(_,index)=>weekday.format(Date.UTC(2026,0,4+(index+weekStart)%7)))
 const label=month+'-01',previous=addMonths(label,-1).slice(0,7),next=addMonths(label,1).slice(0,7)
 const monthEvents=events.filter(({timing,bounds})=>timing.start.slice(0,10)<=month+'-'+length&&label+'T00:00'<bounds.localEnd)
 const clocks=new Map<string,Intl.DateTimeFormat>()
 for(const {timing:{allDay,timeZone}} of monthEvents)if(!allDay&&!clocks.has(timeZone)){
  clocks.set(timeZone,new Intl.DateTimeFormat(locale,{timeZone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}))
 }
 const navigation=[
  month>'1000-01'?`<a href="${escape(monthURL(path,previous))}">Previous month</a>`:'',
  month<'9999-12'?`<a href="${escape(monthURL(path,next))}">Next month</a>`:'',
 ].join('')
 const cells=Array.from({length:Math.ceil((offset+length)/7)*7},(_,index)=>{
  const day=index-offset+1
  if(day<1||day>length)return '<td></td>'
  const date=month+'-'+String(day).padStart(2,'0')
  const entries=monthEvents.filter(({timing,bounds})=>timing.start.slice(0,10)<=date&&date+'T00:00'<bounds.localEnd)
  const links=entries.map(({href,name,past,timing,bounds})=>{
   const time=timing.allDay?'All day':timing.start.startsWith(date)?clocks.get(timing.timeZone)!.format(bounds.start):''
   return `<li>${time?`<small class="event-month-time">${escape(time)}</small>`:''}<a href="${escape(href)}">${escape(name)}</a>${past?' <small>(Past)</small>':''}</li>`
  }).join('')
  return `<td><time datetime="${date}">${day}</time>${links?`<ul>${links}</ul>`:''}</td>`
 })
 const rows=Array.from({length:cells.length/7},(_,week)=>'<tr>'+cells.slice(week*7,week*7+7).join('')+'</tr>')
 return `<nav class="event-calendar-links" aria-label="Calendar months">${navigation}</nav><div class="event-month" role="region" aria-labelledby="event-month-title" tabindex="0"><table><caption id="event-month-title">${escape(monthName)}</caption><thead><tr>${weekdays.map(day=>`<th scope="col">${escape(day)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>${monthEvents.length?'':'<p>No events this month.</p>'}`
}

export function calendarMarkup(site:Site,collection:Collection,url:URL,now:number):string{
 const path='/site/'+collection.prefix
 const monthView=url.searchParams.get('view')==='month'
 const requested=url.searchParams.get('month')??''
 const month=isMonth(requested)?requested:localAt(now,site.automations?.timeZone??'America/Chicago').slice(0,7)
 const {locale,weekStart}=normalizeLocale(site.locale)
 const events=eventsFor(collection,now)
 const views=`<nav class="event-calendar-links" aria-label="Event views"><a href="${escape(path)}"${monthView?'':' aria-current="page"'}>List view</a><a href="${escape(monthURL(path,month))}"${monthView?' aria-current="page"':''}>Month view</a></nav>`
 const content=monthView?monthCalendar(path,month,events,locale,weekStart):
  listEvents(events.filter(event=>!event.past),'Upcoming','events-upcoming',locale)+
  listEvents(events.filter(event=>event.past).sort((a,b)=>b.bounds.end-a.bounds.end),'Past','events-past',locale)
 return `<div class="event-calendar">${views}${content}</div>`
}

const utc=(value:number)=>new Date(value).toISOString().replace(/[-:]|\.\d{3}/g,'')
const icsText=(value:string)=>value.replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[;,]/g,'\\$&')
const encoder=new TextEncoder()
function fold(line:string):string{
 const lines=[]
 let segment='',bytes=0
 for(const character of line){
  const length=encoder.encode(character).length
  if(bytes+length>75){lines.push(segment);segment=' ';bytes=1}
  segment+=character
  bytes+=length
 }
 return [...lines,segment].join('\r\n')
}

export function eventCalendarFile(collection:Collection,item:CollectionItem,timing:CollectionEventTime,title:string,origin:string,publishedAt:number,head:boolean):Response{
 const bounds=eventBounds(timing)
 const descriptionField=collection.fields.find(field=>field.type==='richText'&&item.values[field.id])
 const description=descriptionField?(item.values[descriptionField.id] as CollectionRichText).body:''
 const date=(value:string)=>value.slice(0,10).replace(/-/g,'')
 const lines=[
  'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Run Edit Run//Pane Events//EN','CALSCALE:GREGORIAN',
  'BEGIN:VEVENT',`UID:${collection.id}.${item.id}@${new URL(origin).hostname}`,
  'DTSTAMP:'+utc(publishedAt),
  timing.allDay?'DTSTART;VALUE=DATE:'+date(timing.start):'DTSTART:'+utc(bounds.start),
  timing.allDay?'DTEND;VALUE=DATE:'+date(bounds.localEnd):'DTEND:'+utc(bounds.end),
  'SUMMARY:'+icsText(title),...(description?['DESCRIPTION:'+icsText(description)]:[]),
  'URL:'+new URL(collectionItemPath(collection,item),origin).href,'END:VEVENT','END:VCALENDAR',
 ]
 return new Response(head?null:lines.map(fold).join('\r\n')+'\r\n',{headers:{
  'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':`attachment; filename="${item.id}.ics"`,
  'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff',
 }})
}
