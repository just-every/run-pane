import {ToolRefusal,type ToolContext,type ToolDefinition} from '../../modules/agent-door/index.ts'
import {isProtected} from '../access'
import {revision as stored} from '../content'
import {selectedCopy} from '../date-targets'
import {usDefaults} from '../locale'
import type {Page,Revision,Site} from '../model'
import {editable} from '../publisher-content'

export type Args=Record<string,any>
export type Summary=(args:Args,ctx:ToolContext)=>ReturnType<NonNullable<ToolDefinition['summary']>>

export async function snapshot(db:D1Database,id:unknown):Promise<Revision|null>{
 const row=typeof id==='string'&&id?await db.prepare('SELECT * FROM pane_revisions WHERE id=?').bind(id).first():null
 return row?stored(row):null
}
export const liveSite=async(db:D1Database)=>snapshot(db,(await db.prepare('SELECT live FROM pane_state WHERE id=1').first<{live:string|null}>())?.live)
export const open=(site:Site|undefined)=>site&&!isProtected(site)?site.pages.filter(page=>editable(site,page)):[]
export async function publication(args:Args,ctx:ToolContext){
 const next=await snapshot(ctx.db,args.revision)
 if(!next)throw new ToolRefusal('not_found','Pane has no such revision.',{next:'Use the id that pane.site.prepare returned, or one from history in pane.site.status.'})
 return {next,current:await liveSite(ctx.db)}
}

/** A person approves what they can read here, so nothing is left out in silence. */
const first=(lines:string[],most:number)=>lines.length>most?[...lines.slice(0,most),`And ${lines.length-most} more, not listed here.`]:lines
const words=(text:string,most=10000)=>text.length>most?text.slice(0,most)+`… (${text.length-most} more characters)`:text
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)

// The preview shows the pages. These are the changes it cannot show.
function unseen(next:Site,current:Site|undefined):string[]{
 const before=new Map(open(current).map(page=>[page.slug,page])),forms=new Map(current?.forms?.map(form=>[form.id,form]))
 const page=(page:Page)=>{
  const old=before.get(page.slug),{title='',description='',noindex=false,canonical=''}=page.search??{}
  return [
   ...(same(page.links??[],old?.links??[])?[]:(page.links??[]).map(link=>`Link on ${page.title}: ${link.label} → ${link.url}`)),
   ...(same(page.search??{},old?.search??{})?[]:[`Search result for ${page.title}: ${title||'standard title'}. ${description||'Standard description.'}${noindex?' Hidden from search.':''}${canonical?' Points to '+canonical+'.':''}`]),
  ]
 }
 return [
  ...(current&&next.name!==current.name?['Website name: '+next.name]:[]),
  ...(next.description&&next.description!==current?.description?['Website description: '+next.description]:[]),
  ...(next.forms??[]).filter(form=>!same(form,forms.get(form.id))).map(form=>`${forms.has(form.id)?'Changed':'New'} form: ${form.name}. Asks for ${form.fields.map(field=>field.label).join(', ')}. Button: ${form.submit}. Thank-you text: ${form.confirmation}`),
  ...open(next).flatMap(page),
 ]
}
export const publicationSummary=(verb:string):Summary=>async(args,ctx)=>{
 const {next,current}=await publication(args,ctx),before=new Map(open(current?.site).map(page=>[page.slug,JSON.stringify(page)]))
 const after=open(next.site),kept=new Set(after.map(page=>page.slug))
 const prices=(pages:Site['pages'])=>pages.flatMap(page=>page.business?.prices.map(price=>price.label+' '+(price.cents/100).toFixed(2)+' '+(next.site.locale?.currency??usDefaults.currency))??[])
 const known=new Set(prices(open(current?.site)))
 const changes=[...prices(after).filter(price=>!known.has(price)).map(price=>'New price: '+price),...unseen(next.site,current?.site),
  ...after.filter(page=>before.get(page.slug)!==JSON.stringify(page)).map(page=>(before.has(page.slug)?'Changed page: ':'New page: ')+page.title),
  ...open(current?.site).filter(page=>!kept.has(page.slug)).map(page=>'No longer public: '+page.title)]
 return {target:{id:next.id,name:next.site.name},items:[verb+(args.at?' at '+args.at:''),...(args.replace?['Replaces schedule '+args.replace]:[]),
  'See it first: '+new URL('/preview/'+next.id,ctx.origin).href,...first(changes,100)]}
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
 return {target:{id:args.target,name:title},items:[`Publish this copy at ${args.at}`,...(args.replace?['Replaces date '+args.replace]:[]),'Title: '+title,
  ...(copy.byline?['By: '+copy.byline]:[]),...(copy.excerpt?['Excerpt: '+words(copy.excerpt)]:[]),...(content.body?['Text: '+words(content.body)]:[]),
  ...(content.sections?.length||copy.featuredImage?['It also has pictures or other blocks. Look at it in Pane under Posts.']:[]),...first(values,100)]}
}
export const inquiry=(verb:string):Summary=>async(args,ctx)=>{
 const row=await ctx.db.prepare('SELECT name,email FROM pane_messages WHERE id=?').bind(String(args.id)).first<{name:string;email:string}>()
 return {target:{id:String(args.id),...(row?{name:row.name,email:row.email}:{})},...(args.body?{recipients:row?[row.email]:[]}:{}),
  items:[verb+(args.status?': '+args.status:''),...(args.reference?['Answered elsewhere, message id: '+args.reference]:[]),...(args.subject?['Subject: '+args.subject]:[]),...(args.body?['Message: '+args.body]:[])]}
}
export const named=(verb:string):Summary=>args=>({items:[verb,...['id','target','at','revision'].flatMap(key=>args[key]?[key+': '+args[key]]:[])]})
export const copySummary=(verb:string):Summary=>args=>({...(args.site?.name?{target:{name:args.site.name}}:{}),items:[verb,...first((args.site?.pages??[]).map((page:Args)=>'Page: '+(page?.title??page?.slug)),40)]})
