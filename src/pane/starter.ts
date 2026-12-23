import { revision } from './content'
import type { Revision, Site } from './model'
import { onlyPostWork } from './publisher-content'

/** The draft setup saved from the company's details, while nothing was ever published.
 * Null once a person changed its pages: that is their work, and no agent takes it over. */
export async function setupDraft(db:D1Database,draft:Revision):Promise<Revision|null>{
 const row=await db.prepare("SELECT * FROM pane_revisions WHERE actor='installer' ORDER BY created_at,id LIMIT 1").first()
 if(!row)return null
 const setup=revision(row)
 if(draft.via!=='agent'&&!onlyPostWork(draft.site,setup.site))return null
 // Writers may have saved posts since. They stay in the draft.
 return {...setup,site:{...setup.site,...(draft.site.posts?{posts:draft.site.posts}:{})}}
}

/** The first website brings its own pages. It keeps what setup knew besides them:
 * name, language, currency, time zone and writers' posts. */
export function firstWebsite(setup:Site,first:Site):Site{
 const {pages:_,navigation:__,forms:___,...kept}=setup
 return {...kept,...first}
}
