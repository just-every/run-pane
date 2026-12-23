import type { Site } from './model'
import { escape,key,hidden } from './ui/kit'
import {phoneNumber,phonePattern} from './phone.mjs'
import {isAddress} from './visitor-text'
import {marketingField,consentLabel,consentSchema} from './marketing-consent'
import {fieldTypes} from './form-rules'
import {isUpload,uploadAccept,uploadAsk,uploadHelp,uploadType} from './form-uploads'
export {fieldTypes,normalizeForms} from './form-rules'
export type FormField={key:string;type:typeof fieldTypes[number];label:string;help:string;placeholder:string;required:boolean;error?:string;options?:string[];business?:string;frequency?:string}
export type SiteForm={id:string;name:string;submit:string;confirmation:string;redirect?:string;fields:FormField[]}
export type Upload={id:string;name:string;type:string;size:number;hash:string;chunks:string[]}
export type FormState={values:Record<string,string>;errors:Record<string,string>}
export function typedForm(site:Site,slug:string){const page=site.pages.find(page=>!page.deleted&&page.slug===slug);return site.forms?.find(form=>form.id===page?.formId)}
/** A box of several lines, as on the built-in contact form: type message. A text question with the key message is one too. */
const longText=(field:FormField)=>field.type==='message'||field.type==='text'&&field.key==='message'
const answerLimit=(field:FormField)=>longText(field)?5000:field.type==='text'?2000:field.type==='address'?500:254
/** The sentence a visitor agrees to by sending. It sits right above the button. */
export const replyPrompt=(sentence?:string)=>sentence?`<p id="reply-sentence">${escape(sentence)}</p>`:''
/** What stands in place of a closed form. It has no questions either: nobody should write an answer that cannot be sent. */
export const closedForm=(name:string)=>`<section class="contact-section" aria-label="${escape(name)}" data-form-closed><h2>${escape(name)}</h2><p class="notice">This form cannot take messages yet: its spam check is still being set up.</p></section>`
/** A `turnstileKey` of null is a closed form, as formKey says. Undefined is a caller that does not know, which is not closed. */
export function formMarkup(form:SiteForm,path:string,slug:string,live:boolean,turnstileKey?:string|null,state?:FormState,renderProof?:string,replySentence?:string){
 if(live&&turnstileKey===null)return closedForm(form.name)
 const fields=form.fields.map(field=>{
  const id='field-'+field.key,error=state?.errors[field.key],value=state?.values[field.key]??'',described=[field.help?id+'-help':'',error?id+'-error':''].filter(Boolean).join(' ')
  const attrs=`id="${id}" name="${field.key}"${field.error?` data-error-message="${escape(field.error)}"`:''}${field.required?' required aria-required="true"':''}${described?` aria-describedby="${described}"`:''}${error?' aria-invalid="true"':''}`
  const control=field.type==='choice'?`<select ${attrs}><option value="">Choose an option</option>${field.options!.map(option=>`<option${option===value?' selected':''}>${escape(option)}</option>`).join('')}</select>`:field.type==='address'||longText(field)?`<textarea ${attrs} rows="${longText(field)?6:3}" maxlength="${answerLimit(field)}" placeholder="${escape(field.placeholder)}">${escape(value)}</textarea>`:field.type==='consent'||marketingField(field)?`<input ${attrs} type="checkbox" value="yes"${value==='yes'?' checked':''}>`:`<input ${attrs} type="${field.type==='phone'?'tel':isUpload(field.type)?'file':field.type==='date'?'date':field.type==='email'?'email':'text'}"${isUpload(field.type)?` accept="${uploadAccept(field.type)}"`:` value="${escape(value)}" maxlength="${answerLimit(field)}" placeholder="${escape(field.placeholder)}"`}${field.type==='phone'?` autocomplete="tel" inputmode="tel" pattern="${escape(phonePattern)}"`:''}>`
  return `<div class="field"><label for="${id}">${escape(consentLabel(field))}${field.required?' (required)':''}</label>${control}${field.help?`<p class="help" id="${id}-help">${escape(field.help)}</p>`:''}${isUpload(field.type)?`<p class="help">${uploadHelp(field.type)}</p>`:''}<p class="field-error" id="${id}-error"${error?' role="alert"':' hidden'}>${escape(error??'')}</p></div>`
 }).join('')
 return `<section class="contact-section" aria-label="${escape(form.name)}"><h2>${escape(form.name)}</h2>${!live?'<p class="notice">Draft preview: submissions are disabled.</p>':''}<form method="post" enctype="multipart/form-data" action="${escape(path)}" class="contact-form" data-typed-form${live?` data-turnstile-key="${escape(turnstileKey??'')}" data-form="${escape(slug)}"`:''}>${key()}${renderProof?hidden('pane-render',renderProof):''}<input type="hidden" name="attribution">${form.fields.some(marketingField)?`<input type="hidden" name="consent_schema" value="${consentSchema(form)}">`:''}<fieldset${live?'':' disabled'}>${fields}<div class="honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabindex="-1" autocomplete="off"></label></div>${live?'<p class="help">Sending uses Cloudflare Turnstile to prevent spam without image puzzles.</p><div data-turnstile-slot></div><p role="status" data-verification-status></p>':''}${replyPrompt(replySentence)}<button type="submit"${replySentence?' aria-describedby="reply-sentence"':''}>${escape(form.submit)}</button></fieldset></form></section>`
}
export async function validateForm(form:SiteForm,fields:FormData,id:string){
 const state:FormState={values:{},errors:{}},uploads:Upload[]=[],answers:string[]=[]
 for(const field of form.fields){
  const raw=fields.get(field.key),value=typeof raw==='string'?raw.trim():'';state.values[field.key]=value
  if(isUpload(field.type)){
   if(!raw||typeof raw==='string'||!raw.size){if(field.required)state.errors[field.key]=uploadAsk(field.type);continue}
   if(raw.size>5*1024*1024){state.errors[field.key]='Choose a file of 5 MB or smaller.';continue}
   const bytes=new Uint8Array(await raw.arrayBuffer()),type=uploadType(field.type,raw,bytes)
   if(!type){state.errors[field.key]=uploadAsk(field.type);continue}
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''),chunks:string[]=[]
   for(let i=0;i<bytes.length;i+=65536)chunks.push(btoa(String.fromCharCode(...bytes.slice(i,i+65536))))
   const name=raw.name.replace(/[\x00-\x1f\x7f]/g,'').slice(0,200)
   uploads.push({id:id+'-'+field.key,name,type,size:bytes.length,hash,chunks});answers.push(field.label+': '+name+' ('+bytes.length+' bytes)');continue
  }
  if(field.required&&!value)state.errors[field.key]='Complete this required field.'
  else if(value.length>answerLimit(field))state.errors[field.key]='Shorten this answer.'
  else if(value&&field.type==='email'&&!isAddress(value))state.errors[field.key]='Enter a valid email address.'
  else if(value&&field.type==='phone'&&!phoneNumber(value))state.errors[field.key]='Enter a phone number with its area code, or starting with + and the country code.'
  else if(value&&field.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))state.errors[field.key]='Enter a valid date.'
  else if(value&&field.type==='choice'&&!field.options!.includes(value))state.errors[field.key]='Choose one of the listed options.'
  else if(value&&(field.type==='consent'||marketingField(field))&&value!=='yes')state.errors[field.key]='Choose this box explicitly.'
  answers.push(field.label+': '+value)
 }
 const marketing=form.fields.filter(marketingField)
 if(marketing.length&&fields.get('consent_schema')!==consentSchema(form)){
  for(const field of marketing){state.values[field.key]='';state.errors[field.key]='The consent wording changed. Review it and choose again.'}
 }
 const sms=marketing.find(field=>field.type==='sms-consent')
 if(sms&&state.values[sms.key]==='yes'&&!form.fields.some(field=>field.type==='phone'&&state.values[field.key]))state.errors[sms.key]='Enter a phone number before choosing SMS marketing.'
 for(const field of form.fields)if(state.errors[field.key]&&field.error)state.errors[field.key]=field.error
 const message=form.name+'\n'+answers.join('\n')
 // It stands at the longest answer, where a person can do something about it.
 if(message.length>5000)state.errors[form.fields.reduce((longest,field)=>(state.values[field.key]??'').length>(state.values[longest.key]??'').length?field:longest).key]='Shorten your answers to 5,000 characters in total.'
 // A form can ask for the two names apart, as many old forms do.
 return {state,uploads,message,name:[state.values.name||state.values.first_name,state.values.last_name].filter(Boolean).join(' ')||'Website visitor',email:form.fields.filter(field=>field.type==='email').map(field=>state.values[field.key]).find(Boolean)??''}
}
/** A body sent without its length is still read no further than the limit. */
export async function boundedBody(request:Request,limit:number){
 const reader=request.body?.getReader(),chunks:Uint8Array[]=[];let size=0
 if(Number(request.headers.get('content-length')??0)>limit)throw Error('Submission is too large.')
 if(reader)while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>limit){await reader.cancel();throw Error('Submission is too large.')}chunks.push(next.value)}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
 return bytes
}
export async function boundedForm(request:Request,limit=6*1024*1024){
 return new Request(request.url,{method:'POST',headers:request.headers,body:await boundedBody(request,limit)}).formData()
}
export function uploadStatements(db:D1Database,id:string,message:string,uploads:Upload[]){
 return uploads.flatMap(file=>[
  db.prepare('INSERT OR IGNORE INTO pane_files(id,message_id,name,type,size,hash) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM pane_messages WHERE id=? AND message=?) AND NOT EXISTS(SELECT 1 FROM pane_erased_messages WHERE id=?)').bind(file.id,id,file.name,file.type,file.size,file.hash,id,message,id),
  ...file.chunks.map((data,index)=>db.prepare('INSERT OR IGNORE INTO pane_file_chunks(id,file_id,position,data) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM pane_files WHERE id=? AND hash=?) AND NOT EXISTS(SELECT 1 FROM pane_erased_messages WHERE id=?)').bind(file.id+'-'+index,file.id,index,data,file.id,file.hash,id)),
 ])
}
export async function privateFile(db:D1Database,id:string){
 const file=await db.prepare('SELECT f.* FROM pane_files f JOIN pane_messages m ON m.id=f.message_id WHERE f.id=?').bind(id).first<{name:string;type:string;size:number;hash:string}>()
 if(!file)return new Response(null,{status:404,headers:{'cache-control':'private, no-store'}})
 const chunks=(await db.prepare('SELECT data FROM pane_file_chunks WHERE file_id=? ORDER BY position').bind(id).all<{data:string}>()).results
 const bytes=new Uint8Array(file.size);let offset=0
 for(const chunk of chunks){const part=Uint8Array.from(atob(chunk.data),c=>c.charCodeAt(0));if(offset+part.length>bytes.length)return new Response(null,{status:503});bytes.set(part,offset);offset+=part.length}
 if(offset!==bytes.length)return new Response(null,{status:503})
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 if(digest!==file.hash)return new Response(null,{status:503,headers:{'cache-control':'private, no-store'}})
 return new Response(bytes,{headers:{'content-type':file.type,'content-disposition':'attachment; filename="'+file.name.replace(/[^a-zA-Z0-9._ -]/g,'_')+'"','cache-control':'private, no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow','content-security-policy':"default-src 'none'; sandbox"}})
}
