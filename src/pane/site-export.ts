import type { Bindings } from '../auth.server'
import { contentMarkup } from './blog-public'
import { commentList } from './comments'
import { revision } from './content'
import { businessMarkup } from './locale'
import { activePages, pageId, pagePath } from './pages'
import { blogPostPath } from './post-links'
import { localAt } from './schedule-time'
import { isProtected } from './access'
import type { Page, Site } from './model'
import { escape } from './ui/kit'

// XML 1.0 has no place for most control characters, and CDATA ends at its own mark.
const text=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
const cdata=(value:string)=>'<![CDATA['+text(value).replaceAll(']]>',']]]]><![CDATA[>')+']]>'
const tag=(name:string,value:string)=>`<${name}>${cdata(value)}</${name}>`
const stamp=(at:string)=>new Date(at).toISOString().slice(0,19).replace('T',' ')

/** The website that is live, with the owner's own drafts, as WordPress's export
 * format (WXR 1.2): pages, posts, comments and the address of every picture and
 * PDF. An importer fetches those files from here, so this site has to answer.
 * What is hidden or closed to visitors, or the owner has closed or put in the trash since,
 * leaves as private, so that no other website shows it. */
export function siteWxr(site:Site,newest:Site,comments:Awaited<ReturnType<typeof commentList>>,origin:string):string{
 const open=(site.access?.mode??'open')==='open'&&(newest.access?.mode??'open')==='open'
 const shown=(from:Site,page:Page)=>!page.deleted&&!page.hidden&&!isProtected(from,page)
 const publicPage=(page:Page)=>{const now=newest.pages.find(other=>pageId(other)===pageId(page));return open&&shown(site,page)&&(!now||shown(newest,now))}
 const publicPost=(id:string)=>open&&!newest.posts?.some(post=>post.id===id&&post.deleted)
 const zone=site.automations?.timeZone??'America/New_York',items:string[]=[],files=new Map<string,string>(),authors=new Map<string,string>()
 const numbers=new Map(comments.map((row,index)=>[row.id,String(index+1)]))
 const local=(at:string)=>localAt(Date.parse(at),zone).slice(0,16).replace('T',' ')+':00'
 let id=0
 const noteFiles=(html:string)=>{
  for(const [,src] of html.matchAll(/<img [^>]*?src="([^"]+)"/g))files.set(src,'')
  for(const [,href] of html.matchAll(/href="([^"]*\/site\/files\/[a-f0-9-]{36})"/g))files.set(href,site.libraryFiles?.find(file=>href.endsWith(file.id))?.name??'')
 }
 const item=(type:string,content:{slug:string;title:string},status:string,link:string,markup:string,more:string[])=>{
  // One picture, the best this site has, instead of a choice of sizes. Its address stands exactly as in the
  // attachment below, because WordPress finds the places of a picture by comparing the text.
  const html=markup.replace(/src="[^"]*" srcset="(?:[^"]*, )?([^", ]+) \d+w"(?: sizes="[^"]*")?/g,'src="$1"').replace(/(<img [^>]*?src=")([^"]+)/g,(_,start,src)=>start+src.replaceAll('&amp;','&'))
  noteFiles(html)
  items.push('<item>'+[tag('title',content.title),`<link>${escape(link)}</link>`,`<guid isPermaLink="false">${escape(link)}</guid>`,tag('content:encoded',html),`<wp:post_id>${++id}</wp:post_id>`,tag('wp:post_name',content.slug.split('/').at(-1)!),`<wp:status>${status}</wp:status>`,`<wp:post_type>${type}</wp:post_type>`,...more].join('')+'</item>')
 }
 const absolute=(path:string)=>new URL(path,origin).href
 for(const page of activePages(site))item('page',page,publicPage(page)?'publish':'private',absolute(pagePath(site,page.slug)),contentMarkup(site,page,pagePath(site,page.slug),origin)+businessMarkup(site,page),[])
 const post=(entry:{id:string;content:Page;categories?:string[];tags?:string[];byline?:string;authorSlug?:string;excerpt?:string},status:string,path:string,publishedAt?:string)=>{
  const login=entry.authorSlug??'';if(login)authors.set(login,entry.byline??login)
  item('post',entry.content,status,absolute(path),contentMarkup(site,entry.content,path,origin),[
   ...(login?[tag('dc:creator',login)]:[]),tag('excerpt:encoded',entry.excerpt??''),
   ...(publishedAt?[`<pubDate>${new Date(publishedAt).toUTCString()}</pubDate>`,`<wp:post_date>${local(publishedAt)}</wp:post_date>`,`<wp:post_date_gmt>${stamp(publishedAt)}</wp:post_date_gmt>`]:[]),
   ...(entry.categories??[]).map(name=>`<category domain="category" nicename="${escape(encodeURIComponent(name.toLowerCase().replace(/\s+/g,'-')))}">${cdata(name)}</category>`),
   ...(entry.tags??[]).map(name=>`<category domain="post_tag" nicename="${escape(encodeURIComponent(name.toLowerCase().replace(/\s+/g,'-')))}">${cdata(name)}</category>`),
   ...comments.filter(row=>row.post===entry.id).map(row=>'<wp:comment>'+[`<wp:comment_id>${numbers.get(row.id)}</wp:comment_id>`,tag('wp:comment_author',row.name),tag('wp:comment_author_email',row.email),tag('wp:comment_author_url',row.website),`<wp:comment_date>${local(row.created_at)}</wp:comment_date>`,`<wp:comment_date_gmt>${stamp(row.created_at)}</wp:comment_date_gmt>`,tag('wp:comment_content',row.body),`<wp:comment_approved>${row.state==='approved'?'1':row.state==='pending'?'0':'spam'}</wp:comment_approved>`,'<wp:comment_type>comment</wp:comment_type>',`<wp:comment_parent>${row.parent?numbers.get(row.parent)??'0':'0'}</wp:comment_parent>`].join('')+'</wp:comment>')])
 }
 for(const entry of site.blogPosts??[])post(entry,publicPost(entry.id)?'publish':'private',blogPostPath(site,entry),entry.publishedAt)
 const published=new Set((site.blogPosts??[]).map(entry=>entry.id))
 for(const entry of newest.posts??[])if(!entry.deleted&&!published.has(entry.id))post(entry,'draft','/site')
 for(const [address,name] of files)items.push('<item>'+[tag('title',name||'Picture '+(id+1)),`<link>${escape(address)}</link>`,`<wp:post_id>${++id}</wp:post_id>`,'<wp:status>inherit</wp:status>','<wp:post_type>attachment</wp:post_type>',`<wp:attachment_url>${escape(address)}</wp:attachment_url>`].join('')+'</item>')
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:wp="http://wordpress.org/export/1.2/"><channel>'+
  tag('title',site.name)+`<link>${escape(origin)}</link>`+tag('description',site.description)+'<wp:wxr_version>1.2</wp:wxr_version>'+`<wp:base_site_url>${escape(origin)}</wp:base_site_url><wp:base_blog_url>${escape(origin)}</wp:base_blog_url>`+
  [...authors].map(([login,name])=>'<wp:author>'+tag('wp:author_login',login)+tag('wp:author_display_name',name)+'</wp:author>').join('')+items.join('\n')+'</channel></rss>'
}

/** The public pages are the live revision; private drafts are the newest one's. */
export async function exportSite(env:Bindings):Promise<string>{
 const live=await env.DB.prepare('SELECT r.* FROM pane_revisions r JOIN pane_state s ON s.live=r.id WHERE s.id=1').first()
 if(!live)throw Error('Publish the website first. This file holds what visitors see, with your drafts.')
 const draft=await env.DB.prepare('SELECT * FROM pane_revisions ORDER BY created_at DESC,id DESC LIMIT 1').first()
 return siteWxr(revision(live).site,revision(draft!).site,await commentList(env.DB),env.AUTH_ORIGIN)
}
