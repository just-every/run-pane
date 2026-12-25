import type {transferChoices} from '../post-transfer'
import type { publishingControls } from '../publisher-control'
import {escape,form,hidden,key,when} from './kit'

export function publishers(data:Awaited<ReturnType<typeof publishingControls>>&{transfers:Awaited<ReturnType<typeof transferChoices>>},zone:string,locale?:string){
 const generation=hidden('generation',String(data.generation))
 const lifetime=` <label>Access lasts<select name="days">${Array.from({length:30},(_,i)=>`<option value="${i+1}"${i===6?' selected':''}>${i+1} day${i?'s':''}</option>`).join('')}
 <option value="until-revoked">Until revoked</option></select></label>
`
 const stop=data.stopped?'resume':'stop'
 const transfers=data.transfers.map(({title,successors,...draft})=>{
  const fields=Object.entries(draft).map(([key,value])=>hidden(key,String(value))).join('')
  const options=data.grants.filter(g=>successors.includes(g.id)).map(g=>
   `<option value="${escape(g.id)}">${escape(g.name)} · ${JSON.parse(g.scopes).includes('posts:schedule')?g.publication:'writing only'} · ${escape(g.id)}</option>`).join('')
  return `<article><h3>${escape(title)} · ${escape(draft.blog)}</h3>
   <p><a href="/app/posts?id=${encodeURIComponent(draft.id)}">Inspect post ${escape(draft.id)}</a> · From ${escape(draft.from)} · Revision ${escape(draft.base)}</p>
   <form class="edit-form" action="/app/publishers/transfer" method="post">${key()}${generation}${fields}
   <label>New writer<select required name="to"><option value="">Choose a grant</option>${options}</select></label>
   <button type="submit" class="secondary">Transfer this draft</button></form></article>`
 }).join('')
 const pending=data.requests.map(request=>{
  const grant=data.grants.find(item=>item.id===request.agent)
  const fields=hidden('id',request.id)+hidden('revision',request.revision)
  const action=request.action==='rollback'?'restore':'publish'
  return `<article class="card"><h3>${escape(grant?.name)} wants to ${action}</h3>
    <p>Agent <code>${escape(request.agent)}</code> · ${when(request.created_at,'short',zone,locale)}</p>
    <p>Revision <code>${escape(request.revision)}</code></p>
    <div class="actions"><a class="text-link" href="/preview/${encodeURIComponent(request.revision)}">Preview exact revision</a>
    ${form('/app/publishers/approve',fields,'Approve and '+action,'primary')}
    ${form('/app/publishers/deny',fields,'Deny','secondary')}</div></article>`
 }).join('')
 const schedules=data.schedules.map(plan=>{
  const grant=data.grants.find(item=>item.id===plan.agent)
  const {at}=plan
  const fields=hidden('id',plan.id)+hidden('revision',plan.revision)+hidden('at',at)
  return `<article class="card"><h3>${escape(grant?.name)} · ${plan.state==='pending'?'Review needed':'Scheduled'}</h3>
   <p>Publish what this revision changes at ${when(new Date(plan.due),'full',zone,locale)} (<code>${at}</code>), up to 15 minutes late. Pages it did not change stay as they are on the website by then.</p>
   <p>Revision <code>${escape(plan.revision)}</code> · Agent <code>${escape(plan.agent)}</code></p>
   ${plan.reason?'<p>'+escape(plan.reason)+'</p>':''}${plan.later?`<p>The same pages change again on ${plan.later===1?'1 later day, which ends':plan.later+' later days, which end'} with it. Every day is listed in <a href="/app/sites">Sites</a>.</p>`:''}
   <div class="actions"><a class="text-link" href="/preview/${encodeURIComponent(plan.revision)}">Preview exact revision</a>
   ${plan.state==='pending'?form('/app/publishers/schedule-approve',fields,'Approve schedule','primary')+
    form('/app/publishers/schedule-deny',fields,'Deny','secondary'):''}
   ${form('/app/publishers/schedule-cancel',fields,plan.later?`Cancel schedule and ${plan.later} later day${plan.later===1?'':'s'}`:'Cancel schedule','secondary')}</div></article>`
 }).join('')
 const dates=data.dates.map(plan=>{
  const fields=hidden('id',plan.id)+hidden('revision',plan.revision)+hidden('at',plan.at)+hidden('target',plan.target)+hidden('hash',plan.hash)
  return `<article class="card"><h3>${escape(plan.target)} · ${plan.state==='pending'?'Review needed':'Scheduled'}</h3>
   <p>Agent ${escape(plan.agent)} · Publish only this copy at ${plan.at}, up to 15 minutes late.</p>
   <p>Revision ${escape(plan.revision)} · ${escape(plan.hash)}</p>
   <details><summary>Inspect submitted copy</summary><pre>${escape(JSON.stringify(plan.copy,null,2))}</pre></details>
   ${plan.reason?'<p>'+escape(plan.reason)+'</p>':''}
   <div class="actions">${plan.state==='pending'?form('/app/publishers/date-approve',fields,'Approve date','primary')+
    form('/app/publishers/date-deny',fields,'Deny','secondary'):''}
   ${form('/app/publishers/date-cancel',fields,'Cancel date','secondary')}</div></article>`
 }).join('')
 const grants=data.grants.map(grant=>{
  const person=data.operators.find(person=>person.id===grant.operator_id)
  const scopes:string[]=JSON.parse(grant.scopes)
  // The door gives a look-only key no tool that writes, whatever this grant would allow.
  const looks=grant.own_key==='look'
  const policy=grant.own_key?`${looks?'Looks only':'Looks and works'}, with a key from <a href="/agents/keys">your agents’ keys</a>`:grant.business?'Decided by your <a href="/agents">company policy</a>':scopes.includes('posts:write')&&!scopes.includes('posts:schedule')?'Private writing only':
   grant.publication==='review'?'Review every revision':'Autonomous publishing'
  const status=grant.revoked_at?'Revoked':grant.expires_at&&grant.expires_at<=Date.now()?'Expired':data.stopped?'Stopped':grant.active?'Active':'Inactive'
  return `<article class="card"><h3>${escape(grant.name)} · ${status}</h3>
    <p>${escape(person?.display_name??'Former writer')} · ${policy} · ${grant.rollback_allowed?'Can restore':'No rollback'}</p>
    <p>Permissions · ${looks?'read this website':escape(scopes.join(', '))}</p>
    <p>${grant.expires_at?'Expires '+when(new Date(grant.expires_at),'full',zone,locale):'Until revoked'} · Agent <code>${escape(grant.id)}</code></p>
    ${grant.revoked_at?'':form('/app/publishers/revoke',hidden('id',grant.id),'Revoke '+grant.name,'secondary small')}</article>`
 }).join('')
 const integrations=data.integrations.map(grant=>`<article class="card"><h3>${escape(grant.name)}</h3>
  <p>${escape(grant.display_name)} · ${escape(JSON.parse(grant.scopes).join(', '))}</p>
  <p>${grant.revoked_at?'Revoked':grant.expires_at?'Expires '+when(new Date(grant.expires_at),'full',zone,locale):'Until revoked'} · <code>${escape(grant.id)}</code></p>
  ${grant.revoked_at?'':form('/app/tokens/revoke',hidden('id',grant.id),'Revoke '+grant.name,'secondary small')}</article>`).join('')
 return `<div class="publishers"><h1>Agent publishing</h1>
 <section class="card"><h2>The agent on your own computer</h2>
 <p>Make a key for it, see what it did last and stop it at any time. It needs no Business account.</p>
 <p><a class="button secondary" href="/agents/keys">Let your own agent in</a></p></section>
 <section class="card agent-stop"><div><h2>${data.stopped?'Agent access is stopped':'Emergency stop'}</h2>
 <p>Stop suspends all Pane tokens, including reporting and imports. It cancels agent schedules and pending reviews and leaves the live site in place. Resume restores unexpired, unrevoked access. Agents must prepare again.</p></div>
 ${form('/app/publishers/'+stop,generation,data.stopped?'Resume agents':'Stop agents','secondary')}</section>
 <div class="sites-body"><div><section><h2>Waiting for review</h2>${pending||'<p>No pending revisions.</p>'}</section>
 <section><h2>Agent schedules</h2>${(dates+schedules)||'<p>No upcoming publications.</p>'}</section>
 <section><h2>Publishing grants</h2>${grants||'<p>Only the owner can publish. No grants yet.</p>'}</section></div>
 ${data.stopped?'':`<form class="card edit-form" action="/app/publishers/create" method="post">
 <h2>Delegate publishing</h2>${generation}
 <p>The agent can edit public page text, hours and prices, then publish the whole revision. Choose additional changes below. Access, consent, private files and code stay outside this grant.</p>
 <label>Agent name<input name="name" maxlength="80" autocomplete="off" required></label>
 <label>Act for<select name="operatorId" required><option value="">Choose a page writer</option>
 ${data.people.map(p=>`<option value="${escape(p.id)}">${escape(p.display_name)} · ${p.role==='member'?'editor':escape(p.role)}</option>`).join('')}</select></label>
 <label>Publication policy<select name="policy" required><option value="">Choose who decides</option>
 <option value="review">Review every revision here</option><option value="autonomous">Publish without review</option></select></label>
 <label><input type="checkbox" name="forms" value="yes"> Manage public inquiry forms and placements</label>
 <label><input type="checkbox" name="media" value="yes"> Edit inline images, public galleries and their text sections</label>
 <label><input type="checkbox" name="upkeep" value="yes"> Edit page links and search settings</label>
 <label><input type="checkbox" name="pages" value="yes"> Add new public text pages. Existing pages cannot be removed or renamed</label>
 <label><input type="checkbox" name="measure" value="yes"> Choose what the website counts, and connect your own Vane</label>
 <label><input type="checkbox" name="schedule" value="yes"> Schedule whole revisions under the same policy</label>
 <label>Optional scheduled targets (requires scheduling). Space-separated post:ID or item:COLLECTION:ID. * grants all matching IDs, including future copy.<input name="dates"></label>
 <label><input type="checkbox" name="rollback" value="yes"> Allow rollback under the same policy</label>
 ${lifetime}
 <p>The token downloads once. Keep it outside the checkout with mode 0600. Reload to see the grant. To change it, revoke and issue a new one.</p>
 <button type="submit" class="primary">Grant and download token</button></form>`}
 </div>
 ${data.stopped?'':`<section class="card"><h2>Delegate posts</h2>
 <p>Give a writer access to its own text posts in one published blog. This separate token cannot edit pages, configure blogs or publish the site.</p>
 ${data.blogs.length?`<form class="edit-form" action="/app/publishers/create" method="post">${generation}
 <label>Agent name<input name="name" maxlength="80" autocomplete="off" required></label>
 <label>Responsible author<select name="operatorId" required><option value="">Choose an author</option>
 ${data.postWriters.map(p=>`<option value="${escape(p.id)}">${escape(p.display_name)}</option>`).join('')}</select></label>
 <label>Published blog<select name="postBlog" required><option value="">Choose a blog</option>
 ${data.blogs.map(b=>`<option value="${escape(b.id)}">${escape(b.title)} · ${escape(b.id)}</option>`).join('')}</select></label>
 <label><input type="checkbox" name="schedule" value="yes"> Allow scheduled publication of this grant’s submitted posts</label>
 <label>Policy for allowed dates<select name="policy" required><option value="">Choose who decides</option>
 <option value="review">Review each date here</option><option value="autonomous">Publish at the scheduled time without review</option></select></label>
 ${lifetime}
 <p>Without scheduling, submissions stay private for a native owner. Download once and keep the file private with mode 0600.</p>
 <button type="submit" class="primary">Grant post access and download token</button></form>`:'<p>Publish a blog first.</p>'}</section>`}
 ${data.stopped?'':`<section class="card"><h2>Transfer a private draft</h2>
 <p>The previous writer loses this post. The new writer keeps its existing permissions and must submit again.
 Only unpublished working drafts with another active grant in the same blog qualify. Resolve open agent reviews and dates first.</p>
 ${transfers||'<p>No eligible drafts.</p>'}</section>`}
 <div class="sites-body"><section><h2>Integration tokens</h2>${integrations||'<p>No integrations yet.</p>'}</section>
 ${data.stopped?'':`<form class="card edit-form" action="/app/tokens/create" method="post">
 <h2>Delegate inbox or reporting</h2>${generation}
 <p>This separate token cannot change the site. It sends email only if you allow replies. Choose permissions the person already has. Inbox access includes personal data.</p>
 <label>Integration name<input name="name" maxlength="80" autocomplete="off" required></label>
 <label>Act for<select name="operatorId" required><option value="">Choose a person</option>
 ${data.operators.map(person=>`<option value="${escape(person.id)}">${escape(person.display_name)} · ${escape(person.role==='member'&&person.roles?JSON.parse(person.roles).join(', '):person.role)}</option>`).join('')}</select></label>
 <label><input type="checkbox" name="scopes" value="inquiries:read"> Read private inquiry text, contact details and the page or campaign that led to each</label>
 <label><input type="checkbox" name="scopes" value="inquiries:triage"> Mark inquiries answered elsewhere, booked, closed or spam without review</label>
 <label><input type="checkbox" name="scopes" value="inquiries:reply"> Email replies to people who inquired, without review</label>
 <label><input type="checkbox" name="scopes" value="inquiries:send"> Send an undelivered inquiry to the connected sales tool again</label>
 <label><input type="checkbox" name="scopes" value="stops:read"> Read the addresses of people who said not to write to them</label>
 <label><input type="checkbox" name="scopes" value="stops:write"> Bring the stops people said to other tools, so that Pane sends them no letter</label>
 <label><input type="checkbox" name="scopes" value="reports:read"> Read aggregate outcomes</label>
 <label><input type="checkbox" name="scopes" value="analytics:read"> Read lifetime traffic, published goals and campaign counts by UTC date</label>
 ${lifetime}
 <p>Store the download privately with mode 0600. Reload to see the grant.</p>
 <button type="submit" class="primary">Grant and download integration token</button></form>
 <form class="card edit-form" action="/app/tokens/create" method="post">
 <h2>Delegate moving in</h2>${generation}
 <p>For the agent that brings your old website here. This separate token checks an export and makes an unpublished draft of a whole website from it: pages, posts, forms, menu, redirects from old addresses, pictures and PDFs. It brings past answers into the inbox, closed, and can undo its own import. It reads which pages, posts and forms the draft would replace. It cannot publish, send anything, read the inbox or choose who is emailed. Moves has the same steps for you.</p>
 <input type="hidden" name="scopes" value="imports:write"><input type="hidden" name="scopes" value="status:read">
 <label>Agent name<input name="name" maxlength="80" autocomplete="off" required></label>
 <label>Act for<select name="operatorId" required><option value="">Choose an owner or admin</option>
 ${data.operators.filter(person=>person.role!=='member').map(person=>`<option value="${escape(person.id)}">${escape(person.display_name)} · ${escape(person.role)}</option>`).join('')}</select></label>
 ${lifetime}
 <p>Store the download privately with mode 0600. Revoke it when the old website is closed.</p>
 <button type="submit" class="primary">Grant and download move-in token</button></form>`}
 </div></div>`
}
