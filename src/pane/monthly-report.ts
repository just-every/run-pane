import { operatorAuth, type Bindings } from '../auth.server'
import { operatorMail } from '../mail.server.mjs'
import { accessibilityFindings } from './accessibility'
import { responseWindow } from './followups'
import { formGoalCompletions } from './goal-data'
import type { Site } from './model'
import { addMonths, localAt } from './schedule-time'
import { searchChecks } from './search-checks'
import { escape } from './ui/kit'
import { visitsByPage, type DayRange, type TrafficCount } from './visit-data'

type Delivery = 'sending' | 'accepted' | 'suppressed' | 'unavailable' | 'failed' | 'uncertain'
type ReportSnapshot = {
  month: string
  visits: number
  topPages: TrafficCount[]
  enquiriesBySource: TrafficCount[]
  bookingsBySource: TrafficCount[]
  formGoalCompletions: number | null
  unansweredEnquiries: number
  openSiteProblems: number | null
  searchClicks: null
}
export type MonthlyReport = ReportSnapshot & { delivery: Delivery }
export const monthlyReportPath = '/app/sites#monthly-report'

export async function latestMonthlyReport(db: D1Database): Promise<MonthlyReport | undefined> {
  const row = await db.prepare('SELECT snapshot,delivery FROM pane_monthly_reports ORDER BY month DESC LIMIT 1')
    .first<{ snapshot: string; delivery: Delivery }>()
  if (row) return { ...JSON.parse(row.snapshot) as ReportSnapshot, delivery: row.delivery }
}

async function snapshot(db: D1Database, site: Site | null, days: DayRange): Promise<ReportSnapshot> {
  const start = days.from + 'T00:00:00.000Z', end = days.until + 'T00:00:00.000Z'
  const countsBySource = (date: 'created_at' | 'booked_at') => db.prepare(`
    SELECT COALESCE(source,'Unknown') AS label,COUNT(*) AS count FROM pane_messages
    WHERE ${date}>=? AND ${date}<? AND status!='spam' GROUP BY label ORDER BY count DESC,label
  `).bind(start, end).all<TrafficCount>()
  const [pages, enquiries, bookings, unanswered, completions] = await Promise.all([
    visitsByPage(db, days),
    countsBySource('created_at'),
    countsBySource('booked_at'),
    db.prepare("SELECT COUNT(*) AS count FROM pane_messages WHERE created_at>=? AND created_at<? AND status='new'")
      .bind(start, end).first<number>('count'),
    formGoalCompletions(db, site?.goals, days),
  ])
  // Search checks already include missing image descriptions.
  const openSiteProblems = site ? searchChecks(site).reduce((total, page) => total + page.warnings.length, 0)
    + accessibilityFindings(site).filter(finding => !finding.image).length : null
  return {
    month: days.from.slice(0, 7),
    visits: pages.reduce((total, page) => total + page.count, 0),
    topPages: pages.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path)).slice(0, 5)
      .map(({ path, count }) => ({ label: path, count })),
    enquiriesBySource: enquiries.results,
    bookingsBySource: bookings.results,
    formGoalCompletions: completions,
    unansweredEnquiries: unanswered ?? 0,
    openSiteProblems,
    searchClicks: null,
  }
}

export const reportMonth = (month: string) => new Intl.DateTimeFormat('en-US', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(month + '-01T00:00:00Z'))

/** The same labels and values are shown in the workspace and sent by mail. */
export function reportMetrics(report: ReportSnapshot): [string, string][] {
  const format = (count: number) => count.toLocaleString('en-US')
  const breakdown = (rows: TrafficCount[], empty: string) =>
    rows.length ? rows.map(row => `${row.label} (${format(row.count)})`).join(', ') : empty
  return [
    ['Visits', format(report.visits)],
    ['Top pages', breakdown(report.topPages, 'No visits recorded')],
    ['Enquiries by source', breakdown(report.enquiriesBySource, 'No enquiries received')],
    ['Bookings by source', breakdown(report.bookingsBySource, 'None recorded') + '. Includes dated Pane inbox bookings. External bookings and older bookings without dates are unavailable.'],
    ['Completions for current form goals', report.formGoalCompletions === null ? 'Unavailable (no published form goals)' : format(report.formGoalCompletions)],
    ['Unanswered enquiries', format(report.unansweredEnquiries)],
    ['Search clicks', 'Unavailable (Search Console integration is unavailable)'],
    ['Open site problems', report.openSiteProblems === null ? 'Unavailable (no live site)'
      : `${format(report.openSiteProblems)} from live site checks. External monitoring unavailable.`],
  ]
}

async function deliver(env: Bindings, report: ReportSnapshot): Promise<Delivery> {
  const sender = operatorMail(env)
  if (!sender || !env.MAIL_FROM?.trim() || env.MAIL_PROVIDER === 'none') return 'unavailable'
  const subject = `Monthly owner report · ${reportMonth(report.month)}`
  const href = new URL(monthlyReportPath, env.AUTH_ORIGIN).href
  const metrics = reportMetrics(report)
  const text = [subject, 'Reporting period uses UTC dates.', ...metrics.map(([label, value]) => `${label}: ${value}`), '', `Open the report: ${href}`].join('\n')
  const html = `<h1>${escape(subject)}</h1><p>Reporting period uses UTC dates.</p><dl>${metrics.map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('')}</dl><p><a href="${escape(href)}">Open the report</a></p>`
  // Resolve the native owner after claiming the snapshot, including after a handover.
  const owner = await operatorAuth(env).accounts.owner()
  if (!owner) return 'unavailable'
  try {
    const result = await sender.send({ deliveryId: `pane-monthly-report:${owner.id}:${report.month}`, from: env.MAIL_FROM, to: [owner.email], subject, text, html, headers: {} })
    if (result.status === 'accepted') return 'accepted'
    if (result.status === 'development') return 'suppressed'
    if (result.status === 'uncertain') return 'uncertain'
    return 'failed'
  } catch {
    return 'uncertain'
  }
}

/** Use the business zone for the weekday and UTC for the stored traffic buckets. */
export async function runMonthlyReport(env: Bindings, now: number) {
  const db = env.DB
  const live = await db.prepare('SELECT r.site FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first<string>('site')
  const site = live ? JSON.parse(live) as Site : null
  const date = localAt(now, responseWindow(site).zone).slice(0, 10)
  const until = date.slice(0, 7) + '-01'
  const first = new Date(until).getUTCDay()
  const businessDay = first === 6 ? '03' : first === 0 ? '02' : '01'
  if (date.slice(8) !== businessDay || now < Date.parse(until)) return

  const days = { from: addMonths(until, -1), until }
  const month = days.from.slice(0, 7)
  if (await db.prepare('SELECT 1 FROM pane_monthly_reports WHERE month=?').bind(month).first()) return
  const report = await snapshot(db, site, days)
  const claim = await db.prepare(`INSERT INTO pane_monthly_reports(month,snapshot,delivery)
    SELECT ?,?,'sending' WHERE EXISTS(SELECT 1 FROM oa_operators WHERE role='owner' AND status='active')
    ON CONFLICT(month) DO NOTHING`)
    .bind(month, JSON.stringify(report)).run()
  if (!claim.meta.changes) return
  // As with enquiry acknowledgments, an ambiguous send is never replayed.
  const delivery = await deliver(env, report)
  await db.prepare("UPDATE pane_monthly_reports SET delivery=? WHERE month=? AND delivery='sending'").bind(delivery, month).run()
}
