import {styleResponse} from './style-response'
import {fontResponse} from './fonts'
import {submissionRecord,storeEnquiry,type Submission,type Enquiry} from './submission-export'
import {marketingConsent} from './marketing-consent'
import {collectionResponse} from './collection-public'
import {submitComment,likePost} from './comments'
import {preparedImageResponse,sectionBackgroundImage} from './image-response'
import {importedPicture} from './imported-files'
import {tags,tagSource,tagSources} from './tags'
import {blogResponse} from './blog-public'
import {blogPostPath} from './post-links'
import {eventResponse,placeCards} from './places/public'
import { customCodeSource, codeConfirmation } from './custom-code'
import { typedForm,validateForm,boundedBody,boundedForm,type Upload } from './forms'
import { accessResponse } from './access'
import { isAddress } from './visitor-text'
import { promotionMarkup } from './promotions'
import { liveCall, liveSnapshot } from './outage'
import { rejectForm, verifyForm,limited,contactLimited,visitor } from './form-protection'
import { activeBanners } from './schedules'
import { escape } from './ui/kit'
import { activePages, homeSlug, pageId } from './pages'
import { pageLocale } from './reply-sentence'
import { visitDimensions } from './visit-dimensions'
import { goalStatement, revisionGoals } from './goal-data'
import { liveRender, readRender } from './render-attribution'
import { recordVisit } from './visit-data'
import { staffBrowser } from './staff-browser'
import { followUpDue } from './followups'
import { deliverAcknowledgment } from './acknowledgment'
import { deliverInquiryNotice } from './form-notices'
import { pageEmbedOrigins } from './embeds'
import { runtimeBindings, type Bindings } from '../auth.server'
import { baseOwnerClaim } from '../base/setup-state'
import { slugs, revision } from './content'
import { document } from './views'
import { publicPage } from './public-view'
import { siteSearch } from './site-search'
import { searchMetadata } from './search'
const json = (v:unknown,status=200) => Response.json(v,{status,headers:{'cache-control':'no-store'}})
const notFound = () => document('Not found','<div class="public-site"><div class="public-shell"><main class="public-main" id="main"><h1>Page not found</h1><p><a href="/site">Back to the home page</a></p></main></div></div>','site').then(r=>new Response(r.body,{status:404,headers:r.headers}))
const optedOut=(request:Request)=>request.headers.get('DNT')==='1'||request.headers.get('Sec-GPC')==='1'
/** Left out of Pane's own counts: people who ask not to be counted, and the company itself. */
const uncounted=(request:Request)=>optedOut(request)||staffBrowser(request)
/** The bare address leads to the published website, on the site's own origin, whose forms accept messages.
 * It stays the Lobby while nothing is live or the owner has not claimed Pane yet. Staff sign in at /signin or /app. */
export async function bareAddressResponse(request:Request,env:Bindings):Promise<Response|null>{
 const url=new URL(request.url)
 if(url.pathname!=='/'||!['GET','HEAD'].includes(request.method))return null
 const live=env.PANE_LIVE?await liveSnapshot(env):await env.DB.prepare('SELECT r.id FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 if(!live)return null
 // The published copy is kept apart from the database, so visitors reach it while the database is away.
 if(!await baseOwnerClaim(env.DB).catch(error=>{if(env.PANE_LIVE)return true;throw error}))return null
 return new Response(null,{status:302,headers:{location:new URL(env.AUTH_ORIGIN).origin+'/site'+url.search,'cache-control':'no-store'}})
}
export async function publicResponse(request:Request,original:Bindings):Promise<Response|null> {
 const url=new URL(request.url),path=url.pathname
 if(path !== '/site' && !path.startsWith('/site/')) return null
 const env=runtimeBindings(original),canonical=new URL(env.AUTH_ORIGIN).origin
 if(request.method==='POST'&&(url.origin!==canonical||request.headers.get('Origin')!==canonical))return json({error:'Same-origin request required.'},403)
 let slug: string
 try {slug=path==='/site'?'':decodeURIComponent(path.slice(6))} catch {return notFound()}
 const snapshot=env.PANE_LIVE?await liveSnapshot(env):null
 const row=env.PANE_LIVE?snapshot:await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 if(!row&&(url.searchParams.has('pane-image')||url.searchParams.has('pane-brand')||url.searchParams.has('pane-font')))return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}})
 if(!row && path !== '/site' && !slugs.includes(slug) && slug !== 'search') return notFound()
 if(!row) return document('Website not published','<div class="public-site"><div class="public-shell"><main class="public-main" id="main"><h1>This website is getting ready</h1><p>The business has not published its first version.</p></main></div></div>','site')
 const site=snapshot?snapshot.site:revision(row).site
 const styled=(response:Response)=>styleResponse(response,site,path+'?pane-revision='+row.id)
 if (!slug) slug=homeSlug(site)!
 const selectedPage=activePages(site).find(page=>page.slug===slug)
 const gate=await accessResponse(request,env,site,selectedPage)
 if(gate)return gate
 if(request.method==='POST'&&url.searchParams.has('unlock'))return new Response(null,{status:303,headers:{location:path,'cache-control':'private, no-store'}})
 const redirect=site.redirects?.find(redirect=>redirect.from===path)
 if (redirect && ['GET','HEAD'].includes(request.method)) return new Response(null,{status:redirect.status,headers:{location:redirect.to,'cache-control':'no-store'}})
 const event=await eventResponse(request,env,site,slug,path+'?pane-revision='+row.id);if(event)return event
 const approvedPost=site.blogPosts?.find(post=>blogPostPath(site,post)===path)
 if(approvedPost&&request.method==='POST'&&url.searchParams.has('like'))return likePost(request,env,site,approvedPost.id)
 if(approvedPost&&request.method==='POST')return submitComment(request,env,site,approvedPost.id)
 const page=selectedPage??approvedPost?.content
 const locale=pageLocale(site,selectedPage)
 if(url.searchParams.has('pane-font'))return fontResponse(url.searchParams.get('pane-revision')===String(row.id)?site.styles?.fonts:undefined,url.searchParams.get('pane-font'),request.method)
 if(url.searchParams.has('pane-brand')){
  const key=url.searchParams.get('pane-brand'),image=key&&['logo','favicon','social'].includes(key)?site.brand?.[key as keyof NonNullable<typeof site.brand>]:undefined
  if(!image||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}})
  const bytes=Uint8Array.from(atob(image.src.split(',')[1]),c=>c.charCodeAt(0))
  return new Response(request.method==='HEAD'?null:bytes,{headers:{'content-type':'image/png','content-length':String(bytes.length),'cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Cookie'}})
 }
 const collection=await collectionResponse(request,site,env,snapshot?.eventPages);if(collection)return styled(collection)
 if(url.searchParams.has('pane-image')){
  if(!['GET','HEAD'].includes(request.method)||!page)return new Response(null,{status:404})
  const selection=url.searchParams.get('pane-image')??''
  if(selection.startsWith('section::'))return preparedImageResponse(sectionBackgroundImage(site,page,selection.slice('section::'.length)),url.searchParams.get('width'),request.method==='HEAD')
  if(selection.startsWith('old-'))return preparedImageResponse(importedPicture(site,page,selection),url.searchParams.get('width'),request.method==='HEAD')
  const [blockId,assetId]=selection.split(':')
  const block=page.sections?.flatMap(section=>section.blocks).find(block=>block.id===blockId)
  const image=assetId&&block?.gallery?.items.some(item=>item.asset===assetId)?site.media?.find(asset=>asset.id===assetId)?.image:block?.image
  return preparedImageResponse(image,url.searchParams.get('width'),request.method==='HEAD')
 }

 const blog=await blogResponse(request,site,env);if(blog)return styled(blog)

 if((path==='/site/visit'||path==='/site/visit/goal') && request.method==='POST') {
  if(uncounted(request))return new Response(null,{status:204})
  const body=await boundedBody(request,20000).then(bytes=>JSON.parse(new TextDecoder().decode(bytes))).catch(()=>null) as Record<string,unknown>
  if(!body||typeof body.path!=='string')return json({error:'Unknown page.'},400)
  const proof=request.headers.get('X-Pane-Render')
  const render=readRender(env.SESSION_SECRET,proof,body.path)
  if(!render&&(proof!==null||!activePages(site).some(page=>page.slug===body.path)))return json({error:'Unknown page.'},400)
  if(render?.tags===null)return new Response(null,{status:204})
  const dimensions={...visitDimensions(request,body,site.analyticsCampaigns),...render?.tags}
  if(path==='/site/visit/goal'){
   const id=body.goal
   const goals=render?.goalsByRevision && render.page.revisionId!==row.id
    ? await revisionGoals(env.DB,render.page.revisionId) : site.goals
   const allowed=typeof id==='string' && (render && !render.goalsByRevision ? render.clickGoals.includes(id)
    : goals?.some(goal=>goal.id===id&&goal.type!=='form'&&(!goal.page||goal.page===body.path)))
   if(!allowed)return json({error:'Unknown goal.'},400)
   if(await limited(env.DB,'goals',300))return new Response(null,{status:429})
   await goalStatement(env.DB,[id],body.path,dimensions).run()
  }else{
   if(await limited(env.DB,'visits',300))return new Response(null,{status:429})
   await recordVisit(env.DB,body.path,dimensions,render?.page)
  }
  return new Response(null,{status:204})
 }
 const form=typedForm(site,slug)
 if(page&&(form||page.kind==='contact'||slug==='contact')&&request.method==='POST') {
  if(!form&&Number(request.headers.get('content-length')??0)>100000)return json({error:'Message too large.'},413)
  let f:FormData
  try{f=form?await boundedForm(request):await boundedForm(request,100000)}catch{return json({error:'Submission exceeds 6 MB or has invalid form data.'},413)}
  const id=String(f.get('idempotency')??'')
  const signed=readRender(env.SESSION_SECRET,f.get('pane-render'),slug)
  const render=signed && signed.page.pageId===pageId(page) && signed.formId===(form?.id??'native:contact') ? signed : undefined
  const received=Date.now(),receivedAt=new Date(received).toISOString()
  // Only the signed render says which words this visitor saw. Without one, or
  // from a page published before it had any, the inquiry carries none.
  const agreed=(email:string)=>render?.agreed&&email?{text:render.agreed,at:receivedAt}:undefined
  const quiet=uncounted(request)||signed?.tags===null||f.get('attribution')==='opt-out'
  let name=String(f.get('name')??'').trim(),email=String(f.get('email')??'').trim(),message=String(f.get('message')??'').trim(),uploads:Upload[]=[],submission:Submission|undefined,values:Record<string,string>={}
  if(form){
   if(!/^[a-f0-9-]{36}$/.test(id))return json({error:'Invalid submission receipt.'},400)
   // Validate both the signed prompt and the visitor's posted schema against
   // the current wording. A changed offer still requires a fresh choice.
   if(render && render.consent!==f.get('consent_schema'))f.delete('consent_schema')
   const checked=await validateForm(form,f,id)
   if(Object.keys(checked.state.errors).length){
    const retry=liveRender(env.SESSION_SECRET,request,String(row.id),site,page,form,quiet,render)
    const response=await styled(await document(site.name,publicPage(site,slug,'live',false,true,env.TURNSTILE_SITE_KEY,checked.state,path+'?pane-revision='+row.id,retry.proof),'site',undefined,undefined,locale))
    const headers=new Headers(response.headers);headers.set('content-security-policy',headers.get('content-security-policy')!.replace("script-src 'self'","script-src 'self' https://challenges.cloudflare.com").replace("connect-src 'self'","connect-src 'self' https://challenges.cloudflare.com")+'; frame-src https://challenges.cloudflare.com');headers.set('x-robots-tag','noindex, nofollow');headers.set('cache-control','private, no-store')
    return new Response(response.body,{status:400,headers})
   }
   ({name,email,message,uploads}=checked);values=checked.state.values;submission=submissionRecord(form,slug,values,uploads,agreed(email));f.set('name',name);f.set('email',email);f.set('message',message)
  }
  submission??=submissionRecord(undefined,slug,{name,email,message},[],agreed(email))
  const trapped=!!String(f.get('website')??'')
  if(!trapped&&!form&&(!/^[a-f0-9-]{36}$/.test(id)||!name||name.length>120||!isAddress(email)||!message||message.length>5000))return json({error:'Enter a name, valid email and message up to 5,000 characters.'},400)
  // Pencil's immutable original receipt: retries cannot replace an earlier answer, and spend no quota.
  // A filled trap is never such a retry, whatever receipt it names.
  const over=async(sender?:string,receipt=trapped?'':id):Promise<boolean>=>env.PANE_LIVE?(await liveCall(env,'/rate',{form:slug,visitor:sender,id:receipt})).limited:contactLimited(env.DB,slug,sender,receipt)
  if(await over(await visitor(request,env.SESSION_SECRET)))return rejectForm(env,slug,'rate')
  if(trapped)return rejectForm(env,slug,'honeypot',f,submission)
  const verification=await verifyForm(env,String(f.get('cf-turnstile-response')??''),id,slug)
  if(verification!=='verified')return rejectForm(env,slug,verification,f,submission)
  if(await over())return rejectForm(env,slug,'rate',f,submission)
  const consent=marketingConsent(form,values,{inquiryId:id,receivedAt,page:slug,pageId:pageId(page),revisionId:render?.page.revisionId??String(row.id)})
  const receipt:Enquiry={id,name,email,message,submission,consent,received:receivedAt,acknowledgment:page.acknowledgment??null,notice:site.inquiryNotice===true,followUp:followUpDue(site,received),goals:[]}
  if(!quiet){
   // Older clients still supply sanitized goal dimensions. Without a signed
   // render the outcome stays unattributed, even if the client names a revision.
   let attribution:unknown={}
   try { const text=String(f.get('attribution')??''); if(text.length<=2000)attribution=JSON.parse(text||'{}') } catch {}
   receipt.dimensions={...visitDimensions(request,attribution,site.analyticsCampaigns),...render?.tags}
   receipt.outcome={page:render?.page,entry:render?.entry}
   // Defer large sets until drain so form intake stays independent of D1.
   if(render?.goalsByRevision)receipt.goalRevision=render.page.revisionId
   else {
    const goals=render?.formGoals??(site.goals??[]).filter(goal=>goal.type==='form'&&goal.page===slug).map(goal=>goal.id)
    receipt.goals=goals.map(id=>({id,page:slug}))
   }
  }
  if(env.PANE_LIVE)await liveCall(env,'/accept',{...receipt,uploads})
  else{
   await storeEnquiry(env.DB,receipt,uploads)
   await Promise.all([deliverAcknowledgment(env,id),deliverInquiryNotice(env,id)])
  }
  return new Response(null,{status:303,headers:{location:codeConfirmation(site,slug,form?.redirect)}})
 }
 if(!['GET','HEAD'].includes(request.method))return json({error:'Method not allowed.'},405)
 const banners=snapshot?snapshot.banners??[]:await activeBanners(env.DB,String(row.id))
 const announcements=banners.length ? `<div class="public-site"><aside class="public-shell public-announcements" aria-label="Announcements">${banners.map(banner=>`<p class="notice">${escape(banner.text)}</p>`).join('')}</aside></div>` : ''
 if(slug==='search') {
  const query=url.searchParams.get('q')??''
  const response=await styled(await document(`Search · ${site.name}`,announcements+siteSearch(site,query),'site',undefined,undefined,site.locale?.locale))
  return query.length > 200 ? new Response(response.body,{status:400,headers:response.headers}) : response
 }
 if(!page) {
  const missing=site.notFound && activePages(site).find(page=>page.slug===site.notFound)
  if(!missing)return notFound()
  const missingGate=await accessResponse(request,env,site,missing);if(missingGate)return missingGate
  const response=await styled(await document(site.name,announcements+publicPage(site,missing.slug,'live',request.headers.get('Sec-GPC')==='1',optedOut(request),env.TURNSTILE_SITE_KEY,undefined,path+'?pane-revision='+row.id),'site',pageEmbedOrigins(missing),optedOut(request) ? undefined : site.analytics,site.locale?.locale,optedOut(request)?'':customCodeSource(site,missing)+tags(site).map(tagSource).join(''),optedOut(request)?undefined:tagSources(site)))
  const headers=new Headers(response.headers);headers.set('x-robots-tag','noindex, nofollow')
  return new Response(request.method==='HEAD'?null:response.body,{status:404,headers})
 }
 const notice=(form||page.kind==='contact'||slug==='contact')&&url.searchParams.has('sent')?'<div class="public-site public-sent"><div class="public-shell"><p class="notice" role="status" tabindex="-1" autofocus>'+escape(form?.confirmation??'Thank you. Your message has been received.')+'</p></div></div>':''
 const embed=page.embed
 const render=selectedPage?liveRender(env.SESSION_SECRET,request,String(row.id),site,selectedPage,form,uncounted(request)):undefined
 const rendered=await styled(await document(site.name,announcements+notice+publicPage(site,slug,'live',request.headers.get('Sec-GPC')==='1',optedOut(request),env.TURNSTILE_SITE_KEY,undefined,path+'?pane-revision='+row.id,render?.proof,selectedPage?await placeCards(env,site,slug,snapshot?.eventPages):'')+promotionMarkup(site,slug),'site',pageEmbedOrigins(page),optedOut(request) ? undefined : site.analytics,locale,optedOut(request)?'':customCodeSource(site,page!)+tags(site).map(tagSource).join(''),optedOut(request)?undefined:tagSources(site)))
 const response=selectedPage&&render?await searchMetadata(request,render.links(rendered),original,{site,page:selectedPage,actor:row.actor}):rendered
 if(form||page.kind==='contact'||slug==='contact'){
  const headers=new Headers(response.headers);headers.set('vary','Cookie');headers.set('cache-control','private, no-store');const policy=headers.get('content-security-policy')!
  headers.set('content-security-policy',policy.replace("script-src 'self'","script-src 'self' https://challenges.cloudflare.com").replace("connect-src 'self'","connect-src 'self' https://challenges.cloudflare.com")+(embed||(!optedOut(request)&&(site.customCode||page.customCode))?' https://challenges.cloudflare.com':'; frame-src https://challenges.cloudflare.com'))
  return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers})
 }
 const privateHeaders=new Headers(response.headers);privateHeaders.set('cache-control','private, no-store');privateHeaders.set('vary','Cookie')
 return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers:privateHeaders})
}
