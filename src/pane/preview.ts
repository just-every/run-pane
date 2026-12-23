import {createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import type {Bindings} from '../auth.server'
import {layoutCss} from '../../public/pane-layout.mjs'
import {adobeResponse} from './adobe-fonts'
import {fontResponse} from './fonts'
import type {Site} from './model'
import type {MenuItem} from './navigation'
import {activePages,homeSlug,pagePath} from './pages'
import {publicPage} from './public-view'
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
function draftLinks(site:Site,url:URL){
 const base=url.pathname.split('/').slice(0,3).join('/')+'/',pages=new Map(activePages(site).map(page=>[pagePath(site,page.slug),page.slug]))
 return new HTMLRewriter().on('a[href]',{element(link){
  const href=link.getAttribute('href')
  if(!href||!URL.canParse(href,url.href))return
  const target=new URL(href,url),slug=target.origin===url.origin?pages.get(target.pathname):undefined
  if(slug!==undefined)link.setAttribute('href',base+encodeURIComponent(slug)+target.search+target.hash)
 }})
}

/** One draft page with the styles and fonts it asks for at the same address. */
export async function previewPage(site:Site,slug:string,request:Request,url:URL){
 if(url.searchParams.has('pane-font'))return fontResponse(site.styles?.fonts,url.searchParams.get('pane-font'),request.method)
 if(url.searchParams.has('pane-style-css')){
  const page=site.pages.find(page=>page.slug===slug)
  return new Response(siteStyleCss(site.styles,url.pathname)+(page?.sections?layoutCss(page.sections):''),{headers:{'content-type':'text/css; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}})
 }
 const page=await document('Preview',publicPage(site,slug,'preview',false,false,undefined,undefined,url.pathname),'site',undefined,undefined,pageLocale(site,site.pages.find(page=>page.slug===slug)))
 return adobeResponse(draftLinks(site,url).transform(page),site.styles)
}

// Only this grant's own latest preparation while it is the newest draft, and
// only its public pages.
async function ownDraft(db:D1Database,publisher:Publisher,id:string){
 const current=await publisherState(db,publisher)
 if(current.prepared!==id)throw new PublishingError('Preview only your latest preparation. Read status.',403)
 if(current.draft!==id)throw new PublishingError('A newer draft replaced this preparation. Read pages and prepare again.',403)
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
