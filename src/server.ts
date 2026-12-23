import {sendCommentDigests} from './pane/comments'
import {runItemSchedules} from './pane/item-schedules'
import {runPageSchedules} from './pane/page-schedules'
import {runPostSchedules} from './pane/post-schedules'
export { PaneLive } from './pane/outage'
import { expireRejected } from './pane/rejected-content'
import { expireRejections } from './pane/form-protection'
import { liveCall } from './pane/outage'
import { activeBanners } from './pane/schedules'
import { agentResponse } from './pane/agent-door/index'
import { expireAgentAuthority } from './pane/agent-door/maintenance'
import { apiIdentity, recordApi, type ApiIdentity } from './pane/api-tokens'
import { auditedDatabase } from './pane/audit'
import { operatorAuth } from './auth.server'
import { runSchedules } from './pane/schedules'
import { runFollowUps } from './pane/followups'
import { sendAcknowledgments } from './pane/acknowledgment'
import { sendInquiryNotices } from './pane/form-notices'
import { tellStops } from './pane/stops/stops'
import { collectOutcomes,deliverEnquiries } from './pane/sales-tool'
import { documentPermissions } from './pane/document-security'
import { withDemo } from './modules/demo/index.mjs'
import { searchResponse, searchMetadata } from './pane/search'
import { paneResponse } from './pane/handler'
import { bareAddressResponse, publicResponse } from './pane/public'
import { placeResponse } from './pane/places/public'
import { eventPages, runPlaces } from './pane/places/queue'
import { stripeResponse } from './pane/places/stripe'
import { oldAddressResponse } from './pane/old-addresses'
import { rejectedResponse } from './base/rejected-response'
import { Hono } from 'hono'
import { staticAssetResponse } from './base/static-assets'
import { deploymentHealth } from './base/deployment-health'
import { lobbyResponse } from './base/lobby'
import { setupStateResponse } from './base/setup-state'
import { authResponse, runtimeBindings, type Bindings } from './auth.server'
import { identity } from './identity'
import { seedDemo } from './demo'
import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { applyFirstRun } from './pane/first-run'
import firstRun from './first-run.json'

const api = new Hono<{ Bindings: Bindings }>()
api.get('/health', (context) => context.json({ status: 'ok', ...deploymentHealth(context.env) }))

// Base's link handlers refuse an input body over 8 KiB.
const linkInputLimit = 8192
/** A link callback body, read once and no further than the limit; a longer body keeps only what was read. */
async function linkCallbackBody(request: Request) {
  const reader = request.body?.getReader(), chunks: Uint8Array[] = []
  let length = 0
  while (reader && length <= linkInputLimit) { const next = await reader.read(); if (next.done) break; chunks.push(next.value); length += next.value.byteLength }
  if (length > linkInputLimit) await reader?.cancel()
  const body = new Uint8Array(length); let offset = 0
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength }
  return body
}

// The company an installing agent gave rer setup (src/first-run.json) is published once before serving.
export default withDemo<Bindings, ExportedHandler<Bindings>>(withFirstRun<Bindings, ExportedHandler<Bindings>>({
  async scheduled(controller, env) {
    const bindings={...runtimeBindings(env),DB:auditedDatabase(env.DB,null,'schedule.change')}
    const postSweep=await Promise.allSettled([env.PANE_LIVE?liveCall(bindings,'/post-schedules',{now:controller.scheduledTime}):runPostSchedules(bindings.DB,controller.scheduledTime)])
    const pageSweep=await Promise.allSettled([env.PANE_LIVE?liveCall(bindings,'/page-schedules',{now:controller.scheduledTime}):runPageSchedules(bindings.DB,controller.scheduledTime,'page:'+controller.scheduledTime)])
    const itemSweep=await Promise.allSettled([env.PANE_LIVE?liveCall(bindings,'/item-schedules',{now:controller.scheduledTime}):runItemSchedules(bindings.DB,controller.scheduledTime)])
    const sales={...bindings,DB:auditedDatabase(env.DB,null,'enquiry.outcome')}
    // One failing sweep must not stop the other. Outcomes come first, so nobody is reminded of an inquiry already answered elsewhere.
    const sweeps=await Promise.allSettled([expireAgentAuthority(env.DB),sendCommentDigests(bindings,controller.scheduledTime),expireRejected(bindings.DB,controller.scheduledTime),expireRejections(bindings.DB,controller.scheduledTime),runSchedules(bindings.DB,controller.scheduledTime),collectOutcomes(sales,controller.scheduledTime).finally(()=>runFollowUps(bindings,controller.scheduledTime)),...(env.PANE_LIVE?[liveCall(bindings,'/drain',{})]:[])])
    // Reconcile banners before surfacing failures from any independent sweep.
    const bannerSweep=await Promise.allSettled([...(env.PANE_LIVE?[(async()=>{const row=await env.DB.prepare('SELECT live FROM pane_state WHERE id=1').first<{live:string}>();await liveCall(bindings,'/banners',{banners:row?await activeBanners(env.DB,row.live):[]})})()]:[])])
    const placeSweep=await Promise.allSettled([runPlaces(bindings.DB,controller.scheduledTime),...(env.PANE_LIVE?[eventPages(env.DB,controller.scheduledTime).then(pages=>liveCall(bindings,'/event-pages',{pages}))]:[])])
    // Last, so that it takes what was just drained and a slow receiver holds nothing else up.
    const mails={...bindings,DB:auditedDatabase(env.DB,null,'enquiry.delivery')}
    const deliverySweep=await Promise.allSettled([deliverEnquiries(sales,controller.scheduledTime),sendInquiryNotices(mails),sendAcknowledgments(mails),tellStops(mails)])
    for(const sweep of [...postSweep,...pageSweep,...itemSweep,...sweeps,...bannerSweep,...placeSweep,...deliverySweep]) if(sweep.status==='rejected') throw sweep.reason
  },
  async fetch(request, env, execution) {
    const asset = await staticAssetResponse(request, env)
    if (asset) return asset
    // The Business door. Each tool then uses Pane's own API with its own attribution.
    const agent = await agentResponse(request, env)
    if (agent) return agent
    // Resolve attribution using the unwrapped native store, then scope all writes.
    const path = new URL(request.url).pathname, isApi=path==='/api/pane'||path.startsWith('/api/pane/')
    let principal: ApiIdentity | null = null
    try { principal = isApi ? await apiIdentity(request,runtimeBindings(env)) : await operatorAuth(runtimeBindings(env)).getSession(request) } catch {}
    let actor=principal?.operator.id??null
    // A link callback acts on its persisted, transaction-fenced owner approval,
    // rather than on a provider cookie or caller-supplied person identity.
    if(path==='/.well-known/rer-link/callback'&&request.method==='POST'){
      // Base reads these same bytes, and refuses them as too large past its limit.
      const body=await linkCallbackBody(request)
      request=new Request(request,{body}) as typeof request
      if(body.byteLength<=linkInputLimit)try{
        const input=JSON.parse(new TextDecoder().decode(body)) as {interface?:string}
        const pending=await env.DB.prepare('SELECT approved_by FROM rer_dependency_pending WHERE interface=?').bind(input.interface??'oidc-provider@1').first<{approved_by:string}>()
        if(pending&&pending.approved_by!=='setup')actor=pending.approved_by
      }catch{}
    }
    const db=env.DB
    env = {...env, DB: auditedDatabase(db,actor,path.startsWith('/auth/') ? 'authentication.change' : path.startsWith('/app/search') ? 'settings.search' : 'workspace.change',principal)}
    const auth = await authResponse(request, env)
    if (auth) return auth
    const search = await searchResponse(request, env)
    if (search) return search
    const pane = await paneResponse(request, env, principal)
    if (pane) {
      if(isApi)await recordApi(db,principal,request,pane.status)
      return searchMetadata(request, pane, env)
    }
    const website = await publicResponse(request, env)
    if (website) return website
    const place = await placeResponse(request, env) ?? await stripeResponse(request, env)
    if (place) return place
    const moved = await oldAddressResponse(request, runtimeBindings(env))
    if (moved) return moved
    const home = await bareAddressResponse(request, runtimeBindings(env))
    if (home) return home
    // The installed variant: the Lobby at / until a website is live, and the public claim state it reads.
    // Local dev serves the saved origin's data at its own port (RER_DEV_ORIGIN).
    const state = await setupStateResponse(request, runtimeBindings(env))
    if (state) return state
    const lobby = await lobbyResponse(request, runtimeBindings(env), identity)
    if (lobby) return documentPermissions(lobby)
    // Pane's documents are handled above. Hono owns health and the final 404;
    // an empty Start route tree otherwise answers unknown documents with 200.
    return rejectedResponse(request, await api.fetch(request, env, execution))
  },
} satisfies ExportedHandler<Bindings>, { content: Reflect.get(firstRun, 'content'), apply: applyFirstRun }), { seed: seedDemo })
