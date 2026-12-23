// What a delegated agent may do about counting visits: conversion goals on public pages, campaign names and the
// connection to the company's own Vane. Google Analytics and goals on private pages stay with the owner.
import { parse } from 'tldts'
import { normalizeAnalytics, type Analytics } from './analytics'
import type { Goal } from './goals'
import type { Site } from './model'
import { onlyFields, PublishingError, written } from './publishing-errors'
import { normalizeCampaigns } from './visit-dimensions'

export const measures = (scopes: readonly string[]) => scopes.includes('site:measure')
/** The parts of a supplied site that say what it counts. */
export const measurementFields = ['goals', 'campaigns', 'analytics'] as const
export type Measured = Pick<Site, 'goals' | 'analytics'> & { campaigns?: unknown }
export const namesMeasurement = (input: Measured) => measurementFields.some(field => input[field] !== undefined)
/** Whether a goal counts only where an agent can work. `open` says whether a page is public and editable. */
type Open = (slug: string) => boolean
const reachable = (open: Open) => (goal: { page?: string }) => !goal.page || open(goal.page)

export function measurementCopy(site: Site, open: Open) {
 return {goals: (site.goals ?? []).filter(reachable(open)).map(({id: _, ...goal}) => goal), campaigns: site.analyticsCampaigns ?? [], analytics: {vane: site.analytics?.vane ?? null}}
}

// A Vane address runs its script on every public page. An agent may name one only under the company's
// own registered domain, which nobody outside the company can serve. Any other address is the owner's step.
const domain = (address: string) => parse(new URL(address).hostname, {allowPrivateDomains: true}).domain
const ownAddress = (vane: string, website: string) => domain(vane) !== null && domain(vane) === domain(website)

function connect(value: unknown, saved: Analytics | undefined, website: string): Analytics | undefined {
 onlyFields(value, ['vane'], 'analytics')
 const {vane: given} = value as { vane?: unknown }
 if (given === undefined) return saved
 const vane = given === null ? undefined : written(() => normalizeAnalytics({vane: given}), 'analytics.vane: ')?.vane
 if (vane && vane.origin !== saved?.vane?.origin && !ownAddress(vane.origin, website))
  throw new PublishingError(`analytics.vane: ${vane.origin} is not under the same domain as this website (${new URL(website).hostname}). Its script would run on every public page, so the owner enters any other address in Pane under Site name and description.`, 403)
 const {vane: _, ...kept} = saved ?? {}
 return vane || kept.ga4 ? {...kept, ...(vane ? {vane} : {})} : undefined
}

/** The supplied goals, campaign names and Vane connection over the saved ones. A part left out stays as it is. */
export function applyMeasurement(base: Site | null, input: Measured, open: Open, website: string): Pick<Site, 'goals' | 'analytics' | 'analyticsCampaigns'> {
 const result: Pick<Site, 'goals' | 'analytics' | 'analyticsCampaigns'> = {}
 if (input.goals !== undefined) {
  if (!Array.isArray(input.goals)) throw new PublishingError('site.goals must be a list, such as [{name, type, page?, target?}]. An empty list removes your goals.', 400)
  for (const [index, goal] of input.goals.entries()) {
   onlyFields(goal, ['name', 'type', 'page', 'target'], `goals[${index}]`)
   if (!reachable(open)(goal)) throw new PublishingError(`goals[${index}]: choose an existing public page for page, or leave it out to count on every page.`, 400)
  }
  result.goals = [...(base?.goals ?? []).filter(goal => !reachable(open)(goal)), ...input.goals]
 }
 // Several agents of a company write links, so each adds its names and none can drop another's.
 const {campaigns} = input
 if (campaigns !== undefined) {
  if (!Array.isArray(campaigns)) throw new PublishingError('site.campaigns must be a list of campaign names, such as ["spring-sale"].', 400)
  result.analyticsCampaigns = written(() => normalizeCampaigns([...(base?.analyticsCampaigns ?? []), ...campaigns]), 'site.campaigns: ')
 }
 if (input.analytics !== undefined) result.analytics = connect(input.analytics, base?.analytics, website)
 return result
}

/** The part of the measurement that no delegated change may touch, for comparing two versions. */
export function fixedMeasurement({goals, analytics, analyticsCampaigns}: Site, scopes: readonly string[], open: Open): { goals?: Goal[]; analytics?: Analytics; analyticsCampaigns?: string[] } {
 if (!measures(scopes)) return {goals, analytics, analyticsCampaigns}
 const kept = (goals ?? []).filter(goal => !reachable(open)(goal))
 return {goals: kept.length ? kept : undefined, analytics: analytics?.ga4 ? {ga4: analytics.ga4} : undefined}
}

/** An earlier version may name a Vane address the company has since given up, so restoring never brings one back. */
export const revivesVane = (target: Site, live: Site) => !!target.analytics?.vane && JSON.stringify(target.analytics.vane) !== JSON.stringify(live.analytics?.vane)
