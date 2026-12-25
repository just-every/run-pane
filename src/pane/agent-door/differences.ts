// What differs between two versions, in lines that a person can read on a phone before they say yes.
// Each line holds the old and the new value. Nothing is cut or left out without saying so.
import {businessWeekdays,usDefaults,type BusinessContent} from '../locale'
import type {AccessRule} from '../access'
import {holdsCode} from '../custom-code'
import type {FormField,SiteForm} from '../forms'
import type {Page,Site} from '../model'
import {normalizeNavigation,type MenuItem} from '../navigation'
import {activePages,pageId,pagePath} from '../pages'
import type {PublishedPost} from '../blogs'
import {blogPostPath} from '../post-links'
import type {Redirect} from '../redirects'
import type {TextBlock} from '../sections'
import {measurementChanges} from './measurement-changes'

const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const most=200,around=40
const cut=(text:string)=>text.length>most?`${text.slice(0,most)}… (cut here, ${text.length-most} more characters)`:text
const quoted=(text:string|undefined)=>text?`“${cut(text)}”`:'nothing'
/** Old and new in one line. Two long texts start and end near the place where they differ. */
export function fromTo(old:string,now:string){
 if(!old||!now||old.length<=most&&now.length<=most)return `${quoted(old)} → ${quoted(now)}`
 let start=0,end=0
 while(start<Math.min(old.length,now.length)&&old[start]===now[start])start++
 while(end<Math.min(old.length,now.length)-start&&old.at(-1-end)===now.at(-1-end))end++
 const from=start>around?old.lastIndexOf(' ',start-around)+1:0
 const part=(text:string)=>{const next=text.indexOf(' ',text.length-end+around),to=end>around&&next>0?next:text.length;return quoted((from?'…':'')+text.slice(from,to)+(to<text.length?'…':''))}
 return `${part(old)} → ${part(now)}`
}
/** One line for each value that differs. */
export const values=(rows:[label:string,old:string,now:string][])=>rows.filter(([,old,now])=>old!==now).map(([label,old,now])=>`${label}: ${old||'none'} → ${now||'none'}`)

/** Pairs what has the same name on both sides, then what is left in its order. */
export function pairs<T>(old:T[],now:T[],name:(item:T)=>string):[T|undefined,T|undefined][]{
 const left=[...old],found=now.map(item=>{const at=left.findIndex(other=>name(other)===name(item));return at<0?undefined:left.splice(at,1)[0]})
 return [...now.map((item,index):[T|undefined,T]=>[found[index]??left.shift(),item]),...left.map((item):[T,undefined]=>[item,undefined])]
}

const units=(text:string)=>text.split(/\n+|(?<=[.!?])\s+/).map(part=>part.trim()).filter(Boolean)
/** The sentences and lines that differ, each old one beside what stands there now. */
function texts(before:string,after:string):string[]{
 let old=units(before),now=units(after)
 while(old.length&&now.length&&old[0]===now[0]){old=old.slice(1);now=now.slice(1)}
 while(old.length&&now.length&&old.at(-1)===now.at(-1)){old=old.slice(0,-1);now=now.slice(0,-1)}
 // Comparing two whole books sentence by sentence would take too long, so those are shown as one change.
 if(old.length*now.length>250000)return [fromTo(old.join(' '),now.join(' '))]
 const common=Array.from({length:old.length+1},()=>new Uint32Array(now.length+1))
 for(let i=old.length-1;i>=0;i--)for(let j=now.length-1;j>=0;j--)common[i][j]=old[i]===now[j]?common[i+1][j+1]+1:Math.max(common[i+1][j],common[i][j+1])
 const lines:string[]=[];let gone:string[]=[],came:string[]=[]
 const close=()=>{
  if(gone.length===came.length)gone.forEach((text,index)=>lines.push(fromTo(text,came[index])))
  else if(gone.length||came.length)lines.push(gone.length&&came.length?fromTo(gone.join(' '),came.join(' ')):gone.length?'removed '+quoted(gone.join(' ')):'added '+quoted(came.join(' ')))
  gone=[];came=[]
 }
 for(let i=0,j=0;i<old.length||j<now.length;)
  if(i<old.length&&j<now.length&&old[i]===now[j]){close();i++;j++}
  else if(j>=now.length||i<old.length&&common[i+1][j]>=common[i][j+1])gone.push(old[i++])
  else came.push(now[j++])
 close()
 return lines
}

const noBusiness:BusinessContent={hours:[],prices:[],phone:'',street:'',city:'',region:'',postal:'',country:''}
const priced=(price:BusinessContent['prices'][number],currency:string)=>`${price.label} ${(price.cents/100).toFixed(2)} ${currency}`
export const newPrices=(page:Page,currency:string)=>(page.business?.prices??[]).map(price=>`New price on ${page.title}: ${priced(price,currency)}`)
function business(on:string,old:BusinessContent=noBusiness,now:BusinessContent=noBusiness,currency:string){
 const address=(facts:BusinessContent)=>[facts.street,facts.city,facts.region,facts.postal,facts.country].filter(Boolean).join(', ')
 return [
  ...pairs(old.prices,now.prices,price=>price.label).flatMap(([a,b])=>!a?[`New price on ${on}: ${priced(b!,currency)}`]:!b?[`Price no longer on ${on}: ${priced(a,currency)}`]:same(a,b)?[]:[`Price on ${on}: ${priced(a,currency)} → ${priced(b,currency)}`]),
  ...values([...businessWeekdays.map((day,index):[string,string,string]=>[`Hours on ${on}, ${day}`,old.hours[index]||'closed or not shown',now.hours[index]||'closed or not shown']),
   [`Phone on ${on}`,old.phone,now.phone],[`Address on ${on}`,address(old),address(now)],[`Shows hours on ${on} when closed all week`,old.showHours?'yes':'no',now.showHours?'yes':'no']])]
}

const blocks=(page:Page)=>(page.sections??[]).flatMap(section=>section.blocks)
const blockText=(page:Page)=>blocks(page).flatMap(block=>[block.text,block.caption,block.attribution,...(block.items??[]).flatMap(item=>[item.question,item.answer])]).filter(Boolean).join('\n')
const buttons=(page:Page)=>blocks(page).filter(block=>block.kind==='button')
const leads=(button:TextBlock)=>`${button.text}, ${button.link?.href}`
/** Where the buttons of a new page lead. Its preview shows their words, not their addresses. */
export const newButtons=(page:Page)=>buttons(page).map(button=>`Button on ${page.title}: ${leads(button)}`)
/** The blocks without their words, which are compared as text. */
const looks=(page:Page)=>(page.sections??[]).map(section=>({...section,blocks:section.blocks.map(({text:_,caption:__,attribution:___,items:____,content:_____,...block})=>block)}))
const plain=(html:string)=>html.replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|#39);/g,(_,name:string)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[name]!)).trim()
/** Every link a visitor can follow in the text or below it. A preview shows its words, not where it leads. */
const links=(page:Page)=>[...[...(page.importedHtml??'').matchAll(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>(.*?)<\/a>/gs)].map(([,url,label])=>({label:plain(label)||'a picture',url:plain(url)})),...page.links??[]]
/** An imported page without its words, paragraphs and addresses, which are compared on their own. */
const frame=(html='')=>html.replace(/\bhref="[^"]*"/g,'').replace(/>[^<]+/g,'>').replace(/<\/?(?:p|li|br)\b[^>]*>/g,'')
const aspects:Partial<Record<keyof Page,string>>={customCode:'custom code',embed:'embedded content',layout:'its layout',searchBox:'the search box',acknowledgment:'the answer sent to senders',kind:'what kind of page it is',policyStarter:'its policy text'}
/** Who can open a page or a folder, or that its password is another one. */
function opens(on:string,old?:AccessRule,now?:AccessRule):string[]{
 const who=(rule?:AccessRule)=>!rule?'everybody':rule.mode==='password'?'whoever knows its password':'members only'
 return who(old)!==who(now)?[`Who can open ${on}: ${who(old)} → ${who(now)}`]:same(old,now)?[]:[`New password for ${on}`]
}
/** At most this many lines about the text of one page. */
const perPage=12
/** A page as visitors get it: no links is the same as an empty list, and the page at /site/contact is the contact page either way. */
const shown=({links,kind,...page}:Page):Page=>({...page,links:links?.length?links:undefined,kind:page.slug==='contact'?'contact':kind})
/** Whether visitors get the same page, wherever it stands. */
export const samePage=(old:Page,now:Page)=>{const bare=(page:Page)=>{const {slug:_,folder:__,hidden:___,id:____,...rest}=shown(page);return rest};return same(bare(old),bare(now))}
export function pageChanges(before:Page,after:Page,currency:string,forms:Map<string,string>):string[]{
 const old=shown(before),now=shown(after),on=now.title,wording=[...new Set([...texts(old.body,now.body),...texts(blockText(old),blockText(now))])],search=(page:Page)=>page.search??{},form=(page:Page)=>page.formId?forms.get(page.formId)??page.formId:page.kind==='contact'?'Pane’s own contact form':''
 const other=[...(same(looks(old),looks(now))?[]:['its pictures, blocks or their arrangement']),...(frame(old.importedHtml)===frame(now.importedHtml)?[]:['the headings, pictures or layout of its text']),...(Object.entries(aspects) as [keyof Page,string][]).filter(([key])=>!same(old[key],now[key])).map(([,word])=>word)]
 const lines=[
  ...(old.title===now.title?[]:[`Title: ${fromTo(old.title,now.title)}`]),...opens(on,old.access,now.access),
  ...wording.slice(0,perPage).map(line=>`Text on ${on}: ${line}`),
  ...(wording.length>perPage?[`And ${wording.length-perPage} more changes in the text of ${on}, not listed here. The preview shows the whole page.`]:[]),
  ...business(on,old.business??undefined,now.business??undefined,currency),
  ...pairs(links(old),links(now),link=>link.label).flatMap(([a,b])=>!a?[`Link on ${on}: ${b!.label} → ${b!.url}`]:!b?[`Link no longer on ${on}: ${a.label}, ${a.url}`]:same(a,b)?[]:[`Link on ${on}: ${a.label}, ${a.url} → ${b.label}, ${b.url}`]),
  ...pairs(buttons(old),buttons(now),button=>button.text).flatMap(([a,b])=>!a?[`Button on ${on}: ${leads(b!)}`]:!b?[`Button no longer on ${on}: ${leads(a)}`]:leads(a)===leads(b)?[]:[`Button on ${on}: ${leads(a)} → ${leads(b)}`]),
  ...values([[`Title in search results for ${on}`,search(old).title??'',search(now).title??''],[`Text in search results for ${on}`,search(old).description??'',search(now).description??''],
   [`${on} is hidden from search`,search(old).noindex?'yes':'no',search(now).noindex?'yes':'no'],[`${on} points search engines to`,search(old).canonical??'',search(now).canonical??''],[`Form on ${on}`,form(old),form(now)],[`Words beside the send button on ${on}`,old.replySentence??'',now.replySentence??'']]),
  ...(other.length?[`Also changed on ${on}: ${other.join(', ')}. The preview shows it.`]:[])]
 return [`Changed page: ${on}`,...(lines.length?lines:['Only spacing or line breaks differ.'])]
}

const asks=(field:FormField)=>`${field.label} (${field.type}, ${field.required?'required':'optional'}${field.options?.length?', '+field.options.join(' / '):''})`
/** What a visitor reads besides the question itself. */
const beside=(field:FormField):[string,string][]=>[['hint',field.help??''],['example in the empty field',field.placeholder??''],['message for a wrong answer',field.error??''],['sender named in the consent',field.business??''],['how often, in the consent',field.frequency??'']]
/** A new question with every word a visitor reads. An event has no preview that would show them. */
export const question=(field:FormField)=>[asks(field),...beside(field).filter(([,said])=>said).map(([what,said])=>`${what}: ${quoted(said)}`)].join(', ')
/** Questions of a form or an event. */
export const questionChanges=(old:FormField[],now:FormField[],name:(field:FormField)=>string,on='')=>pairs(old,now,name).flatMap(([a,b])=>!a?[`New question${on}: ${question(b!)}`]:!b?[`Question removed${on}: ${asks(a)}`]:
 [...(asks(a)===asks(b)?[]:[`Question${on}: ${asks(a)} → ${asks(b)}`]),...beside(b).flatMap(([what,said],index)=>said===beside(a)[index][1]?[]:[`Question${on}: ${b.label}, ${what}: ${fromTo(beside(a)[index][1],said)}`])])
function formChanges(old:SiteForm,now:SiteForm){
 return [`Changed form: ${now.name}`,...values([['Name of the form',old.name,now.name],['Button',old.submit,now.submit],['Leads after sending to',old.redirect??'',now.redirect??'']]),
  ...(old.confirmation===now.confirmation?[]:[`Thank-you text: ${fromTo(old.confirmation,now.confirmation)}`]),...questionChanges(old.fields,now.fields,field=>field.key)]
}

const parts:Partial<Record<keyof Site,string>>={navigation:'menu and footer',styles:'colors and fonts',template:'template',brand:'logo and brand',promotion:'announcement',socials:'social links',home:'front page',notFound:'page for a wrong address',
 customCode:'custom code',components:'shared blocks',collections:'collections',blogs:'blogs',blogPosts:'published posts',pageTranslations:'translations',robots:'instructions for search engines'}
const filled=(value:unknown)=>value===undefined||value===null||typeof value==='object'&&!Object.keys(value).length?null:value
/** Each entry of the menu and the footer with the address it leads to, which no preview shows. */
function menuChanges(old:Site,now:Site):string[]{
 if(same(old.navigation,now.navigation))return []
 const entries=(site:Site)=>{
  const {main,footer,details}=normalizeNavigation(site.navigation,site.pages,true)
  const walk=(items:MenuItem[],under:string):{name:string;to:string}[]=>items.flatMap(item=>[{name:under+item.label,to:item.page?pagePath(site,item.page):item.url??'its entries below'},...walk(item.children??[],under+item.label+' › ')])
  return {details,all:[...walk(main,'Menu: '),...walk(footer,'Footer: ')]}
 }
 const before=entries(old),after=entries(now)
 // An entry goes on under its name, or under its address with another name. Any other is new or gone.
 const left=[...before.all],find=(key:'name'|'to',entry:{name:string;to:string})=>{const at=left.findIndex(old=>old[key]===entry[key]);return at<0?undefined:left.splice(at,1)[0]}
 const named=after.all.map(entry=>({entry,was:find('name',entry)})),lines=named.flatMap(({entry,was})=>{
  const old=was??find('to',entry)
  return !old?[`${entry.name} → ${entry.to}`]:same(old,entry)?[]:[`${old.name}, ${old.to} → ${entry.name}, ${entry.to}`]
 })
 return [...lines,...left.map(entry=>`No longer there: ${entry.name}, ${entry.to}`),...(before.details===after.details?[]:[`Footer text: ${fromTo(before.details,after.details)}`])]
}
/** Where addresses that are no page lead on. */
const forwardChanges=(old:Redirect[]=[],now:Redirect[]=[])=>{
 const kept=new Set(now.map(row=>row.from)),before=new Map(old.map(row=>[row.from,row.to]))
 return [...now.flatMap(({from,to})=>before.get(from)===to?[]:[`Forwarded address: ${from}${before.has(from)?', '+before.get(from):''} → ${to}`]),...old.filter(row=>!kept.has(row.from)).map(row=>`No longer forwarded: ${row.from}, ${row.to}`)]
}
/** Who can open the website and its folders: a preview is open to whoever has its address and does not show it. */
function accessChanges(old:Site,now:Site):string[]{
 const modes={open:'everybody',password:'whoever knows its password','coming-soon':'nobody yet, visitors read a notice'},folders=[...new Set([...Object.keys(old.access?.folders??{}),...Object.keys(now.access?.folders??{})])]
 const notice=(site:Site)=>site.access&&site.access.mode!=='open'?`${site.access.title} – ${site.access.message}`:'',mode=modes[now.access?.mode??'open'],before=modes[old.access?.mode??'open']
 return [...(mode===before?[]:[`Who can open the website: ${before} → ${mode}`]),...(notice(now)&&notice(now)!==notice(old)?[`Visitors read while it is closed: ${notice(now)}`]:[]),
  ...(mode===before&&!same(old.access?.password,now.access?.password)?[now.access?.password?'New password for the whole website':'The whole website has no password any more']:[]),
  ...folders.flatMap(name=>opens(`the folder ${name}`,old.access?.folders[name],now.access?.folders[name])),
  ...activePages(now).flatMap(page=>{
   const was=activePages(old).find(other=>pageId(other)===pageId(page)),rule=(site:Site,folder='')=>site.access?.folders[folder]
   return !was||(was.folder??'')===(page.folder??'')?[]:opens(`${page.title}, which moves to another folder`,rule(old,was.folder),rule(now,page.folder))
  }),
  ...(same(old.access?.members??[],now.access?.members??[])?[]:['Other members than before may open the pages for members'])]
}
/** Published posts by name: which come, which go and what differs in the others. A preview of the pages shows none of it. */
function postChanges(old:Site,now:Site,currency:string):string[]{
 const before=new Map((old.blogPosts??[]).map(post=>[post.id,post])),kept=new Set((now.blogPosts??[]).map(post=>post.id)),at=(site:Site,post:PublishedPost)=>site.blogs?.some(blog=>blog.id===post.blog)?', '+blogPostPath(site,post):''
 const listed=(lines:string[],rest:string)=>[...lines.slice(0,perPage),...(lines.length>perPage?[`And ${lines.length-perPage} more ${rest}, not listed here.`]:[])]
 return [...listed((now.blogPosts??[]).filter(post=>!before.has(post.id)).map(post=>`New post: ${post.content.title}${at(now,post)}`),'new posts'),
  ...listed([...before.values()].filter(post=>!kept.has(post.id)).map(post=>`Post no longer on the website: ${post.content.title}${at(old,post)}`),'posts that are no longer on the website'),
  ...listed((now.blogPosts??[]).flatMap(post=>{
   const was=before.get(post.id)
   if(!was)return []
   const lines=[...values([['Address',at(old,was).slice(2),at(now,post).slice(2)],['Author',was.byline,post.byline]]),...(was.excerpt===post.excerpt?[]:[`Summary: ${fromTo(was.excerpt,post.excerpt)}`]),...(samePage(was.content,post.content)?[]:pageChanges(was.content,post.content,currency,new Map()).slice(1))]
   return lines.length?[[`Changed post: ${post.content.title}`,...lines].join('. ')]:[]
  }),'changed posts')]
}
/** What differs for the website as a whole, forms and formats included. */
export function siteChanges(old:Site,now:Site):string[]{
 const before=new Map(old.forms?.map(form=>[form.id,form])),money=(site:Site)=>site.locale?.currency??usDefaults.currency,language=(site:Site)=>site.locale?.locale??usDefaults.locale
 const formats=(site:Site)=>{const {locale:_,currency:__,...rest}=site.locale??{} as Partial<NonNullable<Site['locale']>>;return rest}
 const kept=new Set(now.forms?.map(form=>form.id)),menu=menuChanges(old,now),posts=postChanges(old,now,money(now)),other=(Object.entries(parts) as [keyof Site,string][]).filter(([key])=>key==='navigation'&&menu.length||key==='blogPosts'&&posts.length||key==='customCode'&&!holdsCode(old.customCode)&&!holdsCode(now.customCode)?false:!same(filled(old[key]),filled(now[key]))).map(([,word])=>word)
 if(old.locale&&now.locale&&!same(formats(old),formats(now)))other.push('formats for phone numbers, addresses or weeks')
 return [
  ...(old.name===now.name?[]:[`Website name: ${fromTo(old.name,now.name)}`]),...(old.description===now.description?[]:[`Website description: ${fromTo(old.description,now.description)}`]),
  ...values([['Language',language(old),language(now)],['Currency',money(old),money(now)],['Time zone',old.automations?.timeZone??'',now.automations?.timeZone??'']]),...(money(old)===money(now)?[]:['Every price keeps its number in the new currency.']),
  ...(now.forms??[]).flatMap(form=>{const was=before.get(form.id);return !was?[newForm(form)]:same(was,form)?[]:formChanges(was,form)}),
  ...(old.forms??[]).filter(form=>!kept.has(form.id)).map(form=>`Form removed: ${form.name}`),
  ...posts,...measurementChanges(old,now),...accessChanges(old,now),...menu,...forwardChanges(old.redirects,now.redirects),
  ...(other.length?[`Also changed: ${other.join(', ')}. The preview shows what visitors see.`]:[])]
}
export const newForm=(form:SiteForm)=>`New form: ${form.name}. Asks for ${form.fields.map(field=>field.label).join(', ')}. Button: ${form.submit}. Thank-you text: ${form.confirmation}`
