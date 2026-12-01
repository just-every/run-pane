export const calendlyOrigin = 'https://calendly.com'

export function normalizeBookingLink(value) {
 const error = 'Enter a public Calendly link, such as https://calendly.com/your-business/consultation.'
 if (typeof value !== 'string' || value.length > 4000) throw Error(error)
 let url
 try { url = new URL(value.trim()) } catch { throw Error(error) }
 if (url.origin !== calendlyOrigin || url.username || url.password ||
     !/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+){0,2}\/?$/i.test(url.pathname)) throw Error(error)
 return url.origin + url.pathname
}
