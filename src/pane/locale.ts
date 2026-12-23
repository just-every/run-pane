import type { Page, Site } from './model'
import { escape } from './ui/kit'
import { localAt } from './schedule-time'
import { northAmericanParts, phoneLink, phoneNumber } from './phone.mjs'
export type LocaleSettings={locale:string;currency:string;phoneFormat:'US'|'international';addressFormat:'US'|'international';weekStart:0|1}
export type BusinessContent={hours:string[];showHours?:boolean;prices:{label:string;cents:number}[];phone:string;street:string;city:string;region:string;postal:string;country:string}
export const businessWeekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'] as const
const businessContactFields=['phone','street','city','region','postal','country'] as const
export const supportedLocales = ['en-US', 'en-GB', 'en-AU', 'en-NZ', 'es-US', 'fr-CA']
export const supportedCurrencies = ['USD', 'CAD', 'GBP', 'EUR', 'AUD', 'NZD']
export const usDefaults:LocaleSettings={locale:'en-US',currency:'USD',phoneFormat:'US',addressFormat:'US',weekStart:0}
export function normalizeLocale(value:unknown):LocaleSettings {
 if(value===undefined)return {...usDefaults}
 if(!value || typeof value!=='object')throw Error('Provide locale settings.')
 const input=value as LocaleSettings
 if(!supportedLocales.includes(input.locale)||!supportedCurrencies.includes(input.currency)||!['US','international'].includes(input.phoneFormat)||!['US','international'].includes(input.addressFormat)||![0,1].includes(input.weekStart))throw Error('Choose supported language, currency, phone, address and calendar settings.')
 return {locale:input.locale,currency:input.currency,phoneFormat:input.phoneFormat,addressFormat:input.addressFormat,weekStart:input.weekStart}
}
export function normalizeBusiness(value:unknown):BusinessContent|undefined {
 if(value===undefined)return undefined
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('business must be an object with hours, prices, phone, street, city, region, postal and country.')
 const input=value as Record<string,unknown>,problems:string[]=[],say=(field:string,problem:string)=>{problems.push('business.'+field+' '+problem)}
 const state=(value:unknown)=>value===undefined?'is missing.':'is not valid.'
 const week=Array.isArray(input.hours)?input.hours as unknown[]:[]
 if(week.length!==7)say('hours',state(input.hours)+' Opening hours need seven days, Sunday first: an empty text for a closed day, or times such as 09:00-17:00.')
 else for(const [day,time] of week.entries())if(typeof time!=='string'||time!==''&&(!/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(time)||time.slice(0,5)>=time.slice(6)))
  say(`hours[${day}]`,`is not valid. It is ${businessWeekdays[day]}: an empty text for closed, or an opening and later closing time in 24 hours, such as 09:00-17:00.`)
 if(input.showHours!==undefined&&typeof input.showHours!=='boolean')say('showHours','must be true or false.')
 const text=(key:typeof businessContactFields[number])=>{
  const value=input[key]
  if(typeof value==='string'&&value.length<=200&&!/[\u0000-\u001f]/.test(value))return value.trim()
  say(key,state(value)+' It is plain text on one line, up to 200 characters. Send an empty text when there is none.')
  return ''
 }
 const contact=Object.fromEntries(businessContactFields.map(key=>[key,text(key)])) as Pick<BusinessContent,typeof businessContactFields[number]>
 if(contact.phone&&!phoneNumber(contact.phone))say('phone','is not valid. Use the number as people dial it, with its area code or starting with + and the country code.')
 const list=Array.isArray(input.prices)?input.prices as {label?:unknown;cents?:unknown}[]:[]
 if(!Array.isArray(input.prices)||list.length>30)say('prices',state(input.prices)+' It is a list of up to 30 prices, such as [{"label":"First visit","cents":4500}]. Send an empty list when there are none.')
 else for(const [index,price] of list.entries()){
  if(typeof price?.label!=='string'||!price.label.trim()||price.label.length>120)say(`prices[${index}].label`,state(price?.label)+' It is what the price is for, up to 120 characters.')
  if(!Number.isSafeInteger(price?.cents)||(price.cents as number)<0||(price.cents as number)>100000000)say(`prices[${index}].cents`,state(price?.cents)+' It is a whole number of cents from 0 to 100000000, such as 4500 for 45.00.')
 }
 if(problems.length)throw Error(problems.slice(0,10).join('\n')+(problems.length>10?`\nAnd ${problems.length-10} more. Correct these first.`:''))
 return {hours:week as string[],...(input.showHours?{showHours:true}:{}),prices:(list as BusinessContent['prices']).map(price=>({label:price.label.trim(),cents:price.cents})),...contact}
}
export function localeFromForm(input:Record<string,unknown>,site:Site):Partial<Site> {
 const locale=input['locale.locale']===undefined?site.locale:normalizeLocale({locale:input['locale.locale'],currency:input['locale.currency'],phoneFormat:input['locale.phoneFormat'],addressFormat:input['locale.addressFormat'],weekStart:Number(input['locale.weekStart'])})
 return locale?{locale}:{}
}
export function businessFromForm(input:Record<string,unknown>,page:Page):BusinessContent|undefined {
 const prefix=`page.${page.slug}.business.`, current=page.business
 const hourFields=businessWeekdays.map((_,day)=>'hours.'+day)
 const has=(name:string)=>input[prefix+name]!==undefined
 const get=(name:string,fallback='')=>has(name)?String(input[prefix+name]??'').trim():fallback
 if(!['prices','showHours',...hourFields,...businessContactFields].some(has))return current
 const prices=has('prices')?get('prices').split(/\r?\n/).filter(Boolean).map(line=>{
  const [label,amount,...extra]=line.split('|').map(value=>value.trim())
  if(extra.length||!/^\d{1,7}(?:\.\d{1,2})?$/.test(amount??''))throw Error('Each price needs a label, a vertical bar and a decimal amount.')
  return {label,cents:Math.round(Number(amount)*100)}
 }):current?.prices??[]
 const hours=hourFields.map((key,day)=>get(key,current?.hours[day]))
 const fields=Object.fromEntries(businessContactFields.map(key=>[key,get(key,current?.[key])]))
 const visibility=get('showHours',current?.showHours?'yes':'no')
 if(visibility!=='yes'&&visibility!=='no')throw Error('Choose whether to show an all-closed schedule.')
 const showHours=visibility==='yes'
 if(!showHours&&!prices.length&&!hours.some(Boolean)&&!Object.values(fields).some(Boolean))return undefined
 return normalizeBusiness({...fields,hours,showHours,prices})
}
/** Street, town and country, in the order the company's country writes them. */
function addressLines({street,city,region,postal,country}:BusinessContent,{locale,addressFormat}:LocaleSettings):string[]{
 const line=(...parts:string[])=>parts.filter(Boolean).join(' ')
 if(addressFormat==='US')return [street,[city,line(region,postal)].filter(Boolean).join(', '),country]
 if(locale==='en-NZ')return [street,line(city,postal),region,country]
 if(locale==='en-AU'||locale==='fr-CA')return [street,line(city,region,postal),country]
 return [street,line(postal,city),region,country]
}
export function businessMarkup(site:Site,page:Page):string {
 const info=page.business;if(!info)return ''
 const settings=normalizeLocale(site.locale),zone=site.automations?.timeZone??'America/New_York'
 const time=(value:string)=>new Intl.DateTimeFormat(settings.locale,{hour:'numeric',minute:'2-digit',timeZone:'UTC'}).format(new Date('2000-01-02T'+value+':00Z'))
 const days=Array.from({length:7},(_,index)=>(index+settings.weekStart)%7)
 const weekday=(day:number)=>new Intl.DateTimeFormat(settings.locale,{weekday:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,0,4+day)))
 const address=addressLines(info,settings)
 const parts=northAmericanParts(info.phone),phone=parts?settings.phoneFormat==='US'?`(${parts[0]}) ${parts[1]}-${parts[2]}`:'+1 '+parts.join(' '):info.phone
 const local=localAt(Date.now(),zone),[year,month]=local.split('-').map(Number),first=new Date(Date.UTC(year,month-1,1)).getUTCDay(),count=new Date(Date.UTC(year,month,0)).getUTCDate(),offset=(first-settings.weekStart+7)%7
 const cells=Array.from({length:Math.ceil((offset+count)/7)*7},(_,index)=>{const day=index-offset+1;return `<td>${day>0&&day<=count?new Intl.NumberFormat(settings.locale,{useGrouping:false}).format(day):''}</td>`})
 const calendar=`<table aria-label="Opening hours calendar"><caption>${escape(new Intl.DateTimeFormat(settings.locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,month-1,1))))}</caption><thead><tr>${days.map(day=>`<th scope="col"><abbr title="${escape(weekday(day))}">${escape(weekday(day).slice(0,2))}</abbr></th>`).join('')}</tr></thead><tbody>${Array.from({length:cells.length/7},(_,row)=>`<tr>${cells.slice(row*7,row*7+7).join('')}</tr>`).join('')}</tbody></table>`
 return `<section lang="${settings.locale}" aria-label="Business details">${(info.showHours||info.hours.some(Boolean))?`<h2>Opening hours</h2><p>${escape(zone)}</p><dl>${days.map(day=>`<dt>${escape(weekday(day))}</dt><dd>${info.hours[day]?escape(info.hours[day].split('-').map(time).join(' – ')):'Closed'}</dd>`).join('')}</dl>${calendar}`:''}${info.prices.length?`<h2>Prices</h2><dl>${info.prices.map(price=>`<dt>${escape(price.label)}</dt><dd>${escape(new Intl.NumberFormat(settings.locale,{style:'currency',currency:settings.currency}).format(price.cents/100))}</dd>`).join('')}</dl>`:''}${address.some(Boolean)?`<address>${address.filter(Boolean).map(escape).join('<br>')}</address>`:''}${phone?`<p><a href="${escape(phoneLink(info.phone))}">${escape(phone)}</a></p>`:''}</section>`
}
