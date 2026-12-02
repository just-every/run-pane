export { PaneLive } from './pane/outage'
// Local-only Worker entry. vite.config.ts loads it only for `vite dev`; the
// deployed main stays src/server.ts, and `rer build` refuses any output that
// contains the dev layer. It adds dev sign-in, personas and the Dev title and name suffix.
import worker from './server'
import { managedInstallation, withDevIdentity } from './modules/operator-auth/dev/index.mjs'
import { devGate } from './modules/operator-auth/index.mjs'
import { localContactAdmission } from './pane/form-protection'
import { authConfig, runtimeBindings, type Bindings } from './auth.server'
import { devPersonas } from './dev-personas'
import { withDevAi } from './modules/ai/dev/index.mjs'
import { fontDocumentResponse } from './base/font-response'
import { fontLinks } from './base/font-head'

const development = withDevAi<Bindings, typeof worker>(worker, { bindings: runtimeBindings })
const dev = withDevIdentity<Bindings, typeof worker>(development, { bindings: runtimeBindings, config: authConfig, personas: devPersonas })

// The dev layer answers its one-click sign-in and its hand-off page itself; they get the look
// (/fonts/fonts.css) that auth.server.ts gives the deployed sign-in pages, once.
const look = fontLinks.find(link => link.rel === 'stylesheet')!.href
type DevBindings = Bindings & { PANE_LOCAL_CONTACT?: string }

export default {
  ...dev,
  async fetch(request, env, execution) {
    const url = new URL(request.url)
    const { AUTH_ORIGIN: origin } = runtimeBindings(env)
    const localContact = env.PANE_LOCAL_CONTACT === 'true' && env.MAIL_PROVIDER === 'development' &&
      !env.TURNSTILE_SITE_KEY && !env.TURNSTILE_SECRET && !managedInstallation({ ...env }) &&
      url.origin === origin && (url.pathname === '/site' || url.pathname.startsWith('/site/'))
    const gate = localContact ? devGate({ key: env.RER_DEV_KEY, origin, local: env.AUTH_LOCAL === 'true' }) : null
    const bindings = await gate?.admits(request) ? { ...env, [localContactAdmission]: true } : env
    const response = await dev.fetch!(request, bindings, execution)
    if (!['/signin', '/__dev/key'].includes(url.pathname) || (await response.clone().text()).includes(look)) return response
    return (await fontDocumentResponse(response))!
  },
} satisfies ExportedHandler<DevBindings>
