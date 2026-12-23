// The email to the people the owner chose for a form, when somebody sends it.
import type { Bindings } from '../auth.server'
import { operatorMail } from '../mail.server.mjs'
import { mailOn } from './followups'
import { activePages } from './pages'
import type { Site } from './model'
import type { Submission } from './submission-export'

export type FormNotice = {form:string;recipients:string[]}
type Delivery = 'accepted'|'suppressed'|'failed'|'uncertain'
const address=/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/

export const formNotices=async(db:D1Database):Promise<FormNotice[]>=>(await db.prepare('SELECT form_id,recipients FROM pane_form_notices ORDER BY form_id').all<{form_id:string;recipients:string}>())
 .results.map(row=>({form:row.form_id,recipients:JSON.parse(row.recipients)}))

/** Every form somebody can fill in now or once the draft is published, so that the
 * owner can choose people before the switch, and any form that still has people. */
export async function noticeForms(db:D1Database){
 const rows=(await db.prepare(`SELECT site FROM pane_revisions WHERE id=(SELECT live FROM pane_state WHERE id=1) OR id=(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)`).all<{site:string}>()).results
 const forms=new Map<string,string>()
 for(const {site} of rows){
  const {pages,forms:own}=JSON.parse(site) as Site
  if(activePages({pages} as Site).some(page=>!page.formId&&(page.slug==='contact'||page.kind==='contact')))forms.set('native:contact','Contact (built in)')
  for(const form of own??[])forms.set(form.id,form.name)
 }
 for(const {form} of await formNotices(db))if(!forms.has(form))forms.set(form,form+' (no longer on the website)')
 return [...forms].map(([id,name])=>({id,name}))
}

/** Who is told about new messages, for people and agents who read the inbox. */
export async function noticeStatus(env:Bindings){
 const email=mailOn(env),forms=await formNotices(env.DB)
 return {email,forms,note:!email?'Mail is off here, so Pane emails nobody when a message arrives. Look at the inbox regularly.'
  :forms.length?'Pane emails these people as soon as their form is sent. A form that is not listed emails nobody. The owner changes this in Inquiries. noticeStatus of an item says whether the mail service took the email.'
  :'Pane emails nobody when a message arrives. The owner can choose people for each form in Inquiries, under Email when a form arrives.'}
}

/** Only the owner decides where visitors' answers go. It applies from the next message on. */
export async function saveFormNotice(db:D1Database,input:Record<string,unknown>,check:D1PreparedStatement){
 const form=String(input.form??''),recipients=[...new Map(String(input.recipients??'').split(/[\s,;]+/).filter(Boolean).map(to=>[to.toLowerCase(),to])).values()]
 if(!(await noticeForms(db)).some(known=>known.id===form))throw Error('Choose a form of your website.')
 if(recipients.length>5||recipients.some(to=>to.length>254||!address.test(to)))throw Error('Enter up to five complete email addresses, separated by commas. Leave it empty to email nobody.')
 await db.batch([check,recipients.length
  ?db.prepare('INSERT INTO pane_form_notices(form_id,recipients,changed_at) VALUES(?,?,?) ON CONFLICT(form_id) DO UPDATE SET recipients=excluded.recipients,changed_at=excluded.changed_at').bind(form,JSON.stringify(recipients),new Date().toISOString())
  :db.prepare('DELETE FROM pane_form_notices WHERE form_id=?').bind(form)])
 return {form,recipients}
}

/** An erased person's address leaves every list, and a list that ends empty goes. */
export const forgetRecipient=(db:Pick<D1Database,'prepare'>,email:string)=>[
 db.prepare(`UPDATE pane_form_notices SET recipients=(SELECT json_group_array(value) FROM json_each(recipients) WHERE lower(value)!=lower(?1))
  WHERE EXISTS(SELECT 1 FROM json_each(recipients) WHERE lower(value)=lower(?1))`).bind(email),
 db.prepare('DELETE FROM pane_form_notices WHERE json_array_length(recipients)=0'),
]

const html=(text:string)=>`<p>${text.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!)).replace(/\n/g,'<br>')}</p>`
/** Accepted only when every address was accepted. */
const worst=(results:Delivery[])=>(['failed','uncertain','suppressed'] as const).find(status=>results.includes(status))??'accepted'

/** One durable claim and one attempt for each address, like the acknowledgment. The stored message never depends on it. */
export async function deliverNotice(env:Bindings,id:string){
 const row=await env.DB.prepare(`UPDATE pane_messages SET notice_status='sending' WHERE id=? AND notice_status='pending'
  RETURNING name,email,message,created_at,submission,(SELECT recipients FROM pane_form_notices n WHERE n.form_id=pane_messages.form_id) AS recipients`)
  .bind(id).first<{name:string;email:string;message:string;created_at:string;submission:string;recipients:string|null}>()
 if(!row)return
 const finish=(status:Delivery|null)=>env.DB.prepare("UPDATE pane_messages SET notice_status=? WHERE id=? AND notice_status='sending'").bind(status,id).run()
 // The owner removed everybody between the message and this email.
 if(!row.recipients)return finish(null)
 let sender:ReturnType<typeof operatorMail>
 try{sender=operatorMail(env)}catch{return finish('failed')}
 if(!sender||!env.MAIL_FROM?.trim())return finish('failed')
 const submission=JSON.parse(row.submission) as Submission,page=submission.page==='home'?'/site':'/site/'+submission.page
 // The rer relay takes no Reply-To, so there the sender's address stands in the text only.
 const answerable=env.MAIL_PROVIDER!=='rer'&&address.test(row.email)
 const text=[`${submission.formName}, sent from ${page} at ${row.created_at.slice(0,16).replace('T',' ')} UTC`,
  // A box left empty is said, so that nobody takes the person for a subscriber.
  submission.fields.filter(field=>field.value||field.type.endsWith('consent')).map(field=>`${field.label}: ${field.type==='file'?field.value+' (open it in Pane)':field.value||'not ticked'}`).join('\n'),
  `${answerable?`Reply to this email to answer ${row.email} from your own mail, then mark the message as replied in Pane. Until then Pane counts it as unanswered.`:`Answer ${row.email} in Pane.`}\n${new URL('/app/inquiries',env.AUTH_ORIGIN).href}`].join('\n\n')
 const subject=`${submission.formName}: ${row.name}`.replace(/[\x00-\x1f\x7f\u2028\u2029]+/g,' ').slice(0,200)
 const from=env.MAIL_FROM,mail=sender
 const send=async(to:string,index:number):Promise<Delivery>=>{
  try{
   const result=await mail.send({deliveryId:`pane-notice:${id}:${index}`,from,to:[to],...(answerable?{replyTo:row.email}:{}),subject,text,html:html(text),headers:{},kind:'transactional'})
   return result.status==='accepted'?'accepted':result.status==='development'?'suppressed':result.status==='uncertain'?'uncertain':'failed'
  }catch(error){return error instanceof Error&&error.name==='MailValidationError'?'failed':'uncertain'}
 }
 return finish(worst(await Promise.all((JSON.parse(row.recipients) as string[]).map(send))))
}
