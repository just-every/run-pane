import {normalizeBodyLink,type BodyLink} from '../../public/pane-body-links.mjs'
import {normalizeEmbed,type Embed} from './embeds'
import {normalizeGallery,type Gallery} from './gallery'
import {normalizeImage,type ImageContent} from './images'
import {richText} from '../../public/pane-rich.mjs'
import {faqText} from '../../public/pane-layout.mjs'
/** Revision data for the first native section door. Media and visual controls follow. */
export type RichNode = {tag:'text';text:string} | {tag:'a';href:string;newTab:boolean;children:RichNode[]} | {tag:'p'|'p-large'|'p-small'|'h1'|'h2'|'h3'|'h4'|'blockquote'|'pre'|'ul'|'ol'|'li'|'strong'|'em'|'u'|'s'|'br';children:RichNode[];align?:'left'|'center'|'right'|'justify'}
export type PhoneBlock = {column?:number;span?:number;row?:number;order?:number;align?:TextBlock['align'];vertical?:TextBlock['vertical'];hidden?:boolean}
export type FaqItem = {question:string;answer:string}
export type SectionBackground = {asset:string;x:number;y:number;opacity:number}
export type TextBlock = {
 phone?: PhoneBlock;
 id: string; kind: 'text'|'image'|'gallery'|'quote'|'video'|'button'|'accordion'; caption?:string; attribution?:string; link?:BodyLink; embed?:Embed; gallery?:Gallery; image?:ImageContent; items?:FaqItem[]; text: string; format?: 'p'|'h1'|'h2'|'h3'|'h4'|'blockquote'|'pre'|'p-large'|'p-small'|'div'; content?: RichNode[];
 column: number; span: number; row: number; order: number;
 align: 'left' | 'center' | 'right' | 'justify'; vertical: 'start' | 'center' | 'end';
}
export type Section = {
 phone?: {gap?:number;paddingTop?:number;paddingBottom?:number;height?:Section['height'];hidden?:boolean};
 id: string; component?: string; kind: 'text' | 'columns'; ratio: '1:1' | '1:2' | '2:1' | '1:1:1';
 gap: number; paddingTop: number; paddingBottom: number;
 height?: 'auto'|'small'|'medium'|'large'|'full'; background?: string; backgroundImage?: SectionBackground; blocks: TextBlock[];
}
const object = (value: unknown): Record<string, unknown> => {
 if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid section or block.')
 return value as Record<string, unknown>
}
function normalizeFaq(value:unknown):FaqItem[] {
 if(!Array.isArray(value)||!value.length)throw Error('Add at least one FAQ question.')
 return value.map(raw=>{
  const {question,answer,...extra}=object(raw)
  if(typeof question!=='string'||!question.trim()||/[\r\n]/.test(question)||typeof answer!=='string'||Object.keys(extra).length)throw Error('Each FAQ item needs a one-line question and a plain-text answer.')
  return {question:question.normalize('NFC').trim(),answer:answer.normalize('NFC').trim()}
 })
}
const number = (value: unknown, min: number, max: number, fallback: number): number => {
 if (value === undefined) return fallback
 if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw Error('Section geometry is outside its allowed range.')
 return value
}
const choice = <T extends string>(value: unknown, values: readonly T[], fallback: T): T => {
 if (value === undefined) return fallback
 if (!values.includes(value as T)) throw Error('Unsupported section layout value.')
 return value as T
}
function normalizeBackground(value: unknown): SectionBackground {
 const background=object(value)
 if(Object.keys(background).some(key=>!['asset','x','y','opacity'].includes(key))||typeof background.asset!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(background.asset))throw Error('Choose a library image for the section background.')
 return {asset:background.asset,x:number(background.x,0,100,50),y:number(background.y,0,100,50),opacity:number(background.opacity,0,100,0)}
}

export function sectionMediaReferences(section: Section): {asset:string}[] {
 return [...(section.backgroundImage?[section.backgroundImage]:[]),...section.blocks.flatMap(block=>block.gallery?.items??[])]
}
function phone(value:unknown, block:boolean):Record<string,unknown>|undefined {
 if(value===undefined)return undefined
 const source=object(value),result:Record<string,unknown>={}
 const allowed=block?['column','span','row','order','align','vertical','hidden']:['gap','paddingTop','paddingBottom','height','hidden']
 if(Object.keys(source).some(key=>!allowed.includes(key)))throw Error('Unsupported phone layout field.')
 for(const [key,value] of Object.entries(source)) {
  if(key==='hidden'){if(typeof value!=='boolean')throw Error('Phone visibility must be explicit.');result[key]=value}
  else if(key==='height')result[key]=choice(value,['auto','small','medium','large','full'] as const,'auto')
  else if(key==='align')result[key]=choice(value,['left','center','right','justify'] as const,'left')
  else if(key==='vertical')result[key]=choice(value,['start','center','end'] as const,'start')
  else result[key]=number(value,['column','span','row'].includes(key)?1:0,['column','span'].includes(key)?12:key==='row'||key==='order'?100:key==='gap'?160:240,0)
 }
 if(block&&Number(result.column??1)+Number(result.span??12)>13)throw Error('A phone block must fit the twelve-column grid.')
 return result
}
/** Validate the tree rather than accepting author HTML or CSS. */
function normalizeRich(value:unknown, document:boolean):RichNode[] {
 let count=0
 const inline=['text','a','strong','em','u','s','br']
 const blocks=['p','p-large','p-small','h1','h2','h3','h4','blockquote','pre','ul','ol']
 function walk(value:unknown,allowed:string[],depth:number,lists:number,inLink=false):RichNode[] {
  if(!Array.isArray(value)||depth>10)throw Error('Invalid rich text structure.')
  return value.map(raw=>{
   const node=object(raw)
   if(++count>2000||typeof node.tag!=='string'||!allowed.includes(node.tag))throw Error('Unsupported rich text node.')
   if(node.tag==='text'){
    if(Object.keys(node).some(key=>!['tag','text'].includes(key))||typeof node.text!=='string')throw Error('Invalid rich text leaf.')
    return {tag:'text',text:node.text.normalize('NFC')} as RichNode
   }
   if(node.tag==='a'){if(inLink)throw Error('Links cannot contain other links.');const link=normalizeBodyLink({href:node.href,newTab:node.newTab});if(Object.keys(node).some(key=>!['tag','children','href','newTab'].includes(key)))throw Error('Unsupported link field.');return {tag:'a',...link,children:walk(node.children,inline.filter(tag=>tag!=='a'),depth+1,lists,true)} as RichNode}
   const paragraph=['p','p-large','p-small','h1','h2','h3','h4','blockquote','pre','li'].includes(node.tag)
   if(Object.keys(node).some(key=>!['tag','children',...(paragraph?['align']:[])].includes(key)))throw Error('Unsupported rich text field.')
   const align=node.align===undefined?undefined:choice(node.align,['left','center','right','justify'] as const,'left')
   const list=node.tag==='ul'||node.tag==='ol'
   if(list&&lists>=2)throw Error('Lists support one level of nesting.')
   const children=walk(node.children,list?['li']:node.tag==='li'?[...inline,'ul','ol']:inline,depth+1,lists+(list?1:0),inLink)
   if(node.tag==='br'&&children.length)throw Error('A line break has no children.')
   return {tag:node.tag,children,...(align?{align}:{})} as RichNode
  })
 }
 return walk(value,document?[...blocks,...inline]:inline,0,0)
}
/** Explicit allowlists keep arbitrary CSS, HTML and future blocks out of drafts. */
export function normalizeSections(value: unknown): Section[] | undefined {
 if (value === undefined) return undefined
 if (!Array.isArray(value) || !value.length || value.length > 100) throw Error('Provide between 1 and 100 sections.')
 const ids = new Set<string>()
 const identity = (value: unknown) => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value) || ids.has(value)) throw Error('Sections and blocks need unique stable identities.')
  ids.add(value); return value
 }
 let characters = 0
 return value.map(raw => {
  const section = object(raw)
  if (Object.keys(section).some(key => !['phone','id','component','kind','ratio','gap','paddingTop','paddingBottom','background','backgroundImage','height','blocks'].includes(key))) throw Error('Unsupported section field.')
  const id = identity(section.id)
  if(section.component !== undefined && (typeof section.component !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(section.component)))throw Error('Invalid component reference.')
  if (!Array.isArray(section.blocks) || !section.blocks.length || section.blocks.length > 100) throw Error('Provide between 1 and 100 blocks per section.')
  if (section.background !== undefined && (typeof section.background !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(section.background))) throw Error('Use a hex section background with 3, 4, 6 or 8 digits.')
  const blocks = section.blocks.map(raw => {
   const block = object(raw)
   if (Object.keys(block).some(key => !['caption','attribution','link','embed','phone','gallery','image','items','id','kind','text','column','span','row','order','align','vertical','format','content'].includes(key))) throw Error('Unsupported block field.')
   if (typeof block.kind !== 'string' || !['text','image','gallery','quote','video','button','accordion'].includes(block.kind) || typeof block.text !== 'string' || (['text','quote','video','button'].includes(block.kind)&&!block.text.trim())) throw Error('Choose a supported block with content.')
   if(block.items!==undefined&&block.kind!=='accordion')throw Error('FAQ items require an accordion block.')
   const items=block.kind==='accordion'?normalizeFaq(block.items):undefined
   const gallery=block.kind==='gallery'?normalizeGallery(block.gallery):undefined
   const image=block.kind==='image'?normalizeImage(block.image):undefined
   if(block.image!==undefined&&block.kind!=='image'||block.gallery!==undefined&&block.kind!=='gallery')throw Error('Media must match its block type.')
   const link=block.link===undefined?undefined:normalizeBodyLink(block.link)
   if(link&&!['image','button'].includes(String(block.kind)))throw Error('This block does not support a destination.')
   if(block.kind==='button'&&!link)throw Error('Choose a button destination.')
   const embed=block.kind==='video'?normalizeEmbed(block.embed):undefined
   if(block.embed!==undefined&&block.kind!=='video'||block.kind==='video'&&!embed)throw Error('Provide a video title and YouTube embed URL.')
   if(embed&&!['www.youtube.com','www.youtube-nocookie.com'].includes(new URL(embed.url).hostname))throw Error('Choose a YouTube embed URL.')
   const fieldText=(value:unknown,label:string)=>{if(typeof value!=='string'||value.length>1000)throw Error(label+' must contain at most 1,000 characters.');return value.normalize('NFC').trim()}
   const caption=block.caption===undefined?undefined:fieldText(block.caption,'Caption'),attribution=block.attribution===undefined?undefined:fieldText(block.attribution,'Attribution')
   if(caption!==undefined&&block.kind!=='image'||attribution!==undefined&&block.kind!=='quote'&&block.format!=='blockquote')throw Error('Caption or attribution does not match this block.')
   if(block.content!==undefined&&!['text','quote'].includes(String(block.kind))||block.format!==undefined&&!['text','quote'].includes(String(block.kind)))throw Error('Rich text requires a text or quote block.')
   if(image&&(block.content!==undefined||block.format!==undefined||block.text.normalize('NFC').trim()!==(image.decorative?'':image.alt??'')))throw Error('Image reading text must match its alternative text.')
   const content=block.content===undefined?undefined:normalizeRich(block.content,block.format==='div')
   const text = block.text.normalize('NFC').trim()
   if(content&&richText(content).trim()!==text)throw Error('Rich text and reading text must match.')
   if(items&&faqText(items)!==text)throw Error('FAQ items and reading text must match.')
   characters += text.length+(caption?.length??0)+(attribution?.length??0)
   if (characters > 20000) throw Error('Section text exceeds 20,000 characters.')
   const column = number(block.column,1,12,1), span = number(block.span,1,12,12)
   if (column + span > 13) throw Error('A block must fit the twelve-column grid.')
   return {...(block.phone===undefined?{}:{phone:phone(block.phone,true)}),id:identity(block.id),kind:block.kind as TextBlock['kind'],...(caption===undefined?{}:{caption}),...(attribution===undefined?{}:{attribution}),...(link?{link}:{}),...(embed?{embed}:{}),...(gallery?{gallery}:{}),...(image?{image}:{}),...(items?{items}:{}),...(content?{content}:{}),...(block.format===undefined?{}:{format:choice(block.format,['p','h1','h2','h3','h4','blockquote','pre','p-large','p-small','div'] as const,'p')}),text,column,span,row:number(block.row,1,100,1),order:number(block.order,0,100,0),align:choice(block.align,['left','center','right','justify'] as const,'left'),vertical:choice(block.vertical,['start','center','end'] as const,'start')}
  })
  return {id,...(section.phone===undefined?{}:{phone:phone(section.phone,false)}),...(section.height===undefined?{}:{height:choice(section.height,['auto','small','medium','large','full'] as const,'auto')}),...(section.component ? {component:String(section.component)} : {}),kind:choice(section.kind,['text','columns'] as const,'text'),ratio:choice(section.ratio,['1:1','1:2','2:1','1:1:1'] as const,'1:1'),gap:number(section.gap,0,160,24),paddingTop:number(section.paddingTop,0,240,32),paddingBottom:number(section.paddingBottom,0,240,32),...(section.background === undefined ? {} : {background:String(section.background).toLowerCase()}),...(section.backgroundImage===undefined?{}:{backgroundImage:normalizeBackground(section.backgroundImage)}),blocks}
 })
}
/** Canonical reading order is the stored order, independent of visual overlap. */
export const sectionText = (sections: Section[]) => sections.flatMap(section => section.blocks.map(block => [block.text,block.caption,block.attribution].filter(Boolean).join('\n')).filter(Boolean)).join('\n\n')
