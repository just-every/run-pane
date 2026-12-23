// The run-site homepage: five example businesses, one stage of owning a website
// per section. Every function, field and result it shows is in Pane today.
import metadata from '../../../package.json'
import { closing, footer } from './closing'
import { directory } from './directory'
import { editor } from './editor'
import { email } from './email'
import { facts } from './facts'
import { hero } from './hero'
import { inquiries } from './inquiries'
import { launch } from './launch'
import { movein } from './movein'
import { needs } from './needs'
import { interlude, owning } from './owning'
import { results } from './results'
import { visits } from './visits'

const source = metadata.repository

/** The Copy button on the start line; the command stays selectable without script. */
export const landingScript = "document.addEventListener('click',async e=>{const b=e.target.closest('.pn-copy');if(!b)return;try{await navigator.clipboard.writeText(b.dataset.copy);b.textContent='Copied';setTimeout(()=>{b.textContent='Copy'},1600)}catch{}})"

/** Body of the homepage. Load /site/theme.css, /site/site.css and /site/sections.css. */
export function landingHtml(): string {
  return `<div class="pn-page">${hero(source)}<main>${directory()}${facts()}${editor()}${movein()}${email()}${launch()}${inquiries()}${visits()}${results()}${interlude()}${owning()}${needs()}${closing()}</main>${footer(source)}</div>`
}
