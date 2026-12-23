import { keepAccess, withoutAccess } from './access'
import type { Site } from './model'

/** What the company chose for this website and no export of another service carries. */
const settings=['styles','locale','automations','responseDays','inquiryNotice'] as const

/** An import brings pages and posts. The website's own gate, colours, language, currency, time zone, planned announcements,
 * reply window and mail to the owner stay as they are, unless the source names its own. */
export function keepOwn(before:Site,imported:Site):Site{
 const kept=Object.fromEntries(settings.filter(key=>imported[key]===undefined&&before[key]!==undefined).map(key=>[key,before[key]]))
 return {...keepAccess(before,imported),...kept}
}
/** The stored draft without what it kept, to compare it with its source. */
export function withoutOwn(site:Site,source?:Site|null):Site{
 const kept=settings.filter(key=>source?.[key]===undefined)
 return Object.fromEntries(Object.entries(withoutAccess(site)).filter(([key])=>!kept.some(name=>name===key))) as Site
}
