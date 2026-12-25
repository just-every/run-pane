import { sha256 } from '../modules/import-kit/src/provenance/identity.ts'
import { csvRows, csvSeparator, originUrl } from './import-wxr'
import { localAt, normalizeTimeZone } from './schedule-time'
import { enquiryId, enquirySummary, type PastEnquiry, type PastEnquirySummary } from './import-enquiries'
import { isAddress } from './visitor-text'

/** Answers people gave on the forms of a website builder or a form service, one CSV
 * for each form. They come alone, or as submissions beside an XML export. Column
 * names are known by habit only, so the sender of a file can name any of them. */
export const inquiriesFormat='inquiries-csv-v1'
type File={form:string;csv:string;date?:string;page?:string;email?:string;name?:string[]}
export type Answers={/** The old service, as people read it later. */from?:string;timeZone?:string;dateOrder?:'month-first'|'day-first';files:File[]}
type Bundle=Partial<Answers>&{format:string;site?:string;enquiries?:PastEnquirySummary}
export const inquiriesShape='{"format":"inquiries-csv-v1","from":"HubSpot forms","site":"https://www.example.com","timeZone":"America/New_York","files":[{"form":"Contact us","csv":"…"}]}'
const maxBytes=8000000

/** Checked before anything is stored, so a file is read whole or refused with its reason. */
export function answerFiles(value:unknown,shape='{"timeZone":"America/New_York","files":[{"form":"Contact","csv":"…"}]}'):Answers{
 const raw=(value??{}) as Record<string,any>,known=(value:object,keys:string[])=>Object.keys(value).every(key=>keys.includes(key)),name=(value:unknown,max=120)=>typeof value==='string'&&!!value.trim()&&value.length<=max
 if(!known(raw,['from','timeZone','dateOrder','files'])||raw.from!==undefined&&!name(raw.from)||raw.dateOrder!==undefined&&!['month-first','day-first'].includes(raw.dateOrder)||!Array.isArray(raw.files)||!raw.files.length||raw.files.length>200)
  throw Error('Send past answers as '+shape+', one file for each form. dateOrder is month-first or day-first.')
 for(const file of raw.files)if(!file||typeof file!=='object'||!known(file,['form','csv','date','page','email','name'])||!name(file.form)||typeof file.csv!=='string'||
  ['date','page','email'].some(key=>file[key]!==undefined&&!name(file[key],1000))||file.name!==undefined&&!(Array.isArray(file.name)&&file.name.length&&file.name.every((part:unknown)=>name(part,1000))))
  throw Error('Each file needs form, the name of its form, and csv, the text of the export. date, page and email may name a column, and name lists the columns of the sender’s name.')
 if(raw.timeZone!==undefined)try{normalizeTimeZone(raw.timeZone)}catch{throw Error('Name the time zone as a place, such as America/New_York.')}
 return raw as Answers
}
export function inquiriesBundle(source:string):Bundle|undefined{
 if(!source.trimStart().startsWith('{')||!source.includes(inquiriesFormat))return undefined
 let raw:any;try{raw=JSON.parse(source)}catch{return undefined}
 if(raw?.format!==inquiriesFormat)return undefined
 const {format,site,enquiries,...answers}=raw
 if(site!==undefined&&!originUrl(site))throw Error('site is the public address of the old website, such as https://www.example.com.')
 if(!enquiries)answerFiles(answers,inquiriesShape)
 return raw
}

const slug=(value:string,otherwise:string)=>value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)||otherwise
const pad=(value:number|string)=>String(value).padStart(2,'0')
/** From the surest name to one that a question of the form could have too. */
const dateColumns=[/^conversion date$/i,/^(?:submitted(?: on| at)?|submission (?:date|time)|date submitted)$/i,/^(?:timestamp|created(?: on| at)?|received(?: on| at)?)$/i,/^(?:date|time)$/i]
/** `2026-03-17 16:40`, `3/17/2026 4:40:09 PM`, `17.03.2026`, with or without its own offset. */
const written=/^(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})(?:[T ,]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(?:([ap])\.?m\.?)?)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})?$/i,epoch=/^\d{13}$/
type Order='month-first'|'day-first'
/** The hour a clock repeats has two instants and the one it skips has none.
 * History takes the first, or the moment the clock moved to. */
function wallInstant(naive:number,zone:string,offsets:Map<number,number>):number{
 const offset=(at:number)=>{const quarter=Math.floor(at/900000)*900000;let known=offsets.get(quarter);if(known===undefined)offsets.set(quarter,known=Date.parse(localAt(quarter,zone)+'Z')-quarter);return known}
 const before=naive-offset(naive-86400000),after=naive-offset(naive+86400000)
 return [before,after].filter(at=>at+offset(at)===naive).sort((a,b)=>a-b)[0]??before
}
/** Since when people still wait. A date starts at midnight in the zone of the old account, or in UTC where the export names none. */
export function sinceInstant(value:unknown,timeZone='UTC'):string{
 const part=typeof value==='string'?/^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value):null,midnight=part?Date.parse(part[1]+'T00:00:00Z'):NaN
 const real=Number.isFinite(midnight)&&new Date(midnight).toISOString().slice(0,10)===part![1],at=!real?NaN:part![2]?Date.parse(part![0]):wallInstant(midnight,normalizeTimeZone(timeZone),new Map())
 if(!Number.isFinite(at))throw Error('openSince is a date such as 2027-02-25, or a moment with its offset such as 2027-02-25T09:00:00-05:00.')
 if(at>Date.now())throw Error('openSince lies in the future. Send the date since when people still wait for an answer. Ask the owner.')
 return new Date(at).toISOString()
}
/** What the dates of one file show about their order. Two orders in one file are no file at all. */
function shownOrder(values:string[],form:string):Order|undefined{
 const parts=values.map(value=>written.exec(value)).filter(part=>part&&part[1].length<4),day=parts.find(part=>+part![1]>12),month=parts.find(part=>+part![3]>12)
 if(day&&month)throw Error('The dates in “'+form+'” do not fit one order of day and month: '+day[0]+' and '+month[0]+'. Write that column as 2026-03-17 16:40 in a copy of the file.')
 return day?'day-first':month?'month-first':undefined
}

/** Reads the CSV files. What the import keeps names the answers only by count
 * and digest, so a person's words live only in the inbox where they can be erased. */
export function inquiriesFromCsv(answers:Answers,oldSite?:string):{rows:PastEnquiry[];summary:PastEnquirySummary}{
 if(new TextEncoder().encode(JSON.stringify(answers.files)).byteLength>maxBytes)throw Error('Move-in accepts up to 8,000,000 bytes of past answers at once. Send the forms one after another.')
 const from=answers.from?.trim()||'Submissions CSV',site=originUrl(oldSite)
 const files=answers.files.map(file=>{
  const form=file.form.trim(),rows=csvRows(file.csv,csvSeparator(file.csv)),header=(rows.shift()??[]).map(value=>value.trim())
  if(!header.length)throw Error('The file for “'+form+'” is empty.')
  // Some services leave out the empty answers at the end of a row.
  const wrong=rows.findIndex(row=>row.length>header.length)
  if(wrong>=0)throw Error('Row '+(wrong+2)+' of “'+form+'” has '+rows[wrong].length+' values for '+header.length+' columns. Send the CSV as it was exported.')
  const columns=' Its columns are: '+header.map(value=>value.slice(0,80)).join(', ').slice(0,2000)+'.'
  const named=(given:string)=>{const at=header.findIndex(value=>value.toLowerCase()===given.trim().toLowerCase());if(at<0)throw Error('“'+form+'” has no column “'+given+'”.'+columns);return at},like=(pattern:RegExp)=>header.findIndex(value=>pattern.test(value))
  const date=file.date!==undefined?named(file.date):dateColumns.map(like).find(at=>at>=0)??-1
  if(date<0)throw Error('“'+form+'” has no column with the date of each answer under a name that Pane knows. Say which one it is, as "date" beside its csv.'+columns)
  const parts=[like(/^first name$/i),like(/^last name$/i)].filter(at=>at>=0)
  return {form,header,rows:rows.map(row=>header.map((_,at)=>(row[at]??'').replace(/\r\n?/g,'\n').trim())),date,page:file.page!==undefined?named(file.page):like(/^conversion page$/i),email:file.email!==undefined?named(file.email):like(/^e-?mail(?: address)?$/i),
   name:file.name?file.name.map(named):parts.length?parts:[like(/^(?:full |your )?name$/i)].filter(at=>at>=0)}
 }).sort((a,b)=>a.form<b.form?-1:a.form>b.form?1:0)
 if(new Set(answers.files.map(file=>file.csv)).size!==files.length)throw Error('Two of these files are the same. Send each file once, under the name of its form.')

 // A file that shows its own order is read so. The others follow it, and what nothing shows is a question for the owner, never a guess.
 const orders=files.map(file=>shownOrder(file.rows.map(row=>row[file.date]),file.form)),shown=[...new Set(orders.filter(order=>order!==undefined))],common=answers.dateOrder??(shown.length===1?shown[0]:undefined)
 if(answers.dateOrder&&shown.some(order=>order!==answers.dateOrder))throw Error('The dates in “'+files[orders.findIndex(order=>order&&order!==answers.dateOrder)].form+'” do not fit '+answers.dateOrder+'. Leave dateOrder out, or correct it.')
 const offsets=new Map<number,number>(),zone=answers.timeZone===undefined?undefined:normalizeTimeZone(answers.timeZone)
 const received=(value:string,where:string,form:string,order:Order|undefined):number=>{
  if(epoch.test(value))return Math.floor(Number(value)/1000)*1000
  const part=written.exec(value),refuse=()=>Error('The date “'+value.slice(0,60)+'” in '+where+' is not readable. Write that column as 2026-03-17 16:40 in a copy of the file, and keep the rest.')
  if(!part)throw refuse()
  const [,first,,middle,last,hour='0',minute='0',second='0',half,offset]=part,yearFirst=first.length===4
  if(yearFirst?last.length>2:first.length>2||last.length!==4)throw refuse()
  if(!yearFirst&&!order)throw Error('Every date in “'+form+'”, such as '+value+', can be read in two ways: month/day or day/month. Ask the owner, and say dateOrder: "month-first" or "day-first".')
  const [year,month,day]=yearFirst?[first,middle,last]:order==='day-first'?[last,middle,first]:[last,first,middle]
  const at=Date.parse(year+'-'+pad(month)+'-'+pad(day)+'T'+pad(half?+hour%12+(/p/i.test(half)?12:0):hour)+':'+minute+':'+second.padStart(2,'0')+'Z')
  if(half&&(+hour<1||+hour>12)||!Number.isFinite(at)||new Date(at).getUTCDate()!==+day)throw refuse()
  if(offset)return /^[+-]/.test(offset)?at-(offset[0]==='-'?-1:1)*(+offset.slice(1,3)*60+ +offset.slice(-2))*60000:at
  if(!zone)throw Error('These dates carry no time zone. Say timeZone, the zone the old service’s account is set to, such as America/New_York. Ask the owner; a wrong zone moves every date.')
  const seconds=at%60000;return wallInstant(at-seconds,zone,offsets)+seconds
 }

 const rows:PastEnquiry[]=[],seen=new Set<string>(),forms:Record<string,number>={},taken=new Map<string,{form:string;count:number;before:number}>()
 let unreadable=0;const unreadableRows:string[]=[]
 for(const [number,file] of files.entries()){
  const keys=new Set<string>(),columns=file.header.map((label,n)=>{const plain=slug(label,'column-'+(n+1));let key=plain;for(let more=2;keys.has(key);more++)key=plain+'-'+more;keys.add(key);return {key,label:label||'Column '+(n+1)}})
  const own=new Map<string,number>(),mails=file.header.flatMap((label,at)=>/e-?mail/i.test(label)?[at]:[])
  for(const [n,row] of file.rows.entries()){
   const value=row[file.date],fields=columns.flatMap((column,at)=>at===file.date||at===file.page||!row[at]?[]:[{...column,type:'text',value:row[at]}])
   // The title of the page a form stood on is kept, but nobody wrote it: a row with nothing else holds no answer.
   if(!value||fields.every(field=>/^(?:conversion|page) title$/i.test(field.label))){unreadable++;if(unreadableRows.length<20)unreadableRows.push(file.form+', row '+(n+2)+(value?': no answer':': no date'));continue}
   const at=received(value,'row '+(n+2)+' of “'+file.form+'”',file.form,orders[number]??common)
   // The column for it, else one that speaks of email, else the only address in the row. Of several others none is chosen.
   const addresses=[...new Set(fields.map(field=>field.value).filter(isAddress))],email=[file.email,...file.email<0?mails:[]].map(column=>row[column]??'').find(isAddress)??(file.email<0&&addresses.length===1?addresses[0]:'')
   const page=file.page<0?'':row[file.page]
   let path=page;try{path=new URL(page).pathname}catch{/* Kept as it is written. */}
   // An export has no number of its own. Where the file names the page, the sender and the minute tell answers apart, so
   // an answer that was edited since is still the same one. Without a page the row itself does, whatever questions the
   // form gained since. The order tells a double press apart, so it stays two, and a later export adds nothing twice.
   const same=file.page<0?'row\n'+value+'\n'+fields.map(field=>field.label+': '+field.value).sort().join('\n')
    :new Date(at).toISOString().slice(0,16)+'\n'+(email.toLowerCase()||sha256(JSON.stringify(fields.map(field=>field.value))))+'\n'+path
   const count=(own.get(same)??0)+1;own.set(same,count)
   const other=taken.get(same),before=other&&other.form!==file.form?other.before+other.count:other?.before??0
   taken.set(same,{form:file.form,before,count:Math.max(count,other?.form===file.form?other.count:0)})
   const id=enquiryId('inquiries-csv:'+same+'\n'+(before+count))
   // Two files of one form may overlap.
   if(seen.has(id))continue
   seen.add(id);forms[file.form]=(forms[file.form]??0)+1
   rows.push({id,name:file.name.map(column=>row[column]).filter(Boolean).join(' ').slice(0,200)||'No name given',email,received:new Date(at).toISOString(),status:'closed',
    message:file.form+' (from the old website)\n'+fields.map(field=>field.label+': '+field.value).join('\n'),
    submission:JSON.stringify({formId:'imported-'+slug(file.form,'form-'+(number+1)),formName:file.form+' (from the old website)',page:page.slice(0,2000),fields,imported:{from,...(site?{site}:{}),record:value}})})
  }
 }
 if(!rows.length&&!unreadable)throw Error('These files have column names but no answers.')
 return {rows,summary:enquirySummary(rows,forms,unreadable,0,from,unreadableRows)}
}
