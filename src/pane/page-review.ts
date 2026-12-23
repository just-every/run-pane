import {restoredRedirects,restorePublishedMenu} from './lifecycle-publication'
import {requireImageDescriptions} from './accessibility'
import type { Dashboard, Page, Revision, Site } from './model'
import { activePages, pageId, pagePath } from './pages'
import { translationPages, translationSource } from './page-translations'
import { contentHash, DraftConflict, revision, revisionStatement, approvalStatements, normalizeSite } from './content'
export type PageRequest = {id:string;page_id:string;revision:string;actor:string;created_at:string}
/** Publishing would leave behind a rule that closes the page. A date refused for this is over: it would otherwise
 * come true once the rules agree again, over whatever is live by then. */
export class LeavesOpen extends Error {}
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
export function pageStatus(data:Dashboard,id:string):'Published'|'Needs review'|'Draft' {
 if(pageVersionMatches(data.draft?.site,data.live?.site,id))return 'Published'
 return matchingPageRequest(data,id)?'Needs review':'Draft'
}
export function matchingPageRequest(data: Dashboard, id: string): PageRequest | undefined {
 return data.pageRequests?.find(request=>request.page_id===id&&pageVersionMatches(data.draft?.site,data.revisions.find(row=>row.id===request.revision)?.site,id))
}
export function pageVersionMatches(site:Site|undefined,previous:Site|undefined,id:string):boolean {
 const page=site?.pages.find(candidate=>pageId(candidate)===id)
 const old=previous?.pages.find(candidate=>pageId(candidate)===id)
 return Boolean(page) && JSON.stringify(page)===JSON.stringify(old) && translationSource(site,id)===translationSource(previous,id)
}
export const endPageSchedule=(db:D1Database,page:string,only='')=>db.prepare('UPDATE pane_page_schedules SET expired_revision=source WHERE page=? AND expired_revision IS NULL'+only).bind(page)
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
 if(!page || page.deleted || !request || !pageVersionMatches(reviewedSite,revision(request).site,id))throw Error('Request review again after changing this page or its translation link.')
 if(JSON.stringify(reviewedSite.media??null)!==JSON.stringify(live.site.media??null))throw Error('Publish shared image library changes with the whole site.')
 if(JSON.stringify(reviewedSite.components??null)!==JSON.stringify(live.site.components??null)||JSON.stringify(reviewedSite.customCode??null)!==JSON.stringify(live.site.customCode??null))throw Error('Publish shared component or custom code changes with the whole site.')
 const previous=live.site.pages.find(candidate=>pageId(candidate)===id)
 // Shared organization stays a separate explicit whole-site approval.
 if(previous && page.slug!==previous.slug)throw Error('Publish URL changes with the site organization and reviewed redirects.')
 const pages=previous?live.site.pages.map(candidate=>pageId(candidate)===id?page:candidate):[...live.site.pages,page]
 const selected:Site={...structuredClone(live.site),pages,redirects:restoredRedirects(draft.site,live.site,'page',id,pagePath(draft.site,page.slug))}
 // A password set since the page was approved, or one of a folder that is not live yet, would be left behind.
 const now=draft.site.pages.find(candidate=>pageId(candidate)===id),folder=(site:Site,of?:Page)=>of?.folder?site.access?.folders[of.folder]:undefined
 if(now?.access&&JSON.stringify(now.access)!==JSON.stringify(page.access)||folder(draft.site,now)&&JSON.stringify(folder(live.site,now)??folder(draft.site,now))!==JSON.stringify(folder(selected,page)))throw new LeavesOpen('This would publish the page without the access rule it has in the draft. Publish the whole site, or request review again.')
 const english = translationSource(reviewedSite,id)
 if (english && !translationPages(selected).english.some(candidate=>pageId(candidate)===english)) throw Error('Publish the English page before approving its Spanish translation.')
 if (english || translationSource(live.site,id)) {
  selected.pageTranslations = (selected.pageTranslations ?? []).filter(pair=>pair.spanish!==id)
  if (english && selected.pageTranslations.some(pair=>pair.english===english)) throw Error('That English page already has a live Spanish translation. Publish the reviewed site to replace its translation link.')
  if (english) selected.pageTranslations.push({english,spanish:id})
 }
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
   // As for posts and items: approved on its own, a page is not replaced later by the version that waited for its date.
   revisionStatement(db,retained),...(scheduled?.finish??[endPageSchedule(db,id,' AND executed_revision IS NULL')]),
  ])
 }catch(error){
  const current=await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
  if(current?.id!==base)throw new DraftConflict(current?revision(current):null)
  throw error
 }
 return published
}
