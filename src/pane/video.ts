import {normalizeImage,type ImageContent} from './images'
import {mediaMetadata,type MediaMetadata} from './media-metadata'
import type {Page,Site} from './model'

export const maxVideoBytes=768*1024
export const maxCaptionBytes=64*1024
export type LibraryVideo=MediaMetadata&{
 id:string
 name:string
 size:number
 data:string
 poster:Pick<ImageContent,'src'|'width'|'height'|'decorative'>
 captions:{language:string;text:string}
}

function mp4Size(data:unknown):number {
 const message='Choose a web-ready MP4 up to 768 KiB with a movie header and video data.'
 if(typeof data!=='string'||data.length>Math.ceil(maxVideoBytes/3)*4)throw Error(message)
 let binary:string
 try{binary=atob(data)}catch{throw Error(message)}
 if(binary.length>maxVideoBytes||btoa(binary)!==data)throw Error(message)
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0)),view=new DataView(bytes.buffer)
 let offset=0,movie=false,media=false
 while(offset+8<=bytes.length){
  const size=view.getUint32(offset),type=binary.slice(offset+4,offset+8)
  if(size<8||offset+size>bytes.length||(!offset&&(type!=='ftyp'||size<16)))throw Error(message)
  if(type==='moov'&&size>8)movie=true
  if(type==='mdat'&&size>8)media=true
  offset+=size
 }
 if(!movie||!media||offset!==bytes.length)throw Error(message)
 return bytes.length
}

export function normalizeVideos(value:unknown):LibraryVideo[] {
 if(!Array.isArray(value)||value.length>100)throw Error('Provide up to 100 library videos.')
 const ids=new Set<string>()
 return value.map(input=>{
  if(!input||typeof input!=='object'||typeof input.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(input.id)||ids.has(input.id)||typeof input.name!=='string'||!input.name.trim()||input.name.length>120)throw Error('Give every library video a unique ID and a name up to 120 characters.')
  ids.add(input.id)
  const size=mp4Size(input.data),{src,width,height}=normalizeImage(input.poster)
  const {language,text}=input.captions??{}
  if(typeof language!=='string'||language.length>35||!/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i.test(language))throw Error('Use a caption language tag such as en or es-MX.')
  if(typeof text!=='string'||text.length>maxCaptionBytes||new TextEncoder().encode(text).length>maxCaptionBytes||text.includes('\0'))throw Error('Choose a UTF-8 WebVTT caption file up to 64 KiB.')
  const vtt=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  const timestamp='(?:[0-9]{2,}:)?[0-5][0-9]:[0-5][0-9]\\.[0-9]{3}'
  const cue=new RegExp('^(?:(?![^\n]*-->)[^\n]+\n)?('+timestamp+')[ \\t]+-->[ \\t]+('+timestamp+')(?:[ \\t]+[^\n]*)?\n[^\n]+')
  const seconds=(time:string)=>time.split(':').reduce((total,unit)=>total*60+Number(unit),0)
  const [header,...blocks]=vtt.split(/\n{2,}/)
  const hasCue=blocks.some(block=>{
   if(/^(?:NOTE|STYLE|REGION)(?:[ \t\n]|$)/.test(block))return false
   const timing=cue.exec(block)
   return timing&&seconds(timing[2])>seconds(timing[1])
  })
  if(!/^WEBVTT(?:[ \t][^\n]*)?(?:\n|$)/.test(header)||header.includes('-->')||!hasCue)throw Error('Choose a WebVTT file with at least one timed caption.')
  return {id:input.id,name:input.name.normalize('NFC').trim(),...mediaMetadata(input),data:input.data,size,poster:{src,width,height,decorative:true},captions:{language,text:vtt}}
 })
}

export const missingVideo=()=>new Response(null,{status:404,headers:{'cache-control':'private, no-store'}})

export function videoResponse(request:Request,site:Site,page:Page|undefined):Response {
 if(!['GET','HEAD'].includes(request.method)||!page)return missingVideo()
 const [blockId,assetId,part,...extra]=new URL(request.url).searchParams.get('pane-video')!.split(':')
 if(extra.length||!page.sections?.some(section=>section.blocks.some(block=>block.id===blockId&&block.videoAsset===assetId)))return missingVideo()
 const video=site.videos?.find(video=>video.id===assetId)
 if(!video||!['clip','poster','captions'].includes(part))return missingVideo()
 const type=part==='clip'?'video/mp4':part==='poster'?'image/png':'text/vtt; charset=utf-8'
 const bytes=part==='captions'?new TextEncoder().encode(video.captions.text):Uint8Array.from(atob(part==='clip'?video.data:video.poster.src.split(',')[1]),c=>c.charCodeAt(0))
 const headers=new Headers({'content-type':type,'cache-control':'private, no-store','vary':'Cookie','x-content-type-options':'nosniff'})
 let body=bytes,status=200
 if(part==='clip'){
  headers.set('accept-ranges','bytes')
  const range=request.headers.get('Range')
  if(range?.startsWith('bytes=')&&!range.includes(',')&&!request.headers.has('If-Range')&&request.method==='GET'){
   const match=/^bytes=(\d*)-(\d*)$/.exec(range)
   const start=match?.[1]?Number(match[1]):Math.max(0,bytes.length-Number(match?.[2]))
   const end=match?.[1]&&match[2]?Math.min(bytes.length-1,Number(match[2])):bytes.length-1
   if(!match||!Number.isFinite(start)||start>end){
    headers.set('content-range',`bytes */${bytes.length}`)
    return new Response(null,{status:416,headers})
   }
   headers.set('content-range',`bytes ${start}-${end}/${bytes.length}`)
   body=bytes.subarray(start,end+1);status=206
  }
 }
 if(request.method!=='HEAD')headers.set('content-length',String(body.length))
 return new Response(request.method==='HEAD'?null:body,{status,headers})
}
