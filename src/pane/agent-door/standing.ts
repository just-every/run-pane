import {ToolRefusal,type ToolContext,type ToolDefinition} from '../../modules/agent-door/index.ts'
import {capabilities} from '../roles'
import {refuseClosed,type Grant} from './grants'
import type {Args} from './summaries'

type Kinds=NonNullable<ToolDefinition['standing']>
/** A tool that mails a company's customers. Where company policy names no such mail, the first of each kind waits for
 * the owner, who says yes to that one or to the kind. A call that access in Pane already ended asks nobody. */
const customerMail=(grant:Grant,words:Kinds['words'],kind:(args:Args,ctx:ToolContext)=>string|null|Promise<string|null>):Kinds=>
 ({words,kind:async(args,ctx)=>{await refuseClosed(ctx,grant);return kind(args,ctx)}})

/** Everybody in the inbox wrote to the company first. */
export const answers=customerMail('inbox',{
 'pane.inquiries.reply':'Agents may email an answer to anybody who wrote to the company through its website, also to messages that came along from an earlier website.',
},async(_,ctx)=>{
 if(!(await capabilities(ctx.db,ctx.person as {id:string;role:string})).includes('inbox:write'))
  throw new ToolRefusal('not_permitted','Requires an inbox grant and current inbox assignment.',{next:'Nothing was changed. Ask the owner for the permission or do this step in Pane.'})
 return 'pane.inquiries.reply'
})

const holders='pane.places.message_holders',others='pane.places.message_others'
/** The owner said yes to this very message before, and it did not reach everybody. The rest is the same yes. */
const approvedBefore=`SELECT 1 FROM agent_door_approvals WHERE json_extract(saved,'$.tool')='pane.places.send_message' AND state IN ('executed','uncertain')
 AND json_extract(saved,'$.summary.nativeTarget.id')=?1 AND json_extract(approvals,'$[#-1].yes')='once'`
export const messages=customerMail('places',{
 [holders]:'Agents may email people who have a place on a class or event about that place, such as its joining link, a new time or an open payment. This includes people somebody added to the list by hand. A message can also set the new joining link it is about.',
 [others]:'Agents may email people who wait for a place on a class or event, were offered one or lost theirs, about that place. This includes people somebody added to the list by hand.',
},async({id},ctx)=>{
 const message=await ctx.db.prepare('SELECT who,started_at FROM pane_place_messages WHERE id=?').bind(String(id??'')).first<{who:string;started_at:number|null}>()
 if(message?.started_at&&await ctx.db.prepare(approvedBefore).bind(String(id)).first())return null
 return message&&['place','owing','late'].includes(message.who)?holders:others
})
