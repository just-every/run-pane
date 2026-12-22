import { array, text } from './import-wxr'
import { metaOf } from './import-wordpress'
import { plainLine } from './import-html'
import { sameSite } from './redirects'
import type { OldAddresses } from './import-old-addresses'
import type { InventoryItem } from './import-report'
import type { MenuItem } from './navigation'
import type { Site } from './model'

/** The export names each menu but not where the theme showed it, so the name decides. */
export function wordpressMenus(site:Site,items:InventoryItem[],entries:Map<string,Record<string,any>>,addresses:OldAddresses,channel:any){
 const menus=new Map<string,{name:string;rows:{id:string;item:InventoryItem;entry:Record<string,any>;meta:Map<string,string>}[]}>()
 for(const item of items)if(item.kind==='menu'){
  const entry=entries.get(item.id),term=array(entry?.category).find(term=>term?.['@_domain']==='nav_menu')
  if(!entry||!term)continue
  const status=text(entry['wp:status']).trim()
  if(status&&status!=='publish'){item.reason='This menu entry was not public on the old site ('+status+').';continue}
  const slug=text(term['@_nicename']),menu=menus.get(slug)??{name:plainLine(text(term['#text']),120),rows:[]}
  menu.rows.push({id:item.id.slice(4),item,entry,meta:metaOf(entry)});menus.set(slug,menu)
 }
 // The menu's own name is also listed as a term; its items carry the story.
 const names=new Set(array(channel['wp:term']).filter(term=>text(term['wp:term_taxonomy'])==='nav_menu').map(term=>plainLine(text(term['wp:term_name']),500)))
 for(let index=items.length-1;index>=0;index--)if(items[index].id.startsWith('wp:term-')&&names.has(items[index].title))items.splice(index,1)
 const all=[...menus.values()],named=(pattern:RegExp)=>all.find(menu=>pattern.test(menu.name)),footer=named(/foot|bottom/i)
 const main=named(/main|primary|header|\btop\b/i)??all.filter(menu=>menu!==footer).sort((a,b)=>b.rows.length-a.rows.length)[0]
 // A category or tag entry names its term by number, which may also be a page's number.
 const terms=new Map<string,{name:string;href:string}>([['wp:category','wp:category_nicename','wp:cat_name','/category/'],['wp:tag','wp:tag_slug','wp:tag_name','/tag/']]
  .flatMap(([list,slug,name,path])=>array(channel[list]).map(term=>[text(term['wp:term_id']).trim(),{name:text(term[name]),href:addresses.folder+path+text(term[slug])+'/'}] as [string,{name:string;href:string}])))
 const build=(menu:typeof main|undefined):MenuItem[]=>{
  if(!menu)return []
  const rows=[...menu.rows].sort((a,b)=>Number(text(a.entry['wp:menu_order']))-Number(text(b.entry['wp:menu_order'])))
  const under=(parent:string,depth:number):MenuItem[]=>rows.filter(row=>(row.meta.get('_menu_item_menu_item_parent')||'0')===parent).flatMap((row):MenuItem[]=>{
   const kind=row.meta.get('_menu_item_type'),shown=row.meta.get('_menu_item_object_id')??'',object=kind==='post_type'?entries.get('wxr-'+shown):undefined,term=kind==='taxonomy'?terms.get(shown):undefined,children=depth<8?under(row.id,depth+1):[]
   const label=plainLine(text(row.entry.title).trim()||text(object?.title)||term?.name||'',120).replace(/\|/g,' ').trim(),href=(kind==='custom'?row.meta.get('_menu_item_url')??'':term?.href??text(object?.link)).trim()
   let to:string|undefined
   // A page that was private stays private: its name does not enter the public menu.
   const missing=kind==='post_type'&&!items.some(item=>item.id==='wxr-'+shown&&(item.targetSlug||item.native?.startsWith('/')))
   if(missing){row.item.reason='The page or post it shows is not public on this site.';return children}
   // An entry without an address, often #, only opens the entries under it.
   if(href&&!href.startsWith('#'))try{const url=new URL(href,addresses.origin);to=sameSite(url,addresses.origin)?addresses.find(url.href):['http:','https:'].includes(url.protocol)?url.href:undefined}catch{/* A broken link has no destination. */}
   row.item.title=label||row.item.title
   if(!label||!to&&!children.length){row.item.reason='Nothing on this site matches this menu entry: '+(href||'no address')+'.';return children}
   if(to)row.item.native=to
   delete row.item.reason
   const page=to&&site.pages.find(page=>to==='/site/'+page.slug||to==='/site'&&page.slug===site.home)
   return [{label,...(page?{page:page.slug}:to?{url:to}:{}),...(children.length?{children}:{})}]
  })
  return under('0',0)
 }
 for(const menu of all)if(menu!==main&&menu!==footer)for(const row of menu.rows)row.item.reason='The menu “'+menu.name+'” is not used here. The site has one main and one footer menu.'
 const top=build(main),bottom=build(footer)
 if(top.length||bottom.length)site.navigation={main:top.length?top:site.pages.map(page=>({label:page.title,page:page.slug})),footer:bottom,details:site.description,headerSocials:false,footerSocials:false}
}
