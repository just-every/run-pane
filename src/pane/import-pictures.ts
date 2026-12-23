import { isProtected } from './access'
import { prepare } from './content'
import { normalizeImage } from './images'
import { importedFiles, isPdf, pdfId, pictureId } from './imported-files'
import { latestContent } from './posts'
import { blogPostPath } from './post-links'
import { pagePath } from './pages'
import { oldAddressMap, oldAddressTarget } from './redirects'
import type { Page, Site } from './model'

const budget=1750000,closedPage='a page that visitors cannot open'
type Place={from:string;places:string[];here:boolean}

function filesOf(site:Site){
 const pictures=new Map<string,Place&{alt:string}>(),pdfs=new Map<string,Place>()
 const add=<T extends Place>(rows:Map<string,T>,row:T,place:string)=>{const known=rows.get(row.from)??row;if(!known.places.includes(place))known.places.push(place);rows.set(row.from,known)}
 const pdf=(from:string,place:string)=>add(pdfs,{from,places:[],here:!!site.libraryFiles?.some(file=>file.id===pdfId(from))},place)
 const read=(page:Page,place:string)=>{
  const found=importedFiles(page)
  for(const {from,alt} of found.pictures)add(pictures,{from,alt,places:[],here:!!site.media?.some(item=>item.id===pictureId(from))},place)
  for(const from of found.pdfs)pdf(from,place)
 }
 // A page the owner closed or hid keeps its gaps to fill, but its name and words stay out of the list.
 for(const page of site.pages)if(!page.deleted)read(page,page.hidden||isProtected(site,page)?closedPage:pagePath(site,page.slug))
 for(const post of [...(site.blogPosts??[]),...(site.posts??[]).filter(post=>!post.deleted)])read(post.content,site.blogs?.some(blog=>blog.id===post.blog)?blogPostPath(site,post):post.content.title)
 for(const row of site.redirects??[])if(isPdf(row.to))pdf(row.to,row.from)
 // Files travel and rest as base64, which takes four characters for three bytes.
 return {pictures:[...pictures.values()],pdfs:[...pdfs.values()],roomBytes:Math.max(0,Math.floor((budget-JSON.stringify(site).length)*3/4))}
}
async function draftSite(db:D1Database){
 const current=await latestContent(db)
 if(!current)throw Error('Import the old website first.')
 return current
}
/** Every picture and PDF that imported pages, posts and old addresses name. */
export async function oldFiles(db:D1Database){
 const {pictures,...rest}=filesOf((await draftSite(db)).site)
 return {pictures:pictures.map(row=>row.places.every(place=>place===closedPage)?{...row,alt:''}:row),...rest}
}

const fileName=(from:string)=>{let name=new URL(from).pathname.split('/').at(-1)!;try{name=decodeURIComponent(name)}catch{/* Keep it as it was written. */}return name.replace(/\+/g,' ').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,110)||'file'}

/** Fill places the import left open. Only an address oldFiles names is accepted, and
 * the result is a private draft. The same address again replaces its file. */
export async function placeOldFiles(db:D1Database,actor:string,input:Record<string,unknown>){
 const current=await draftSite(db),site=structuredClone(current.site),known=filesOf(site)
 const {pictures=[],pdfs=[]}=input as {pictures?:Record<string,unknown>[];pdfs?:Record<string,unknown>[]}
 if(!Array.isArray(pictures)||!Array.isArray(pdfs)||!pictures.length&&!pdfs.length)throw Error('Send pictures or pdfs, each a list of files with the from address the old files list names.')
 const wanted=(rows:Place[],value:Record<string,unknown>,place:string)=>{
  const row=rows.find(row=>row.from===value?.from)
  if(!row)throw Error(`${place}: nothing imported here names ${String(value?.from).slice(0,200)}. Read the old files list and send its from address unchanged.`)
  return row.from
 }
 for(const [index,picture] of pictures.entries()){
  const place=`pictures[${index}]`,address=wanted(known.pictures,picture,place),{from:_,alt,...image}=picture
  const words=known.pictures.find(row=>row.from===address)!.alt.trim()||(typeof alt==='string'?alt.trim():''),id=pictureId(address)
  let checked;try{checked=normalizeImage({...image,...(words?{alt:words.slice(0,500),decorative:false}:{decorative:true})})}catch(error){throw Error(place+' '+fileName(address)+': '+(error instanceof Error?error.message:'not readable.'))}
  site.media=[...(site.media??[]).filter(item=>item.id!==id),{id,name:fileName(address),folder:'Old website',image:checked}]
 }
 for(const [index,pdf] of pdfs.entries()){
  const place=`pdfs[${index}]`,address=wanted(known.pdfs,pdf,place),id=pdfId(address),to='/site/files/'+id
  let size=0;try{size=atob(String(pdf.data)).length}catch{throw Error(place+': data is the PDF file in base64.')}
  site.libraryFiles=[...(site.libraryFiles??[]).filter(file=>file.id!==id),{id,name:fileName(address),folder:'Old website',type:'application/pdf',size,data:String(pdf.data)}]
  // Its old address, and shorter ones that led to it, now lead here.
  const url=new URL(address),reached=oldAddressTarget(oldAddressMap(site.redirects),url)
  site.redirects=(site.redirects??[]).map(row=>row.to===address?{...row,to}:row)
  if(!reached?.exact)site.redirects.push({from:url.pathname,to,status:301})
 }
 const over=JSON.stringify(site).length-budget
 if(over>0)throw Error(`These files need ${Math.ceil(over*3/4)} bytes more than this site has room for. One site holds 1.75 MB with its text. Nothing was saved. Send smaller pictures, or tell the owner which ones stay behind.`)
 const draft=await prepare(db,actor,site,current.id),left=filesOf(draft.site)
 return {id:draft.id,placed:pictures.length+pdfs.length,left:[...left.pictures,...left.pdfs].filter(row=>!row.here).length,roomBytes:left.roomBytes}
}
