// Who hears at once that a form was sent, and the one email each of them gets.
import type { Bindings } from '../auth.server'
import { mailOutcome, recorded } from './mail-record'
import type { Site } from './model'
import { isUpload } from './form-uploads'
import { activePages } from './pages'
import { spokenTime } from './schedule-time'
import type { Submission } from './submission-export'
import { inboxLink, mailOn, mailOperator, mailTeam, operators, siteOwner, type TeamDelivery } from './team-mail'
import { isAddress, mailName } from './visitor-text'

export type FormNotice = {form:string;name:string;recipients:string[]}
export type NoticeStatus = {email:boolean;forms:FormNotice[];/** Every form that is not listed. */otherForms:string[];note:string;/** Only while people may not know of an inquiry that waits. */trouble?:string}
/** The list for every form without one of its own. */
export const everyOther='*'
/** In place of addresses: the site owner, who gets the sender's name and a link but no answers. */
export const ownerOnly='owner'

/** What a published site chose before each form could have its own list: the site owner is told, or nobody.
 * It counts until a list for every other form is saved. Off unless the site asks for it. */
export function normalizeInquiryNotice(value: unknown): true | undefined {
 if (value === undefined || value === false || value === 'off') return undefined
 if (value === true || value === 'on') return true
 throw Error('Set the notice about new inquiries to on or off.')
}

/** The saved lists. Somebody who left the team gets nothing more. */
async function lists(db:D1Database):Promise<Map<string,string[]>>{
 const rows=(await db.prepare(`SELECT form_id,(SELECT json_group_array(value) FROM json_each(recipients) WHERE lower(value) NOT IN (SELECT lower(email) FROM oa_operators WHERE status='inactive')) AS recipients
  FROM pane_form_notices ORDER BY form_id`).all<{form_id:string;recipients:string}>()).results
 return new Map(rows.map(row=>[row.form_id,JSON.parse(row.recipients)]))
}
/** Every form somebody can fill in now or once the draft is published, so that the
 * owner can choose people before the switch, and any form that still has a list. */
export async function noticeForms(db:D1Database):Promise<{id:string;name:string}[]>{
 const rows=(await db.prepare('SELECT site FROM pane_revisions WHERE id=(SELECT live FROM pane_state WHERE id=1) OR id=(SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)').all<{site:string}>()).results
 const forms=new Map<string,string>()
 for(const {site} of rows){
  const {pages,forms:own}=JSON.parse(site) as Site
  if(activePages({pages} as Site).some(page=>!page.formId&&(page.slug==='contact'||page.kind==='contact')))forms.set('native:contact','Contact (built in)')
  for(const form of own??[])forms.set(form.id,form.name)
 }
 for(const form of (await lists(db)).keys())if(form!==everyOther&&!forms.has(form))forms.set(form,form+' (no longer on the website)')
 return [...forms].map(([id,name])=>({id,name}))
}

/** Pane tried to tell somebody of the inquiry, and at the time ?1 no mail service has said that it took that email. */
export const perhapsUntold=`(noticed_at IS NOT NULL AND (notice_status IN ('pending','failed','uncertain') OR notice_status='sending' AND noticed_at<=?1-${15*60_000}))`
/** Inquiries of the last days that still wait and whose email was refused or got no clear answer: somebody has to look, for no email can say so. */
async function untold(db:D1Database,now=Date.now()):Promise<string|undefined>{
 const row=await db.prepare(`SELECT COUNT(*) AS count,MIN(created_at) AS first,(SELECT json_extract(r.site,'$.automations.timeZone') FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1) AS zone
  FROM pane_messages WHERE status='new' AND created_at>?2 AND ${perhapsUntold}`)
  .bind(now,new Date(now-3*aDay).toISOString()).first<{count:number;first:string;zone:string|null}>()
 return row?.count?`The mail service did not clearly take the email about ${row.count===1?'an inquiry that still waits':row.count+' inquiries that still wait'}, since ${spokenTime(Date.parse(row.first),row.zone??undefined)}. Perhaps nobody was told, or not everybody who should know. Look at every inquiry that needs a reply, and ask whoever runs your hosting to look at the mail service.`:undefined
}
/** Who is told about new messages, for people and agents who read the inbox. */
export async function noticeStatus(env:Bindings):Promise<NoticeStatus>{
 const trouble=await untold(env.DB)
 const email=mailOn(env),saved=await lists(env.DB)
 const otherForms=saved.get(everyOther)??(await env.DB.prepare("SELECT 1 FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1 AND json_extract(r.site,'$.inquiryNotice')").first()?[ownerOnly]:[])
 const own=[...saved].filter(([form])=>form!==everyOther),names=own.length?new Map((await noticeForms(env.DB)).map(form=>[form.id,form.name])):undefined
 const forms=own.map(([form,recipients])=>({form,name:names?.get(form)??form,recipients}))
 return {email,forms,otherForms,...(trouble?{trouble}:{}),note:!email?'Mail is off here, so Pane emails nobody when a form arrives. Look at the inbox regularly.'
  :otherForms.length||forms.some(form=>form.recipients.length)?'Pane emails these people within a minute after a form arrives. An empty list means that nobody is emailed. The owner changes this in Inquiries, under Email when a form arrives.'
  :'Pane emails nobody when a form arrives. The owner can choose people in Inquiries, under Email when a form arrives.'}
}
/** For the person who approves a version: who is emailed when each new or changed form of it arrives. */
export async function noticeChanges(db:D1Database,site:Site,live:Site|undefined):Promise<string[]>{
 const saved=await lists(db),before=new Map(live?.forms?.map(form=>[form.id,JSON.stringify(form)])),chosen=(of:Site|undefined)=>saved.get(everyOther)??(of?.inquiryNotice?[ownerOnly]:[])
 const words=(recipients:string[])=>!recipients.length?'nobody':recipients[0]===ownerOnly?'the site owner, without the answers':recipients.join(', ')+', with the answers'
 const [was,now]=[live,site].map(of=>words(chosen(of)))
 return [...(site.forms??[]).filter(form=>before.get(form.id)!==JSON.stringify(form)).map(form=>`Emailed when ${form.name} is sent: ${words(saved.get(form.id)??chosen(site))}`),
  ...(was===now?[]:[`Emailed when any other form is sent: ${live?was+' → ':''}${now}`])]
}

/** Only the owner decides where visitors' answers go. It applies from the next message on. */
export async function saveFormNotice(db:D1Database,input:Record<string,unknown>,check:D1PreparedStatement){
 const form=String(input.form??''),recipients=String(input.recipients??'').split(/[\s,;]+/).filter(Boolean).filter((to,at,all)=>all.findIndex(other=>other.toLowerCase()===to.toLowerCase())===at)
 const who=input.who===undefined?recipients.length?'people':'nobody':String(input.who)
 if(form!==everyOther&&!(await noticeForms(db)).some(known=>known.id===form))throw Error('Choose a form of your website.')
 if(!['people','nobody','owner',...(form===everyOther?[]:['same'])].includes(who))throw Error('Choose who is emailed: the addresses you enter, the site owner or nobody.')
 if(who==='people'&&(!recipients.length||recipients.length>5||recipients.some(to=>!isAddress(to))))throw Error('Enter one to five complete email addresses, separated by commas. To email nobody, choose Nobody.')
 const told=who==='people'?recipients:who==='owner'?[ownerOnly]:[]
 await db.batch([check,who==='same'?db.prepare('DELETE FROM pane_form_notices WHERE form_id=?').bind(form)
  :db.prepare('INSERT INTO pane_form_notices(form_id,recipients,changed_at) VALUES(?,?,?) ON CONFLICT(form_id) DO UPDATE SET recipients=excluded.recipients,changed_at=excluded.changed_at').bind(form,JSON.stringify(told),new Date().toISOString())])
 return {form,who,recipients:told}
}

/** The lists that name an address, for the person it belongs to. */
export const listsWith=async(db:D1Database,email:string)=>(await db.prepare('SELECT form_id FROM pane_form_notices WHERE EXISTS(SELECT 1 FROM json_each(recipients) WHERE lower(value)=lower(?)) ORDER BY form_id').bind(email).all<{form_id:string}>())
 .results.map(row=>row.form_id===everyOther?'every other form':row.form_id)
/** An erased person's address leaves every list. A list that ends empty stays empty, so nobody new gets those answers. */
export const forgetRecipient=(db:Pick<D1Database,'prepare'>,email:string)=>db.prepare(`UPDATE pane_form_notices SET recipients=(SELECT json_group_array(value) FROM json_each(recipients) WHERE lower(value)!=lower(?1))
  WHERE EXISTS(SELECT 1 FROM json_each(recipients) WHERE lower(value)=lower(?1))`).bind(email)

/** Whether a message that is stored now has anybody to tell: its form's list, else the one for every other form, else what the site chose. */
export const noticeAtReceipt="CASE WHEN COALESCE((SELECT json_array_length(recipients)>0 FROM pane_form_notices WHERE form_id IN (?,'*') ORDER BY form_id='*' LIMIT 1),?) THEN 'pending' ELSE 'not_requested' END"

/** A mail service that is down for a while must not leave an inquiry nobody hears of. A refused notice left for certain not, so it goes again. */
const againAfter=15*60_000,anHour=3_600_000,aDay=86_400_000
/** Nobody knows whether this notice arrived. It goes out once more, and says so, when the mail service has since taken another
 * mail or a day later. The one a day later can fall into the same outage, so only that one may be followed by a last one, when another
 * mail was taken. Any more would only fill the mailboxes of people who had the first. */
const early=`m.noticed_at<unixepoch(m.created_at)*1000+${anHour}`,dayLater=`m.noticed_at BETWEEN unixepoch(m.created_at)*1000+${aDay} AND unixepoch(m.created_at)*1000+${aDay+anHour}`
const once=`m.notice_status IN ('uncertain','sending') AND m.noticed_at<=?1-${anHour} AND (${early} AND m.noticed_at<=?1-${aDay} OR (${early} OR ${dayLater})
  AND (EXISTS(SELECT 1 FROM pane_messages l WHERE l.created_at>m.created_at AND l.notice_status='accepted' AND l.noticed_at>m.noticed_at)
  OR EXISTS(SELECT 1 FROM pane_messages l WHERE l.reminder_status='accepted' AND l.reminded_at>m.noticed_at OR l.escalation_status='accepted' AND l.escalated_at>m.noticed_at)
  OR EXISTS(SELECT 1 FROM pane_inquiry_replies r WHERE r.status='accepted' AND unixepoch(r.created_at)*1000>m.noticed_at)))`
/** What became of the email about an inquiry, and whether another attempt is ahead, for whoever looks at it. This is what sendInquiryNotices
 * goes by: an inquiry somebody dealt with gets no more of them, nor does an old one. A refused notice that is over was not sent. */
export function noticeOutcome(notice:string,status:string,created:string,noticed:number|null,now=Date.now()):{said:string;again:boolean}{
 const said=mailOutcome(notice,noticed??created,now),age=now-Date.parse(created),tried=noticed===null?NaN:noticed-Date.parse(created)
 const again=status==='new'&&(said==='pending'?age<aDay:said==='uncertain'&&(tried<anHour||tried>=aDay&&tried<=aDay+anHour)&&age<3*aDay)
 return {said:said==='pending'&&!again?'failed':said,again}
}
/** Tells people of what the last drain stored, after it let go of the public site, and never a day late or from a restored archive. */
export async function sendInquiryNotices(env: Bindings): Promise<void> {
 const now=Date.now(),waiting = (await env.DB.prepare(`SELECT m.id FROM pane_messages m WHERE m.status='new' AND m.created_at>?3
   AND (m.notice_status='pending' AND m.created_at>?2 AND (m.noticed_at IS NULL OR m.noticed_at<=?1-${againAfter}) OR ${once}) ORDER BY m.created_at,m.id LIMIT 40`)
  .bind(now,new Date(now - aDay).toISOString(),new Date(now - 3*aDay).toISOString()).all<{ id: string }>()).results
 await Promise.all(waiting.map(({ id }) => deliverInquiryNotice(env, id)))
}

/** Accepted only when every address was accepted. When every one was refused the notice waits for another attempt.
 * The last attempt of the day stays failed. */
const worst=(results:TeamDelivery[])=>(['failed','uncertain','suppressed'] as const).find(status=>results.includes(status))??'accepted'
/** One durable claim, one attempt for each address. An inquiry somebody already dealt with needs no notice, and the stored message never depends on it. */
export async function deliverInquiryNotice(env: Bindings, id: string) {
 const waiting=await env.DB.prepare(`SELECT form_id,notice_status,noticed_at IS NOT NULL AS late FROM pane_messages m WHERE id=?2 AND status='new' AND (notice_status='pending' OR ${once})`).bind(Date.now(),id).first<{form_id:string|null;notice_status:string;late:number}>()
 if(!waiting)return
 const saved=await lists(env.DB),told=saved.get(waiting.form_id??'')??saved.get(everyOther)??[ownerOnly]
 const owner=told[0]===ownerOnly?siteOwner(await operators(env.DB)):undefined
 if(told[0]===ownerOnly&&!owner)return
 // The owner emptied the list between the message and this email.
 if(!told.length){await env.DB.prepare("UPDATE pane_messages SET notice_status='not_requested' WHERE id=? AND notice_status=?").bind(id,waiting.notice_status).run();return}
 const claimed = await env.DB.prepare(`UPDATE pane_messages SET notice_status='sending',notice_to=?,noticed_at=?
  WHERE id=? AND status='new' AND notice_status=? AND (notice_status='pending' OR noticed_at<=?) RETURNING name,email,created_at,submission,
  (SELECT json_extract(r.site,'$.automations.timeZone') FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1) AS zone`)
  .bind(owner?.id??null, Date.now(), id, waiting.notice_status, Date.now()-anHour).first<Told>()
 if (!claimed) return
 // An unclear answer and a refusal can follow each other, so every later attempt says that somebody may know already.
 // A mail service refuses other words under a key it knows, so those words have a key of their own.
 const late=!!waiting.late,deliveryId=`pane-notice:${id}${late?':again':''}`
 const results = owner
  ? [await mailOperator(env, owner, {deliveryId, subject: 'New enquiry from your website', words: `${late?perhapsKnown+'\n\n':''}${mailName(claimed.name, 'A visitor')} sent an enquiry through your website (received ${received(claimed)}).`})]
  : await Promise.all(told.map((to,index)=>mailTeam(env,to,{deliveryId:`${deliveryId}:${index}`,...withAnswers(env,claimed,late)})))
 const again=results.every(result=>result==='failed')&&Date.now()+againAfter<Date.parse(claimed.created_at)+aDay
 await recorded(() => env.DB.prepare("UPDATE pane_messages SET notice_status=? WHERE id=? AND notice_status='sending'").bind(again?'pending':worst(results), id).run())
}
type Told={name:string;email:string;created_at:string;submission:string|null;zone:string|null}
const received=({created_at,zone}:Told)=>spokenTime(Date.parse(created_at),zone??undefined)
const perhapsKnown='This email comes late. Perhaps you know this one already: the mail service did not clearly take the first email about it.'
/** Pane's own words come first. What a stranger wrote stands below them behind a mark, so it never passes for Pane's. */
function withAnswers(env:Bindings,told:Told,late:boolean):{subject:string;text:string;replyTo?:string}{
 const {name,email,submission}=told
 const {formName='Contact',page='',fields=[]}:Partial<Submission>=submission?JSON.parse(submission):{}
 // The rer relay takes no reply address, so there the answer goes out from Pane.
 const replyTo=env.MAIL_PROVIDER!=='rer'&&isAddress(email)?email:undefined
 const answers=fields.flatMap(field=>field.value?[field.label+': '+field.value+(isUpload(field.type)?' (open it in Pane)':'')]
  // A box left empty is said, so that nobody takes the person for a subscriber.
  :field.type.endsWith('consent')?[field.label+': not ticked']:[])
 return {subject:`${formName}: ${mailName(name,'a visitor')}`.replace(/\p{Cc}+/gu,' ').slice(0,200),...(replyTo?{replyTo}:{}),
  text:[...(late?[perhapsKnown]:[]),`Somebody sent “${formName}” on your website, from the page ${page==='home'?'/site':'/site/'+page} (received ${received(told)}).`,
   replyTo?'Reply to this email to answer from your own mail, then mark the inquiry as replied in Pane. Until then Pane counts it as unanswered.':'Answer in Pane. A reply to this email does not reach the person.',
   inboxLink(env),'What the person wrote:\n'+answers.join('\n').replace(/\r\n?/g,'\n').replace(/[^\P{Cc}\n]|[\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/^/gm,'> ')].join('\n\n')}
}
