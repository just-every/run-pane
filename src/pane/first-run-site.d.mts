import type { Site } from './model'

export type FirstRunRanges = string | string[] | null
export interface FirstRunLink { label?: string; url?: string; page?: string }
export interface FirstRunContent {
  name?: string; about?: string; timeZone?: string; locale?: string; currency?: string
  email?: string; phone?: string; address?: string; website?: string; bookingUrl?: string
  links?: FirstRunLink[]
  draft?: boolean
  /** The company goes to its customers, so its contact form asks for a phone number and an address. */
  visits?: boolean
  offers?: { name: string; minutes?: number; price?: number; description?: string; url?: string }[]
  hours?: Partial<Record<'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat', FirstRunRanges>>
}
export interface FirstRunLocaleConfig {
  supportedLocales: readonly string[]
  supportedCurrencies: readonly string[]
  defaultLocale: string
  defaultCurrency: string
  /** The address this website opens at, when it is known. */
  origin?: string
}
export function safeHttpUrl(value: unknown): string | undefined
export function buildFirstSite(content: FirstRunContent, config: FirstRunLocaleConfig): Site
