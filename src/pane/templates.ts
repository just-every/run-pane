import type { Site } from './model'
import { sectionText, type Section, type TextBlock } from './sections'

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
type SectionRole = 'intro' | 'details' | 'next'

function placeSection(section: Section, variant: number, role: SectionRole): Section {
 const split = variant === 1 || variant === 3
 const columns = variant === 0 ? 1 : variant === 3 ? 2 : 3
 const background = role === 'intro' && !section.background
  ? (variant === 4 ? '#f7f2f6' : '#ffffff')
  : section.background
 return {
  ...section, background,
  kind: (role === 'intro' && split || role === 'details' && columns > 1) ? 'columns' : 'text',
  ratio: role === 'intro' && variant === 3 ? '1:2' : '1:1',
  gap: role === 'next' ? 16 : 24,
  paddingTop: role === 'intro' ? (variant === 4 ? 64 : 32) : 24,
  paddingBottom: role === 'details' ? 24 : 32,
  blocks: section.blocks.map((block, index) => {
   const pair = Math.floor(index / 2)
   const span = role === 'details' ? 12 / columns : role === 'intro' && split ? (index === 0 ? 5 : 6) : 12
   const column = role === 'details' ? pair % columns * span + 1 : role === 'intro' && split && index === 1 ? 7 : 1
   const row = role === 'details' ? Math.floor(pair / columns) * 2 + 1 + index % 2 : role === 'intro' && split ? 1 : index + 1
   return {...block,column,span,row,order:0,align:variant === 2 ? 'center' : 'left',vertical:'start'}
  }),
 }
}

export function templateSite(id:unknown,name:unknown):Site {
 const template=templateById(id)
 if(typeof name!=='string'||!name.trim()||name.length>120)throw Error('Enter your business name (up to 120 characters).')
 const block=(id:string,text:string,format:'p'|'h2'='p'):TextBlock=>({id,kind:'text',text,format,column:1,span:12,row:1,order:0,align:'left',vertical:'start'})
 const sections=(page:string):Section[]=>{
  const intro=page==='home'?['Welcome to '+name.trim(),'Introduce your '+template.name.toLowerCase()+', the people you help and what visitors can do next.']:page==='services'?[template.offering,'Replace this starting content with the services, choices and information your business offers.']:['Plan your visit','Add your address, opening hours, accessibility information and the best way to contact your team.']
  const section=(role:SectionRole,blocks:TextBlock[])=>placeSection({id:page+'-'+role,kind:'text',ratio:'1:1',gap:0,paddingTop:0,paddingBottom:0,blocks},template.variant,role)
  return [
   section('intro',[block(page+'-heading',intro[0],'h2'),block(page+'-intro-text',intro[1])]),
   section('details',template.items.flatMap((item,index)=>[
    block(page+'-detail-'+index,item,'h2'),
    block(page+'-copy-'+index,'Add your own '+item.toLowerCase()+'. Review all starting text before publishing.'),
   ])),
   section('next',[
    block(page+'-next-heading',page==='visit'?'Talk with us':'Take the next step','h2'),
    {...block(page+'-next-link',page==='visit'?'Explore our '+template.offering.toLowerCase():'Plan your visit'),kind:'button',format:undefined,link:{href:page==='visit'?'page:services':'page:visit-us',newTab:false}},
   ]),
  ]
 }
 const pages=['home','services','visit-us'].map(slug=>{const content=sections(slug==='visit-us'?'visit':slug);return {id:slug,slug,title:slug==='home'?template.name:slug==='services'?template.offering:'Visit and contact',body:sectionText(content),sections:content}})
 return {template:template.id,name:name.trim(),description:'Add a short description of your business.',home:'home',pages}
}

function sectionRole(blocks: TextBlock[]): SectionRole | undefined {
 const isHeading = (block:TextBlock) => block.kind === 'text' && /^h[1-4]$/.test(block.format ?? '')
 if (blocks.length === 2 && isHeading(blocks[0]) && blocks[1].kind === 'button') return 'next'
 if (blocks.length < 2 || blocks.length > 6 || blocks.length % 2) return
 if (blocks.every((block,index) => index % 2 === 0 ? isHeading(block) : block.kind === 'text' && ['p','p-large','p-small','div'].includes(block.format ?? 'p'))) {
  return blocks.length === 2 ? 'intro' : 'details'
 }
}

export function templateSwitch(site: Site, id: unknown) {
 const template = templateById(id)
 if (site.template === template.id) throw Error('Choose a different template.')
 const retained: {slug:string; title:string; label:string; reason:string}[] = []
 const previous = templates.find(item => item.id === site.template)
 const oldBackground = previous?.variant === 4 ? '#f7f2f6' : previous ? '#ffffff' : undefined
 const pages = site.pages.map(page => {
  if (page.deleted) return page
  const keep = (label:string, reason:string) => retained.push({slug:page.slug,title:page.title,label,reason})
  if (!page.sections) {
   keep('Page body', page.importedHtml ? 'Imported content keeps its layout.' : page.layout ? 'The page starter layout stays in place.' : 'The original text stays in place.')
   return page
  }
  const sections = page.sections.map(section => {
   const role = sectionRole(section.blocks)
   const reason = section.component ? 'This reusable section keeps its shared layout.'
    : section.phone || section.blocks.some(block => block.phone) ? 'This section keeps its custom phone layout.'
    : section.height && section.height !== 'auto' ? 'This section keeps its custom height.' : undefined
   if (reason || !role) {
    const firstText = section.blocks.find(block => block.text)?.text
    keep(firstText?.slice(0,80) || section.id,reason ?? 'This section does not fit the template’s section layouts.')
    return section
   }
   // Replace the previous template's intro background while preserving local colors.
   const source = role === 'intro' && section.background === oldBackground ? {...section,background:undefined} : section
   return placeSection(source,template.variant,role)
  })
  return {...page,sections}
 })
 // Catalog starters seed schemas. A switch retains the existing collection inventory.
 return {template, retained, site: {...site,template:template.id,collections:site.collections??[],pages}}
}

export const templateReviewPath = (base:string,template:string) =>
 '/app/templates/review?' + new URLSearchParams({base,template})
export const templatePreviewPath = (base:string,template:string,slug:string) =>
 '/preview/template-switch/' + encodeURIComponent(base) + '/' + encodeURIComponent(template) + '/' + encodeURIComponent(slug)
