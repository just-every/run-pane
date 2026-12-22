// What the people of Tamarack Hearth & Chimney can check from outside, the same
// way before and after a change to the importer.
import {old,pages,posts,pictures,redirects} from './move-in-company.mjs'

const live=page=>page.status==='publish'&&!page.password
const path=page=>page.front?'/':'/'+(page.parent?page.parent+'/':'')+page.slug+'/'
/** Every address in use on the old site, and words that prove the right page answered. */
export const addresses=[
 ...pages.filter(live).map(page=>({kind:'page',from:path(page),says:page.title==='Home'?'Certified sweeps for Duluth':page.title})),
 {kind:'page',from:'/services/chimney-sweep',says:'Chimney sweep'},{kind:'page',from:'/?page_id=140',says:'Contact us'},
 ...posts.filter(post=>post.status==='publish').map(post=>({kind:'post',from:post.path,says:post.title})),
 {kind:'post',from:'/?p='+posts[10].postId,says:posts[10].title},
 {kind:'list',from:'/category/tips/',says:'Tips for your stove'},{kind:'list',from:'/tag/wood-stoves/',says:'wood stoves'},{kind:'list',from:'/author/rosa/',says:'Rosa Quispe'},{kind:'list',from:posts[51].path.slice(0,9),says:posts[51].title},
 {kind:'feed',from:'/feed/',says:'<rss'},{kind:'feed',from:'/sitemap_index.xml',says:'<urlset'},{kind:'feed',from:'/wp-sitemap.xml',says:'<urlset'},
 // A row that leads to another website is the owner's to add. Here its address answers 404.
 ...redirects.filter(row=>row[7]==='active'&&!row[2]&&row[3]<400&&row[6]!=='Jody'&&!row[1].startsWith('https:')).map(row=>({kind:'redirect',from:row[0],says:{'/contact-us/':'Contact us','/services/chimney-sweep/':'Chimney sweep','/chimney-cleaning/':'Chimney sweep','/services/stove-installation/#pellet':'Stoves and inserts','/services/prices/':'Prices for property managers'}[row[1]]??'uploads'})),
 ...pictures.map(file=>({kind:'file',from:file.url.slice(old.length),says:'uploads'})),
]
const plain=html=>html.replace(/&amp;/g,'&').replace(/&#39;|&#x27;/g,"'").replace(/&quot;/g,'"')
export async function checkAddresses(visit){
 const result={},misses=[]
 for(const address of addresses){
  const found=await visit(address.from),tally=result[address.kind]??={right:0,wrong:0}
  const right=found.end===address.says||(address.says==='uploads'?found.end.includes('uploads')&&found.status<400:found.status===200&&plain(found.html).includes(address.says))
  tally[right?'right':'wrong']++
  if(!right)misses.push(address.from+' → '+found.status+' '+found.end)
 }
 return {result,misses}
}
/** What search engines show for each page, worked out from the plug-in's own fields. */
const expand=(value,title)=>value.replaceAll('%%title%%',title).replaceAll('%%sitename%%','Tamarack Hearth & Chimney').replaceAll('%%sep%%','-').replaceAll('%%page%%','').replace(/%%\w+%%/g,'').replace(/\s+/g,' ').trim()
export async function checkSearch(visit){
 const rows=[...pages.filter(page=>live(page)&&page.body).map(page=>({from:path(page),title:page.title,seoTitle:page.seoTitle,seoDescription:page.seoDescription})),...posts.filter(post=>post.status==='publish').map(post=>({from:post.path,title:post.title,seoTitle:post.seo[0],seoDescription:post.seo[1]}))]
 const tally={titles:0,titlesKept:0,descriptions:0,descriptionsKept:0},misses=[]
 for(const row of rows){
  const {html}=await visit(row.from),title=plain(html.match(/<title>([^<]*)/)?.[1]??''),description=plain(html.match(/<meta name="description" content="([^"]*)/)?.[1]??'')
  if(row.seoTitle){tally.titles++;if(title===expand(row.seoTitle,row.title))tally.titlesKept++;else misses.push(row.from+' title: '+title)}
  if(row.seoDescription){tally.descriptions++;if(description===row.seoDescription)tally.descriptionsKept++;else misses.push(row.from+' description: '+description)}
 }
 return {tally,misses}
}
/** Words that must never be public, and markup nobody should see. */
export async function checkLeaks(visit){
 const leaks=[]
 for(const from of ['/site/crew-handbook','/crew-handbook/','/site/property-managers-2032','/property-managers-2032/','/site/blog/pay-rise-letter','/site/holiday-hours-2032']){const {html,status}=await visit(from);if(/4471|\$131|\$34 an hour|check with Ingrid/.test(html))leaks.push(from+' '+status+' shows private text')}
 for(const page of [...pages.filter(live).map(path),...posts.filter(post=>post.status==='publish').map(post=>post.path)]){const {html}=await visit(page);const text=html.match(/<div class="public-content">[\s\S]*?<\/main>/)?.[0]??'';if(/\[\/?(?:season_banner|crew_hours|contact-form-7|caption|gallery)/.test(text))leaks.push(page+' shows shortcode text')}
 return leaks
}
