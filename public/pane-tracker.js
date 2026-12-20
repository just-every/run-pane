// Cookie-free aggregates: unknown tag text is discarded before sending. Nothing
// is stored on the device; a goal is attributed to the page view it happens on.
if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) {
 // Some browsers expose the preference to scripts without sending a header.
 for (const field of document.querySelectorAll('form[data-form] input[name="attribution"]')) field.value = 'opt-out'
 for (const link of document.querySelectorAll('a[href*="pane-from="]')) {
  const url = new URL(link.href)
  if (url.origin === location.origin) { url.searchParams.delete('pane-from'); link.href = url.href }
 }
} else {
 const script = document.currentScript, path = script.dataset.page
 const approved = JSON.parse(script.dataset.campaigns)
 const sources = JSON.parse(script.dataset.sources), mediums = JSON.parse(script.dataset.mediums)
 const goals = JSON.parse(script.dataset.goals ?? '[]')
 const params = new URL(location.href).searchParams
 const label = value => {
  if (!value || value.length > 80) return ''
  const key = value.normalize('NFC').toLowerCase()
  return approved.find(item => item.toLowerCase() === key) ?? ''
 }
 const campaign = label(params.get('utm_campaign'))
 const source = params.get('utm_source') ?? '', medium = (params.get('utm_medium') ?? '').toLowerCase()
 const utm_source = label(source) || (Object.hasOwn(sources, source.toLowerCase()) ? sources[source.toLowerCase()] : '')
 const utm_medium = medium ? (Object.hasOwn(mediums, medium) ? mediums[medium] : 'other') : ''
 let referrerHost = ''
 if (document.referrer) { try { referrerHost = new URL(document.referrer).hostname } catch {} }
 const attribution = {referrerHost,campaign,campaignTagged:params.has('utm_campaign'),utm_source,utm_medium}
 const headers = {'Content-Type':'application/json'}
 if (script.dataset.render) headers['X-Pane-Render'] = script.dataset.render
 const send = (url, body) => fetch(url, {method:'POST',credentials:'omit',keepalive:true,headers,body:JSON.stringify(body)}).catch(()=>{})
 const raise = goal => window.dispatchEvent(new CustomEvent('pane:goal', {detail:{name:goal.name,value:1}}))
 send('/site/visit', {path,...attribution})
 // A submitted contact form carries this view's attribution; the server counts the stored message.
 document.addEventListener('submit', event => {
  if (event.defaultPrevented) return
  const field = event.target.elements?.attribution
  if (field) { field.value = JSON.stringify(attribution); goals.filter(goal => goal.type === 'form').forEach(raise) }
 })
 document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]')
  if (!link) return
  let url
  try { url = new URL(link.href, location.href) } catch { return }
  const web = url.protocol === 'http:' || url.protocol === 'https:'
  for (const goal of goals) {
   const hit = goal.type === 'phone' ? url.protocol === 'tel:' : goal.type === 'email' ? url.protocol === 'mailto:'
    : goal.type === 'outbound' && web && url.hostname !== location.hostname && (!goal.target || url.hostname === goal.target || url.hostname.endsWith('.' + goal.target))
   if (hit) { send('/site/visit/goal', {goal:goal.id,path,...attribution}); raise(goal) }
  }
 })
}
