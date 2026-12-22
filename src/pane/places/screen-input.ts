import type {Price} from './model'

type Input=Record<string,unknown>
const text=(value:unknown)=>String(value??'').trim()
const lines=(value:unknown)=>text(value).split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
const cents=(value:string)=>{
 if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(value))throw Error('Write an amount such as 120.00, without a currency sign.')
 return Math.round(Number(value)*100)
}
/** One payment per line, as the screen explains it, and back again for editing. */
export const priceLine=(price:Omit<Price,'dueAt'>)=>[price.label,(price.cents/100).toFixed(2),[price.due,price.dueHours+'h'].filter(Boolean).join(' '),price.ifLate,price.link].filter(Boolean).join(' | ')
function price(line:string){
 const [label,amount,due,ifLate,link,...extra]=line.split('|').map(part=>part.trim())
 if(extra.length||!due||!ifLate)throw Error('Write each payment as: label | amount | due | keep, release or ask | payment link.')
 const times=due.split(/\s+/),hours=times.find(time=>/^\d+h$/.test(time)),fixed=times.find(time=>!/^\d+h$/.test(time))
 return {label,cents:cents(amount??''),ifLate,...(fixed?{due:fixed}:{}),...(hours?{dueHours:parseInt(hours)}:{}),...(link?{link}:{})}
}
/** The workspace screen sends plain form fields. They become the input agents send, so both go through the same checks. */
export function fromScreen(route:string,form:Input):Input{
 const given=Object.fromEntries(Object.entries(form).filter(([,value])=>text(value)!==''))
 if(given.version!==undefined)given.version=Number(given.version)
 if(route==='/events/save'){
  const dates=lines(form.dates).map(line=>{const [start,end]=line.split(/\s+(?:to\s+|-\s+)?/);return {start,end}})
  return {...given,places:Number(given.places),offerHours:Number(given.offerHours),payments:lines(form.payments).map(price),dates,closes:given.closes??dates.map(date=>date.start).sort()[0]}
 }
 if(route==='/joining-link')return {...given,link:given.link??null}
 if(route==='/add')return {...given,waiting:given.waiting==='yes'}
 if(route==='/payment')return {...given,...(given.cents===undefined?{}:{cents:cents(text(given.cents))})}
 if(route==='/attendance')return {event:given.event,people:Object.entries(given).filter(([name])=>name.startsWith('person.')).map(([name,value])=>({id:name.slice(7),attended:value==='unknown'?null:value==='yes'}))}
 return given
}
