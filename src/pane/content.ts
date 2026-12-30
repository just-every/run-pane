import {normalizeStyles,stylesFromForm} from './site-styles'
import {templateById} from './templates'
import {collectionStarters} from './collection-starters'
import {normalizeCollections} from './collections'
import {collectionIntegrity} from './collection-integrity'
import {normalizeLifecycle} from './lifecycle-normalize'
import {prepareLifecycle,lifecycleAuditStatements} from './lifecycle-prepare'
import {normalizeMedia} from './gallery'
import {normalizePostCollections} from './blogs'
import {normalizeLibraryFiles} from './library-files'
import {normalizeBrand,brandFromForm} from './brand'
import {requireImageDescriptions} from './accessibility'
import { normalizeCode, codeFromForm } from './custom-code'
import { normalizeComponents, resolveComponents, componentsFromForm, componentTexts, outlineFromForm } from './components'
import { normalizeSections, sectionMediaReferences, sectionText } from './sections'
import { normalizeForms } from './forms'
import { normalizeAccess, normalizeRule } from './access'
import { normalizePromotion, promotionFromForm } from './promotions'
import { normalizeLocale, normalizeBusiness, localeFromForm, businessFromForm } from './locale'
import { importedBody, importedText } from './import-body'
import { normalizeAutomations } from './schedules'
import { schedulesFromForm } from './ui/schedule-form'
import { normalizePageLinks, pageLinksFromText } from './page-extras'
import { activePages, cleanSlug, fieldSlug, folderName, normalizePageOrganization, pageId, pagePath, redirectOffers, structureFromForm, starterPage } from './pages'
import { normalizeRedirects } from './redirects'
import { redirectsFromForm } from './ui/redirect-settings'
import { normalizeNavigation, normalizeSocials } from './navigation'
import { navigationFromForm } from './ui/navigation-settings'
import { normalizeCampaigns } from './visit-dimensions'
import { goalsFromText, normalizeGoals } from './goals'
import { normalizeResponseDays } from './followups'
import { normalizeAcknowledgment } from './acknowledgment'
import { normalizeInquiryNotice } from './form-notices'
import { normalizeReplySentence } from './reply-sentence'
import { normalizeEmbed } from './embeds'
import { analyticsFromForm, normalizeAnalytics } from './analytics'
import type { Site, Revision } from './model'
import { normalizePageTranslations } from './page-translations'
import { normalizeSearch, normalizeRobots } from './search-settings'
// The five pages are a starter template; published snapshots have no fixed inventory.
export const slugs = ['home','about','services','hours','contact']
export function normalizeSite(value: unknown): Site {
 const input = value as Site
 if (!input || typeof input !== 'object' || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 120 || typeof input.description !== 'string' || input.description.length > 500 || !Array.isArray(input.pages) || !input.pages.length) throw new Error('Provide a business name, description and pages.')
 if(JSON.stringify(input).length>1750000)throw Error('This draft exceeds the 1.75 MB image and content budget.')
 const components = normalizeComponents(input.components), forms = input.forms ? normalizeForms(input.forms) : undefined
 const pages = input.pages.map(raw => {
  const page=resolveComponents(raw,components??[])
  if (!page || typeof page.title !== 'string' || !page.title.trim() || page.title.length > 120 || typeof page.body !== 'string' || !page.body.trim() || page.body.length > 20000) throw new Error('Every page needs a title and body (up to 20,000 characters).')
  if(page.policyStarter!==undefined&&!['privacy','terms','accessibility'].includes(page.policyStarter))throw Error('Invalid policy starter.')
  if(page.customCode?.tags!==undefined)throw Error('Configure marketplace tags in site settings.')
  const sections = normalizeSections(page.sections)
  if (sections && (page.importedHtml !== undefined || page.layout !== undefined)) throw Error('Sections cannot be combined with an imported body or starter layout.')
  if (sections && sectionText(sections) !== page.body.normalize('NFC').trim()) throw Error('Section text must match the page body in reading order.')
  const slug = cleanSlug(page.slug)
  if (page.layout !== undefined) starterPage(page.layout)
  const importedHtml=page.importedHtml===undefined?undefined:importedBody(page.importedHtml,{retainMedia:true})
  if(importedHtml!==undefined&&importedText(importedHtml).normalize('NFC')!==page.body.normalize('NFC').replace(/\s+/g,' ').trim())throw Error('Imported structured text must match its body; update and re-import the source to change it.')
  for (const name of ['hidden','deleted','searchBox'] as const) if (page[name] !== undefined && typeof page[name] !== 'boolean') throw Error(`Page ${name} must be true or false.`)
  if (page.id !== undefined && (typeof page.id !== 'string' || !page.id || page.id.length > 240)) throw Error('Invalid page identity.')
  if (page.kind !== undefined && page.kind !== 'contact' && page.kind !== 'service') throw Error('Invalid page kind.')
  if(page.formId!==undefined&&(typeof page.formId!=='string'||!forms?.some(form=>form.id===page.formId)))throw Error(`Page "${slug}": formId names no form. Use the id of a form under forms, or leave formId out.`)
  const replySentence=normalizeReplySentence(page.replySentence)
  return {slug,...(normalizeCode(page.customCode)?{customCode:normalizeCode(page.customCode)}:{}), ...(sections ? {sections} : {}), ...(page.formId ? {formId:page.formId} : {}), ...(page.access ? {access:normalizeRule(page.access)} : {}), ...(page.policyStarter?{policyStarter:page.policyStarter}:{}), ...(page.business ? {business:normalizeBusiness(page.business)} : {}), ...(page.layout ? {layout:page.layout} : {}), ...(importedHtml!==undefined?{importedHtml}:{}), ...(page.id ? {id: page.id} : {}), ...(page.kind ? {kind: page.kind} : {}), ...(page.folder ? {folder: folderName(page.folder)} : {}), ...(page.hidden ? {hidden: true} : {}), ...(page.deleted ? {deleted: true} : {}), title: page.title.normalize('NFC').trim(), body: page.body.normalize('NFC').trim(), ...(page.search ? {search: normalizeSearch(page.search)} : {}), ...(page.embed ? {embed: normalizeEmbed(page.embed)} : {}), ...(replySentence ? {replySentence} : {}), ...(page.acknowledgment !== undefined ? {acknowledgment: normalizeAcknowledgment(page.acknowledgment)} : {}), ...(page.searchBox ? {searchBox: true} : {}), ...(page.links !== undefined ? {links: normalizePageLinks(page.links)} : {})}
 })
 const analyticsCampaigns = normalizeCampaigns(input.analyticsCampaigns), goals = normalizeGoals(input.goals,pages), analytics = normalizeAnalytics(input.analytics), responseDays = normalizeResponseDays(input.responseDays), inquiryNotice = normalizeInquiryNotice(input.inquiryNotice)
 const site: Site = {...(input.styles?{styles:normalizeStyles(input.styles)}:{}),...(input.template?{template:templateById(input.template).id}:{}),...(input.brand?{brand:normalizeBrand(input.brand)}:{}),...(input.media?{media:normalizeMedia(input.media)}:{}),...(normalizeCode(input.customCode)?{customCode:normalizeCode(input.customCode)}:{}),...(components ? {components} : {}),...(forms ? {forms} : {}),...(input.access ? {access:normalizeAccess(input.access)} : {}),...(input.promotion !== undefined ? {promotion:normalizePromotion(input.promotion,pages,input.automations?.timeZone??'America/Chicago')} : {}), ...(input.locale ? {locale:normalizeLocale(input.locale)} : {}), ...normalizePageOrganization(input,pages), ...(input.automations !== undefined ? {automations: normalizeAutomations(input.automations)} : {}), ...(input.navigation ? {navigation: normalizeNavigation(input.navigation,pages)} : {}), ...(input.socials ? {socials: normalizeSocials(input.socials)} : {}), ...(analyticsCampaigns.length ? {analyticsCampaigns} : {}), ...(analytics ? {analytics} : {}), ...(goals.length ? {goals} : {}), ...(responseDays ? {responseDays} : {}), ...(inquiryNotice ? {inquiryNotice} : {}), name: input.name.normalize('NFC').trim(), description: input.description.normalize('NFC').trim(), pages, ...(input.robots !== undefined ? {robots: normalizeRobots(input.robots)} : {}), ...(input.redirects !== undefined ? {redirects: normalizeRedirects(input.redirects)} : {})}
 Object.assign(site,normalizeLifecycle(input))
 if(input.libraryFiles!==undefined)site.libraryFiles=normalizeLibraryFiles(input.libraryFiles)
 Object.assign(site,normalizePostCollections(input,(page,media=site.media)=>normalizeSite({name:site.name,description:site.description,media,pages:[page]}).pages[0]))
 if(input.collections!==undefined)site.collections=normalizeCollections(input.collections)
 else if(input.template||pages.some(page=>page.layout))site.collections=normalizeCollections(collectionStarters(undefined,(site.blogs??[]).map(blog=>blog.prefix)))
 collectionIntegrity(site)
 const pageTranslations = normalizePageTranslations(site,input.pageTranslations)
 if (pageTranslations.length) site.pageTranslations = pageTranslations
 const routes = new Set(activePages(site).map(page => pagePath(site,page.slug)))
 for (const redirect of site.redirects ?? []) if (routes.has(redirect.from) || ['/site/search','/site/visit'].includes(redirect.from)) throw Error(`Redirect ${redirect.from} would replace an existing page or service.`)
 const mediaIds=new Set(site.media?.map(asset=>asset.id))
 for(const page of site.pages)for(const section of page.sections??[])for(const item of sectionMediaReferences(section))if(!mediaIds.has(item.asset))throw Error(item===section.backgroundImage?'Section background image is missing from the library.':'Gallery image is missing from the library.')
 for(const {section} of components??[])if(section.backgroundImage&&!mediaIds.has(section.backgroundImage.asset))throw Error('Section background image is missing from the library.')
 // The canonical site is a single D1 binding. Generated goal IDs can repeat
 // multibyte names, so the input length check alone cannot establish fit.
 if(new TextEncoder().encode(JSON.stringify(site)).byteLength>2_000_000)throw Error('The saved site exceeds the 2 MB D1 value limit.')
 return site
}
// Slate's revision comparison adapted to hash the entire canonical site snapshot,
// including property names, route order and links, rather than only extracted text.
export async function contentHash(site: Site): Promise<string> {
 const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(site)))
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
export function revision(row: any): Revision {
 const {via,...record}=row
 return {...record,site:JSON.parse(row.site),...(via?{via}:{})}
}
// D1 limits the whole SQLite record as well as each value. Include server
// fields and the final site after any redirect offers. The six-column header
// has a one-byte length and one varint per text serial type (13 + 2N) or NULL.
function storedSite(row: Revision, via?: 'agent') {
 const site=JSON.stringify(row.site), encoder=new TextEncoder()
 let bytes=1
 for(const value of [row.id,site,row.hash,row.actor,row.created_at,via]){
  const size=value===undefined?0:encoder.encode(value).length
  bytes+=size+1
  for(let type=13+2*size;type>=128;type=Math.floor(type/128))bytes++
 }
 if(bytes>2_000_000)throw Error('The saved revision exceeds the 2 MB D1 row limit.')
 return site
}
// One revision row and one recorded approval: the statements prepare and publish
// write, and the demo's history (src/demo.ts) writes with fixed ids and times.
export function revisionStatement(db: D1Database, row: Revision, via?: 'agent'): D1PreparedStatement {
 return db.prepare('INSERT INTO pane_revisions(id,site,hash,actor,created_at,via) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(row.id,storedSite(row,via),row.hash,row.actor,row.created_at,via??null)
}
export function approvalStatements(db: D1Database, approval: { id: string; action: 'publish'|'rollback'; revision: string; actor: string; created_at: string; via?: 'review'|'autonomous' }): D1PreparedStatement[] {
 return [
  db.prepare('INSERT INTO pane_state(id,live) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET live=excluded.live').bind(approval.revision),
  db.prepare('INSERT INTO pane_approvals(id,action,revision,actor,created_at,via) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(approval.id,approval.action,approval.revision,approval.actor,approval.created_at,approval.via??null),
 ]
}
export async function draftRevision(id: string, actor: string, value: unknown, created_at: string): Promise<Revision> {
 const site = normalizeSite(value)
 return { id, site, hash: await contentHash(site), actor, created_at }
}
export class DraftConflict extends Error {
 constructor(public latest: Revision | null) { super('Another editor saved a newer draft. Compare their changes before saving yours.') }
}
export async function revisionForDraft(db:D1Database,actor:string,value:unknown,created_at:string):Promise<Revision>{
 const row=await draftRevision(crypto.randomUUID(),actor,value,created_at)
 const live=await db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 const offers=redirectOffers(row.site,live?revision(live).site:null)
 if(offers.length){const retained=(row.site.redirectOffers??[]).filter(offer=>!offers.some(current=>current.from===offer.from));row.site.redirectOffers=[...retained,...offers];row.hash=await contentHash(row.site)}
 return row
}
export async function prepare(db: D1Database, actor: string, value: unknown, expectedBase?: string): Promise<Revision> {
 const latest = await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
 // Keep revision ordering stable even when saves share a millisecond.
 const created = new Date(Math.max(Date.now(), latest ? Date.parse(String(latest.created_at)) + 1 : 0)).toISOString()
 const before=latest?revision(latest):null,input=value as Site
 for(const field of ['trash','postDeletions'] as const)if(input?.[field]!==undefined&&JSON.stringify(input[field])!==JSON.stringify(before?.site[field]??[]))throw Error('Retained lifecycle metadata is assigned by the server.')
 const normalized=normalizeSite({...input,trash:before?.site.trash,postDeletions:before?.site.postDeletions})
 const transition=await prepareLifecycle(db,before,normalized,actor,new Date().toISOString())
 const row=await revisionForDraft(db,actor,transition.site,created)
 const statement=expectedBase===undefined?revisionStatement(db,row):db.prepare(`INSERT INTO pane_revisions(id,site,hash,actor,created_at)
   SELECT ?,?,?,?,? WHERE COALESCE((SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1),'')=?`)
   .bind(row.id,storedSite(row),row.hash,row.actor,row.created_at,expectedBase)
 const results=await db.batch([statement,...lifecycleAuditStatements(db,actor,row.id,transition.events)])
 if(expectedBase!==undefined&&!results[0].meta.changes){
  const current=await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
  throw new DraftConflict(current?revision(current):null)
 }
 return row
}
/** Makes the live website the draft again. Private posts stay, for each belongs to its writer. The draft that was thrown away stays in the history. */
export async function discardDraft(db:D1Database,actor:string,base:string):Promise<Revision>{
 const [draftRow,liveRow]=await Promise.all([db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first(),
  db.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()])
 if(!draftRow||!liveRow)throw Error('There is no live website to go back to.')
 const draft=revision(draftRow),live=revision(liveRow)
 if(draft.id!==base)throw new DraftConflict(draft)
 if(draft.id===live.id)throw Error('The draft is already the same as the live website.')
 // A post deleted since the last publication comes back, as from the trash: its entry there goes with the draft.
 const gone=new Set(live.site.postDeletions),{blogs=[]}=draft.site
 const posts=draft.site.posts?.map(({deleted,...post})=>deleted&&gone.has(post.id)?{...post,deleted}:post)
 const postDeletions=live.site.postDeletions?.filter(id=>!posts?.some(post=>post.id===id&&!('deleted' in post)))
 const known=new Set(live.site.blogs?.map(blog=>blog.id)),used=new Set(posts?.map(post=>post.blog))
 const kept=blogs.filter(blog=>used.has(blog.id)&&!known.has(blog.id))
 const site=normalizeSite({...live.site,posts,postDeletions,...(kept.length?{blogs:[...live.site.blogs??[],...kept]}:{})})
 const row=await draftRevision(crypto.randomUUID(),actor,site,new Date(Math.max(Date.now(),Date.parse(draft.created_at)+1)).toISOString())
 const items=new Set(site.collections?.flatMap(list=>list.items.map(item=>`item:${list.id}:${item.id}`)))
 const {results}=await db.prepare("SELECT id,target FROM pane_publisher_dates WHERE state IN ('pending','scheduled') AND target GLOB 'item:*'").all<{id:string;target:string}>()
 const [saved]=await db.batch([db.prepare(`INSERT INTO pane_revisions(id,site,hash,actor,created_at)
   SELECT ?,?,?,?,? WHERE (SELECT id FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1)=? AND (SELECT live FROM pane_state WHERE id=1)=?`)
  .bind(row.id,storedSite(row),row.hash,row.actor,row.created_at,base,live.id),
  // An entry that only the draft had cannot go public any more.
  ...results.filter(({target})=>!items.has(target)).map(({id})=>db.prepare(`UPDATE pane_publisher_dates SET state='stale',reason='Its own copy left the draft'
   WHERE id=? AND state IN ('pending','scheduled') AND EXISTS(SELECT 1 FROM pane_revisions WHERE id=?)`).bind(id,row.id))])
 if(!saved.meta.changes)throw new DraftConflict(revision((await db.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first())!))
 return row
}
export async function publicationTarget(db:D1Database,id:string,action:'publish'|'rollback') {
 const row = await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first()
 if (!row) throw new Error('Revision not found.')
 if(await db.prepare('SELECT 1 FROM pane_revoked_revisions WHERE revision=?').bind(id).first())throw Error('Revoked revision needs a new draft and approval.')
 if (action === 'rollback' && !await db.prepare('SELECT 1 FROM pane_approvals WHERE revision=? LIMIT 1').bind(id).first()) throw new Error('Only a revision that was live before can be restored. Approve and publish this draft instead.')
 const target=revision(row)
 requireImageDescriptions(target.site)
 return target
}
export async function publish(db:D1Database,actor:string,id:string,action:'publish'|'rollback') {
 const target=await publicationTarget(db,id,action)
 await db.batch(approvalStatements(db, { id: crypto.randomUUID(), action, revision: id, actor, created_at: new Date().toISOString() }))
 return target
}
/** Apply text fields and structural edits over the immutable revision that was opened. */
export async function siteFromForm(db: D1Database, input: Record<string, unknown>): Promise<Site> {
 const row = input.base ? await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(String(input.base)).first() : null
 if (input.base && !row) throw new Error('Revision not found.')
 const base = row ? revision(row).site : null
 const field = (name: string, fallback?: string) => typeof input[name] === 'string' ? String(input[name]).replace(/\r\n/g,'\n') : fallback
 const site: Site = base ? structureFromForm({...base,...stylesFromForm(input,base), ...localeFromForm(input,base),...brandFromForm(input,base),...(typeof input.media==='string'?{media:normalizeMedia(JSON.parse(input.media))}:{}), ...navigationFromForm(input,base), ...redirectsFromForm(input,base), ...schedulesFromForm(input,base), ...promotionFromForm(input,base)},input.structure) : {name: '',description: '',pages: slugs.map(slug => ({slug,title:'',body:''}))}
 // Words for a page that somebody took away have nowhere to go. Say so, never drop them or put them in the trash.
 if (base && input.fieldNames === 'page-id') for (const name of Object.keys(input)) {
  const id = name.match(/^page\.(.+)\.(?:title|body)$/)?.[1]
  if (id && !activePages(site).some(page => pageId(page) === id)) throw Error(`The page “${site.pages.find(page => pageId(page) === id)?.title ?? id}” is not in this draft any more. Undo your change to it, or restore it in Page trash and save again.`)
 }
 const components=componentTexts(site,input)??[],copies=(id:string)=>componentTexts({components},input,`detached.${id}.`)??[]
 return normalizeSite(componentsFromForm(normalizeSite({...site, customCode:codeFromForm(input,site.customCode,'code.site.'), name: field('name',site.name), description: field('description',site.description), analyticsCampaigns: typeof input.analyticsCampaigns === 'string' ? input.analyticsCampaigns.split(/\r?\n/).map(label=>label.trim()).filter(Boolean) : site.analyticsCampaigns, goals: typeof input.goals === 'string' ? goalsFromText(input.goals) : site.goals, analytics: analyticsFromForm(input,site.analytics), responseDays: input.responseDays !== undefined ? input.responseDays : site.responseDays, inquiryNotice: input.inquiryNotice !== undefined ? input.inquiryNotice : site.inquiryNotice,
 pages: site.pages.map(saved => {
  const original = base?.pages.find(old => pageId(old) === pageId(saved))
  const slug = fieldSlug(input,saved,original?.slug)
  // The first section of a page that is plain text now starts from the text in this form.
  const page = outlineFromForm(saved.sections ? saved : {...saved,body:field(`page.${slug}.body`,saved.body)!},input[`page.${slug}.outline`],components,copies), arranged = page.sections && page.sections !== saved.sections
  const changed = (name:string,previous:unknown) => input[name] !== undefined && input[name] !== previous
  const title = changed(`page.${slug}.title`,original?.title) ? field(`page.${slug}.title`) : page.title
  const visibility = input[`page.${slug}.hidden`]
  const hidden = visibility !== undefined && visibility !== (original?.hidden ? 'yes':'no') ? visibility === 'yes' : page.hidden
  const canvas=input.pageId===pageId(page)&&typeof input.sections==='string'?normalizeSections(JSON.parse(input.sections)):undefined
  const linked=page.sections?.some(section=>section.component)
  if(canvas&&linked)throw Error('Detach reusable components before editing their local layout.')
  // The words of a page with a linked section come from its sections. Say so, never drop what was typed.
  const words=(text:string)=>text.replace(/\r\n/g,'\n').normalize('NFC').trim()
  const typed=words(field(`page.${slug}.body`,page.body)!)
  if((linked||arranged)&&saved.sections&&![saved.body,page.body].some(body=>words(body)===typed))throw Error('This page has a linked section, so its text is not edited here. Undo your change to Text, or detach the section first.')
  return {...page,customCode:input.slug===slug?codeFromForm(input,page.customCode,'code.page.'):page.customCode,title,hidden,formId:input[`page.${slug}.formId`]!==undefined?(String(input[`page.${slug}.formId`])||undefined):page.formId,business:businessFromForm(input,{...page,slug}),body:canvas?sectionText(canvas):linked||arranged?page.body:field(`page.${slug}.body`,page.body),...(canvas?{sections:canvas,layout:undefined}:{}),
   replySentence: field(`page.${slug}.replySentence`,page.replySentence),
   acknowledgment: input[`page.${slug}.acknowledgment.enabled`] !== undefined ? (input[`page.${slug}.acknowledgment.enabled`] === 'on' ? {subject: field(`page.${slug}.acknowledgment.subject`),text: field(`page.${slug}.acknowledgment.text`),responseTime: field(`page.${slug}.acknowledgment.responseTime`)} : undefined) : page.acknowledgment,
   embed: input[`page.${slug}.embed.url`] !== undefined ? (field(`page.${slug}.embed.url`)?.trim() ? {url:field(`page.${slug}.embed.url`),title:field(`page.${slug}.embed.title`)} : undefined) : page.embed,
   searchBox: input[`page.${slug}.searchBox`] !== undefined ? input[`page.${slug}.searchBox`] === 'yes' : page.searchBox,
   ...(input[`page.${slug}.links`] !== undefined ? {links:pageLinksFromText(String(input[`page.${slug}.links`]))} : {}),
  }
 })}),input))
}

/** Owner revocation retains the approval history and takes down the live snapshot. */
export async function revokePublication(db:D1Database,actor:string,id:string,confirm:unknown) {
 if(confirm!=='revoke-publication')throw Error('Confirm taking the published site down.')
 if(!await db.prepare('SELECT 1 FROM pane_approvals WHERE revision=?').bind(id).first())throw Error('Choose an approved revision.')
 await db.prepare('INSERT OR IGNORE INTO pane_revoked_revisions(revision,actor,created_at) VALUES(?,?,?)').bind(id,actor,new Date().toISOString()).run()
 return {revoked:id}
}
