import {ToolRefusal,type ToolContext,type ToolDefinition} from '../../modules/agent-door/index.ts'
import type {Bindings} from '../../auth.server'
import {isProtected} from '../access'
import {revision as stored} from '../content'
import {formStatus,formWarning} from '../form-status'
import {takesReply} from '../agent-inquiries'
import {selectedCopy} from '../date-targets'
import {usDefaults} from '../locale'
import type {Page,Revision,Site} from '../model'
import {noticeChanges} from '../form-notices'
import {mayHaveGone,earlierAnswer,notSettled,stopSince,unsettledAnswer} from '../inquiry-replies'
import {settable} from '../held-plans'
import {editable} from '../publisher-content'
import {followedDay,series} from '../publisher-schedules'
import {agentPlans} from '../agent-plans'
import {changedParts} from '../plan-parts'
import {spokenTime} from '../schedule-time'
import {newButtons,newForm,newPrices,pageChanges,samePage,siteChanges} from './differences'
import {measurementChanges} from './measurement-changes'

export type Args=Record<string,any>
export type Summary=(args:Args,ctx:ToolContext,env:Bindings)=>ReturnType<NonNullable<ToolDefinition['summary']>>

export async function snapshot(db:D1Database,id:unknown):Promise<Revision|null>{
 const row=typeof id==='string'&&id?await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first():null
 return row?stored(row):null
}
export const liveSite=async(db:D1Database)=>snapshot(db,(await db.prepare('SELECT live FROM pane_state WHERE id=1').first<{live:string|null}>())?.live)
export const open=(site:Site|undefined)=>site&&!isProtected(site)?site.pages.filter(page=>editable(site,page)):[]
export async function publication(args:Args,ctx:ToolContext){
 const next=await snapshot(ctx.db,args.revision)
 if(!next)throw new ToolRefusal('not_found','Pane has no such revision.',{next:'Use the id that pane.site.prepare returned, or one from history in pane.site.status.'})
 // A date is a promise about this version's own changes, so it is held against the website it was made from, not that of the day of the yes.
 const base=args.at===undefined?null:await settable(ctx.db,args)
 return {next,current:base?await snapshot(ctx.db,base.live):await liveSite(ctx.db)}
}

/** A person approves what they can read here, so nothing is left out in silence. */
export const first=(lines:string[],most:number)=>lines.length>most?[...lines.slice(0,most),`And ${lines.length-most} more, not listed here.`]:lines
const words=(text:string,most=10000)=>text.length>most?text.slice(0,most)+`… (${text.length-most} more characters)`:text
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)

/** The time as the company's clock shows it. The zone comes from the version that the yes names, so a held call reads the same later. */
function moment(at:unknown,site:Site){
 const time=Date.parse(String(at))
 return Number.isNaN(time)?String(at):spokenTime(time,site.automations?.timeZone)
}
/** What a new page brings that its preview does not show. */
function unseen(page:Page):string[]{
 const {title='',description='',noindex=false,canonical=''}=page.search??{}
 return [...(page.links??[]).map(link=>`Link on ${page.title}: ${link.label} → ${link.url}`),...newButtons(page),
  ...(same(page.search??{},{})?[]:[`Search result for ${page.title}: ${title||'standard title'}. ${description||'Standard description.'}${noindex?' Hidden from search.':''}${canonical?' Points to '+canonical+'.':''}`])]
}
/** A request stays open for days, longer than many a planned time. A request from before other changes left it alone keeps the line it was asked with. */
const needsYes='It needs your yes before then'
const onlyThen=async(args:Args,ctx:ToolContext)=>(await asked(args,ctx))?.find(line=>line.startsWith(needsYes))??needsYes+', and before this request expires if that is sooner. Other changes to the website leave this request and your yes alone. Only a change to the same page or entry ends them.'
/** What the owner was shown while this very call waits for their yes, or null when it is only being asked now. */
export async function asked(args:Args,ctx:ToolContext):Promise<string[]|null>{
 const row=await ctx.db.prepare(`SELECT json_extract(saved,'$.summary.items') AS items FROM agent_door_approvals
  WHERE COALESCE(json_extract(saved,'$.principal.operationId'),json_extract(saved,'$.decision_id'))=?1 AND json_extract(saved,'$.args')=json(?2) ORDER BY rowid DESC LIMIT 1`)
  .bind(ctx.operationId??'',JSON.stringify(args)).first<{items:string|null}>()
 return row&&JSON.parse(row.items??'[]')
}
/** Whether visitors can write is news about the installation and no part of what is published. The door compares every line again at the
 * yes, so a waiting request keeps the line it was asked with: a form that opened or closed since takes no yes away. */
const asOf='When this was asked: '
async function formLine(site:Site,args:Args,ctx:ToolContext,env:Bindings){
 const shown=await asked(args,ctx)
 if(shown)return shown.filter(line=>line.startsWith(asOf)).slice(0,1)
 const warning=formWarning(await formStatus(env,ctx.now(),site))
 return warning?[asOf+warning]:[]
}
/** What one version changes against the website, or against the day before it in a series. */
async function changeLines(site:Site,current:Site|undefined,ctx:ToolContext):Promise<string[]>{
 const before=new Map(open(current).map(page=>[page.slug,page]))
 const after=open(site),kept=new Set(after.map(page=>page.slug)),added=after.filter(page=>!before.has(page.slug)),currency=site.locale?.currency??usDefaults.currency
 const forms=new Map([...current?.forms??[],...site.forms??[]].map(form=>[form.id,form.name]))
 const changes=[...after.flatMap(page=>{const old=before.get(page.slug);return old&&!(samePage(old,page)&&old.hidden===page.hidden&&old.folder===page.folder)?pageChanges(old,page,currency,forms):[]}),
  ...(current?siteChanges(current,site):[...(site.description?['Website description: '+site.description]:[]),...(site.automations?['Time zone: '+site.automations.timeZone]:[]),...(site.forms??[]).map(newForm),...measurementChanges(undefined,site)]),
  ...await noticeChanges(ctx.db,site,current),
  ...added.flatMap(page=>[...newPrices(page,currency),...unseen(page)]),...added.map(page=>'New page: '+page.title),
  ...open(current).filter(page=>!kept.has(page.slug)).map(page=>'No longer public: '+page.title)]
 // The preview shows changed text and new pages, so only those are ever cut. Link addresses, prices and forms are always here.
 const seen=(line:string)=>line.startsWith('Text on ')||line.startsWith('New page: '),rest=changes.filter(line=>!seen(line))
 return changes.length>100?[...rest,...first(changes.filter(seen),Math.max(20,100-rest.length))]:changes
}
/** Agreed dates for the same pages do not outlive a new one. Most ended when the agent prepared it, and other pages can have been part of them.
 * What was so when this was asked stays in the request, as for the line on forms. */
const ends='An agreed date for the same pages or settings: '
async function endedLines(site:Site,before:Site|undefined,args:Args,ctx:ToolContext){
 const shown=await asked(args,ctx)
 if(shown)return shown.filter(line=>line.startsWith(ends))
 const parts=before?changedParts(site,before):[],plans=await agentPlans(ctx.db,(await liveSite(ctx.db))?.site,ctx.now())
 return first(plans.filter(plan=>plan.agreed&&plan.id!==args.replace&&plan.due>ctx.now()&&plan.parts.some(part=>parts.includes(part)))
  .map(plan=>`${ends}${plan.title}, ${moment(new Date(plan.due).toISOString(),site)}. It ${plan.state==='dropped'?'has already ended':'ends with your yes'}.`),12)
}
export const publicationSummary=(verb:string):Summary=>async(args,ctx,env)=>{
 const {next,current}=await publication(args,ctx),site=next.site,look=(id:string)=>new URL('/preview/'+id,ctx.origin).href
 if(args.before!==undefined){
  const days=await series(ctx.db,args,current?.site,ctx.person.id),each=await Promise.all(days.map(async({due,target,before},index)=>
   [`Day ${index+1} of ${days.length}: ${moment(new Date(due).toISOString(),site)}. ${index?`Against day ${index}`:'Against the website'}, this version changes what follows`,`See day ${index+1} first: ${look(target.id)}`,...await changeLines(target.site,before,ctx)]))
  return {target:{id:next.id,name:site.name},items:[`Change the same pages on ${days.length} days, with one yes`,
   'It needs your yes before day 1, and before this request expires if that is sooner. Other changes to the website leave it alone. A change to one of the same pages or settings ends every day that is still ahead.',
   ...await endedLines(days[0].target.site,days[0].before,args,ctx),...await formLine(site,args,ctx,env),...each.flat()]}
 }
 return {target:{id:next.id,name:next.site.name},items:[verb+(args.at?' at '+moment(args.at,site):''),...(args.at?[await onlyThen(args,ctx),...await endedLines(site,current?.site,args,ctx)]:[]),...(args.replace?['Replaces schedule '+args.replace]:[]),
  'See it first: '+look(next.id),...await formLine(site,args,ctx,env),...await changeLines(site,current?.site,ctx)]}
}
/** The exact copy that becomes public, read from the revision the call names. */
export const dateSummary:Summary=async(args,ctx)=>{
 const kept=await snapshot(ctx.db,args.revision)
 let copy:Args|undefined
 try{copy=kept&&kept.hash===args.hash?selectedCopy(kept.site,args.target):undefined}catch{/* The same refusal as below. */}
 // Nobody is asked to approve a date that cannot be set.
 if(!copy)throw new ToolRefusal('changed','This is not submitted copy of that revision.',{next:'Read date_copy again and use its target, version, revision and hash.'})
 const content:Partial<Page>=copy.content??{},title=content.title??copy.title
 const values=Object.entries(copy.values??{}).map(([key,value])=>key+': '+words(typeof value==='string'?value:JSON.stringify(value)))
 // A collection item has no preview of its own, and a request from before posts had one is held to what it showed.
 const look='See it first: '+new URL(`/preview/${kept!.id}/${args.target}?at=${encodeURIComponent(args.at)}`,ctx.origin).href,before=copy.blogSettings?await asked(args,ctx):[]
 return {target:{id:args.target,name:title},items:[`Publish this copy at ${moment(args.at,kept!.site)}`,await onlyThen(args,ctx),...(args.replace?['Replaces date '+args.replace]:[]),...(!before||before.includes(look)?[look]:[]),'Title: '+title,
  ...(copy.byline?['By: '+copy.byline]:[]),...(copy.excerpt?['Excerpt: '+words(copy.excerpt)]:[]),...(content.body?['Text: '+words(content.body)]:[]),
  ...(content.slug&&copy.blogSettings?[`Address: /site/${copy.blogSettings.prefix}/${content.slug}`]:[]),...(copy.categories?.length?['Categories: '+copy.categories.join(', ')]:[]),...(copy.tags?.length?['Tags: '+copy.tags.join(', ')]:[]),...unseen({...content,title} as Page),
  ...(content.sections?.length||copy.featuredImage?['It also has pictures or other blocks. Look at it in Pane under Posts.']:[]),...first(values,100)]}
}
/** Who sent an inquiry. The name is what somebody typed, up to 2,000 letters in a form of its own. It must not push the answer out of sight. */
const from=async(db:D1Database,id:unknown)=>{
 const row=await db.prepare('SELECT name,email FROM pane_messages WHERE id=?').bind(String(id)).first<{name:string;email:string}>()
 return row&&{name:words(row.name,120),email:row.email}
}
export const inquiry=(verb:string):Summary=>async(args,ctx)=>{
 const row=await from(ctx.db,args.id)
 return {target:{id:String(args.id),...(row?{name:row.name,email:row.email}:{})},
  items:[verb+(args.status?': '+args.status:''),...(args.reference?['Answered elsewhere, message id: '+args.reference]:[])]}
}
/** Whether this inquiry still takes an answer at this version, as the send itself decides it. */
export const answerable=async(db:D1Database,{id,version}:Args)=>!!await db.prepare(`SELECT 1 FROM pane_messages m WHERE id=? AND ${takesReply}`).bind(String(id),version).first()
/** The answer and whom it goes to. Refuses what can no longer go out before anybody is asked for a yes. */
export const replySummary:Summary=async(args,ctx)=>{
 const row=await from(ctx.db,args.id)
 if(!row||!await answerable(ctx.db,args))throw new ToolRefusal('changed','Inquiry unavailable or changed, or its status does not allow this. Read again.',{next:'Read pane.inquiries.list again before you decide what to do. Nothing was sent.'})
 const stop=await stopSince(ctx.db,String(args.id))
 if(stop)throw new ToolRefusal('said_stop',stop,{next:'Do not answer this inquiry by mail. Close it, or ask somebody at the company to phone.'})
 const twice=await earlierAnswer(ctx.db,String(args.id),{subject:String(args.subject),body:String(args.body)})
 if(twice)throw new ToolRefusal('outcome_unknown',mayHaveGone(twice),{next:'Nothing was sent now. Read what Pane sent under answers in pane.inquiries.list.'})
 return {target:{id:String(args.id),...row},recipients:[row.email],text:args.body,items:['Email this answer','Subject: '+args.subject,...await beforeThis(args,ctx)]}
}
/** A lasting yes was given to answers that somebody waits for, not to a second one beside a first that may have arrived.
 * Only a person who read both lets that go. A send that needs nobody's yes stops here. */
export async function settled({id}:Args,ctx:ToolContext){
 const open=ctx.approvers.length?null:await unsettledAnswer(ctx.db,String(id))
 if(open)throw new ToolRefusal('outcome_unknown',notSettled(open),{next:'Nothing was sent now. Give the person the answer you would send, and read answers and status in pane.inquiries.list again before you write.'})
}
/** An answer that went before this one, or may have. A request from before it was said here is held to what it showed. */
async function beforeThis(args:Args,ctx:ToolContext){
 const shown=await asked(args,ctx),mark='Before this one: '
 // Whoever says yes to a second answer must have read that a first one may have left.
 const open=shown&&!shown.some(line=>line.startsWith(mark))?await unsettledAnswer(ctx.db,String(args.id)):null
 if(open)throw new ToolRefusal('outcome_unknown',notSettled(open),{next:'Nothing was sent now. If this answer is still right, ask for it again with a new idempotency_key: the request then shows the earlier one.'})
 if(shown)return shown.filter(line=>line.startsWith(mark))
 const earlier=await earlierAnswer(ctx.db,String(args.id))
 return earlier?[`${mark}Pane sent this person “${earlier.subject}” on ${spokenTime(Date.parse(earlier.created_at),(await liveSite(ctx.db))?.site.automations?.timeZone)}. ${earlier.status==='accepted'?'The mail service took it.':'Nobody knows whether it went out.'}`]:[]
}
/** What a cancelled date or schedule would have published, and when. */
export const cancelSummary=(verb:string,table:'pane_publisher_dates'|'pane_publisher_schedules'):Summary=>async(args,ctx)=>{
 // Only the agent that set it can cancel it, and only while it is open. Nobody is asked about any other.
 const plan=await ctx.db.prepare(`SELECT p.* FROM ${table} p JOIN pane_door_grants g ON g.token=p.agent JOIN pane_api_tokens t ON t.id=g.token
  WHERE p.id=? AND p.state IN ('pending','scheduled') AND g.agent=? AND t.operator_id=?`).bind(String(args.id),ctx.agent.id,ctx.person.id).first<{revision:string;due:number;target?:string}>()
 const later=plan?null:await followedDay(ctx.db,args.id,ctx.agent.id)
 if(later)throw new ToolRefusal('changed',later.message,{next:'Nobody was asked.'})
 if(!plan)throw new ToolRefusal('changed','This is not an open date that you set.',{next:'Read your dates or schedules again. It may be cancelled, replaced or published already.'})
 const items=ids(verb,args),shown=await asked(args,ctx),kept=await snapshot(ctx.db,plan.revision)
 // A request from before this said more is held to what it showed.
 if(!kept||shown&&same(shown,items))return {items}
 let what='Website version',name=kept.site.name
 if(plan.target)try{
  const copy:Args=selectedCopy(kept.site,plan.target)
  what=copy.content?'Post':'Entry in '+copy.collection.title;name=copy.content?.title??copy.title
 }catch{return {items}}
 const rest=plan.target?null:await ctx.db.prepare('SELECT count(*) AS days FROM pane_site_dates WHERE follows=?').bind(String(args.id)).first<{days:number}>()
 return {target:{id:String(args.id),name},items:[verb,what+': '+name,'Planned for '+spokenTime(plan.due,kept.site.automations?.timeZone),
  ...(rest?.days?[`This also ends the later days of its series: ${rest.days}`]:[]),
  ...(plan.target?[]:['See that version: '+new URL('/preview/'+plan.revision,ctx.origin).href]),...items.slice(1)]}
}
const ids=(verb:string,args:Args):string[]=>[verb,...['id','target','at','revision'].flatMap(key=>args[key]?[key+': '+args[key]]:[])]
export const named=(verb:string):Summary=>args=>({items:ids(verb,args)})
const each=(what:string,given:unknown)=>Array.isArray(given)?given.map(item=>`${what}: ${item?.name??item}`):[]
export const copySummary=(verb:string):Summary=>({site})=>({...(site?.name?{target:{name:site.name}}:{}),items:[verb,
 ...each('Form',site?.forms),...each('Goal',site?.goals),...each('Campaign name',site?.campaigns),...(site?.analytics?.vane?.origin?['Vane counts visits: '+site.analytics.vane.origin]:[]),
 ...first((Array.isArray(site?.leaveOut)?site.leaveOut:[]).map((slug:unknown)=>'Take out of the draft: '+slug),40),
 ...(site?.timeZone?['Time zone: '+words(String(site.timeZone))]:[]),
 ...first((site?.pages??[]).map((page:Args)=>'Page: '+(page?.title??page?.slug)),40)]})
