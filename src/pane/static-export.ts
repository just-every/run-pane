import { zipSync } from 'fflate'
import { parse, serialize, type DefaultTreeAdapterTypes as Html } from 'parse5'
import type { Bindings } from '../auth.server'
import { isProtected } from './access'
import { blogIndexPaths } from './blog-public'
import { brandHead } from './brand'
import { collectionItemPath } from './collection-page'
import { staticPostComments } from './comments'
import type { Page, Site } from './model'
import { publishedRevision } from './outage'
import { activePages, homeSlug, pagePath } from './pages'
import { blogPostPath } from './post-links'
import { publishedRepresentation } from './public'
import { publicPage } from './public-view'
import { styleResponse } from './style-response'
import { escape } from './ui/kit'
import { document } from './views'

const supportFile = /^\/(?:pane(?:-base|-editor|-screens|-public|-promotion|-gallery)?\.css|pane-(?:gallery|reading-order)\.mjs|pane-tooltip\.js|rer-theme\.css|site\/theme\.css|brand\/(?:mark|band)\.svg|fonts\/(?:fonts\.css|[a-z-]+\/[a-z0-9-]+\.woff2))$/
const assetTypes: Record<string,string> = {
 'image/png':'png', 'image/webp':'webp', 'application/pdf':'pdf',
 'font/woff2':'woff2', 'font/woff':'woff', 'font/ttf':'ttf', 'font/otf':'otf',
}
const relative = (from:string,to:string) => '../'.repeat(from.split('/').length-1)+to.split('/').map(encodeURIComponent).join('/')
const encode = new TextEncoder()

async function sha256(bytes:Uint8Array<ArrayBuffer>):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('')
}

async function htmlFile(path:string):Promise<string>{
 if(path==='/site')return 'index.html'
 const segments=[]
 for(const segment of path.slice(1).split('/')){
  // Blog taxonomy labels can exceed filesystem limits when URL-encoded.
  const portable=/^[a-z0-9-]+$/.test(segment)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(segment)
  segments.push(portable?segment:'~'+await sha256(encode.encode(segment)))
 }
 return segments.join('/')+'/index.html'
}

async function publicRoutes(live:Site,origin:string) {
 const home=homeSlug(live),blocked=new Set<string>()
 const pages=live.pages.map(page=>{
  if(page.deleted||!isProtected(live,page))return page
  blocked.add(pagePath(live,page.slug))
  if(page.slug===home)blocked.add('/site/'+home)
  // Keep the identity for navigation normalization, which drops deleted destinations.
  return {slug:page.slug,id:page.id,title:'',body:'',deleted:true}
 })
 const site:Site={...live,home,pages}
 const pageRoutes=new Map(activePages(site).map(page=>[pagePath(site,page.slug),page]))
 const paths=new Set([...pageRoutes.keys(),...blogIndexPaths(site),...(site.blogPosts??[]).map(post=>blogPostPath(site,post)),
  ...(site.collections??[]).flatMap(collection=>['/site/'+collection.prefix,...collection.items.map(item=>collectionItemPath(collection,item))])])
 const routes=new Map<string,string>()
 for(const path of paths)if(!blocked.has(path)&&new URL(path,origin).pathname===path)routes.set(path,await htmlFile(path))
 return {site,pageRoutes,routes,blocked}
}

function pageDocument(site:Site,page:Page,origin:string):Promise<Response> {
 const title=page.search?.title||page.title
 const description=page.search?.description||site.description
 const metadata=brandHead(site,origin,title,description,new URL(pagePath(site,page.slug),origin).href)
 return document(title,publicPage(site,page.slug,'static'),'site',undefined,undefined,site.locale?.locale)
  .then(response=>new HTMLRewriter().on('head',{element(head){
   head.append(metadata+`<meta name="description" content="${escape(description)}">${page.search?.noindex?'<meta name="robots" content="noindex, nofollow">':''}`,{html:true})
  }}).transform(response))
}

/** Render and rewrite a single approved snapshot. Asset requests never use the owner's cookies. */
export async function staticSiteDownload(env:Bindings,origin:string):Promise<Response>{
 const live=await publishedRevision(env)
 const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'}
 if(!live||(live.site.access?.mode??'open')!=='open')return new Response('No public website is published.',{status:404,headers})
 const {site,pageRoutes,routes,blocked}=await publicRoutes(live.site,origin)
 if(!routes.size)return new Response('No public website is published.',{status:404,headers})
 const revisionId=live.id,postRoutes=new Map((site.blogPosts??[]).map(post=>[blogPostPath(site,post),post]))
 const comments=await staticPostComments(env.DB,[...postRoutes].filter(([path])=>routes.has(path)).map(([,post])=>post.id))
 const homeAlias='/site/'+homeSlug(site)
 const fallbackHome=!routes.has('/site')
 const redirects=new Map((site.redirects??[]).map(redirect=>[redirect.from,redirect.to]))
 const entries:Record<string,Uint8Array>=Object.create(null)
 const assets=new Map<string,string|undefined>()
 let size=0,fileCount=0
 function add(name:string,content:Uint8Array){
  if(name in entries)return
  size+=content.length
  if(size>40*1024*1024||++fileCount>60000)throw Error('The static website exceeds the ZIP download limit.')
  entries[name]=content
 }

 async function asset(url:URL):Promise<string|undefined>{
  const path=url.pathname===homeAlias?'/site':url.pathname
  const key=url.searchParams.has('pane-font')||url.searchParams.has('pane-brand')?url.search:path+url.search
  if(assets.has(key))return assets.get(key)
  if(!url.search&&supportFile.test(path)){
   const target='assets/support'+path
   const response=await env.ASSETS?.fetch(new Request(url))
   if(!response?.ok)throw Error('A website asset is unavailable: '+path)
   assets.set(key,target)
   add(target,path.endsWith('.css')?encode.encode(await rewriteCss(await response.text(),url,target)):new Uint8Array(await response.arrayBuffer()))
   return target
  }
  if(blocked.has(path)||(!routes.has(path)&&!/^\/site\/files\/[a-f0-9-]{36}$/.test(path)))return
  if(!url.search&&!path.startsWith('/site/files/'))return
  const page=pageRoutes.get(path)??postRoutes.get(path)?.content
  const response=await publishedRepresentation(new Request(url),env,site,revisionId,page,comments)
  const extension=response?.ok?assetTypes[response.headers.get('content-type')??'']:undefined
  if(!response||!extension){
   await response?.body?.cancel()
   assets.set(key,undefined)
   return
  }
  const bytes=new Uint8Array(await response.arrayBuffer())
  const hash=await sha256(bytes)
  const target='assets/media/'+hash+'.'+extension
  add(target,bytes)
  assets.set(key,target)
  return target
 }

 async function reference(value:string,source:URL,from:string,link=false):Promise<string|undefined>{
  if(value.startsWith('#')||/^data:image\/png;base64,/.test(value))return value
  let url:URL
  try{url=new URL(value,source)}catch{return}
  if(link){
   const visited=new Set<string>()
   while(url.origin===origin&&redirects.has(url.pathname)){
    if(blocked.has(url.pathname)||visited.has(url.pathname))return
    visited.add(url.pathname)
    url=new URL(redirects.get(url.pathname)!,source)
   }
  }
  if(url.origin!==origin)return link&&['https:','http:','mailto:','tel:','sms:'].includes(url.protocol)?url.href:undefined
  if(link&&fallbackHome&&url.pathname==='/site'&&!url.search)return relative(from,'index.html')
  const path=url.pathname===homeAlias?'/site':url.pathname
  if(blocked.has(path))return
  const binary=!link||url.pathname.startsWith('/site/files/')||[...url.searchParams.keys()].some(key=>key.startsWith('pane-')||key==='featured')
  const target=binary?await asset(url):routes.get(path)
  return target?relative(from,target)+url.hash:undefined
 }

 async function rewriteCss(css:string,source:URL,from:string):Promise<string>{
  let updated='',offset=0
  for(const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi)){
   const value=match[1]??match[2]??match[3]
   if(value.startsWith('data:')||value.startsWith('#'))continue
   updated+=css.slice(offset,match.index)
   const target=await reference(value,source,from)
   updated+=target?`url("${target}")`:'url("")'
   offset=match.index+match[0].length
  }
  return updated+css.slice(offset)
 }

 async function rewriteHtml(html:string,source:URL,from:string):Promise<Uint8Array>{
  const tree=parse(html)
  async function visit(parent:Html.ParentNode){
   const children:Html.ChildNode[]=[]
   for(const child of parent.childNodes){
    if('tagName' in child){
     const {tagName,attrs}=child
     const get=(name:string)=>attrs.find(attr=>attr.name===name)?.value
     const meta=get('property')??get('name')
     if((tagName==='link'&&get('rel')==='canonical')||(tagName==='meta'&&meta==='og:url')||(tagName==='script'&&!get('src')))continue
     const bodyHref=attrs.find(attr=>attr.name==='data-body-href')
     if(bodyHref)attrs.splice(attrs.indexOf(bodyHref),1)
     let remove=false
     for(const attr of [...attrs]){
      if(attr.name==='href'||attr.name==='src'||(attr.name==='content'&&tagName==='meta'&&['og:image','twitter:image'].includes(meta??''))){
       const target=await reference(attr.value,source,from,tagName==='a')
       if(target){
        attr.value=target
        if(bodyHref&&attr.name==='href')attrs.push({...bodyHref,value:target})
       }else if(bodyHref&&attr.name==='href'){
        // Preserve authored text and images when their destination is unavailable.
        attrs.splice(attrs.indexOf(attr),1)
       }else remove=true
      }
      if(attr.name==='srcset'){
       const candidates=[]
       for(const candidate of attr.value.split(',')){
        const [url,descriptor]=candidate.trim().split(/\s+/)
        const target=await reference(url,source,from)
        if(target)candidates.push([target,descriptor].filter(Boolean).join(' '))
       }
       if(candidates.length)attr.value=candidates.join(', ')
       else attrs.splice(attrs.indexOf(attr),1)
      }
     }
     if(remove)continue
     if(tagName==='style'){
      for(const childNode of child.childNodes)if(childNode.nodeName==='#text'&&'value' in childNode)childNode.value=await rewriteCss(childNode.value,source,from)
     }else await visit(child)
    }
    children.push(child)
   }
   parent.childNodes=children
  }
  await visit(tree)
  return encode.encode(serialize(tree))
 }

 for(const [path,file] of routes){
  const url=new URL(path,origin),page=pageRoutes.get(path)
  const response=await publishedRepresentation(new Request(url),env,site,revisionId,page,comments)??(page?await pageDocument(site,page,origin):null)
  if(!response?.ok||!response.headers.get('content-type')?.startsWith('text/html')){
   await response?.body?.cancel()
   throw Error('A published page could not be rendered: '+path)
  }
  const styled=await styleResponse(response,site,path+'?pane-revision='+revisionId,true)
  add(file,await rewriteHtml(await styled.text(),url,file))
 }
 if(fallbackHome){
  const links=[...activePages(site).filter(page=>!page.hidden).map(page=>({path:pagePath(site,page.slug),title:page.title})),
   ...(site.blogs??[]).map(blog=>({path:'/site/'+blog.prefix,title:blog.title})),
   ...(site.collections??[]).map(collection=>({path:'/site/'+collection.prefix,title:collection.title}))]
  const list=links.filter(link=>routes.has(link.path)).map(link=>`<li><a href="${escape(link.path)}">${escape(link.title)}</a></li>`).join('')
  const response=await document(site.name,`<main id="main" class="public-shell"><h1>${escape(site.name)}</h1><ul>${list}</ul></main>`,'site',undefined,undefined,site.locale?.locale)
  add('index.html',await rewriteHtml(await response.text(),new URL('/site',origin),'index.html'))
 }
 return new Response(zipSync(entries,{level:0}).buffer as ArrayBuffer,{headers:{...headers,'content-type':'application/zip','content-disposition':'attachment; filename="pane-static-website.zip"'}})
}
