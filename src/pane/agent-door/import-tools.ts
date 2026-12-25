import {Buffer} from 'node:buffer'
import {ToolRefusal,type ToolContext} from '../../modules/agent-door/index.ts'
import {oldFiles} from '../import-pictures'
import {first as listed} from './summaries'
import {parseImportDocument} from '../import-formats'
import {migrationReport,type MigrationReport} from '../import-report'
import {reviewedSource} from '../import-wordpress-source'
import {inquiriesShape} from '../import-inquiries-csv'
import {newEnquiries} from '../import-enquiries'
import {spokenTime} from '../schedule-time'
import {unpacked} from '../packed-json'

type Args=Record<string,any>

export const importSource={
 source:{type:['string','object'],description:'The export itself: the text of the file, or for WordPress and Squarespace {"format":"wordpress-export-v1","xml":"…","redirects":"…","filesAt":"https://old.example.com","submissions":{"timeZone":"America/New_York","files":[{"form":"Contact","csv":"…"}]}}. '+
  'xml is WordPress’s Tools → Export → All content, or the XML file Squarespace exports. redirects is the Redirection plug-in’s CSV or the text of Squarespace’s URL mappings, and filesAt the address where the old pictures and files stay reachable. '+
  'submissions are the CSV files of what past visitors sent through each form. They can come without xml, and from a form service such as HubSpot forms, whatever the old website was made with, they come alone as '+inquiriesShape+'. '+
  'Both take the same files and options: csv is the exported text unchanged, one file for each form, timeZone the zone of the old account, and from the old service’s name. If a file names its columns differently, add date, page, email and name:[…] with its column names to that file. Add dateOrder, month-first or day-first, when Pane says that it cannot tell them apart. '+
  'A later file adds only what is new, as long as it comes with the same options and column names. Leave out what the company does not have. docs/MOVE-IN.md, and docs/MOVE-FROM-SQUARESPACE.md for Squarespace, say what to ask the owner for and what does not come.'},
 openSince:{type:'string',description:'Only with past answers: the date, such as 2027-02-25, since when nobody has answered in the old tool. Ask the owner. New answers received since then come in as Needs reply instead of closed, spam left out. Send the same value to pane.imports.plan and pane.imports.apply.'},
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
 const {source,openSince}=await importInput(args)
 return reviewedSource(typeof source==='string'?source:JSON.stringify(source),openSince)
}
/** How many people's past messages the import carries. */
export const pastInquiries=async(args:Args)=>(await reviewed(args)).enquiries.length
const spoken=(since:string)=>since.length===10?new Date(since).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):spokenTime(Date.parse(since),'UTC')
/** What a person approves: how much of each kind comes, and that nothing becomes public. */
export async function importSummary(args:Args,ctx:ToolContext){
 const {source,enquiries}=await reviewed(args),document=parseImportDocument(source)
 const past=document.enquiries,{brought,left,settings=[]}=migrationReport(document).summary
 const open=past?.openSince?(await newEnquiries(ctx.db,enquiries)).filter(row=>row.status==='new').length:0
 return {...(document.site?{target:{name:document.site.name}}:{}),items:[document.site?'Import as an unpublished draft. Nothing becomes public.':'The website does not change.',
  ...[...new Set(brought.map(row=>row.kind))].map(kind=>'Brings '+kind+': '+sum(brought.filter(row=>row.kind===kind))),
  ...settings.map(line=>'Sets for the whole website: '+line),
  ...(past?[...(past.openSince?[(open===1?'1 past answer since '+spoken(args.openSince)+' comes':open+' past answers since '+spoken(args.openSince)+' come')+' into the inbox as Needs reply. Nobody is written to.',
    'Their time to answer starts with this import. Where mail is on, Pane then reminds the company of each one that is still unanswered, as of any inquiry.']:[]),
   'Brings '+(past.openSince?'the other ':'')+'past inquiries into the inbox, closed: up to '+(past.count-open)+'. Nobody is written to.',
   ...listed(Object.entries(past.forms).map(([form,count])=>'Past answers of the form '+form+': '+count),40),
   ...(past.from?['The inbox names their source: '+past.from]:[]),...(past.first?['Dated '+past.first.slice(0,10)+' to '+past.last?.slice(0,10)]:[])]:[]),
  'Left behind: '+sum(left),'Reviewed as: '+args.fingerprint]}
}
/** Which file goes where, by the addresses the imported pages name. */
export async function placeFilesSummary({pictures=[],pdfs=[]}:Args,ctx:ToolContext){
 const known=await oldFiles(ctx.db),short=(value:unknown)=>String(value??'').slice(0,300),on=(rows:{from:string;places:string[]}[],from:unknown)=>listed(rows.find(row=>row.from===from)?.places??[],5).join(', ')||'no place Pane knows'
 return {items:['Put '+pictures.length+' pictures and '+pdfs.length+' PDFs from the old website in their places, as an unpublished draft. Nothing becomes public.',
  ...listed(pictures.map((row:Args)=>'Picture '+short(row?.from)+' on '+on(known.pictures,row?.from)+(row?.alt?'. Described as: '+short(row.alt):'')),60),
  ...listed(pdfs.map((row:Args)=>'PDF '+short(row?.from)+' for '+on(known.pdfs,row?.from)+'. Once published, its old address leads to this copy and anybody can download it.'),60)]}
}
/** The report in a few lines, as scripts/pane.mjs --save prints it. One kind can be read in full. */
export function importResult({id,state,fingerprint,report}:Args,{kind}:Args):Args{
 const {summary,enquiries,history,revision,inventory}=report as MigrationReport
 const items=kind&&inventory.filter(item=>item.kind===kind).map(({title,oldUrl,state,target,reason,destination})=>({title,oldUrl,state,target,reason,destination}))
 // The door refuses an answer with an undefined field. JSON leaves those out.
 return JSON.parse(JSON.stringify({id,state,fingerprint,revision,summary,enquiries,history,items}))
}
