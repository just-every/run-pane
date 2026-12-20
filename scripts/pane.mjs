#!/usr/bin/env node
import { readFile, open } from 'node:fs/promises'
import { constants } from 'node:fs'
// Session credentials stay in a private file and never in command arguments.
const [command,...args]=process.argv.slice(2),options={}
for(let i=0;i<args.length;i+=2) {
 if(!args[i]?.startsWith('--')||!args[i+1])throw Error('Expected --flag value')
 const flag=args[i].slice(2)
 if(command==='outcomes'&&(!['origin','session-file','token-file','from','to','breakdown'].includes(flag)||Object.hasOwn(options,flag)))throw Error('Expected unique outcomes options. Use --from YYYY-MM-DD --to YYYY-MM-DD for a UTC window.')
 options[flag]=args[i+1]
}
if(command==='outcomes'&&!!options.from!==!!options.to)throw Error('Supply both --from and --to for an inclusive UTC window.')
if(command==='outcomes'&&options.breakdown!==undefined&&options.breakdown!=='device')throw Error('Use --breakdown device.')
const routes={outcomes:'/outcomes','ai-history':'/ai/history',posts:'/posts','post-save':'/posts/save','post-submit':'/posts/submit','ai-propose':'/ai/propose','ai-decide':'/ai/decide','ai-undo':'/ai/undo',status:'',prepare:'/prepare',publish:'/publish',rollback:'/rollback','import-crawl-challenge':'/import/crawl-challenge','import-crawl':'/import/crawl','import-plan':'/import/dry-run','import-apply':'/import/apply','import-undo':'/import/undo',erase:'/messages/erase',pages:'/pages',collections:'/collections'}
if(!(command in routes)||!options.origin||(!options['session-file']&&!options['token-file'])||(options['session-file']&&options['token-file']))throw Error('Usage: node scripts/pane.mjs status|outcomes|prepare|posts|post-save|post-submit|ai-propose|ai-decide|ai-undo|ai-history|publish|rollback|import-crawl-challenge|import-crawl|import-plan|import-apply|import-undo|erase --origin URL --session-file PRIVATE_FILE (or --token-file PRIVATE_FILE) [--input FILE] [--revision ID] [--fingerprint HASH] [--job ID] [--id ID] [--from YYYY-MM-DD --to YYYY-MM-DD] [--breakdown device]')
const origin=new URL(options.origin)
if(origin.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(origin.hostname))throw Error('Use HTTPS or loopback.')
const file=await open(options['session-file']??options['token-file'],constants.O_RDONLY|(constants.O_NOFOLLOW??0))
let credential
try {
 const info=await file.stat()
 if(!info.isFile()||(info.mode&0o777)!==0o600||(process.getuid&&info.uid!==process.getuid()))throw Error('Credential file must be owned by you, regular and mode 0600.')
 credential=(await file.readFile('utf8')).trim()
 if(!credential||/[\r\n\0]/.test(credential))throw Error('Invalid credential file.')
}finally{await file.close()}
const authorization=options['token-file']?{Authorization:'Bearer '+credential}:{Cookie:credential}
const read=['status','outcomes','pages','collections','posts','ai-history'].includes(command)
let body={revision:options.revision,fingerprint:options.fingerprint,job:options.job,id:options.id}
if(options.input){const value=await readFile(options.input,'utf8');if(command.startsWith('import-crawl'))body=JSON.parse(value);else if(command==='prepare')body.site=JSON.parse(value);else if(command.startsWith('post-')||command.startsWith('ai-'))body=JSON.parse(value);else body.source=value}
const target=new URL('/api/pane'+(routes[command]??''),origin)
if(command==='outcomes'&&options.breakdown)target.searchParams.set('breakdown',options.breakdown)
if(command==='outcomes'&&options.from){
 target.searchParams.set('from',options.from)
 target.searchParams.set('to',options.to)
}
if(command==='ai-history'&&options.post)target.searchParams.set('post',options.post)
const response=await fetch(target,{method:read?'GET':'POST',headers:{...authorization,Origin:origin.origin,'Content-Type':'application/json'},body:read?undefined:JSON.stringify(body),redirect:'error'})
const value=await response.json()
// Older Workers silently return lifetime results for any query.
if(response.ok&&command==='outcomes'&&options.from&&
 (value.window?.from!==options.from||value.window?.to!==options.to||value.window?.timeZone!=='UTC'))throw Error('The Worker did not confirm the requested UTC window.')
if(response.ok&&command==='outcomes'&&options.breakdown&&value.breakdown!==options.breakdown)throw Error('The Worker did not confirm the requested device breakdown.')
console.log(JSON.stringify(value,null,2))
if(!response.ok)process.exitCode=1
