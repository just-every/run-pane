// Only a published page carries this script. Frames never inherit the workspace origin.
const bookingConsent = new EventTarget()
for (const block of document.querySelectorAll('[data-embed]')) {
 const origin = new URL(block.dataset.url).origin, key = 'pane:embed-consent:' + origin
 const status = block.querySelector('[data-embed-status]'), slot = block.querySelector('[data-embed-frame]')
 const allow = block.querySelector('[data-embed-allow]'), deny = block.querySelector('[data-embed-deny]')
 const booking = block.hasAttribute('data-booking')
 const privateSignal = block.dataset.gpc === '1' || navigator.globalPrivacyControl === true
 const blocked = privateSignal || booking && navigator.doNotTrack === '1'
 const blockedMessage = booking ? 'Privacy settings keep external content off.' : 'Global Privacy Control keeps external content off.'
 const remember = choice => { try { localStorage.setItem(key, choice) } catch {} }
 const activate = () => {
  if (blocked || slot.firstChild) return
  const frame = document.createElement('iframe')
  frame.title = block.dataset.title
  frame.setAttribute('sandbox', booking ? 'allow-scripts allow-same-origin allow-forms' : 'allow-scripts')
  frame.referrerPolicy = 'no-referrer'
  frame.setAttribute('allowfullscreen', '')
  const url = new URL(block.dataset.url)
  if (booking) {
   url.searchParams.set('embed_domain', location.host)
   url.searchParams.set('embed_type', 'Inline')
   url.searchParams.set('utm_content', block.dataset.bookingPage)
   if (block.dataset.campaign) url.searchParams.set('utm_campaign', block.dataset.campaign)
  }
  frame.src = url.href
  slot.append(frame)
  allow.disabled = true
  status.textContent = 'External content from ' + origin + ' is enabled. You can turn it off below.'
 }
 const applyConsent = choice => {
  if (choice === 'allow') {
   activate()
   return
  }
  slot.replaceChildren()
  allow.disabled = blocked
  status.textContent = blocked ? blockedMessage : 'External content is off. No provider is loaded.'
 }
 const setConsent = choice => {
  remember(choice)
  if (booking) bookingConsent.dispatchEvent(new CustomEvent(key, {detail: choice}))
  else applyConsent(choice)
 }
 allow.disabled = blocked
 if (booking) {
  bookingConsent.addEventListener(key, event => applyConsent(event.detail))
  window.addEventListener('storage', event => {
   if (event.storageArea === localStorage && (event.key === key || event.key === null)) applyConsent(localStorage.getItem(key))
  })
 }
 allow.addEventListener('click', () => { if (!blocked) setConsent('allow') })
 deny.addEventListener('click', () => setConsent('deny'))
 if (blocked) status.textContent = blockedMessage
 else { try { if (localStorage.getItem(key) === 'allow') activate() } catch {} }
}
