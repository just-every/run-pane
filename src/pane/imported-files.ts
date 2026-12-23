import { parseFragment, type DefaultTreeAdapterMap } from 'parse5'
import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { isOldAddress } from './redirects'
import { escape } from './ui/kit'
import type { Page, Site } from './model'

// An imported page keeps the address of each picture where it stood. A library
// file whose id comes from that address fills the place, so the words and their
// markup never change and a picture can come days after the page.
type Node=DefaultTreeAdapterMap['node']
export const isPdf=(url:string)=>/^https?:\/\/[^?#]+\.pdf(?:[?#]|$)/i.test(url)
export const pictureId=(from:string)=>'old-'+sha256(from).slice(0,40)
export const pdfId=(from:string)=>sha256('pdf:'+from).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/,'$1-$2-$3-$4-$5')

export function importedFiles(page:Page):{pictures:{from:string;alt:string}[];pdfs:string[]}{
 const pictures:{from:string;alt:string}[]=[],pdfs:string[]=[]
 const walk=(node:Node)=>{
  if('attrs' in node){
   const value=(name:string)=>node.attrs.find(attribute=>attribute.name===name)?.value??''
   if(node.tagName==='img'&&value('src'))pictures.push({from:value('src'),alt:value('alt')})
   if(node.tagName==='a'&&isPdf(value('href')))pdfs.push(value('href'))
  }
  if('childNodes' in node)node.childNodes.forEach(walk)
 }
 if(page.importedHtml)walk(parseFragment(page.importedHtml))
 return {pictures,pdfs}
}
export const showsImported=(page:Page,id:string)=>importedFiles(page).pictures.some(({from})=>pictureId(from)===id)
export const importedPicture=(site:Site,page:Page,id:string)=>showsImported(page,id)?site.media?.find(item=>item.id===id)?.image:undefined

/** The picture that came for this place, or nothing while it is still a gap. */
export const pictureMarkup=(site:Site,address?:(id:string,width:number)=>string)=>(from:string,alt:string):string|undefined=>{
 const id=pictureId(from),image=site.media?.find(item=>item.id===id)?.image
 if(!image)return undefined
 const largest=image.renditions?.at(-1)??image,source=(file:{src:string},width:number)=>escape(address?address(id,width):file.src)
 return `<img src="${source(image,0)}"${image.renditions?.length?` srcset="${image.renditions.map(item=>source(item,item.width)+' '+item.width+'w').join(', ')}" sizes="(max-width: 700px) 100vw, 700px"`:''} width="${largest.width}" height="${largest.height}" loading="lazy" decoding="async" data-old-picture alt="${escape(alt.trim()||(image.decorative?'':image.alt??''))}">`
}
/** Where a link to an old PDF leads now. */
export const pdfLink=(site:Site,href:string):string=>{
 if(!isPdf(href))return href
 const id=pdfId(href);return site.libraryFiles?.some(file=>file.id===id)?'/site/files/'+id:href
}
/** Library PDFs an imported page links to. */
export const linkedPdfs=(page:Page)=>importedFiles(page).pdfs.map(pdfId)
/** Library PDFs an address of the earlier website leads to. */
export const redirectedPdfs=(site:Site)=>(site.redirects??[]).filter(row=>isOldAddress(row.from)).flatMap(row=>/^\/site\/files\/([a-f0-9-]{36})$/.exec(row.to)?.[1]??[])
