// Local schedule values deliberately have no UTC offset. Resolve them in the
// business time zone and require exactly one instant, including at DST changes.
const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(zone: string) {
 let value = formatters.get(zone)
 if (!value) { value = new Intl.DateTimeFormat('en-CA', {timeZone: zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}); formatters.set(zone,value) }
 return value
}
export function normalizeTimeZone(value: unknown): string {
 // DateTimeFormat also supports IANA aliases from existing published revisions.
 if (typeof value === 'string' && /^[a-z][a-z0-9_+/-]*$/i.test(value)) {
  try { return formatter(value).resolvedOptions().timeZone } catch { /* Invalid IANA identifier. */ }
 }
 throw Error('Choose an IANA time zone, such as America/Chicago or Australia/Brisbane.')
}
function parts(at: number, zone: string): Record<string, number> {
 return Object.fromEntries(formatter(zone).formatToParts(at).filter(part => part.type !== 'literal').map(part => [part.type,Number(part.value)]))
}
export function localAt(at: number, zone: string): string {
 const p = parts(at,zone), pad = (v:number) => String(v).padStart(2,'0')
 return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}
/** A moment as people in that zone say it, for mail and approvals. */
export const spokenTime = (at: number, zone = 'America/New_York') => new Date(at).toLocaleString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',timeZone:zone})
export function localInstant(value: unknown, zone: string): number {
 if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error('Schedule times need a local date and time, YYYY-MM-DDTHH:mm.')
 const [year,month,day,hour,minute] = value.split(/[-T:]/).map(Number)
 const naive = Date.UTC(year,month-1,day,hour,minute)
 if (year < 1000 || new Date(naive).toISOString().slice(0,16) !== value) throw Error(`Invalid local schedule date: ${value}.`)
 const offsets = new Set<number>()
 for (let delta=-36;delta<=36;delta+=6) {
  const at = naive + delta*3_600_000, p = parts(at,zone)
  offsets.add(Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-at)
 }
 const matches = [...offsets].map(offset => naive-offset).filter(at => localAt(at,zone) === value)
 if (matches.length !== 1) throw Error(`${value} is ${matches.length ? 'ambiguous because the clock repeats' : 'not a real local time because the clock advances'} in ${zone}. Choose a time outside the daylight-saving transition, such as 03:00.`)
 return matches[0]
}
/** Preserve the original day, clamping only the individual shorter month. */
export function addMonths(start: string, months: number): string {
 const [year,month,day] = start.slice(0,10).split('-').map(Number)
 const next = new Date(Date.UTC(year,month-1+months,1))
 const last = new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+1,0)).getUTCDate()
 return `${String(next.getUTCFullYear()).padStart(4,'0')}-${String(next.getUTCMonth()+1).padStart(2,'0')}-${String(Math.min(day,last)).padStart(2,'0')}${start.slice(10)}`
}
const dayOf = (local: string) => new Date(`${local.slice(0,10)}T00:00:00Z`)
/** Move a local date forward one calendar day, keeping the clock time. */
function nextLocalDay(local: string): string {
 const next = dayOf(local); next.setUTCDate(next.getUTCDate() + 1)
 return `${next.toISOString().slice(0,10)}${local.slice(10)}`
}
/**
 * Advance by whole business days (Monday to Friday) in a business zone, keeping
 * the local clock time: Friday 4 pm plus one day is Monday 4 pm. A clock time
 * the zone skips or repeats moves an hour later.
 */
export function addBusinessDays(at: number, days: number, zone: string): number {
 let local = localAt(at,zone)
 for (let added = 0; added < days;) {
  local = nextLocalDay(local)
  const weekday = dayOf(local).getUTCDay()
  if (weekday !== 0 && weekday !== 6) added++
 }
 for (let attempt = 0; attempt < 3; attempt++) {
  try { return localInstant(local,zone) } catch {
   const later = new Date(Date.UTC(+local.slice(0,4),+local.slice(5,7)-1,+local.slice(8,10),+local.slice(11,13)+1,+local.slice(14,16)))
   local = later.toISOString().slice(0,16)
  }
 }
 throw Error(`No business time found in ${zone} for ${local}.`)
}
