import {normalizeSite} from './content'
import type {Site} from './model'
import {pageId} from './pages'

// The pages, the forms and the other settings of a website, each with its exact content, as in the view pane_revision_parts.
// Private posts have dates of their own. The order of the forms is no part: no visitor sees it.
export function parts(site:Site){
 const {pages,forms=[],posts:_,...settings}=site
 return new Map<string,unknown>([...pages.map(page=>['page:'+pageId(page),page] as const),...forms.map(form=>['form:'+form.id,form] as const),
  ...Object.entries(settings).filter(([,value])=>value!==undefined).map(([key,value])=>['site:'+key,value] as const)])
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
/** The parts one version changes against another. */
export function changedParts(planned:Site,before:Site){
 const next=parts(planned),old=parts(before)
 return [...new Set([...next.keys(),...old.keys()])].filter(part=>!same(next.get(part),old.get(part)))
}
/** Whether a version already has what a plan brings. */
export function holds(site:Site,planned:Site,changed:string[]){
 const now=parts(site),next=parts(planned)
 return changed.every(part=>same(now.get(part),next.get(part)))
}
/** What a plan brings, in a person's words: its pages by their titles, or else its forms by their names, or that it changes the website's settings. */
export function planTitle(planned:Site,before:Site|null,changed=before?changedParts(planned,before):[]){
 if(!before)return 'The whole draft of the website'
 const named=<T>(kind:string,of:(site:Site)=>T[],id:(one:T)=>string,name:(one:T)=>string)=>changed.filter(part=>part.startsWith(kind))
  .map(part=>name([planned,before].flatMap(site=>of(site).filter(one=>kind+id(one)===part))[0]!)).join(', ')
 return named('page:',site=>site.pages,pageId,page=>page.title)||named('form:',site=>site.forms??[],form=>form.id,form=>`Form “${form.name}”`)||'Settings of the website'
}
/** Puts only what a plan itself changed onto another version of the website. Null when that version has other words there. */
export function onto(planned:Site,before:Site,now:Site):Site|null{
 const next=parts(planned),old=parts(before),current=parts(now),changed=changedParts(planned,before)
 return changed.every(part=>same(current.get(part),old.get(part))||same(current.get(part),next.get(part)))?withParts(planned,now,changed):null
}
/** A version of the website with these parts as another version has them. */
export function withParts(source:Site,now:Site,changed:string[]):Site|null{
 const next=parts(source),current=parts(now)
 for(const part of changed)if(next.has(part))current.set(part,next.get(part));else current.delete(part)
 const of=(kind:string)=>[...current].filter(([part])=>part.startsWith(kind)).map(([part,value])=>[part.slice(kind.length),value] as const)
 const forms=of('form:').map(([,form])=>form)
 try{return normalizeSite({...Object.fromEntries(of('site:')),...(forms.length||now.forms?{forms}:{}),...(now.posts?{posts:now.posts}:{}),pages:of('page:').map(([,page])=>page)})}
 catch{return null}
}

/** The version that was public when a draft was saved. */
export const liveWhen=(revision:string)=>`(SELECT a.revision FROM pane_approvals a JOIN pane_revisions v ON v.id=a.revision JOIN pane_revisions r ON r.id=${revision}
 WHERE a.created_at<=r.created_at AND v.created_at<r.created_at ORDER BY a.created_at DESC,a.rowid DESC LIMIT 1)`
/** Whether something saved or published since a draft has other words where that draft changes the website. It is the rule by which a set date falls. */
export async function overtaken(db:D1Database,revision:string,before:string){
 const own=`SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=?1 EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=?2)`
 const row=await db.prepare(`SELECT 1 FROM pane_revisions r WHERE r.created_at>(SELECT created_at FROM pane_revisions WHERE id=?1) AND EXISTS(
   SELECT 1 FROM (SELECT part,value FROM pane_revision_parts WHERE revision=r.id
    EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=?1 EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=?2) changed
   WHERE changed.part IN (${own}))
  UNION ALL SELECT 1 FROM pane_state s WHERE s.id=1 AND EXISTS(SELECT 1 FROM (
    SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=s.live EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=?2)
    UNION SELECT part FROM (SELECT part,value FROM pane_revision_parts WHERE revision=?2 EXCEPT SELECT part,value FROM pane_revision_parts WHERE revision=s.live)) changed
   WHERE changed.part IN (${own})) LIMIT 1`).bind(revision,before).first()
 return !!row
}
