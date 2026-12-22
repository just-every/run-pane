import {createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
import type {Bindings} from '../auth.server'
import {layoutCss} from '../../public/pane-layout.mjs'
import {adobeResponse} from './adobe-fonts'
import {fontResponse} from './fonts'
import type {Site} from './model'
import {homeSlug} from './pages'
import {publicPage} from './public-view'
import {editable,PublishingError} from './publisher-content'
import {publisherState,snapshot,type Publisher} from './publishing'
import {siteStyleCss} from './site-styles'
import {document} from './views'

const notFound=()=>new PublishingError('Preview not found.',404)
const mac=(secret:string,data:string)=>createHmac('sha256',secret).update('pane-preview-v1\0'+data).digest('base64url')

/** One draft page with the styles and fonts it asks for at the same address. */
export async function previewPage(site:Site,slug:string,request:Request,url:URL){
 if(url.searchParams.has('pane-font'))return fontResponse(site.styles?.fonts,url.searchParams.get('pane-font'),request.method)
 if(url.searchParams.has('pane-style-css')){
  const page=site.pages.find(page=>page.slug===slug)
  return new Response(siteStyleCss(site.styles,url.pathname)+(page?.sections?layoutCss(page.sections):''),{headers:{'content-type':'text/css; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}})
 }
 return adobeResponse(await document('Preview',publicPage(site,slug,'preview',false,false,undefined,undefined,url.pathname),'site'),site.styles)
}

// Only this grant's own latest preparation, and only its public pages.
async function ownDraft(db:D1Database,publisher:Publisher,id:string){
 const current=await publisherState(db,publisher)
 if(current.prepared!==id)throw new PublishingError('Preview only your latest preparation. Read status.',403)
 const row=(await snapshot(db,id))!
 return {...row.site,posts:undefined,pages:row.site.pages.filter(page=>editable(row.site,page))}
}

/** Addresses a browser can open without the token. They last 15 minutes and
 * stop working with the grant, on Stop agents or after another preparation. */
export async function publisherPreview(env:Bindings,publisher:Publisher,id:string){
 const site=await ownDraft(env.DB,publisher,id),expiresAt=Date.now()+15*60000
 const data=id+'.'+Buffer.from(JSON.stringify([publisher.agent,publisher.actor,publisher.generation,expiresAt])).toString('base64url')
 const base=new URL('/preview/'+data+'.'+mac(env.SESSION_SECRET,data)+'/',env.AUTH_ORIGIN).href
 return {revision:id,expiresAt,pages:site.pages.map(({slug,title})=>({slug,title,url:base+encodeURIComponent(slug)}))}
}

export async function openPreview(request:Request,env:Bindings,url:URL){
 const [,,key,...path]=url.pathname.split('/')
 try{
  const parts=/^([\w-]+)\.([\w-]+)\.([\w-]{43})$/.exec(key)
  if(!parts||!['GET','HEAD'].includes(request.method)||
   !timingSafeEqual(Buffer.from(parts[3]),Buffer.from(mac(env.SESSION_SECRET,parts[1]+'.'+parts[2]))))throw notFound()
  const [agent,actor,generation,expiresAt]=JSON.parse(Buffer.from(parts[2],'base64url').toString())
  if(expiresAt<=Date.now())throw new PublishingError('This preview address expired. Run preview again.',403)
  const site=await ownDraft(env.DB,{agent,actor,generation},parts[1])
  const slug=path.join('/')?decodeURIComponent(path.join('/')):homeSlug(site)
  if(!slug||!site.pages.some(page=>page.slug===slug))throw notFound()
  return await previewPage(site,slug,request,url)
 }catch(failure){
  const error=failure instanceof URIError?notFound():failure
  if(error instanceof PublishingError)return Response.json({error:error.message},{status:error.status,headers:{'cache-control':'no-store'}})
  throw error
 }
}
