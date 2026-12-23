import { activePages, pagePath } from './pages'
import type { Page, Site } from './model'

export type Replaces={note:string;pages:string[];changed:string[];posts:string[];pictures:number;pdfs:number;forms:string[];menu:boolean;redirects:number}
const words=(page:Page)=>JSON.stringify([page.title,page.body,page.importedHtml,page.sections,page.formId])
/** What stands here now and would be gone once the imported draft is published.
 * An import is always a whole site, so a second one takes later work away. */
export function replacedBy(now:Site,next:Site,note='This import is a whole site of its own. Publishing its draft takes the site that is here now away, with the things listed here. After a first move, bring late messages with submissions alone, write late posts with the posts tools, and change pages here.'):Replaces|undefined{
 const pages=(site:Site)=>new Map(activePages(site).map(page=>[pagePath(site,page.slug),page])),coming=pages(next),here=[...pages(now)]
 const posts=(site:Site)=>[...(site.blogPosts??[]),...(site.posts??[]).filter(post=>!post.deleted)],kept=new Set(posts(next).map(post=>post.id))
 const gone=<T extends {id:string}>(rows:T[]|undefined,left:T[]|undefined)=>(rows??[]).filter(row=>!left?.some(other=>other.id===row.id))
 const lost={pages:here.filter(([path])=>!coming.has(path)).map(([path])=>path),changed:here.filter(([path,page])=>coming.has(path)&&words(coming.get(path)!)!==words(page)).map(([path])=>path),
  posts:[...new Set([...gone(now.blogPosts,next.blogPosts),...posts(now).filter(post=>!kept.has(post.id))].map(post=>post.content.title))],pictures:gone(now.media,next.media).length,pdfs:gone(now.libraryFiles,next.libraryFiles).length,
  forms:gone(now.forms,next.forms).map(form=>form.name),menu:!!now.navigation&&JSON.stringify(now.navigation)!==JSON.stringify(next.navigation),
  redirects:(now.redirects??[]).filter(({from})=>!next.redirects?.some(row=>row.from===from)).length}
 if(!Object.values(lost).some(value=>Array.isArray(value)?value.length:value))return undefined
 return {note,...lost}
}
