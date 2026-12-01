import { reportMetrics, reportMonth, type MonthlyReport } from '../monthly-report'
import { escape } from './kit'

const deliveryNotes: Record<MonthlyReport['delivery'], string> = {
  accepted: 'The mail provider accepted this report.',
  suppressed: 'Email is suppressed in development and demo mode.',
  unavailable: 'Email delivery is unavailable for this installation.',
  sending: 'Email acceptance has not been recorded.',
  failed: 'The mail provider did not accept this report.',
  uncertain: 'Email acceptance could not be confirmed.',
}

export function monthlyReportView(report?: MonthlyReport) {
  const content = report
    ? `<h3>${escape(reportMonth(report.month))}</h3><p class="help">Reporting period uses UTC dates.</p><dl>${reportMetrics(report).map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('')}</dl><p class="help">${deliveryNotes[report.delivery]}</p>`
    : '<p>The first report will appear on the first business day of the month.</p>'
  return `<section class="card" id="monthly-report" aria-labelledby="monthly-report-title"><h2 id="monthly-report-title">Monthly owner report</h2>${content}</section>`
}
