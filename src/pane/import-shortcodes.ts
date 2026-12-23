import { fieldTypes, type SiteForm } from './forms'
import { text } from './import-wxr'
import { phpValue } from './php-values'

/** The old editor stored bare lines and added the paragraphs as it printed them. */
export function savedMarkup(html:string):string{
 if(/<!-- wp:/.test(html)||!/\n\s*\n/.test(html))return html
 return html.replace(/\r\n?/g,'\n').split(/\n\s*\n/).map(part=>part.trim()).filter(Boolean)
  .map(part=>/^<(?:p|h[1-6]|ul|ol|li|div|section|article|table|figure|blockquote|pre|form|hr|!--)\b/i.test(part)?part:'<p>'+part.replace(/\n/g,'<br>')+'</p>').join('\n')
}
export type Shortcode={name:string;text:string;attributes:Record<string,string>}
const attributes=(text:string)=>Object.fromEntries([...text.matchAll(/([a-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/gi)].map(match=>[match[1].toLowerCase(),match[2]??match[3]??match[4]??'']))
/** Only a bracket that WordPress itself could have run is taken out. Ordinary
 * words in brackets, such as [sic], stay in the sentence. */
export function takeShortcodes(html:string):{html:string;found:Shortcode[]}{
 const found:Shortcode[]=[],closed=new Set([...html.matchAll(/\[\/([a-z][\w-]*)\]/gi)].map(match=>match[1].toLowerCase()))
 const rest=html.replace(/\[(\/?)([a-z][\w-]*)((?:\s(?:"[^"]*"|'[^']*'|[^[\]"'])*)?)\/?\]/gi,(all,close,raw,rest,offset)=>{
  const name=raw.toLowerCase(),before=html.slice(Math.max(0,offset-2000),offset)
  // A link's own query, such as ?f[price_min]=10, is part of its address.
  if(/<[^<>]*\w$/.test(before))return all
  if(close)return closed.has(name)?'':all
  const alone=/(?:^|>|\n)\s*$/.test(before)&&/^\s*(?:<|\n|$|\[)/.test(html.slice(offset+all.length,offset+all.length+200))
  if(!closed.has(name)&&!/[_-]/.test(name)&&!/=/.test(rest)&&!alone)return all
  if(!['caption','wp_caption','embed'].includes(name))found.push({name,text:all,attributes:attributes(rest)})
  return ''
 })
 return {html:rest,found}
}

/** WordPress prints some blocks when a page is opened, so the page holds only a
 * marker. A reusable block's text is in the export; the others' is not. One
 * export prints at most 8 MB of them, far more than a site holds: past that, a
 * block that names itself or a pile of others is listed as lost. */
const printed=new WeakMap<object,number>()
export function storedBlocks(html:string,entries:Map<string,Record<string,any>>,used:Set<string>,depth=0):{html:string;lost:Shortcode[]}{
 const lost:Shortcode[]=[]
 return {lost,html:html.replace(/<!-- wp:([a-z][a-z0-9/_-]*) (\{(?:(?!-->)[\s\S])*\} )?\/-->/g,(marker,name,settings)=>{
  if(name==='block'){
   const id='wxr-'+(/"ref":\s*(\d+)/.exec(settings??'')?.[1]??''),entry=entries.get(id)
   if(depth<5&&entry?.['wp:post_type']==='wp_block'&&entry['wp:status']==='publish'&&!text(entry['wp:post_password'])){
    const content=text(entry['content:encoded']),total=(printed.get(entries)??0)+content.length+200
    if(total<=8_000_000){
     printed.set(entries,total)
     used.add(id);const inner=storedBlocks(content,entries,used,depth+1);for(const item of inner.lost)lost.push(item);return inner.html
    }
   }
  }
  lost.push({name,text:marker.slice(5,-4).trim(),attributes:{}});return ''
 })}
}

const reserved=new Set(['website','idempotency','attribution','cf-turnstile-response','consent_schema'])
const plain=(value:string)=>value.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()
/** Contact Form 7 keeps each form as a template: `[text* your-name]` inside a label. */
export function contactForm(id:string,name:string,template:string,messages:string):{form?:SiteForm;notes:string[]}{
 const notes:string[]=[],fields:SiteForm['fields']=[],types:Record<string,SiteForm['fields'][number]['type']>={text:'text',textarea:'message',url:'text',number:'text',range:'text',email:'email',tel:'phone',date:'date',select:'choice',radio:'choice'}
 let submit='Send',from=0
 for(const match of template.matchAll(/\[([a-z]+)(\*?)((?:\s(?:"[^"]*"|'[^']*'|[^[\]"'])*)?)\]/gi)){
  const before=plain(template.slice(from,match.index)),values=[...match[3].matchAll(/"([^"]*)"|'([^']*)'/g)].map(value=>value[1]??value[2]),kind=match[1].toLowerCase()
  from=match.index!+match[0].length
  if(kind==='submit'){submit=(values[0]||submit).slice(0,80);continue}
  const key=match[3].trim().split(/\s+/)[0]??'',type=types[kind]
  if(!type){notes.push('['+kind+(key?' '+key:'')+']');continue}
  // The inbox reads the sender from fields named name and email.
  const own=key.toLowerCase().replace(/^your-/,'').replace(/[^a-z0-9]+/g,'_').replace(/^[^a-z]+|_+$/g,'').slice(0,40),label=(before||own.replace(/_/g,' ').replace(/^./,letter=>letter.toUpperCase())).slice(0,120)
  if(!own||reserved.has(own)||fields.some(field=>field.key===own)||type==='choice'&&!values.length){notes.push('['+kind+' '+key+']');continue}
  fields.push({key:own,type:fieldTypes.includes(type)?type:'text',label,help:'',placeholder:/\bplaceholder\b/.test(match[3])&&type!=='choice'?(values[0]??'').slice(0,120):'',required:match[2]==='*',...(type==='choice'?{options:[...new Set(values.map(value=>value.split('|')[0].trim().slice(0,120)).filter(Boolean))].slice(0,30)}:{})})
 }
 if(!fields.length||fields.length>40)return {notes}
 const texts=phpValue(messages),thanks=texts&&typeof texts==='object'&&typeof texts.mail_sent_ok==='string'?plain(texts.mail_sent_ok):''
 return {notes,form:{id,name:name.slice(0,120)||'Contact form',submit,confirmation:(thanks||'Thank you. Your message has been received.').slice(0,1000),fields}}
}

/** Yoast stores its patterns, not the finished words: `%%title%% %%sep%% %%sitename%%`. */
export function searchText(pattern:string,values:Record<string,string>,max:number):{text:string;dropped:string[]}{
 const dropped:string[]=[]
 const text=pattern.replace(/%%([\w-]+)%%/g,(_all,name)=>{if(Object.hasOwn(values,name))return values[name];dropped.push(name);return ''})
  .replace(/\s+/g,' ').replace(/(?:\s-)+(?=\s-(?:\s|$))/g,'').replace(/^[\s-]+|\s+-?\s*$/g,'').trim()
 return {text:text.length>max?text.slice(0,max-1).trimEnd()+'…':text,dropped}
}
