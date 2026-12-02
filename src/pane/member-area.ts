import type { Bindings } from '../auth.server'
import { operatorAuthMail } from '../mail.server.mjs'
import { normalizeEmail } from '../modules/operator-auth/index.mjs'
import { hashToken, opaqueToken, validToken } from '../modules/operator-auth/crypto.mjs'
import { limited, visitor } from './form-protection'
import { boundedForm } from './forms'
import { escape } from './ui/kit'
import { document } from './views'

export type MemberArea = {mode:'member-area';sourceId:string;area:string}
const headers = {'cache-control':'private, no-store','vary':'Cookie','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'}
const entitled = `EXISTS(SELECT 1 FROM pane_site_people p, json_each(p.areas) a
 WHERE p.email=proof.email AND p.kind='members' AND p.source_id=? AND a.value=?)`

async function screen(request:Request, message:string, status:number) {
 const path=escape(new URL(request.url).pathname)
 const body=`<main id="main"><h1>Member sign-in</h1><p>${escape(message)}</p>
 <form method="post" action="${path}?member=request"><label>Membership email<input type="email" name="email" required maxlength="254" autocomplete="email"></label><button>Send sign-in code</button></form>
 <form method="post" action="${path}?member=confirm"><label>Sign-in code<input name="code" required autocomplete="one-time-code" maxlength="64"></label><button>Open member area</button></form></main>`
 const response=await document('Member sign-in',body,'site')
 const result=new Headers(response.headers)
 for(const [name,value] of Object.entries(headers))result.set(name,value)
 return new Response(request.method==='HEAD'?null:response.body,{status,headers:result})
}

export async function memberAreaResponse(request:Request, env:Bindings, rule:MemberArea) {
 const url=new URL(request.url),now=Date.now()
 const cookies=(request.headers.get('Cookie')??'').split(';').map(value=>value.trim()).filter(value=>value.startsWith('pane_member='))
 const cookie=cookies.length===1?cookies[0].slice('pane_member='.length):undefined
 if(validToken(cookie)){
  const session=await hashToken(env.SESSION_SECRET,'pane-member-session',cookie)
  if(await env.DB.prepare(`SELECT 1 FROM pane_member_proofs proof WHERE digest=? AND purpose='session' AND expires>? AND ${entitled}`)
   .bind(session,now,rule.sourceId,rule.area).first())return null
 }
 const action=url.searchParams.get('member')
 if(request.method!=='POST'||!['request','confirm'].includes(action??''))return screen(request,'Sign in with the email address on your membership.',403)
 // publicResponse has already checked the canonical origin for this POST.
 const network=await visitor(request,env.SESSION_SECRET)
 if(await limited(env.DB,'member:'+network,12))return screen(request,'Too many sign-in attempts. Try again in a minute.',429)
 const form=await boundedForm(request,2048).catch(()=>null)
 if(!form)return screen(request,'Invalid sign-in form.',400)
 await env.DB.prepare('DELETE FROM pane_member_proofs WHERE expires<=?').bind(now).run()
 if(action==='request'){
  let email:string
  try { email=normalizeEmail(form.get('email')) } catch { return screen(request,'Enter a valid email address.',400) }
  const sender=operatorAuthMail(env)
  if(!sender||!env.MAIL_FROM)return screen(request,'Member sign-in mail is unavailable.',503)
  const throttle=await hashToken(env.SESSION_SECRET,'member-mail-limit',email)
  const notice='If that address has access, its sign-in code will arrive by email. Codes expire in ten minutes.'
  if(await limited(env.DB,'member-mail:'+throttle,2))return screen(request,notice,202)
  const code=opaqueToken(),digest=await hashToken(env.SESSION_SECRET,'pane-member-code',code)
  const write=await env.DB.prepare(`INSERT INTO pane_member_proofs(digest,email,purpose,expires)
   SELECT ?,proof.email,'code',? FROM (SELECT ? AS email) proof WHERE ${entitled}`).bind(digest,now+600000,email,rule.sourceId,rule.area).run()
  if(write.meta.changes){
   let accepted=false
   try{
    const sent=await sender.send({deliveryId:crypto.randomUUID(),from:env.MAIL_FROM,to:[email],subject:'Your site member sign-in code',
     text:'Enter this code on the site where you requested it: '+code,html:'<p>Enter this code on the site where you requested it: <code>'+code+'</code></p>',headers:{'Auto-Submitted':'auto-generated'}})
    accepted=sent.status==='accepted'||sent.status==='development'
   }catch{
    // Transport errors also invalidate the undelivered code.
   }
   if(!accepted){
    await env.DB.prepare('DELETE FROM pane_member_proofs WHERE digest=?').bind(digest).run()
    return screen(request,'Member sign-in mail is unavailable.',503)
   }
  }
  return screen(request,notice,202)
 }
 const code=form.get('code')
 if(validToken(code)){
  const digest=await hashToken(env.SESSION_SECRET,'pane-member-code',code)
  const token=opaqueToken(),session=await hashToken(env.SESSION_SECRET,'pane-member-session',token)
  // Replace the single-use proof atomically. Neither the code nor this
  // session is accepted by the staff sign-in or workspace.
  const written=await env.DB.prepare(`UPDATE pane_member_proofs AS proof SET digest=?,purpose='session',expires=?
   WHERE digest=? AND purpose='code' AND expires>? AND ${entitled}`).bind(session,now+3600000,digest,now,rule.sourceId,rule.area).run()
  if(written.meta.changes)return new Response(null,{status:303,headers:{...headers,location:url.pathname,
   'set-cookie':`pane_member=${token}; Path=/site; HttpOnly; SameSite=Strict; Max-Age=3600${url.protocol==='https:'?'; Secure':''}`}})
 }
 return screen(request,'This code is invalid or has expired.',403)
}
