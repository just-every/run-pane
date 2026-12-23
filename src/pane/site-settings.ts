import {holdsCode} from './custom-code'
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
 const every=(key:'customCode'|'embed'|'acknowledgment')=>pages.flatMap(page=>page[key]?[[page.slug,page[key]]]:[])
 const all:Setting[]=[{name:'Analytics scripts',value:site.analytics},{name:'Conversion goals',value:site.goals,says:names(site.goals)},{name:'Campaign names in reports',value:site.analyticsCampaigns,says:site.analyticsCampaigns?.join(', ')},{name:'Custom code or tags',value:[holdsCode(site.customCode)?site.customCode:undefined,every('customCode')].flat()},{name:'Shared blocks',value:site.components},{name:'Embedded content',value:every('embed')},
  {name:'Forwarded addresses',value:site.redirects,says:String(site.redirects?.length)},{name:'Menu and footer',value:navigation&&/https?:\/\//.test(JSON.stringify(navigation))?navigation:undefined},{name:'Announcement',value:site.promotion},{name:'Planned announcements',value:site.automations?.banners,says:site.automations?.banners.map(banner=>banner.text).join(', ')},
  {name:'Who can see the website',value:access&&(access.mode!=='open'||Object.keys(access.folders).length)?access:undefined},{name:'Pages with their own password or members',value:closed.map(page=>[page.slug,page.access]),says:names(closed)},
  {name:'Forms',value:site.forms,says:names(site.forms)},{name:'Mail that answers everybody who sends a form',value:every('acknowledgment'),says:pages.filter(page=>page.acknowledgment).map(page=>page.title).join(', ')},{name:'Email to the owner about each new inquiry',value:site.inquiryNotice},{name:'Published posts',value:site.blogPosts,says:String(site.blogPosts?.length)},{name:'Collections',value:site.collections,says:names(site.collections)},{name:'Instructions for search engines',value:site.robots}]
 return all.map(setting=>({...setting,value:empty(setting.value)?undefined:setting.value}))
}
const empty=(value:unknown)=>!value||typeof value==='object'&&!Object.values(value).some(item=>item!==undefined)
