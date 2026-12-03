import {businessWeekdays,supportedCurrencies} from '../locale'
import {guidedServiceLimit,templates,templateCategories} from '../templates'
import type {Dashboard} from '../model'
import {escape,key} from './kit'
import {timeZoneOptions} from './schedule-settings'

function guidedQuestionnaire(answers: Record<string, unknown>, error: string): string {
 const value = (name: string) => typeof answers[name] === 'string' ? answers[name] : ''
 const field = (name: string, label: string, attributes: string) =>
  `<label>${label}<input name="${name}" value="${escape(value(name))}" ${attributes}></label>`
 const service = (index: number) => {
  const prefix = `service.${index}`
  return `<fieldset><legend>Service ${index + 1}</legend>
   ${field(prefix + '.name', 'Service name', 'maxlength="120"' + (index === 0 ? ' required' : ''))}
   ${field(prefix + '.description', 'Service description (optional)', 'maxlength="500"')}
   ${field(prefix + '.price', 'Price (optional)', 'type="number" min="0" max="1000000" step="0.01"')}
  </fieldset>`
 }
 const zone = value('timeZone')
 const moreServices = Array.from({length: guidedServiceLimit - 1}, (_, offset) => {
  const index = offset + 1
  return {index, filled: ['name', 'description', 'price'].some(field => value(`service.${index}.${field}`))}
 })
 return `<section class="card" id="guided-draft" aria-labelledby="guided-draft-title">
  <h2 id="guided-draft-title">Draft a site from your business facts</h2>
  <p>Get a home page, opening hours and a page for each service. Edit your copy and replace the photo placeholders in the visual canvas. The owner publishes after review.</p>
  ${error ? `<p class="notice" role="alert">${escape(error)}</p>` : ''}
  <form class="edit-form" method="post" action="/app/templates/guided">${key()}
   ${field('name', 'Business name', 'maxlength="120" required autocomplete="organization"')}
   ${field('description', 'Business description (optional)', 'maxlength="500"')}
   ${field('area', 'Service area (optional)', 'maxlength="200"')}
   <label>Price currency<select name="currency">${supportedCurrencies.map(currency => `<option${currency === value('currency') ? ' selected' : ''}>${currency}</option>`).join('')}</select></label>
   ${service(0)}
   <details${moreServices.some(service => service.filled) ? ' open' : ''}>
    <summary>Add more services (up to ${guidedServiceLimit} total)</summary>
    ${moreServices.map(({index, filled}) => `<details${filled ? ' open' : ''}><summary>Service ${index + 1}</summary>${service(index)}</details>`).join('')}
   </details>
   <fieldset><legend>Weekly opening hours</legend>
    <label>Business time zone<select name="timeZone" required><option value="">Choose a time zone</option>${timeZoneOptions(String(zone))}</select></label>
    <p class="help" id="guided-hours-help">Enter one time range per day in 24-hour time, such as 09:00-17:00, or enter Closed.</p>
    ${businessWeekdays.map((day, index) => field(`hours.${index}`, day, 'required maxlength="11" aria-describedby="guided-hours-help"')).join('')}
   </fieldset>
   <label><input type="checkbox" name="confirm" value="yes" required> I confirm these facts are ready to use in the draft.</label>
   <div class="form-actions"><button class="primary" type="submit">Create private draft</button></div>
  </form>
 </section>`
}

export function templateCatalog(data:Dashboard, answers: Record<string, unknown> = {}, error = ''):string {
 const started=Boolean(data.draft||data.live)
 return `<div class="screen-head"><div><h1>Choose a starting template</h1><p>40 editable starting points for your business. Replace the sample content, preview, then publish when you are ready.</p></div></div>${started?'<p class="notice">Your site already has content. Site starters are available when creating a new site.</p>':guidedQuestionnaire(answers,error)}<nav class="template-categories" aria-label="Template categories">${templateCategories.map(category=>`<a href="#category-${category.id}">${escape(category.name)}</a>`).join('')}</nav>${templateCategories.map(category=>`<section id="category-${category.id}" aria-labelledby="title-${category.id}" data-template-category="${category.id}"><h2 id="title-${category.id}">${escape(category.name)}</h2><div class="template-grid">${templates.filter(template=>template.category===category.id).map(template=>`<article class="card template-card" data-template-id="${template.id}"><div class="template-sample template-sample-${template.variant}" aria-hidden="true"><span></span><div><i></i><i></i><i></i></div><b></b></div><h3>${escape(template.name)}</h3><p>Home · ${escape(template.offering)} · Visit and contact</p><details><summary>Start with ${escape(template.name)}</summary><p>This creates three unpublished pages. Every section, text block and destination is editable in the visual canvas.</p><form method="post" action="/app/templates/start">${key()}<input type="hidden" name="template" value="${template.id}"><label>Your business name<input name="name" required maxlength="120" autocomplete="organization"${started?' disabled':''}></label><button type="submit" class="secondary"${started?' disabled':''}>Create draft site</button></form></details></article>`).join('')}</div></section>`).join('')}`
}
