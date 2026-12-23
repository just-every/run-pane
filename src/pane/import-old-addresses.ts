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
  /** The Redirection plug-in's CSV: source,target,regex,code,type,hits,title,status.
   * Or Squarespace's URL mappings, one `/old -> /new 301` on each line. */
  addRedirectionCsv(csv:string):InventoryItem[]{
   const rows=mappingRows(csv,map)??csvRows(csv),header=(rows.shift()??[]).map(name=>name.trim().toLowerCase()),at=(row:string[],name:string)=>(row[header.indexOf(name)]??'').trim()
   if(!['source','target','regex','code'].every(name=>header.includes(name)))throw Error('Redirects need the Redirection plug-in’s CSV, whose first line is source,target,regex,code,type,hits,title,status, or the text of Squarespace’s URL mappings, one /old -> /new 301 on each line.')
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
   const settle=(key:string,trail:string[]=[],written=key):string|undefined=>{
    const waiting=pending.get(key)
    // A file host can tell letter cases apart, so its address goes on as it was written.
    if(!waiting)return find(written)
    // A redirect to the same address with a slash or https is the page itself.
    if(trail.includes(key))return map.get(key)?.to
    // Another website is never a target a file decides on.
    let url:URL;try{url=new URL(at(waiting.row,'target'),origin??'https://source.invalid')}catch{return undefined}
    if(!sameSite(url,origin??'https://source.invalid'))return undefined
    const next=settle(oldAddressKey(url.pathname,url.search),[...trail,key],url.pathname+url.search)
    return next&&url.hash&&next.startsWith('/')&&!next.includes('#')?next+url.hash:next
   }
   const settled=[...pending].map(([key,{row,item}])=>({row,item,to:settle(key)}))
   for(const {row,item,to} of settled){
    if(!to){item.reason='Its target is not on this site: '+at(row,'target')+'. Put that page or file here, then add the redirect in the page editor, under Redirects. If it is another website, the owner decides and adds it there.';continue}
    const refused=add(at(row,'source'),to,[302,303,307].includes(Number(at(row,'code')))?302:301,true)
    if(refused){item.reason=refused;continue}
    item.native=to
   }
   return items
  },
 }
}
/** URL mappings as rows of the CSV above. `/blog/[name] -> /journal/[name]` becomes
 * one row for each address the old site answered below /journal. */
function mappingRows(source:string,known:Map<string,Redirect>):string[][]|undefined{
 const lines=source.replace(/^\uFEFF/,'').split(/\r\n?|\n/).map(line=>line.trim()).filter(line=>line&&!line.startsWith('#'))
 const parts=lines.map(line=>/^(\/\S*)\s*->\s*(\S+?)(?:\s+(30[12]))?$/.exec(line)),strange=parts.indexOf(null)
 if(!lines.length||parts.every(part=>!part))return undefined
 if(strange>=0)throw Error('This line of the URL mappings is not /old -> /new 301: '+lines[strange].slice(0,200))
 return [['source','target','regex','code'],...parts.flatMap(part=>{
  const [,from='',to='',code='301']=part!,names=from.match(/\[\w+\]/g)??[]
  if(!names.length)return [[from,to,'0',code]]
  // One name at the end of both sides can be followed. Any other pattern is listed for the owner.
  const [name='']=names,[start='',target='']=[from,to].map(side=>side.endsWith(name)?side.slice(0,-name.length):''),rows:string[][]=[]
  if(names.length===1&&start&&target.startsWith('/')&&!target.includes('['))for(const {from:address} of known.values())
   if(address.startsWith(target)&&!address.includes('?')&&!address.endsWith('*')&&address.length>target.length){
    // The old blog may have had the post's name alone where its address there also holds the date.
    const rest=address.slice(target.length),short=rest.replace(/^\d{4}\/(?:\d{1,2}\/){0,2}(?=[^/]+$)/,'')
    for(const tail of new Set([rest,short]))rows.push([start+tail,address,'0',code])
   }
  return rows.length?rows:[[from,to,'1',code]]
 })]
}
/** The fixed start of every post's address, such as /news in /news/%postname%/. */
export function postsFolder(paths:(string|undefined)[]):string{
 const all=paths.map(path=>(path??'/').split('/').filter(Boolean).slice(0,-1)),shared:string[]=[]
 for(let index=0;all.length&&all.every(parts=>parts[index]&&parts[index]===all[0][index]&&!/^\d+$/.test(parts[index]));index++)shared.push(all[0][index])
 return shared.map(part=>'/'+part).join('')
}
