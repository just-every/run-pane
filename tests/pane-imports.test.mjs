import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {parseFragment} from 'parse5'
import {crawlEdge,sourceOrigin} from './import-crawl-edge.mjs'
import {runtime,origin,settings,exportData,migrate,restore} from './runtime.mjs'
import {gzipSync} from 'node:zlib'
import {enquiries,exportXml,posts,redirectsCsv,scheduled} from './move-in-company.mjs'
import {keyAgent} from './agent-door/own-keys.mjs'
import {createOperatorAuth} from '../src/modules/operator-auth/index.mjs'
let f,owner,member,verifiedCapture
const edge=crawlEdge()
const outboundRequests=[]
const source=await readFile('fixtures/imports/migration-report.json','utf8')
const call=(action,body,cookie=owner)=>f.request('/api/pane/import/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie??''},body:JSON.stringify(body)})
const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
const data=async()=>ok(await f.request('/api/pane',{headers:{Cookie:owner}}))
before(async()=>{
 f=await runtime({outboundService:edge.fetch,observeOutbound:request=>outboundRequests.push(request.url)})
 const boot=await f.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'synthetic-pane-1'})})
 assert.equal(boot.status,303);owner=boot.headers.get('set-cookie').split(';')[0]
 await f.request('/setup',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
 let mail
 const auth=createOperatorAuth({db:f.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{mail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 await auth.invite(new Request(origin+'/auth/invite',{method:'POST',headers:{Origin:origin,Host:new URL(origin).host,Cookie:owner}}),{email:'synthetic-pane-2@example.test',displayName:'synthetic-pane-2',role:'member'})
 const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
 const session=await f.request('/auth/confirm',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token})});assert.equal(session.status,303);member=session.headers.get('set-cookie').split(';')[0]
})
after(async()=>{await f?.mf.dispose()})

test('migration preflight reports complete typed inventory, exceptions, old URLs, form destinations and history without writes',async()=>{
 const before=await data(),plan=await ok(await call('dry-run',{source}))
 assert.deepEqual(await data(),before)
 const r=plan.report;assert.equal(r.phase,'preflight');assert.equal(r.counts.page.source,6);assert.equal(r.counts.page.planned,5)
 for(const state of ['approved','pending','spam'])assert.equal(r.counts['comment:'+state].source,1)
 for(const kind of ['post','media','product','form','unsupported','collection-item','event','gallery'])assert.equal(r.counts[kind].source,1)
 assert.equal(r.inventory.find(item=>item.oldUrl==='https://synthetic-pane-1.example/about').target,'/site/about')
 assert.ok(r.inventory.filter(item=>item.target===null).every(item=>item.reason))
 assert.match(r.inventory.find(item=>item.kind==='media').reason,/not fetched/)
 assert.equal(r.inventory.find(item=>item.kind==='form').destination,'mailto:synthetic-pane-1@example.test')
 assert.match(r.history.join(' '),/Traffic and sales analytics history stays/)
})

test('reviewed apply reconciles the stored draft, lists dangling post links and reopens the retained report',async()=>{
 const plan=await ok(await call('dry-run',{source})),before=await data()
 for(const input of [{source,fingerprint:'wrong'},{source:source+' ',fingerprint:plan.fingerprint}])assert.equal((await call('apply',input)).status,400)
 assert.deepEqual(await data(),before)
 const job=await ok(await call('apply',{source,fingerprint:plan.fingerprint}));assert.equal(job.state,'completed')
 const r=job.report;for(const [kind,count] of Object.entries(r.counts))assert.equal(count.applied,count.planned,kind);assert.equal(r.counts.page.applied,r.counts.page.planned);assert.equal(r.counts.post.applied,0);assert.equal(r.counts.comment.applied,0)
 assert.ok(r.failures.some(issue=>issue.id==='inventory-0'&&issue.check==='link'&&issue.reason.includes('/skipped')))
 assert.ok(r.failures.some(issue=>issue.check==='heading'));assert.ok(r.failures.some(issue=>issue.check==='list'));assert.ok(r.failures.some(issue=>issue.check==='inline-image'))
 const saved=await ok(await call('dry-run',{job:job.id,source:'ignored'}));assert.deepEqual(saved.report,r)
 const state=await data();assert.equal(state.live,before.live);assert.equal(state.draft.id,r.revision)
 const replay=await ok(await call('apply',{source,fingerprint:plan.fingerprint}));assert.equal(replay.id,job.id)
 // The recheck observes native changes, rather than echoing the requested write.
 const changed={...state.draft.site,pages:state.draft.site.pages.map((page,index)=>index===0?{...page,body:'A different native body'}:page)}
 await f.db.prepare('UPDATE pane_revisions SET site=? WHERE id=?').bind(JSON.stringify(changed),r.revision).run()
 const mismatch=await ok(await call('dry-run',{job:job.id}));assert.ok(mismatch.report.failures.some(issue=>issue.check==='text'));assert.equal(mismatch.report.ok,false)
 await f.db.prepare('UPDATE pane_revisions SET site=? WHERE id=?').bind(JSON.stringify(state.draft.site),r.revision).run()
 await ok(await call('undo',{job:job.id}));assert.equal((await data()).draft?.id??null,before.draft?.id??null)
 const undone=await ok(await call('dry-run',{job:job.id}));assert.equal(undone.report.phase,'undone');assert.equal(undone.report.counts.page.applied,0)
})

test('native site JSON imports retain background placement and its library image',async()=>{
 const png=await readFile('public/brand/icon-192.png')
 const image={src:'data:image/png;base64,'+png.toString('base64'),width:192,height:192,decorative:true}
 const backgroundImage={asset:'workshop-photo',x:20,y:70,opacity:45}
 const media=[{id:backgroundImage.asset,name:'Workshop photo',image}]
 const source=JSON.stringify({
  schemaVersion:1,name:'Workshop',description:'Furniture repair',media,
  pages:[{slug:'home',title:'Home',body:'Work made to last.',sections:[
   {id:'hero',kind:'text',backgroundImage,blocks:[{id:'intro',kind:'text',text:'Work made to last.'}]},
  ]}],
 })
 const plan=await ok(await call('dry-run',{source}))
 assert.deepEqual(plan.site.media,media)
 assert.deepEqual(plan.site.pages[0].sections[0].backgroundImage,backgroundImage)
 assert.equal(plan.report.counts.page.planned,1)
 // What such a file sets for the whole website is said before anyone approves it.
 assert.equal(plan.report.summary.settings,undefined)
 const more=await ok(await call('dry-run',{source:JSON.stringify({...JSON.parse(source),analytics:{vane:{origin:'https://counter.example.test',site:'x1'}},redirects:[{from:'/pay',to:'https://pay.example.test/',status:302}],
  goals:[{name:'Paid',type:'outbound',target:'pay.example.test'}],analyticsCampaigns:['spring'],inquiryNotice:true,automations:{timeZone:'UTC',banners:[{id:'sale',text:'Half price',start:'2030-01-01T09:00',end:'2030-01-02T09:00'}]}})}))
 assert.deepEqual(more.report.summary.settings,['Analytics scripts, with addresses at counter.example.test','Conversion goals: Paid','Campaign names in reports: spring',
  'Forwarded addresses: 1, with addresses at pay.example.test','Planned announcements: Half price','Email to the owner about each new inquiry'])
 const job=await ok(await call('apply',{source,fingerprint:plan.fingerprint}))
 const {draft}=await data()
 assert.equal(draft.id,job.report.revision)
 assert.deepEqual(draft.site,plan.site)
 await ok(await call('undo',{job:job.id}))
})

test('documented WXR inventories 100 posts and 50 comments by state while applying only supported unpublished pages',async()=>{
 const wxr=await readFile('fixtures/imports/wordpress.xml','utf8'),plan=await ok(await call('dry-run',{source:wxr})),r=plan.report
 assert.equal(r.counts.post.source,100);assert.equal(r.counts.comment.source,50);assert.equal(r.counts['comment:approved'].source,17);assert.equal(r.counts['comment:pending'].source,17);assert.equal(r.counts['comment:spam'].source,16)
 assert.equal(r.counts.page.planned,2);assert.equal(r.counts.page.exceptions,2);assert.match(r.inventory.find(item=>item.kind==='page'&&item.targetSlug==='home').reason,/Imported headings, lists and inline links/);assert.equal(r.counts.media.source,102);assert.equal(r.counts.author.source,1);assert.equal(r.counts.taxonomy.source,1);assert.equal(r.counts.form.source,1);assert.equal(r.inventory.find(item=>item.kind==='form').destination,'mailto:synthetic-pane-7@example.test')
 assert.ok(r.inventory.some(item=>item.kind==='comment'&&item.fields.parent==='1'))
 assert.equal(plan.site.pages[0].body,'Welcome Read About or the guide.');assert.equal(plan.site.pages[1].body,'Our story & studio.')
 assert.match(plan.site.pages[0].importedHtml,/<a href="\/site\/about">About<\/a>/)
 assert.match(plan.site.pages[0].importedHtml,/<a href="https:\/\/example.org\/guide">/)
 const before=await data(),job=await ok(await call('apply',{source:wxr,fingerprint:plan.fingerprint}))
 assert.equal(job.report.counts.page.applied,2);assert.equal(job.report.counts.post.applied,0);assert.equal((await data()).live,before.live);assert.equal(job.report.failures.some(issue=>issue.id==='wxr-1'&&issue.reason.startsWith('Dangling internal target:')),false,'An external media path cannot shadow a valid internal page target')
 const basePreview='/preview/'+job.report.revision
 for(const path of [basePreview,basePreview+'/home']){
  const preview=await f.request(path,{headers:{Cookie:owner}})
  assert.equal(preview.status,200)
  const html=await preview.text()
  assert.match(html,/<h1>Welcome<\/h1>/)
  const href=html.match(/<a href="([^"]+)">About<\/a>/)?.[1]
  assert.ok(href)
  assert.equal(new URL(href,origin+path).pathname,basePreview+'/about')
 }
 assert.equal(job.report.failures.some(issue=>['rendered-text','rendered-heading','rendered-list'].includes(issue.check)),false)
 assert.ok(job.report.failures.some(issue=>issue.check==='rendered-document-text'&&/without a published-page capture/.test(issue.reason)))
 await ok(await call('undo',{job:job.id}))
})

test('captured Wix sitemap and RSS preserve the source inventory and explicitly report unverified live crawl',async()=>{
 const capture=await readFile('fixtures/imports/wix.json','utf8'),plan=await ok(await call('dry-run',{source:capture})),r=plan.report
 assert.equal(r.counts.page.source,3);assert.equal(r.counts.page.planned,2);assert.equal(r.counts.post.source,1)
 assert.ok(r.inventory.some(item=>item.id==='crawl-authority'&&/Ownership has not been verified/.test(item.reason)))
 const job=await ok(await call('apply',{source:capture,fingerprint:plan.fingerprint}));assert.equal(job.report.counts.page.applied,2)
 assert.ok(job.report.failures.some(issue=>issue.check==='link'&&issue.reason.includes('/missing')))
 for(const check of ['rendered-image','rendered-button','rendered-document-text','redirect'])assert.ok(job.report.failures.some(issue=>issue.check===check),check)
 for(const check of ['rendered-text','rendered-heading','rendered-list'])assert.equal(job.report.failures.some(issue=>issue.check===check),false,check)
 const about=await f.request('/preview/'+job.report.revision+'/about',{headers:{Cookie:owner}})
 assert.match(await about.text(),/<h2>About<\/h2><ul><li>One<\/li><li>Two<\/li><\/ul>/)
 await ok(await call('undo',{job:job.id}))
})

test('Webflow, Framer and Durable captures are reconciled separately with every collection CSV field retained as an exception',async()=>{
 for(const [provider,rows] of [['webflow',3],['framer',2],['durable',0]]){
  const capture=await readFile('fixtures/imports/'+provider+'.json','utf8'),plan=await ok(await call('dry-run',{source:capture})),r=plan.report
  assert.equal(r.counts['collection-item'].source,rows,provider);assert.equal(r.counts['collection-item'].planned,0)
  if(rows){const collection=r.inventory.filter(item=>item.kind==='collection-item');assert.equal(collection[0].fields.Description,'First, second');assert.equal(collection[1].fields.Description,'Quoted "care"\nsecond line');assert.equal(collection[0].fields.Price,'19.95');assert.ok(collection.every(item=>/no collection destination/.test(item.reason)))}
  const job=await ok(await call('apply',{source:capture,fingerprint:plan.fingerprint}));assert.equal(job.report.counts.page.applied,2);assert.equal(job.report.counts['collection-item'].applied,0)
  await ok(await call('undo',{job:job.id}))
 }
})

test('source readers refuse entity declarations, malformed exports, cross-origin captures, duplicate URLs and lossy CSV rows',async()=>{
 const snapshot=JSON.parse(await readFile('fixtures/imports/webflow.json','utf8'))
 const invalid=[JSON.stringify({...snapshot,token:'synthetic-pane-1'}),'<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss>&x;</rss>','<rss><broken></rss>','<rss><channel/></rss>',JSON.stringify({...snapshot,documents:[{url:'https://other.example/',html:'x'}]}),JSON.stringify({...snapshot,documents:[snapshot.documents[0],snapshot.documents[0]]}),JSON.stringify({...snapshot,collections:[{name:'Invalid',csv:'Name,Name\na,b'}]}),JSON.stringify({...snapshot,collections:[{name:'Invalid',csv:'Name,Slug\none'}]})]
 const before=await data();for(const source of invalid)assert.equal((await call('dry-run',{source})).status,400,source.slice(0,80));assert.deepEqual(await data(),before)
})

test('retained migration reports remain private to the applying owner or admin and same-origin sessions',async()=>{
 const privateSource=source+'\n'
 const plan=await ok(await call('dry-run',{source:privateSource})),job=await ok(await call('apply',{source:privateSource,fingerprint:plan.fingerprint}))
 assert.equal((await call('dry-run',{job:job.id},member)).status,403);assert.equal((await call('dry-run',{job:job.id},'')).status,401)
 const foreign=await f.request('/api/pane/import/dry-run',{method:'POST',headers:{Origin:'https://other.example',Cookie:owner,'Content-Type':'application/json'},body:JSON.stringify({job:job.id})});assert.equal(foreign.status,403)
 await ok(await call('undo',{job:job.id}))
})

test('unsupported-only WXR retains an exception inventory without inventing a native draft',async()=>{
 const source='<rss xmlns:wp="http://wordpress.org/export/1.2/"><channel><title>synthetic-pane-9</title><wp:wxr_version>1.2</wp:wxr_version><item><title>Only a post</title><wp:post_type>post</wp:post_type><wp:post_id>1</wp:post_id></item></channel></rss>'
 const before=await data(),plan=await ok(await call('dry-run',{source}));assert.equal(plan.site,null);assert.equal(plan.report.counts.post.source,1);assert.equal(plan.report.counts.post.planned,0)
 const job=await ok(await call('apply',{source,fingerprint:plan.fingerprint}));assert.equal(job.report.counts.page.applied,0);assert.equal(job.report.counts.post.applied,0);assert.equal(job.report.ok,false)
 assert.deepEqual((await data()).revisions,before.revisions)
 const report=await ok(await call('dry-run',{job:job.id}));assert.deepEqual(report.report,job.report)
 await ok(await call('undo',{job:job.id}))
})

test('native JSON custom home and separately declared links keep their rendering semantics in the fidelity report',async()=>{
 const native=JSON.parse(await readFile('fixtures/static-site.json','utf8'));native.name='synthetic-pane-native';native.home='about';native.pages[0].body='Literal <script>synthetic-pane-1</script> stays text.';native.pages[0].links=[{label:'About',url:'/site'},{label:'Guide',url:'https://example.org/guide'}]
 const source=JSON.stringify(native),plan=await ok(await call('dry-run',{source})),job=await ok(await call('apply',{source,fingerprint:plan.fingerprint}))
 assert.equal(job.report.ok,true,JSON.stringify(job.report.failures));assert.equal(plan.report.inventory.find(item=>item.title===native.pages[1].title).target,'/site')
 const preview=await f.request('/preview/'+job.report.revision+'/home',{headers:{Cookie:owner}});assert.equal(preview.status,200);const html=await preview.text();assert.match(html,/Literal &lt;script&gt;synthetic-pane-1&lt;\/script&gt; stays text/);assert.doesNotMatch(html,/<script>synthetic-pane-1/)
 await ok(await call('undo',{job:job.id}))
})


test('malformed source references stay visible as exceptions without preventing reviewed import and undo',async()=>{
 const captured=JSON.parse(await readFile('fixtures/imports/wix.json','utf8'))
 captured.documents[0].html+='<a href="http://[">Broken link</a><img src="http://[" alt="Broken image"><img alt="Missing source"><p>Broken \uDC00\uDC00 characters</p>'
 const source=JSON.stringify(captured),before=await data(),plan=await ok(await call('dry-run',{source}))
 assert.deepEqual(await data(),before)
 const exceptions=plan.report.inventory.filter(item=>item.id.startsWith('document-0-reference-'))
 assert.equal(exceptions.length,3)
 assert.equal(exceptions.filter(item=>item.kind==='media').length,2)
 assert.equal(plan.report.counts.media.source,3)
 assert.ok(exceptions.some(item=>item.reason==='Invalid link URL: http://['))
 assert.ok(exceptions.some(item=>item.reason==='Invalid image URL: http://['))
 assert.ok(exceptions.some(item=>item.reason==='Image has no source URL.'))
 assert.match(plan.report.inventory.find(item=>item.id==='document-0').reason,/Invalid link URL/)
 assert.ok(plan.site.pages.some(page=>/Broken [^<]+ characters/.test(page.importedHtml)),'Broken characters stay in the page instead of stopping the import')
 const job=await ok(await call('apply',{source,fingerprint:plan.fingerprint}))
 assert.equal(job.report.counts.page.applied,2)
 assert.equal(job.report.failures.filter(issue=>issue.id==='document-0'&&issue.check==='source-reference').length,3)
 assert.equal((await data()).live,before.live)
 assert.deepEqual((await ok(await call('dry-run',{job:job.id}))).report,job.report)
 await ok(await call('undo',{job:job.id}))
 assert.equal((await data()).draft?.id??null,before.draft?.id??null)
})


test('a controlled published Wix crawl proves DNS ownership before capture and retains exact-source proof through reviewed apply and undo',async()=>{
 const before=await data(),outbound=edge.requests.length
 const challenge=await ok(await call('crawl-challenge',{origin:sourceOrigin,provider:'wix'}))
 assert.equal(challenge.record.name,'_pane-import.synthetic-pane-1.example.com')
 assert.equal(edge.requests.length,outbound,'Creating a challenge does not fetch the source')
 const input={challenge:challenge.challenge,confirm:'crawl-source'}
 assert.equal((await call('crawl',input)).status,400,'Missing domain control is refused')
 assert.equal(edge.requests.length,outbound)
 edge.proof=challenge.record.value
 const captured=await ok(await call('crawl',input)),plan=captured.plan
 verifiedCapture=captured
 assert.equal(plan.report.crawl.origin,sourceOrigin)
 assert.equal(plan.report.inventory.some(item=>item.id==='crawl-authority'),false)
 assert.equal(plan.report.counts.page.source,4)
 assert.equal(plan.report.counts.page.planned,3)
 assert.equal(plan.report.counts.post.source,1)
 assert.match(plan.report.inventory.find(item=>item.oldUrl===sourceOrigin+'/missing').reason,/HTTP 404/)
 assert.ok(edge.requests.some(request=>request.url===sourceOrigin+'/discovered'))
 assert.ok(edge.requests.every(request=>request.method==='GET'&&!request.cookie&&!request.authorization))
 assert.deepEqual(await data(),before,'Capturing creates no revision or import job')
 const forged=await ok(await call('dry-run',{source:captured.source+' '}))
 assert.equal(forged.report.crawl,undefined,'Changing any byte removes the verified receipt')
 assert.ok(forged.report.inventory.some(item=>item.id==='crawl-authority'))
 const sourceRequests=edge.requests.length
 const job=await ok(await call('apply',{source:captured.source,fingerprint:plan.fingerprint}))
 assert.equal(job.report.counts.page.applied,3)
 assert.equal(job.report.counts.post.applied,0)
 assert.equal(job.report.crawl.origin,sourceOrigin)
 assert.equal((await data()).live,before.live)
 assert.deepEqual((await ok(await call('dry-run',{job:job.id}))).report,job.report)
 await ok(await call('undo',{job:job.id}))
 assert.equal((await data()).draft?.id??null,before.draft?.id??null)
 assert.equal(edge.requests.length,sourceRequests,'Review, apply, reopen and undo never fetch again')
 const activity=await ok(await f.request('/api/pane/activity',{headers:{Cookie:owner}}))
 assert.ok(activity.some(item=>item.action==='import.crawl'&&item.subject==='crawl:'+captured.receipt.hash))
 assert.ok(activity.some(item=>item.subject==='api:import/crawl'&&item.action==='api.POST.200'))
})

test('crawl consent and authority refuse unsafe origins, altered challenges, members and scoped tokens before outbound work',async()=>{
 const before=edge.dnsRequests.length
 for(const origin of ['http://synthetic-pane-1.example.com','https://127.0.0.1','https://[::1]','https://localhost','https://synthetic-pane-1.internal','https://synthetic-pane-1.example.com:8443','https://synthetic-pane-1.example.com/path','https://user:synthetic-pane-1@synthetic-pane-1.example.com'])assert.equal((await call('crawl-challenge',{origin,provider:'wix'})).status,400,origin)
 assert.equal((await call('crawl-challenge',{origin:sourceOrigin,provider:'wix'},member)).status,403)
 assert.equal((await call('crawl-challenge',{origin:sourceOrigin,provider:'wix'},'')).status,401)
 const challenge=await ok(await call('crawl-challenge',{origin:sourceOrigin,provider:'wix'}))
 assert.equal((await call('crawl',{challenge:challenge.challenge})).status,400)
 assert.equal((await call('crawl',{challenge:challenge.challenge+'x',confirm:'crawl-source'})).status,400)
 assert.equal((await call('crawl',{challenge:challenge.challenge,confirm:'crawl-source'},member)).status,403)
 const token=await ok(await f.request('/api/pane/tokens/create',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({name:'synthetic-pane-1',scopes:['imports:write']})}))
 const response=await f.request('/api/pane/import/crawl-challenge',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+token.token},body:JSON.stringify({origin:sourceOrigin,provider:'wix'})})
 assert.equal(response.status,403)
 assert.equal(edge.dnsRequests.length,before)
})

test('controlled crawls refuse private DNS and source redirects without contacting another origin',async()=>{
 for(const mode of ['127.0.0.1','10.0.0.1','100.64.0.1','169.254.169.254','172.16.0.1','192.168.0.1','198.18.0.1','::1','::ffff:127.0.0.1','2001:db8::1','fc00::1','fe80::1','redirect']){
  const challenge=await ok(await call('crawl-challenge',{origin:sourceOrigin,provider:'durable'}))
  edge.proof=challenge.record.value;edge.address=mode==='redirect'?'93.184.215.14':mode;edge.redirect=mode==='redirect'
  const before=edge.requests.length,response=await call('crawl',{challenge:challenge.challenge,confirm:'crawl-source'})
  assert.equal(response.status,400)
  const error=await response.json();assert.match(error.error,mode==='redirect'?/HTTP 302.*redirects are not followed/:/public Internet addresses/)
  assert.equal(edge.requests.length-before,mode==='redirect'?1:0)
 }
 edge.address='93.184.215.14';edge.redirect=false
})


test('verified capture receipts survive installation archive restore and report reads grant no further network authority',async()=>{
 const archive=await exportData(f.db)
 const destination=await runtime({outboundService:()=>{throw Error('Restored report unexpectedly requested the network')}})
 try{
  const result=await restore(destination.db,archive)
  assert.equal(result.phase,'complete')
  let mail
  const auth=createOperatorAuth({db:destination.db,config:{...settings,origin,local:true},clientIp:()=> '127.0.0.1',mailSender:{send:async message=>{mail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
  await auth.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL,returnTo:'/app'})
  const token=new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')
  const signed=await destination.request('/auth/confirm',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token})})
  assert.equal(signed.status,303);const cookie=signed.headers.get('set-cookie').split(';')[0]
  const plan=await ok(await destination.request('/api/pane/import/dry-run',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({source:verifiedCapture.source})}))
  assert.equal(plan.report.crawl.origin,sourceOrigin)
  assert.equal(plan.report.crawl.verifiedAt,verifiedCapture.receipt.verifiedAt)
  assert.equal(plan.report.inventory.some(item=>item.id==='crawl-authority'),false)
 }finally{await destination.mf.dispose()}
})


test('imported page bodies preserve semantic headings, nested lists, anchors and inline destinations while scripts, media and widgets stay inert',async()=>{
 const source=await readFile('fixtures/imports/rich-page.json','utf8'),plan=await ok(await call('dry-run',{source})),before=await data()
 const job=await ok(await call('apply',{source,fingerprint:plan.fingerprint}))
 assert.equal((await data()).live,before.live)
 for(const check of ['rendered-text','rendered-link','rendered-heading','rendered-list','anchor'])assert.equal(job.report.failures.some(issue=>issue.check===check),false,check)
 assert.ok(job.report.failures.some(issue=>issue.check==='rendered-image'))
 assert.ok(job.report.failures.some(issue=>issue.check==='rendered-formatting'))
 assert.ok(job.report.failures.some(issue=>issue.check==='rendered-document-text'),'Matching body text must not conceal extra visible page framing')
 const preview=await f.request('/preview/'+job.report.revision+'/home',{headers:{Cookie:owner}}),html=await preview.text()
 for(const pattern of [/<h1 id="welcome">Welcome<\/h1>/,/<strong>bold<\/strong>/,/<em>clear<\/em>/,/<ol start="3"><li>One<\/li><li>Two<ul><li>Nested<\/li><\/ul><\/li><\/ol>/,/<blockquote>Original quote<\/blockquote>/,/<a href="\.\/about#hours" target="_blank" rel="noopener noreferrer">Visit hours<\/a>/,/<a href="sms:\+13035550100">Text<\/a>/,/<figcaption>Source caption<\/figcaption>/])assert.match(html,pattern)
 assert.doesNotMatch(html,/<img[^>]+unfetchable|<iframe|<script>window\.syntheticPane|onclick=/)
 assert.match(html,/<span role="img" aria-label="Source alt"><\/span>/)
 const editor=await f.request('/app?page=home',{headers:{Cookie:owner}})
 const editorHtml=await editor.text();assert.match(editorHtml,/<textarea id="page-text" readonly/)
 assert.equal((editorHtml.match(/id="page-text"/g)??[]).length,1,'Source IDs cannot shadow workspace controls')
 assert.match(editorHtml,/id="pn-imported-page-text"/)
 const edit=await f.request('/app/prepare',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:job.report.revision,slug:'home','page.home.body':'Replace structured content silently'})})
 assert.equal(edit.status,400)
 assert.equal((await data()).draft.id,job.report.revision)
 await ok(await call('undo',{job:job.id}))
})

test('Squarespace XML and captured pages combine in Moves with a reviewed URL map and a private semantic draft',async()=>{
 const old='https://synthetic-pane-squarespace.example',headers={Origin:origin,Cookie:owner}
 const entry=(id,type,slug,path,body,status='publish',metadata='')=>`<item><title>${slug}</title><link>${old}${path}</link><wp:post_id>${id}</wp:post_id><wp:post_type>${type}</wp:post_type><wp:post_name>${slug}</wp:post_name><wp:status>${status}</wp:status><content:encoded><![CDATA[${body}]]></content:encoded>${metadata}</item>`
 const xml=`<rss xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Synthetic florist</title><link>${old}</link><language>en-US</language><wp:wxr_version>1.2</wp:wxr_version>
 ${entry(1,'page','welcome','/','<p><a href="/xml-only">Incomplete XML home</a></p><div class="sqs-block sqs-block-form"><form action="/legacy-enquiry"><button>Legacy submit</button></form></div>')}
 ${entry(2,'page','studio','/old-studio/','<p>Incomplete XML studio</p><div class="sqs-block sqs-block-form"><form action="/old-studio-signup"><button>Studio signup</button></form></div>','publish','<wp:postmeta><wp:meta_key>legacy-layout</wp:meta_key><wp:meta_value>grid</wp:meta_value></wp:postmeta>')}
 ${entry(3,'page','press','/press','<h2>Press kit</h2><p><a href="/">Florist home</a></p><div class="sqs-block sqs-block-newsletter"><form action="/press-opt-in"><button>Legacy press signup</button></form></div>')}
 ${entry(4,'post','story','/news/story','<p>Blog source</p>')}
 ${entry(5,'page','private','/private','<h2>Unpublished source</h2>','draft')}
 ${entry(6,'page','updates','/updates','<h2>Studio updates</h2>')}
 ${entry(7,'page','home','/home','<h2>At home with flowers</h2>')}
 </channel></rss>`
 const capture={origin:old,sitemap:'<urlset>'+['/','/old-studio','/flowers/care','/press','/press/?ref=menu','/unavailable','/news/story'].map(path=>`<url><loc>${old}${path}</loc></url>`).join('')+'</urlset>',documents:[
  {url:old+'/',title:'Published homepage',html:'<header>Old site navigation</header><main><div class="sqs-block html-block sqs-block-html" data-block-type="2"><h1>Seasonal flowers</h1><p><a href="/old-studio?ref=home#hours">Visit the studio</a> or read <a href="/flowers/care">flower care</a>. <a href="/unavailable">Old resources</a>.</p></div><div class="sqs-block sqs-block-form"><form action="/legacy-enquiry"><button>Legacy submit</button></form></div><div class="sqs-block sqs-block-gallery"><img data-src="/gallery/roses.jpg" alt="Roses">Old gallery</div><div class="sqs-block sqs-block-calendar">Old calendar</div><script>window.syntheticPane=true</script></main>'},
  {url:old+'/old-studio',title:'Published studio',html:'<main><h2 id="hours">Studio hours</h2><p>Tuesdays and Fridays.</p></main>'},
  {url:old+'/flowers/care',title:'Flower care',html:'<header>Old site navigation</header><div id="page"><h3>Fresh stems</h3><p><a href="/">Florist home</a></p></div>'},
  {url:old+'/news/story',title:'Published blog story',html:'<main><h2>Blog story</h2><form action="/story-signup"><button>Story signup</button></form></main>'},
  {url:old+'/updates',title:'Published updates',html:'<main><iframe src="/newsletter">Signup widget</iframe></main>'}
 ]}
 const fixture=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
 const mutate=(path,input)=>f.request('/api/pane/'+path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(input)})
 const live=await ok(await mutate('prepare',{site:fixture}))
 await ok(await mutate('publish',{revision:live.id}))
 const before=await data(),outbound=outboundRequests.length,liveHtml=await (await f.request('/site')).text()
 assert.equal(before.live.id,live.id)

 const moves=await f.request('/app/moves',{headers:{Cookie:owner}})
 assert.equal(moves.status,200)
 assert.match(await moves.text(),/<form method="post" action="\/app\/import\/dry-run" enctype="multipart\/form-data"[^>]*>[\s\S]*?Squarespace XML export[\s\S]*?Squarespace capture JSON/)
 const upload=(snapshot,cookie=owner,requestOrigin=origin)=>{
  const body=new FormData()
  body.set('squarespaceExport',new File([xml],'squarespace.xml',{type:'application/xml'}))
  if(snapshot)body.set('squarespaceCapture',new File([JSON.stringify(snapshot)],'capture.json',{type:'application/json'}))
  return f.request('/app/import/dry-run',{method:'POST',headers:{Origin:requestOrigin,Cookie:cookie},body})
 }
 assert.equal((await upload(capture,member)).status,403)
 assert.equal((await upload(capture,owner,'https://other-installation.example')).status,403)
 assert.equal((await upload(undefined)).status,400)
 const foreign=await upload({...capture,origin:'https://other.example',documents:[],sitemap:'<urlset><url><loc>https://other.example/</loc></url></urlset>'})
 assert.equal(foreign.status,400)
 assert.match((await foreign.json()).error,/same source origin/)
 assert.equal((await upload({...capture,documents:[...capture.documents,{...capture.documents[1],url:old+'/old-studio/'}]})).status,400)

 const review=await upload(capture)
 assert.equal(review.status,200,await review.clone().text())
 const reviewHtml=await review.text()
 assert.match(reviewHtml,/Review your move-in/)
 assert.match(reviewHtml,/old-studio\/<\/code>[^<]*Target: <code>\/site\/studio<\/code>/)
 assert.match(reviewHtml,/Other source URLs <code>https:\/\/synthetic-pane-squarespace\.example\/old-studio<\/code>/)
 assert.match(reviewHtml,/Other source URLs <code>https:\/\/synthetic-pane-squarespace\.example\/press\/\?ref=menu<\/code>/)
 assert.match(reviewHtml,/\/home<\/code>[^<]*Target: <code>\/site\/home<\/code>/)
 assert.match(reviewHtml,/\/flowers\/care<\/code>[^<]*Target: <code>\/site\/flowers\/care<\/code>/)
 assert.match(reviewHtml,/Sitemap URL has no captured HTML or XML page body\./)
 for(const type of ['form','gallery','calendar','iframe','newsletter'])assert.match(reviewHtml,new RegExp('Squarespace '+type+' block was skipped'))
 assert.match(reviewHtml,/Old form destination: <code>\/legacy-enquiry<\/code>/)
 assert.match(reviewHtml,/Old form destination: <code>\/old-studio-signup<\/code>/)
 assert.match(reviewHtml,/Old form destination: <code>\/story-signup<\/code>/)
 assert.match(reviewHtml,/Old form destination: <code>\/press-opt-in<\/code>/)
 assert.match(reviewHtml,/XML site fields[\s\S]*?native mapping \(language\)\./)
 assert.match(reviewHtml,/XML fields on studio[\s\S]*?native mapping \(wp:postmeta\)\./)
 assert.match(reviewHtml,/Different XML body content remains in the export: visible text, links\./)
 assert.match(reviewHtml,/\/gallery\/roses\.jpg<\/code>[\s\S]*?Media was not fetched/)
 assert.match(reviewHtml,/No imported page matches this internal link/)
 assert.match(reviewHtml,/No published HTML was captured for this page\. This page uses its XML export body\./)
 assert.match(reviewHtml,/Captured HTML was skipped\. No supported visible body remains\. This page uses its XML export body\./)
 assert.deepEqual(await data(),before,'Review creates no draft or import job')

 const fingerprint=reviewHtml.match(/name="fingerprint" value="([^"]+)"/)[1]
 const [sourceField]=parseFragment(reviewHtml.match(/<textarea hidden name="source">[\s\S]*?<\/textarea>/)[0]).childNodes
 const source=sourceField.childNodes[0].value
 assert.equal(JSON.parse(source).exportXml,xml)
 const altered=JSON.stringify({...JSON.parse(source),exportXml:xml.replace('Press kit','Altered press kit')})
 assert.equal((await call('apply',{source:altered,fingerprint})).status,400)
 const applied=await f.request('/app/import/apply',{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({source,fingerprint})})
 assert.equal(applied.status,303,await applied.clone().text())
 assert.match(applied.headers.get('location'),/^\/app\/moves\?notice=/)

 const state=await data(),job=state.imports[0],saved=await ok(await call('dry-run',{job:job.id})),report=saved.report
 assert.equal(report.revision,state.draft.id)
 assert.equal(report.counts.page.source,8)
 assert.equal(report.counts.page.planned,6)
 assert.equal(report.counts.page.applied,6)
 assert.equal(report.counts.post.applied,0)
 assert.equal(report.inventory.find(item=>item.oldUrl===old+'/private').target,null)
 assert.deepEqual(report.inventory.find(item=>item.target==='/site/studio').oldUrlAliases,[old+'/old-studio'])
 assert.deepEqual(report.inventory.find(item=>item.target==='/site/press').oldUrlAliases,[old+'/press/?ref=menu'])
 assert.ok(report.inventory.some(item=>item.kind==='form'&&item.destination==='/press-opt-in'&&/newsletter block was skipped/.test(item.reason)))
 assert.equal(report.inventory.filter(item=>item.kind==='form'&&item.destination==='/legacy-enquiry').length,1)
 assert.deepEqual(report.failures.filter(issue=>['rendered-heading','rendered-link','link','anchor'].includes(issue.check)).map(issue=>issue.reason),[
  'The rendered draft is missing the source destination: '+old+'/unavailable',
  'Dangling internal target: '+old+'/unavailable'
 ])
 const preview='/preview/'+report.revision
 assert.equal((await f.request(preview)).status,303)
 assert.equal((await f.request(preview,{headers:{Cookie:member}})).status,403)
 const home=await f.request(preview,{headers:{Cookie:owner}}),homeHtml=await home.text()
 assert.equal(home.status,200)
 assert.match(homeHtml,/<h1>Seasonal flowers<\/h1>/)
 assert.doesNotMatch(homeHtml,/Legacy submit|Old gallery|Old calendar|Old site navigation|Incomplete XML|window\.syntheticPane/)
 assert.match(homeHtml,/<span>Old resources<\/span>/)
 const studioHref=homeHtml.match(/href="([^"]+)">Visit the studio/)[1]
 const studioUrl=new URL(studioHref,origin+preview)
 assert.equal(studioUrl.search,'?ref=home')
 assert.equal(studioUrl.hash,'#hours')
 const studio=await f.request(studioUrl.pathname+studioUrl.search,{headers:{Cookie:owner}})
 assert.equal(studio.status,200)
 assert.match(await studio.text(),/<h2 id="hours">Studio hours<\/h2>/)
 const care=await f.request(preview+'/flowers/care',{headers:{Cookie:owner}})
 assert.equal(care.status,200)
 const careHtml=await care.text()
 assert.match(careHtml,/<h3>Fresh stems<\/h3>[\s\S]*?<a href="\.\.\/home-2">Florist home<\/a>/)
 assert.doesNotMatch(careHtml,/Old site navigation/)
 const press=await f.request(preview+'/press',{headers:{Cookie:owner}})
 const pressHtml=await press.text()
 assert.match(pressHtml,/<h2>Press kit<\/h2>/)
 assert.doesNotMatch(pressHtml,/Legacy press signup|press-opt-in/)
 assert.deepEqual(state.live,before.live)
 assert.equal(await (await f.request('/site')).text(),liveHtml)
 assert.equal((await f.request('/site/studio')).status,404)
 assert.equal(outboundRequests.length,outbound,'Upload, review, apply and preview do not fetch the captured site')
 await ok(await call('undo',{job:job.id}))
 assert.equal((await data()).draft.id,before.draft.id)
})

test('a WordPress company keeps its posts, form, menu, search words, old addresses and past enquiries, and undo takes them back',async()=>{
 const xml=exportXml(),filesAt='https://old.tamarackhearth.example',envelope=JSON.stringify({format:'wordpress-export-v1',xml,redirects:redirectsCsv,filesAt})
 const packed=(action,body)=>f.request('/api/pane/import/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Content-Encoding':'gzip',Cookie:owner},body:gzipSync(JSON.stringify(body))})
 const messages=async()=>(await f.db.prepare("SELECT id,name,email,message,created_at,status,acknowledgment_status,follow_up_at FROM pane_messages WHERE json_extract(submission,'$.imported') IS NOT NULL").all()).results
 const plan=await ok(await packed('dry-run',{source:envelope}))
 assert.equal((await messages()).length,0,'A preview stores nothing')
 assert.equal(plan.report.counts.page.source,25);assert.equal(plan.report.counts.post.source,60);assert.equal(plan.report.enquiries.new,300)
 assert.equal((await ok(await packed('dry-run',{source:envelope,openSince:'2026-01-01'}))).report.enquiries.needsReply.count,enquiries.filter(old=>!old.spam).length,'Spam never needs a reply')
 assert.ok(plan.report.inventory.every(item=>item.target||item.reason),'Everything left behind has a reason')
 // A sales tool connected years ago would get every inquiry since. History is not one of them.
 await f.db.prepare("INSERT INTO pane_sales_tool(id,connection,address,secret,connected_at) VALUES(1,'synthetic','https://crm.example.com/in','{}','2000-01-01T00:00:00.000Z')").run()
 const outside=outboundRequests.length,job=await ok(await packed('apply',{source:envelope,fingerprint:plan.fingerprint}))
 assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM pane_enquiry_deliveries').first()).n,0)
 const {draft}=await data(),{site}=draft
 // Pages that were not public never become so, and nothing planned goes out by itself.
 assert.ok(!site.pages.some(page=>/handbook|property-managers-2032|holiday-hours/.test(page.slug)));assert.doesNotMatch(JSON.stringify(site),/4471|\[contact-form-7|\[season_banner/)
 assert.equal(site.blogPosts.length,posts.filter(post=>post.status==='publish').length)
 assert.ok(!site.blogPosts.some(post=>post.content.title===scheduled.title));assert.equal(site.posts.find(post=>post.content.title===scheduled.title).state,'draft')
 const contact=site.pages.find(page=>page.slug==='contact-us');assert.deepEqual(site.forms.find(form=>form.id===contact.formId).fields.map(field=>field.key+' '+field.type),['name text','email email','phone phone','service choice','message message'])
 // Every old message keeps its person, words and date, and nobody hears from us.
 const kept=await messages();assert.equal(kept.length,enquiries.length)
 for(const old of enquiries)assert.ok(kept.some(row=>row.email===old.email&&row.created_at===new Date(Math.floor(old.at/1000)*1000).toISOString()&&row.message.includes(old.message)&&row.status===(old.spam?'spam':'closed')&&row.acknowledgment_status==='not_requested'&&row.follow_up_at===null))
 assert.equal(outboundRequests.length,outside)
 // The words live in the inbox only, so erasing a person there is complete.
 const chunks=(await f.db.prepare("SELECT bytes FROM ik_d1_original_chunks WHERE job_id=? AND kind='artifact' ORDER BY original_key,ordinal").bind(job.id).all()).results,original=Buffer.from(chunks.map(row=>row.bytes).join(''),'base64').toString()
 assert.ok(original.includes('Certified sweeps for Duluth'));assert.ok(!enquiries.some(old=>old.email&&original.includes(old.email)))
 const saved=await ok(await call('dry-run',{job:job.id}));assert.equal(saved.report.enquiries.stored,300);assert.doesNotMatch(JSON.stringify(saved),new RegExp(enquiries[0].email,'i'))
 const erased=kept.find(row=>row.email);await ok(await f.request('/api/pane/messages/erase',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({id:erased.id})}))
 const replay=await ok(await packed('apply',{source:envelope,fingerprint:plan.fingerprint}));assert.equal(replay.id,job.id);assert.equal((await messages()).length,299)
 // The old site's later export comes from its new address. Only new messages are added.
 const late=exportXml({only:'flamingo_inbound',later:true}).replaceAll('https://www.tamarackhearth.example',filesAt),next=await ok(await packed('dry-run',{source:late}))
 assert.deepEqual([next.report.enquiries.new,next.report.enquiries.fromEarlierMove,next.report.enquiries.erased],[2,299,1])
 const added=await ok(await packed('apply',{source:late,fingerprint:next.fingerprint}));assert.equal((await messages()).length,301)
 assert.equal((await ok(await call('undo',{job:added.id}))).enquiries.removed,2)
 // Published, the site answers the old addresses. /mcp is the door for the owner's own agent, with or without a Business:
 // it takes only POST, /agents asks a stranger to sign in, and no old address can lead away from either.
 const stranger=await f.request('/agents');assert.equal(stranger.headers.get('x-robots-tag'),'noindex');assert.match(await stranger.text(),/Sign in to see agent work\./)
 await ok(await f.request('/api/pane/publish',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({revision:draft.id})}))
 const leads=async path=>{const response=await f.request(path,{redirect:'manual'});return response.headers.get('location')?.replace(origin,'')??response.status}
 const post=posts.find(post=>post.status==='publish')
 for(const [from,to] of [['/contact-us/','/site/contact-us'],['/CONTACT-US?utm_source=card','/site/contact-us?utm_source=card'],['/?page_id=140','/site/contact-us'],[post.path,'/site/blog/'+post.slug],['/?p='+post.postId,'/site/blog/'+post.slug],['/feed/','/site/blog/feed.xml'],['/wp-content/uploads/2024/a-300x200.jpg',filesAt+'/wp-content/uploads/2024/a-300x200.jpg'],['/crew-handbook/',404],['/reviews',404],['/mcp',405],['/agents',200]])assert.equal(await leads(from),to,from)
 const services=await (await f.request('/site/prices')).text();assert.match(services,/<title>Prices - Tamarack Hearth &amp; Chimney<\/title>/)
 // An agent changes one price. The list and the links stay.
 const {operators:[{id:operatorId}],generation}=await ok(await f.request('/api/pane/publishers',{headers:{Cookie:owner}}))
 const grant=await ok(await f.request('/api/pane/publishers/create',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({name:'Copy',operatorId,generation,policy:'autonomous',days:7,schedule:false,rollback:false,forms:false,media:false,upkeep:false,pages:false})}))
 const agent=(path,body)=>f.request('/api/pane/'+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+grant.token},...(body?{body:JSON.stringify(body)}:{})})
 const copy=await ok(await agent('pages')),prices=copy.site.pages.find(page=>page.slug==='prices'),home=copy.site.pages.find(page=>page.slug==='home')
 assert.equal((await agent('prepare',{version:copy.version,site:{pages:[{slug:'home',body:'Only this.'}]}})).status,403,'Links cannot be written away')
 assert.ok(home.body.includes('\n\n'))
 const change=await ok(await agent('prepare',{version:copy.version,site:{pages:[{slug:'prices',body:prices.body.replace('$95','$105 a visit')+'\n\nCash or card.'}]}}))
 await ok(await agent('publish',{version:change.version,revision:change.id}))
 const changed=await (await f.request('/site/prices')).text();assert.match(changed,/<li>Second flue: \$105 a visit<\/li>/);assert.match(changed,/<p>Cash or card\.<\/p>/)
})

test('a Squarespace studio keeps its front page, journal and old addresses, and hears what its export leaves out',async()=>{
 const old='https://www.driftwoodstudio.example',block=html=>`<div class="sqs-layout sqs-grid-12"><div class="sqs-block html-block sqs-block-html"><div class="sqs-html-content">${html}</div></div></div>`
 const item=(id,type,link,title,html,more='')=>`<item><title>${title}</title><link>${link}</link><content:encoded><![CDATA[${block(html)}]]></content:encoded><wp:post_id>${id}</wp:post_id><wp:post_type>${type}</wp:post_type><wp:post_name>${link.split('/').at(-1)}</wp:post_name><wp:status>publish</wp:status><pubDate>Tue, 03 Sep 2030 16:00:00 +0000</pubDate><dc:creator>ana@driftwoodstudio.example</dc:creator>${more}</item>`
 const xml=`<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:wp="http://wordpress.org/export/1.2/"><channel><title>Driftwood Studio</title><link>${old}</link><wp:wxr_version>1.2</wp:wxr_version><wp:base_site_url>${old}</wp:base_site_url><wp:author><wp:author_id>1</wp:author_id><wp:author_login>ana@driftwoodstudio.example</wp:author_login><wp:author_display_name>Ana Reyes</wp:author_display_name></wp:author>`+
  item(1,'page','/classes','Classes','<h1>Classes</h1><p>Every class is for every body [bring socks]. Come ten minutes early and wear what you would nap in. <a href="/s/Prices.pdf">Prices</a></p>')+
  item(2,'page','/home','Home','<h1>Breathe out</h1><p>A small studio by the river with twelve mats, five teachers and a kettle that is always on.</p><img src="https://images.squarespace-cdn.com/content/v1/1/river+light.jpg" alt="River light">')+
  item(3,'page','/contact','Contact','<h1>Say hello</h1>')+
  item(4,'post','/journal/2030/9/3/first-class','Your first class','<p>Bring nothing.</p><img src="https://images.squarespace-cdn.com/content/v1/1/mats.jpg" alt="">','<category domain="category" nicename="studio-life"><![CDATA[Studio life]]></category><category domain="post_tag" nicename="home-practice"><![CDATA[home practice]]></category>')+
  '<item><title>Journal</title><wp:post_id>9001</wp:post_id><wp:post_type>nav_menu_item</wp:post_type><wp:status>publish</wp:status><wp:menu_order>1</wp:menu_order><category domain="nav_menu" nicename="main-menu"><![CDATA[Main menu]]></category><wp:postmeta><wp:meta_key>_menu_item_type</wp:meta_key><wp:meta_value>custom</wp:meta_value></wp:postmeta><wp:postmeta><wp:meta_key>_menu_item_url</wp:meta_key><wp:meta_value>/journal</wp:meta_value></wp:postmeta></item></channel></rss>'
 const before=await data(),source=JSON.stringify({format:'wordpress-export-v1',xml,filesAt:'https://heron-tulip.squarespace.example',redirects:'/new -> /classes 301\n/blog/[name] -> /journal/[name] 301\n/prices.pdf -> /s/Prices.pdf 302\n/instagram -> https://social.example/driftwood 302\n'})
 const plan=await ok(await call('dry-run',{source})),reason=text=>plan.report.inventory.find(item=>item.title===text)?.reason??''
 assert.match(reason('What Squarespace leaves out of its export'),/forms and the messages they received, calendar events/);assert.match(reason('Contact'),/only a few words/)
 const job=await ok(await call('apply',{source,fingerprint:plan.fingerprint})),{draft}=await data(),{site}=draft
 assert.equal(site.home,'home');assert.match(site.pages.find(page=>page.slug==='classes').body,/\[bring socks\]/)
 assert.equal(site.blogs[0].title,'Journal');assert.equal(site.posts[0].publishAt?.slice(0,10)??site.blogPosts[0].publishedAt?.slice(0,10),'2030-09-03')
 assert.doesNotMatch(JSON.stringify(site),/ana@|ana-driftwoodstudio/,'A login never becomes a public address')
 await ok(await f.request('/api/pane/publish',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({revision:draft.id})}))
 const leads=async path=>(await f.request(path,{redirect:'manual'})).headers.get('location')?.replace(origin,'')
 for(const [from,to] of [['/','/site'],['/home','/site'],['/classes','/site/classes'],['/journal','/site/blog'],['/journal?format=rss','/site/blog/feed.xml'],['/journal/2030/9/3/first-class','/site/blog/first-class'],['/journal/category/Studio+life','/site/blog/category/Studio%20life'],['/journal/tag/home%20practice','/site/blog/tag/home%20practice'],['/s/Prices.pdf','https://heron-tulip.squarespace.example/s/Prices.pdf'],['/new','/site/classes'],['/blog/2030/9/3/first-class','/site/blog/first-class'],['/blog/first-class','/site/blog/first-class'],['/prices.pdf','https://heron-tulip.squarespace.example/s/Prices.pdf'],['/instagram',undefined]])assert.equal(await leads(from),to,from)
 assert.deepEqual((await (await f.request('/site')).text()).match(/<h1.*?<\/h1>/g),['<h1>Breathe out</h1>'],'The front page never said Home');assert.ok(job.id&&before)
 // The owner's screens speak of the moved site as visitors see it, and what the move wrote can be saved again.
 const screen=async path=>(await f.request(path,{headers:{Cookie:owner}})).text(),editor=await screen('/app?page=home')
 assert.match(await screen('/app/posts'),/Your first class<\/strong><\/a><p>[^<]*· Published/);assert.match(await (await f.request('/site/blog/first-class')).text(),/>Sep 3, 2030<\/time>/)
 assert.doesNotMatch(editor,/already supplies Heading 1/);assert.match(editor,/<option value="" selected>Not chosen: dates show New York time<\/option>/)
 const menu=editor.match(/name="navigation\.main"[^>]*>([^<]*)</)[1].trim();assert.equal(menu,'Journal | /site/blog')
 const saved0=await ok(await f.request('/app/autosave',{method:'POST',headers:{Cookie:owner,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({base:draft.id,description:'Twelve mats by the river.','navigation.main':menu,'automation.timeZone':'','tag.plausible.category':'off','tag.meta.category':'off'})}))
 assert.equal(saved0.site.customCode,undefined,'Tags left off add no code');assert.doesNotMatch(await screen('/app/sites'),/custom code/i)
 assert.deepEqual(saved0.site.navigation.main,[{label:'Journal',url:'/site/blog'}]);assert.equal(saved0.site.automations,undefined,'Saving chooses no time zone')
 // Pictures and the PDF follow. Each fills the place it had, and nothing else gets in.
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',send=body=>call('place-files',body)
 const listed=async()=>ok(await f.request('/api/pane/import/files',{headers:{Cookie:owner}})),{pictures,pdfs,roomBytes}=await listed()
 assert.deepEqual(pictures.map(({places,here})=>[places,here]),[[['/site'],false],[['/site/blog/first-class'],false]]);assert.deepEqual(pdfs.map(row=>[row.places,row.here]),[[['/site/classes','/prices.pdf'],false]]);assert.ok(roomBytes>1000000)
 assert.match((await (await send({pictures:[{from:'https://elsewhere.example/x.png',src:png,width:1,height:1}]})).json()).error,/nothing imported here names/)
 const placed=await ok(await send({pictures:pictures.map(({from})=>({from,src:png,width:1,height:1,alt:'Mats by the window'})),pdfs:[{from:pdfs[0].from,data:Buffer.from('%PDF-1.4\nprices').toString('base64')}]}));assert.equal(placed.left,0)
 // The owner reads the whole draft before the yes: the list of posts, a post and the price sheet, and what no page answers.
 const draftAt=path=>f.request('/preview/'+placed.id+path,{headers:{Cookie:owner}}),listOf=await (await draftAt('/blog')).text()
 assert.match(listOf,/Your first class · Sep 3, 2030/);assert.match(await (await draftAt(listOf.match(/\/preview\/[^/]+(\/blog[^"]*first-class)"/)[1])).text(),/Bring nothing\./)
 assert.match(await (await draftAt((await (await draftAt('/classes')).text()).match(/\/preview\/[^/]+(\/files\/[^"]+)"/)[1])).text(),/^%PDF-/)
 const nowhere=await draftAt('/summer');assert.equal(nowhere.status,404);assert.match(await nowhere.text(),/visitors who follow a link to it read “Page not found”/)
 assert.doesNotMatch(await screen('/app/search'),/Broken internal link: \/site\/blog/)
 assert.doesNotMatch(await (await f.request('/site')).text(),/pane-image/,'A draft shows nothing');await ok(await f.request('/api/pane/publish',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({revision:placed.id})}))
 for(const [path,alt] of [['/site','River light'],['/site/blog/first-class','Mats by the window']]){
  const image=(await (await f.request(path)).text()).match(/<img src="([^"]*pane-image=old-[^"]*)"[^>]*alt="([^"]*)"/);assert.equal(image?.[2],alt,path)
  const shown=await f.request(new URL(image[1].replaceAll('&amp;','&'),origin).pathname+new URL(image[1].replaceAll('&amp;','&'),origin).search);assert.equal(shown.status,200);assert.equal(shown.headers.get('content-type'),'image/png')
  if(path==='/site')assert.equal((await f.request('/site/classes?pane-image='+image[1].match(/old-\w+/)[0]+'&width=0')).status,404,'Only where it stood')
 }
 const file=await leads('/prices.pdf');assert.match(file,/^\/site\/files\//);assert.equal(await leads('/s/Prices.pdf'),file);assert.match(await (await f.request('/site/classes')).text(),new RegExp(file));assert.match(await (await f.request(file)).text(),/^%PDF-/)
 // A later export is a whole site again. The review names what its draft would take away.
 const {note,...taken}=(await ok(await call('dry-run',{source:JSON.stringify({...JSON.parse(source),xml:xml.replace('Bring nothing.','Bring a friend.')})}))).report.summary.replaces
 assert.match(note,/takes the site that is here now away/);assert.deepEqual(taken,{pages:[],changed:[],posts:[],pictures:2,pdfs:1,forms:[],menu:false,redirects:1})
 // The owner can leave with it all: the file reads back as the same pages and posts, and its pictures and PDF are where it says.
 const download=cookie=>f.request('/api/pane/site/export',{headers:cookie?{Cookie:cookie}:{}})
 assert.equal((await download()).status,401);assert.equal((await download(member)).status,403);assert.equal((await download(owner)).status,400,'It holds commenters’ addresses, so it needs a recent sign-in')
 let mail
 const native=createOperatorAuth({db:f.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async message=>{mail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}})
 await native.requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL})
 const signed=await f.request('/auth/confirm',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')})})
 const exported=await download(signed.headers.get('set-cookie').split(';')[0]),leaving=await exported.text();assert.equal(exported.status,200,leaving);assert.equal(exported.headers.get('cache-control'),'no-store')
 const back=await ok(await call('dry-run',{source:leaving})),went=kind=>back.report.inventory.filter(row=>row.kind===kind).map(row=>row.title).sort()
 assert.deepEqual(went('page'),['Classes','Contact','Home']);assert.deepEqual(went('post'),['Your first class'])
 assert.match(leaving,/<wp:post_date_gmt>2030-09-03 16:00:00</);assert.match(leaving,/nicename="studio-life"/);assert.match(leaving,/domain="post_tag"/);assert.match(leaving,/<dc:creator>/)
 const kept=[...leaving.matchAll(/<wp:attachment_url>([^<]+)</g)].map(match=>new URL(match[1].replaceAll('&amp;','&')));assert.equal(kept.length,3)
 for(const {href} of kept)assert.ok([...leaving.matchAll(/<content:encoded>(.*?)<\/content:encoded>/gs)].some(([,html])=>html.includes('"'+href+'"')),'WordPress swaps an address it finds letter for letter: '+href)
 for(const {pathname,search} of kept)assert.equal((await f.request(pathname+search)).status,200,pathname+search)
 // The list of posts stands inside the same menu and footer as every page.
 const list=await (await f.request('/site/blog')).text();assert.match(list,/<nav class="public-menu-desktop"[^>]*>.*Journal/s);assert.match(list,/<footer class="public-footer">/);assert.match(list,/first-class">Your first class/)
 // Beside the button the owner reads where a changed link leads, and which old addresses a page takes with it.
 const live=(await data()).draft,propose=async change=>{await ok(await f.request('/api/pane/prepare',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({base:(await data()).draft.id,site:{...live.site,pages:live.site.pages.map(page=>page.slug==='classes'?change(page):page)}})}));return screen('/app/sites')}
 // A form for the whole website is not a change of the front page.
 const formed=await ok(await f.request('/api/pane/prepare',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({base:live.id,site:{...live.site,forms:[{id:'places',name:'Ask for a place',submit:'Send',confirmation:'Thank you.',fields:[{key:'mail',label:'Email',type:'email',required:true}]}],pages:live.site.pages.map(page=>page.slug==='contact'?{...page,formId:'places'}:page)}})}))
 const card=await screen('/app/sites');assert.ok(formed.id);assert.match(card,/<p class="state-changes">Changes <a href="\/app\?page=contact">Contact<\/a><\/p>/);assert.match(card,/Form on Contact: Pane’s own contact form → Ask for a place/)
 // A menu and a forwarded address are read with where they lead, which no preview shows.
 await ok(await f.request('/api/pane/prepare',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({base:formed.id,site:{...live.site,navigation:{...live.site.navigation,main:[{label:'Journal',url:'https://elsewhere.example.test/'},{label:'Mats',page:'classes'}]},redirects:[...live.site.redirects,{from:'/mats',to:'/site/classes',status:301}]}})}))
 const led=await screen('/app/sites');for(const line of ['Menu: Journal, /site/blog → Menu: Journal, https://elsewhere.example.test/','Menu: Mats → /site/classes','Forwarded address: /mats → /site/classes'])assert.ok(led.includes('<li>'+line+'</li>'),line)
 assert.doesNotMatch(led,/Also changed: /)
 // A post that a later import would bring, change or take away is read by name.
 const again=async change=>{const later=JSON.stringify({...JSON.parse(source),xml:change(xml)}),plan=await ok(await call('dry-run',{source:later})),job=await ok(await call('apply',{source:later,fingerprint:plan.fingerprint})),shown=await screen('/app/sites');await ok(await call('undo',{job:job.id}));return shown}
 assert.match(await again(xml=>xml.replace('Bring nothing.','Bring a friend.')),/<li>Changed post: Your first class\.[^<]*“Bring nothing\.” → “Bring a friend\.”/)
 const other=await again(xml=>xml.replace('/first-class</link>','/second-class</link>').replace('>first-class</wp:post_name>','>second-class</wp:post_name>').replace('>Your first class<','>Your second class<').replace('<wp:post_id>4<','<wp:post_id>5<'))
 assert.match(other,/<li>New post: Your second class, \/site\/blog\/second-class<\/li><li>Post no longer on the website: Your first class, \/site\/blog\/first-class<\/li>/)
 const relinked=await propose(page=>({...page,importedHtml:page.importedHtml.replace(/href="[^"]*\.pdf"/i,'href="https://elsewhere.example.test/list.pdf"')}))
 assert.match(relinked,/<li>Link on Classes: [^<]+, [^ ]+\.pdf → [^<]+, https:\/\/elsewhere\.example\.test\/list\.pdf<\/li>/);assert.doesNotMatch(relinked,/Also changed on Classes/)
 assert.match(await propose(page=>({...page,deleted:true})),/No longer on the website: Classes, \/site\/classes<\/li><li>These forwarded addresses led to Classes and then find nothing: [^<]*\/classes/)
 // Once that is published, a draft that brings the page back says where it was.
 await ok(await f.request('/api/pane/publish',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({revision:(await data()).draft.id})}))
 const offered=(await screen('/app?page=home')).match(/Available pages: ([^.]*)\./)[1];assert.match(offered,/page:contact/);assert.doesNotMatch(offered,/page:classes/,'A page in the trash is not offered for the menu')
 assert.match(await propose(page=>page),/<li>Back from the trash: Classes, \/site\/classes<\/li>/)
 await ok(await f.request('/api/pane/publish',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({revision:(await data()).draft.id})}))
 // Out of the trash it comes back as it went in, so its own link is put back after that.
 await propose(page=>page);await propose(page=>page)
 // A page the owner has closed since leaves as private, and once that is live the old address of its PDF opens nothing.
 const post=(path,body)=>f.request('/api/pane/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify(body)}),status=(xml,title)=>xml.split('<item>').find(row=>row.includes('<title><![CDATA['+title+']]>')).match(/<wp:status>(\w+)/)[1]
 const shut=(await data()).draft,closed=await ok(await post('prepare',{base:shut.id,site:{...shut.site,pages:shut.site.pages.map(page=>page.slug==='classes'?{...page,hidden:true}:page)}}))
 const later=await (await download(signed.headers.get('set-cookie').split(';')[0])).text();assert.deepEqual(['Home','Classes','Your first class'].map(title=>[status(leaving,title),status(later,title)]),[['publish','publish'],['publish','private'],['publish','publish']])
 assert.deepEqual((await listed()).pdfs.map(row=>row.places),[['a hidden or closed page']],'The list does not name a closed page')
 assert.equal((await f.request(file)).status,200);await ok(await post('publish',{revision:closed.id}));assert.equal((await f.request(file)).status,404,'Only a closed page links it');assert.equal(await leads('/prices.pdf'),file)
 // An agent that saves the pages it can read as a whole site hears that the pictures and the old addresses are not in it.
 const agent=await ok(await f.request('/api/pane/tokens/create',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({name:'Whole site',scopes:['draft:write']})})),{name,description,pages}=(await data()).draft.site
 const saved=await ok(await f.request('/api/pane/prepare',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+agent.token},body:JSON.stringify({site:{name,description,pages}})}))
 assert.deepEqual(saved.replaces.posts,[],'Posts and forms stay when they are left out');assert.equal((await data()).draft.site.blogPosts[0].content.title,'Your first class');assert.ok(saved.replaces.redirects>3);assert.equal(saved.replaces.pictures,2);assert.match(saved.replaces.note,/tell the owner not to publish/)
})

test('past form submissions arrive closed at the hour they were sent, and a later file adds only what is new',async()=>{
 const header='Submitted On,Name,Email,Message\n',first=header+'"04/17/2031 09:30:00",Bea Lund,bea@example.test,"My left shoulder, frozen since March"\n"04/17/2031 09:30:00",Bea Lund,bea@example.test,"My left shoulder, frozen since March"\n"11/09/2031 01:30:00",Ivo Prat,ivo@example.test,Two mats?\n'
 const send=(csv,timeZone='America/Los_Angeles')=>JSON.stringify({format:'wordpress-export-v1',submissions:{timeZone,files:[{form:'Contact',csv}]}})
 const kept=async()=>(await f.db.prepare("SELECT name,email,message,status,created_at,acknowledgment_status,follow_up_at FROM pane_messages WHERE json_extract(submission,'$.imported.from')='Submissions CSV' ORDER BY created_at").all()).results
 const refusal=async source=>{const response=await call('dry-run',{source});assert.equal(response.status,400);return (await response.json()).error}
 assert.match(await refusal(JSON.stringify({format:'wordpress-export-v1',submissions:{files:[{form:'Contact',csv:first}]}})),/no time zone/)
 assert.match(await refusal(send(header+'04/05/2031 09:30,A,a@example.test,Hi\n')),/month\/day or day\/month/);assert.match(await refusal(send('When,Name\n2031-04-17,A\n')),/no column with the date/)
 const before=(await data()).draft?.id??null,mail=outboundRequests.length,plan=await ok(await call('dry-run',{source:send(first)}));assert.equal(plan.report.enquiries.new,3);assert.equal((await kept()).length,0)
 await ok(await call('apply',{source:send(first),fingerprint:plan.fingerprint}))
 const rows=await kept();assert.deepEqual(rows.map(row=>[row.name,row.created_at,row.status,row.acknowledgment_status,row.follow_up_at]),[['Bea Lund','2031-04-17T16:30:00.000Z','closed','not_requested',null],['Bea Lund','2031-04-17T16:30:00.000Z','closed','not_requested',null],['Ivo Prat','2031-11-09T09:30:00.000Z','closed','not_requested',null]])
 assert.match(rows[0].message,/Message: My left shoulder, frozen since March/);assert.equal((await data()).draft?.id??null,before);assert.equal(outboundRequests.length,mail)
 // Newest first, with a question the form gained since: still the same three people.
 const [head,...old]=first.trim().split('\n'),later=head+',Phone\n"03/02/2032 08:00:00",Wren Cole,wren@example.test,Is Friday on?,555\n'+old.reverse().map(row=>row+',\n').join('')
 const next=await ok(await call('dry-run',{source:send(later)}));assert.deepEqual([next.report.enquiries.new,next.report.enquiries.fromEarlierMove],[1,3])
 const job=await ok(await call('apply',{source:send(later),fingerprint:next.fingerprint}));assert.equal((await kept()).length,4)
 assert.equal((await ok(await call('undo',{job:job.id}))).enquiries.removed,1);assert.equal((await kept()).length,3)
})

test('the owner gives an agent a move-in token on screen, and it neither reads the inbox nor publishes',async()=>{
 const {operators,generation}=await ok(await f.request('/api/pane/publishers',{headers:{Cookie:owner}})),screen=await (await f.request('/app/publishers',{headers:{Cookie:owner}})).text()
 assert.match(screen,/Delegate moving in/)
 const issue=scopes=>{const body=new URLSearchParams({name:'Mover',operatorId:operators[0].id,generation:String(generation),days:'7'});for(const scope of scopes)body.append('scopes',scope);return f.request('/app/tokens/create',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/x-www-form-urlencoded'},body:String(body)})}
 for(const scopes of [['imports:write','inquiries:read'],['imports:write','status:read','draft:write'],['draft:write']])assert.notEqual((await issue(scopes)).headers.get('content-type'),'application/octet-stream',scopes.join())
 const issued=await issue([...screen.matchAll(/type="hidden" name="scopes" value="([^"]+)"/g)].map(match=>match[1]));assert.equal(issued.status,200)
 const token=await issued.text(),agent=(path,body)=>f.request('/api/pane'+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+token},...(body?{body:JSON.stringify(body)}:{})})
 assert.ok((await ok(await agent('/import/dry-run',{source}))).fingerprint);await ok(await agent(''))
 assert.equal((await agent('/inquiries')).status,403);assert.equal((await agent('/publish',{revision:'any'})).status,403)
})

test('past answers from a form service come in once, whatever else is exported later',async()=>{
 const contact=rows=>'\ufeffFirst name,Last name,Email,How can we help?,Conversion Date,Conversion Page\r\n'+rows.map(row=>row.join(',')+',https://www.larkspur.example/contact.html\r\n').join('')
 const ana=['Ana','Núñez','Ana@example.test','"Hello,\r\nwe wrote ""twice""."','02/03/2026 10:15 AM'],owl=['Late','Owl','owl@example.test','The clocks change.','11/02/2025 1:30 AM'],late=['Teodor','Vance','teodor@example.test','A letter came.','01/14/2027 7:30 AM']
 const signups='Email,I agree to the newsletter,Conversion Date,Conversion Page\r\nana@example.test,Yes,02/03/2026 10:15 AM,https://www.larkspur.example/index.html\r\n'
 const answers=(rows,more={})=>JSON.stringify({format:'inquiries-csv-v1',from:'HubSpot forms',site:'https://www.larkspur.example',timeZone:'America/Los_Angeles',dateOrder:'month-first',files:[{form:'Contact us',csv:contact(rows)},{form:'Newsletter',csv:signups}],...more})
 const kept=async()=>(await f.db.prepare("SELECT name,email,message,created_at,status,acknowledgment_status,follow_up_at,marketing_consent FROM pane_messages WHERE json_extract(submission,'$.imported.from')='HubSpot forms' ORDER BY created_at,message").all()).results
 const outside=outboundRequests.length,before=(await data()).draft.id
 const plan=await ok(await call('dry-run',{source:answers([ana,ana,owl])}));assert.equal(plan.report.enquiries.new,4);assert.equal((await kept()).length,0)
 await ok(await call('apply',{source:answers([ana,ana,owl]),fingerprint:plan.fingerprint}))
 const stored=await kept();assert.deepEqual(stored.map(row=>row.created_at),['2025-11-02T08:30:00.000Z',...Array(3).fill('2026-02-03T18:15:00.000Z')])
 assert.ok(stored.every(row=>row.status==='closed'&&row.acknowledgment_status==='not_requested'&&row.follow_up_at===null&&row.marketing_consent===null),'Nobody is written to and no consent is made of an old tick')
 assert.equal(stored[1].name,'Ana Núñez');assert.match(stored[1].message,/we wrote "twice"\./)
 // The last export has everything again, a form under another name and one new answer.
 const last=answers([late,owl,ana,ana]).replace('Contact us','Contact'),next=await ok(await call('dry-run',{source:last}))
 assert.deepEqual([next.report.enquiries.new,next.report.enquiries.fromEarlierMove],[1,4])
 const added=await ok(await call('apply',{source:last,fingerprint:next.fingerprint}));assert.equal((await kept()).length,5)
 // Another time zone would bring everything a second time. The check says so.
 assert.equal((await ok(await call('dry-run',{source:answers([ana,ana,owl],{timeZone:'UTC'})}))).report.enquiries.otherDate,4)
 // A row that cannot be dated is named by its place, never by its words.
 const left=(await ok(await call('dry-run',{source:answers([ana,['Mia','Holt','mia@example.test','No date here.','']])}))).report.summary.left.find(row=>row.kind==='enquiry'&&/without a date/.test(row.reason))
 assert.deepEqual([left.count,left.examples],[1,['Contact us, row 3: no date']])
 // A list that a spreadsheet saved with semicolons reads the same. A row with only the title of its page holds no answer.
 const saved='Submitted at;Page title;Email;Message\r\n01/03/2026 9:00 AM;Contact, Larkspur;kim@example.test;"Two; or three?"\r\n01/04/2026 9:00 AM;Contact, Larkspur;;\r\n'
 const list=(await ok(await call('dry-run',{source:answers([],{files:[{form:'Old list',csv:saved}]})}))).report
 assert.equal(list.enquiries.new,1);assert.deepEqual(list.summary.left.find(row=>row.kind==='enquiry').examples,['Old list, row 3: no answer'])
 const refused=async source=>{const response=await call('dry-run',{source});assert.equal(response.status,400);return (await response.json()).error}
 assert.match(await refused(answers([ana],{timeZone:undefined})),/carry no time zone/);assert.match(await refused(answers([ana],{dateOrder:undefined})),/read in two ways/);assert.match(await refused(contact([ana])),/looks like a CSV.*inquiries-csv-v1/)
 assert.equal((await ok(await call('undo',{job:added.id}))).enquiries.removed,1)

 // Nobody answered in the old tool since 5 March, there. The agent learns who these people are, and the owner approves that they come in open.
 const own=async(path,body,method=body?'POST':'GET')=>{const response=await f.request(path,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},...(body?{body:JSON.stringify(body)}:{})});assert.ok(response.ok,path+' '+await response.clone().text());return response.json()}
 const {key}=await own('/agents/api/keys',{name:'Mover',access:'work',days:1}),agent=keyAgent(f,key.token,origin),{document}=await own('/agents/api/policy')
 await own('/agents/api/policy',{document:{...document,rules:[{id:'people',class:'sensitive',do:'approval',approver:['role:owner'],wait:'P1D'},...document.rules]}},'PUT')
 const gus=['Gus','Early','gus@example.test','Too early?','01/05/2026 9:00 AM'],eve=['Eve','Before','eve@example.test','Just before.','03/04/2026 11:50 PM'],noor=['Noor','Haddad','noor@example.test','Is Friday free?','03/05/2026 12:10 AM'],pia=['Pia','Lind','pia@example.test','A quote please.','03/06/2026 9:00 AM'],quin=['Quin','Ode','quin@example.test','Still open?','03/09/2026 9:00 AM']
 const rest=answers([ana,ana,owl,gus,eve,noor,pia]),openSince='2026-03-05',names=list=>list.map(({name,form,received})=>[name,form,received]),people=async()=>Object.fromEntries((await kept()).map(row=>[row.name.split(' ')[0],row]))
 assert.deepEqual(names((await agent('pane.imports.plan',{source:rest})).enquiries.newest),[['Pia Lind','Contact us','2026-03-06T17:00:00.000Z'],['Noor Haddad','Contact us','2026-03-05T08:10:00.000Z'],['Eve Before','Contact us','2026-03-05T07:50:00.000Z'],['Gus Early','Contact us','2026-01-05T17:00:00.000Z']])
 const since=await agent('pane.imports.plan',{source:rest,openSince});assert.deepEqual([since.enquiries.new,since.enquiries.needsReply.count,names(since.enquiries.needsReply.newest).map(row=>row[0]),since.enquiries.newest],[4,2,['Pia Lind','Noor Haddad'],undefined])
 const refusedSince=async(openSince,send=rest)=>{const response=await call('dry-run',{source:send,openSince});assert.equal(response.status,400);return (await response.json()).error}
 for(const wrong of ['last week','2026-02-30',''])assert.match(await refusedSince(wrong),/openSince is a date such as/)
 assert.match(await refusedSince(new Date(Date.now()+2*86400000).toISOString()),/lies in the future/);assert.match(await refusedSince(openSince,source),/this source has none/)
 assert.equal((await call('apply',{source:rest,fingerprint:since.fingerprint})).status,400,'What was reviewed with openSince is not applied without it');assert.equal((await kept()).length,4)
 const asking={source:rest,openSince,fingerprint:since.fingerprint,idempotency_key:'open-since'},{pending}=await agent('pane.imports.apply',asking);assert.ok(pending)
 const {approval}=await own('/agents/api/approvals/'+pending);assert.ok(approval.summary.items.includes('2 past answers since 5 March 2026 come into the inbox as Needs reply. Nobody is written to.'),JSON.stringify(approval.summary))
 // A yes to an import without openSince opens nobody: the value is part of what is asked.
 const plain=await agent('pane.imports.plan',{source:rest}),closed=await agent('pane.imports.apply',{source:rest,fingerprint:plain.fingerprint,idempotency_key:'closed'});assert.notEqual(plain.fingerprint,since.fingerprint)
 assert.ok((await own('/agents/api/approvals/'+closed.pending)).approval.summary.items.every(item=>!/Needs reply/.test(item)))
 assert.ok((await agent('pane.imports.apply',{source:rest,openSince,fingerprint:since.fingerprint,idempotency_key:'closed'})).isError)
 const start=Date.now();await own('/agents/api/approvals/'+pending+'/approve',{revision:approval.revision,summary_sha256:approval.summary_sha256})
 const opened=await agent('pane.imports.apply',asking);assert.deepEqual([opened.enquiries.stored,names(opened.enquiries.needsReply.newest).map(row=>row[0])],[4,['Pia Lind','Noor Haddad']])
 let inbox=await people();assert.deepEqual(['Ana','Late','Gus','Eve','Noor','Pia'].map(name=>inbox[name].status),['closed','closed','closed','closed','new','new'])
 for(const {follow_up_at:due,acknowledgment_status} of [inbox.Noor,inbox.Pia])assert.ok(due>start&&due<start+5*86400000&&acknowledgment_status==='not_requested','The time to answer starts with the import')
 assert.equal(inbox.Eve.follow_up_at,null)
 assert.match(await (await f.request('/app/inquiries?find=noor%40example.test',{headers:{Cookie:owner}})).text(),/Needs reply[\s\S]*Wrote on[\s\S]*Reply by/)
 assert.ok(await f.db.prepare('SELECT 1 FROM pane_sales_tool').first());assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM pane_enquiry_deliveries').first()).n,0,'The sales tool hears of nobody')
 await (await f.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:'* * * * *'});assert.equal(outboundRequests.length,outside,'Nobody is written to')
 // The same import again changes nothing, whatever the owner did meanwhile. A later export shows and opens only who is new.
 await own('/api/pane/messages/update',{id:(await f.db.prepare("SELECT id FROM pane_messages WHERE email='noor@example.test'").first()).id,status:'closed'})
 await ok(await call('apply',{source:rest,openSince,fingerprint:since.fingerprint}));assert.deepEqual((await people()).Pia,inbox.Pia);assert.equal((await people()).Noor.status,'closed')
 assert.deepEqual(names((await agent('pane.imports.plan',{source:rest,openSince})).enquiries.needsReply.newest).map(row=>row[0]),['Pia Lind'],'Whoever was dealt with no longer needs a reply')
 const more=answers([ana,ana,owl,gus,eve,noor,pia,quin]);assert.deepEqual(names((await agent('pane.imports.plan',{source:more})).enquiries.newest).map(row=>row[0]),['Quin Ode'])
 const again=await ok(await call('dry-run',{source:more,openSince}));assert.deepEqual([again.report.enquiries.needsReply.count,again.report.enquiries.needsReply.newest[0].name],[1,'Quin Ode'])
 const third=await ok(await call('apply',{source:more,openSince,fingerprint:again.fingerprint}));inbox=await people();assert.deepEqual([inbox.Noor.status,inbox.Pia.status,inbox.Quin.status],['closed','new','new'])
 // An agent that only reads the report again gets the number, not the people.
 assert.deepEqual((await agent('pane.imports.plan',{job:third.id})).enquiries.needsReply,{count:1})
 // Undo takes back who came in open and was left alone, and keeps the one the owner dealt with.
 assert.deepEqual((await ok(await call('undo',{job:third.id}))).enquiries,{removed:1,kept:0});assert.deepEqual((await ok(await call('undo',{job:opened.id}))).enquiries,{removed:3,kept:1})
 assert.deepEqual(Object.keys(await people()).sort(),['Ana','Late','No','Noor'])
 await own('/agents/api/policy',{document},'PUT')
 assert.equal((await data()).draft.id,before,'The website stays as it was');assert.equal(outboundRequests.length,outside)
})

test('no old export brings back a person whom the owner erased, while everybody else still comes in',async t=>{
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path')
 const installation=await mkdtemp(join(tmpdir(),'pane-erased-')),start=()=>runtime({isolatedLive:true,installation})
 let app=await start(),cookie;t.after(async()=>{await app?.mf.dispose();await rm(installation,{recursive:true,force:true})});await migrate(app.db)
 const send=(path,body)=>app.request(path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie??''},...(body?{body:JSON.stringify(body)}:{})}),own=async(path,body)=>ok(await send('/api/pane/'+path,body))
 cookie=(await send('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'synthetic-pane-1'})).headers.get('set-cookie').split(';')[0]
 await app.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
 // Erasing a person asks for a recent sign-in by a mailed link.
 let mail;await createOperatorAuth({db:app.db,config:{...settings,origin,local:true},clientIp:()=>'127.0.0.1',mailSender:{send:async message=>{mail=message;return {status:'accepted',provider:'test-network-edge',providerMessageId:null}}}}).requestMagicLink(new Request(origin+'/auth/magic-link',{method:'POST',headers:{Host:new URL(origin).host,Origin:origin}}),{email:settings.OWNER_EMAIL,returnTo:'/app'})
 cookie=(await send('/auth/confirm',{token:new URL(mail.text.match(/http:\/\/[^\s]+/)[0]).searchParams.get('token')})).headers.get('set-cookie').split(';')[0]
 await own('publish',{revision:(await own('prepare',{site:{schemaVersion:1,name:'Larkspur',description:'Garden care.',pages:[{slug:'home',title:'Home',body:'Gardens.'},{slug:'contact',title:'Contact',body:'Write to us.'}]}})).id})
 const answers=(rows,form='Contact')=>JSON.stringify({format:'inquiries-csv-v1',from:'Old forms',timeZone:'UTC',files:[{form,csv:'Date,Name,Email,Message\n'+rows.map(([name,day,email=name.toLowerCase()+'@example.test'])=>`${day} 09:00,${name},${email},${name} on ${day}\n`).join('')}]})
 const inbox=async()=>(await app.db.prepare('SELECT name,created_at FROM pane_messages ORDER BY name,created_at').all()).results.map(row=>row.name+' '+row.created_at.slice(0,10))
 const plan=(source,more={})=>own('import/dry-run',{source,...more}),counts=({report:{enquiries:past}})=>[past.new,past.fromEarlierMove,past.erased,past.personErased?.count??0]
 const erase=email=>own('privacy/erase',{email,confirm:'erase-person-data'}),idOf=async name=>(await app.db.prepare('SELECT id FROM pane_messages WHERE name=?').bind(name).first()).id

 const first=answers([['Ana','2024-01-02'],['Bo','2024-01-03'],['Cy','2024-01-04'],['Dot','2024-01-05']]);await own('import/apply',{source:first,fingerprint:(await plan(first)).fingerprint})
 assert.deepEqual(await inbox(),['Ana 2024-01-02','Bo 2024-01-03','Cy 2024-01-04','Dot 2024-01-05'])
 // The full export is reviewed while Ana is still here. It has more answers from Ana, two under other spellings of the address, and Eve was never here at all.
 const full=answers([['Ana','2024-01-02'],['Bo','2024-01-03'],['Cy','2024-01-04'],['Dot','2024-01-05'],['Ana','2024-02-02',' ANA@Example.TEST '],['Ana','2024-02-07','Ana@example.test'],['Bo','2024-02-03'],['Cy','2024-02-04'],['Dot','2024-02-05'],['Eve','2024-02-06']]),openSince='2024-02-01'
 const reviewed=await plan(full,{openSince});assert.deepEqual(counts(reviewed),[6,4,0,0])
 // One person is erased, one only wants no more mail, one inquiry of a third is deleted, and one is erased whom only the old service knows.
 await erase('ana@example.test');await own('messages/update',{id:await idOf('Cy'),status:'closed',stopMail:'yes'});await own('messages/erase',{id:await idOf('Dot')});await erase('Eve@Example.test')
 // A new inquiry arrives, then the person says stop. Their old answers must still stay out.
 const page=await (await app.request('/site/contact')).text(),fields=Object.fromEntries([...page.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(match=>[match[1],match[2]]))
 const sent=await app.request('/site/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,name:'Ana again',email:'ana@example.test',message:'A new question.','cf-turnstile-response':'synthetic-pane-3'}).toString()});assert.equal(sent.status,303)
 await (await app.mf.getWorker()).scheduled({scheduledTime:new Date(),cron:'* * * * *'})
 const returned=await idOf('Ana again')
 await own('messages/update',{id:returned,status:'new',stopMail:'yes'})
 await app.mf.dispose();app=await start()
 const live=async()=>assert.equal(await idOf('Ana again'),returned),history=async()=>(await inbox()).filter(row=>!row.startsWith('Ana again '))
 await live();assert.deepEqual(await history(),['Bo 2024-01-03','Cy 2024-01-04'])
 const next=await plan(full,{openSince});assert.deepEqual(counts(next),[3,2,5,3])
 assert.deepEqual(next.report.enquiries.needsReply.newest.map(row=>row.name),['Dot','Cy','Bo'],'The preview names nobody who was erased');assert.equal(next.report.enquiries.personErased.newest.slice(0,10),'2024-02-07')
 // What was reviewed before the erasure is applied after it: the erasure holds there too.
 const applied=await own('import/apply',{source:full,openSince,fingerprint:reviewed.fingerprint}),after=['Bo 2024-01-03','Bo 2024-02-03','Cy 2024-01-04','Cy 2024-02-04','Dot 2024-02-05']
 await live();assert.deepEqual(await history(),after);assert.deepEqual([applied.report.enquiries.stored,applied.report.enquiries.needsReply.count,...counts(applied)],[3,3,0,2,5,3])
 // The same answers in a file that reads differently have other numbers. The address is still known.
 assert.equal((await plan(full.replace('Email,Message','Email,Your message'))).report.enquiries.personErased.count,4)
 const later=answers([['Ana','2024-03-01'],['Bo','2024-03-02']],'Quote'),added=await plan(later);assert.deepEqual(counts(added),[1,0,1,1]);await own('import/apply',{source:later,fingerprint:added.fingerprint})
 await live();assert.deepEqual((await history()).filter(row=>row.startsWith('Ana')),[]);assert.equal((await inbox()).filter(row=>row.startsWith('Bo')).length,3)
 // The messages of a WordPress export follow the same rule.
 const known=enquiries.find(old=>old.email&&!old.spam).email;await erase(known)
 const theirs=enquiries.filter(old=>old.email.toLowerCase()===known.toLowerCase()).length,wordpress=exportXml({only:'flamingo_inbound'})
 assert.deepEqual(counts(await plan(wordpress)),[enquiries.length-theirs,0,theirs,theirs])
})

test('a large WordPress site in another script moves with its newest posts, and nothing that was unpublished shows',async()=>{
 const item=(id,type,fields)=>`<item><wp:post_id>${id}</wp:post_id><wp:post_type>${type}</wp:post_type>${Object.entries({'wp:status':'publish',title:'Запись '+id,'wp:post_name':'n'+id,...fields}).map(([name,value])=>`<${name}><![CDATA[${value}]]></${name}>`).join('')}`
 const words='<p>'+'Мы чистим трубы по всему городу. '.repeat(90)+'</p>',entry=(...from)=>item(...from)+'</item>'
 const menu=(id,label,status)=>item(id,'nav_menu_item',{title:label,'wp:status':status})+'<category domain="nav_menu" nicename="main"><![CDATA[Main]]></category>'+
  Object.entries({_menu_item_type:'custom',_menu_item_url:'https://old.example/'}).map(([key,value])=>`<wp:postmeta><wp:meta_key>${key}</wp:meta_key><wp:meta_value><![CDATA[${value}]]></wp:meta_value></wp:postmeta>`).join('')+'</item>'
 const source=`<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:wp="http://wordpress.org/export/1.2/"><channel><title>Трубочист</title><link>https://old.example</link><wp:wxr_version>1.2</wp:wxr_version><wp:base_site_url>https://old.example</wp:base_site_url><wp:base_blog_url>https://old.example</wp:base_blog_url>`+
  entry(1,'page',{title:'Главная','wp:post_name':'home','content:encoded':'<p>Привет.</p>'})+menu(2,'Главная','publish')+menu(3,'Скрытая скидка','draft')+
  Array.from({length:100},(_,i)=>entry(100+i,'post',{'wp:post_date_gmt':new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,19).replace('T',' '),'content:encoded':words,...(i===99?{'wp:post_name':'visit'}:{})})).join('')+'</channel></rss>'
 const plan=await ok(await call('dry-run',{source})),job=await ok(await call('apply',{source,fingerprint:plan.fingerprint})),{site}=(await data()).draft
 assert.ok(site.blogPosts.length>70&&site.blogPosts.length<100);assert.ok(site.blogPosts.some(post=>post.content.slug==='visit-199'))
 assert.match(plan.report.inventory.find(row=>row.id==='wxr-100').reason,/no room/);assert.doesNotMatch(JSON.stringify(site),/Скрытая скидка/)
 await ok(await call('undo',{job:job.id}))
})
