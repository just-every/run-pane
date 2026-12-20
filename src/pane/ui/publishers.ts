import type { publishingControls } from '../publisher-control'
import {escape,form,hidden,when} from './kit'

export function publishers(data:Awaited<ReturnType<typeof publishingControls>>,zone:string,locale?:string){
 const generation=hidden('generation',String(data.generation))
 const stop=data.stopped?'resume':'stop'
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
 const grants=data.grants.map(grant=>{
  const person=data.people.find(person=>person.id===grant.operator_id)
  const status=grant.revoked_at?'Revoked':grant.expires_at&&grant.expires_at<=Date.now()?'Expired':data.stopped?'Stopped':grant.active?'Active':'Inactive'
  return `<article class="card"><h3>${escape(grant.name)} · ${status}</h3>
    <p>${escape(person?.display_name??'Former page writer')} · ${grant.publication==='review'?'Review every revision':'Autonomous publishing'} · ${grant.rollback_allowed?'Can restore':'No rollback'}</p>
    <p>${grant.expires_at?'Expires '+when(new Date(grant.expires_at),'full',zone,locale):'Until revoked'} · Agent <code>${escape(grant.id)}</code></p>
    ${grant.revoked_at?'':form('/app/publishers/revoke',hidden('id',grant.id),'Revoke '+grant.name,'secondary small')}</article>`
 }).join('')
 return `<div class="publishers"><h1>Agent publishing</h1>
 <section class="card agent-stop"><div><h2>${data.stopped?'Agent access is stopped':'Emergency stop'}</h2>
 <p>Stop suspends all Pane tokens, including reporting and imports. It cancels pending reviews and leaves the live site in place. Resume restores unexpired, unrevoked access. Agents must prepare again.</p></div>
 ${form('/app/publishers/'+stop,generation,data.stopped?'Resume agents':'Stop agents','secondary')}</section>
 <div class="sites-body"><div><section><h2>Waiting for review</h2>${pending||'<p>No pending revisions.</p>'}</section>
 <section><h2>Publishing grants</h2>${grants||'<p>Only the owner can publish. No grants yet.</p>'}</section></div>
 ${data.stopped?'':`<form class="card edit-form" action="/app/publishers/create" method="post">
 <h2>Delegate publishing</h2>${generation}
 <p>The agent can edit public page text, hours and prices, then publish the whole revision. Forms, access and code stay with the owner.</p>
 <label>Agent name<input name="name" maxlength="80" autocomplete="off" required></label>
 <label>Act for<select name="operatorId" required><option value="">Choose a page writer</option>
 ${data.people.map(p=>`<option value="${escape(p.id)}">${escape(p.display_name)} · ${p.role==='member'?'editor':escape(p.role)}</option>`).join('')}</select></label>
 <label>Publication policy<select name="policy" required><option value="">Choose who decides</option>
 <option value="review">Review every revision here</option><option value="autonomous">Publish without review</option></select></label>
 <label><input type="checkbox" name="rollback" value="yes"> Allow rollback under the same policy</label>
 <label>Access lasts<select name="days">${Array.from({length:30},(_,i)=>`<option value="${i+1}"${i===6?' selected':''}>${i+1} day${i?'s':''}</option>`).join('')}
 <option value="until-revoked">Until revoked</option></select></label>
 <p>The token downloads once. Keep it outside the checkout with mode 0600. Reload to see the grant. To change it, revoke and issue a new one.</p>
 <button type="submit" class="primary">Grant and download token</button></form>`}
 </div></div>`
}
