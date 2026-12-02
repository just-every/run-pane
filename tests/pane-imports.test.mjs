import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {crawlEdge,sourceOrigin} from './import-crawl-edge.mjs'
import {runtime,origin,settings} from './runtime.mjs'
import {createPortability,readArchive} from '@runeditrun/rer/modules/portability'
import {productPolicy} from '../scripts/pane-policy.mjs'
import {createOperatorAuth} from '../src/modules/operator-auth/index.mjs'
let f,owner,member,verifiedCapture,outbound=0
const edge=crawlEdge()
const source=await readFile('fixtures/imports/migration-report.json','utf8')
const call=(action,body,cookie=owner)=>f.request('/api/pane/import/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie??''},body:JSON.stringify(body)})
const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
const data=async()=>ok(await f.request('/api/pane',{headers:{Cookie:owner}}))
before(async()=>{
 f=await runtime({outboundService:edge.fetch,observeOutbound:()=>{outbound++}})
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
 const preview=await f.request('/preview/'+job.report.revision,{headers:{Cookie:owner}});assert.equal(preview.status,200);const html=await preview.text();assert.match(html,/<h1>Welcome<\/h1>/);assert.match(html,/<a href="\.\/about">About<\/a>/)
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
 captured.documents[0].html+='<a href="http://[">Broken link</a><img src="http://[" alt="Broken image"><img alt="Missing source">'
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


async function installationArchive(db){
 const service=await createPortability({db,policy:productPolicy}),id=await service.exports.create()
 while((await service.exports.advance(id,{maxParts:100})).phase==='building'){}
 const records=[];for await(const record of readArchive(await service.exports.download(id)))records.push(record)
 return records
}
async function restoreArchive(db,records){
 const restore=await createPortability({db,policy:productPolicy}),job=await restore.imports.create(records[0])
 for(const part of records.filter(record=>record.kind==='part'))await restore.imports.uploadPart(job,part.index,part)
 const closing=records.at(-1),result=await restore.imports.finalize(job,{contentHash:closing.contentHash,archiveHash:closing.archiveHash})
 assert.equal(result.phase,'complete')
}

test('verified capture receipts survive installation archive restore and report reads grant no further network authority',async()=>{
 const records=await installationArchive(f.db)
 const destination=await runtime({outboundService:()=>{throw Error('Restored report unexpectedly requested the network')}})
 try{
  await restoreArchive(destination.db,records)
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

const squarespaceFixture = name => readFile('fixtures/imports/squarespace/'+name,'utf8')

test('Squarespace WordPress XML preserves five published page bodies and reports everything without a native target',async()=>{
 const source=await squarespaceFixture('wordpress.xml'),before=await data()
 const plan=await ok(await call('dry-run',{source}))
 assert.deepEqual(await data(),before)
 assert.equal(plan.site.name,'Fieldwork Studio')
 assert.equal(plan.site.description,'Landscape design and stewardship')
 const pages=[
  ['home','Fieldwork Studio','Spaces for everyday life Fieldwork Studio designs public gardens and gathering places. Meet our équipe.'],
  ['about','Our équipe','Meet the team Zoë Laurent and 李明 lead our landscape and accessibility teams. Design begins with listening.'],
  ['services','Design & stewardship','What we do Community gardens Rainwater planning Long-term site stewardship Read our field guide PDF.'],
  ['hours','Site visits & hours','Studio hours Tuesday–Saturday, 09:00–17:30 Pacific. Closed on public holidays. Visits by appointment.'],
  ['contact','Contact Fieldwork','Tell us about your project Send a message or email studio@example.com.'],
 ]
 assert.deepEqual(plan.site.pages.map(page=>[page.slug,page.title,page.body]),pages)
 const {id,state,report}=await ok(await call('apply',{source,fingerprint:plan.fingerprint}))
 assert.equal(state,'completed')
 assert.equal(report.counts.page.source,5);assert.equal(report.counts.page.applied,5)
 for(const [kind,count] of Object.entries({post:8,comment:3,author:1,taxonomy:1,media:1,unsupported:1})){
  assert.equal(report.counts[kind].source,count,kind);assert.equal(report.counts[kind].applied,0,kind)
  assert.equal(report.inventory.filter(item=>item.kind===kind&&!item.target&&item.reason).length,count,kind)
 }
 assert.match(plan.report.inventory.find(item=>item.oldUrl?.endsWith('/field-notes.pdf')).reason,/no imported page or file/)
 assert.equal(report.counts['comment:pending'].source,1)
 assert.equal(report.inventory.find(item=>item.id==='wxr-6-comment-102').fields.parent,'101')
 assert.deepEqual((await data()).live,before.live)
 const ownerPreview=await f.request('/preview/'+report.revision,{headers:{Cookie:owner}})
 assert.match(await ownerPreview.text(),/<a href="\.\/about#team">our équipe<\/a>/)
 const afterApply=await data()
 assert.equal((await ok(await call('apply',{source,fingerprint:plan.fingerprint}))).id,id)
 assert.deepEqual(await data(),afterApply)
 await ok(await f.request('/api/pane/publish',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/json'},body:JSON.stringify({revision:report.revision})}))
 for(const [slug,title] of pages){
  const route=slug==='home'?'/site':'/site/'+slug
  const publicPage=await f.request(route);assert.equal(publicPage.status,200,route)
  assert.ok((await publicPage.text()).includes(title.replaceAll('&','&amp;')),route)
 }
 const liveHome=await (await f.request('/site')).text()
 assert.match(liveHome,/<a href="\/site\/about#team">our équipe<\/a>/)
 const liveServices=await (await f.request('/site/services')).text()
 assert.match(liveServices,/<span>field guide PDF<\/span>/)
 assert.doesNotMatch(liveServices,/href="[^"]*field-notes\.pdf/)
 const liveContact=await (await f.request('/site/contact')).text()
 assert.match(liveContact,/href="mailto:studio@example\.com"/)
 assert.doesNotMatch(liveContact,/src="[^"]*fieldwork-garden\.jpg/)
})

test('WXR keeps archived, deleted, and duplicate pages out of the publishable inventory',async()=>{
 const published=await squarespaceFixture('wordpress.xml')
 const old='<item><title>Old page</title><link>https://fieldwork.example.com/old</link><content:encoded><![CDATA[<p>Old body</p>]]></content:encoded><wp:post_id>2</wp:post_id><wp:post_name>old</wp:post_name><wp:status>STATE</wp:status><wp:post_type>page</wp:post_type></item>'
 const additions=['draft','trash'].map(state=>old.replace('STATE',state)).join('')+old.replace('STATE','publish').replace('/old</link>','/about</link>')
 const plan=await ok(await call('dry-run',{source:published.replace('</channel>',additions+'</channel>')}))
 assert.equal(plan.report.counts.page.source,8)
 assert.equal(plan.report.counts.page.planned,5)
 const skipped=plan.report.inventory.filter(item=>item.kind==='page'&&!item.target)
 assert.equal(new Set(skipped.map(item=>item.id)).size,3)
 for(const [item,reason] of skipped.map((item,index)=>[item,[/draft/,/trash/,/Duplicate source page address/][index]]))assert.match(item.reason,reason)
 assert.equal(plan.site.pages.some(page=>page.slug==='old'),false)
})

test('Squarespace CSV reconciles every inbox row, preserves exact fields, and respects authorization, replay and erasure',async()=>{
 const source=await squarespaceFixture('project-enquiry.csv')
 const input={kind:'form',sourceId:'fieldwork.example.com/contact#project-enquiry',form:'Project enquiry',source}
 const before=await data()
 const count=async()=> (await f.db.prepare("SELECT COUNT(*) AS total FROM pane_messages WHERE form_id LIKE 'squarespace-%'").first()).total
 assert.equal(await count(),0)
 assert.equal((await call('squarespace-plan',input,member)).status,403)
 assert.equal((await call('squarespace-plan',input,'')).status,401)
 const foreign=await f.request('/api/pane/import/squarespace-plan',{method:'POST',headers:{Origin:'https://other.example',Cookie:owner,'Content-Type':'application/json'},body:JSON.stringify(input)})
 assert.equal(foreign.status,403)
 const plan=await ok(await call('squarespace-plan',input))
 assert.deepEqual(plan.counts,{source:203,planned:200,carried:0,notCarried:3,written:0})
 assert.equal(plan.inventory.filter(item=>item.warnings?.length).length,2)
 assert.ok(plan.inventory.filter(item=>item.state==='not-carried').every(item=>item.reason))
 assert.doesNotMatch(JSON.stringify(plan),/@example\.com|Please keep the café/)
 assert.equal(await count(),0)
 const reviewed={...input,fingerprint:plan.fingerprint}
 const integration=await ok(await f.request('/api/pane/tokens/create',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:owner},body:JSON.stringify({name:'Import review',scopes:['imports:write']})}))
 for(const verb of ['squarespace-plan','squarespace-apply']){
  const response=await f.request('/api/pane/import/'+verb,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+integration.token},body:JSON.stringify(reviewed)})
  assert.equal(response.status,403)
 }
 assert.equal((await call('squarespace-apply',reviewed,member)).status,403)
 assert.equal((await call('squarespace-apply',reviewed,'')).status,401)
 assert.equal((await call('squarespace-apply',{...reviewed,source:source+'\n'})).status,400)
 assert.equal(await count(),0)
 const first=await ok(await call('squarespace-apply',reviewed))
 assert.deepEqual(first.counts,{source:203,planned:200,carried:200,notCarried:3,written:200})
 const batch=await f.db.prepare('SELECT * FROM pane_messages WHERE form_id=? ORDER BY id').bind(first.formId).all()
 assert.equal(await count(),200)
 assert.deepEqual((await data()).live,before.live)
 const byRow=row=>batch.results.find(item=>item.id===first.inventory.find(entry=>entry.row===row).id)
 const firstEnquiry=byRow(2)
 assert.equal(firstEnquiry.name,'Zoë Laurent')
 assert.equal(firstEnquiry.email,'enquirer-001@example.com')
 assert.equal(firstEnquiry.created_at,'2025-10-02T16:16:31.000Z')
 assert.equal(firstEnquiry.message,'Request 1 for our courtyard design, with a shaded path and a rain garden.')
 const detail=JSON.parse(firstEnquiry.submission)
 assert.equal(detail.formName,'Project enquiry')
 assert.deepEqual(detail.fields.map(field=>[field.label,field.value]),[
  ['Submitted At','2025-10-02T09:16:31-07:00'],['First Name','Zoë'],['Last Name','Laurent'],['Email','enquirer-001@example.com'],
  ['Message',firstEnquiry.message],['Project status','Active'],['File Upload','https://files.example.com/private/site-plan.pdf']
 ])
 assert.equal(byRow(3).created_at,'2025-10-03T03:46:31.000Z')
 assert.equal(byRow(51).message,byRow(52).message)
 assert.notEqual(byRow(51).id,byRow(52).id)
 const long=byRow(201)
 assert.ok(long.message.length>10000)
 assert.match(long.message,/“as drawn”\.\nWe would like/)
 assert.ok(long.message.endsWith('End of the project brief.'))
 const inboxPage=await (await f.request('/app/inquiries?inboxPage=2',{headers:{Cookie:owner}})).text()
 assert.match(inboxPage,/101–200 of 200 messages/)
 assert.match(inboxPage,/Imported from Squarespace · Project enquiry/)
 assert.match(inboxPage,/Zoë Laurent/)
 assert.match(inboxPage,/https:\/\/files\.example\.com\/private\/site-plan\.pdf/)
 assert.doesNotMatch(inboxPage,/href="https:\/\/files\.example\.com/)
 const exported=await (await f.request('/app/submissions/export?form='+first.formId,{headers:{Cookie:owner}})).text()
 assert.equal(exported.match(/squarespace-[0-9a-f]{64}","squarespace-/g).length,200)
 assert.doesNotMatch(await (await f.request('/site/contact')).text(),/enquirer-001|courtyard design/)
 assert.equal((await f.db.prepare('SELECT COUNT(*) AS total FROM pane_files').first()).total,0)
 const worker=await f.mf.getWorker()
 assert.equal((await worker.scheduled({scheduledTime:new Date(),cron:'* * * * *'})).outcome,'ok')
 assert.deepEqual((await f.db.prepare('SELECT * FROM pane_messages WHERE form_id=? ORDER BY id').bind(first.formId).all()).results,batch.results)
 for(const row of batch.results){
  assert.equal(row.acknowledgment_status,'not_requested')
  assert.equal(row.follow_up_at,null)
 }
 const changed={...input,form:'Wrong form name'}
 const changedPlan=await ok(await call('squarespace-plan',changed))
 assert.equal(changedPlan.counts.notCarried,203)
 assert.match(changedPlan.inventory[0].reason,/different fields/)
 const replay=await ok(await call('squarespace-apply',reviewed))
 assert.deepEqual(replay.counts,{...first.counts,written:0})
 assert.deepEqual((await f.db.prepare('SELECT * FROM pane_messages WHERE form_id=? ORDER BY id').bind(first.formId).all()).results,batch.results)
 const erased=await f.request('/api/pane/messages/erase',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/json'},body:JSON.stringify({id:firstEnquiry.id})})
 assert.equal(erased.status,200)
 const afterErasure=await ok(await call('squarespace-apply',reviewed))
 assert.equal(afterErasure.counts.carried,199)
 assert.equal(afterErasure.counts.written,0)
 assert.match(afterErasure.inventory[0].reason,/replay fence/)
})

test('Squarespace subscriber and member exports reconcile privately without changing identities or mailing people',async()=>{
 const operators=await f.db.prepare('SELECT id,role,status FROM oa_operators ORDER BY id').all()
 const inbox=await data()
 for(const [kind,count,ownerName] of [['subscribed',84,'Mango'],['unsubscribed',20,'Mango'],['cleaned',4,'Mango'],['members',24,'Nectar']]){
  const source=await squarespaceFixture(kind+'.csv'),input={source,kind,sourceId:'fieldwork.example.com/'+kind}
  const plan=await ok(await call('squarespace-plan',input))
  const applied=await ok(await call('squarespace-apply',{...input,fingerprint:plan.fingerprint}))
  assert.deepEqual(applied.counts,{source:count,planned:0,carried:0,notCarried:count,written:0})
  assert.ok(applied.inventory.every(row=>row.state==='not-carried'&&row.reason.includes(ownerName)))
  assert.doesNotMatch(JSON.stringify(applied),/@example\.com/)
 }
 assert.deepEqual((await f.db.prepare('SELECT id,role,status FROM oa_operators ORDER BY id').all()).results,operators.results)
 assert.deepEqual(await data(),inbox)
})

const formFile=(sourceId,source)=>({kind:'form',sourceId,form:'Consultation',source})
const applyForm=async input=>{
 const plan=await ok(await call('squarespace-plan',input))
 return ok(await call('squarespace-apply',{...input,fingerprint:plan.fingerprint}))
}

test('Squarespace requires an explicit reply address when two email columns match',async()=>{
 const input=formFile('booking-desk','Submitted At,Customer Email,Your Email\n2025-03-04T12:00Z,customer@example.test,assistant@example.test')
 assert.equal((await call('squarespace-plan',input)).status,400)
 const result=await applyForm({...input,emailColumn:'Your Email'})
 const row=await f.db.prepare('SELECT email,submission FROM pane_messages WHERE id=?').bind(result.inventory[0].id).first()
 assert.equal(row.email,'assistant@example.test')
 assert.equal(JSON.parse(row.submission).fields.find(field=>field.type==='email').label,'Your Email')
})

test('Squarespace replay matches the same fields across reordered columns without rewriting the receipt',async()=>{
 const input=formFile('column-order','Email,Submitted At,Message\na@example.test,2025-03-04T12:00Z,Hello')
 const saved=await applyForm(input)
 const original=await f.db.prepare('SELECT * FROM pane_messages WHERE id=?').bind(saved.inventory[0].id).first()
 const reordered=await applyForm({...input,source:'Submitted At,Message,Email\n2025-03-04T12:00Z,Hello,a@example.test'})
 assert.deepEqual(reordered.counts,{source:1,planned:1,carried:1,notCarried:0,written:0})
 assert.equal(reordered.inventory[0].id,saved.inventory[0].id)
 assert.deepEqual(await f.db.prepare('SELECT * FROM pane_messages WHERE id=?').bind(saved.inventory[0].id).first(),original)
})

test('Squarespace keeps credential-bearing CSV rows outside durable inbox storage',async()=>{
 const input=formFile('protected-fields','Submitted At,Password,Message\n2025-03-04T12:00Z,'+crypto.randomUUID()+',Private\n2025-03-04T12:05Z,,Ordinary')
 const result=await applyForm(input)
 assert.deepEqual(result.counts,{source:2,planned:1,carried:1,notCarried:1,written:1})
 assert.ok(result.inventory[0].reason)
 assert.equal(await f.db.prepare('SELECT 1 FROM pane_messages WHERE id=?').bind(result.inventory[0].id).first(),null)
})

test('WXR refuses a protected source before retaining its original bytes',async()=>{
 const source=(await squarespaceFixture('wordpress.xml')).replace('<wp:post_type>page','<wp:post_password>'+crypto.randomUUID()+'</wp:post_password><wp:post_type>page')
 const response=await call('dry-run',{source})
 assert.equal(response.status,400)
})

test('native form names starting with squarespace keep their normal follow-up and attribution',async()=>{
 const id=crypto.randomUUID(),formId='squarespace-consultation',name='Local consultation'
 const submission={formId,formName:name,page:'contact',fields:[]}
 await f.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at,form_id,submission) VALUES(?,?,?,?,?,?,?)')
  .bind(id,'A visitor','visitor@example.test','Consultation',new Date().toISOString(),formId,JSON.stringify(submission)).run()
 const worker=await f.mf.getWorker()
 assert.equal((await worker.scheduled({scheduledTime:new Date(),cron:'* * * * *'})).outcome,'ok')
 assert.ok((await f.db.prepare('SELECT follow_up_at FROM pane_messages WHERE id=?').bind(id).first()).follow_up_at)
 const html=await (await f.request('/app/inquiries',{headers:{Cookie:owner}})).text()
 assert.ok(!html.includes('Imported from Squarespace · '+name))
})

test('Squarespace reports each upload column including on rejected dated rows',async()=>{
 const input=formFile('two-files','Submitted At,File Upload,Attachment\n2025-03-04T12:00Z,https://files.example.test/a,https://files.example.test/b\n,https://files.example.test/c,')
 const result=await applyForm(input)
 assert.equal(result.inventory[0].warnings.length,2)
 assert.equal(result.inventory[1].warnings.length,1)
 assert.equal(result.inventory[1].state,'not-carried')
 assert.ok(!JSON.stringify(result.inventory).includes('https://files'))
})

test('Squarespace imports a full 5000-row file and reconciles concurrent replay',async()=>{
 const count=5000
 const source='Submitted At,Email,Message\n'+Array.from({length:count},(_,i)=>'2025-03-04T12:00Z,client'+i+'@example.test,Consultation').join('\n')
 const input=formFile('full-export',source)
 const plan=await ok(await call('squarespace-plan',input))
 const results=await Promise.all([0,1].map(async()=>ok(await call('squarespace-apply',{...input,fingerprint:plan.fingerprint}))))
 for(const result of results)assert.equal(result.counts.carried,count)
 assert.equal(results[0].counts.written+results[1].counts.written,count)
 assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM pane_messages WHERE form_id=?').bind(plan.formId).first()).n,count)
})

test('WXR keeps supported pages when one layout body exceeds the native HTML limit',async()=>{
 const source='<rss xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>Studio</title><link>https://studio.example.test</link><description/><wp:wxr_version>1.2</wp:wxr_version>'+
 ['home','portfolio'].map(slug=>'<item><title>'+slug+'</title><link>/'+slug+'</link><wp:status>publish</wp:status><wp:post_type>page</wp:post_type><content:encoded><![CDATA[<section data-layout="'+(slug==='portfolio'?'a'.repeat(100000):'layout')+'"><p>Our studio.</p></section>]]></content:encoded></item>').join('')+'</channel></rss>'
 const plan=await ok(await call('dry-run',{source}))
 assert.deepEqual(plan.site.pages.map(page=>page.slug),['home'])
 const result=await ok(await call('apply',{source,fingerprint:plan.fingerprint}))
 assert.deepEqual(result.report.inventory.filter(item=>item.kind==='page').map(item=>[item.oldUrl,!!item.target]),[
  ['https://studio.example.test/home',true],['https://studio.example.test/portfolio',false]
 ])
 assert.ok(result.report.inventory.find(item=>item.title==='portfolio').reason)
 await ok(await call('undo',{job:result.id}))
})

test('Squarespace plan and apply have separate owner-attributed audit records',async()=>{
 const marker=(await f.db.prepare('SELECT COALESCE(MAX(sequence),0) AS last FROM pane_activity').first()).last
 await applyForm(formFile('audited','Submitted At,Email\n2025-03-04T12:00Z,person@example.test'))
 const rows=(await f.db.prepare('SELECT actor,subject FROM pane_activity WHERE sequence>? ORDER BY sequence').bind(marker).all()).results
 assert.deepEqual(rows.map(row=>row.subject),['api:import/squarespace-plan','api:import/squarespace-apply'])
 assert.ok(rows.every(row=>row.actor===rows[0].actor&&row.actor))
})

test('submission exports isolate native and imported forms with identical form IDs',async()=>{
 const result=await applyForm(formFile('matching-id','Submitted At,Email\n2025-03-04T12:00Z,imported@example.test'))
 const formId=result.formId,id=crypto.randomUUID()
 const submission={formId,formName:'Native consultation',page:'contact',fields:[{key:'Email',label:'Email',type:'email',value:'native@example.test'}]}
 await f.db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at,form_id,submission) VALUES(?,?,?,?,?,?,?)')
  .bind(id,'Visitor','native@example.test','Consultation',new Date().toISOString(),formId,JSON.stringify(submission)).run()
 const response=form=>f.request('/app/submissions/export?form='+encodeURIComponent(form),{headers:{Cookie:owner}})
 assert.equal((await response(formId)).status,400)
 for(const [kind,address,other] of [['native','native','imported'],['imported','imported','native']]){
  const csv=await response(kind+':'+formId)
  assert.equal(csv.status,200)
  const contents=await csv.text()
  assert.ok(contents.includes(address+'@example.test'))
  assert.ok(!contents.includes(other+'@example.test'))
 }
 const inbox=await (await f.request('/app/inquiries',{headers:{Cookie:owner}})).text()
 for(const kind of ['native','imported'])assert.ok(inbox.includes('value="'+kind+':'+formId+'"'))
})

test('Squarespace keeps original address cells while mapping only searchable reply addresses',async()=>{
 const raw='\tvisitor@example.test\t',tooLong='longaddress'+'a'.repeat(240)+'@example.test'
 const input=formFile('address-review','Submitted At,Email\n2025-03-04T12:00Z,'+raw+'\n2025-03-04T12:00Z,'+tooLong)
 const result=await applyForm(input)
 assert.deepEqual(result.counts,{source:2,planned:1,carried:1,notCarried:1,written:1})
 const row=await f.db.prepare('SELECT email,submission FROM pane_messages WHERE id=?').bind(result.inventory[0].id).first()
 assert.equal(row.email,raw.trim())
 assert.equal(JSON.parse(row.submission).fields.find(field=>field.type==='email').value,raw)
 const found=await ok(await f.request('/api/pane/privacy/find',{method:'POST',headers:{Origin:origin,Cookie:owner,'Content-Type':'application/json'},body:JSON.stringify({email:raw.trim()})}))
 assert.ok(found.messages.some(message=>message.id===result.inventory[0].id))
})

test('the XML agent helper refuses invalid UTF-8 bytes before sending a changed source',async t=>{
 const scratch=await mkdtemp(join(tmpdir(),'pane-xml-'))
 t.after(()=>rm(scratch,{recursive:true,force:true}))
 const file=join(scratch,'source.xml'),session=join(scratch,'session')
 await writeFile(session,'local-fixture',{mode:0o600})
 let requests=0
 const server=createServer((_request,response)=>{requests++;response.end('{}')})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>new Promise(resolve=>server.close(resolve)))
 await writeFile(file,Buffer.concat([Buffer.from('<rss>'),Buffer.from([0xff]),Buffer.from('</rss>')]))
 for(const command of ['import-plan','import-apply']){
  await assert.rejects(promisify(execFile)(process.execPath,['scripts/pane.mjs',command,'--input',file,
   '--session-file',session,'--origin','http://127.0.0.1:'+server.address().port]))
 }
 assert.equal(requests,0)
})

test('an unreadable upload address gets a row exception while the next enquiry moves in',async()=>{
 const input=formFile('invalid-upload','Submitted At,File Upload\n2025-03-04T12:00Z,https://\n2025-03-04T12:05Z,')
 const result=await applyForm(input)
 assert.deepEqual(result.counts,{source:2,planned:1,carried:1,notCarried:1,written:1})
 assert.ok(result.inventory[0].reason)
})

for (const [kind, count] of [['subscribed',84], ['unsubscribed',20], ['cleaned',4], ['members',24]]) {
 test('Squarespace carries '+kind+' into the selected Pane destination', async()=>{
  const input={kind, sourceId:'fieldwork.example.com', destination:'pane', source:await squarespaceFixture(kind+'.csv')}
  const requests=outbound
  const before=await f.db.prepare('SELECT id,role,status FROM oa_operators ORDER BY id').all()
  const plan=await ok(await call('squarespace-plan',input))
  assert.deepEqual(plan.counts,{source:count,planned:count,carried:0,notCarried:0,written:0})
  const reviewed={...input,fingerprint:plan.fingerprint}
  assert.equal((await f.db.prepare('SELECT COUNT(*) AS n FROM pane_site_people WHERE kind=? AND source_id=?').bind(kind,input.sourceId).first()).n,0)
  assert.equal((await call('squarespace-apply',reviewed,member)).status,403)
  assert.equal((await call('squarespace-apply',{...reviewed,destination:undefined})).status,400)
  const applied=await ok(await call('squarespace-apply',reviewed))
  assert.deepEqual(applied.counts,{source:count,planned:count,carried:count,notCarried:0,written:count})
  assert.ok(applied.inventory.every(row=>row.state==='carried'))
  assert.doesNotMatch(JSON.stringify(applied),/@example\.com/)
  const rows=(await f.db.prepare('SELECT kind,email,fields,areas FROM pane_site_people WHERE source_id=? AND kind=? ORDER BY email').bind(input.sourceId,kind).all()).results
  const [header]=input.source.split('\r\n'),columns=header.split(',')
  const cell=v=>/[",\n\r]/.test(v)?'"'+v.replaceAll('"','""')+'"':v
  const lines=rows.map(row=>{
   const fields=JSON.parse(row.fields)
   assert.equal(row.email,fields.Email)
   assert.deepEqual(JSON.parse(row.areas),kind==='members'?fields['Member areas'].split(', '):[])
   return columns.map(key=>cell(fields[key])).join(',')
  })
  assert.equal([header,...lines,''].join('\r\n'),input.source)
  const replay=await ok(await call('squarespace-apply',reviewed))
  assert.deepEqual(replay.counts,{...applied.counts,written:0})
  assert.equal(outbound,requests)
  assert.deepEqual((await f.db.prepare('SELECT id,role,status FROM oa_operators ORDER BY id').all()).results,before.results)
 })
}

test('Squarespace opt-outs and bounces govern the owner’s recipient list regardless of import order or concurrent replay',async()=>{
 const sourceId='circle.news', segment=(kind,source,list=sourceId)=>({destination:'pane',sourceId:list,kind,source})
 const read=async()=>ok(await f.request('/api/pane/audience?sourceId='+sourceId,{headers:{Cookie:owner}}))
 const a='reader-a@example.test',b='reader-b@example.test',c='reader-c@example.test'
 const active=segment('subscribed','Email,First Name,Consent source,Subscriber since\n'+[a,b,c].map(email=>[email,'Renée','Garden newsletter','2024-02-29'].join(',')).join('\n'))
 const optout=segment('unsubscribed','Email\n'+a.toUpperCase(),'prior-list')
 const cleaned=segment('cleaned','Email\n'+b)
 await applyForm(optout)
 const planned=await ok(await call('squarespace-plan',active))
 assert.match(planned.inventory[0].reason,/suppress/)
 const concurrent=await Promise.all([0,1].map(async()=>ok(await call('squarespace-apply',{...active,fingerprint:planned.fingerprint}))))
 assert.deepEqual(concurrent.map(x=>x.counts.written).sort(),[0,2])
 assert.deepEqual((await read()).recipients.map(p=>p.email).sort(),[b,c])
 await applyForm(cleaned)
 const replay=await applyForm(active)
 assert.deepEqual(replay.counts,{source:3,planned:1,carried:1,notCarried:2,written:0})
 assert.ok(replay.inventory.slice(0,2).every(r=>r.reason.includes('suppress')))
 const final=await read()
 const reordered=await applyForm({...active,source:'Consent source,Subscriber since,First Name,Email\nGarden newsletter,2024-02-29,Renée,'+c})
 assert.deepEqual(reordered.counts,{source:1,planned:1,carried:1,notCarried:0,written:0})
 assert.equal(final.next,null)
 assert.deepEqual(final.recipients.map(p=>p.fields),[{Email:c,'First Name':'Renée','Consent source':'Garden newsletter','Subscriber since':'2024-02-29'}])
 for(const [identity,status] of [[member,403],['',401]])assert.equal((await f.request('/api/pane/audience?sourceId='+sourceId,{headers:{Cookie:identity}})).status,status)
 const repeatOptOut=await applyForm(segment('unsubscribed','Email,First Name,Custom note\n'+c+',Before,A\n'+c+',After,B','other-list'))
 assert.equal(repeatOptOut.counts.carried,2)
 assert.deepEqual((await read()).recipients,[])
 const dup=await applyForm(segment('subscribed','Email\ndup@example.test\ndup@example.test','duplicate'))
 assert.deepEqual(dup.counts,{source:2,planned:1,carried:1,notCarried:1,written:1})
 assert.match(dup.inventory[1].reason,/row 2/)
 const conflicting=await applyForm(segment('members','Email,Member areas\n'+c+',Circle\n'+c+',Other','ambiguous'))
 assert.equal(conflicting.counts.notCarried,2)
 assert.equal(conflicting.counts.written,0)
 for(const source of ['Email,Member areas\ninvalid,Circle','Email,Member areas\n'+c+',','Email,Member areas,Status\n'+c+',Circle,Expired','Email,Member areas,Password\n'+c+',Circle,'+crypto.randomUUID()]){
  const refused=await applyForm(segment('members',source))
  assert.equal(refused.counts.notCarried,1)
  assert.ok(refused.inventory[0].reason)
 }
})

test('an imported member signs in to their original area, never enters the workspace, and loses access after erasure',async()=>{
 const hosted='https://pane.example.test', relay='https://member-mail.example.test/submit', deliveries=[]
 const app=await runtime({bindings:{AUTH_ORIGIN:hosted,AUTH_LOCAL:'false',MAIL_PROVIDER:'rer',MAIL_RELAY_URL:relay,MAIL_API_KEY:crypto.randomUUID()},outboundService:async request=>{
  assert.equal(request.url,relay)
  deliveries.push(await request.json())
  return Response.json({messageId:'local-sink'},{status:202})
 }})
 let cookie=''
 const post=(path,body)=>app.request(hosted+path,{method:'POST',headers:{Cookie:cookie,Origin:hosted,'Content-Type':'application/json'},body:JSON.stringify(body)})
 const get=(path,identity='')=>app.request(hosted+path,{headers:{Cookie:identity}})
 const submit=(path,values)=>app.request(hosted+path,{method:'POST',headers:{Origin:hosted,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)})
 try{
  const boot=await post('/auth/bootstrap',{token:settings.SETUP_TOKEN,displayName:'Circle owner'})
  assert.equal(boot.status,303)
  cookie=boot.headers.get('set-cookie').split(';')[0]
  const input={kind:'members',sourceId:'circle',destination:'pane',source:await squarespaceFixture('members.csv')}
  const plan=await ok(await post('/api/pane/import/squarespace-plan',input))
  const apply=()=>post('/api/pane/import/squarespace-apply',{...input,fingerprint:plan.fingerprint})
  assert.equal((await ok(await apply())).counts.written,24)
  const site=JSON.parse(await readFile('fixtures/static-site.json','utf8'))
  site.pages[1].access={mode:'member-area',sourceId:'circle',area:'Fieldwork Circle'}
  site.pages[2].access={mode:'member-area',sourceId:'circle',area:'Site Walks'}
  const draft=await ok(await post('/api/pane/prepare',{site}))
  await ok(await post('/api/pane/publish',{revision:draft.id}))
  assert.equal((await get('/site/about')).status,403)
  assert.equal((await get('/site/about',cookie)).status,403)
  assert.equal(deliveries.length,0)
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_member_proofs').first()).n,0)
  const email='member-001@example.com'
  assert.equal((await submit('/site/services?member=request',{email})).status,202)
  assert.equal(deliveries.length,0)
  assert.equal((await submit('/site/about?member=request',{email})).status,202)
  assert.equal(deliveries.length,1)
  assert.equal(deliveries[0].to,email)
  const code=deliveries[0].text.split(' ').at(-1)
  const confirmed=await submit('/site/about?member=confirm',{code})
  assert.equal(confirmed.status,303)
  const session=confirmed.headers.get('set-cookie').split(';')[0]
  assert.equal((await submit('/site/about?member=confirm',{code})).status,403)
  const allowed=await get('/site/about',session)
  assert.equal(allowed.status,200)
  assert.match(allowed.headers.get('cache-control'),/private, no-store/)
  assert.ok((await allowed.text()).includes(site.pages[1].body))
  assert.equal((await get('/site/services',session)).status,403)
  assert.equal((await get('/api/pane',session)).status,401)
  // Fresh owner proof is required to export and erase personal data.
  await post('/auth/magic-link',{email:settings.OWNER_EMAIL})
  const token=new URL(deliveries.at(-1).text.match(/https:\/\/[^\s]+/)[0]).searchParams.get('token')
  const fresh=await post('/auth/confirm',{token})
  assert.equal(fresh.status,303)
  cookie=fresh.headers.get('set-cookie').split(';')[0]
  const archive=await installationArchive(app.db),restored=await runtime()
  try{
   await restoreArchive(restored.db,archive)
   const restoredAreas=await restored.db.prepare('SELECT areas FROM pane_site_people WHERE email=?').bind(email).first('areas')
   assert.deepEqual(JSON.parse(restoredAreas),['Fieldwork Circle'])
   assert.equal((await restored.db.prepare('SELECT COUNT(*) AS n FROM pane_member_proofs').first()).n,0)
  }finally{await restored.mf.dispose()}
  const personal=await ok(await post('/api/pane/privacy/export',{email}))
  assert.equal(personal.sitePeople[0].fields['Member since'],'2024-05-08')
  const erased=await ok(await post('/api/pane/privacy/erase',{email,confirm:'erase-person-data'}))
  assert.equal(erased.erasedSitePeople,1)
  assert.equal((await get('/site/about',session)).status,403)
  assert.equal((await app.db.prepare('SELECT COUNT(*) AS n FROM pane_member_proofs WHERE email=?').bind(email).first()).n,0)
  const replay=await ok(await apply())
  assert.deepEqual(replay.counts,{source:24,planned:23,carried:23,notCarried:1,written:0})
  assert.match(replay.inventory[0].reason,/erasure/)
 }finally{await app.mf.dispose()}
})
