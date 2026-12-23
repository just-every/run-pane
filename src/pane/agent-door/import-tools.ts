import {Buffer} from 'node:buffer'
import {ToolRefusal} from '../../modules/agent-door/index.ts'
import {parseImportDocument} from '../import-formats'
import {migrationReport,type MigrationReport} from '../import-report'
import {reviewedSource} from '../import-wordpress-source'
import {inquiriesShape} from '../import-inquiries-csv'
import {unpacked} from '../packed-json'

type Args=Record<string,any>

export const importSource={
 source:{type:['string','object'],description:'The export itself: the text of the file, or for WordPress and Squarespace {"format":"wordpress-export-v1","xml":"…","redirects":"…","filesAt":"https://old.example.com","submissions":{"timeZone":"America/New_York","files":[{"form":"Contact","csv":"…"}]}}. '+
  'xml is WordPress’s Tools → Export → All content, or the XML file Squarespace exports. redirects is the Redirection plug-in’s CSV or the text of Squarespace’s URL mappings, and filesAt the address where the old pictures and files stay reachable. '+
  'submissions are the CSV files of messages past visitors sent through each form, with the time zone of their dates. They can come without xml, and a later file adds only what is new. Leave out what the company does not have. docs/MOVE-IN.md, and docs/MOVE-FROM-SQUARESPACE.md for Squarespace, say what to ask the owner for and what does not come. '+
  'For past answers from a form service such as HubSpot forms, whatever the old website was made with: '+inquiriesShape+'. csv is the exported text unchanged, one file for each form. timeZone is the zone of the old account. '+
  'If a file names its columns differently, add date, page, email and name:[…] with its column names, and dateOrder when days and months can be mistaken.'},
 packed:{type:'string',minLength:1,description:'Instead of source: base64 of the gzip of the same source text. Use it for an export above about 7 MB, or above 1.8 MB when a person must approve the import. An export can have 8 MB.'},
}
/** The native source. A whole WordPress export packs to about a tenth. */
export async function importInput({packed,kind:_,...args}:Args):Promise<Args>{
 if(packed===undefined){
  if(args.source===undefined&&args.job===undefined)throw new ToolRefusal('request_invalid','Send source or packed, or the job of an earlier import.')
  return args
 }
 if(args.source!==undefined)throw new ToolRefusal('request_invalid','Send source or packed, not both.')
 try{return {...args,source:await unpacked(new Blob([Buffer.from(packed,'base64')]).stream())}}
 catch(error){throw new ToolRefusal('request_invalid',error instanceof Error&&error.name==='Error'?error.message:'packed is not base64 of a gzip file.',{next:'Pack the source text again, or send it as source.'})}
}
const sum=(rows:{count:number}[])=>rows.reduce((total,row)=>total+row.count,0)
async function reviewed(args:Args){
 const {source}=await importInput(args)
 return reviewedSource(typeof source==='string'?source:JSON.stringify(source))
}
/** How many people's past messages the import carries. */
export const pastInquiries=async(args:Args)=>(await reviewed(args)).enquiries.length
/** What a person approves: how much of each kind comes, and that nothing becomes public. */
export async function importSummary(args:Args){
 const document=parseImportDocument((await reviewed(args)).source)
 const past=document.enquiries,{brought,left,settings=[]}=migrationReport(document).summary
 return {...(document.site?{target:{name:document.site.name}}:{}),items:[document.site?'Import as an unpublished draft. Nothing becomes public.':'The website does not change.',
  ...[...new Set(brought.map(row=>row.kind))].map(kind=>'Brings '+kind+': '+sum(brought.filter(row=>row.kind===kind))),
  ...settings.map(line=>'Sets for the whole website: '+line),
  ...(past?['Brings past inquiries into the inbox, closed: up to '+past.count+'. Nobody is written to.']:[]),
  'Left behind: '+sum(left),'Reviewed as: '+args.fingerprint]}
}
/** The report in a few lines, as scripts/pane.mjs --save prints it. One kind can be read in full. */
export function importResult({id,state,fingerprint,report}:Args,{kind}:Args):Args{
 const {summary,enquiries,history,revision,inventory}=report as MigrationReport
 const items=kind&&inventory.filter(item=>item.kind===kind).map(({title,oldUrl,state,target,reason,destination})=>({title,oldUrl,state,target,reason,destination}))
 // The door refuses an answer with an undefined field. JSON leaves those out.
 return JSON.parse(JSON.stringify({id,state,fingerprint,revision,summary,enquiries,history,items}))
}
