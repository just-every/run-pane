// Cookie-free aggregates: unknown tag text is discarded before sending. Nothing
// is stored on the device; a goal is attributed to the page view it happens on.
if (navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl) {
 const script = document.currentScript, path = script.dataset.page
 const approved = JSON.parse(script.dataset.campaigns)
 const sources = JSON.parse(script.dataset.sources), mediums = JSON.parse(script.dataset.mediums)
 const goals = JSON.parse(script.dataset.goals ?? '[]')
 const params = new URL(location.href).searchParams
 const label = value => approved.find(item => item.toLowerCase() === (value ?? '').normalize('NFC').toLowerCase()) ?? ''
 const campaign = label(params.get('utm_campaign'))
 const source = params.get('utm_source') ?? '', medium = (params.get('utm_medium') ?? '').toLowerCase()
 const utm_source = label(source) || (Object.hasOwn(sources, source.toLowerCase()) ? sources[source.toLowerCase()] : '')
 const utm_medium = medium ? (Object.hasOwn(mediums, medium) ? mediums[medium] : 'other') : ''
 let referrerHost = ''
 if (document.referrer) { try { referrerHost = new URL(document.referrer).hostname } catch {} }
 const attribution = {referrerHost,campaign,campaignTagged:params.has('utm_campaign'),utm_source,utm_medium}
 const send = (url, body, credentials = 'omit') => fetch(url, {method:'POST',credentials,keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).catch(()=>{})
 const raise = goal => window.dispatchEvent(new CustomEvent('pane:goal', {detail:{name:goal.name,value:1}}))
 send('/site/visit', {path,...attribution})
 if (script.dataset.bookingGoal) {
  const bookings = [...document.querySelectorAll('[data-booking]')]
  for (const block of bookings) block.dataset.campaign = campaign
  const inviteeUri = /^https:\/\/api\.calendly\.com\/scheduled_events\/([a-f0-9-]{36})\/invitees\/[a-f0-9-]{36}$/i
  window.addEventListener('message', async event => {
   if (event.origin !== 'https://calendly.com' || event.data?.event !== 'calendly.event_scheduled') return
   const block = bookings.find(block => block.querySelector('iframe')?.contentWindow === event.source)
   if (!block || block.dataset.gpc === '1') return
   const frame = block.querySelector('iframe')
   const uri = event.data.payload?.invitee?.uri
   const match = typeof uri === 'string' && inviteeUri.exec(uri)
   if (!match || event.data.payload?.event?.uri !== 'https://api.calendly.com/scheduled_events/' + match[1]) return
   // Only the completion digest leaves this page, even for a group event with multiple invitees.
   const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uri.toLowerCase()))
   if (!frame.isConnected) return
   const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('')
   const response = await send(block.dataset.bookingPage + '?pane-booking', {block:block.dataset.booking,digest,...attribution}, 'same-origin')
   if (response?.status === 201) raise({name:script.dataset.bookingGoal})
  })
 }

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
