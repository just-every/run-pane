import type {FormField,SiteForm} from './forms'
import {marketingField} from './marketing-consent'

export const fieldTypes=['text','email','phone','message','address','choice','date','file','photo','consent','email-consent','sms-consent'] as const
/** The types a delegated agent may add. The owner manages consent and uploads. */
export const openFieldTypes=['text','email','phone','message','address','choice','date'] as const
const reservedKeys=['website','idempotency','attribution','cf-turnstile-response','consent_schema']
const idRule=/^[a-zA-Z0-9-]{1,80}$/,keyRule=/^[a-z][a-z0-9_]{0,39}$/,redirectRule=/^\/site(?:\/[a-z0-9-]+)*$/
const shownProblems=10

const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const matches=(rule:RegExp,value:unknown):value is string=>typeof value==='string'&&rule.test(value)
/** A page, form or field by its own short name, when it has a usable one, and by its place in the list. */
export const label=(kind:string,place:string,...names:unknown[])=>{
 const name=names.find(value=>typeof value==='string'&&value.trim()&&value.length<=120&&!/[\u0000-\u001f\u007f]/.test(value)) as string|undefined
 return kind+(name?` "${name.trim()}" (${place})`:' '+place)
}
export const formLabel=(form:SiteForm,index:number)=>label('Form',`forms[${index}]`,form.id)

/** Check forms and say everything that is wrong, each with its form, field and rule. */
export function normalizeForms(value:unknown):SiteForm[]|undefined{
 if(value===undefined)return undefined
 if(!Array.isArray(value))throw Error('forms must be a list of forms, such as [{id, name, submit, confirmation, fields}].')
 const problems:string[]=[],ids=new Map<string,number>()
 const forms=value.map((form:unknown,index)=>{
  const input=object(form)?form:{},where=label('Form',`forms[${index}]`,matches(idRule,input.id)?input.id:undefined,input.name)
  const say=(problem:string)=>{problems.push(where+': '+problem)}
  if(!object(form)){say('must be an object with id, name, submit, confirmation and fields.');return undefined}
  const text=(tell:(problem:string)=>void,source:Record<string,unknown>,key:string,meaning:string,limit:number,required=true)=>{
   const value=source[key]
   if(value===undefined&&!required)return ''
   if(typeof value!=='string')tell(`${key} ${value===undefined?'is missing':'must be text'}. It is ${meaning}, up to ${limit} characters.`)
   else if(required&&!value.trim())tell(`${key} is empty. It is ${meaning}, up to ${limit} characters.`)
   else if(value.length>limit)tell(`${key} has ${value.length} characters. The limit is ${limit}.`)
   else return value
   return ''
  }
  if(!matches(idRule,input.id))say(`id ${input.id===undefined?'is missing':'is not valid'}. Use 1 to 80 letters, digits and hyphens, such as quote-request.`)
  else{
   const first=ids.get(input.id)
   if(first===undefined)ids.set(input.id,index)
   else say(`id is already used by forms[${first}]. Each form needs its own id.`)
  }
  const name=text(say,input,'name','the heading above the form',120).trim(),submit=text(say,input,'submit','the text on the button',80).trim()
  const confirmation=text(say,input,'confirmation','the thank-you message shown after sending',1000).trim()
  if(input.redirect&&!matches(redirectRule,input.redirect))say('redirect must be a page of this site, such as /site/thanks. Leave it out to show the confirmation.')
  const fields:FormField[]=[],keys=new Map<string,number>(),kinds=new Map<unknown,number>()
  const list=Array.isArray(input.fields)?input.fields:[]
  if(!list.length)say(`fields ${input.fields===undefined?'is missing':Array.isArray(input.fields)?'is empty':'must be a list'}. A form needs 1 to 40 fields, each with key, type and label.`)
  else if(list.length>40)say(`fields has ${list.length} fields. The limit is 40.`)
  for(const [position,raw] of list.slice(0,40).entries()){
   const field=object(raw)?raw:{},type=field.type as FormField['type'],marketing=marketingField({type} as FormField)
   const tell=(problem:string)=>say(label('field',`fields[${position}]`,matches(keyRule,field.key)?field.key:undefined,field.label)+': '+problem)
   if(!object(raw)){tell('must be an object with key, type and label.');continue}
   if(!matches(keyRule,field.key))tell(`key ${field.key===undefined?'is missing':'is not valid'}. Start with a small letter, then use small letters, digits and _, up to 40 characters, such as postal_code.`)
   else if(reservedKeys.includes(field.key))tell('key is reserved by Pane. Choose another.')
   else if(keys.has(field.key))tell(`key is already used by fields[${keys.get(field.key)}]. Each field in a form needs its own key.`)
   else keys.set(field.key,position)
   if(!fieldTypes.includes(type))tell(`type ${type===undefined?'is missing':'is not supported'}. Use ${openFieldTypes.slice(0,-1).join(', ')} or ${openFieldTypes.at(-1)}. The owner can also add file, photo, consent, email-consent and sms-consent.`)
   const title=text(tell,field,'label','the question people read',marketing?1000:120).trim()
   const help=text(tell,field,'help','an optional hint under the question',500,false),placeholder=text(tell,field,'placeholder','an optional example inside the box',120,false)
   const error=text(tell,field,'error','an optional message for an answer that is refused',300,false)
   if(field.required!==undefined&&typeof field.required!=='boolean')tell('required must be true or false.')
   else if(marketing&&field.required)tell('required must be false. Marketing consent is always a free choice.')
   let options:string[]|undefined
   if(type==='choice'){
    const offered=Array.isArray(field.options)?field.options:[],wrong=offered.findIndex(value=>typeof value!=='string'||!value||value.length>120)
    if(!offered.length||offered.length>30)tell(`options ${field.options===undefined?'is missing':Array.isArray(field.options)?offered.length?`has ${offered.length} answers`:'is empty':'must be a list'}. A choice needs a list of 1 to 30 answers, such as ["Repair","New work"].`)
    else if(wrong>=0)tell(`options[${wrong}] must be text of 1 to 120 characters.`)
    else options=[...new Set(offered)] as string[]
   }
   const sms=type==='sms-consent'?{business:text(tell,field,'business','the business that sends the messages',200).trim(),frequency:text(tell,field,'frequency','how often messages come, such as Up to four a month',200).trim()}:{}
   if(['file','photo','email-consent','sms-consent'].includes(type)){
    if(kinds.has(type))tell(`is a second ${type} field, after fields[${kinds.get(type)}]. A form can have one.`)
    else kinds.set(type,position)
   }
   fields.push({key:String(field.key),type,label:title,help,placeholder,required:field.required===true,error,...(options?{options}:{}),...sms})
  }
  if(fields.some(marketingField)&&!fields.some(field=>field.type==='email'&&field.required))say('marketing consent needs an email field with required true in the same form, so a person can later be found and removed.')
  if(fields.some(field=>field.type==='sms-consent')&&!fields.some(field=>field.type==='phone'))say('an sms-consent field needs a phone field in the same form.')
  return {id:String(input.id),name,submit,confirmation,...(input.redirect?{redirect:String(input.redirect)}:{}),fields}
 })
 if(problems.length)throw Error(problems.slice(0,shownProblems).join('\n')+(problems.length>shownProblems?`\nAnd ${problems.length-shownProblems} more. Correct these first.`:''))
 return forms as SiteForm[]
}

/** Why a form is more than an ordinary question form, so only the owner manages it. */
export function ownerOnly(form:SiteForm):string|undefined{
 if(form.redirect)return 'redirect is set. Only the owner can send people to another page after a form. Leave redirect out.'
 for(const [index,field] of form.fields.entries())if(!(openFieldTypes as readonly string[]).includes(field.type))
  return `field "${field.key}" (fields[${index}]): type ${field.type} is added and changed by the owner only. Use ${openFieldTypes.slice(0,-1).join(', ')} or ${openFieldTypes.at(-1)}.`
 if(!form.fields.some(field=>field.type==='email'&&field.required))return 'no field asks for an email address. Add one with type email and required true.'
}
