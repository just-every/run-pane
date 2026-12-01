import type { Dashboard,Site,Page } from '../model'
import { fieldTypes } from '../forms'
import { leadField, nativeContactId, nativeContactKeys } from '../lead-webhooks'
import { escape,key,hidden } from './kit'
export function placementSettings(site:Site,page:Page){return `<details><summary>Form placement</summary><label for="reusable-form">Reusable form</label><select id="reusable-form" name="page.${page.slug}.formId"><option value="">${page.kind==='contact'||page.slug==='contact'?'Default contact form':'No form'}</option>${(site.forms??[]).map(form=>`<option value="${escape(form.id)}"${page.formId===form.id?' selected':''}>${escape(form.name)}</option>`).join('')}</select></details>`}
function webhookForms(data:Dashboard) {
 const forms = new Map((data.draft?.site.forms ?? []).map(form => [form.id,form]))
 for (const form of data.live?.site.forms ?? []) forms.set(form.id,form)
 const routes = [
  { id:nativeContactId, name:'Built-in Contact', keys:nativeContactKeys },
  ...[...forms.values()].map(form => ({ id:form.id, name:form.name, keys:form.fields.filter(leadField).map(field => field.key) })),
 ]
 const settings = data.webhookSettings ?? []
 for (const setting of settings) {
  if (!routes.some(route => route.id === setting.form_id)) routes.push({ id:setting.form_id, name:'Removed form', keys:[] })
 }
 return `<details><summary>Signed lead webhooks</summary><p class="help">Settings apply immediately to new submissions on the live site. Changing or disconnecting a webhook stops its pending deliveries.</p>${routes.map(({id,name,keys}) => {
  const saved = settings.find(setting => setting.form_id === id)
  const mapping = saved?.mapping.map(({source,target}) => source+' = '+target).join('\n') ?? ''
  if (!keys.length && !saved) return ''
  return `<details><summary>${escape(name)} webhook${saved ? ' · '+escape(saved.host) : ''}</summary>
  <form method="post" action="/app/forms/webhook" class="edit-form">
   ${key()}${hidden('formId',id)}${hidden('webhookVersion',saved?.version ?? '')}
   ${keys.length ? `<label>HTTPS endpoint<input type="password" name="webhookEndpoint" maxlength="2048" autocomplete="off"${saved ? ' placeholder="Leave blank to keep the saved URL"' : ''}></label>
   <label>Signing secret<input type="password" name="webhookSecret" maxlength="256" autocomplete="new-password"${saved ? ' placeholder="Leave blank to keep the saved secret"' : ''}></label>
   <p class="help">Use the same 32–256 character secret at the receiver. Enter the signing secret again when changing the URL.</p>
   <label for="webhook-mapping-${escape(id)}">Field mapping</label>
   <textarea id="webhook-mapping-${escape(id)}" name="webhookMapping" rows="4" maxlength="5000" placeholder="${escape(keys[0])} = lead_name">${escape(mapping)}</textarea>
   <p class="help">Enter one mapping per line as <code>field_key = output_key</code>. Available fields: ${keys.map(key => `<code>${escape(key)}</code>`).join(', ')}.</p>
   <button type="submit" class="secondary">Save webhook</button>` : ''}
   ${saved ? '<button type="submit" class="secondary" name="webhookAction" value="disable">Disconnect webhook</button>' : ''}
  </form></details>`
 }).join('')}</details>`
}
export function formSettings(data:Dashboard){
 if(data.role!=='owner'||!data.draft)return ''
 const initial=[{key:'name',type:'text',label:'Your name',help:'',placeholder:'',required:true},{key:'email',type:'email',label:'Email address',help:'',placeholder:'',required:true},{key:'phone',type:'phone',label:'US phone',help:'Use the number where we can reach you.',placeholder:'',required:true},{key:'message',type:'text',label:'Project details',help:'',placeholder:'',required:true},{key:'file',type:'file',label:'Project PDF',help:'Share a PDF describing your project.',placeholder:'',required:false}]
 const builders=[...(data.draft.site.forms??[]),{id:'',name:'',submit:'Request quote',confirmation:'Thank you. Your request has been received.',fields:initial}]
 return `<section class="card" aria-label="Form settings"><h2>Form settings</h2><p>Create reusable forms, then choose a form under Form placement in each page editor. Publish the draft to apply changes.</p><script src="/pane-forms.js" defer></script>${builders.map(form=>`<details><summary>${escape(form.name||'Create a form')}</summary><form method="post" action="/app/forms" class="edit-form" data-form-builder>${key()}${hidden('base',data.draft!.id)}${hidden('formId',form.id)}${hidden('fields','')}<label>Form name<input name="formName" required maxlength="120" value="${escape(form.name)}"></label><label>Submit label<input name="submitLabel" required maxlength="80" value="${escape(form.submit)}"></label><label for="confirmation-${escape(form.id||'new')}">Confirmation message</label><textarea id="confirmation-${escape(form.id||'new')}" name="confirmation" required maxlength="1000">${escape(form.confirmation)}</textarea><label>Confirmation redirect<input name="redirect" placeholder="/site/thanks" value="${escape('redirect' in form?form.redirect:'')}"></label><div data-fields></div><script type="application/json" data-initial-fields>${JSON.stringify(form.fields).replace(/</g,'\\u003c')}</script><template><fieldset><legend>Form field</legend><label>Field key<input data-field="key" required pattern="[a-z][a-z0-9_]{0,39}"></label><label>Field type<select data-field="type" aria-label="Field type">${fieldTypes.map(type=>`<option value="${type}">${type==='email-consent'?'Email marketing consent':type==='sms-consent'?'SMS marketing consent':type}</option>`).join('')}</select></label><label>Field label<input data-field="label" required maxlength="1000"></label><div data-sms-settings hidden><label>SMS business name<input data-field="business" maxlength="200"></label><label>SMS message frequency<input data-field="frequency" maxlength="200" placeholder="Up to 4 messages per month"></label></div><p data-marketing-help class="help" hidden>Marketing choices are optional and start unchecked. Pane records the published wording and choice with the enquiry; it does not start subscription delivery.</p><label>Help text<input data-field="help" maxlength="500"></label><label>Placeholder<input data-field="placeholder" maxlength="120"></label><label>Validation message<input data-field="error" maxlength="300"></label><label>Choice options<textarea data-field="options" rows="2"></textarea></label><label><input type="checkbox" data-field="required">Required field</label><button type="button" class="secondary small" data-remove>Remove field</button></fieldset></template><button type="button" class="secondary small" data-add>Add field</button><button type="submit" class="secondary">Save form draft</button></form></details>`).join('')}${webhookForms(data)}</section>`
}
