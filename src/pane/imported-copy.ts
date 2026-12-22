import {parseFragment} from 'parse5'
import {htmlText} from './html-text'

type Word={text:string;start:number;end:number}
/** One heading, paragraph, list item or line. */
type Block={words:Word[];key:string}
const wordsIn=(text:string,at=0):Word[]=>[...text.matchAll(/\S+/g)].map(match=>({text:match[0],start:at+match.index,end:at+match.index+match[0].length}))
const block=(words:Word[]):Block=>({words,key:line(words).normalize('NFC')})
const line=(list:Word[])=>list.map(word=>word.text).join(' ')
const largestComparison=6000000
const tooMuch=()=>Error('This page came from an import. Change fewer words at a time so that its headings, lists and links stay in place.')

function blocksOf(reading:ReturnType<typeof htmlText>):Block[]{
 const found:Block[]=[];let from=0
 for(const edge of [...[...reading.breaks].sort((a,b)=>a-b),reading.text.length]){
  const words=wordsIn(reading.text.slice(from,Math.max(from,edge)),from);if(words.length)found.push(block(words))
  from=Math.max(from,edge)
 }
 return found
}
const paragraphsOf=(body:string)=>body.split(/\n\s*\n/).map(part=>block(wordsIn(part))).filter(part=>part.words.length)

/** The longest common course through two lists, by how alike their entries are. */
function course(rows:number,columns:number,alike:(row:number,column:number)=>number):[number,number][]{
 if(rows*columns>largestComparison)throw tooMuch()
 const width=columns+1,best=new Float32Array((rows+1)*width),score=new Float32Array(rows*columns)
 for(let a=rows-1;a>=0;a--)for(let b=columns-1;b>=0;b--){
  const same=score[a*columns+b]=alike(a,b)
  best[a*width+b]=Math.max(best[(a+1)*width+b],best[a*width+b+1],same?best[(a+1)*width+b+1]+same:0)
 }
 const pairs:[number,number][]=[]
 for(let a=0,b=0;a<rows&&b<columns;){
  const same=score[a*columns+b]
  if(same&&best[a*width+b]===Math.fround(best[(a+1)*width+b+1]+same))pairs.push([a++,b++])
  else if(best[(a+1)*width+b]>=best[a*width+b+1])a++
  else b++
 }
 return pairs
}
function likeness(a:Block,b:Block):number{
 if(a.key===b.key)return 1
 const left=new Map<string,number>();let shared=0
 for(const word of a.words)left.set(word.text,(left.get(word.text)??0)+1)
 for(const word of b.words){const count=left.get(word.text)??0;if(count){shared++;left.set(word.text,count-1)}}
 const share=2*shared/(a.words.length+b.words.length)
 return share>=0.4?share/2:0
}
/** Which old block each new one replaces. Between blocks that are alike, the
 * others pair up in reading order; what is left over is new or taken out. */
function pairBlocks(before:Block[],after:Block[]):(number|undefined)[]{
 if(before.length*after.length>250000)throw tooMuch()
 const result:(number|undefined)[]=after.map(()=>undefined);let row=0,column=0
 for(const [a,b] of [...course(before.length,after.length,(a,b)=>likeness(before[a],after[b])),[before.length,after.length]]){
  while(row<a&&column<b)result[column++]=row++
  if(b<after.length)result[b]=a
  row=a+1;column=b+1
 }
 return result
}
/** Runs of old words and the new words in their place, within one block. */
function changes(before:Word[],after:Word[]){
 const runs:{from:number;to:number;words:Word[]}[]=[];let row=0,column=0
 for(const [a,b] of [...course(before.length,after.length,(a,b)=>before[a].text===after[b].text?1:0),[before.length,after.length]]){
  if(row<a||column<b)runs.push({from:row,to:a,words:after.slice(column,b)})
  row=a+1;column=b+1
 }
 return runs
}
const ancestors=(node:any):any[]=>node?[node,...ancestors(node.parentNode)]:[]
const linkAround=(node:any)=>ancestors(node).find(element=>element.tagName==='a')
const textNode=(value:string,parentNode:any)=>({nodeName:'#text',value,parentNode})
const containers=new Set(['ul','ol','div','section','article','main','header','footer','nav','blockquote','figure'])

/** The reading text with a blank line between its blocks. */
export const importedParagraphs=(html:string)=>blocksOf(htmlText(html)).map(part=>line(part.words)).join('\n\n')
/** New reading text for an imported body. Each changed word goes where the old
 * one stood, so headings, lists and links keep their place and destination. */
export function rewriteImported(html:string,body:string):string{
 const reading=htmlText(html),before=blocksOf(reading),after=paragraphsOf(body),pairs=pairBlocks(before,after),touched=new Set<any>()
 if(after.length===1&&before.length>1&&likeness(block(wordsIn(reading.text)),after[0]))throw Error('Keep the blank lines between the paragraphs of this imported page, as `pages` returned them.')
 const nodeAt=(position:number)=>reading.positions[position]!
 const clear=(first:Word,last:Word,value:string)=>{
  for(const position of reading.positions.slice(first.start,last.end))if(position)touched.add(position.node)
  reading.replace(first.start,last.end,value)
 }
 // From the end, so that earlier positions stay true.
 for(let index=before.length-1;index>=0;index--){
  const old=before[index].words,column=pairs.indexOf(index)
  if(column<0){clear(old[0],old.at(-1)!,'');continue}
  for(const run of changes(old,after[column].words).reverse()){
   if(run.to>run.from){clear(old[run.from],old[run.to-1],line(run.words));continue}
   // Added words stay in their block, and outside a link that ends or starts there.
   const follows=run.from>0,spot=nodeAt(follows?old[run.from-1].end-1:old[0].start),link=linkAround(spot.node),added=line(run.words)
   if(link)link.parentNode.childNodes.splice(link.parentNode.childNodes.indexOf(link)+(follows?1:0),0,textNode(follows?' '+added:added+' ',link.parentNode))
   else{const at=spot.offset+(follows?1:0);spot.node.value=spot.node.value.slice(0,at)+(follows?' '+added:added+' ')+spot.node.value.slice(at)}
  }
 }
 for(let column=0;column<after.length;column++)if(pairs[column]===undefined){
  let end=column;while(end<after.length&&pairs[end]===undefined)end++
  const above=column?pairs[column-1]:undefined,below=pairs[end]
  addBlocks(reading.root,above===undefined?undefined:nodeAt(before[above].words.at(-1)!.end-1).node,below===undefined?undefined:nodeAt(before[below].words[0].start).node,after.slice(column,end).map(part=>line(part.words)))
  column=end
 }
 tidy(touched)
 const result=reading.html()
 if(blocksOf(htmlText(result)).map(part=>part.key).join('\n')!==after.map(part=>part.key).join('\n'))throw Error('These words could not be placed in the imported page. Read its body again, keep the blank lines between its paragraphs and change fewer words at a time.')
 return result
}
/** New blocks between two others: items in a list, lines within a paragraph, otherwise paragraphs. */
function addBlocks(root:any,above:any,below:any,lines:string[]){
 const here=ancestors(above??below),shared=above&&below?here.find(node=>ancestors(below).includes(node)):root
 const parent=shared??root,beside=here[here.indexOf(parent)-1],at=beside?parent.childNodes.indexOf(beside)+(above?1:0):0
 const tag=['ul','ol'].includes(parent.tagName)?'li':parent===root||containers.has(parent.tagName)?'p':'br'
 parent.childNodes.splice(at,0,...lines.flatMap(value=>{
  const element:any={nodeName:tag,tagName:tag,attrs:[],namespaceURI:'http://www.w3.org/1999/xhtml',childNodes:[],parentNode:parent}
  if(tag==='br')return [element,textNode(value,parent)]
  element.childNodes.push(textNode(value,element));return [element]
 }))
}
/** A paragraph whose last word was taken out goes too. Pictures and rules stay. */
function tidy(touched:Set<any>){
 for(const node of touched)for(const element of ancestors(node).slice(1)){
  if(!element.parentNode||!['p','li','ul','ol','a','strong','em','b','i','span','h1','h2','h3','h4','h5','h6'].includes(element.tagName)||hasContent(element))break
  element.parentNode.childNodes=element.parentNode.childNodes.filter((child:any)=>child!==element)
 }
}
const hasContent=(node:any):boolean=>node.nodeName==='#text'?!!node.value.trim():['img','hr'].includes(node.tagName)||(node.childNodes??[]).some(hasContent)

/** Links and pictures in an imported body. Copy permission never changes them. */
export function importedDestinations(html:string):string{
 const found:string[]=[]
 const walk=(node:any)=>{
  if(['a','img'].includes(node.tagName))found.push(JSON.stringify([node.tagName,node.attrs.map((attribute:any)=>[attribute.name,attribute.value])]))
  for(const child of node.childNodes??[])walk(child)
 }
 walk(parseFragment(html))
 return found.join('\n')
}
