import { parse, serializeOuter, type DefaultTreeAdapterTypes as Html } from 'parse5'
import type { Fidelity } from './import-report'

export function htmlFidelity(html:string,base:string,contentOnly=false,directParagraphs=false):Fidelity{
 const document=parse(html),result:Fidelity={text:'',links:[],headings:[],lists:[],images:[],buttons:[],formatting:[],unresolved:[]}
 const address=(value:string,kind:string):string|undefined=>{
  try{return new URL(value,base).href}catch{result.unresolved!.push('Invalid '+kind+' URL: '+value);return undefined}
 }
 const find=(node:any):any=>node.attrs?.some((a:any)=>a.name==='class'&&a.value.split(/\s+/).includes('public-content'))?node:(node.childNodes??[]).map(find).find(Boolean)
 const root:any=contentOnly?find(document):document
 if(!root)return result
 const attr=(node:any,key:string)=>node.attrs?.find((a:any)=>a.name===key)?.value??''
 const ignored=(node:any)=>['head','script','style','template','noscript'].includes(node.tagName)||node.attrs?.some((a:any)=>a.name==='hidden')
 const blocks=new Set(['p','div','section','article','main','header','footer','nav','h1','h2','h3','h4','h5','h6','li','ul','ol','blockquote','figure','figcaption','br','table','caption','tr','td','th','dl','dt','dd','details','summary'])
 const content=(node:any):string=>node.nodeName==='#text'?node.value:ignored(node)?'':(blocks.has(node.tagName)?'\n':'')+(node.childNodes??[]).map(content).join('')+(blocks.has(node.tagName)?'\n':'')
 const walk=(node:any)=>{
  if(ignored(node))return
  const id=attr(node,'id');if(id)(result.anchors??=[]).push(id)
  if(node.tagName==='a'){const href=attr(node,'href');if(href){const url=address(href,'link');if(url)result.links.push(url)}}
  if(/^h[1-6]$/.test(node.tagName??''))result.headings.push(node.tagName+':'+content(node).replace(/\s+/g,' ').trim())
  if(['ol','ul'].includes(node.tagName))result.lists.push(node.tagName+':'+(node.childNodes??[]).filter((n:any)=>n.tagName==='li').map(content).join('|'))
  if(node.tagName==='button'||node.tagName==='input'&&['submit','button'].includes(attr(node,'type')))result.buttons.push(attr(node,'formaction')||'Interactive button without a portable destination')
  if(['strong','em','b','i','u','s','blockquote','video','iframe','table','figure'].includes(node.tagName))result.formatting.push(node.tagName)
  if(node.tagName==='img'){const src=attr(node,'data-src')||attr(node,'src');if(src){const url=address(src,'image');if(url)result.images.push(url)}else result.unresolved!.push('Image has no source URL.')}
  for(const child of node.childNodes??[])walk(child)
 }
 walk(root);result.text=(directParagraphs?(root.childNodes??[]).filter((node:any)=>node.tagName==='p').map(content).join(' '):content(root)).replace(/\s+/g,' ').trim();return result
}

/** Form destinations are inventory data; no recipient or action is activated. */
export function htmlForms(html:string,base:string):string[]{
 const destinations:string[]=[]
 const walk=(node:any)=>{
  if(node.tagName==='form')destinations.push(node.attrs?.find((a:any)=>a.name==='action')?.value||base)
  for(const child of node.childNodes??[])walk(child)
 }
 walk(parse(html));return destinations
}

const supportedSquarespaceBlocks=new Set(['2','5','html','text','markdown','image','button','quote','horizontalrule','line'])
const unsupportedElements=new Set(['form','audio','video','iframe','embed','object'])

/** Use the page's main content and inventory named blocks that cannot be rebuilt. */
export function squarespaceBody(html:string,captured:boolean){
 const document=parse(html)
 const attr=(node:Html.Node,name:string)=>'attrs' in node?node.attrs.find(entry=>entry.name===name)?.value:undefined
 function find(node:Html.Node,matches:(node:Html.Node)=>boolean):Html.Node|undefined{
  if(matches(node))return node
  if('childNodes' in node)for(const child of node.childNodes){const match=find(child,matches);if(match)return match}
 }
 const body=find(document,node=>'tagName' in node&&node.tagName==='body') as Html.Element
 const main=captured?(find(body,node=>'tagName' in node&&(node.tagName==='main'||attr(node,'role')==='main'))??find(body,node=>attr(node,'id')==='page')??body):body
 const skipped:{type:string;html:string}[]=[]
 function keep(node:Html.ChildNode):boolean{
  if(attr(node,'hidden')!==undefined)return false
  const classes=attr(node,'class')?.split(/\s+/)??[]
  const blockClass=classes.includes('sqs-block')?classes.find(value=>/^sqs-block-[\w-]+$/.test(value)&&value!=='sqs-block-content'):undefined
  const tag='tagName' in node&&unsupportedElements.has(node.tagName)?node.tagName:undefined
  const type=blockClass?.slice(10)??attr(node,'data-block-type')??tag
  if(type&&!supportedSquarespaceBlocks.has(type)){
   skipped.push({type,html:serializeOuter(node)})
   return false
  }
  if('childNodes' in node)node.childNodes=node.childNodes.filter(keep)
  return true
 }
 return {html:keep(main as Html.ChildNode)?serializeOuter(main as Html.ChildNode):'',skipped}
}
/** WordPress stores names and titles as markup: `Arts &amp; Crafts`, `A <em>new</em> stove`. */
export const plainLine=(value:string,max:number)=>{const line=(/[<&]/.test(value)?htmlFidelity(value,'https://source.invalid').text:value).replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();return line.length>max?line.slice(0,max-1).trimEnd()+'…':line}
