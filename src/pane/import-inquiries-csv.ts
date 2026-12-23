import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { csvRows, originUrl } from './import-wxr'
import { localAt, normalizeTimeZone } from './schedule-time'
import type { PastEnquiry, PastEnquirySummary } from './import-enquiries'

/** Answers a form service exported, one CSV for each form. Only the columns a
 * service documents are known by name; the sender of the file names any other. */
export const inquiriesFormat='inquiries-csv-v1'
type File={form:string;csv:string;date?:string;page?:string;email?:string;name?:string[]}
type Bundle={format:string;from:string;site?:string;timeZone?:string;dateOrder?:'month-first'|'day-first';files:File[];enquiries?:PastEnquirySummary}
export const inquiriesShape='{"format":"inquiries-csv-v1","from":"HubSpot forms","site":"https://www.example.com","timeZone":"America/New_York","files":[{"form":"Contact us","csv":"…"}]}'
const maxBytes=8000000

export function inquiriesBundle(source:string):Bundle|undefined{
 if(!source.trimStart().startsWith('{')||!source.includes(inquiriesFormat))return undefined
 let raw:any;try{raw=JSON.parse(source)}catch{return undefined}
 if(raw?.format!==inquiriesFormat)return undefined
 const known=(value:object,keys:string[])=>Object.keys(value).every(key=>keys.includes(key)),name=(value:unknown,max=120)=>typeof value==='string'&&!!value.trim()&&value.length<=max
 if(!known(raw,['format','from','site','timeZone','dateOrder','files','enquiries'])||!name(raw.from)||raw.dateOrder!==undefined&&!['month-first','day-first'].includes(raw.dateOrder)||
  !raw.enquiries&&(!Array.isArray(raw.files)||!raw.files.length||raw.files.length>200))throw Error('Send past inquiries as '+inquiriesShape+'. dateOrder is month-first or day-first.')
 if(raw.site!==undefined&&!originUrl(raw.site))throw Error('site is the public address of the old website, such as https://www.example.com.')
 for(const file of raw.files??[])if(!file||typeof file!=='object'||!known(file,['form','csv','date','page','email','name'])||!name(file.form)||typeof file.csv!=='string'||
  ['date','page','email'].some(key=>file[key]!==undefined&&!name(file[key],1000))||file.name!==undefined&&!(Array.isArray(file.name)&&file.name.length&&file.name.every((part:unknown)=>name(part,1000))))
  throw Error('Each file needs form, the name of its form, and csv, the text of the export. date, page and email may name a column, and name lists the columns of the sender’s name.')
 return raw
}

const slug=(value:string,otherwise:string)=>value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||otherwise
const pad=(value:number|string)=>String(value).padStart(2,'0')
/** `2026-03-17 16:40`, `3/17/2026 4:40 PM` or an instant. Seconds are kept out:
 * exports differ in them, and the minute is part of an inquiry's identity. */
const clock=String.raw`[ T,]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([ap]\.?m\.?)?$`
const yearFirst=RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})`+clock,'i'),yearLast=RegExp(String.raw`^(\d{1,2})[/.](\d{1,2})[/.](\d{4})`+clock,'i')
const instant=/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s?(?:Z|[+-]\d{2}:?\d{2})$/i,epoch=/^\d{13}$/
/** The hour a clock repeats has two instants and the one it skips has none.
 * History takes the first, or the moment the clock moved to. */
function wallInstant(local:string,zone:string,offsets:Map<number,number>):number{
 const naive=Date.parse(local+'Z'),offset=(at:number)=>{const hour=Math.floor(at/900000)*900000;let known=offsets.get(hour);if(known===undefined)offsets.set(hour,known=Date.parse(localAt(hour,zone)+'Z')-hour);return known}
 const before=naive-offset(naive-86400000),after=naive-offset(naive+86400000)
 return [before,after].filter(at=>at+offset(at)===naive).sort((a,b)=>a-b)[0]??before
}

/** Reads the CSV files. What the import keeps names the inquiries only by count
 * and digest, so a person's words live only in the inbox where they can be erased. */
export function inquiriesFromCsv(bundle:Bundle):{rows:PastEnquiry[];summary:PastEnquirySummary}{
 if(new TextEncoder().encode(JSON.stringify(bundle.files)).byteLength>maxBytes)throw Error('Move-in accepts up to 8,000,000 bytes of past inquiries at once. Send the forms one after another.')
 const from=bundle.from.trim(),site=originUrl(bundle.site)
 const files=bundle.files.map(file=>{
  const form=file.form.trim(),rows=csvRows(file.csv),header=(rows.shift()??[]).map(value=>value.trim())
  if(!header.length)throw Error('The file for “'+form+'” is empty.')
  const wrong=rows.findIndex(row=>row.length!==header.length)
  if(wrong>=0)throw Error('Row '+(wrong+2)+' of “'+form+'” has '+rows[wrong].length+' values for '+header.length+' columns. Send the CSV as it was exported.')
  const column=(given:string|undefined,guess:RegExp,what:string,needed=false)=>{
   const at=given===undefined?header.findIndex(value=>guess.test(value)):header.findIndex(value=>value.toLowerCase()===given.trim().toLowerCase())
   if(at<0&&(given!==undefined||needed))throw Error((given===undefined?'Say which column of “'+form+'” holds '+what+', as "date".':'“'+form+'” has no column “'+given+'”.')+' Its columns are: '+header.map(value=>value.slice(0,80)).join(', ').slice(0,2000)+'.')
   return at
  }
  const date=column(file.date,/^conversion date$/i,'the date and time of each answer',true),page=column(file.page,/^conversion page$/i,''),email=column(file.email,/^e-?mail(?: address)?$/i,'')
  const name=file.name?file.name.map(part=>column(part,/^$/,'')):[column(undefined,/^first name$/i,''),column(undefined,/^last name$/i,'')].filter(at=>at>=0)
  return {form,header,rows,date,page,email,name:name.length?name:[column(undefined,/^(?:full |your )?name$/i,'')].filter(at=>at>=0)}
 }).sort((a,b)=>a.form<b.form?-1:a.form>b.form?1:0)
 if(new Set(bundle.files.map(file=>file.csv)).size!==files.length)throw Error('Two of these files are the same. Send each file once, under the name of its form.')

 const dates=files.flatMap(file=>file.rows.map(row=>row[file.date].trim())),parts=dates.map(value=>value.match(yearLast)).filter(found=>found!==null)
 const dayFirst=parts.some(found=>+found[1]>12),monthFirst=parts.some(found=>+found[2]>12)
 if(dayFirst&&monthFirst||dayFirst&&bundle.dateOrder==='month-first'||monthFirst&&bundle.dateOrder==='day-first')throw Error('The dates do not fit one order of day and month: '+[parts.find(found=>+found[1]>12),parts.find(found=>+found[2]>12)].flatMap(found=>found?[found[0]]:[]).join(' and ')+'.')
 if(parts.length&&!dayFirst&&!monthFirst&&!bundle.dateOrder)throw Error('Every date, such as '+parts[0][0]+', can be read in two ways. Say dateOrder: "month-first" or "day-first".')
 const order=bundle.dateOrder??(dayFirst?'day-first':'month-first'),offsets=new Map<number,number>()
 let zone:string|undefined
 const received=(value:string,where:string):number=>{
  if(epoch.test(value))return Math.floor(Number(value)/60000)*60000
  if(instant.test(value)&&Number.isFinite(Date.parse(value)))return Math.floor(Date.parse(value)/60000)*60000
  const first=value.match(yearFirst),last=first?null:value.match(yearLast),refuse=()=>Error('The date “'+value.slice(0,60)+'” in '+where+' is not readable. Write that column as 2026-03-17 16:40 in a copy of the file, and keep the rest.')
  const [year,month,day]=first?[first[1],first[2],first[3]]:last?order==='day-first'?[last[3],last[2],last[1]]:[last[3],last[1],last[2]]:[],[hour,minute,half]=(first??last)?.slice(4)??[]
  if(!year||!month||!day||!hour)throw refuse()
  const local=year+'-'+pad(month)+'-'+pad(day)+'T'+pad(half?Number(hour)%12+(/^p/i.test(half)?12:0):hour)+':'+minute
  if(half&&(+hour<1||+hour>12)||!Number.isFinite(Date.parse(local+'Z'))||new Date(local+'Z').toISOString().slice(0,16)!==local)throw refuse()
  if(!zone){if(bundle.timeZone===undefined)throw Error('These dates carry no time zone. Say timeZone, the zone the old service’s account is set to, such as America/New_York. Ask the owner; a wrong zone moves every date.');zone=normalizeTimeZone(bundle.timeZone)}
  return wallInstant(local,zone,offsets)
 }

 const rows:PastEnquiry[]=[],seen=new Set<string>(),forms:Record<string,number>={},taken=new Map<string,{form:string;count:number;before:number}>()
 let unreadable=0
 for(const [number,file] of files.entries()){
  const keys=new Set<string>(),columns=file.header.map((label,n)=>{const plain=slug(label,'column-'+(n+1));let key=plain;for(let more=2;keys.has(key);more++)key=plain+'-'+more;keys.add(key);return {key,label:label||'Column '+(n+1)}})
  const own=new Map<string,number>()
  for(const [n,row] of file.rows.entries()){
   const value=row[file.date].trim(),fields=columns.flatMap((column,at)=>at===file.date||at===file.page||!row[at].trim()?[]:[{...column,type:'text',value:row[at].replace(/\r\n?/g,'\n')}])
   if(!value||!fields.length){unreadable++;continue}
   const at=new Date(received(value,'row '+(n+2)+' of “'+file.form+'”')).toISOString(),email=file.email<0?'':row[file.email].trim(),page=file.page<0?'':row[file.page].trim()
   let path=page;try{path=new URL(page).pathname}catch{/* Kept as it is written. */}
   // The export has no number of its own. The same sender on the same page in the same
   // minute is told apart by order, so a double press stays two and a later export adds nothing twice.
   const same=at+'\n'+(email.toLowerCase()||sha256(JSON.stringify(fields.map(field=>field.value))))+'\n'+path,count=(own.get(same)??0)+1;own.set(same,count)
   const other=taken.get(same),before=other&&other.form!==file.form?other.before+other.count:other?.before??0
   taken.set(same,{form:file.form,before,count:Math.max(count,other?.form===file.form?other.count:0)})
   const id=sha256('inquiries-csv:'+same+'\n'+(before+count)).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/,'$1-$2-$3-$4-$5')
   // Two files of one form may overlap.
   if(seen.has(id))continue
   seen.add(id);forms[file.form]=(forms[file.form]??0)+1
   rows.push({id,name:file.name.map(column=>row[column].trim()).filter(Boolean).join(' ')||'No name given',email,received:at,status:'closed',
    message:file.form+' (from the old website)\n'+fields.map(field=>field.label+': '+field.value).join('\n'),
    submission:JSON.stringify({formId:'imported-'+slug(file.form,'form-'+(number+1)),formName:file.form+' (from the old website)',page:page.slice(0,2000),fields,imported:{from,...(site?{site}:{}),record:value}})})
  }
 }
 if(!rows.length&&!unreadable)throw Error('These files have column names but no inquiries.')
 const sorted=rows.map(row=>row.received).sort()
 return {rows,summary:{from,count:rows.length,spam:0,unreadable,people:0,sha256:sha256(JSON.stringify(rows)),...(sorted.length?{first:sorted[0],last:sorted.at(-1)}:{}),forms}}
}
