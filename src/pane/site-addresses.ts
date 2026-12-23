import {collectionItemPath} from './collection-page'
import {libraryFilePrefix,publicLibraryFiles} from './library-files'
import type {Page,Site} from './model'
import {activePages,pagePath} from './pages'
import {blogPostPath} from './post-links'
import {when} from './ui/kit'

const newest=(site:Site)=>[...site.blogPosts??[]].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))
const inTag=/<[^>]*>/g
/** The list and the posts of each blog as pages, so a draft can be read before it is public. */
export function blogPages(site:Site):Page[]{
 const zone=site.automations?.timeZone??'America/New_York',locale=site.locale?.locale??'en-US',taken=new Set(activePages(site).map(page=>page.slug))
 const date=(at:string)=>when(at,'date',zone,locale).replace(inTag,'')
 return (site.blogs??[]).flatMap((blog):Page[]=>{
  const posts=newest(site).filter(post=>post.blog===blog.id)
  return [{id:'blog-'+blog.id,slug:blog.prefix,title:blog.title,hidden:true,body:posts.length?'':'No published posts yet.',links:posts.map(post=>({label:`${post.content.title} · ${date(post.publishedAt)} · ${post.byline}`,url:blogPostPath(site,post)}))},
   ...posts.map(post=>({...post.content,id:'blog-post-'+post.id,slug:blog.prefix+'/'+post.content.slug,hidden:true}))]
 }).filter(page=>!taken.has(page.slug))
}
/** Whether this version of the website answers at one of its own addresses. */
export function siteAnswers(site:Site,path:string):boolean{
 if(path==='/site/search'||activePages(site).some(page=>pagePath(site,page.slug)===path)||site.redirects?.some(row=>row.from===path))return true
 if(path.startsWith(libraryFilePrefix))return publicLibraryFiles(site).some(file=>libraryFilePrefix+file.id===path)
 if(site.blogPosts?.some(post=>blogPostPath(site,post)===path))return true
 if(site.collections?.some(collection=>path==='/site/'+collection.prefix||collection.items.some(item=>collectionItemPath(collection,item)===path)))return true
 return !!site.blogs?.some(blog=>path==='/site/'+blog.prefix||path.startsWith('/site/'+blog.prefix+'/')&&/^(?:(?:feed|rss)\.xml|(?:category|tag|author|archive)\/.+)$/.test(path.slice(blog.prefix.length+7)))
}
