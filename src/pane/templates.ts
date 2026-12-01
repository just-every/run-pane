import type { Page, Site } from './model'
import { normalizeBusiness, normalizeLocale, usDefaults } from './locale'
import { normalizeTimeZone } from './schedule-time'
import { sectionText, type Section, type TextBlock } from './sections'
import photoPlaceholder from './template-photo.png?inline'

// Catalog entries describe editable starting content, never customer facts or endorsements.
export const templateCategories = [
 {id:'restaurant',name:'Restaurant',names:['Neighborhood café','Seasonal kitchen','Family restaurant','Bakery counter','Supper club'],offering:'Menu',items:['Food and drink','Seasonal choices','Dietary information']},
 {id:'salon-spa',name:'Salon and spa',names:['Hair studio','Day spa','Barber shop','Nail studio','Wellness salon'],offering:'Treatments',items:['Services and appointments','Your visit','Care and preparation']},
 {id:'trades',name:'Trades and home services',names:['Home repair','Garden care','Painting company','Electrical service','Plumbing workshop'],offering:'Services',items:['Projects we take on','How estimates work','Service area']},
 {id:'professional',name:'Professional services',names:['Consulting practice','Accounting office','Design consultancy','Legal practice','Independent advisor'],offering:'Expertise',items:['Ways to work together','Our approach','Getting started']},
 {id:'clinic',name:'Clinic',names:['Family clinic','Dental practice','Physical therapy','Eye care','Community clinic'],offering:'Patient information',items:['Available care','Preparing for a visit','Contacting the practice']},
 {id:'studio',name:'Studio',names:['Photography studio','Ceramics workshop','Dance studio','Music studio','Art workshop'],offering:'Our work',items:['Classes and projects','Studio process','Visiting the studio']},
 {id:'retail',name:'Retail',names:['Independent bookshop','Flower shop','Home goods','Bicycle shop','Neighborhood market'],offering:'In the shop',items:['What you can find','Shopping with us','Store information']},
 {id:'nonprofit',name:'Nonprofit',names:['Community group','Arts organization','Neighborhood garden','Education charity','Local foundation'],offering:'Our programs',items:['Our purpose','Community programs','Ways to take part']},
] as const
export const templates = templateCategories.flatMap(category=>category.names.map((name,index)=>({id:category.id+'-'+(index+1),name,category:category.id,categoryName:category.name,variant:index,offering:category.offering,items:category.items})))
export function templateById(id:unknown){const template=templates.find(item=>item.id===id);if(!template)throw Error('Choose a template from the catalog.');return template}
export function templateSite(id:unknown,name:unknown):Site {
 const template=templateById(id)
 if(typeof name!=='string'||!name.trim()||name.length>120)throw Error('Enter your business name (up to 120 characters).')
 const align=template.variant===2?'center' as const:'left' as const
 const block=(id:string,text:string,format:'p'|'h2'='p',column=1,span=12,row=1)=>({id,kind:'text' as const,text,format,column,span,row,order:0,align,vertical:'start' as const})
 const sections=(page:string):Section[]=>{
  const intro=page==='home'?['Welcome to '+name.trim(),'Introduce your '+template.name.toLowerCase()+', the people you help and what visitors can do next.']:page==='services'?[template.offering,'Replace this starting content with the services, choices and information your business offers.']:['Plan your visit','Add your address, opening hours, accessibility information and the best way to contact your team.']
  const split=template.variant===1||template.variant===3
  return [{id:page+'-intro',kind:split?'columns':'text',ratio:template.variant===3?'1:2':'1:1',gap:24,paddingTop:template.variant===4?64:32,paddingBottom:32,background:template.variant===4?'#f7f2f6':'#ffffff',blocks:[block(page+'-heading',intro[0],'h2',1,split?5:12),block(page+'-intro-text',intro[1],'p',split?7:1,split?6:12,split?1:2)]},
   {id:page+'-details',kind:template.variant===0?'text':'columns',ratio:'1:1',gap:24,paddingTop:24,paddingBottom:24,blocks:template.items.flatMap((item,index)=>{
    const columns=template.variant===0?1:template.variant===3?2:3,span=12/columns,column=index%columns*span+1,row=Math.floor(index/columns)*2+1
    return [block(page+'-detail-'+index,item,'h2',column,span,row),block(page+'-copy-'+index,'Add your own '+item.toLowerCase()+'. Review all starting text before publishing.','p',column,span,row+1)]
   })},
   {id:page+'-next',kind:'text',ratio:'1:1',gap:16,paddingTop:24,paddingBottom:32,blocks:[block(page+'-next-heading',page==='visit'?'Talk with us':'Take the next step','h2'),{id:page+'-next-link',kind:'button',text:page==='visit'?'Explore our '+template.offering.toLowerCase():'Plan your visit',link:{href:page==='visit'?'page:services':'page:visit-us',newTab:false},column:1,span:12,row:2,order:0,align,vertical:'start'}]}]
 }
 const pages=['home','services','visit-us'].map(slug=>{const content=sections(slug==='visit-us'?'visit':slug);return {id:slug,slug,title:slug==='home'?template.name:slug==='services'?template.offering:'Visit and contact',body:sectionText(content),sections:content}})
 return {template:template.id,name:name.trim(),description:'Add a short description of your business.',home:'home',pages}
}

export const guidedServiceLimit = 12
export const guidedWeekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export function guidedTemplateSite(input: Record<string, unknown>): Site {
 const text = (key: string, label: string, max: number, required = false) => {
  const value = input[key] ?? ''
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f\u007f]/.test(value) || (required && !value.trim()))
   throw Error(`${label} needs ${required ? '1–' : 'up to '}${max} characters on one line.`)
  return value.normalize('NFC').trim()
 }
 if (input.confirm !== 'yes') throw Error('Confirm that the business facts are ready to use in the draft.')
 const name = text('name', 'Business name', 120, true)
 const description = text('description', 'Business description', 500)
 const area = text('area', 'Service area', 200)
 const timeZone = normalizeTimeZone(input.timeZone)
 const locale = normalizeLocale({...usDefaults, currency: input.currency})
 const hours = guidedWeekdays.map((day, index) => {
  const answer = text(`hours.${index}`, `${day} hours`, 11, true)
  if (/^closed$/i.test(answer)) return ''
  if (!/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(answer) || answer.slice(0, 5) >= answer.slice(6))
   throw Error(`Enter Closed or an opening and later closing time for ${day}, such as 09:00-17:00.`)
  return answer
 })
 const business = normalizeBusiness({hours, prices: [], phone: '', street: '', city: '', region: '', postal: '', country: ''})!
 const services = Array.from({length: guidedServiceLimit}, (_, index) => {
  const prefix = `service.${index}`
  const label = text(prefix + '.name', `Service ${index + 1} name`, 120, index === 0)
  const summary = text(prefix + '.description', `Service ${index + 1} description`, 500)
  const price = text(prefix + '.price', `Service ${index + 1} price`, 10)
  if (!label && (summary || price)) throw Error(`Enter a name for service ${index + 1}.`)
  if (label.includes('|')) throw Error(`Remove | from service ${index + 1}'s name so it can be used in the menu.`)
  if (price && (!/^\d{1,7}(?:\.\d{1,2})?$/.test(price) || Number(price) > 1000000))
   throw Error(`Enter a price from 0 to 1,000,000 for service ${index + 1}, with up to two decimal places.`)
  const path = label.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return {label, summary, price, slug: path ? `service-${index + 1}-${path}` : `service-${index + 1}`}
 }).filter(service => service.label)

 const position = {column: 1, span: 12, order: 0, align: 'left', vertical: 'start'} as const
 const paragraph = (id: string, text: string, format: 'p' | 'h2' = 'p'): TextBlock =>
  ({...position, id, kind: 'text', text, format, row: 1})
 const link = (id: string, text: string, page: string): TextBlock =>
  ({...position, id, kind: 'button', text, link: {href: 'page:' + page, newTab: false}, row: 1})
 const photo: TextBlock = {
  ...position, id: 'photo-placeholder', kind: 'image', row: 1, text: 'Photo placeholder',
  image: {src: photoPlaceholder, width: 480, height: 270, alt: 'Photo placeholder', decorative: false},
 }
 const section = (id: string, blocks: TextBlock[]): Section => ({
  id, kind: 'text', ratio: '1:1', gap: 16, paddingTop: 24, paddingBottom: 24,
  blocks: blocks.map((block, index) => ({...block, row: index + 1})),
 })
 const page = (slug: string, title: string, sections: Section[], summary = ''): Page => {
  const searchTitle = slug === 'home' ? title : `${title} | ${name}`
  return {id: slug, slug, title, sections, body: sectionText(sections),
   search: {title: searchTitle.length <= 120 ? searchTitle : title, ...(summary ? {description: summary} : {})}}
 }
 const home = page('home', name, [
  section('intro', [...(description ? [paragraph('description', description)] : []), photo]),
  section('services', [paragraph('services-heading', 'Services', 'h2'),
   ...services.map((service, index) => link('service-link-' + index, service.label, service.slug))]),
 ], description)
 const hoursPage = page('hours', 'Hours and service area', [section('opening-hours', [
  ...(area ? [paragraph('service-area-heading', 'Service area', 'h2'), paragraph('service-area', area)] : []),
  ...(hours.some(Boolean) ? [link('hours-home', 'Back to home', 'home')] : [paragraph('closed', 'Closed every day')]),
 ])])
 hoursPage.business = business
 const servicePages = services.map(({slug, label, summary, price}) => {
  const servicePage = page(slug, label, [
   section('service', [...(summary ? [paragraph('description', summary)] : []), photo]),
   section('hours-link', [link('visit', 'See opening hours', 'hours')]),
  ], summary)
  if (price) servicePage.business = {...business, hours: guidedWeekdays.map(() => ''),
   prices: [{label, cents: Math.round(Number(price) * 100)}]}
  return servicePage
 })
 return {name, description, home: 'home', pages: [home, ...servicePages, hoursPage], locale,
  automations: {timeZone, banners: []},
  navigation: {
   main: [{label: 'Home', page: 'home'}, {label: 'Services', children: services.map(service => ({label: service.label, page: service.slug}))}, {label: 'Hours', page: 'hours'}],
   footer: [{label: 'Hours', page: 'hours'}], details: '', headerSocials: false, footerSocials: false,
  },
 }
}
