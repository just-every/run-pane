import { Buffer } from 'node:buffer'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { consentSchema } from './marketing-consent'
import type { SiteForm } from './forms'
import type { Page, Site } from './model'
import { activePages, pageId, pagePath } from './pages'
import { goalsOnPage } from './goals'
import { asksForEmail } from './reply-sentence'
import { visitDimensions, type VisitDimensions } from './visit-dimensions'

export type Placement = { revisionId: string; pageId: string; path: string }
type Tags = Pick<VisitDimensions, 'campaign' | 'source' | 'medium' | 'campaignSource'>
type Referral = { entry: Placement; tags: Tags }
export type Render = {
  page: Placement
  entry?: Placement
  tags: Tags | null
  formId?: string
  consent?: string
  /** The exact sentence shown beside the send button. */
  agreed?: string
  formGoals: string[]
  clickGoals: string[]
  goalsByRevision?: true
}

// Only live responses issue these proofs. Identical renders share them. They
// contain neither a visitor/receipt identifier nor a URL, address or user agent.
function mac(secret: string, purpose: string, data: string) {
  return createHmac('sha256', secret).update('pane-render-v1\0' + purpose + '\0' + data).digest('base64url')
}
function sign(secret: string, purpose: string, value: Render | Referral) {
  const data = Buffer.from(JSON.stringify(value)).toString('base64url')
  return data + '.' + mac(secret, purpose, data)
}
const proofLimit = 16384
function verify<T>(secret: string, purpose: string, value: unknown): T | undefined {
  if (typeof value !== 'string' || value.length > proofLimit) return
  const parts = /^([\w-]+)\.([\w-]{43})$/.exec(value)
  if (!parts || !timingSafeEqual(Buffer.from(parts[2]), Buffer.from(mac(secret, purpose, parts[1])))) return
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString()) as T
}

export function readRender(secret: string, value: unknown, slug: string) {
  const render = verify<Render>(secret, 'view', value)
  return render?.page.path === slug ? render : undefined
}

const tagged = (url: URL) => ['utm_campaign', 'utm_source', 'utm_medium'].some(key => url.searchParams.has(key))
function landingTags(request: Request, site: Site, url: URL): Tags {
  const params = url.searchParams
  const {campaign, source, medium, campaignSource} = visitDimensions(request, {
    campaign: params.get('utm_campaign'), campaignTagged: params.has('utm_campaign'),
    utm_source: params.get('utm_source'), utm_medium: params.get('utm_medium'),
    referrerHost: request.headers.get('Referer') ?? '',
  }, site.analyticsCampaigns)
  return {campaign, source, medium, campaignSource}
}

export function liveRender(secret: string, request: Request, revisionId: string, site: Site, page: Page, form: SiteForm | undefined, quiet: boolean, retry?: Render) {
  const url = new URL(request.url)
  const placement = {revisionId, pageId: pageId(page), path: page.slug}
  const formId = form?.id ?? (page.kind === 'contact' || page.slug === 'contact' ? 'native:contact' : undefined)
  const referral = !quiet && formId && !tagged(url)
    ? verify<Referral>(secret, 'to:' + pageId(page), url.searchParams.get('pane-from')) : undefined
  const tags = quiet ? null : retry?.tags ?? referral?.tags ?? landingTags(request, site, url)
  const goals = tags ? goalsOnPage(site.goals, page.slug) : []
  const render: Render = {
    page: placement, tags, entry: tags ? retry?.entry ?? referral?.entry : undefined,
    formId, consent: form && consentSchema(form), agreed: asksForEmail(site, page) ? page.replySentence : undefined,
    formGoals: goals.filter(goal => goal.type === 'form').map(goal => goal.id),
    clickGoals: goals.filter(goal => goal.type !== 'form').map(goal => goal.id),
  }
  // A proof larger than the verifier accepts would lose the entire visit.
  // Its signed immutable revision and path also identify the exact goal set.
  let proof = sign(secret, 'view', render)
  if (proof.length > proofLimit) {
    proof = sign(secret, 'view', {...render, formGoals: [], clickGoals: [], goalsByRevision: true})
  }
  // Carry just one hop to an actual form, also for a visitor who came from a
  // search or another website without a tag. Leave explicitly tagged links,
  // fragments, other sites, and unrelated destinations alone.
  function links(response: Response) {
    if (!tags || (!tagged(url) && page.kind !== 'service' && page.layout !== 'service' && ['Direct', 'Unknown'].includes(tags.source))) return response
    const destinations = new Map(activePages(site)
      .filter(target => target !== page && (target.formId || target.kind === 'contact' || target.slug === 'contact'))
      .map(target => [pagePath(site, target.slug), pageId(target)]))
    return new HTMLRewriter().on('a[href]', {element(element) {
      const href = element.getAttribute('href')
      if (!href || href.startsWith('#')) return
      let link: URL
      try { link = new URL(href, url) } catch { return }
      const target = destinations.get(link.pathname)
      if (!target || link.origin !== url.origin || tagged(link) || link.searchParams.has('pane-from')) return
      link.searchParams.set('pane-from', sign(secret, 'to:' + target, {entry: placement, tags}))
      element.setAttribute('href', link.pathname + link.search + link.hash)
    }}).transform(response)
  }
  return {proof, links}
}
