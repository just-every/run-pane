import { Buffer } from 'node:buffer'
import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { importedBody, importedBodyLimit, importedText } from './import-body'
import { htmlFidelity, plainLine } from './import-html'
import { normalizeSite } from './content'
import { cleanSlug, pagePath } from './pages'
import { sameSite } from './redirects'
import { localAt } from './schedule-time'
import { contactForm, savedMarkup, searchText, storedBlocks, takeShortcodes, type Shortcode } from './import-shortcodes'
import { array, originUrl, text, wxrChannel, wxrHome, wxrInventory, type WxrSource } from './import-wxr'
import { oldAddresses, postsFolder, type OldAddresses } from './import-old-addresses'
import { wordpressMenus } from './import-menus'
import { blogAddresses, fromSquarespace, notInTheExport } from './import-squarespace'
import type { WordpressBundle } from './import-wordpress-source'
import type { ImportDocument, InventoryItem } from './import-report'
import type { Page, Site } from './model'

/** Private imported posts belong to whoever applies the import. */
export const importingPerson='import:person'
type Entry=Record<string,any>
type Content={item:InventoryItem;entry:Entry;slug:string;title:string;html:string;notes:string[];formId?:string}
export const metaOf=(entry:Entry)=>new Map<string,string>(array(entry['wp:postmeta']).map(row=>[text(row['wp:meta_key']),text(row['wp:meta_value'])]))
const instant=(value:unknown)=>{const at=Date.parse(text(value).trim().replace(' ','T')+'Z');return Number.isFinite(at)?new Date(at).toISOString():undefined}

// Names of this site's own services, which no page, post or author can take.
const reserved=['search','visit']
/** Letters this site's addresses can hold. A name in another script gets its old number. */
function nativeSlug(value:string,fallback:string):string{
 let name=value
 try{name=decodeURIComponent(value)}catch{/* Use the characters as they were exported. */}
 const slug=name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 // A partly readable name would be misleading, so other scripts use the fallback.
 return /[^\u0000-\u007f]/.test(slug)?fallback:slug.replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'')||fallback
}
/** The path of an old address below the folder the old site lived in. */
function oldPath(item:InventoryItem,home:URL|undefined):string|undefined{
 const url=item.oldUrl?new URL(item.oldUrl):undefined,folder=home?.pathname.replace(/\/+$/,'')??''
 return url&&sameSite(url,home?.origin)&&!url.search&&(url.pathname+'/').startsWith(folder+'/')?url.pathname.slice(folder.length)||'/':undefined
}
function pageSlug(source:WxrSource,path:string|undefined):string{
 const id=text(source.entry['wp:post_id']).trim(),parts=path?path.split('/').filter(Boolean):[source.slug]
 const slug=parts.map((part,index)=>nativeSlug(part,'page-'+id+(index<parts.length-1?'-'+index:''))).join('/')
 if(slug.length>200)return 'page-'+id
 return [...reserved,'home'].includes(slug.split('/')[0])?'page-'+slug:slug
}
const postsPageName=/(?:^|\/)(?:blog|news|posts?|articles?|journal|stories|updates|aktuelles|actualites|noticias)$/

export function wordpress(bundle:WordpressBundle):ImportDocument{
 // Past submissions alone make no draft.
 if(bundle.xml===undefined)return {site:null,items:[],format:'wordpress-wxr',...(bundle.enquiries?{enquiries:bundle.enquiries}:{})}
 const channel=wxrChannel(bundle.xml),home=originUrl(wxrHome(channel))?new URL(wxrHome(channel)):undefined,origin=home?.origin
 const inventory=wxrInventory(channel,origin),{pageSources,postSources}=inventory
 const converted=new Set(inventory.items.filter(item=>pageSources.has(item)||postSources.has(item)||item.oldUrl?.includes('post_type=wpcf7_contact_form')).map(item=>item.id+'-shortcodes'))
 const items=inventory.items.filter(item=>!converted.has(item.id))
 for(const item of items)item.title=plainLine(item.title,500)
 const entries=new Map<string,Entry>(array(channel.item).map((entry:Entry)=>['wxr-'+text(entry['wp:post_id']).trim(),entry]))
 const squarespace=fromSquarespace(bundle.xml),builder=squarespace?'Squarespace':'WordPress'
 // Squarespace names its front page /home and gives no page the address /.
 const frontPath=squarespace&&![...pageSources.keys()].some(item=>oldPath(item,home)==='/')?'/home':'/'
 const siteName=plainLine(text(channel.title),120)||'Imported '+builder+' site',tagline=text(channel.description).slice(0,500)
 const forms=new Map([...entries].filter(([,entry])=>entry['wp:post_type']==='wpcf7_contact_form').map(([id,entry])=>[id,{entry,meta:metaOf(entry)}]))
 const site:Site={name:siteName,description:tagline,pages:[]},placed=new Map<string,string[]>(),shortcodes=new Map<string,Set<string>>()

 const search=(entry:Entry,title:string,category='',excerpt='')=>{
  const meta=metaOf(entry),values:Record<string,string>={title,sitename:siteName,sitedesc:tagline,sep:'-',page:'',excerpt,excerpt_only:excerpt,primary_category:category,category},notes:string[]=[]
  const field=(key:string,max:number)=>{const found=searchText(meta.get(key)??'',values,max);if(found.dropped.length)notes.push('Its search '+(max===120?'title':'description')+' used '+[...new Set(found.dropped)].map(name=>'%%'+name+'%%').join(', ')+', which the export does not explain; that part was left out.');return found.text}
  const own=field('_yoast_wpseo_title',120),description=field('_yoast_wpseo_metadesc',500)
  return {notes,search:{title:own||plainLine(title+' - '+siteName,120),...(description?{description}:{}),...(meta.get('_yoast_wpseo_meta-robots-noindex')==='1'?{noindex:true}:{})}}
 }
 /** Take the shortcodes out of what visitors read, and say what each one was. */
 const blocks=new Set<string>()
 const readable=(item:InventoryItem,markup:string,place:boolean):{html:string;notes:string[];formId?:string}=>{
  // Squarespace has no shortcodes: words in brackets are the writer's own.
  if(squarespace)return {html:markup,notes:[]}
  const stored=storedBlocks(markup,entries,blocks),taken=takeShortcodes(savedMarkup(stored.html)),notes:string[]=[];let formId:string|undefined
  const lost=[...stored.lost,...taken.found].filter(code=>{
   // Only a page can hold a form here.
   const native=place&&code.name.startsWith('contact-form')?useForm(code):undefined
   if(!native||formId)return true
   formId=native;return false
  })
  for(const code of lost)shortcodes.set(code.name,(shortcodes.get(code.name)??new Set()).add(item.title))
  if(lost.length)notes.push('Printed by a WordPress plug-in or theme and not brought: '+[...new Set(lost.map(code=>code.text.slice(0,120)))].join(' ')+'. Look at this page on the old site before the switch.')
  return {html:taken.html.replace(/<p>(?:\s|<br>|&nbsp;)*<\/p>/g,''),notes,formId}
 }
 const useForm=(code:Shortcode)=>{
  const wanted=code.attributes.id??'',found=[...forms].find(([id,form])=>wanted&&(id==='wxr-'+wanted||form.meta.get('_hash')?.startsWith(wanted)))??[...forms].find(([,form])=>text(form.entry.title)===code.attributes.title)
  if(!found)return undefined
  const [id,{entry,meta}]=found,native='wp-form-'+id.slice(4)
  if(!placed.has(native)){
   const made=contactForm(native,plainLine(text(entry.title),120),meta.get('_form')??'',meta.get('_messages')??'')
   if(!made.form)return undefined
   ;(site.forms??=[]).push(made.form);placed.set(native,made.notes)
  }
  return native
 }

 /** What this site can keep of one body, or why it cannot. Asked before any address is given out. */
 const unfit=(content:Pick<Content,'html'|'item'>):string|undefined=>{
  if(content.html.length>importedBodyLimit)return 'Its text and markup are longer than one page here can hold ('+importedBodyLimit.toLocaleString('en-US')+' characters).'
  try{
   const body=importedText(importedBody(content.html,{base:content.item.oldUrl??origin??'https://source.invalid',retainMedia:true}))
   return !body.trim()?'No supported visible body remains after inert source widgets are removed.':body.length>20000?'Its text is longer than one page here can hold (20,000 characters). Split it and add it by hand.':undefined
  }catch(error){return (error as Error).message}
 }

 const pages:Content[]=[],taken=new Set<string>(),empty:{item:InventoryItem;slug:string}[]=[]
 for(const [item,source] of pageSources){
  const entry=source.entry as Entry
  if(source.status!=='publish'&&(source.status||entry['wp:status']!==undefined)||text(entry['wp:post_password'])){
   item.state=source.status==='publish'?'password':source.status||'unknown'
   item.reason=(item.state==='password'?'Visitors needed a password for this page':'This page was not public on the old site ('+item.state+')')+'. It is left out so that nobody can open it by its address, and stays in the export.'
   continue
  }
  const path=oldPath(item,home),front=path?.replace(/(.)\/$/,'$1')===frontPath,slug=front?'home':pageSlug(source,path),title=plainLine(item.title,120)
  if(!title||taken.has(slug)){item.reason=title?'Duplicate page address.':'A page needs a title and visible text.';continue}
  if(!source.html.trim()&&!front){item.reason='This page is empty in the export.';empty.push({item,slug});continue}
  const body=readable(item,source.html,true)
  if(!htmlFidelity(body.html,item.oldUrl??origin??'https://source.invalid').text){
   body.html='<p>'+title.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</p>'+body.html
   body.notes.push(squarespace?'The export holds no words for this page, so its title stands in for them. Copy what is missing from the published page.':source.html.trim()?'The page held nothing but plug-in output, so its title stands in for the text.':'The theme drew the front page, and the export holds no text for it. Its title stands in; write this page before you publish.')
  }
  else if(squarespace&&htmlFidelity(body.html,'https://source.invalid').text.split(' ').length<15)body.notes.push('The export holds only a few words for this page. Compare it with the published page: Squarespace leaves forms, accordions and other special blocks out.')
  const reason=unfit({item,...body});if(reason){item.reason=reason;continue}
  taken.add(slug)
  pages.push({item,entry,slug,title,...body})
 }
 // WordPress lists its posts on an empty page. The export does not say which one.
 const postsPage=(empty.find(({slug})=>postsPageName.test(slug))??(empty.length===1&&!/shop|cart|store/.test(empty[0].slug)?empty[0]:undefined))?.item

 const authorSlug=(login:string,id:string)=>{const slug=nativeSlug(login,'author-'+id);return reserved.includes(slug)?'author-'+slug:slug}
 // A login can be an email address, which has no place in a public one.
 const authorName=(author:Entry)=>{const login=text(author['wp:author_login']);return login.includes('@')?text(author['wp:author_display_name']).replace(/@.*/,'')||login.split('@')[0]:login}
 const authors=new Map(array(channel['wp:author']).map(author=>[text(author['wp:author_login']),{name:plainLine(text(author['wp:author_display_name'])||text(author['wp:author_login']),120),slug:authorSlug(authorName(author),text(author['wp:author_id']))}]))
 const prefix=['blog','posts','articles','stories'].find(name=>!pages.some(page=>page.slug===name||page.slug.startsWith(name+'/')))!
 const posts:(Content&{state:'live'|'draft';at?:string;categories:string[];tags:string[]})[]=[],postSlugs=new Set<string>()
 for(const [item,source] of postSources){
  const entry=source.entry as Entry,id=text(entry['wp:post_id']).trim(),at=instant(entry['wp:post_date_gmt'])??(squarespace&&Date.parse(text(entry.pubDate))?new Date(text(entry.pubDate)).toISOString():undefined),live=source.status==='publish'&&!!at&&!text(entry['wp:post_password'])
  if(!live&&!['draft','pending','future'].includes(source.status)){item.state=source.status||'unknown';item.reason=source.status?'This post was not public on the old site ('+(source.status==='publish'?'password or no date':source.status)+'). It is left out and stays in the export.':'The export gives no status or date for this post. It is left out and stays in the export.';continue}
  const title=plainLine(item.title==='post'&&!text(entry.title).trim()?'':item.title,120)||'Post '+id
  let slug=nativeSlug(source.slug||title,'post-'+id)
  if(['category','tag','author','archive',...reserved].includes(slug)||postSlugs.has(slug))slug+='-'+id
  const body=readable(item,source.html,false)
  if(!htmlFidelity(body.html,item.oldUrl??origin??'https://source.invalid').text){item.reason='This post has no text to bring.'+(body.notes.length?' '+body.notes.join(' '):'');continue}
  const reason=unfit({item,...body});if(reason){item.reason=reason;continue}
  postSlugs.add(slug)
  const terms=(domain:string)=>[...new Set(array(entry.category).filter(term=>term?.['@_domain']===domain).map(term=>plainLine(text(term['#text']),80)).filter(Boolean))].slice(0,30)
  posts.push({item,entry,slug,title,...body,state:live?'live':'draft',at,categories:terms('category'),tags:terms('post_tag')})
 }

 leaveOldest(pages,posts)
 // Every address must be known before any link inside a page or post is rewritten.
 const live=posts.filter(post=>post.state==='live'),addresses:OldAddresses=oldAddresses(origin,home?.pathname.replace(/\/+$/,'')??'')
 const frontPage=pages.find(page=>page.slug==='home'),route=(slug:string)=>slug===(frontPage??pages[0])?.slug?'/site':pagePath({name:'',description:'',home:'',pages:[]},slug)
 // Without a front page of its own, WordPress showed the newest posts there.
 if(pages.length)for(const root of ['/',addresses.folder+'/'])addresses.add(root,frontPage||squarespace||!live.length?'/site':'/site/'+prefix,302)
 const folder=postsFolder(live.map(post=>oldPath(post.item,home)))
 if(bundle.filesAt){
  if(sameSite(new URL(bundle.filesAt),origin))throw Error('The old files need an address of their own. '+origin+' will be this site, with and without www.')
  // Squarespace keeps pictures on a host of its own, and files such as PDFs under /s.
  const files=squarespace?'/s/*':'/wp-content/uploads/*';addresses.addOwn(files,bundle.filesAt+addresses.folder+files,302)
 }
 const keep=(content:Content,to:string)=>{const refused=content.item.oldUrl&&addresses.addUrl(content.item.oldUrl,to);if(refused)content.notes.push('Its old address does not lead here: '+refused)}
 for(const page of pages){keep(page,route(page.slug));const id=text(page.entry['wp:post_id']).trim();addresses.addOwn('/?page_id='+id,route(page.slug));addresses.addOwn('/?p='+id,route(page.slug))}
 if(live.length&&pages.length){
  for(const post of live){keep(post,'/site/'+prefix+'/'+post.slug);addresses.addOwn('/?p='+text(post.entry['wp:post_id']).trim(),'/site/'+prefix+'/'+post.slug)}
  if(postsPage?.oldUrl){addresses.addUrl(postsPage.oldUrl,'/site/'+prefix);postsPage.native='/site/'+prefix;postsPage.reason='This page is empty in the export, as the page '+builder+' shows its posts on is. Its address leads to the posts.'}
  if(squarespace)blogAddresses(addresses,folder,'/site/'+prefix,live)
  else addresses.addOwn('/feed/','/site/'+prefix+'/feed.xml')
  if(!squarespace)addresses.addArchives(prefix,folder,live.map(post=>({...post,published:localAt(Date.parse(post.at!),'America/New_York').slice(0,7),local:text(post.entry['wp:post_date']).slice(0,7).split('-'),author:authors.get(text(post.entry['dc:creator']))?.slug??'',login:text(post.entry['dc:creator'])})),channel,value=>plainLine(value,80))
 }
 // The plug-in's own redirects come before links are rewritten, because pages use them.
 const redirected=bundle.redirects===undefined?[]:addresses.addRedirectionCsv(bundle.redirects)
 const link=(base:string)=>(href:string)=>{let url:URL;try{url=new URL(href,base)}catch{return undefined}return sameSite(url,origin)?addresses.find(url.href):url.href}
 /** Finish one body with its links leading inside this site. */
 const finished=(content:Content):string=>{
  const base=content.item.oldUrl??origin??'https://source.invalid',{item}=content
  item.fidelity=htmlFidelity(content.html,base)
  item.reason=['Imported headings, lists and inline links are preserved with Pane styling. Original visual layout and unsupported widgets are not recreated.',...(item.fidelity.images.length?['Original media has no native copy; images remain inert.']:[]),...(item.fidelity.buttons.length?['Interactive source buttons are not activated.']:[]),...(item.fidelity.unresolved??[]),...content.notes].join(' ')
  return importedBody(content.html,{base,retainMedia:true,link:link(base)})
 }
 for(const page of pages){
  const seo=search(page.entry,page.title);page.notes.push(...seo.notes)
  const html=finished(page)
  site.pages.push({slug:cleanSlug(page.slug),title:page.title,body:importedText(html),importedHtml:html,search:seo.search,...(page.formId?{formId:page.formId}:{})})
  page.item.targetSlug=page.slug
 }
 // Without one public page there is no site to put posts, a menu or addresses on.
 if(!site.pages.length){
  for(const {item} of posts)item.reason='This export has no public page, and a site here needs one. Export All content.'
  return {site:null,items,format:'wordpress-wxr',...(origin?{origin}:{}),...(bundle.enquiries?{enquiries:bundle.enquiries}:{})}
 }
 if(frontPage)site.home='home'
 else if(squarespace)items.push({id:'front-page',kind:'unsupported',title:'Front page',reason:'No page in the export has the address /home, so the first one, '+pages[0].title+', stands on the front now. Choose the right one before you publish.'})
 if(posts.length)site.blogs=[{id:prefix,prefix,title:plainLine(postsPage?.title??'',120)||squarespace&&folder.split('/').at(-1)!.replace(/-/g,' ').replace(/^./,letter=>letter.toUpperCase())||'Blog',comments:false,pageSize:10}]
 for(const post of posts){
  const plainText=htmlFidelity(post.html,'https://source.invalid').text,words=plainText.split(' '),excerpt=plainLine(htmlFidelity(text(post.entry['excerpt:encoded']),'https://source.invalid').text||words.slice(0,55).join(' ')+(words.length>55?'…':''),1000)
  const seo=search(post.entry,post.title,post.categories[0],excerpt);post.notes.push(...seo.notes)
  const html=finished(post)
  const id='wp-post-'+text(post.entry['wp:post_id']).trim(),author=authors.get(text(post.entry['dc:creator']))
  const content={slug:post.slug,title:post.title,body:importedText(html),importedHtml:html,search:seo.search,id} as Page
  const shared={id,blog:prefix,excerpt,categories:post.categories,tags:post.tags,byline:author?.name||siteName,authorSlug:author?.slug||'site'}
  ;(site.posts??=[]).push({...shared,author:importingPerson,state:'draft',content:{...content,hidden:true}})
  if(post.state==='live'){
   const changed=instant(post.entry['wp:post_modified_gmt'])
   ;(site.blogPosts??=[]).push({...shared,sourceReview:sha256(text(post.entry['content:encoded'])),content,publishedAt:post.at!,updatedAt:changed&&changed>post.at!?changed:post.at!})
   post.item.native='/site/'+prefix+'/'+post.slug
  }else{
   post.item.state=text(post.entry['wp:status']).trim()
   post.item.native='private draft'
   post.item.reason=(post.item.state==='future'?'Due '+post.at+' on the old site. Here it is a private draft: nothing publishes it until the owner schedules it under Posts. Unschedule it on the old site so that only one of them goes out.':'It was unfinished on the old site ('+post.item.state+') and is a private draft here.')+(text(post.entry['wp:post_password'])?' It has a password there. A post here cannot have one, so publishing it shows it to everybody.':'')+' '+post.item.reason
  }
 }
 for(const id of blocks){const item=items.find(item=>item.id===id)!;item.native='the pages that show it';item.reason='A reusable block. Its text stands on each page that showed it.'}
 // A form is worth making only where a page that came across shows it.
 const used=new Set(site.pages.map(page=>page.formId));if(site.forms)site.forms=site.forms.filter(form=>used.has(form.id));if(!site.forms?.length)delete site.forms
 for(const [id,{entry}] of forms){
  const item=items.find(item=>item.id===id)!,native='wp-form-'+id.slice(4),page=site.pages.find(page=>page.formId===native)
  item.kind='form';item.title=text(entry.title)
  if(!page){item.reason='No page that came across shows this form, and a post here cannot hold one.';continue}
  item.native=pagePath(site,page.slug);item.reason=[...(placed.get(native)?.length?['Not made here: '+placed.get(native)!.join(' ')+'.']:[]),'Messages go to the inbox here. The old form’s own notification address is not used.'].join(' ')
 }
 wordpressMenus(site,items,entries,addresses,channel)
 for(const [name,titles] of shortcodes)items.push({id:'shortcode-'+name,kind:'unsupported',title:'['+name+']',reason:'A WordPress plug-in or theme printed this. The export does not say what. It stood on: '+[...titles].slice(0,8).join('; ')+(titles.size>8?' and '+(titles.size-8)+' more':'')+'.'})
 items.push(...redirected,...(squarespace?[notInTheExport(origin)]:[]))
 site.redirects=addresses.list()
 describeRest(items,site,live.map(post=>post.item),squarespace,bundle.filesAt)
 return {site:normalizeSite(site),items,format:'wordpress-wxr',...(origin?{origin}:{}),...(bundle.enquiries?{enquiries:bundle.enquiries}:{})}
}

/** A whole site is one draft of limited size. The oldest public posts stay behind
 * when it is full, before any address is given out. */
function leaveOldest(pages:Content[],posts:(Content&{state:'live'|'draft';at?:string})[]){
 // A site holds 1.75 million characters and 2 million bytes. Other scripts reach the second first.
 const weight=(value:string)=>Math.max(value.length,Math.ceil(Buffer.byteLength(value)*0.87))
 // One copy: the text twice, once with its markup, then the excerpt, title, names and search words.
 const size=(content:Content)=>{const words=importedText(content.html);return Math.round(1.05*(weight(JSON.stringify(content.html))+weight(JSON.stringify(words))))+weight((text(content.entry['excerpt:encoded'])||words.split(' ').slice(0,55).join(' ')).slice(0,1000))+3*weight(content.title)+[...metaOf(content.entry)].reduce((sum,[key,value])=>sum+(key.startsWith('_yoast')?weight(value):0),0)+350}
 const addresses=300,most=1000
 let room=1700000-pages.reduce((sum,page)=>sum+size(page)+addresses,0)
 const newest=[...posts].sort((a,b)=>Number(a.state==='live')-Number(b.state==='live')||(b.at??'').localeCompare(a.at??'')),full=new Set<Content>()
 for(const [index,post] of newest.entries()){
  // The workspace keeps its own copy of a public post.
  const needed=size(post)*(post.state==='live'?2:1)+addresses
  if(full.size||needed>room||index>=most){full.add(post);post.item.reason='There is no room for this post: one site here holds 1.75 MB of text and 1,000 posts, and newer posts come first. It stays in the export.'}
  else room-=needed
 }
 for(let index=posts.length-1;index>=0;index--)if(full.has(posts[index]))posts.splice(index,1)
}

/** Say of each picture whether a visitor would miss it, and of each label where it went. */
function describeRest(items:InventoryItem[],site:Site,posts:InventoryItem[],squarespace:boolean,filesAt?:string){
 const shown=new Set(items.filter(item=>item.targetSlug||item.native).flatMap(item=>item.fidelity?.images??[]).map(url=>url.replace(/-\d+x\d+(?=\.\w+$)/,'')))
 const categories=new Set(site.blogPosts?.flatMap(post=>[...post.categories,...post.tags])),bylines=new Set(site.blogPosts?.map(post=>post.byline))
 for(const item of items){
  if(item.kind==='media'&&/-image-\d+$/.test(item.id))item.reason='A picture inside the text of a page or post. A gap stands for it now; the full list says where.'
  if(item.kind==='media'&&!/-(?:image|reference)-\d+$/.test(item.id)&&item.oldUrl){
   const document=!/\.(?:jpe?g|png|gif|webp|avif|svg|heic)$/i.test(new URL(item.oldUrl).pathname)
   const rest=filesAt?'Its old address leads to '+filesAt+' for as long as that answers.':'The export holds only its address; download it from the old site while that is up.'
   item.reason=document?'A file, not brought. '+rest:shown.has(item.oldUrl)?'Shown on a page or post that came across, where a gap stands for it now. '+rest:'Not shown on any page or post that came across. '+rest
  }
  if(item.kind==='taxonomy'&&categories.has(item.title)){item.native='/site/'+site.blogs![0].prefix;delete item.reason}
  if(item.kind==='author'&&bylines.has(item.title)){item.native='byline';delete item.reason}
  if(item.kind==='comment'&&item.fields?.post&&posts.some(post=>post.id===item.fields!.post))item.reason='No comments were created. The owner can bring this post’s comments in on the Posts screen, from '+(squarespace?'this same file':'an export of Posts only')+', then release them under Comments and switch comments on in Posts, under Settings.'
 }
}
