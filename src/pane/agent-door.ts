import branding from '../branding.json'
import { authConfig, operatorAuth, runtimeBindings, type Bindings } from '../auth.server'
import { CORE_CAPABILITIES, createAgentDoor, operatorAuthPeople, type Trust } from '../modules/agent-door/index.ts'
import { createBusinessSettings } from '../modules/business-settings/index.ts'
import type { BusinessManifest } from '../modules/business-settings/types.ts'
import { paneAgentTools } from './agent-tools'

function trust(env: Bindings): Trust | null {
  const { RER_OWNER_CLAIM_ISSUER: issuer, RER_OWNER_CLAIM_INSTALLATION_ID: installationId,
    RER_OWNER_CLAIM_PUBLIC_KEYS: keys, AUTH_ORIGIN: appOrigin } = env
  if (!issuer || !installationId || !keys) return null
  return { issuer, installationId, appOrigin, publicKeys: JSON.parse(keys) as Trust['publicKeys'] }
}

const businessManifest: BusinessManifest = { settings: 1, values: ['display_name'] }
const settingsPaths = new Set(['/api/rer/business-settings', '/rer-business-logo', '/rer-business.css'])
const agentPaths = new Set(['/mcp', '/agents', '/api/rer/agent-policy', '/api/rer/agent-decisions',
  '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'])

export async function agentResponse(request: Request, original: Bindings) {
  const path = new URL(request.url).pathname
  const settingsRoute = settingsPaths.has(path)
  if (!settingsRoute && !agentPaths.has(path) && !path.startsWith('/agents/api/')
    && !/^\/agents\/approvals\/[^/]+$/.test(path)) return null

  const env = runtimeBindings(original)
  const auth = operatorAuth(env)
  const business = createBusinessSettings({
    db: env.DB, trust: env.RER_BUSINESS_TRUST, business: businessManifest, team: auth.businessTeam,
  })
  if (settingsRoute) return business.handle(request)
  const people = operatorAuthPeople({
    db: env.DB, allowList: authConfig(env).allowList,
    async session(request) {
      const session = await auth.getSession(request)
      return session?.operator.role === 'owner' ? session : null
    },
  })
  const { sponsor } = people
  people.sponsor = async claims => {
    const person = await sponsor(claims)
    if (person?.role !== 'owner') return null
    const paired = await env.DB.prepare("SELECT json_extract(document,'$.email') AS email FROM bs_settings WHERE singleton=1").first<{ email: string }>()
    return person.email === paired?.email ? person : null
  }
  return createAgentDoor({
    db: env.DB, origin: env.AUTH_ORIGIN, trust: trust(env), people,
    seed: 'pane', name: branding.name, specialist: 'Website steward',
    capabilities: [...CORE_CAPABILITIES], tools: paneAgentTools,
    erasure: { secret: env.SESSION_SECRET, async fenced(_name, _args, { person }) {
      return !!await env.DB.prepare('SELECT 1 FROM pane_anonymized_people WHERE id=?').bind(person.id).first()
    } },
  }).handle(request)
}
