import type {AccessRule} from './access'
import type {Page,Site} from './model'

const map=(rules:Record<string,AccessRule>|undefined,change:(rule:AccessRule,name:string)=>AccessRule)=>Object.fromEntries(Object.entries(rules??{}).map(([name,rule])=>[name,change(rule,name)]))
/** Whoever may not set a password learns that there is one, not what could be used to guess it. */
export function sealedAccess<T extends Pick<Site,'access'|'pages'>>(site:T):T{
 const sealed=(rule:AccessRule)=>rule.mode==='password'?{mode:'password'} as AccessRule:rule
 return {...site,...(site.access?{access:{...site.access,...(site.access.password?{password:sealed(site.access.password)}:{}),folders:map(site.access.folders,sealed)}}:{}),
  pages:site.pages.map(page=>page.access?{...page,access:sealed(page.access)}:page)}
}
/** The way back: a password named without its secret is the one that stands. A drafting key may also leave a rule,
 * or the protected folder of a page, out altogether. Anything else is a change, for the caller to judge. */
export function unsealedAccess(site:Site,before:Site|null,omitted:boolean):Site{
 if(!before||!Array.isArray(site.pages))return site
 const open=(rule:AccessRule|undefined,old:AccessRule|undefined)=>rule?.mode==='password'&&rule.hash===undefined&&old?.mode==='password'?old:rule
 const access=site.access?{...site.access,password:open(site.access.password,before.access?.password),folders:map(site.access.folders,(rule,name)=>open(rule,before.access?.folders[name])!)}:site.access===undefined&&omitted?before.access:site.access
 return {...site,access,pages:site.pages.map((page:Page)=>{
  const old=before.pages.find(old=>(old.id??old.slug)===(page?.id??page?.slug))??before.pages.find(old=>old.slug===page?.slug)
  if(!old)return page
  const rule=page.access===undefined&&omitted?old.access:open(page.access,old.access)
  const folder=omitted&&page.folder===undefined&&old.folder&&before.access?.folders[old.folder]?old.folder:page.folder
  return rule===page.access&&folder===page.folder?page:{...page,access:rule,folder}
 })}
}
