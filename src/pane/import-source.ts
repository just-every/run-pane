import { readFileSource } from '../modules/import-kit/src/readers/file.ts'
import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import type { ImportMapping, SourceBundle } from '../modules/import-kit/src/types.ts'
import { contentHash } from './content'
import type { Site } from './model'
import { parseImportDocument } from './import-formats'
import { reviewedSource } from './import-wordpress-source'
import { importingPerson } from './import-wordpress'
import type { PastEnquiry } from './import-enquiries'
import type { ImportDocument } from './import-report'

export const destination = 'pane-site'
export const namespace = 'static-site-json-v1'
export const mappingVersion = 'static-site-json-v1'
export const targetKind = 'site-revision'

/** The draft one person's import of these bytes makes. */
export function importTarget(source:string,actor:string){
 const artifactHash=sha256(source),sourceId=sha256(`${artifactHash}:${actor}`)
 return {artifactHash,sourceId,targetId:`import-${sourceId}`}
}
/** Original bytes stay under Base custody. A snapshot, not outbound requests,
 * determines the reviewed operation and its deterministic source identity. */
export async function moveInSource(received: string, actor: string, retained=false, stored:(site:Site,targetId:string)=>Promise<Site>=async site=>site, openSince?: unknown): Promise<{ source: SourceBundle; mapping: ImportMapping; document: ImportDocument; targetId: string; enquiries: PastEnquiry[]; reviewed: string }> {
 // A retained source already names its past enquiries by count and digest only.
 const {source,enquiries}=retained?{source:received,enquiries:[]}:reviewedSource(received,openSince)
 const document=parseImportDocument(source)
 for(const post of document.site?.posts??[])if(post.author===importingPerson)post.author=actor
 const {artifactHash,sourceId,targetId}=importTarget(source,actor)
 const artifactName=document.format==='static-site-json-v1'?'static-site.json':document.format+'.export'
 const bundle=await readFileSource({namespace,name:artifactName,bytes:new TextEncoder().encode(JSON.stringify(source)),format:'json',
  parse:()=>({kind:'site',sourceId,payload:document.site as any}),
 },{maxBytes:2200000,maxRecords:1,maxRecordBytes:2200000})
 // Base validates hashes and byte retention at every boundary, including WXR.
 const { Buffer }=await import('node:buffer')
 bundle.artifacts=[{name:artifactName,sha256:artifactHash,size:new TextEncoder().encode(source).byteLength,original:{status:'available',base64:Buffer.from(source).toString('base64')}}]
 for(const record of bundle.records){record.artifactHash=artifactHash;record.location.artifact=artifactName}
 const draft=document.site?await stored(document.site,targetId):null,hash=draft?await contentHash(draft):null
 return {source:bundle,document,targetId,enquiries,reviewed:source,mapping:{version:mappingVersion,map:()=>({effects:draft?[{targetKind,targetId,value:{site:JSON.stringify(draft),hash,actor}}]:[],unmapped:document.items.filter(item=>item.reason).map(item=>({field:item.id,reason:item.reason!}))})}}
}
