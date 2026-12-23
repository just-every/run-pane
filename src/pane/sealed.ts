import type { Bindings } from '../auth.server'

const utf8=new TextEncoder()
const base64=(bytes:ArrayBuffer|Uint8Array)=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const unbase64=(value:string)=>Uint8Array.from(atob(value),char=>char.charCodeAt(0))
/** Each purpose has its own key, so a secret sealed for one never opens as another. */
type Purpose='pane-sales-tool'|'pane-payment-provider'
const label=(purpose:Purpose)=>utf8.encode('rer-at-rest-v1:'+purpose)

// The same custody as the installation's other stored keys: HKDF from
// INSTALLATION_KEY, then AES-GCM bound to this one purpose.
async function sealingKey(root:string|undefined,purpose:Purpose){
 if(!root||!/^[a-f0-9]{64}$/.test(root))return null
 const key=await crypto.subtle.importKey('raw',utf8.encode(root),'HKDF',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf8.encode('rer-at-rest-v1'),info:label(purpose)},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(env:Bindings,purpose:Purpose,secret:string){
 const key=await sealingKey(env.INSTALLATION_KEY,purpose)
 if(!key)throw Error('This installation has no usable installation key (INSTALLATION_KEY), so Pane cannot store the secret. Nothing was saved. Whoever runs the hosting sets that key and deploys, then enter the secret here again.')
 const iv=crypto.getRandomValues(new Uint8Array(12))
 return JSON.stringify({version:1,iv:base64(iv),ciphertext:base64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:label(purpose)},key,utf8.encode(secret)))})
}
/** Null when neither installation key opens it. `stale` asks the caller to seal it again. */
export async function unseal(env:Bindings,purpose:Purpose,stored:string):Promise<{secret:string;stale:boolean}|null>{
 const {iv,ciphertext}=JSON.parse(stored) as {iv:string;ciphertext:string}
 for(const root of [env.INSTALLATION_KEY,env.INSTALLATION_KEY_PREVIOUS]){
  const key=await sealingKey(root,purpose)
  if(!key)continue
  try{return {secret:new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(iv),additionalData:label(purpose)},key,unbase64(ciphertext))),stale:root!==env.INSTALLATION_KEY}}catch{continue}
 }
 return null
}
