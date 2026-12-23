import type {Site} from './model'

/** What a site sets besides the words of its pages, with every address it names. The preview shows little of this, and most
 * of it works for the whole website once it is published. With the site that is live now: only what differs from it. */
export function siteSettings(site:Site,live?:Site|null):string[]{
 const before=live?read(live):[]
 return read(site).flatMap(({name,value,says},index)=>{
  const was=before[index]?.value
  if(JSON.stringify(value)===JSON.stringify(was))return []
  if(value===undefined)return [name+': removed']
  const hosts=[...new Set([...JSON.stringify(value).matchAll(/https?:\/\/([^/"\\\s?#]+)/g)].map(match=>match[1]))]
  return [name+(says?': '+says:'')+(hosts.length?`, with addresses at ${hosts.join(', ')}`:'')]
 })
}
type Setting={name:string;value:unknown;says?:string}
function read(site:Site):Setting[]{
 const {access,navigation,pages}=site,closed=pages.filter(page=>page.access),names=(items:{name?:string;title?:string}[]=[])=>items.map(item=>item.name??item.title).join(', ')
 const every=(key:'customCode'|'embed')=>pages.flatMap(page=>page[key]?[[page.slug,page[key]]]:[])
 const all:Setting[]=[{name:'Analytics scripts',value:site.analytics},{name:'Custom code or tags',value:[site.customCode,every('customCode')].flat()},{name:'Shared blocks',value:site.components},{name:'Embedded content',value:every('embed')},
  {name:'Forwarded addresses',value:site.redirects,says:String(site.redirects?.length)},{name:'Menu and footer',value:navigation&&/https?:\/\//.test(JSON.stringify(navigation))?navigation:undefined},{name:'Announcement',value:site.promotion},
  {name:'Who can see the website',value:access&&(access.mode!=='open'||Object.keys(access.folders).length)?access:undefined},{name:'Pages with their own password or members',value:closed.map(page=>[page.slug,page.access]),says:names(closed)},
  {name:'Forms',value:site.forms,says:names(site.forms)},{name:'Published posts',value:site.blogPosts,says:String(site.blogPosts?.length)},{name:'Collections',value:site.collections,says:names(site.collections)},{name:'Instructions for search engines',value:site.robots}]
 return all.map(setting=>({...setting,value:empty(setting.value)?undefined:setting.value}))
}
const empty=(value:unknown)=>!value||typeof value==='object'&&!Object.values(value).some(item=>item!==undefined)
