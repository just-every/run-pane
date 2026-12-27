import {createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import type {Bindings} from '../auth.server'
import {layoutCss} from '../../public/pane-layout.mjs'
import {isProtected,pageRules} from './access'
import {adobeResponse} from './adobe-fonts'
import {collectionPages} from './collection-page'
import {libraryDownload} from './library-files'
import {blogPages,siteAnswers} from './site-addresses'
import {escape} from './ui/kit'
import {fontResponse} from './fonts'
import type {Revision,Site} from './model'
import type {MenuItem} from './navigation'
import {activePages,homeSlug,pagePath} from './pages'
import {postMetadata} from './blog-public'
import {blogPostPath} from './post-links'
import {postPreview} from './posts'
import {previewPageUrl,publicPage} from './public-view'
import {editable,PublishingError} from './publisher-content'
import {publisherState,snapshot,type Publisher} from './publishing'
import {pageLocale} from './reply-sentence'
import {siteStyleCss} from './site-styles'
import {document} from './views'

const notFound=()=>new PublishingError('Preview not found.',404)
// The installation's own address is part of the proof: a copy may hold the same key and records.
const mac=(env:Bindings,data:string)=>createHmac('sha256',env.SESSION_SECRET).update('pane-preview-v1\0'+new URL(env.AUTH_ORIGIN).origin+'\0'+data).digest('base64url')

// A link to a page of this draft stays in the draft. The live page behind it
// has a working form and counts visits.
function draftLinks(site:Site,url:URL,whole=false){
 const base=url.pathname.split('/').slice(0,3).join('/')+'/',pages=new Map(activePages(site).map(page=>[pagePath(site,page.slug),page.slug]))
 const pageUrl=previewPageUrl(url.pathname)
 return new HTMLRewriter().on('a[href]',{element(link){
  const href=link.getAttribute('href')
  if(!href||!URL.canParse(href,url.href))return
  const target=new URL(href,url),slug=target.origin===url.origin?pages.get(target.pathname):undefined
  if(slug!==undefined){
   // Canvas page references have already resolved by identity. Show the same
   // relative URL as the menu, even when a typed address now leads elsewhere.
   const reference=link.getAttribute('data-body-href')?.startsWith('page:')
   const path=reference?pageUrl(slug):base+slug.split('/').map(encodeURIComponent).join('/')
   link.setAttribute('href',path+target.search+target.hash)
  }
  // Whoever decides about the draft stays in it for every other address too, or the live website would answer for it.
  else if(whole&&target.origin===url.origin&&target.pathname.startsWith('/site/')&&target.pathname!=='/site/search')link.setAttribute('href',base+target.pathname.slice(6)+target.search+target.hash)
 }})
}
/** The draft for the people who decide about it: every page, post, event and file it would publish, and for any other
 * address what visitors would find there. */
export async function wholePreview(draft:Site,parts:string[],request:Request,url:URL){
 const site={...draft,pages:[...draft.pages,...collectionPages(draft),...blogPages(draft)]},slug=parts.length?decodeURIComponent(parts.join('/')):homeSlug(draft)!,page=activePages(site).find(page=>page.slug===slug)
 if(page){
  const response=await previewPage(site,slug,request,url,true)
  const note=draft.access?.mode==='coming-soon'?' Visitors read a notice until you open the website.':pageRules(draft,page).some(rule=>rule.mode==='members')?' Only members who are signed in can open this page.':' Visitors need the password to open this page.'
  return isProtected(draft,page)?new HTMLRewriter().on('.preview-banner span',{element(banner){banner.append(note)}}).transform(response):response
 }
 const path='/site/'+parts.join('/'),row=draft.redirects?.find(row=>row.from===path)
 if('/'+parts[0]+'/'==='/files/'){const file=libraryDownload(draft,parts[1]??'',request.method==='HEAD');if(file.ok)return file}
 const answers=siteAnswers(draft,path),words=row?`This address leads visitors on to ${row.to}.`:answers?'This address opens once the draft is published. The preview does not show it.':'Nothing in this draft answers at this address. After it is published, visitors who follow a link to it read “Page not found”.'
 const body=`<div class="public-site"><div class="public-shell"><main class="public-main" id="main"><h1>${answers?'Not in the preview':'No such page in this draft'}</h1><p><code>${escape(path)}</code></p><p>${escape(words)}</p><p><a href="/preview/${escape(url.pathname.split('/')[2])}">Back to the draft’s front page</a></p></main></div></div>`
 const response=await document('Preview',body,'site')
 return new Response(response.body,{status:404,headers:response.headers})
}

/** One submitted post exactly as this revision holds it, on the live website as it is now, for the owner who decides about its date.
 * `at` in the address is the planned time, because visitors read a date above the post. */
export async function previewPost(db:D1Database,source:Revision,target:string,actor:string,request:Request,url:URL){
 const id=target.slice(5),post=source.site.posts?.find(post=>post.id===id&&!post.deleted),state=await db.prepare('SELECT live FROM pane_state WHERE id=1').first<{live:string|null}>(),live=await snapshot(db,state?.live??null)
 if(!post?.review||!live||!['GET','HEAD'].includes(request.method))return Response.json({error:'Preview not found.'},{status:404,headers:{'cache-control':'no-store'}})
 const at=Date.parse(url.searchParams.get('at')??'')
 let site:Site
 // The same selection as the publication itself. What would stop it is worth knowing before a yes.
 try{({site}=await postPreview(source,live,id,post.review,actor,Number.isNaN(at)?Date.now():at))}catch(error){
  const response=await document('Preview',`<div class="public-site"><div class="public-shell"><main class="public-main" id="main"><h1>This post cannot go public as it is</h1><p>${escape((error as Error).message)}</p></main></div></div>`,'site')
  return new Response(response.body,{status:409,headers:response.headers})
 }
 const shown=site.blogPosts!.find(post=>post.id===id)!,slug=blogPostPath(site,shown).slice(6)
 const pages=[...site.pages,...collectionPages(site),...blogPages(site)].filter(page=>page.slug!==slug)
 const response=await previewPage({...site,pages:[...pages,{...shown.content,slug,hidden:true}]},slug,request,url,true)
 return new HTMLRewriter().on('.public-content',{element(content){content.prepend(postMetadata(site,shown),{html:true})}})
  .on('.preview-banner span',{element(banner){banner.setInnerContent('Only this post would go public. The rest of the website stays as it is.')}}).transform(response)
}

/** One draft page with the styles and fonts it asks for at the same address. */
export async function previewPage(site:Site,slug:string,request:Request,url:URL,whole=false){
 if(url.searchParams.has('pane-font'))return fontResponse(site.styles?.fonts,url.searchParams.get('pane-font'),request.method)
 if(url.searchParams.has('pane-style-css')){
  const page=site.pages.find(page=>page.slug===slug)
  return new Response(siteStyleCss(site.styles,url.pathname)+(page?.sections?layoutCss(page.sections):''),{headers:{'content-type':'text/css; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}})
 }
 const page=await document('Preview',publicPage(site,slug,'preview',false,false,undefined,undefined,url.pathname),'site',undefined,undefined,pageLocale(site,site.pages.find(page=>page.slug===slug)))
 return adobeResponse(draftLinks(site,url,whole).transform(page),site.styles)
}

// Only this grant's own latest preparation while it is the newest draft, or a version
// of its own that still has a date, and only its public pages.
async function ownDraft(db:D1Database,publisher:Publisher,id:string){
 const current=await publisherState(db,publisher)
 // While a series waits for its yes, its earlier versions are neither the latest draft nor dated.
 const planned=await db.prepare(`SELECT 1 FROM pane_site_dates WHERE revision=?1 AND agent=?2 AND state IN ('pending','scheduled') UNION ALL
  SELECT 1 FROM agent_door_approvals a JOIN pane_door_grants g ON g.token=?2 AND g.agent=json_extract(a.saved,'$.principal.agent.id'),json_each(a.saved,'$.args.before') b
  WHERE a.state='pending' AND json_extract(a.saved,'$.tool')='pane.site.schedule' AND json_extract(a.saved,'$.withdrawn') IS NULL AND json_extract(b.value,'$.revision')=?1`).bind(id,publisher.agent).first()
 if(!planned&&current.prepared!==id)throw new PublishingError('Preview only your latest preparation, or a version that pane.site.schedules shows with a date ahead. Read status.',403)
 if(!planned&&current.draft!==id)throw new PublishingError('A newer draft replaced this preparation. Read pages and prepare again.',403)
 const {site}=(await snapshot(db,id))!,pages=site.pages.filter(page=>editable(site,page)),shown=new Set(pages.map(page=>page.slug))
 // A menu that also leads to a closed page must not stop the others from opening.
 const open=(items:MenuItem[]):MenuItem[]=>items.flatMap(item=>{
  const children=open(item.children??[])
  if(item.page?!shown.has(item.page):item.children&&!item.url&&!children.length)return []
  return [{...item,...(item.children?{children}:{})}]
 })
 return {...site,posts:undefined,pages,...(site.navigation?{navigation:{...site.navigation,main:open(site.navigation.main),footer:open(site.navigation.footer)}}:{})}
}

/** Addresses a browser can open without the token. They last 15 minutes and
 * stop working with the grant, on Stop agents or when a newer draft is saved. */
export async function publisherPreview(env:Bindings,publisher:Publisher,id:string){
 const site=await ownDraft(env.DB,publisher,id),expiresAt=Date.now()+15*60000
 const data=id+'.'+Buffer.from(JSON.stringify([publisher.agent,publisher.actor,publisher.generation,expiresAt])).toString('base64url')
 const base=new URL('/preview/'+data+'.'+mac(env,data)+'/',env.AUTH_ORIGIN).href
 return {revision:id,expiresAt,forOwner:{url:new URL('/preview/'+id,env.AUTH_ORIGIN).href,note:'Send the owner this address. It asks for their sign-in to Pane, shows this draft and does not run out after 15 minutes. Tell them too that a yes in your conversation may not be enough: when you then call pane.site.publish, Pane can ask them for their own yes on a page of its own before anything goes public.'},pages:site.pages.map(({slug,title})=>({slug,title,url:base+encodeURIComponent(slug)}))}
}

export async function openPreview(request:Request,env:Bindings,url:URL){
 const [,,key,...path]=url.pathname.split('/')
 try{
  const parts=/^([\w-]+)\.([\w-]+)\.([\w-]{43})$/.exec(key)
  if(!parts||!['GET','HEAD'].includes(request.method)||
   !timingSafeEqual(Buffer.from(parts[3]),Buffer.from(mac(env,parts[1]+'.'+parts[2]))))throw notFound()
  const [agent,actor,generation,expiresAt]=JSON.parse(Buffer.from(parts[2],'base64url').toString())
  if(expiresAt<=Date.now())throw new PublishingError('This preview address expired. Run preview again.',403)
  const site=await ownDraft(env.DB,{agent,actor,generation},parts[1])
  const slug=path.join('/')?decodeURIComponent(path.join('/')):homeSlug(site)
  if(!slug||!site.pages.some(page=>page.slug===slug))throw notFound()
  const response=await previewPage(site,slug,request,url),headers=new Headers(response.headers)
  // The address is the key, so no page opened from here may learn it.
  headers.set('referrer-policy','no-referrer')
  return new Response(response.body,{status:response.status,headers})
 }catch(failure){
  const error=failure instanceof URIError?notFound():failure
  if(error instanceof PublishingError)return Response.json({error:error.message},{status:error.status,headers:{'cache-control':'no-store'}})
  throw error
 }
}
