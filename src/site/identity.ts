// The run site's identity: the installed edition's, with the site's own tokens
// (public/site/theme.css) and floor art for Base's /run, /contract and not-found pages.
import type { EditionIdentity } from '../base/identity'
import { identity } from '../identity'

export const siteIdentity: EditionIdentity = {
  ...identity,
  tagline: 'Your website, finally yours. Build your business site block by block, bring your pages and old links with you, and keep every inquiry in one inbox.',
  theme: '/site/theme.css',
  band: '/site/band.svg',
}
