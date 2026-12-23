import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { csvRows } from './import-wxr'
import { enquiryId, enquirySummary, type PastEnquiry, type PastEnquirySummary } from './import-enquiries'

/** One form's past submissions, as the old website's CSV gives them. */
export type FormSubmissions={form:string;csv:string}
export type SubmissionFiles={files:FormSubmissions[];timeZone?:string}

const dateColumn=/^(?:submitted(?: on| at)?|submission (?:date|time)|date(?: submitted)?|timestamp|time|created(?: on| at)?|received(?: on| at)?)$/i
const written=/^(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})(?:[T ,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*([ap]m)?)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i
const address=/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/

/** The moment a wall clock in a time zone showed. An hour that never was moves on; one that came twice is the first. */
function zoned(local:number,timeZone:string):number{
 const shown=(at:number)=>{const part=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}).formatToParts(at).map(({type,value})=>[type,Number(value)]));return Date.UTC(part.year,part.month-1,part.day,part.hour,part.minute,part.second)}
 const early=local-(shown(local-86400000)-(local-86400000)),late=local-(shown(local+86400000)-(local+86400000))
 return shown(early)===local?early:late
}
/** All dates of one file in one reading. Two readings are a question for the owner, never a guess. */
function dates(values:string[],form:string,timeZone?:string):(number|undefined)[]{
 const parts=values.map(value=>written.exec(value.trim())),slashed=parts.filter(part=>part&&part[1].length<4)
 const dayFirst=slashed.some(part=>Number(part![1])>12),monthFirst=slashed.some(part=>Number(part![3])>12)
 if(dayFirst&&monthFirst)throw Error('The dates in '+form+' mix day/month and month/day. Write them as 2031-04-17 09:30 in a copy of the file.')
 if(slashed.length&&!dayFirst&&!monthFirst)throw Error('Nothing in '+form+' shows whether its dates are month/day or day/month. Ask the owner and write them as 2031-04-17 09:30 in a copy of the file.')
 return parts.map(part=>{
  if(!part)return undefined
  const [,first,,middle,last,hour='0',minute='0',second='0',half,zone]=part
  const [year,month,day]=first.length===4?[first,middle,last]:dayFirst?[last,middle,first]:[last,first,middle]
  const hours=half?Number(hour)%12+(/p/i.test(half)?12:0):Number(hour),local=Date.UTC(Number(year),Number(month)-1,Number(day),hours,Number(minute),Number(second))
  if(year.length!==4||new Date(local).getUTCMonth()+1!==Number(month)||new Date(local).getUTCDate()!==Number(day)||hours>23)return undefined
  if(zone)return /^[+-]/.test(zone)?local-(zone[0]==='-'?-1:1)*(Number(zone.slice(1,3))*60+Number(zone.slice(-2)))*60000:local
  if(!timeZone)throw Error('The dates in '+form+' name no time zone. Ask the owner which one the old service showed and send it as timeZone, such as America/New_York.')
  return zoned(local,timeZone)
 })
}
/** Checked before anything is stored, so a file is read whole or refused with its reason. */
export function submissionFiles(value:unknown):SubmissionFiles{
 const {files,timeZone,...rest}=(value??{}) as Record<string,any>
 if(!Array.isArray(files)||!files.length||files.length>50||Object.keys(rest).length||files.some(file=>typeof file?.form!=='string'||!file.form.trim()||file.form.length>120||typeof file.csv!=='string'||Object.keys(file).some(key=>!['form','csv'].includes(key))))throw Error('Send submissions as {"timeZone":"America/New_York","files":[{"form":"Contact","csv":"…"}]}, one file for each form.')
 if(timeZone!==undefined){try{new Intl.DateTimeFormat('en-US',{timeZone})}catch{throw Error('Name the time zone as a place, such as America/New_York.')}}
 return {files,timeZone}
}
export function pastSubmissions({files,timeZone}:SubmissionFiles,site:string):{rows:PastEnquiry[];summary:PastEnquirySummary}{
 const rows:PastEnquiry[]=[],forms:Record<string,number>={},seen=new Map<string,number>();let unreadable=0
 for(const {form,csv} of files){
  const table=csvRows(csv),header=(table.shift()??[]).map(name=>name.trim()),date=header.findIndex(name=>dateColumn.test(name))
  if(date<0)throw Error(form+' has no column with the date of each submission. Its columns are: '+header.join(', ').slice(0,300)+'. Name the right one “Submitted On” in a copy of the file.')
  const times=dates(table.map(row=>row[date]??''),form,timeZone),column=(pattern:RegExp)=>header.findIndex((name,index)=>index!==date&&pattern.test(name))
  const first=column(/^first name$/i),last=column(/^last name$/i),name=column(/^(?:(?:your|full) )?name$/i),mail=column(/e-?mail/i),slug=form.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'form'
  for(const [index,row] of table.entries()){
   const fields=header.map((label,at)=>({key:'column-'+(at+1),label:label||'Column '+(at+1),type:'text',value:(row[at]??'').trim()})).filter((field,at)=>at!==date&&field.value),at=times[index]
   if(at===undefined||!fields.length||row.length>header.length){unreadable++;continue}
   const received=new Date(at).toISOString(),email=address.test(row[mail]?.trim()??'')?row[mail].trim():fields.find(field=>address.test(field.value))?.value??''
   // The same bytes in a later file are the same submission, whatever columns the form gained since.
   const same=row[date].trim()+'\n'+fields.map(field=>field.label+':'+field.value).sort().join('\n'),again=seen.get(same)??0;seen.set(same,again+1)
   forms[form]=(forms[form]??0)+1
   rows.push({id:enquiryId('submission:'+sha256(same)+(again?':'+again:'')),name:(name>=0?row[name]??'':[row[first],row[last]].filter(Boolean).join(' ')).trim().slice(0,200)||'No name given',email,received,status:'closed',
    message:form+' (from the old website)\n'+fields.map(field=>field.label+': '+field.value).join('\n'),
    submission:JSON.stringify({formId:'imported-'+slug,formName:form+' (from the old website)',page:'',fields,imported:{from:'Submissions CSV',site,record:row[date].trim()}})})
  }
 }
 return {rows,summary:enquirySummary(rows,forms,unreadable,0)}
}
