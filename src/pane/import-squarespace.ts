import type { InventoryItem } from './import-report'
import type { OldAddresses } from './import-old-addresses'

/** Squarespace writes its export in WordPress's format. Its picture host and markup tell the two apart. */
export const fromSquarespace=(xml:string)=>!/<generator>\s*https?:\/\/(?:www\.)?wordpress\./i.test(xml)&&/https?:\/\/(?:images\.squarespace-cdn|static1\.squarespace)\.com\/|\bclass="[^"]*\bsqs-(?:layout|block|html-content)\b/.test(xml)

/** The lists a Squarespace blog has at its own address, `front`: a category or tag by its name, and the feed. */
export function blogAddresses(addresses:OldAddresses,front:string,blog:string,posts:{categories:string[];tags:string[]}[]){
 if(!front)return
 addresses.addOwn(front,blog)
 addresses.addOwn(front+'?format=rss',blog+'/feed.xml')
 for(const kind of ['category','tag'] as const)for(const name of new Set(posts.flatMap(post=>kind==='category'?post.categories:post.tags))){
  const words=encodeURIComponent(name.normalize('NFC'))
  // Squarespace writes a space as a plus sign. People also share the other spelling.
  for(const written of new Set([words.replaceAll('%20','+'),words]))addresses.addOwn(front+'/'+kind+'/'+written,blog+'/'+kind+'/'+words)
 }
}

/** Nobody can count what a file does not mention, so the report says so in words. */
export const notInTheExport=(origin:string|undefined):InventoryItem=>({id:'not-in-the-export',kind:'unsupported',title:'What Squarespace leaves out of its export',
 reason:'This file does not mention these, so the report cannot count them: forms and the messages they received, calendar events, any blog but the chosen one, drafts, products, accordion, video and other special blocks, the menu, the footer, search descriptions, URL mappings and mailing lists. Compare every page and '+(origin??'the old site')+'/sitemap.xml with this report before the old site closes. docs/MOVE-FROM-SQUARESPACE.md says how to bring each of them.'})
