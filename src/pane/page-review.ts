import {restoredRedirects,restorePublishedMenu} from './lifecycle-publication'
import {requireImageDescriptions} from './accessibility'
import {pageForms} from './forms'
import type { Dashboard, Revision, Site } from './model'
import { activePages, pageId, pagePath } from './pages'
import { contentHash, DraftConflict, revision, revisionStatement, approvalStatements, normalizeSite } from './content'
export type PageRequest = {id:string;page_id:string;revision:string;actor:string;created_at:string}
export async function requestPageReview(db:D1Database,actor:string,base:string,id:string) {
 const row=await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
 if(!row || row.id!==base)throw new DraftConflict(row?revision(row):null)
 if(!activePages(revision(row).site).some(page=>pageId(page)===id))throw Error('Choose an active draft page.')
 const request={id:crypto.randomUUID(),page_id:id,revision:base,actor,created_at:new Date().toISOString()}
 const saved=await db.prepare(`INSERT INTO pane_page_requests(id,page_id,revision,actor,created_at) SELECT ?,?,?,?,?
  WHERE (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)=?`).bind(request.id,id,base,actor,request.created_at,base).run()
 if(!saved.meta.changes){const current=await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first();throw new DraftConflict(current?revision(current):null)}
 return request
}
function samePageRevision(site:Site,other:Site,id:string) {
 const page=site.pages.find(candidate=>pageId(candidate)===id)
 const previous=other.pages.find(candidate=>pageId(candidate)===id)
 return !!page&&JSON.stringify(page)===JSON.stringify(previous)
  &&JSON.stringify(pageForms(site,page))===JSON.stringify(pageForms(other,previous))
}
export function currentPageRequest(data:Dashboard,id:string) {
 const draft=data.draft
 if(!draft)return
 return data.pageRequests?.find(request=>{
  if(request.page_id!==id)return false
  const reviewed=data.revisions.find(revision=>revision.id===request.revision)
  return reviewed&&samePageRevision(draft.site,reviewed.site,id)
 })
}
export function pageStatus(data:Dashboard,id:string):'Published'|'Needs review'|'Draft' {
 if(data.draft&&data.live&&samePageRevision(data.draft.site,data.live.site,id))return 'Published'
 return currentPageRequest(data,id)?'Needs review':'Draft'
}
/** A selected approval starts from live content, retaining all unrelated drafts. */
export async function publishPage(db:D1Database,actor:string,base:string,id:string,requestId:string,scheduled?:{source:string;at:number;preview?:boolean;queue?:string;finish?:D1PreparedStatement[]}) {
 const [latest,liveRow,request]=await Promise.all([
  db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first(),
  db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first(),
  db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_page_requests q ON q.revision=r.id WHERE q.id=? AND q.page_id=?').bind(requestId,id).first(),
 ])
 if(!latest || latest.id!==base)throw new DraftConflict(latest?revision(latest):null)
 if(!liveRow)throw Error('Publish the initial site before approving individual pages.')
 const draft=revision(latest),live=revision(liveRow)
 const source=scheduled?await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(scheduled.source).first():latest
 if(!source||await db.prepare('SELECT 1 FROM pane_revoked_revisions WHERE revision=?').bind(source.id).first())throw Error('The approved page schedule source is unavailable or revoked.')
 const reviewedSite=revision(source).site,page=reviewedSite.pages.find(page=>pageId(page)===id)
 if(!page||page.deleted||!request||!samePageRevision(reviewedSite,revision(request).site,id))throw Error('Request review again after changing this page or its forms.')
 if(JSON.stringify(reviewedSite.media??null)!==JSON.stringify(live.site.media??null))throw Error('Publish shared image library changes with the whole site.')
 if(JSON.stringify(reviewedSite.components??null)!==JSON.stringify(live.site.components??null)||JSON.stringify(reviewedSite.customCode??null)!==JSON.stringify(live.site.customCode??null))throw Error('Publish shared component or custom code changes with the whole site.')
 if(pageForms(reviewedSite,page).some(({form})=>JSON.stringify(form)!==JSON.stringify(live.site.forms?.find(saved=>saved.id===form.id))))throw Error('Publish changes to this page’s reusable forms with the whole site.')
 const previous=live.site.pages.find(candidate=>pageId(candidate)===id)
 // Shared organization stays a separate explicit whole-site approval.
 if(previous && page.slug!==previous.slug)throw Error('Publish URL changes with the site organization and reviewed redirects.')
 const pages=previous?live.site.pages.map(candidate=>pageId(candidate)===id?page:candidate):[...live.site.pages,page]
 const selected:Site={...structuredClone(live.site),pages,redirects:restoredRedirects(draft.site,live.site,'page',id,pagePath(draft.site,page.slug))}
 restorePublishedMenu(draft.site,selected,id,pagePath(draft.site,page.slug))
 const site:Site=normalizeSite(selected)
 requireImageDescriptions(site)
 const at=Math.max(scheduled?.at??Date.now(),Date.parse(draft.created_at)+1)
 const published:Revision={id:crypto.randomUUID(),site,actor,hash:await contentHash(site),created_at:new Date(at).toISOString()}
 if(scheduled?.preview)return published
 const retained:Revision={...draft,id:crypto.randomUUID(),created_at:new Date(at+1).toISOString()}
 try {
  await db.batch([
   db.prepare(`INSERT INTO pane_revisions(id,site,hash,actor,created_at) SELECT ?,?,?,?,?
    WHERE (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)=?
    AND (SELECT live FROM pane_state WHERE id=1)=?
    AND (? IS NULL OR EXISTS(SELECT 1 FROM pane_page_schedules WHERE id=? AND actor=? AND executed_revision IS NULL AND starts_at<=?))`).bind(published.id,JSON.stringify(site),published.hash,actor,published.created_at,base,live.id,scheduled?.queue??null,scheduled?.queue??null,actor,scheduled?.at??0),
   ...approvalStatements(db,{id:crypto.randomUUID(),action:'publish',revision:published.id,actor,created_at:published.created_at}),
   revisionStatement(db,retained),...(scheduled?.finish??[]),
  ])
 }catch(error){
  const current=await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
  if(current?.id!==base)throw new DraftConflict(current?revision(current):null)
  throw error
 }
 return published
}
