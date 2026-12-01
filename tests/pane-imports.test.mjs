import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {crawlEdge,sourceOrigin} from './import-crawl-edge.mjs'
import {runtime,origin,settings} from './runtime.mjs'
import {createPortability,readArchive} from '@runeditrun/rer/modules/portability'
import {productPolicy} from '../scripts/pane-policy.mjs'
import {createOperatorAuth} from '../src/modules/operator-auth/index.mjs'
let f,owner,member,verifiedCapture
const edge=crawlEdge()
const source=await readFile('fixtures/imports/migration-report.json','utf8')
const call=(action,body,cookie=owner)=>f.request('/api/pane/import/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie??''},body:JSON.stringify(body)})
const ok=async response=>{assert.equal(response.status,200,await response.clone().text());return response.json()}
const data=async()=>ok(await f.request('/api/pane',{headers:{Cookie:owner}}))
before(async()=>{
 f=await runtime({outboundService:edge.fetch})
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
 assert.equal(r.format,'wordpress-wxr');assert.equal(r.counts.post.source,100);assert.equal(r.counts.comment.source,50);assert.equal(r.counts['comment:approved'].source,17);assert.equal(r.counts['comment:pending'].source,17);assert.equal(r.counts['comment:spam'].source,16)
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

test('Squarespace XML maps published pages to one unpublished draft and reports skipped items',async()=>{
 const xml=await readFile('fixtures/imports/squarespace.xml','utf8')
 const before=await data(),requests=edge.requests.length
 const plan=await ok(await call('dry-run',{source:xml}))
 const {report,site}=plan
 assert.equal(report.format,'squarespace-wxr')
 assert.deepEqual(await data(),before)
 assert.equal(site.name,'Atelier "Le Vélo", Portland')
 assert.equal(site.description,'')
 assert.equal(site.home,'welcome')
 assert.deepEqual(site.pages.map(page=>page.slug),['contact','welcome','about','services','hours','services/faq','workshop-policies'])
 assert.deepEqual(site.pages[1],{slug:'welcome',title:'Atelier "Le Vélo", Portland',body:'Welcome to Le Vélo Repairs, rentals & more. See services or get in touch.',importedHtml:'<div><h2>Welcome to Le Vélo</h2><p>Repairs, rentals &amp; more. <a href="/site/services#tune-ups">See services</a> or <a href="/site/contact">get in touch</a>.</p></div>'})
 assert.equal(report.inventory.find(item=>item.target==='/site').oldUrl,'https://synthetic-pane-veloworkshop.squarespace.com/')
 assert.equal(report.inventory.find(item=>item.target==='/site/services/faq').oldUrl,'https://synthetic-pane-veloworkshop.squarespace.com/services/faq')
 assert.equal(report.counts.page.source,13)
 assert.equal(report.counts.page.planned,7)
 assert.equal(new Set(report.inventory.map(item=>item.id)).size,report.inventory.length)
 const skipped=report.inventory.filter(item=>item.kind==='page'&&!item.target).map(item=>item.reason)
 assert.deepEqual(skipped,[
  'A page needs a title and visible text.','A page needs a title and visible text.',
  'Only published Squarespace pages can become active draft pages.',
  'Duplicate Squarespace item ID 4. This item was skipped.','Duplicate page address.',
  'Use a clean lowercase URL with letters, numbers, hyphens and optional folders; search and visit are reserved.',
 ])
 const post=report.inventory.find(item=>item.kind==='post')
 assert.equal(post.fields['wp:post_date_gmt'],'2026-11-14 19:37:03')
 assert.equal(post.fields.pubDate,'Sat, 14 Nov 2026 19:37:03 +0000')
 assert.equal(post.target,null)
 for(const field of ['category','wp:postmeta','dc:creator','excerpt:encoded','wp:comment_status'])assert.ok(post.sourceOnlyFields.includes(field),field)
 assert.deepEqual(report.inventory.find(item=>item.id==='squarespace-site-metadata').sourceOnlyFields,['language','pubDate'])
 assert.ok(report.inventory.find(item=>item.kind==='author').sourceOnlyFields.includes('wp:author_email'))
 assert.ok(report.inventory.find(item=>item.title==='Repeated service record').sourceOnlyFields.includes('content:encoded'))
 assert.match(report.inventory.find(item=>item.kind==='media').oldUrl,/workbench\.jpg$/)
 assert.equal(report.inventory.find(item=>item.kind==='form').destination,'mailto:hello@example.test')

 const customDomain=xml.replace('https://synthetic-pane-veloworkshop.squarespace.com','https://bikes.example.test')
 const custom=await ok(await call('dry-run',{source:customDomain}))
 assert.equal(custom.report.format,'squarespace-wxr')
 assert.equal(custom.report.inventory.find(item=>item.target==='/site/services/faq').oldUrl,'https://bikes.example.test/services/faq')
 await Promise.all([call('apply',{source:xml,fingerprint:custom.fingerprint}).then(response=>assert.equal(response.status,400)),
  call('dry-run',{source:xml},member).then(response=>assert.equal(response.status,403))])
 const job=await ok(await call('apply',{source:xml,fingerprint:plan.fingerprint}))
 assert.equal(job.report.counts.page.applied,7)
 assert.equal(job.report.counts.post.applied,0)
 assert.equal(job.report.counts.media.applied,0)
 const state=await data()
 assert.equal(state.live,before.live)
 assert.equal(state.draft.id,job.report.revision)
 assert.deepEqual(state.draft.site.pages,site.pages)
 const preview=await f.request('/preview/'+state.draft.id,{headers:{Cookie:owner}})
 assert.equal(preview.status,200)
 assert.match(await preview.text(),/<a href="\.\/services#tune-ups">See services<\/a>/)
 assert.ok(job.report.failures.some(issue=>issue.check==='rendered-document-text'&&/without a published-page capture/.test(issue.reason)))
 assert.equal(job.report.failures.some(issue=>['rendered-text','rendered-heading','rendered-list','rendered-link','anchor'].includes(issue.check)),false)
 assert.deepEqual((await ok(await call('dry-run',{job:job.id}))).report,job.report)
 const replay=await ok(await call('apply',{source:xml,fingerprint:plan.fingerprint}))
 assert.equal(replay.id,job.id)
 assert.equal(replay.report.revision,job.report.revision)
 assert.deepEqual((await data()).revisions,state.revisions)
 assert.equal(edge.requests.length,requests)

 const company=await runtime({bindings:{OWNER_EMAIL:'other-company@example.test',INSTALLATION_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex')}})
 try{
  const boot=await company.request('/auth/bootstrap',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token:settings.SETUP_TOKEN,displayName:'Other company'})})
  assert.equal(boot.status,303)
  const cookie=boot.headers.get('set-cookie').split(';')[0]
  await company.request('/setup',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'confirm=yes'})
  const foreign=(action,body,session=cookie)=>company.request('/api/pane/import/'+action,{method:'POST',headers:{Origin:origin,Cookie:session,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal((await foreign('dry-run',{job:job.id},owner)).status,401)
  assert.equal((await foreign('dry-run',{job:job.id})).status,400)
  assert.equal((await foreign('apply',{source:xml,fingerprint:plan.fingerprint})).status,400)
  assert.equal((await company.db.prepare('SELECT COUNT(*) AS count FROM ik_jobs').first()).count,0)
  assert.equal((await company.db.prepare('SELECT id FROM pane_revisions WHERE id=?').bind(job.report.revision).first()),null)
  assert.deepEqual(await data(),state)
 }finally{await company.mf.dispose()}

 await ok(await call('undo',{job:job.id}))
 assert.equal((await data()).draft?.id??null,before.draft?.id??null)
})

test('explicit Squarespace selection handles custom-domain absolute URLs, slash aliases and an invalid item URL',async()=>{
 const originUrl='https://bikes.example.test'
 const xml=(await readFile('fixtures/imports/squarespace.xml','utf8'))
  .replace('https://synthetic-pane-veloworkshop.squarespace.com',originUrl)
  .replaceAll(/<link>(\/[^<]*)<\/link>/g,(_,path)=>`<link>${originUrl}${path}</link>`)
  .replace('href="/services#','href="/services/#')
  .replace(`<link>${originUrl}/empty</link>`,'<link>urn:synthetic:empty</link>')
 const input={source:xml,sourceFormat:'squarespace-wxr'}
 const plan=await ok(await call('dry-run',input))
 assert.equal(plan.site.home,'welcome')
 assert.equal(plan.report.counts.page.planned,7)
 assert.match(plan.site.pages.find(page=>page.slug==='welcome').importedHtml,/href="\/site\/services#tune-ups"/)
 assert.equal(plan.report.inventory.find(item=>item.title==='Empty page').reason,'Invalid Squarespace item URL. This item was skipped.')
 const wrongFormat=await call('apply',{...input,sourceFormat:'wordpress-wxr',fingerprint:plan.fingerprint})
 assert.equal(wrongFormat.status,400)
 const job=await ok(await call('apply',{...input,fingerprint:plan.fingerprint}))
 assert.equal(job.report.counts.page.applied,7)
 assert.equal(job.report.failures.some(issue=>['rendered-link','link','anchor'].includes(issue.check)&&issue.reason.includes('/services/')),false)
 assert.deepEqual((await ok(await call('dry-run',{job:job.id}))).report,job.report)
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


test('verified capture receipts survive installation archive restore and report reads grant no further network authority',async()=>{
 const service=await createPortability({db:f.db,policy:productPolicy}),id=await service.exports.create()
 while((await service.exports.advance(id,{maxParts:100})).phase==='building'){}
 const records=[];for await(const record of readArchive(await service.exports.download(id)))records.push(record)
 const destination=await runtime({outboundService:()=>{throw Error('Restored report unexpectedly requested the network')}})
 try{
  const restore=await createPortability({db:destination.db,policy:productPolicy}),job=await restore.imports.create(records[0])
  for(const part of records.filter(record=>record.kind==='part'))await restore.imports.uploadPart(job,part.index,part)
  const closing=records.at(-1),result=await restore.imports.finalize(job,{contentHash:closing.contentHash,archiveHash:closing.archiveHash})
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
