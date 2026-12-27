import {isProtected} from './access'
import type {Site} from './model'
import {pageId} from './pages'
import {changedParts,withParts} from './plan-parts'
import {checkPublicationScope,editable,ordinary,publicForm,publicGallery,PublishingError} from './publisher-content'

/** Why the run at its time would refuse a plan although nobody changed its own pages: the website around them changed, and now the plan
 * reaches into what only the owner publishes. It is the check of that run, with the permissions the plan was made with and never those of
 * whoever reads. problem names only what the plan names itself, and cure what the owner can still do. Undefined when it can go public. */
export function outOfScope(planned:Site,before:Site,live:Site,scopes:string[],follows?:string|null):{problem:string;cure:string}|undefined{
 const changed=changedParts(planned,before),site=withParts(planned,live,changed)
 // A later day of a series meets the website as the day before it leaves it.
 const from=follows?withParts(before,live,changed):live
 if(!site||!from)return
 try{checkPublicationScope(site,from,scopes);return}catch(error){if(!(error instanceof PublishingError))throw error}
 const problems:string[]=[],cures:string[]=[],say=(problem:string,cure:string)=>{problems.push(problem);if(!cures.includes(cure))cures.push(cure)}
 const themselves='or publish the agreed words themselves when the day comes.'
 if(isProtected(site))say('The whole website is closed to visitors now.','The owner can open it again in Pane under Sites, in Access settings, and publish that.')
 const gallery=publicGallery(from)
 for(const page of isProtected(site)?[]:site.pages.filter(page=>changed.includes('page:'+pageId(page)))){
  const was=from.pages.find(old=>pageId(old)===pageId(page)),form=page.formId!==was?.formId&&site.forms?.find(form=>form.id===page.formId)
  if(!editable(site,page)){
   say(`“${page.title}” is behind a password or a sign-in now.`,'The owner can open it again in Pane under Sites, in Access settings, and publish that. If it is to stay closed, they change its words there themselves.')
   continue
  }
  if(form&&!ordinary(form))say(`The form that “${page.title}” is to show has a part now that only the owner manages, such as a file, a consent or another page after sending.`,
   'The owner can take that part out again in Pane under Sites, in Form settings, and publish that, '+themselves)
  else if(form&&!publicForm(site,form.id))say(`The form that “${page.title}” is to show also stands on a page now that visitors cannot open.`,'The owner can take the form off that page again in Pane under Pages and publish that, '+themselves)
  if(JSON.stringify(page.sections)!==JSON.stringify(was?.sections)&&page.sections?.some(section=>section.blocks.some(block=>block.gallery?.items.some(item=>!gallery.has(item.asset)))))
   say(`“${page.title}” is to show a picture that is in no public gallery any more.`,'The owner can put the picture back in a gallery on a public page in Pane under Pages and publish that, '+themselves)
 }
 if(!isProtected(site)&&changed.includes('site:goals')&&site.goals?.some(goal=>goal.page&&!site.pages.some(page=>page.slug===goal.page&&editable(site,page))))
  say('A goal in it counts on a page that visitors cannot open now.','The owner can open that page again in Pane under Sites, in Access settings, or under Pages, and publish that.')
 if(!problems.length)say('The website changed since, and now this would change something that only the owner publishes.','The owner can take that change back in Pane and publish that, '+themselves)
 return {problem:problems.join(' '),cure:cures.join(' ')}
}
