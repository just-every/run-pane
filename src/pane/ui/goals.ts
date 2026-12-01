import { goalTypeName } from '../goals'
import type { GoalReport, GoalRow } from '../goal-data'
import { escape, form, hidden, key, when } from './kit'
import { contactWinnerPage, trialContactPage } from '../contact-trials'
import type { Dashboard } from '../model'

const percent = (rate: number | null) => rate === null ? 'No visits yet' : `${(rate * 100).toLocaleString('en-US', {maximumFractionDigits: 1})}%`
const number = (value: number) => value.toLocaleString('en-US')

function breakdown(title: string, rows: GoalRow[], name: (label: string) => string): string {
 const shown = rows.filter(row => row.conversions > 0)
 return `<details><summary>${title}</summary>${shown.length ? `<dl class="goal-rows">${shown.map(row => `<div><dt>${escape(name(row.label))}</dt><dd>${number(row.conversions)} of ${number(row.visits)} · ${percent(row.visits ? row.conversions / row.visits : null)}</dd></div>`).join('')}</dl>` : '<p class="help">No conversions recorded yet.</p>'}</details>`
}

/** Conversions and rate per goal, with a landing-visit to conversion funnel. */
export function goalsView(goals: GoalReport[], title: (slug: string) => string): string {
 const body = goals.length ? goals.map(goal => {
  const width = goal.visits ? Math.max(goal.conversions / goal.visits * 100, goal.conversions ? 2 : 0) : 0
  return `<article class="goal" aria-label="${escape(goal.name)}"><h3>${escape(goal.name)}</h3><p class="help">${goalTypeName(goal.type)}${goal.page ? ` on ${escape(title(goal.page))}` : ' on any page'}</p><h4>Funnel</h4><ol class="funnel"><li><span>Visits${goal.page ? ` to ${escape(title(goal.page))}` : ''}</span><strong>${number(goal.visits)}</strong><i style="width:100%"></i></li><li><span>${escape(goal.name)}</span><strong>${number(goal.conversions)}</strong><i style="width:${width}%"></i></li></ol><p class="goal-rate">Conversion rate <strong>${percent(goal.rate)}</strong></p>${breakdown('By page', goal.byPage, title)}${breakdown('By channel', goal.bySource, label => label || 'Not provided')}${breakdown('By campaign', goal.byCampaign, label => label || 'No campaign tag')}</article>`
 }).join('') : '<div class="empty"><strong>No conversion goals yet</strong><p>Add goals under Site name and description in the editor, then publish.</p></div>'
 return `<section class="card visits-card" id="goals" aria-labelledby="goals-title"><h2 id="goals-title">Conversion goals</h2><p class="help">Completed goals as a share of the visits to the same page, channel or campaign. A goal counts for the page view it happens on. Counts only, with no visitor identifiers or message text.</p>${body}</section>`
}


const points = (value: number) => (value * 100).toLocaleString('en-US',{maximumFractionDigits:1,signDisplay:'exceptZero'})
const trialLabels = {running:'Running',expired:'Expired',stopped:'Stopped','revision changed':'Ended when the published revision changed'}

export function contactTrialsView(data: Dashboard): string {
 const trials = data.contactTrials ?? []
 const owner = data.role === 'owner', {live,draft} = data
 const contact = live && trialContactPage(live.site)
 if (!trials.length && !owner) return ''
 const setup = owner && live && contact && !trials.some(trial => trial.status === 'running') ?
  `<form method="post" action="/app/contact-trials/approve" class="edit-form">${key()}${hidden('revision',live.id)}
   <p>Control headline <strong>${escape(contact.title)}</strong></p>
   <label>Challenger headline<input name="challenger" maxlength="120" required></label>
   <label>Hypothesis<input name="hypothesis" maxlength="300" required></label>
   <label>Traffic to challenger (%)<input type="number" name="share" min="1" max="99" value="50" required></label>
   <label>Duration (days)<input type="number" name="days" min="1" max="30" value="7" required></label>
   <p class="help">Approval starts the trial immediately. Changing or unpublishing the live revision ends the trial.</p>
   <button type="submit" class="primary">Approve and start trial</button>
  </form>` : ''
 const reports = trials.map(trial => {
  const stop = owner && trial.status === 'running' ? form('/app/contact-trials/stop',hidden('id',trial.id),'Stop trial','secondary') : ''
  const canChoose = owner && draft && live && trial.status !== 'running' && contactWinnerPage(draft.site,live.site,{page_id:trial.pageId,control:trial.variants[0].headline,challenger:trial.variants[1].headline})
  const variants = trial.variants.map(variant => `<div><dt>${variant.arm} · ${escape(variant.headline)} · ${variant.share}% of traffic</dt><dd>${number(variant.enquiries)} enquiries from ${number(variant.views)} views · ${percent(variant.rate)}</dd></div>`).join('')
  const choices = canChoose ? `<p class="help">Choose a headline to review and approve in the page editor.</p><div class="actions">${trial.variants.map(variant => form('/app/contact-trials/winner',hidden('id',trial.id)+hidden('base',draft.id)+hidden('arm',variant.arm),`Use headline ${variant.arm} in draft`,'secondary')).join('')}</div>` : ''
  const confidence = trial.confidence ? `<p>The 95% confidence interval for B minus A is ${points(trial.confidence.low)} to ${points(trial.confidence.high)} percentage points.</p>` : '<p>Confidence interval available once both headlines have views.</p>'
  const recommendation = trial.status === 'expired' ? trial.recommendation ? `<p>Headline ${trial.recommendation} is recommended.</p>` : '<p>No clear winner.</p>' : trial.status === 'running' ? '<p>Recommendations are available after the scheduled end.</p>' : '<p>This trial ended early. The results describe the traffic observed so far.</p>'
  return `<article class="goal"><h3>${trialLabels[trial.status]}</h3><p>${escape(trial.hypothesis)}</p><p class="help">Scheduled end ${when(new Date(trial.endsAt),'short',data.timeZone,data.locale)}</p><dl class="goal-rows">${variants}</dl>${confidence}${recommendation}${stop}${choices}</article>`
 }).join('')
 return `<section class="card visits-card" id="contact-trials" aria-labelledby="contact-trials-title"><h2 id="contact-trials-title">Contact headline A/B tests</h2><p class="help">Each eligible Contact form view is assigned independently. The enquiry rate counts submissions that reach your inbox as a share of those views. Queued enquiries count when they reach the inbox.</p>${setup || (!contact && !reports ? '<p>Publish an unrestricted Contact page to run a trial.</p>' : '')}${reports}</section>`
}
