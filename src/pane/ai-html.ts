import {parseFragment,serialize} from 'parse5'
import {htmlText,textNodes} from './html-text'
import {importedText} from './import-body'
import type {Page} from './model'
export function htmlTargets(page:Page){
 const nodes=textNodes(parseFragment(page.importedHtml!))
 return nodes.flatMap((node,index)=>node.value.trim()?[{target:'html:'+index,text:node.value}]:[])
}
export function replaceHtmlTarget(page:Page,target:string,value:string){
 const root=parseFragment(page.importedHtml!),node=textNodes(root)[Number(target.slice(5))]
 if(!node)throw Error('Imported text no longer exists.')
 node.value=(node.value.match(/^\s*/)?.[0]??'')+value+(node.value.match(/\s*$/)?.[0]??'');page.importedHtml=serialize(root);page.body=importedText(page.importedHtml)
}
/** Replace only text nodes; model output never becomes HTML or a destination. */
export function replaceHtmlSelection(page:Page,selection:string,value?:string):boolean{
 const reading=htmlText(page.importedHtml!),text=selection.replace(/\s+/g,' ').trim(),start=reading.text.indexOf(text)
 if(start<0)return false
 if(value===undefined)return true
 if(!reading.replace(start,start+text.length,value))return false
 page.importedHtml=reading.html();page.body=importedText(page.importedHtml)
 return true
}
