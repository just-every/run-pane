import type { Bindings } from '../auth.server'
import { liveSnapshot } from './outage'
import { revision } from './content'
import { oldAddressKey, oldAddressMap, oldAddressTarget, sameSite } from './redirects'

/** Addresses of the company's earlier website, answered from the published
 * revision. The answer names the site's own origin, so a bare domain that is
 * also attached here ends on the host whose forms accept messages. */
export async function oldAddressResponse(request:Request,env:Bindings):Promise<Response|null>{
 if(!['GET','HEAD'].includes(request.method))return null
 const row=env.PANE_LIVE?null:await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 const site=env.PANE_LIVE?(await liveSnapshot(env))?.site:row?revision(row).site:undefined
 const redirects=oldAddressMap(site?.redirects)
 if(!redirects.size)return null
 const url=new URL(request.url),found=oldAddressTarget(redirects,url),own=new URL(env.AUTH_ORIGIN).origin
 if(!found){
  // Search engines keep asking for the old site’s own sitemap.
  return ['/sitemap_index.xml','/wp-sitemap.xml'].includes(url.pathname)?Response.redirect(new URL('/sitemap.xml',own).href,301):null
 }
 const target=new URL(found.to,own),folder=found.redirect.from.endsWith('/*')
 // Never send a visitor round in a circle between this site's own addresses and hosts.
 const seen=new Set([oldAddressKey(url.pathname,url.search)])
 for(let next=target;sameSite(next,own);){
  const key=oldAddressKey(next.pathname,next.search),after=oldAddressTarget(redirects,next)
  if(seen.has(key)||seen.size>10)return null
  if(!after)break
  seen.add(key);next=new URL(after.to,own)
 }
 // While the whole site is behind a gate, nothing here says where its files are.
 if(!sameSite(target,own)&&(site!.access?.mode??'open')!=='open')return new Response(null,{status:302,headers:{location:own+'/site','cache-control':'no-store'}})
 // Campaign tags survive the move; an address made of a query does not repeat it.
 if(!found.exact&&!target.search&&(folder||target.origin===own))target.search=url.search
 return new Response(null,{status:found.redirect.status,headers:{location:target.href,'cache-control':'no-store'}})
}
