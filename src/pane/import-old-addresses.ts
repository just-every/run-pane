import { array, csvRows, text } from './import-wxr'
import { normalizeRedirects, oldAddress, oldAddressKey, oldAddressTarget, sameSite, type Redirect } from './redirects'
import type { InventoryItem } from './import-report'

type Archived={published:string;local:string[];author:string;login:string;categories:string[];tags:string[];entry:Record<string,any>}
export type OldAddresses=ReturnType<typeof oldAddresses>
/** Every address the old site answered, and where it leads here. `folder` is the
 * path the old site lived under, such as /blog, or nothing. */
export function oldAddresses(origin:string|undefined,folder:string){
 const map=new Map<string,Redirect>()
 const keyOf=(value:string)=>{const url=new URL(value,origin??'https://source.invalid');return oldAddressKey(url.pathname,url.search)}
 function add(from:string,to:string,status:301|302=301,replace=false){
  let address:string
  try{address=normalizeRedirects([{from:oldAddress(from),to,status}])[0].from}catch(error){return (error as Error).message}
  const key=keyOf(address)
  if(replace||!map.has(key))map.set(key,{from:address,to,status})
  return undefined
 }
 const addUrl=(href:string,to:string)=>{const url=new URL(href);return sameSite(url,origin)?add(url.pathname+url.search,to):undefined}
 /** An address WordPress itself answered, under the old site's own folder. */
 const addOwn=(path:string,to:string,status:301|302=301)=>add(folder+path,to,status)
 /** Where an address on the old site leads here, with its fragment. */
 function find(href:string):string|undefined{
  const url=new URL(href,origin??'https://source.invalid'),found=oldAddressTarget(map,url)
  return found?found.to+(found.to.includes('#')?'':url.hash):undefined
 }
 return {
  origin,folder,add,addOwn,addUrl,find,list:()=>[...map.values()],
  /** Lists WordPress made by itself. `front` is the fixed start of every post's address. */
  addArchives(prefix:string,front:string,posts:Archived[],channel:any,label:(value:string)=>string){
   const base='/site/'+prefix,parents=new Map<string,string>(array(channel['wp:category']).map(term=>[text(term['wp:category_nicename']),text(term['wp:category_parent'])]))
   const path=(slug:string,depth=0):string=>{const parent=parents.get(slug);return parent&&depth<8?path(parent,depth+1)+'/'+slug:slug}
   const list=(path:string,to:string)=>{for(const start of new Set(['',front]))addOwn(start+path,to)}
   for(const post of posts){
    for(const term of array(post.entry.category)){
     const name=label(text(term?.['#text'])),slug=text(term?.['@_nicename'])
     if(!slug||!name)continue
     if(term['@_domain']==='category'&&post.categories.includes(name)){for(const own of [path(slug),slug])list('/category/'+own+'/',base+'/category/'+encodeURIComponent(name.normalize('NFC')))}
     if(term['@_domain']==='post_tag'&&post.tags.includes(name))list('/tag/'+slug+'/',base+'/tag/'+encodeURIComponent(name.normalize('NFC')))
    }
    if(post.author)list('/author/'+post.login+'/',base+'/author/'+post.author)
    const [year,month]=post.local
    if(/^\d{4}$/.test(year)&&/^\d{2}$/.test(month??'')){list('/'+year+'/'+month+'/',base+'/archive/'+post.published);list('/'+year+'/',base)}
   }
  },
  /** The Redirection plug-in's CSV: source,target,regex,code,type,hits,title,status. */
  addRedirectionCsv(csv:string):InventoryItem[]{
   const rows=csvRows(csv),header=(rows.shift()??[]).map(name=>name.trim().toLowerCase()),at=(row:string[],name:string)=>(row[header.indexOf(name)]??'').trim()
   if(!['source','target','regex','code'].every(name=>header.includes(name)))throw Error('Redirects need the Redirection plug-in’s CSV, whose first line is source,target,regex,code,type,hits,title,status.')
   if(rows.length>1000)throw Error('Move-in accepts up to 1,000 redirects.')
   const items:InventoryItem[]=[],pending=new Map<string,{row:string[];item:InventoryItem}>()
   for(const [index,row] of rows.entries()){
    const source=at(row,'source'),target=at(row,'target'),code=Number(at(row,'code')),item:InventoryItem={id:'redirect-'+(index+1),kind:'redirect',title:source,destination:target}
    items.push(item)
    if(at(row,'status')==='disabled'){item.state='disabled';item.reason='This redirect was switched off on the old site.';continue}
    if(at(row,'regex')==='1'||source.includes('*')){item.reason='This redirect is a pattern. Add the addresses it covered one by one if people still use them.';continue}
    if(![301,302,303,307,308].includes(code)){item.reason='This entry answered '+code+' and led nowhere. Such an address answers 404 here.';continue}
    let key:string
    try{key=keyOf(oldAddress(source))}catch(error){item.reason=(error as Error).message;continue}
    if(pending.has(key)){item.reason='An earlier redirect in the file has the same source, and the plug-in used that one.';continue}
    pending.set(key,{row,item})
   }
   const settle=(key:string,trail:string[]=[]):string|undefined=>{
    const waiting=pending.get(key)
    if(!waiting)return find(key)
    // A redirect to the same address with a slash or https is the page itself.
    if(trail.includes(key))return map.get(key)?.to
    // Another website is never a target a file decides on.
    let url:URL;try{url=new URL(at(waiting.row,'target'),origin??'https://source.invalid')}catch{return undefined}
    if(!sameSite(url,origin??'https://source.invalid'))return undefined
    const next=settle(oldAddressKey(url.pathname,url.search),[...trail,key])
    return next&&url.hash&&next.startsWith('/')&&!next.includes('#')?next+url.hash:next
   }
   const settled=[...pending].map(([key,{row,item}])=>({row,item,to:settle(key)}))
   for(const {row,item,to} of settled){
    if(!to){item.reason='Its target is not on this site: '+at(row,'target')+'. Put that page or file here, then add the redirect under Sites. If it is another website, the owner decides and adds it there.';continue}
    const refused=add(at(row,'source'),to,[302,303,307].includes(Number(at(row,'code')))?302:301,true)
    if(refused){item.reason=refused;continue}
    item.native=to
   }
   return items
  },
 }
}
/** The fixed start of every post's address, such as /news in /news/%postname%/. */
export function postsFolder(paths:(string|undefined)[]):string{
 const all=paths.map(path=>(path??'/').split('/').filter(Boolean).slice(0,-1)),shared:string[]=[]
 for(let index=0;all.length&&all.every(parts=>parts[index]&&parts[index]===all[0][index]&&!/^\d+$/.test(parts[index]));index++)shared.push(all[0][index])
 return shared.map(part=>'/'+part).join('')
}
