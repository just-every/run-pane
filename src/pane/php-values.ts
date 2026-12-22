export type PhpValue=string|{[key:string]:PhpValue}
/** WordPress plug-ins keep settings as PHP's serialize() text. Read strings,
 * numbers and arrays; objects and anything malformed read as undefined. */
export function phpValue(source:string):PhpValue|undefined{
 const bytes=new TextEncoder().encode(source),decoder=new TextDecoder()
 let at=0
 const until=(mark:string)=>{const end=bytes.indexOf(mark.charCodeAt(0),at);if(end<0)throw Error('Unreadable value.');const text=decoder.decode(bytes.subarray(at,end));at=end+1;return text}
 const read=(depth:number):PhpValue=>{
  if(depth>8)throw Error('Unreadable value.')
  const type=String.fromCharCode(bytes[at]??0)
  if(type==='N'){at+=2;return ''}
  at+=2
  if('idb'.includes(type))return until(';')
  if(type!=='s'&&type!=='a')throw Error('Unreadable value.')
  const size=Number(until(':'))
  if(!Number.isSafeInteger(size)||size<0||size>bytes.length)throw Error('Unreadable value.')
  at++
  if(type==='s'){const value=decoder.decode(bytes.subarray(at,at+size));at+=size+2;return value}
  const result:{[key:string]:PhpValue}=Object.create(null)
  for(let index=0;index<size;index++){const key=String(read(depth+1));result[key]=read(depth+1)}
  at++
  return result
 }
 try{return read(0)}catch{return undefined}
}
export const phpTexts=(value:PhpValue|undefined):string[]=>value===undefined?[]:typeof value==='string'?[value]:Object.values(value).flatMap(phpTexts)
