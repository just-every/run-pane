document.querySelectorAll('[data-typed-form]').forEach(form=>{
 form.noValidate=true
 // Says beside one question what is wrong with its answer, or takes that away. True while something is wrong.
 function check(field){
   const error=field.id&&document.getElementById(field.id+'-error');if(!error)return false
   let message=field.validity.valueMissing?'Complete this required field.':field.validity.typeMismatch?'Enter a valid email address.':field.validity.badInput?'Enter a valid date.':''
   if(field.type==='tel'&&field.validity.patternMismatch)message='Enter a phone number with its area code, or starting with + and the country code.'
   if(field.type==='file'&&field.files[0]){const file=field.files[0];if(file.size>5*1024*1024)message='Choose a file of 5 MB or smaller.';else{const accepted=field.accept.split(','),name=file.name.toLowerCase();if(!accepted.includes(file.type)||!accepted.some(end=>end.startsWith('.')&&name.endsWith(end)))message=accepted.includes('application/pdf')?'Choose a PDF file.':'Choose a JPEG or PNG photo.'}}
   if(message&&field.dataset.errorMessage)message=field.dataset.errorMessage
   error.textContent=message;error.hidden=!message
   const descriptions=(field.getAttribute('aria-describedby')||'').split(' ').filter(id=>id&&id!==error.id)
   if(message){field.setAttribute('aria-invalid','true');descriptions.push(error.id)}else field.removeAttribute('aria-invalid')
   if(descriptions.length)field.setAttribute('aria-describedby',descriptions.join(' '));else field.removeAttribute('aria-describedby')
   error.setAttribute('role','alert')
   return !!message
 }
 form.addEventListener('submit',event=>{
  const wrong=[...form.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(check)
  if(wrong.length){event.preventDefault();wrong[0].focus()}
 },true)
 // A corrected answer loses its message while it is typed. On change it would go as the send button is pressed, and the
 // button would move away under the click.
 form.addEventListener('input',({target})=>{if(target.getAttribute('aria-invalid')==='true')check(target)})
})
document.querySelectorAll('[data-form-builder]').forEach(form=>{
 const list=form.querySelector('[data-fields]'),template=form.querySelector('template')
 function add(value={}){const node=template.content.firstElementChild.cloneNode(true);for(const [name,answer] of Object.entries(value)){const field=node.querySelector('[data-field="'+name+'"]');if(field){if(field.type==='checkbox')field.checked=answer;else field.value=Array.isArray(answer)?answer.join('\n'):answer}}const type=node.querySelector('[data-field=type]'),required=node.querySelector('[data-field=required]');function marketing(){const enabled=['email-consent','sms-consent'].includes(type.value);node.querySelector('[data-sms-settings]').hidden=type.value!=='sms-consent';node.querySelector('[data-marketing-help]').hidden=!enabled;required.disabled=enabled;if(enabled)required.checked=false}type.addEventListener('change',marketing);marketing();node.querySelector('[data-remove]').addEventListener('click',()=>node.remove());list.append(node)}
 JSON.parse(form.querySelector('[data-initial-fields]').textContent).forEach(add)
 form.querySelector('[data-add]').addEventListener('click',()=>add())
 form.addEventListener('submit',()=>{form.querySelector('[name=fields]').value=JSON.stringify([...list.children].map(node=>Object.fromEntries([...node.querySelectorAll('[data-field]')].map(field=>[field.dataset.field,field.type==='checkbox'?field.checked:field.dataset.field==='options'?field.value.split(/\r?\n/).filter(Boolean):field.value]))))})
})
