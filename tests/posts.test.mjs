import {createHash} from 'node:crypto'
import {createPortability,readArchive} from '@runeditrun/rer/modules/portability'
import {productPolicy} from '../scripts/pane-policy.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runtime,settings} from './runtime.mjs'
import {createOperatorAuth} from '../src/modules/operator-auth/index.mjs'
import {postBody} from './post-fixture.mjs'

test('authors submit two isolated blogs for exact owner approval and public semantic delivery',async()=>{
 const origin='https://pane.example.test',outbounds=[],mail=[],f=await runtime({isolatedLive:true,now:Date.parse('2026-10-15T16:00:00Z'),bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-7'},outboundService:async request=>{outbounds.push(request.url);assert.equal(new URL(request.url).origin,'https://api.sendgrid.com');mail.push(await request.json());return new Response(null,{status:202})}})
 let owner,author,other,person,admin,ownerId;const publications=[]
 const call=(path,input,cookie=owner,headers={})=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json',...headers},body:JSON.stringify(input)})
 const get=(path,cookie=owner)=>f.request(origin+path,{headers:{Cookie:cookie??''}})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=async()=>ok(await get('/api/pane'))
 const own=async(cookie=author)=>ok(await get('/api/pane/posts',cookie))
 try{
  const first=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Workshop owner'},'');assert.equal(first.status,303);owner=first.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'));site.pages.find(page=>page.slug==='services').access={mode:'members'};site.pages.find(page=>page.slug==='services').title='synthetic-pane-private-service-title';site.blogs=[{id:'news',prefix:'news',title:'News',comments:false,pageSize:2},{id:'recipes',prefix:'recipes',title:'Recipes',comments:false,pageSize:10}]
  const initial=await ok(await call('/api/pane/prepare',{site}));await ok(await call('/api/pane/publish',{revision:initial.id}));publications.push(initial.id);const nativePeople=(await state()).people;ownerId=Object.keys(nativePeople).find(id=>nativePeople[id]==='Workshop owner');assert.ok(ownerId)
  for(const [email,name] of [['synthetic-pane-author@example.test','Workshop author'],['synthetic-pane-other@example.test','Another author']]){
   const invitation=await ok(await call('/api/pane/roles/invite',{email,displayName:name,roles:['author']}))
   const text=mail.at(-1).content.find(part=>part.type==='text/plain').value
   const confirmed=await call('/auth/confirm',{token:new URL(text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(confirmed.status,303)
   if(name==='Workshop author'){author=confirmed.headers.get('set-cookie').split(';')[0];person=invitation.operatorId}else other=confirmed.headers.get('set-cookie').split(';')[0]
  }
  assert.equal((await call('/auth/invite',{email:'synthetic-pane-admin@example.test',displayName:'Workshop administrator',role:'admin'})).status,202)
  const adminText=mail.at(-1).content.find(part=>part.type==='text/plain').value,adminConfirmed=await call('/auth/confirm',{token:new URL(adminText.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(adminConfirmed.status,303);admin=adminConfirmed.headers.get('set-cookie').split(';')[0]
  const invitationCalls=outbounds.length;assert.equal(invitationCalls,3)
  const write=async(blog,index,extra={},cookie=author)=>ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog,content:{slug:'story-'+index,title:blog+' story '+index,body:'Stories from our local workshop.'},excerpt:'A useful workshop story.',categories:[index===2?'Celebration':'Workshop'],tags:[index===2?'Seasonal':'Care'],byline:index===2?'Guest bakers':'Cedar Street team',authorSlug:index===2?'guest-team':'cedar-team',...extra},cookie))
  const foreign=(await write('news',99,{},other)).posts[0]
  const created=[]
  for(const blog of ['news','recipes'])for(let index=0;index<3;index++){const saved=await write(blog,index),post=saved.posts.at(-1);created.push(post.id);assert.equal(post.author,person);assert.equal((await get('/site/'+blog+'/story-'+index,'')).status,404)}
  assert.equal((await own()).posts.length,6);assert.ok(!JSON.stringify(await own()).includes(foreign.id))
  assert.equal((await call('/api/pane/posts/save',{base:(await own()).base,id:foreign.id,content:foreign.content},author)).status,403)
  const pdf=Buffer.from('%PDF-1.4\nsynthetic-pane-care-guide\n%%EOF'),form=new FormData();form.set('base',(await state()).draft.id);form.set('file',new File([pdf],'care-guide.pdf',{type:'application/pdf'}))
  const uploaded=await f.request(origin+'/api/pane/library/upload',{method:'POST',headers:{Origin:origin,Cookie:owner},body:form});const library=await ok(uploaded),file=library.site.libraryFiles[0]
  assert.equal((await get('/site/files/'+file.id,'')).status,404);await ok(await call('/api/pane/publish',{revision:library.id}));publications.push(library.id);assert.equal((await get('/site/files/'+file.id,'')).status,404,'Publishing an unreferenced private PDF does not expose it')
  const image={src:'data:image/png;base64,'+(await readFile('public/brand/icon-192.png')).toString('base64'),width:192,height:192,decorative:false,alt:'Workshop image'}
  let posts=await own(),bodyPost=posts.posts.find(post=>post.id===created[0]),linked=posts.posts.find(post=>post.id===created[1])
  const body=postBody(image,{post:linked.id,file:file.id})
  body.sections[0].blocks.push({id:'gallery',kind:'gallery',text:'A seasonal celebration',column:1,span:12,row:7,order:0,align:'left',vertical:'start',gallery:{layout:'grid',columns:1,phoneColumns:1,gap:12,phoneGap:12,lightbox:true,items:[{asset:'synthetic-pane-cake-gallery',caption:'A seasonal celebration'}]}});body.body+='\n\nA seasonal celebration'
  await write('news',0,{id:bodyPost.id,featuredImage:image,media:[{id:'synthetic-pane-cake-gallery',name:'Seasonal cake',image}],content:{...bodyPost.content,...body}})
  const unrelated=structuredClone((await state()).draft.site);unrelated.pages[0].body='Unpublished owner page work.';await ok(await call('/api/pane/prepare',{base:(await state()).draft.id,site:unrelated}))
  // Foreign-origin edits and non-owner publication cannot change any snapshot.
  assert.equal((await get('/api/pane/posts','')).status,401)
  assert.equal((await get('/app/posts/canvas?id='+foreign.id,author)).status,403)
  const authorScreen=await (await get('/app/posts',author)).text();assert.ok(authorScreen.includes('news story 0'));assert.ok(!authorScreen.includes(foreign.id));assert.ok(!authorScreen.includes('Unpublished owner page work.'));const authorCanvas=await (await get('/app/posts/canvas?id='+bodyPost.id,author)).text();assert.ok(authorCanvas.includes('Page: Our studio'),'Authors can select an approved public page');assert.ok(!authorCanvas.includes('synthetic-pane-private-service-title'),'The author picker does not expose protected page metadata')
  const before=await state();assert.equal((await call('/api/pane/posts/submit',{base:before.draft.id,id:bodyPost.id},author,{Origin:'https://elsewhere.invalid'})).status,403)
  assert.equal((await call('/api/pane/posts/publish',{base:before.draft.id,id:bodyPost.id,review:'synthetic-pane-1'},author)).status,403)
  assert.deepEqual(await state(),before)
  for(const id of [...created.slice(1),created[0]]){
   if(id===bodyPost.id){
  const completePost=structuredClone((await own()).posts.find(post=>post.id===bodyPost.id)),missingAlt=structuredClone(completePost.content);missingAlt.sections[0].blocks.find(block=>block.image).image.alt='';missingAlt.sections[0].blocks.find(block=>block.image).image.decorative=false;missingAlt.sections[0].blocks.find(block=>block.image).text='';missingAlt.body=missingAlt.sections.flatMap(section=>section.blocks.map(block=>[block.text,block.caption,block.attribution].filter(Boolean).join('\n')).filter(Boolean)).join('\n\n')
  await write('news',0,{id:bodyPost.id,content:missingAlt});const invalidReview=await ok(await call('/api/pane/posts/submit',{base:(await own()).base,id:bodyPost.id},author)),invalidPost=invalidReview.posts.find(post=>post.id===bodyPost.id),beforeRefusal=await state(),refused=await call('/api/pane/posts/publish',{base:invalidReview.base,id:bodyPost.id,review:invalidPost.review});assert.equal(refused.status,400,'Reviewed posts without image alt text are refused');assert.match(await refused.text(),/Accessibility warning:/,'The refusal includes an accessibility warning');assert.deepEqual(await state(),beforeRefusal,'An inaccessible reviewed post cannot change any revision or approval');await write('news',0,{id:bodyPost.id,content:completePost.content})
   }
   const submitted=await ok(await call('/api/pane/posts/submit',{base:(await own()).base,id},author)),post=submitted.posts.find(post=>post.id===id)
   assert.ok(post.review);assert.equal((await call('/api/pane/posts/schedule',{approve:'yes',review:post.review,base:submitted.base,id,occurrence:'2026-10-15T09:00',timeZone:'America/Chicago'},admin)).status,403);assert.equal((await call('/api/pane/posts/publish',{base:submitted.base,id,review:post.review},admin)).status,403);assert.equal((await call('/api/pane/posts/publish',{base:'synthetic-pane-stale',id,review:post.review})).status,409);assert.equal((await call('/api/pane/posts/publish',{base:submitted.base,id,review:'synthetic-pane-wrong'},owner)).status,400)
   const prior=(await state()).live,source=structuredClone((await state()).draft),published=await ok(await call('/api/pane/posts/publish',{base:submitted.base,id,review:post.review}));publications.push(published.id);assert.equal(published.actor,ownerId,'A reviewed post records the exact approving native owner');assert.equal((await state()).approvals.find(approval=>approval.revision===published.id).actor,ownerId,'The persisted approval belongs to that same owner')
   assert.deepEqual(published.site.pages,initial.site.pages,'A post approval never publishes unrelated owner page work');for(const previous of prior.site.blogPosts??[])if(previous.id!==id)assert.deepEqual(published.site.blogPosts.find(item=>item.id===previous.id),previous,'Other approved posts stay exact')
   assert.equal(published.site.blogPosts.at(-1).id,id);assert.equal(published.site.blogPosts.at(-1).author,undefined)
   assert.equal((await own()).posts.length,6);assert.deepEqual((await state()).revisions.find(row=>row.id===source.id),source)
  }
  for(const blog of ['news','recipes']){
   const index=await get('/site/'+blog,'');assert.equal(index.status,200);const html=await index.text();assert.ok(html.includes(blog+' story'));assert.ok(!html.includes((blog==='news'?'recipes':'news')+' story'))
   const feed=await get('/site/'+blog+'/feed.xml','');assert.equal(feed.status,200);const xml=await feed.text();assert.equal((xml.match(/<item>/g)??[]).length,3);assert.ok(!xml.includes((blog==='news'?'recipes':'news')+' story'));assert.ok(!xml.includes(foreign.id))
   for(const path of ['/category/Workshop','/tag/Care','/author/cedar-team']){const response=await get('/site/'+blog+path,'');assert.equal(response.status,200);const filtered=await response.text();assert.deepEqual([...filtered.matchAll(/<article><h2><a[^>]*>([^<]+)<\/a><\/h2>/g)].map(match=>match[1]).sort(),[blog+' story 0',blog+' story 1'],'Taxonomy and author routes return exactly their matching blog posts')}
   assert.equal((await get('/site/'+blog+'/archive/2026-10','')).status,200)
   for(let index=0;index<3;index++)assert.equal((await get('/site/'+blog+'/story-'+index,'')).status,200)
  }
  assert.match(await (await get('/site/news?page=2','')).text(),/news story/)
  const html=await (await get('/site/news/story-0','')).text()
  for(const pattern of [/<h2[^>]*>Decorating celebration cakes<\/h2>/,/<h3[^>]*>Prepare the layers<\/h3>/,/<ul><li>Vanilla sponge<ul><li>Lemon curd<\/li><\/ul><\/li><\/ul>/,/<strong>Fold gently<\/strong>/,/<em>cool first<\/em>/,/<figcaption>Lemon cake with flowers<\/figcaption>/,/<figcaption>Chocolate cake for a celebration<\/figcaption>/,/<blockquote[^>]*>A celebration starts with something made with care\./,/Riverbend baking team/,/data-embed/,/<a\b[^>]*href="\/site\/about"[^>]*>Meet the bakers<\/a>/,/href="\/site\/news\/story-1"/,new RegExp('href="/site/files/'+file.id+'"'),/href="tel:\+13125550123"/])assert.match(html,pattern)
  assert.ok(html.includes('property="og:image"'));assert.equal((await get('/site/news/story-0?featured=1','')).status,200);assert.equal((await get('/site/news/story-0?featured=1&width=not-a-width','')).status,404);const featuredHead=await f.request(origin+'/site/news/story-0?featured=1',{method:'HEAD'});assert.equal(featuredHead.status,200);assert.equal((await featuredHead.arrayBuffer()).byteLength,0)
  assert.doesNotMatch(html,/<iframe/);assert.ok(!html.includes('synthetic-pane-author@example.test'));assert.ok(!html.includes('Another author'))
  assert.match(html,/data-gallery/);const liveGallery=(await state()).live.site.blogPosts.find(item=>item.id===bodyPost.id).content.sections[0].blocks.find(block=>block.gallery).gallery.items[0].asset;assert.notEqual(liveGallery,'synthetic-pane-cake-gallery');assert.equal((await get('/site/news/story-0?pane-image=gallery:'+liveGallery+'&width=0','')).status,200);assert.equal((await own()).posts.find(item=>item.id===bodyPost.id).media[0].id,'synthetic-pane-cake-gallery')
  const served=await get('/site/files/'+file.id,'');assert.equal(served.status,200);assert.match(served.headers.get('content-disposition'),/^attachment/);assert.deepEqual(Buffer.from(await served.arrayBuffer()),pdf)
  const feed=await (await get('/site/news/feed.xml','')).text();assert.ok(feed.includes('&lt;h2'));assert.ok(feed.includes(origin+'/site/news/story-1'));assert.ok(feed.includes(origin+'/site/files/'+file.id));assert.ok(!feed.includes('href=&quot;/site'))
  linked=(await own()).posts.find(post=>post.id===linked.id)
  await write('news',1,{id:linked.id,content:{...linked.content,slug:'renamed-story'}})
  const submitted=await ok(await call('/api/pane/posts/submit',{base:(await own()).base,id:linked.id},author)),review=submitted.posts.find(post=>post.id===linked.id).review
  const renamed=await ok(await call('/api/pane/posts/publish',{base:submitted.base,id:linked.id,review}));publications.push(renamed.id)
  assert.match(await (await get('/site/news/story-0','')).text(),/href="\/site\/news\/renamed-story"/);assert.equal((await get('/site/news/renamed-story','')).status,200)
  assert.deepEqual(outbounds.slice(invitationCalls),[],'Writing, submission and explicit publication perform no outbound action')
  const audit=await ok(await get('/api/pane/activity'));const approvals=audit.filter(event=>event.action==='publish');assert.deepEqual(approvals.map(event=>event.subject).sort(),publications.map(id=>'revision:'+id).sort(),'Every explicit publication has one transactional activity entry');for(const event of approvals){assert.equal(event.actor,'Workshop owner');assert.ok(Number.isFinite(Date.parse(event.created_at)));assert.deepEqual(Object.keys(event).sort(),['sequence','action','subject','created_at','actor','agent','details'].sort());assert.equal(event.details,null)}for(const privateValue of [body.body,'Unpublished owner page work.','synthetic-pane-author@example.test'])assert.ok(!JSON.stringify(audit).includes(privateValue),'Activity retains only change metadata')
 }finally{await f.mf.dispose()}
})

test('trash and single-item history restore preserve unrelated published edits and expire availability',async()=>{
 let clock=Date.parse('2026-10-15T16:00:00Z'),owner,author,other,editor,reporter
 const origin='https://pane.example.test',mail=[],outbounds=[],f=await runtime({isolatedLive:true,now:()=>clock,bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-8'},outboundService:async request=>{outbounds.push(request.url);assert.equal(new URL(request.url).origin,'https://api.sendgrid.com');mail.push(await request.json());return new Response(null,{status:202})}})
 const call=(path,input,cookie=owner)=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(input)})
 const get=(path,cookie=owner)=>f.request(origin+path,{headers:{Cookie:cookie??''}})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=()=>get('/api/pane').then(ok),own=()=>get('/api/pane/posts',author).then(ok)
 const confirm=async()=>{const text=mail.at(-1).content.find(part=>part.type==='text/plain').value,response=await call('/auth/confirm',{token:new URL(text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(response.status,303);return response.headers.get('set-cookie').split(';')[0]}
 try{
  const signed=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Workshop owner'},'');assert.equal(signed.status,303);owner=signed.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  for(const [name,email,roles] of [['Workshop author','synthetic-pane-author@example.test',['author']],['Other author','synthetic-pane-other@example.test',['author']],['Page editor','synthetic-pane-editor@example.test',['editor']],['Reporter','synthetic-pane-reporter@example.test',['reporting']]]){
   await ok(await call('/api/pane/roles/invite',{displayName:name,email,roles}));const cookie=await confirm();if(name==='Workshop author')author=cookie;else if(name==='Other author')other=cookie;else if(name==='Page editor')editor=cookie;else reporter=cookie
  }
  const invitationCalls=outbounds.length,site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
  for(const page of site.pages)page.id=page.slug
  site.pages.push({id:'old-offer',slug:'old-offer',title:'Winter offer',body:'A retired winter workshop offer.'})
  site.blogs=[{id:'news',title:'News',prefix:'news',comments:false,pageSize:10}]
  site.navigation={main:[{label:'Home',page:'home'},{label:'Explore',children:[{label:'Our studio',page:'about'},{label:'Services',page:'services'}]},{label:'Hours',page:'hours'},{label:'Contact',page:'contact'}],footer:[{label:'Workshop story',url:origin+'/site/news/story'}],details:'',headerSocials:false,footerSocials:false}
  const initial=await ok(await call('/api/pane/prepare',{site}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  const write=async(cookie,slug,body)=>ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog:'news',byline:'Workshop team',authorSlug:'workshop-team',content:{slug,title:slug==='story'?'Workshop story':'Private other story',body}},cookie))
  const post=(await write(author,'story','Our original published workshop article.')).posts[0],foreign=(await write(other,'other-story','Private other author content.')).posts[0]
  const submitted=await ok(await call('/api/pane/posts/submit',{base:(await own()).base,id:post.id},author)),review=submitted.posts.find(item=>item.id===post.id).review
  await ok(await call('/api/pane/posts/publish',{base:submitted.base,id:post.id,review}))
  assert.equal((await get('/site/news/story','')).status,200)
  const snapshots=structuredClone((await state()).revisions)
  assert.equal((await get('/api/pane/content/history?kind=post&id='+post.id,'')).status,401)
  assert.equal((await get('/api/pane/content/history?kind=post&id='+post.id,editor)).status,403)
  assert.equal((await get('/api/pane/content/history?kind=post&id='+foreign.id,author)).status,403)
  assert.equal((await get('/api/pane/content/trash?kind=page',reporter)).status,403)
  for(const target of [{kind:'page',id:'old-offer'},{kind:'page',id:'about'}])await ok(await call('/api/pane/content/delete',{...target,base:(await state()).draft.id},editor))
  const beforePost=await state();assert.equal((await call('/api/pane/content/delete',{kind:'post',id:foreign.id,base:beforePost.draft.id},author)).status,403);assert.deepEqual(await state(),beforePost)
  await ok(await call('/api/pane/content/delete',{kind:'post',id:post.id,base:(await own()).base},author))
  let draft=(await state()).draft
  assert.deepEqual(draft.site.redirectOffers.filter(offer=>offer.reason==='deleted').map(offer=>offer.from).sort(),['/site/about','/site/news/story','/site/old-offer'])
  const edited=structuredClone(draft.site),changes={services:'Updated service choices.',hours:'Updated workshop hours.',contact:'Updated contact instructions.'}
  for(const [slug,body] of Object.entries(changes))edited.pages.find(page=>page.slug===slug).body=body
  edited.redirects=[{status:301,from:'/site/about',to:'/site/services'},{status:301,from:'/site/news/story',to:'/site/news'},{status:301,from:'/site/old-offer',to:'/site'}]
  draft=await ok(await call('/api/pane/prepare',{base:draft.id,site:edited}));await ok(await call('/api/pane/publish',{revision:draft.id}))
  const removed=await get('/site/news/story','');assert.equal(removed.status,301);assert.equal(removed.headers.get('location'),'/site/news')
  const trash=await ok(await get('/api/pane/content/trash?kind=post',author));assert.deepEqual(trash.rows.map(row=>row.id),[post.id]);assert.equal(trash.rows[0].actor,'Workshop author');assert.equal(trash.rows[0].deleted_at,new Date(clock).toISOString())
  assert.ok(!JSON.stringify(trash).includes(foreign.id));assert.ok(!JSON.stringify(trash).includes('Private other author content.'))
  assert.equal((await call('/api/pane/content/restore',{kind:'post',id:post.id,base:beforePost.draft.id},author)).status,409)
  await ok(await call('/api/pane/content/restore',{kind:'post',id:post.id,base:trash.base},author))
  const restored=(await own()).posts.find(item=>item.id===post.id);assert.equal(restored.content.body,post.content.body);assert.equal(restored.author,post.author);assert.equal(restored.state,'draft');assert.equal(restored.review,undefined)
  assert.equal((await get('/site/news/story','')).status,301,'Restoring a draft never publishes it')
  const resubmitted=await ok(await call('/api/pane/posts/submit',{base:(await own()).base,id:post.id},author)),approved=await ok(await call('/api/pane/posts/publish',{base:resubmitted.base,id:post.id,review:resubmitted.posts.find(item=>item.id===post.id).review}))
  assert.equal((await get('/site/news/story','')).status,200,'The restored post returns at its original URL after owner approval')
  assert.ok(!approved.site.redirects.some(redirect=>redirect.from==='/site/news/story'));assert.ok(approved.site.redirects.some(redirect=>redirect.from==='/site/about'&&redirect.to==='/site/services'))
  for(const [slug,body] of Object.entries(changes))assert.equal(approved.site.pages.find(page=>page.slug===slug).body,body,'Post restoration preserves every later page edit')
  assert.deepEqual(approved.site.navigation.footer,site.navigation.footer,'The restored post keeps its original menu place')
  await ok(await call('/api/pane/content/restore',{kind:'page',id:'about',base:(await state()).draft.id},editor));const pageTrashDraft=(await state()).draft,pageRestoreReview=await ok(await call('/api/pane/page-request-review',{base:pageTrashDraft.id,page:'about'},editor));await ok(await call('/api/pane/page-publish',{base:pageTrashDraft.id,page:'about',request:pageRestoreReview.id}));const restoredPage=(await state()).live;assert.equal((await get('/site/about','')).status,200);assert.deepEqual(restoredPage.site.navigation.main,site.navigation.main,'Page trash restore keeps its original nested menu position');assert.ok(!restoredPage.site.redirects.some(redirect=>redirect.from==='/site/about'))
  const history=await ok(await get('/api/pane/content/history?kind=page&id=services',editor)),previous=history.rows.find(row=>row.body===site.pages.find(page=>page.slug==='services').body)
  assert.ok(previous);assert.equal(previous.state,'published')
  const beforeHistory=structuredClone((await state()).draft)
  await ok(await call('/api/pane/content/restore',{kind:'page',id:'services',base:history.base,revision:previous.revision},editor))
  const pageDraft=(await state()).draft
  assert.equal(pageDraft.site.pages.find(page=>page.id==='services').body,site.pages.find(page=>page.slug==='services').body)
  for(const page of beforeHistory.site.pages.filter(page=>page.id!=='services'))assert.deepEqual(pageDraft.site.pages.find(item=>item.id===page.id),page,'Single-page history leaves every other page exact')
  assert.deepEqual(pageDraft.site.posts,beforeHistory.site.posts);assert.deepEqual(pageDraft.site.blogPosts,beforeHistory.site.blogPosts)
  const request=await ok(await call('/api/pane/page-request-review',{base:pageDraft.id,page:'services'},editor)),published=await ok(await call('/api/pane/page-publish',{base:pageDraft.id,page:'services',request:request.id}))
  assert.equal(published.site.pages.find(page=>page.id==='services').body,site.pages.find(page=>page.id==='services').body)
  for(const [slug,body] of Object.entries(changes).filter(([slug])=>slug!=='services'))assert.equal(published.site.pages.find(page=>page.slug===slug).body,body)
  assert.equal((await get('/site/news/story','')).status,200)
  const serviceHtml=await (await get('/site/services','')).text();assert.ok(serviceHtml.includes('Furniture repairs'));assert.ok(!serviceHtml.includes(changes.services),'Only the selected historical service body goes live');for(const slug of ['hours','contact'])assert.ok((await (await get('/site/'+slug,'')).text()).includes(changes[slug]))
  const activity=await ok(await get('/api/pane/activity')),restores=activity.filter(event=>['content.restore','content.restore-version'].includes(event.action))
  assert.deepEqual(restores.map(event=>[event.action,event.subject,event.actor,event.created_at]),[['content.restore','post:'+post.id,'Workshop author',new Date(clock).toISOString()],['content.restore','page:about','Page editor',new Date(clock).toISOString()],['content.restore-version','page:services','Page editor',new Date(clock).toISOString()]],'Every restore records its exact native actor and server time')
  for(const event of restores){const details=JSON.parse(event.details);assert.deepEqual(Object.keys(details).sort(),(event.action==='content.restore'?['kind','id','sourceRevision','sourceDeletion']:['kind','id','sourceRevision']).sort());assert.ok(!JSON.stringify(details).includes('article'))}
  for(const snapshot of snapshots)assert.deepEqual((await state()).revisions.find(row=>row.id===snapshot.id),snapshot,'Selective restores never mutate earlier snapshots or hashes')
  assert.deepEqual(outbounds.slice(invitationCalls),[],'Content deletion and restoration send no outbound request')
  clock+=31*86400000
  assert.equal((await call('/auth/magic-link',{email:settings.OWNER_EMAIL,returnTo:'/app'},'')).status,202);owner=await confirm()
  assert.deepEqual((await ok(await get('/api/pane/content/trash?kind=page'))).rows,[],'Items deleted 31 days ago disappear from the trash')
  assert.equal((await call('/api/pane/content/restore',{kind:'page',id:'old-offer',base:(await state()).draft.id})).status,400,'Expired trash cannot be restored through a guessed identifier')
 }finally{await f.mf.dispose()}
})

test('typed service collections validate thirty items and publish rich descriptions with selective item restoration',async()=>{
 const {serviceFields,serviceItem}=await import('./collection-fixture.mjs')
 let clock=Date.parse('2026-10-15T16:00:00Z'),owner,admin,editor,reporter
 const mail=[],outbounds=[],collectionWrites=[]
 const origin='https://pane.example.test',f=await runtime({isolatedLive:true,now:()=>clock,observeOutbound:request=>outbounds.push(request.url),bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-9'},outboundService:async request=>{assert.equal(new URL(request.url).origin,'https://api.sendgrid.com');mail.push(await request.json());return new Response(null,{status:202})}})
 const call=(path,input,cookie=owner)=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(input)})
 const get=(path,cookie=owner)=>f.request(origin+path,{headers:{Cookie:cookie??''}})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=()=>get('/api/pane').then(ok)
 const save=async(path,input)=>{const result=await ok(await call('/api/pane/collections'+path,{base:(await state()).draft.id,...input}));collectionWrites.push({id:result.id,action:path==='/items/publish'?'publish':'edit'});return result}
 try{
  const signed=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Collection owner'},'');assert.equal(signed.status,303);owner=signed.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const starterSite=JSON.parse(await readFile('fixtures/static-site.json','utf8'));starterSite.navigation={main:[{label:'Home',page:'home'},{label:'Our studio',page:'about'}],footer:[{label:'Contact',url:'/site/contact'},{label:'Chair restoration',url:'/site/service-directory/service-1'},{label:'Our studio',url:'/site/about'}],details:'',headerSocials:false,footerSocials:false};starterSite.blogs=[{id:'news',title:'News',prefix:'news',comments:false,pageSize:10}]
  const initial=await ok(await call('/api/pane/prepare',{site:starterSite}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  assert.equal((await call('/auth/invite',{email:'synthetic-pane-admin@example.test',displayName:'Collection administrator',role:'admin'})).status,202)
  const message=mail.at(-1).content.find(part=>part.type==='text/plain').value,confirmed=await call('/auth/confirm',{token:new URL(message.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(confirmed.status,303);admin=confirmed.headers.get('set-cookie').split(';')[0]
  await ok(await call('/api/pane/roles/invite',{email:'synthetic-pane-editor@example.test',displayName:'Collection editor',roles:['editor']}))
  const editorMessage=mail.at(-1).content.find(part=>part.type==='text/plain').value,editorConfirmed=await call('/auth/confirm',{token:new URL(editorMessage.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(editorConfirmed.status,303);editor=editorConfirmed.headers.get('set-cookie').split(';')[0]
  const invited=await ok(await call('/api/pane/roles/invite',{email:'synthetic-pane-reporter@example.test',displayName:'Collection reporter',roles:['reporting']}))
  const reportMessage=mail.at(-1).content.find(part=>part.type==='text/plain').value,reportConfirmed=await call('/auth/confirm',{token:new URL(reportMessage.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(reportConfirmed.status,303);reporter=reportConfirmed.headers.get('set-cookie').split(';')[0]
  const people=(await state()).people,ownerId=Object.keys(people).find(id=>people[id]==='Collection owner');assert.ok(ownerId)
  const starters=await save('/starters',{});assert.deepEqual(starters.site.collections.map(collection=>collection.title).sort(),['Projects','Services','Team'])
  await ok(await call('/api/pane/prepare',{base:starters.id,site:initial.site}))
  await save('/schema',{id:'team',title:'Team',prefix:'team',fields:[{id:'name',label:'Name',type:'text',required:true}]})
  await save('/items/save',{collection:'team',id:'june',slug:'june',title:'June Ellis',values:{name:'June Ellis'}})
  await save('/schema',{id:'services',title:'Services',prefix:'service-directory',fields:serviceFields})
  for(let index=1;index<=30;index++)await save('/items/save',{collection:'services',...serviceItem(index)})
  const linkedDraft=await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog:'news',byline:'Workshop team',authorSlug:'workshop-team',content:{slug:'bakery-story',title:'Our bakery story',body:'A story about careful local work.'}})),linked=linkedDraft.posts.at(-1)
  const linkedReview=await ok(await call('/api/pane/posts/submit',{base:linkedDraft.base,id:linked.id}));await ok(await call('/api/pane/posts/publish',{base:linkedReview.base,id:linked.id,review:linkedReview.posts.find(post=>post.id===linked.id).review}))
  await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog:'news',content:{slug:'owner-private',title:'synthetic-pane-private-owner-post',body:'A private owner post outside the collection editor grant.'}}))
  const editorDraft=await ok(await call('/api/pane/collections/items/save',{base:(await state()).draft.id,collection:'services',...serviceItem(30),title:'Editor saved furniture care'},editor));assert.equal(editorDraft.site.collections.find(collection=>collection.id==='services').items.find(item=>item.id==='service-30').title,'Editor saved furniture care');assert.equal(editorDraft.site.posts,undefined,'Collection responses exclude private posts outside the editor grant');assert.ok(!JSON.stringify(editorDraft).includes('synthetic-pane-private-owner-post'))
  const staleEditorBase=editorDraft.id
  await save('/items/save',{collection:'services',...serviceItem(29),title:'Latest owner furniture care'})
  const editorView=(await ok(await get('/api/pane',editor))).draft
  for(const path of ['/api/pane/collections/items/save','/app/collections/items/save']){
   const conflict=await call(path,{base:staleEditorBase,collection:'services',...serviceItem(30),title:'Retained editor furniture care'},editor)
   assert.equal(conflict.status,409,'A stale collection edit offers the latest permitted draft')
   const body=await conflict.json();assert.deepEqual(body.latest,editorView,'Collection conflicts expose exactly the normal role-filtered draft');assert.equal(body.latest.site.posts,undefined);assert.ok(!JSON.stringify(body).includes('synthetic-pane-private-owner-post'),'Conflict bodies never disclose private owner posts')
  }
  assert.equal((await call('/api/pane/collections/items/publish',{base:editorDraft.id,collection:'services',id:'service-30'},editor)).status,403)
  const list=await ok(await get('/api/pane/collections')),services=list.collections.find(collection=>collection.id==='services');assert.equal(services.items.length,30,'All thirty service items remain available');assert.deepEqual(services.items.map(item=>item.id).sort(),Array.from({length:30},(_,index)=>'service-'+(index+1)).sort(),'The entire service inventory is retained');assert.deepEqual(services.fields.map(field=>[field.id,field.type,field.required??false]),[['name','text',true],['description','richText',true],['price','price',true],['duration','number',false],['available','date',false],['details','link',false],['team','reference',true],['category','option',false],['image','image',false],['notes','text',false]],'Ten independently specified typed fields retain their required rules');assert.equal(services.fields.find(field=>field.id==='team').reference,'team');assert.equal(services.fields.find(field=>field.id==='name').help,'A short human name.','Owner field help survives the native schema round trip')
  assert.equal((await get('/api/pane/collections','')).status,401)
  for(const change of [{price:'125.50'},{description:{body:''}},{team:'missing'},{available:'2026-02-30'},{name:42},{duration:'two'},{details:'javascript:alert(1)'},{category:'Unknown'},{image:'not an image'}]){
   const values={...serviceItem(1).values,...change}
   const before=await state();assert.equal((await call('/api/pane/collections/items/save',{base:before.draft.id,collection:'services',...serviceItem(1),values})).status,400,'Typed and required collection values are refused');assert.deepEqual(await state(),before,'Validation leaves the draft untouched')
  }
  const pdf=Buffer.from('%PDF-1.4\nsynthetic-pane-service-guide\n%%EOF'),form=new FormData();form.set('base',(await state()).draft.id);form.set('file',new File([pdf],'care-guide.pdf',{type:'application/pdf'}))
  const uploaded=await ok(await f.request(origin+'/api/pane/library/upload',{method:'POST',headers:{Origin:origin,Cookie:owner},body:form})),file=uploaded.site.libraryFiles[0]
  const image={src:'data:image/png;base64,'+(await readFile('public/brand/icon-192.png')).toString('base64'),width:192,height:192,decorative:false,alt:'Furniture care at the workshop'}
  const body=postBody(image,{post:linked.id,file:file.id})
  const actions=[['/schema',{id:'services',title:'Services',prefix:'service-directory',fields:serviceFields}],['/template',{collection:'services',template:{fields:['description','price']}}],['/items/save',{collection:'services',...serviceItem(1)}],['/body',{collection:'services',item:'service-1',field:'description',sections:body.sections}],['/starters',{}],['/items/publish',{collection:'services',id:'service-1'}]]
  const beforeDenied=await state()
  for(const prefix of ['/api/pane/collections','/app/collections'])for(const [action,input] of actions){
   const path=prefix+action,payload={base:beforeDenied.draft.id,...input}
   assert.equal((await call(path,payload,'')).status,prefix.startsWith('/api/')?401:303,path+' requires native sign-in')
   assert.equal((await call(path,payload,reporter)).status,403,path+' refuses a non-collection role')
   for(const Origin of ['https://elsewhere.invalid','null',undefined]){
    const headers={Cookie:owner,'Content-Type':'application/json',...(Origin===undefined?{}:{Origin})}
    assert.equal((await f.request(origin+path,{method:'POST',headers,body:JSON.stringify(payload)})).status,403,path+' requires the canonical origin')
   }
  }
  await ok(await call('/api/pane/roles/set',{operatorId:invited.operatorId,roles:['editor']}));assert.equal((await get('/api/pane/collections',reporter)).status,200)
  await ok(await call('/api/pane/roles/set',{operatorId:invited.operatorId,roles:[]}));for(const [action,input] of actions)assert.equal((await call('/api/pane/collections'+action,{base:beforeDenied.draft.id,...input},reporter)).status,403,'Revoking the collection grant takes effect on the next mutation')
  const afterDenied=await state();assert.deepEqual(afterDenied.revisions,beforeDenied.revisions);assert.deepEqual(afterDenied.approvals,beforeDenied.approvals);assert.equal(afterDenied.live.id,beforeDenied.live.id,'Rejected collection mutations leave publication unchanged')
  await save('/items/save',{collection:'services',...serviceItem(1),title:'Chair restoration',values:{...serviceItem(1).values,description:body,image}})
  assert.equal((await get('/site/service-directory/service-1','')).status,404)
  const beforeAdmin=await state();assert.equal((await call('/api/pane/collections/items/publish',{base:beforeAdmin.draft.id,collection:'services',id:'service-1'},admin)).status,403);assert.deepEqual(await state(),beforeAdmin,'An administrator cannot approve publication')
  const source=structuredClone((await state()).draft),preview='/preview/'+source.id+'/service-directory/service-1';assert.equal((await get(preview,'')).status,303,'Unpublished item previews require native sign-in');const adminPreview=await get(preview,admin);assert.equal(adminPreview.status,200);assert.match(await adminPreview.text(),/Draft preview/,'An administrator sees the unpublished item with its draft banner');assert.equal((await get('/site/service-directory/service-1','')).status,404,'Private preview never publishes an item');await ok(await call('/api/pane/publish',{revision:source.id}))
  const undescribed=structuredClone(body);const undescribedImage=undescribed.sections[0].blocks.find(block=>block.image);undescribedImage.image.alt='';undescribedImage.image.decorative=false;undescribedImage.text='';undescribed.body=undescribed.sections[0].blocks.map(block=>[block.text,block.caption,block.attribution].filter(Boolean).join('\n')).join('\n\n')
  await save('/items/save',{collection:'services',...serviceItem(1),title:'Chair restoration',values:{...serviceItem(1).values,description:undescribed,image}})
  const beforeAlt=await state(),refusedAlt=await call('/api/pane/collections/items/publish',{base:beforeAlt.draft.id,collection:'services',id:'service-1'});assert.equal(refusedAlt.status,400,'Selected collection publication refuses an undescribed inline image');assert.match(await refusedAlt.text(),/Accessibility warning:/,'The owner sees the missing-alt warning');assert.deepEqual(await state(),beforeAlt,'Missing-alt refusal preserves all revisions and approvals')
  await save('/items/save',{collection:'services',...serviceItem(1),title:'Chair restoration',values:{...serviceItem(1).values,description:body,image}})
  const html=await (await get('/site/service-directory/service-1','')).text()
  for(const pattern of [/<h2[^>]*>Decorating celebration cakes<\/h2>/,/<ul><li>Vanilla sponge/,/<strong>Fold gently<\/strong>/,/<figcaption>Lemon cake with flowers<\/figcaption>/,/href="\/site\/about"/,new RegExp('href="/site/files/'+file.id+'"'),/href="tel:\+13125550123"/,/USD\s*125\.50/,/href="\/site\/team\/june"/,/<h3[^>]*>Prepare the layers<\/h3>/,/<ul><li>Vanilla sponge<ul><li>Lemon curd<\/li><\/ul><\/li><\/ul>/,/<em>cool first<\/em>/,/<blockquote[^>]*>A celebration starts with something made with care\./,/Riverbend baking team/,/data-embed/,/https:\/\/www.youtube-nocookie.com\/embed\/syntheticPane1/,/href="\/site\/news\/bakery-story"/])assert.match(html,pattern,'The published item preserves the shared semantic description')
  for(const [alt,caption] of [['A lemon celebration cake ready for a birthday','Lemon cake with flowers'],['A chocolate celebration cake with piped decoration','Chocolate cake for a celebration']])assert.match(html,new RegExp('<figure\\b[^>]*>(?:(?!</figure>)[\\s\\S])*<img\\b[^>]*alt="'+alt+'"(?:(?!</figure>)[\\s\\S])*<figcaption>'+caption+'</figcaption>'),'Each published inline image retains its own alt text and caption')
  assert.doesNotMatch(html,/<iframe/,'The video remains behind the consent door')
  await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,id:linked.id,blog:'news',content:{...linked.content,slug:'renamed-bakery-story'}}));const renamedReview=await ok(await call('/api/pane/posts/submit',{base:(await state()).draft.id,id:linked.id}));await ok(await call('/api/pane/posts/publish',{base:renamedReview.base,id:linked.id,review:renamedReview.posts.find(post=>post.id===linked.id).review}))
  assert.match(await (await get('/site/service-directory/service-1','')).text(),/href="\/site\/news\/renamed-bakery-story"/,'Collection body references follow a renamed published post');assert.equal((await get('/site/news/renamed-bakery-story','')).status,200,'The renamed destination is served directly')
  assert.equal((await get('/site/files/'+file.id,'')).status,200);assert.deepEqual((await state()).revisions.find(row=>row.id===source.id),source)
  const original=structuredClone((await state()).draft),target={kind:'item',collection:'services',id:'service-1'}
  await ok(await call('/api/pane/content/delete',{...target,base:(await state()).draft.id}))
  const deleted=structuredClone((await state()).draft);assert.deepEqual(deleted.site.navigation.footer.map(item=>item.label),['Contact','Our studio'],'Deleting the item removes only its actual menu link');deleted.site.redirects=[{status:301,from:'/site/service-directory/service-1',to:'/site/service-directory'},{status:301,from:'/site/old-care',to:'/site/about'}];const deletionApproval=await ok(await call('/api/pane/prepare',{base:deleted.id,site:deleted.site}));await ok(await call('/api/pane/publish',{revision:deletionApproval.id}));assert.equal((await get('/site/service-directory/service-1','')).status,301)
  await save('/items/save',{collection:'services',...serviceItem(2),title:'Unrelated current repair'})
  const trash=await ok(await get('/api/pane/content/trash?kind=item&collection=services'));assert.equal(trash.rows[0].id,'service-1')
  await ok(await call('/api/pane/content/restore',{...target,base:trash.base},editor));assert.equal((await get('/site/service-directory/service-1','')).status,301,'Restoring an item draft does not publish it')
  const restored=(await state()).draft.site.collections.find(collection=>collection.id==='services');assert.equal(restored.items.find(item=>item.id==='service-1').title,'Chair restoration');assert.equal(restored.items.find(item=>item.id==='service-2').title,'Unrelated current repair')
  await save('/items/save',{collection:'services',...serviceItem(1),title:'New description edition'})
  const history=await ok(await get('/api/pane/content/history?kind=item&collection=services&id=service-1'));const previousItem=history.rows.find(row=>row.title==='Chair restoration'&&row.state==='published');assert.ok(previousItem,'Published item content remains in single-item history')
  await ok(await call('/api/pane/content/restore',{...target,base:history.base,revision:previousItem.revision}))
  const approved=await save('/items/publish',{collection:'services',id:'service-1'});assert.equal(approved.site.collections.find(collection=>collection.id==='services').items.find(item=>item.id==='service-1').title,'Chair restoration');assert.equal(approved.site.collections.find(collection=>collection.id==='services').items.find(item=>item.id==='service-2').title,'Furniture care 2','Approving one item leaves unrelated draft work private')
  assert.equal(approved.actor,ownerId,'Selected item approval records the exact native owner');assert.equal((await state()).approvals.find(row=>row.revision===approved.id).actor,ownerId,'The persisted item approval names the selected revision and owner')
  assert.equal((await get('/site/service-directory/service-1','')).status,200,'Owner approval restores the original item URL');assert.deepEqual(approved.site.navigation.footer,starterSite.navigation.footer,'Item restoration retains the original menu place');assert.ok(!approved.site.redirects.some(row=>row.from==='/site/service-directory/service-1'));assert.ok(approved.site.redirects.some(row=>row.from==='/site/old-care'&&row.to==='/site/about'));assert.deepEqual((await state()).revisions.find(row=>row.id===original.id),original,'Item restoration leaves the original source snapshot and hash exact')
  assert.equal(outbounds.length,3,'Collection editing and publication send no outbound request')
  const activity=await ok(await get('/api/pane/activity')),restores=activity.filter(event=>['content.restore','content.restore-version'].includes(event.action));assert.deepEqual(restores.map(event=>[event.action,event.subject,event.actor,event.created_at]),[['content.restore','item:services:service-1','Collection editor',new Date(clock).toISOString()],['content.restore-version','item:services:service-1','Collection owner',new Date(clock).toISOString()]],'Item restores record the exact native actor and server time');for(const event of restores)assert.deepEqual(Object.keys(JSON.parse(event.details)).sort(),(event.action==='content.restore'?['kind','id','collection','sourceRevision','sourceDeletion']:['kind','id','collection','sourceRevision']).sort())
  for(const write of collectionWrites){const rows=activity.filter(event=>event.action===write.action&&event.subject==='revision:'+write.id);assert.equal(rows.length,1,'Every successful collection write has one transactional activity event');assert.equal(rows[0].actor,'Collection owner');assert.ok(Number.isFinite(Date.parse(rows[0].created_at)))}
  assert.equal(activity.find(event=>event.action==='edit'&&event.subject==='revision:'+editorDraft.id).actor,'Collection editor','Collection edits retain the native editor attribution')
  const itemApproval=activity.filter(event=>event.action==='collection.item.publish'&&event.subject==='item:services:service-1');assert.equal(itemApproval.length,1);assert.equal(itemApproval[0].actor,'Collection owner');assert.deepEqual(JSON.parse(itemApproval[0].details),{kind:'item',collection:'services',id:'service-1',revision:approved.id},'Selected-item publication records only its exact decision metadata')
  for(const privateValue of ['Fold gently','synthetic-pane-private-owner-post','synthetic-pane-editor@example.test'])assert.ok(!JSON.stringify(activity).includes(privateValue),'Collection activity excludes content and private addresses')
  await ok(await call('/api/pane/content/delete',{kind:'item',collection:'services',id:'service-29',base:(await state()).draft.id}))
  clock+=31*86400000;assert.equal((await call('/auth/magic-link',{email:settings.OWNER_EMAIL,returnTo:'/app'},'')).status,202)
  const refreshMessage=mail.at(-1).content.find(part=>part.type==='text/plain').value,refresh=await call('/auth/confirm',{token:new URL(refreshMessage.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(refresh.status,303);owner=refresh.headers.get('set-cookie').split(';')[0]
  assert.deepEqual((await ok(await get('/api/pane/content/trash?kind=item&collection=services'))).rows,[],'Collection item trash expires after 31 days');assert.equal((await call('/api/pane/content/restore',{kind:'item',collection:'services',id:'service-29',base:(await state()).draft.id})).status,400,'Expired collection items cannot be restored')
 }finally{await f.mf.dispose()}
})

test('designed collection templates publish every item with exact metadata and prepared social images',async()=>{
 const {serviceFields,serviceItem}=await import('./collection-fixture.mjs'),origin=settings.AUTH_ORIGIN,f=await runtime({isolatedLive:true,now:Date.parse('2026-10-15T16:00:00Z')});let cookie
 const call=(path,input)=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(input)})
 const get=path=>f.request(origin+path,{headers:{Cookie:cookie??''}})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=()=>get('/api/pane').then(ok),save=async(path,input)=>ok(await call('/api/pane/collections'+path,{base:(await state()).draft.id,...input}))
 try{
  const signed=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Template owner'});assert.equal(signed.status,303);cookie=signed.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const initial=await ok(await call('/api/pane/prepare',{site:JSON.parse(await readFile('fixtures/static-site.json','utf8'))}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  await save('/schema',{id:'team',title:'Team',prefix:'team',fields:[{id:'name',label:'Name',type:'text',required:true}]});await save('/items/save',{collection:'team',id:'june',slug:'june',title:'June Ellis',values:{name:'June Ellis'}})
  await save('/schema',{id:'services',title:'Services',prefix:'service-directory',fields:serviceFields})
  const image={src:'data:image/png;base64,'+(await readFile('public/brand/icon-192.png')).toString('base64'),width:192,height:192,alt:'A repaired timber chair',decorative:false}
  for(let index=1;index<=30;index++)await save('/items/save',{collection:'services',...serviceItem(index),values:{...serviceItem(index).values,name:'Repair </script> & care '+index,notes:'Service details & care '+index,image}})
  const draft=(await state()).draft;await ok(await call('/api/pane/publish',{revision:draft.id}));const unchanged=structuredClone((await state()).live)
  const template={fields:['notes','description','price','image'],titleField:'name',descriptionField:'notes',imageField:'image'}
  const designed=await save('/template',{collection:'services',template})
  assert.equal((await call('/api/pane/collections/items/publish',{base:designed.id,collection:'services',id:'service-1'})).status,400,'Shared template changes require whole-site owner approval');assert.deepEqual((await state()).live,unchanged)
  for(const invalid of [{...template,titleField:'image'},{...template,fields:['notes','notes']},{...template,fields:['missing']}]){const before=await state();assert.equal((await call('/api/pane/collections/template',{base:before.draft.id,collection:'services',template:invalid})).status,400);assert.deepEqual(await state(),before)}
  const published=await ok(await call('/api/pane/publish',{revision:designed.id}));assert.deepEqual(published.site.collections.find(collection=>collection.id==='services').template,template)
  for(let index=1;index<=30;index++){
   const path='/site/service-directory/service-'+index,response=await get(path);assert.equal(response.status,200,'Every service item has its own public URL');const html=await response.text()
   assert.ok(html.includes('<title>Repair &lt;/script&gt; &amp; care '+index+'</title>'),'The template binds the exact item search title');assert.ok(html.includes('name="description" content="Service details &amp; care '+index+'"'),'The template binds the exact item description')
   const data=JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);assert.equal(data['@type'],'Service');assert.equal(data.name,'Repair </script> & care '+index,'Structured data preserves the item title safely');assert.equal(data.description,'Service details & care '+index);assert.equal(data.url,origin+path);assert.equal(data.offers[0].price,125.5);assert.equal(data.offers[0].priceCurrency,'USD');assert.equal(data.image,origin+path+'?pane-collection-social=1&width=0')
   assert.ok(html.indexOf('Service details &amp; care '+index)<html.indexOf('Thoughtful repairs for well-loved furniture.'),'The designed field reading order is rendered')
   const social=await get(path+'?pane-collection-social=1&width=0');assert.equal(social.status,200);assert.match(social.headers.get('content-type'),/^image\//);assert.deepEqual(Buffer.from(await social.arrayBuffer()),Buffer.from(image.src.split(',')[1],'base64'));assert.equal((await get(path+'?pane-collection-social=1&width=invalid')).status,404)
  }
  const changed=await save('/items/save',{collection:'services',...serviceItem(2),values:{...serviceItem(2).values,name:'Updated repair',notes:'Updated service details',image}});await save('/items/publish',{collection:'services',id:'service-2'});assert.ok((await (await get('/site/service-directory/service-2')).text()).includes('<title>Updated repair</title>'));assert.ok((await (await get('/site/service-directory/service-1')).text()).includes('Repair &lt;/script&gt; &amp; care 1'));assert.deepEqual((await state()).revisions.find(row=>row.id===designed.id),designed,'Template approval retains its immutable source')
  const beforeRollback=await state(),rolledBack=await ok(await call('/api/pane/rollback',{revision:published.id})),rollbackState=await state()
  assert.deepEqual(rolledBack.site.collections,published.site.collections,'Rollback restores all populated collection values and template bindings exactly');assert.equal(rollbackState.live.id,published.id)
  const approval=rollbackState.approvals.find(row=>row.action==='rollback'&&row.revision===published.id);assert.ok(approval,'Rollback retains its owner approval');assert.equal(approval.actor,published.actor)
  assert.deepEqual(rollbackState.draft,beforeRollback.draft,'Whole-site rollback retains unrelated current drafts');for(const expected of [designed,published,changed])assert.deepEqual(rollbackState.revisions.find(row=>row.id===expected.id),expected,'Rollback never rewrites source snapshots or hashes')
  for(let index=1;index<=30;index++){const response=await get('/site/service-directory/service-'+index);assert.equal(response.status,200);const html=await response.text();assert.ok(html.includes('<title>Repair &lt;/script&gt; &amp; care '+index+'</title>'),'Rollback restores each original item title');assert.ok(html.includes('name="description" content="Service details &amp; care '+index+'"'));const data=JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);assert.equal(data.name,'Repair </script> & care '+index);assert.equal(data.offers[0].price,125.5)}
 }finally{await f.mf.dispose()}
})

test('reviewed posts, pages and items publish at Chicago nine with immutable approval, complete execution history and overdue unapproved refusal',async()=>{
 const origin='http://127.0.0.1:8787',f=await runtime({isolatedLive:true,now:Date.parse('2026-10-01T12:00:00Z')})
 let cookie=''
 const call=(path,data,extra={})=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...extra},body:JSON.stringify(data)})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=async()=>ok(await f.request(origin+'/api/pane',{headers:{Cookie:cookie}}))
 const publicPost=()=>f.request(origin+'/site/news/morning')
 const tick=async iso=>assert.equal((await(await f.mf.getWorker()).scheduled({scheduledTime:new Date(iso),cron:'* * * * *'})).outcome,'ok')
 try{
  const boot=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Schedule owner'});cookie=boot.headers.get('set-cookie').split(';')[0]
  await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'));site.automations={timeZone:'America/Chicago',banners:[{id:'opening',text:'Morning promotion',start:'2026-10-15T09:00',end:'2026-11-01T09:00'}]}
  const initial=await ok(await call('/api/pane/prepare',{site}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  const create=async slug=>{let row=await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog:'news',byline:'Studio team',authorSlug:'studio',content:{slug,title:slug,body:'Approved morning story'}}));const id=row.posts.at(-1).id;row=await ok(await call('/api/pane/posts/submit',{base:row.base,id}));return {id,base:row.base,review:row.posts.find(p=>p.id===id).review}}
  const approved=await create('morning'),waiting=await create('waiting')
  const request={base:(await state()).draft.id,id:approved.id,occurrence:'2026-10-15T09:00',end:'2026-11-01T09:00',timeZone:'America/Chicago'}
  assert.equal((await call('/api/pane/posts/schedule',{...request,review:approved.review,approve:'yes'},{Cookie:''})).status,401)
  assert.equal((await call('/api/pane/posts/schedule',{...request,review:approved.review,approve:'yes'},{Origin:'https://elsewhere.invalid'})).status,403)
  assert.equal((await call('/api/pane/posts/schedule',{...request,review:approved.review,approve:'yes',end:'2026-10-14T09:00'})).status,400)
  for(const start of ['2026-03-08T02:30','2026-11-01T01:30'])assert.equal((await call('/api/pane/posts/schedule',{...request,review:approved.review,approve:'yes',occurrence:start})).status,400,'Ambiguous and missing local times are refused')
  const receipt=await ok(await call('/api/pane/posts/schedule',{...request,review:approved.review,approve:'yes'})),source=structuredClone((await state()).draft)
  assert.equal(receipt.sourceRevision,source.id);assert.equal((await publicPost()).status,404)
  await ok(await call('/api/pane/posts/schedule',{...request,id:waiting.id}))
  const post=source.site.posts.find(p=>p.id===approved.id)
  await ok(await call('/api/pane/posts/save',{base:source.id,id:post.id,content:{...post.content,body:'Newer private work'}}))
  await tick('2026-10-15T13:59:00Z');assert.equal((await publicPost()).status,404);assert.equal((await state()).schedules.history.filter(e=>e.kind==='post-published').length,0)
  await tick('2026-10-15T14:00:00Z')
  const response=await publicPost();assert.equal(response.status,200);const html=await response.text();assert.ok(html.includes('Approved morning story'));assert.ok(!html.includes('Newer private work'))
  const after=await state(),history=after.schedules.history.filter(e=>e.kind==='post-published');assert.deepEqual(after.schedules.activeBanners,[{id:'opening',text:'Morning promotion'}],'A selected scheduled post retains active banners during the same clock tick')
  assert.equal(history.length,1);assert.equal(history[0].revision,source.id);assert.equal(history[0].occurrence,'2026-10-15T09:00');assert.equal(history[0].executedAt,Date.parse('2026-10-15T14:00:00Z'));assert.equal(history[0].timeZone,'America/Chicago');assert.equal(history[0].rule,'post:'+approved.id)
  assert.equal(after.draft.site.posts.find(p=>p.id===post.id).content.body,'Newer private work');assert.deepEqual(after.revisions.find(r=>r.id===source.id),source);assert.deepEqual(after.live.site.pages,initial.site.pages)
  assert.equal((await f.request(origin+'/site/news/waiting')).status,404);assert.deepEqual(after.schedules.draftDue,['Post: waiting'])
  const events=after.schedules.history,live=after.live.id
  await tick('2026-10-15T14:00:00Z');await tick('2026-10-15T13:00:00Z');assert.equal((await state()).live.id,live);assert.deepEqual((await state()).schedules.history,events,'Replay and late cron do not duplicate publication')
  await tick('2026-11-01T14:59:00Z');assert.equal((await publicPost()).status,200)
  await tick('2026-11-01T15:00:00Z');assert.equal((await publicPost()).status,404)
  const expired=await state(),expiry=expired.schedules.history.filter(event=>event.kind==='post-unpublished');assert.equal(expiry.length,1);assert.equal(expiry[0].occurrence,'2026-11-01T09:00');assert.equal(expiry[0].executedAt,Date.parse('2026-11-01T15:00:00Z'));assert.equal(expired.draft.site.posts.find(p=>p.id===post.id).content.body,'Newer private work')
  const waitingPost=(await state()).draft.site.posts.find(p=>p.id===waiting.id)
  await ok(await call('/api/pane/posts/schedule',{base:(await state()).draft.id,id:waiting.id,review:waitingPost.review,approve:'yes',occurrence:'2026-11-02T09:00',end:'2026-11-03T09:00',timeZone:'America/Chicago'}))
  await tick('2026-11-02T15:00:00Z')
  let revised=await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,id:waiting.id,content:{...waitingPost.content,body:'A separately approved newer version'}}))
  revised=await ok(await call('/api/pane/posts/submit',{base:revised.base,id:waiting.id}))
  await ok(await call('/api/pane/posts/publish',{base:revised.base,id:waiting.id,review:revised.posts.find(p=>p.id===waiting.id).review}))
  const newerPostLive=(await state()).live.id
  await tick('2026-11-03T15:00:00Z');assert.equal((await state()).live.id,newerPostLive,'A preserved newer post causes no extra publication')
  assert.ok((await(await f.request(origin+'/site/news/waiting')).text()).includes('A separately approved newer version'),'An old expiry never withdraws a separately approved newer post')
  assert.equal((await state()).schedules.posts.filter(entry=>entry.postId===waiting.id).length,0,'Separate publication cancels the old expiry')
  const planned=structuredClone((await state()).draft.site);planned.pages.find(page=>page.slug==='about').body='Approved scheduled page';planned.pages.find(page=>page.slug==='hours').body='Unapproved scheduled page'
  const pageSource=await ok(await call('/api/pane/prepare',{base:(await state()).draft.id,site:planned}))
  const review=await ok(await call('/api/pane/page-request-review',{base:pageSource.id,page:'about'})),hoursReview=await ok(await call('/api/pane/page-request-review',{base:pageSource.id,page:'hours'}))
  const pageSchedule={base:pageSource.id,page:'about',request:review.id,start:'2026-11-04T09:00',end:'2026-11-05T09:00',timeZone:'America/Chicago'}
  assert.equal((await call('/api/pane/page-schedule-approve',{...pageSchedule,request:'synthetic-pane-missing'})).status,400)
  assert.equal((await call('/api/pane/page-schedule-approve',pageSchedule,{Origin:'https://elsewhere.invalid'})).status,403)
  assert.equal((await call('/api/pane/page-schedule-approve',pageSchedule,{Cookie:''})).status,401)
  await ok(await call('/api/pane/page-schedule-approve',pageSchedule));await ok(await call('/api/pane/page-schedule',{...pageSchedule,page:'hours',request:hoursReview.id}))
  const privatePages=structuredClone(planned);privatePages.pages.find(page=>page.slug==='about').body='Newer private page work';privatePages.pages[0].body='Unrelated unpublished homepage'
  await ok(await call('/api/pane/prepare',{base:pageSource.id,site:privatePages}))
  await tick('2026-11-04T14:59:00Z');assert.ok(!(await(await f.request(origin+'/site/about')).text()).includes('Approved scheduled page'))
  await tick('2026-11-04T15:00:00Z');assert.ok((await(await f.request(origin+'/site/about')).text()).includes('Approved scheduled page'));assert.ok(!(await(await f.request(origin+'/site/hours')).text()).includes('Unapproved scheduled page'))
  const pageState=await state();assert.equal(pageState.draft.site.pages.find(page=>page.slug==='about').body,'Newer private page work');assert.deepEqual(pageState.revisions.find(row=>row.id===pageSource.id),pageSource);assert.deepEqual(pageState.live.site.pages[0],initial.site.pages[0]);assert.deepEqual(pageState.schedules.draftDue,['Page awaiting approval: Visit the workshop'])
  const pageHistory=pageState.schedules.history.filter(event=>event.kind==='page-publish');assert.equal(pageHistory.length,1);assert.equal(pageHistory[0].revision,pageSource.id);assert.equal(pageHistory[0].occurrence,'2026-11-04T09:00');assert.equal(pageHistory[0].executedAt,Date.parse('2026-11-04T15:00:00Z'))
  await tick('2026-11-05T14:59:00Z');assert.equal((await f.request(origin+'/site/about')).status,200)
  await tick('2026-11-05T15:00:00Z');assert.equal((await f.request(origin+'/site/about')).status,404);assert.equal((await f.request(origin+'/site/hours')).status,200);assert.equal((await state()).schedules.history.filter(event=>event.kind==='page-expire').length,1)
  const nextDraft=(await state()).draft,hoursRequest=await ok(await call('/api/pane/page-request-review',{base:nextDraft.id,page:'hours'}))
  await ok(await call('/api/pane/page-schedule-approve',{base:nextDraft.id,page:'hours',request:hoursRequest.id,start:'2026-11-06T09:00',end:'2026-11-07T09:00',timeZone:'America/Chicago'}))
  await tick('2026-11-06T15:00:00Z')
  const later=structuredClone((await state()).draft.site);later.pages.find(page=>page.slug==='hours').body='Separately approved newer hours'
  const replacement=await ok(await call('/api/pane/prepare',{base:(await state()).draft.id,site:later}));await ok(await call('/api/pane/publish',{revision:replacement.id}))
  const newerPageLive=(await state()).live.id
  await tick('2026-11-07T15:00:00Z');assert.equal((await state()).live.id,newerPageLive,'A preserved newer page causes no extra publication');assert.ok((await(await f.request(origin+'/site/hours')).text()).includes('Separately approved newer hours'));assert.equal((await state()).schedules.history.filter(event=>event.kind==='page-expiry-preserved-newer').length,1)

  // Collection schedules use the same native owner door and retain later draft work.
  await ok(await call('/api/pane/collections/schema',{base:(await state()).draft.id,id:'offers',prefix:'offers',title:'Offers',fields:[{id:'description',label:'Description',type:'text'}]}))
  for(const [id,title] of [['morning','Approved workshop offer'],['waiting','Unapproved workshop offer'],['cancelled','Cancelled workshop offer']])await ok(await call('/api/pane/collections/items/save',{base:(await state()).draft.id,collection:'offers',id,slug:id,title,values:{description:'Reviewed offer details'}}))
  const itemSource=(await state()).draft,itemInput={base:itemSource.id,collection:'offers',id:'morning',start:'2026-11-08T09:00',end:'2026-11-09T09:00',timeZone:'America/Chicago'}
  assert.equal((await call('/api/pane/collections/items/schedule',{...itemInput,approve:'yes'},{Cookie:''})).status,401)
  assert.equal((await call('/api/pane/collections/items/schedule',{...itemInput,approve:'yes'},{Origin:'https://elsewhere.invalid'})).status,403)
  await ok(await call('/api/pane/collections/items/schedule',{...itemInput,approve:'yes'}))
  await ok(await call('/api/pane/collections/items/schedule',{...itemInput,id:'waiting'}))
  await ok(await call('/api/pane/collections/items/schedule',{...itemInput,id:'cancelled',approve:'yes'}));await ok(await call('/api/pane/collections/items/schedule',{base:itemSource.id,collection:'offers',id:'cancelled',cancel:'yes'}))
  await ok(await call('/api/pane/collections/items/save',{base:itemSource.id,collection:'offers',id:'morning',slug:'morning',title:'Later private offer',values:{description:'Private offer details'}}))
  await tick('2026-11-08T14:59:00Z');assert.equal((await f.request(origin+'/site/offers/morning')).status,404)
  await tick('2026-11-08T15:00:00Z');assert.match(await(await f.request(origin+'/site/offers/morning')).text(),/Approved workshop offer/)
  const itemState=await state();assert.equal(itemState.draft.site.collections.find(collection=>collection.id==='offers').items.find(item=>item.id==='morning').title,'Later private offer');assert.deepEqual(itemState.revisions.find(row=>row.id===itemSource.id),itemSource)
  assert.equal((await f.request(origin+'/site/offers/waiting')).status,404);assert.equal((await f.request(origin+'/site/offers/cancelled')).status,404)
  assert.ok(itemState.schedules.draftDue.includes('Item awaiting approval: Unapproved workshop offer'))
  const itemHistory=itemState.schedules.history.filter(event=>event.kind==='item-published');assert.equal(itemHistory.length,1);assert.equal(itemHistory[0].revision,itemSource.id);assert.equal(itemHistory[0].executedAt,Date.parse('2026-11-08T15:00:00Z'))
  let scheduleInvitation
  const nativeScheduleAuth=createOperatorAuth({clock:()=>Date.parse('2026-10-01T12:00:00Z'),db:f.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{scheduleInvitation=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await nativeScheduleAuth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:settings.OWNER_EMAIL.replace('owner','synthetic-pane-8'),displayName:'Schedule reader',role:'member'})
  const readerToken=new URL(scheduleInvitation.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),readerConfirmed=await call('/auth/confirm',{token:readerToken},{Cookie:''});assert.equal(readerConfirmed.status,303)
  const readerCookie=readerConfirmed.headers.get('set-cookie').split(';')[0],readerState=await ok(await f.request(origin+'/api/pane',{headers:{Cookie:readerCookie}}))
  assert.deepEqual(readerState.schedules.items,[]);assert.ok(!JSON.stringify(readerState.schedules).includes('Unapproved workshop offer'));assert.ok(!readerState.schedules.history.some(event=>event.rule.startsWith('item:')))
  assert.equal((await call('/api/pane/collections/items/schedule',{...itemInput,base:(await state()).draft.id,approve:'yes'},{Cookie:readerCookie})).status,403)
  const operators=await ok(await f.request(origin+'/auth/operators',{headers:{Cookie:cookie}})),reader=operators.find(person=>person.displayName==='Schedule reader')
  await ok(await call('/auth/operator/status',{operatorId:reader.id,status:'inactive'}));assert.equal((await call('/api/pane/collections/items/schedule',{...itemInput,approve:'yes'},{Cookie:readerCookie})).status,401)
  const itemLive=itemState.live.id;await tick('2026-11-08T15:00:00Z');await tick('2026-11-08T14:00:00Z');assert.equal((await state()).live.id,itemLive)
  await tick('2026-11-09T14:59:00Z');assert.equal((await f.request(origin+'/site/offers/morning')).status,200)
  await tick('2026-11-09T15:00:00Z');assert.equal((await f.request(origin+'/site/offers/morning')).status,404);assert.equal((await state()).schedules.history.filter(event=>event.kind==='item-unpublished').length,1)
  const laterItem=(await state()).draft;await ok(await call('/api/pane/collections/items/schedule',{...itemInput,base:laterItem.id,start:'2026-11-10T09:00',end:'2026-11-11T09:00',approve:'yes'}))
  await tick('2026-11-10T15:00:00Z')
  await ok(await call('/api/pane/collections/items/save',{base:(await state()).draft.id,collection:'offers',id:'morning',slug:'morning',title:'Separately approved offer',values:{description:'New approved details'}}))
  await ok(await call('/api/pane/collections/items/publish',{base:(await state()).draft.id,collection:'offers',id:'morning'}))
  const replacementLive=(await state()).live.id;await tick('2026-11-11T15:00:00Z');assert.equal((await state()).live.id,replacementLive);assert.match(await(await f.request(origin+'/site/offers/morning')).text(),/Separately approved offer/);assert.ok((await state()).schedules.history.some(event=>event.kind==='item-published'&&event.revision===laterItem.id),'Actual execution history remains visible after an independent replacement')


  // A revoked source cannot regain approval at its scheduled time or starve another item or page.
  const revokedSource=(await state()).draft;await ok(await call('/api/pane/publish',{revision:revokedSource.id}))
  const revokedPageReview=await ok(await call('/api/pane/page-request-review',{base:revokedSource.id,page:'about'}))
  await ok(await call('/api/pane/page-schedule-approve',{base:revokedSource.id,page:'about',request:revokedPageReview.id,start:'2026-11-12T09:00',timeZone:'America/Chicago'}))
  await ok(await call('/api/pane/collections/items/schedule',{...itemInput,base:revokedSource.id,id:'waiting',start:'2026-11-12T09:00',end:'',approve:'yes'}))
  await ok(await call('/api/pane/publication-revoke',{revision:revokedSource.id,confirm:'revoke-publication'}))
  const safeSite=structuredClone(revokedSource.site);safeSite.pages.find(page=>page.slug==='hours').body='Independent approved hours'
  const safeSource=await ok(await call('/api/pane/prepare',{base:revokedSource.id,site:safeSite}));await ok(await call('/api/pane/publish',{revision:safeSource.id}))
  const safeReview=await ok(await call('/api/pane/page-request-review',{base:safeSource.id,page:'hours'}))
  await ok(await call('/api/pane/page-schedule-approve',{base:safeSource.id,page:'hours',request:safeReview.id,start:'2026-11-12T09:00',timeZone:'America/Chicago'}))
  await ok(await call('/api/pane/collections/items/schedule',{...itemInput,base:safeSource.id,id:'cancelled',start:'2026-11-12T09:00',end:'',approve:'yes'}))
  await tick('2026-11-12T15:00:00Z')
  const isolated=await state();assert.ok(isolated.schedules.history.some(event=>event.kind==='page-schedule-failed'&&event.revision===revokedSource.id));assert.ok(isolated.schedules.history.some(event=>event.kind==='item-publication-failed'&&event.revision===revokedSource.id));assert.equal(isolated.schedules.items.find(item=>item.item==='waiting').state,'Review required')
  assert.ok(!isolated.schedules.history.some(event=>['page-publish','item-published'].includes(event.kind)&&event.revision===revokedSource.id),'Revoked sources never execute')
  assert.ok(isolated.schedules.history.some(event=>event.kind==='page-publish'&&event.revision===safeSource.id));assert.ok(isolated.schedules.history.some(event=>event.kind==='item-published'&&event.revision===safeSource.id));assert.match(await(await f.request(origin+'/site/hours')).text(),/Independent approved hours/)




 }finally{await f.mf.dispose()}
})

test('native comment moderation protects notifications, threaded replies, closure and person erasure',async()=>{
 let clock=Date.parse('2026-10-15T16:00:00Z'),mailFails=false
 const origin='https://pane.example.test',mail=[],f=await runtime({now:()=>clock,bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-7'},outboundService:async request=>{assert.equal(new URL(request.url).origin,'https://api.sendgrid.com');mail.push(await request.json());return new Response(null,{status:mailFails?500:202})}})
 let owner,author,moderator,other,admin,moderatorId,commentId=crypto.randomUUID()
 const call=(path,input,cookie=owner,headers={})=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json',...headers},body:JSON.stringify(input)})
 const get=(path,cookie=owner)=>f.request(origin+path,{headers:{Cookie:cookie??''}})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=async()=>ok(await get('/api/pane'))
 const visitor=async(message,extra={})=>{const fields=new FormData();for(const [key,value] of Object.entries({idempotency:crypto.randomUUID(),name:'Visitor <script>',email:'synthetic-pane-commenter@example.test',message,website:'','cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update('comment:'+post.id).digest('hex'),...extra}))fields.set(key,value);return f.request(origin+'/site/news/story',{method:'POST',headers:{Origin:origin},body:fields})}
 let post
 try{
  const first=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Comment owner'},'');assert.equal(first.status,303);owner=first.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'));site.blogs=[{id:'news',prefix:'news',title:'News',comments:false,pageSize:10}]
  const initial=await ok(await call('/api/pane/prepare',{site}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  for(const [role,email,name] of [['author','synthetic-pane-author@example.test','Post author'],['comment-moderator','synthetic-pane-moderator@example.test','Comment moderator'],['inbox','synthetic-pane-inbox@example.test','Inbox colleague']]){
   const invited=await ok(await call('/api/pane/roles/invite',{email,displayName:name,roles:[role]})),text=mail.at(-1).content.find(part=>part.type==='text/plain').value
   const confirmed=await call('/auth/confirm',{token:new URL(text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(confirmed.status,303);const cookie=confirmed.headers.get('set-cookie').split(';')[0]
   if(role==='author')author=cookie;else if(role==='comment-moderator'){moderator=cookie;moderatorId=invited.operatorId}else other=cookie
  }
  assert.equal((await call('/auth/invite',{email:'synthetic-pane-admin@example.test',displayName:'Comment administrator',role:'admin'})).status,202)
  const adminText=mail.at(-1).content.find(part=>part.type==='text/plain').value,adminConfirmed=await call('/auth/confirm',{token:new URL(adminText.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(adminConfirmed.status,303);admin=adminConfirmed.headers.get('set-cookie').split(';')[0]
  let saved=await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog:'news',content:{slug:'story',title:'Our workshop',body:'Our first story.'},byline:'Workshop writer',authorSlug:'workshop'},author));post=saved.posts[0]
  saved=await ok(await call('/api/pane/posts/submit',{base:saved.base,id:post.id},author));await ok(await call('/api/pane/posts/publish',{base:saved.base,id:post.id,review:saved.posts[0].review}))
  assert.equal((await visitor('Closed by default')).status,403)
  await ok(await call('/api/pane/comments/settings',{blog:'news',enabled:'on',approval:'on',closeDays:0,likes:'on'}))
  assert.equal((await call('/api/pane/comments/settings',{blog:'news',enabled:'on'},moderator)).status,403)
  assert.equal((await get('/api/pane/comments','')).status,401)
  for(const cookie of [author,other]){assert.equal((await get('/api/pane/comments',cookie)).status,403);assert.equal((await call('/api/pane/comments/approve',{ids:[commentId]},cookie)).status,403)}
  assert.match(await (await get('/site/news/story','')).text(),/data-like-count>0<\/span>/)
  const liked=await f.request(origin+'/site/news/story?like=1',{method:'POST',headers:{Origin:origin}});assert.equal(liked.status,303);assert.equal(liked.headers.get('set-cookie'),null)
  await f.request(origin+'/site/news/story?like=1',{method:'POST',headers:{Origin:origin}});assert.match(await (await get('/site/news/story','')).text(),/data-like-count>1<\/span>/,'Repeat likes from the same request network are bounded without cookies')
  await ok(await call('/api/pane/spam/settings',{enabled:'on',confirm:'change-retention'}))
  const rejectedId=crypto.randomUUID();assert.equal((await visitor('Honeypot comment',{website:'bot',idempotency:rejectedId})).status,403)
  const invalidProofId=crypto.randomUUID();assert.equal((await visitor('Bad verification',{'cf-turnstile-response':'synthetic-pane-invalid',idempotency:invalidProofId})).status,403)
  assert.equal((await visitor('A visitor <img src=x onerror=alert(1)> comment',{idempotency:commentId})).status,303)
  const spamId=crypto.randomUUID();assert.equal((await visitor('https://a.test https://b.test https://c.test https://d.test https://e.test https://f.test',{idempotency:spamId})).status,303)
  const queue=await ok(await get('/api/pane/comments',moderator));assert.deepEqual(queue.map(row=>[row.id,row.state]).sort(),[[commentId,'pending'],[spamId,'spam']].sort())
  assert.ok(!(await (await get('/site/news/story','')).text()).includes('A visitor &lt;img'))
  const notifications=mail.slice(4);assert.equal(notifications.length,6);assert.deepEqual([...new Set(notifications.flatMap(message=>message.personalizations.flatMap(item=>item.to.map(to=>to.email))))].sort(),['owner@example.test','synthetic-pane-admin@example.test','synthetic-pane-moderator@example.test'])
  for(const message of notifications){
   assert.ok(!JSON.stringify(message).includes('synthetic-pane-commenter@example.test'),'Notifications omit commenter addresses')
   const text=message.content.find(part=>part.type==='text/plain').value,html=message.content.find(part=>part.type==='text/html').value
   const link=text.match(/https:\/\/[^\s]+/)[0]
   assert.ok(html.includes('href="'+link+'"'),'HTML notifications carry the same private review link as plain text')
  }
  const text=notifications.find(message=>message.content.find(part=>part.type==='text/plain').value.includes(commentId)).content.find(part=>part.type==='text/plain').value,notification=new URL(text.match(/https:\/\/[^\s]+/)[0]);assert.equal(notification.pathname,'/app/comments');assert.equal(notification.searchParams.get('comment'),commentId)
  assert.equal((await get(notification.pathname+notification.search,moderator)).status,200)
  assert.equal((await get('/api/pane/comments',admin)).status,200)
  assert.equal((await call('/api/pane/comments/approve',{ids:[commentId]},moderator,{Origin:'https://foreign.invalid'})).status,403)
  await ok(await call('/api/pane/comments/approve',{ids:[commentId]},moderator))
  let html=await (await get('/site/news/story','')).text();assert.match(html,/A visitor &lt;img/);assert.ok(!html.includes('synthetic-pane-commenter@example.test'));assert.ok(!html.includes('<img src=x'));assert.ok(!html.includes('https://a.test'))
  assert.equal((await call('/api/pane/comments/reply',{id:commentId,body:'Impersonation'},other)).status,403)
  await ok(await call('/api/pane/comments/reply',{id:commentId,body:'Thank you from the workshop.'},author))
  const approved=await ok(await get('/api/pane/comments',moderator)),reply=approved.find(row=>row.parent===commentId);assert.ok(reply);assert.equal(reply.name,'Workshop writer');assert.equal(reply.state,'approved')
  assert.equal((await call('/api/pane/comments/author-reply',{id:commentId,body:'Unauthorized moderation reply'},other)).status,403)
  await ok(await call('/api/pane/comments/author-reply',{id:commentId,body:'Reviewed reply on behalf of the workshop.'},moderator));assert.ok((await ok(await get('/api/pane/comments',moderator))).some(row=>row.parent===commentId&&row.name==='Workshop writer'&&row.body==='Reviewed reply on behalf of the workshop.'))
  html=await (await get('/site/news/story','')).text();assert.match(html,/comment-replies/);assert.match(html,/Thank you from the workshop\./)
  const notificationsAfter=mail.length;await ok(await call('/api/pane/comments/close',{post:post.id,closed:'on'}));html=await (await get('/site/news/story','')).text();assert.ok(!html.includes('Submit comment'));assert.match(html,/Comments are closed/);assert.equal((await visitor('After closing')).status,403);assert.equal(mail.length,notificationsAfter)
  assert.equal((await call('/api/pane/privacy/export',{email:'synthetic-pane-commenter@example.test'})).status,400,'Bootstrap does not bypass fresh native sign-in')
  let signIn
  const native=createOperatorAuth({clock:()=>Date.parse('2026-10-15T16:00:00Z'),db:f.db,config:{...settings,origin,local:false},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{signIn=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
  const signed=await call('/auth/confirm',{token:new URL(signIn.text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');assert.equal(signed.status,303);owner=signed.headers.get('set-cookie').split(';')[0]
  const exported=await ok(await call('/api/pane/privacy/export',{email:'synthetic-pane-commenter@example.test'}));assert.deepEqual(exported.comments.map(row=>row.id).sort(),[commentId,spamId].sort());assert.deepEqual(exported.rejected.map(row=>row.id).sort(),[rejectedId,invalidProofId].sort(),'Person export includes each retained rejected comment before erasure');assert.equal(exported.comments.find(row=>row.id===commentId).body,'A visitor <img src=x onerror=alert(1)> comment')
  const portability=await createPortability({db:f.db,policy:productPolicy}),archiveId=await portability.exports.create();while((await portability.exports.advance(archiveId,{maxParts:100})).phase==='building'){}const older=[];for await(const record of readArchive(await portability.exports.download(archiveId)))older.push(record)
  const populated=await runtime();try{const target=await createPortability({db:populated.db,policy:productPolicy}),id=await target.imports.create(older[0]);for(const part of older.filter(record=>record.kind==='part'))await target.imports.uploadPart(id,part.index,part);assert.equal((await target.imports.finalize(id,{contentHash:older.at(-1).contentHash,archiveHash:older.at(-1).archiveHash})).phase,'complete');const restoredHtml=await (await populated.request('/site/news/story')).text();assert.match(restoredHtml,/A visitor &lt;img/);assert.match(restoredHtml,/Thank you from the workshop\./);assert.ok(!restoredHtml.includes('synthetic-pane-commenter@example.test'))}finally{await populated.mf.dispose()}
  const erased=await ok(await call('/api/pane/privacy/erase',{email:'synthetic-pane-commenter@example.test',confirm:'erase-person-data'}));assert.equal(erased.erasedComments,2);assert.equal(erased.backupFence,true)
  const laterId=await portability.exports.create();while((await portability.exports.advance(laterId,{maxParts:100})).phase==='building'){}const later=[];for await(const record of readArchive(await portability.exports.download(laterId)))later.push(record)
  const restored=await runtime();try{const target=await createPortability({db:restored.db,policy:productPolicy}),id=await target.imports.create(older[0]);for(const part of older.filter(record=>record.kind==='part'))await target.imports.uploadPart(id,part.index,part);await assert.rejects(target.imports.finalize(id,{contentHash:older.at(-1).contentHash,archiveHash:older.at(-1).archiveHash,laterJournal:later[0]}),/erased_row|erasure_epoch/)}finally{await restored.mf.dispose()}
  assert.deepEqual((await ok(await call('/api/pane/privacy/find',{email:'synthetic-pane-commenter@example.test'}))).comments,[])
  assert.ok(!(await (await get('/site/news/story','')).text()).includes('A visitor &lt;img'))
  await ok(await call('/api/pane/comments/close',{post:post.id,closed:'off'}))
  await visitor('Replay accepted content as rejected',{idempotency:commentId,website:'bot'})
  await visitor('Replay rejected content as accepted',{idempotency:rejectedId})
  const replayed=await ok(await call('/api/pane/privacy/find',{email:'synthetic-pane-commenter@example.test'}))
  assert.deepEqual([replayed.rejected.filter(row=>row.id===commentId).length,replayed.comments.filter(row=>row.id===rejectedId).length],[0,0],'Erased accepted and rejected comments cannot return through the opposite store')
  await visitor('Replay erased content',{idempotency:commentId});assert.ok(!(await ok(await get('/api/pane/comments',moderator))).some(row=>row.id===commentId))
  for(let attempt=0;attempt<20;attempt++)await visitor('Burst',{'cf-turnstile-response':'synthetic-pane-invalid'})
  assert.equal((await visitor('Over the rate limit')).status,429)
  const activity=await ok(await get('/api/pane/activity'));assert.ok(activity.some(event=>event.subject==='comment:'+commentId&&event.action==='comment.approved'&&event.actor==='Comment moderator'));for(const value of ['synthetic-pane-commenter@example.test','A visitor <img'])assert.ok(!JSON.stringify(activity).includes(value),'Comment audit is metadata only')
  await ok(await call('/api/pane/roles/set',{operatorId:moderatorId,roles:['inbox']}));assert.equal((await get('/api/pane/comments',moderator)).status,403)
  clock+=120000
  await ok(await call('/api/pane/comments/settings',{blog:'news',enabled:'on',approval:'on',notificationMode:'daily',closeDays:1}))
  const beforeDigest=mail.length,digestId=crypto.randomUUID();assert.equal((await visitor('A comment for the daily review',{idempotency:digestId})).status,303);assert.equal(mail.length,beforeDigest,'Daily notifications wait for the scheduled sweep')
  const early=await (await f.mf.getWorker()).scheduled({scheduledTime:clock+23*3600000,cron:'* * * * *'});assert.equal(early.outcome,'ok');assert.equal(mail.length,beforeDigest)
  clock+=86400000
  const tick=async()=>assert.equal((await (await f.mf.getWorker()).scheduled({scheduledTime:clock,cron:'* * * * *'})).outcome,'ok');await tick();assert.equal(mail.length,beforeDigest+2,'Only the active owner and admin receive the daily digest after moderator revocation');for(const message of mail.slice(beforeDigest)){
   assert.ok(message.content.find(part=>part.type==='text/plain').value.includes(digestId))
   assert.ok(message.content.find(part=>part.type==='text/html').value.includes('href="'+origin+'/app/comments?comment='+digestId+'"'),'HTML digests link each comment to review')
  }await tick();assert.equal(mail.length,beforeDigest+2,'A repeated sweep cannot send the digest twice')
  assert.ok(!(await (await get('/site/news/story','')).text()).includes('Submit comment'));assert.equal((await visitor('After automatic expiry')).status,403)
  await ok(await call('/api/pane/comments/settings',{blog:'news',enabled:'on',approval:'off',notificationMode:'daily',blockedWords:'forbidden'}))
  const known=crypto.randomUUID(),unknown=crypto.randomUUID(),blocked=crypto.randomUUID();assert.equal((await visitor('A returning approved writer',{idempotency:known,email:'synthetic-pane-author@example.test'})).status,303);assert.equal((await visitor('A new unapproved writer',{idempotency:unknown})).status,303);assert.equal((await visitor('A forbidden phrase',{idempotency:blocked,email:'synthetic-pane-author@example.test'})).status,303)
  const cases=await ok(await get('/api/pane/comments',admin));assert.deepEqual([known,unknown,blocked].map(id=>cases.find(row=>row.id===id).state),['approved','pending','spam'])
  await ok(await call('/api/pane/comments/edit',{id:unknown,body:'Edited <b>comment</b>'},admin));await ok(await call('/api/pane/comments/approve',{ids:[unknown,blocked]},admin));assert.match(await (await get('/site/news/story','')).text(),/Edited &lt;b&gt;comment&lt;\/b&gt;/);await ok(await call('/api/pane/comments/spam',{ids:[unknown,blocked]},admin));assert.ok(!(await (await get('/site/news/story','')).text()).includes('Edited &lt;b&gt;'));await ok(await call('/api/pane/comments/delete',{ids:[unknown,blocked]},admin));assert.ok(!(await ok(await get('/api/pane/comments',admin))).some(row=>[unknown,blocked].includes(row.id)))
  await ok(await call('/api/pane/comments/settings',{blog:'news',enabled:'on',approval:'on'}));mailFails=true;const failedId=crypto.randomUUID();assert.equal((await visitor('A retained comment despite email failure',{idempotency:failedId})).status,303);mailFails=false;assert.ok((await ok(await get('/api/pane/comments',admin))).some(row=>row.id===failedId));assert.match(await (await get('/app/comments?comment='+failedId,admin)).text(),/uncertain/)
 }finally{await f.mf.dispose()}
})

test('approved immutable posts publish at Chicago nine while unapproved times are flagged and retries stay fenced',async()=>{
 for(const isolatedLive of [false,true]){
  let now=Date.parse('2026-10-01T12:00:00Z')
  const f=await runtime({isolatedLive,now:Date.parse('2026-10-01T12:00:00Z')}),origin=settings.AUTH_ORIGIN
  let cookie
  const call=(path,input,session=cookie,source=origin)=>f.request(path,{method:'POST',headers:{Origin:source,Cookie:session??'','Content-Type':'application/json'},body:JSON.stringify(input)})
  const get=path=>f.request(path,{headers:{Cookie:cookie??''}})
  const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
  const state=async()=>ok(await get('/api/pane'))
  const tick=async iso=>{now=Date.parse(iso);assert.equal((await (await f.mf.getWorker()).scheduled({scheduledTime:new Date(now),cron:'* * * * *'})).outcome,'ok')}
  try{
   cookie=(await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Scheduling owner'},'')).headers.get('set-cookie').split(';')[0]
   await f.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
   const initial=await ok(await call('/api/pane/prepare',{site:JSON.parse(await readFile('fixtures/static-site.json','utf8'))}));await ok(await call('/api/pane/publish',{revision:initial.id}))
   const write=async(slug,id,body='Approved workshop story.')=>ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,...(id?{id}:{}),blog:'news',byline:'Workshop team',authorSlug:'team',content:{slug,title:slug,body}}))
   let saved=await write('morning'),post=saved.posts.at(-1)
   const pending=await write('unapproved'),unapproved=pending.posts.at(-1)
   const unapprovedInput={base:pending.base,id:unapproved.id,timeZone:'America/Chicago',occurrence:'2026-11-02T09:00'}
   let invitation
   const auth=createOperatorAuth({clock:()=>Date.parse('2026-10-01T12:00:00Z'),db:f.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{invitation=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
   for(const role of ['admin','member']){
    await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:cookie}}),{email:'synthetic-pane-'+role+'@example.test',displayName:'Schedule '+role,role})
    const token=new URL(invitation.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token'),response=await call('/auth/confirm',{token},'')
    assert.equal(response.status,303);const deniedCookie=response.headers.get('set-cookie').split(';')[0]
    assert.equal((await call('/api/pane/posts/schedule',unapprovedInput,deniedCookie)).status,403,'Only the native owner may schedule')
    assert.equal((await call('/api/pane/collections/items/schedule',{base:pending.base,collection:'offers',id:'morning',start:'2026-11-02T09:00',timeZone:'America/Chicago',approve:'yes'},deniedCookie)).status,403,'Collection scheduling also requires the native owner')
   }

   assert.equal((await call('/api/pane/posts/schedule',unapprovedInput,'')).status,401)
   assert.equal((await call('/api/pane/posts/schedule',unapprovedInput,cookie,'https://elsewhere.invalid')).status,403)
   await ok(await call('/api/pane/posts/schedule',unapprovedInput))
   assert.equal((await call('/api/pane/posts/schedule',{...unapprovedInput,approve:'yes'})).status,400,'Unsubmitted content cannot be approved')
   saved=await ok(await call('/api/pane/posts/submit',{base:(await state()).draft.id,id:post.id}));post=saved.posts.find(item=>item.id===post.id)
   const source=structuredClone((await state()).draft),input={base:saved.base,id:post.id,review:post.review,timeZone:'America/Chicago',occurrence:'2026-11-02T09:00',end:'2026-11-03T09:00',approve:'yes'}
   for(const occurrence of ['2027-03-14T02:30','2026-11-01T01:30'])assert.equal((await call('/api/pane/posts/schedule',{...input,occurrence})).status,400)
   assert.equal((await call('/api/pane/posts/schedule',{...input,base:initial.id})).status,409)
   assert.equal((await call('/api/pane/posts/schedule',{...input,review:'synthetic-pane-wrong'})).status,400)
   const approved=await ok(await call('/api/pane/posts/schedule',input))
   assert.equal(approved.sourceRevision,source.id)
   await write('morning',post.id,'Later private author work.')
   let current=await state();const privateSite=structuredClone(current.draft.site);privateSite.pages[0].body='Later private owner work.'
   await ok(await call('/api/pane/prepare',{base:current.draft.id,site:privateSite}))
   await tick('2026-11-02T14:59:00Z');assert.equal((await get('/site/news/morning')).status,404,'No early publication at 08:59 Central')
   await tick('2026-11-02T15:00:00Z')
   current=await state();assert.equal((await get('/site/news/morning')).status,200);assert.match(await (await get('/site/news/morning')).text(),/Approved workshop story/)
   assert.doesNotMatch(await (await get('/site/news/morning')).text(),/Later private/)
   assert.deepEqual(current.live.site.pages,initial.site.pages)
   assert.equal(current.draft.site.posts.find(item=>item.id===post.id).content.body,'Later private author work.')
   assert.equal(current.draft.site.pages[0].body,'Later private owner work.')
   assert.deepEqual(current.revisions.find(row=>row.id===source.id),source,'The approved source remains immutable')
   const events=current.schedules.history.filter(event=>event.kind==='post-published')
   assert.equal(events.length,1);assert.equal(events[0].revision,source.id);assert.equal(events[0].occurrence,'2026-11-02T09:00');assert.equal(events[0].timeZone,'America/Chicago');assert.equal(events[0].executedAt,now);assert.ok(events[0].detail.includes(current.live.id))
   assert.deepEqual(current.schedules.draftDue,['Post: unapproved']);assert.equal((await get('/site/news/unapproved')).status,404)
   assert.match(await (await get('/app/sites')).text(),/Unapproved schedules are due/)
   const live=current.live.id;await tick('2026-11-02T15:00:00Z');await tick('2026-11-02T14:00:00Z');assert.equal((await state()).live.id,live);assert.equal((await state()).schedules.history.filter(event=>event.kind==='post-published').length,1)
   const future=await write('cancelled'),cancelled=future.posts.at(-1)
   const submittedCancel=await ok(await call('/api/pane/posts/submit',{base:future.base,id:cancelled.id}))
   await ok(await call('/api/pane/posts/schedule',{base:submittedCancel.base,id:cancelled.id,review:submittedCancel.posts.find(item=>item.id===cancelled.id).review,approve:'yes',timeZone:'America/Chicago',occurrence:'2026-11-03T09:00'}))
   await ok(await call('/api/pane/posts/schedule',{base:submittedCancel.base,id:cancelled.id,cancel:'yes'}))
   await tick('2026-11-03T14:59:00Z');assert.equal((await get('/site/news/morning')).status,200)
   await tick('2026-11-03T15:00:00Z');assert.equal((await get('/site/news/morning')).status,404,'The explicitly approved expiry unpublishes at nine Central');assert.equal((await state()).schedules.history.filter(event=>event.kind==='post-unpublished').length,1);assert.equal((await state()).draft.site.posts.find(item=>item.id===post.id).content.body,'Later private author work.')
   assert.equal((await state()).schedules.posts.some(entry=>entry.postId===cancelled.id),false);assert.equal((await get('/site/news/cancelled')).status,404)
   let replacement=await write('updated'),updated=replacement.posts.at(-1)
   replacement=await ok(await call('/api/pane/posts/submit',{base:replacement.base,id:updated.id}))
   await ok(await call('/api/pane/posts/schedule',{base:replacement.base,id:updated.id,review:replacement.posts.find(item=>item.id===updated.id).review,approve:'yes',timeZone:'America/Chicago',occurrence:'2026-11-04T09:00',end:'2026-11-05T09:00'}))
   await tick('2026-11-04T15:00:00Z');assert.equal((await get('/site/news/updated')).status,200)
   replacement=await write('updated',updated.id,'Newer explicitly published story.')
   replacement=await ok(await call('/api/pane/posts/submit',{base:replacement.base,id:updated.id}))
   await ok(await call('/api/pane/posts/publish',{base:replacement.base,id:updated.id,review:replacement.posts.find(item=>item.id===updated.id).review}))
   await tick('2026-11-05T15:00:00Z');assert.equal((await get('/site/news/updated')).status,200);assert.match(await (await get('/site/news/updated')).text(),/Newer explicitly published story/,'An old expiry never removes a newer explicit publication')
   let missed=await write('missed-window'),missedPost=missed.posts.at(-1)
   missed=await ok(await call('/api/pane/posts/submit',{base:missed.base,id:missedPost.id}))
   await ok(await call('/api/pane/posts/schedule',{base:missed.base,id:missedPost.id,review:missed.posts.find(item=>item.id===missedPost.id).review,approve:'yes',timeZone:'America/Chicago',occurrence:'2026-11-06T09:00',end:'2026-11-06T10:00'}))
   await tick('2026-11-06T16:00:00Z');assert.equal((await get('/site/news/missed-window')).status,404,'A missed publication window never exposes an expired post')
   assert.equal((await state()).schedules.history.filter(event=>event.kind==='post-window-missed').length,1)
   const audit=await ok(await get('/api/pane/activity'))
   for(const action of ['schedule.save','schedule.approve','schedule.cancel'])assert.ok(audit.some(event=>event.action===action),'Transactional metadata audit: '+action)
   assert.ok(!JSON.stringify(audit).includes('Later private author work.'))

  }finally{await f.mf.dispose()}
 }
})

test('an invalidated blog schedule cannot starve other publications or leave an expired post public',async()=>{
 const {invalidatedSchedules}=await import('./post-schedule-proof.mjs')
 for(const expiry of [false,true]){
  const f=await runtime({isolatedLive:true,now:Date.parse('2026-10-01T12:00:00Z')}),origin=settings.AUTH_ORIGIN
  let cookie=''
  const post=(path,input)=>f.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(input)})
  const get=path=>f.request(path,{headers:{Cookie:cookie}})
  const tick=async iso=>assert.equal((await (await f.mf.getWorker()).scheduled({scheduledTime:new Date(iso),cron:'* * * * *'})).outcome,'ok')
  try{
   cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Scheduling owner'})).headers.get('set-cookie').split(';')[0]
   await f.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
   await invalidatedSchedules({post,get,tick,expiry})
  }finally{await f.mf.dispose()}
 }
})

test('committed publications and expiries reconcile durable reads even when failure recording is unavailable',async()=>{
 const {invalidatedSchedules}=await import('./post-schedule-proof.mjs')
 const f=await runtime({isolatedLive:true,now:Date.parse('2026-10-01T12:00:00Z')}),origin=settings.AUTH_ORIGIN
 let cookie='',injected=false
 const post=(path,input)=>f.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(input)})
 const get=path=>f.request(path,{headers:{Cookie:cookie}})
 const dispatch=iso=>(f.mf.getWorker()).then(worker=>worker.scheduled({scheduledTime:new Date(iso),cron:'* * * * *'}))
 const tick=async iso=>{
  if(!injected&&iso==='2026-11-02T15:02:00Z'){
   injected=true
   // Storage-edge failure only: production has no fault injection door.
   await f.db.prepare("CREATE TRIGGER synthetic_schedule_record_unavailable BEFORE UPDATE OF failure_at ON pane_post_schedules BEGIN SELECT RAISE(FAIL,'synthetic-pane-1'); END").run()
   try{
    assert.equal((await dispatch(iso)).outcome,'exception','The platform receives the persistence failure')
    const current=await (await get('/api/pane')).json()
    assert.deepEqual(current.live.site.blogPosts.map(row=>row.content.slug),['later-safe'])
    assert.equal(current.schedules.history.filter(event=>event.kind==='post-unpublished').length,1)
    assert.equal((await get('/site/recipes/first-safe')).status,404,'A committed expiry reaches durable reads even on a failed sweep')
    assert.equal((await get('/site/recipes/later-safe')).status,200,'A committed later publication reaches durable reads even on a failed sweep')
    assert.doesNotMatch(await (await get('/site')).text(),/Scheduled workshop promotion/,'Other completed sweeps reconcile durable banners before surfacing the error')
   }finally{await f.db.prepare('DROP TRIGGER synthetic_schedule_record_unavailable').run()}
  }
  assert.equal((await dispatch(iso)).outcome,'ok')
 }
 try{
  cookie=(await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Scheduling owner'})).headers.get('set-cookie').split(';')[0]
  await f.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  await invalidatedSchedules({post,get,tick,expiry:true})
  assert.equal(injected,true,'The failing sweep was exercised')
 }finally{await f.mf.dispose()}
})

test('owner WXR comment transfers preserve private reviewed metadata, explicit release and erasure fences',async()=>{
 const address=n=>['synthetic-pane-'+n,'example.test'].join(String.fromCharCode(64))
 const origin='https://pane.example.test',mail=[],outbound=[],f=await runtime({now:Date.parse('2026-10-15T16:00:00Z'),bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL:'false',MAIL_PROVIDER:'sendgrid',MAIL_API_KEY:'synthetic-pane-7'},observeOutbound:request=>outbound.push(request.url),outboundService:async request=>{assert.equal(new URL(request.url).origin,'https://api.sendgrid.com');mail.push(await request.json());return new Response(null,{status:202})}})
 let owner,moderator
 const call=(path,input,cookie=owner,headers={})=>f.request(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json',...headers},body:JSON.stringify(input)})
 const get=(path,cookie=owner)=>f.request(origin+path,{headers:{Cookie:cookie??''}})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 try{
  const first=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Transfer owner'},'');owner=first.headers.get('set-cookie').split(';')[0]
  await f.request(origin+'/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'));site.blogs=[{id:'news',prefix:'news',title:'News',comments:false,pageSize:10}]
  const initial=await ok(await call('/api/pane/prepare',{site}));await ok(await call('/api/pane/publish',{revision:initial.id}))
  let saved=await ok(await call('/api/pane/posts/save',{base:initial.id,blog:'news',byline:'Workshop owner',content:{slug:'story',title:'Native story',body:'A native story.'}})),post=saved.posts[0]
  saved=await ok(await call('/api/pane/posts/submit',{base:saved.base,id:post.id}));await ok(await call('/api/pane/posts/publish',{base:saved.base,id:post.id,review:saved.posts[0].review}))
  await ok(await call('/api/pane/roles/invite',{email:address(2),displayName:'Moderator',roles:['comment-moderator']}))
  const text=mail.at(-1).content.find(part=>part.type==='text/plain').value,confirmed=await call('/auth/confirm',{token:new URL(text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');moderator=confirmed.headers.get('set-cookie').split(';')[0]
  const source=await readFile('fixtures/imports/comment-transfer.xml','utf8'),input={source,post:post.id,sourcePost:'wxr-7'}
  assert.equal((await get('/api/pane/comments/export','')).status,401)
  assert.equal((await get('/api/pane/comments/export',moderator)).status,403)
  assert.equal((await get('/api/pane/comments/export')).status,400,'Private export requires fresh sign-in')
  for(const verb of ['import-review','import-apply','release-import'])assert.equal((await call('/api/pane/comments/'+verb,input,moderator)).status,403)
  assert.equal((await call('/api/pane/comments/import-review',input,owner,{Origin:'https://foreign.invalid'})).status,403)
  const plan=await ok(await call('/api/pane/comments/import-review',input));assert.equal(plan.comments.length,4);assert.deepEqual(await ok(await get('/api/pane/comments')),[])
  const shape=row=>[row.name,row.email,row.website,row.body,row.state,row.created_at,!!row.parent]
  const expected=[['Visitor & friend',address(10),'https://example.org/visitor','Kept <script>alert(1)</script> & text','approved','2025-02-03T14:15:16.000Z',false],['Thread writer',address(10),'','A preserved reply','approved','2025-02-04T15:16:17.000Z',true],['Pending visitor',address(12),'','Not approved','pending','2025-02-05T16:17:18.000Z',false],['Held visitor',address(13),'','Held as spam','spam','2025-02-06T17:18:19.000Z',false]]
  assert.deepEqual(plan.comments.map(shape),expected);assert.equal(plan.comments[1].parent,plan.comments[0].id)
  for(const bad of [{...input,fingerprint:'wrong'},{...input,source:source+' ',fingerprint:plan.fingerprint}])assert.equal((await call('/api/pane/comments/import-apply',bad)).status,400)
  for(const badSource of [source.replace('<wp:comment_parent>10</wp:comment_parent>','<wp:comment_parent>999</wp:comment_parent>'),source.replace('<wp:comment_approved>spam','<wp:comment_approved>trash'),source.replace('2025-02-03 14:15:16','not-a-date'),source.replace('2025-02-03 14:15:16','2025-02-30 14:15:16')])assert.equal((await call('/api/pane/comments/import-review',{...input,source:badSource})).status,400)
  assert.deepEqual(await ok(await get('/api/pane/comments')),[])
  const before=outbound.length,result=await ok(await call('/api/pane/comments/import-apply',{...input,fingerprint:plan.fingerprint}));assert.equal(result.imported,4)
  const imported=await ok(await get('/api/pane/comments'));assert.deepEqual(imported.map(shape),expected);assert.deepEqual(imported.map(row=>row.import_pending),[1,1,1,1]);assert.equal(imported[1].parent,imported[0].id)
  assert.ok(!(await (await get('/site/news/story','')).text()).includes('Kept &lt;script'))
  await ok(await call('/api/pane/comments/approve',{ids:[imported[0].id]},moderator));assert.ok(!(await (await get('/site/news/story','')).text()).includes('Kept &lt;script'),'Moderation cannot bypass owner release')
  await ok(await call('/api/pane/comments/release-import',{ids:result.ids}));assert.equal(outbound.length,before,'Import and release send no outbound requests')
  const html=await (await get('/site/news/story','')).text();assert.match(html,/Kept &lt;script&gt;/);assert.match(html,/comment-replies[\s\S]*A preserved reply/);for(const hidden of ['Not approved','Held as spam',address(10),'<script>alert(1)</script>'])assert.ok(!html.includes(hidden))
  assert.equal((await call('/api/pane/comments/import-apply',{...input,fingerprint:plan.fingerprint})).status,400)
  let signIn
  const native=createOperatorAuth({clock:()=>Date.parse('2026-10-15T16:00:00Z'),db:f.db,config:{...settings,origin,local:false},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{signIn=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
  const signed=await call('/auth/confirm',{token:new URL(signIn.text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')},'');owner=signed.headers.get('set-cookie').split(';')[0]
  const exported=await get('/api/pane/comments/export');assert.equal(exported.status,200);assert.equal(exported.headers.get('cache-control'),'no-store')
  const wxr=await exported.text(),{XMLParser,XMLValidator}=await import('fast-xml-parser');assert.equal(XMLValidator.validate(wxr),true)
  const parsed=new XMLParser({parseTagValue:false,trimValues:false}).parse(wxr).rss.channel.item['wp:comment'];assert.deepEqual(parsed.map(row=>[row['wp:comment_author'],row['wp:comment_author_email'],row['wp:comment_content'],row['wp:comment_approved'],row['wp:comment_parent']]),[['Visitor & friend',address(10),'Kept <script>alert(1)</script> & text','1','0'],['Thread writer',address(10),'A preserved reply','1','1'],['Pending visitor',address(12),'Not approved','0','0'],['Held visitor',address(13),'Held as spam','spam','0']])
  assert.deepEqual(parsed.map(row=>row['wp:comment_date_gmt']),['2025-02-03 14:15:16','2025-02-04 15:16:17','2025-02-05 16:17:18','2025-02-06 17:18:19'])
  const privacy=await ok(await call('/api/pane/privacy/export',{email:address(10)}));assert.deepEqual(privacy.comments.map(shape),expected.slice(0,2))
  const erased=await ok(await call('/api/pane/privacy/erase',{email:address(10),confirm:'erase-person-data'}));assert.equal(erased.erasedComments,2);assert.equal(erased.backupFence,true)
  assert.equal((await call('/api/pane/comments/import-review',input)).status,400,'An erased source cannot be reimported')
  const retained=await ok(await get('/api/pane/comments'));assert.equal((await call('/api/pane/comments/import-review',{source:wxr,post:post.id,sourcePost:origin+'/site/news/story'})).status,400,'The downloaded private WXR cannot resurrect erased comments');assert.deepEqual(await ok(await get('/api/pane/comments')),retained,'Refused archive replay changes no remaining comment')
  const after=await (await get('/api/pane/comments/export')).text();assert.ok(!after.includes(address(10)));assert.ok(!after.includes('A preserved reply'))
  const activity=await ok(await get('/api/pane/activity'));assert.ok(activity.some(row=>row.action==='comment.import'&&row.actor==='Transfer owner'));assert.ok(activity.some(row=>row.action==='comment.import-release'&&row.actor==='Transfer owner'));assert.ok(!JSON.stringify(activity).includes(address(10)))
 }finally{await f.mf.dispose()}
})

test('EXPORT-001: an owner downloads the public site and serves its pages, posts, items and assets on a plain file server',async()=>{
 const {createServer}=await import('node:http')
 const {once}=await import('node:events')
 const {mkdir,mkdtemp,rm,writeFile}=await import('node:fs/promises')
 const {dirname,extname,resolve,sep}=await import('node:path')
 const {unzipSync}=await import('fflate')
 const {parse}=await import('parse5')
 const {origin}=await import('./runtime.mjs')
 const f=await runtime({assets:true,isolatedLive:true})
 let owner,server,directory
 const path='/app/sites/export'
 const get=(target,cookie=owner)=>f.request(target,{headers:{Cookie:cookie??''}})
 const call=(target,input,cookie=owner)=>f.request(target,{method:'POST',headers:{Origin:origin,Cookie:cookie??'','Content-Type':'application/json'},body:JSON.stringify(input)})
 const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
 const state=()=>get('/api/pane').then(ok)
 try{
  const boot=await call('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Export owner'},'')
  assert.equal(boot.status,303,boot.status===303?'':await boot.text());owner=boot.headers.get('set-cookie').split(';')[0]
  assert.equal((await f.request('/setup',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})).status,303)
  const signedOut=await get(path,'');assert.equal(signedOut.status,303);assert.match(signedOut.headers.get('location'),/^\/signin/)
  assert.equal((await get(path)).status,404)

  let delivered
  const auth=createOperatorAuth({db:f.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async mail=>{delivered=mail;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin,Cookie:owner}}),{email:'export-admin@example.test',displayName:'Export admin',role:'admin'})
  const adminToken=new URL(delivered.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const admin=(await call('/auth/confirm',{token:adminToken},'')).headers.get('set-cookie').split(';')[0]

  const png=await readFile('public/brand/icon-192.png')
  const privatePng=await readFile('public/brand/icon-512.png')
  const webp=await readFile('public/site/tile-brightside.webp')
  const font=await readFile('tests/fonts/synthetic-pane.woff')
  const image={src:'data:image/png;base64,'+png.toString('base64'),width:192,height:192,decorative:false,alt:'Workshop photograph'}
  const responsive={...image,renditions:[{src:'data:image/webp;base64,'+webp.toString('base64'),width:189,height:192}]}
  const secretImage={...image,width:512,height:512,src:'data:image/png;base64,'+privatePng.toString('base64')}
  const imagePage=(image,caption)=>({body:image.alt+'\n'+caption,sections:[{id:'photos',kind:'text',ratio:'1:1',blocks:[{id:'photo',kind:'image',text:image.alt,caption,image,column:1,span:12,row:1,order:0}]}]})
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
  const about=site.pages.find(page=>page.slug==='about')
  Object.assign(about,imagePage(responsive,'A finished chair'),{id:'about',slug:'studio/about'})
  about.sections[0].blocks[0].link={href:'/site/services'}
  Object.assign(site.pages.find(page=>page.slug==='services'),imagePage(secretImage,'Protected photograph'),{title:'Private service title',access:{mode:'members'}})
  site.pages.push({slug:'vault/notes',title:'Private folder title',body:'Private folder details',folder:'Vault'})
  site.pages.push({slug:'hours/map',title:'Direct-link directions',body:'The side entrance is on Cedar Street.',hidden:true})
  const home=site.pages.find(page=>page.slug==='home')
  home.links=[{label:'Studio notes',url:'/site/news'},{label:'Browse the catalog',url:origin+'/site/catalog'},{label:'About the studio',url:'/site/old-about'},{label:'Directions',url:'/site/hours/map'},{label:'Private service title',url:'/site/services'},{label:'Private folder title',url:'/site/vault/notes'}]
  home.searchBox=true
  site.access={mode:'open',title:'Private site',message:'Private notice',folders:{Vault:{mode:'members'}},members:[]}
  site.redirects=[{from:'/site/old-about',to:'/site/studio/about',status:301}]
  site.blogs=[{id:'news',prefix:'news',title:'Studio notes',comments:false,pageSize:1}]
  const brandImage={src:image.src,width:image.width,height:image.height}
  site.brand={logo:brandImage,favicon:brandImage,social:brandImage}
  const fontId='font-0b87ead6-c730-49d5-8d2a-013f6ca5deed'
  site.styles={heading:fontId,fonts:[{id:fontId,name:'Export fixture font',format:'woff',data:font.toString('base64')}]}
  const pdf=Buffer.from('%PDF-1.4\nPublic studio guide\n%%EOF')
  const privatePdf=Buffer.from('%PDF-1.4\nPrivate studio guide\n%%EOF')
  const file='47f18062-412b-4a3a-bc02-707a6799085d'
  site.libraryFiles=[[file,'studio-guide.pdf',pdf],['d08e88ba-4a34-4137-91f6-4d4d32e14232','private-guide.pdf',privatePdf]].map(([id,name,bytes])=>({id,name,type:'application/pdf',size:bytes.length,data:bytes.toString('base64')}))

  const initial=await ok(await call('/api/pane/prepare',{site}))
  assert.equal((await get(path)).status,404)
  assert.doesNotMatch(await (await get('/app/sites')).text(),/Download static website/)
  await ok(await call('/api/pane/publish',{revision:initial.id}))
  assert.match(await (await get('/app/sites')).text(),/href="\/app\/sites\/export" download>Download static website/)
  assert.doesNotMatch(await (await get('/app/sites',admin)).text(),/Download static website/)
  assert.equal((await get(path,admin)).status,403)

  const longCategory='🪑'.repeat(36)
  const post=async(slug,extra={},publish=true)=>{
   const row=await ok(await call('/api/pane/posts/save',{base:(await state()).draft.id,blog:'news',byline:'Studio team',authorSlug:'studio',categories:['Café & Care','.',longCategory],tags:['Workshop'],excerpt:'Stories from the studio.',content:{slug,title:slug,body:'A story from the workshop.'},...extra}))
   const id=row.posts.at(-1).id
   if(publish){
    const reviewed=await ok(await call('/api/pane/posts/submit',{base:row.base,id}))
    await ok(await call('/api/pane/posts/publish',{base:reviewed.base,id,review:reviewed.posts.find(post=>post.id===id).review}))
   }
   return id
  }
  const second=await post('earlier-story')
  const chair=await post('chair-story',{featuredImage:responsive,content:{slug:'chair-story',title:'The restored chair',...postBody(image,{post:second,file})}})
  await post('private-draft-post',{},false)
  await ok(await call('/api/pane/comments/settings',{blog:'news',enabled:'on',approval:'on'}))
  const comment=async message=>{
   const id=crypto.randomUUID(),fields=new FormData()
   for(const [key,value] of Object.entries({idempotency:id,name:'Studio visitor',email:'private-commenter@example.test',message,'cf-turnstile-response':'synthetic-pane-3:'+createHash('sha256').update('comment:'+chair).digest('hex')}))fields.set(key,value)
   assert.equal((await f.request('/site/news/chair-story',{method:'POST',headers:{Origin:origin},body:fields})).status,303)
   return id
  }
  const approvedComment=await comment('A public comment on the restoration')
  await comment('A pending private comment')
  await ok(await call('/api/pane/comments/approve',{ids:[approvedComment]}))

  const collection=async(action,input)=>ok(await call('/api/pane/collections'+action,{base:(await state()).draft.id,...input}))
  await collection('/schema',{id:'catalog',prefix:'catalog',title:'Catalog',fields:[{id:'image',label:'Photo',type:'image'},{id:'details',label:'Details',type:'text'}]})
  await collection('/items/save',{collection:'catalog',id:'chair',slug:'chair',title:'Oak chair',values:{image:responsive,details:'A freshly restored oak chair.'}})
  await collection('/items/publish',{collection:'catalog',id:'chair'})
  await collection('/items/save',{collection:'catalog',id:'private',slug:'private-draft-item',title:'Private draft item',values:{details:'Private item detail'}})
  const current=(await state()).draft
  current.site.pages.find(page=>page.slug==='home').body='Private current page edits'
  current.site.pages.push({slug:'private-draft-page',title:'Private draft page',body:'Private page details'})
  const draft=await ok(await call('/api/pane/prepare',{site:current.site,base:current.id}))

  const download=await get(path+'?revision='+encodeURIComponent(draft.id))
  assert.equal(download.status,200,download.ok?'':await download.text())
  assert.equal(download.headers.get('content-type'),'application/zip')
  assert.equal(download.headers.get('content-disposition'),'attachment; filename="pane-static-website.zip"')
  assert.equal(download.headers.get('cache-control'),'private, no-store')
  const entries=unzipSync(new Uint8Array(await download.arrayBuffer()))
  const html=Object.entries(entries).filter(([name])=>name.endsWith('.html')).map(([,bytes])=>Buffer.from(bytes).toString()).join('\n')
  assert.doesNotMatch(html,/Private current page edits|Private draft item|private-draft|Private page details|Private service title|Private folder (?:title|details)|Protected photograph|A pending private comment|private-commenter@example\.test|<form|pane-tracker|pane-turnstile/)
  assert.ok(!Object.values(entries).some(bytes=>Buffer.from(bytes).equals(privatePng)||Buffer.from(bytes).equals(privatePdf)))
  assert.ok(!Object.keys(entries).some(name=>/\/services\/|vault\/notes|private-draft/.test(name)))
  const studioMarkup=Buffer.from(entries['site/studio/about/index.html']).toString()
  assert.match(studioMarkup,/<img[^>]*alt="Workshop photograph"/,'A public image survives removal of its protected destination')
  assert.doesNotMatch(studioMarkup,/\/site\/services/,'The original protected destination is absent from export markup')

  await mkdir('.cache',{recursive:true})
  directory=await mkdtemp(resolve('.cache/static-website-'))
  const root=resolve(directory,'download')
  for(const [name,bytes] of Object.entries(entries)){
   const file=resolve(root,name)
   assert.ok(file.startsWith(root+sep),'ZIP entries stay in their extraction directory')
   await mkdir(dirname(file),{recursive:true});await writeFile(file,bytes)
  }
  const types={'.html':'text/html','.css':'text/css','.png':'image/png','.webp':'image/webp','.pdf':'application/pdf','.woff':'font/woff','.woff2':'font/woff2','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml'}
  server=createServer(async(request,response)=>{
   const pathname=new URL(request.url,'http://localhost').pathname
   const file=resolve(directory,'.'+decodeURIComponent(pathname.endsWith('/')?pathname+'index.html':pathname))
   if(!file.startsWith(root+sep)){response.writeHead(404).end();return}
   try{const bytes=await readFile(file);response.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream'}).end(bytes)}
   catch{response.writeHead(404).end()}
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  const base=new URL('http://127.0.0.1:'+server.address().port+'/download/')
  const pending=[base],visited=new Map()
  function follow(value,source){
   assert.ok(!value?.startsWith(origin),'The export does not depend on the original Pane server')
   if(!value||value.startsWith('#')||value.startsWith('data:')||/^(https?:|tel:|mailto:)/.test(value))return
   const linked=new URL(value,source);linked.hash=''
   assert.ok(linked.href.startsWith(base.href),'Link stays under the static mount: '+linked.href)
   assert.equal(linked.search,'','Static links and assets use ordinary file URLs')
   pending.push(linked)
  }
  function cssLinks(css,url){for(const match of css.matchAll(/url\(["']?([^'")]+)["']?\)/g))follow(match[1],url)}
  function htmlLinks(node,url){
   const imageMeta=node.tagName==='meta'&&node.attrs.some(attr=>['property','name'].includes(attr.name)&&['og:image','twitter:image'].includes(attr.value))
   for(const attr of node.attrs??[]){
    if(['src','href'].includes(attr.name)||imageMeta&&attr.name==='content')follow(attr.value,url)
    if(attr.name==='srcset')for(const value of attr.value.split(','))follow(value.trim().split(/\s+/)[0],url)
   }
   if(node.tagName==='style')cssLinks(node.childNodes[0]?.value??'',url)
   for(const child of node.childNodes??[])htmlLinks(child,url)
  }
  for(const url of pending){
   if(visited.has(url.href))continue
   const response=await fetch(url);assert.equal(response.status,200,url.href)
   const type=response.headers.get('content-type'),bytes=Buffer.from(await response.arrayBuffer())
   visited.set(url.href,{type,bytes})
   if(type==='text/html')htmlLinks(parse(bytes.toString()),url)
   if(type==='text/css')cssLinks(bytes.toString(),url)
  }
  for(const [route,marker] of [['','Made to last'],['site/studio/about/index.html','A finished chair'],['site/news/index.html','earlier-story'],['site/news/chair-story/index.html','Decorating celebration cakes'],['site/catalog/chair/index.html','A freshly restored oak chair.'],['site/hours/map/index.html','Direct-link directions']]){
   assert.ok(visited.get(new URL(route,base).href)?.bytes.toString().includes(marker),route+' was followed from the exported home')
  }
  assert.ok([...visited.keys()].some(url=>url.includes('/category/')),'Unicode blog archive links work')
  assert.ok([...visited].some(([url,entry])=>url.includes('/category/')&&entry.bytes.toString().includes('<h1>'+longCategory+'</h1>')),'Long categories unpack into reachable files')
  assert.match(visited.get(new URL('site/news/chair-story/index.html',base).href).bytes.toString(),/A public comment on the restoration/)
  for(const [type,expected] of [['image/png',png],['image/webp',webp],['application/pdf',pdf],['font/woff',font]])assert.ok([...visited.values()].some(entry=>entry.type===type&&entry.bytes.equals(expected)),type+' bytes served')
  for(const route of ['site/services/index.html','site/vault/notes/index.html','site/news/private-draft-post/index.html','site/catalog/private-draft-item/index.html'])assert.equal((await fetch(new URL(route,base))).status,404)

  const live=(await state()).live
  const closed=await ok(await call('/api/pane/prepare',{site:{...live.site,access:{...live.site.access,mode:'coming-soon'}},base:draft.id}))
  await ok(await call('/api/pane/publish',{revision:closed.id}))
  assert.equal((await get(path)).status,404)
  assert.doesNotMatch(await (await get('/app/sites')).text(),/Download static website/)
  const protectedHome={...live.site,pages:live.site.pages.map(page=>page.slug==='home'?{...page,access:{mode:'members'}}:page)}
  const reopened=await ok(await call('/api/pane/prepare',{site:protectedHome,base:closed.id}))
  await ok(await call('/api/pane/publish',{revision:reopened.id}))
  const publicCopy=await get(path)
  assert.equal(publicCopy.status,200,publicCopy.ok?'':await publicCopy.text())
  const publicFiles=unzipSync(new Uint8Array(await publicCopy.arrayBuffer()))
  const publicHome=Buffer.from(publicFiles['index.html']).toString()
  assert.match(publicHome,/site\/studio\/about\/index\.html/)
  assert.doesNotMatch(publicHome,/Made to last|Welcome to Cedar Street Studio|Direct-link directions/)
  assert.match(Buffer.from(publicFiles['site/studio/about/index.html']).toString(),/<a class="public-brand"[^>]*href="\.\.\/\.\.\/\.\.\/index\.html"><img /)
  assert.match(Buffer.from(publicFiles['site/news/index.html']).toString(),/<a class="public-brand" href="\.\.\/\.\.\/index\.html">/)
  assert.ok(publicFiles['site/hours/map/index.html'],'Pages hidden from menus remain directly accessible')
  await ok(await call('/api/pane/publication-revoke',{revision:reopened.id,confirm:'revoke-publication'}))
  assert.equal((await get(path)).status,404)
 }finally{
  if(server?.listening)await new Promise((done,fail)=>server.close(error=>error?fail(error):done()))
  if(directory)await rm(directory,{recursive:true,force:true})
  await f.mf.dispose()
 }
})
