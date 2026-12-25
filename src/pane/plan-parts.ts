import {normalizeSite} from './content'
import {usDefaults} from './locale'
import type {Page,Site} from './model'
import {pageId} from './pages'
import {givenReplySentence,standardReplySentence} from './reply-sentence'

// The pages, the forms and the other settings of a website, each part as in the view pane_revision_parts.
// Private posts have dates of their own. The order of the forms is no part: no visitor sees it.
export function parts(site:Site){
 const {pages,forms=[],posts:_,...settings}=site
 return new Map<string,unknown>([...pages.map(page=>['page:'+pageId(page),page] as const),...forms.map(form=>['form:'+form.id,form] as const),
  ...Object.entries(settings).filter(([,value])=>value!==undefined).map(([key,value])=>['site:'+key,value] as const)])
}
const givenKind=(page:Page)=>page.kind==='contact'&&page.slug==='contact'
/** The parts as they are compared. A save in the editor gives every page its id, the contact page its kind, every page with a form its standard
 * reply sentence and the page itself an empty list of links. Nobody wrote that, so it changes no page. The id is in the name of the part. */
const said=(site:Site)=>new Map([...parts(site)].map(([part,value])=>{
 if(!part.startsWith('page:'))return [part,JSON.stringify(value)]
 const page={...value as Page}
 delete page.id
 if(givenKind(page))delete page.kind
 if(!page.links?.length)delete page.links
 if(givenReplySentence(page))delete page.replySentence
 return [part,JSON.stringify(page)]
}))
/** The parts one version changes against another. */
export function changedParts(planned:Site,before:Site){
 const next=said(planned),old=said(before)
 return [...new Set([...next.keys(),...old.keys()])].filter(part=>next.get(part)!==old.get(part))
}
/** Whether a version already has what a plan brings. */
export function holds(site:Site,planned:Site,changed:string[]){
 const now=said(site),next=said(planned)
 return changed.every(part=>now.get(part)===next.get(part))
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
 const next=said(planned),old=said(before),current=said(now),changed=changedParts(planned,before)
 return changed.every(part=>[old.get(part),next.get(part)].includes(current.get(part)))?withParts(planned,now,changed):null
}
/** A planned page with what Pane by itself gave the same page of the website meanwhile, such as the reply sentence in the website's new language. */
const dressed=(page:Page,here:Page|undefined,now:Site):Page=>({...(here?.id?{id:here.id}:{}),...(here&&givenKind(here)?{kind:here.kind}:{}),...page,
 ...(givenReplySentence(here)&&(!page.replySentence||givenReplySentence(page))?{replySentence:here!.replySentence}
  // A page that shows its first form that day gets the sentence as the website speaks then.
  :givenReplySentence(page)?{replySentence:standardReplySentence(now,page)}:{})})
/** A version of the website with these parts as another version has them. */
export function withParts(source:Site,now:Site,changed:string[]):Site|null{
 const next=parts(source),current=parts(now)
 for(const part of changed){
  const value=next.get(part)
  if(value===undefined)current.delete(part)
  else current.set(part,part.startsWith('page:')?dressed(value as Page,current.get(part) as Page|undefined,now):value)
 }
 const of=(kind:string)=>[...current].filter(([part])=>part.startsWith(kind)).map(([part,value])=>[part.slice(kind.length),value] as const)
 const forms=of('form:').map(([,form])=>form)
 try{return normalizeSite({...Object.fromEntries(of('site:')),...(forms.length||now.forms?{forms}:{}),...(now.posts?{posts:now.posts}:{}),pages:of('page:').map(([,page])=>page)})}
 catch{return null}
}
const priceList=(site:Site,part:string)=>JSON.stringify((parts(site).get(part) as Page|undefined)?.business?.prices??[])
/** Why a plan cannot go public as the website is now, although nobody has other words for its pages. A price on a page names no currency of its
 * own, so what was agreed in one is no promise in another. Undefined when nothing stands in its way. */
export function obstacle(planned:Site,before:Site,now:Site):string|undefined{
 const changed=changedParts(planned,before),[was,is]=[planned,now].map(site=>site.locale?.currency??usDefaults.currency)
 if(was!==is&&changed.some(part=>part.startsWith('page:')&&priceList(planned,part)!==priceList(before,part)))return `Its prices were written in ${was}, and the website now shows ${is}.`
 return withParts(planned,now,changed)?undefined:'It needs something that is no longer on the website, such as the form it shows.'
}

/** The version that was public when a draft was saved. */
export const liveWhen=(revision:string)=>`(SELECT a.revision FROM pane_approvals a JOIN pane_revisions v ON v.id=a.revision JOIN pane_revisions r ON r.id=${revision}
 WHERE a.created_at<=r.created_at AND v.created_at<r.created_at ORDER BY a.created_at DESC,a.rowid DESC LIMIT 1)`
/** Which of these drafts, each made from a live version, something saved or published since has other words for where the draft
 * changes the website. It is the rule by which a set date falls. An editor saves often and many dates can wait, so every
 * later version is read once for all of them. A series is its first draft here, and its last one is where others go on from. */
export async function overtaken(db:D1Database,plans:{revision:string;before:string;last?:string}[]):Promise<Set<number>>{
 if(!plans.length)return new Set()
 const {results}=await db.prepare(`WITH plan AS MATERIALIZED (SELECT j.key AS nr,r.id AS revision,json_extract(j.value,'$.before') AS before,e.id AS last,e.created_at AS at FROM json_each(?1) j JOIN pane_revisions r ON r.id=json_extract(j.value,'$.revision')
    JOIN pane_revisions e ON e.id=COALESCE(json_extract(j.value,'$.last'),r.id)),
   known AS MATERIALIZED (SELECT revision,part,value FROM pane_revision_parts WHERE revision IN (SELECT revision FROM plan UNION SELECT before FROM plan UNION SELECT last FROM plan UNION SELECT live FROM pane_state WHERE id=1)),
   own AS MATERIALIZED (SELECT p.nr,p.at,n.part,e.value,o.value AS was FROM plan p JOIN known n ON n.revision=p.revision LEFT JOIN known o ON o.revision=p.before AND o.part=n.part
    LEFT JOIN known e ON e.revision=p.last AND e.part=n.part WHERE n.value IS NOT o.value)
  SELECT DISTINCT own.nr FROM (SELECT revision,part,value FROM pane_revision_parts WHERE revision IN (SELECT id FROM pane_revisions WHERE created_at>(SELECT MIN(at) FROM plan)) AND part IN (SELECT part FROM own)) later
   CROSS JOIN own ON own.part=later.part AND later.value IS NOT own.value AND later.value IS NOT own.was AND own.at<(SELECT created_at FROM pane_revisions WHERE id=later.revision)
  UNION SELECT own.nr FROM own LEFT JOIN known l ON l.revision=(SELECT live FROM pane_state WHERE id=1) AND l.part=own.part WHERE l.value IS NOT own.was`).bind(JSON.stringify(plans)).all<{nr:number}>()
 return new Set(results.map(row=>row.nr))
}
