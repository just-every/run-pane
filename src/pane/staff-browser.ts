/** A browser that signed in to this Pane belongs to the company, so its visits and test
 * messages are not customers'. Only signing in sets this cookie. Its name is read, never
 * its value checked, so the published site still opens while the database is away. */
export function staffBrowser(request: Request) {
  return /(?:^|;\s*)(?:__Host-operator_session|operator_session_local_\d+)=/.test(request.headers.get('Cookie') ?? '')
}
