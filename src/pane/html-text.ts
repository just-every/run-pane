import {parseFragment,serialize} from 'parse5'

const blocks=new Set(['p','div','section','article','main','header','footer','nav','h1','h2','h3','h4','h5','h6','li','ul','ol','blockquote','figure','figcaption','br'])
export function textNodes(root:any):any[]{return root.nodeName==='#text'?[root]:(root.childNodes??[]).flatMap(textNodes)}
type Position={node:any;offset:number}|null
/** The reading text of stored markup, with the text node behind each character. */
export function htmlText(html:string){
 const root:any=parseFragment(html),nodes=textNodes(root),positions:Position[]=[],breaks=new Set<number>()
 let text=''
 const add=(char:string,position:Position)=>{if(/\s/.test(char)){if(text&&!text.endsWith(' ')){text+=' ';positions.push(null)}}else{text+=char;positions.push(position)}}
 const edge=()=>{add(' ',null);breaks.add(text.length-1)}
 const walk=(node:any)=>{
  if(blocks.has(node.tagName))edge()
  if(node.nodeName==='#text')for(let offset=0;offset<node.value.length;offset++)add(node.value[offset],{node,offset})
  else for(const child of node.childNodes??[])walk(child)
  if(blocks.has(node.tagName))edge()
 }
 walk(root)
 /** Put plain text in place of a span. Markup is never read from the value. */
 const replace=(start:number,end:number,value:string)=>{
  const span=positions.slice(start,end),first=span.find(Boolean),last=span.findLast(Boolean)
  if(!first||!last)return false
  if(first.node===last.node)first.node.value=first.node.value.slice(0,first.offset)+value+first.node.value.slice(last.offset+1)
  else{
   const from=nodes.indexOf(first.node),to=nodes.indexOf(last.node)
   first.node.value=first.node.value.slice(0,first.offset)+value
   for(let index=from+1;index<to;index++)nodes[index].value=''
   last.node.value=last.node.value.slice(last.offset+1)
  }
  return true
 }
 return {root,text,positions,breaks,replace,html:()=>serialize(root)}
}
