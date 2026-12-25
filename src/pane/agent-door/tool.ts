import type {ToolContext,ToolDefinition} from '../../modules/agent-door/index.ts'
import type {Route} from './call'
import type {Args,Summary} from './summaries'

export type Schemas=Record<string,{[key:string]:unknown}>
export type Facts=Awaited<ReturnType<ToolDefinition['classify']>>
/** One entry in Pane's tool list, before it becomes a tool of the door. */
export interface Tool{
 name:string;title:string;description:string;scope:string;route:Route;clauses:string[]
 properties?:Schemas;required?:string[]
 /** The exact shapes of a call that all tools of a company share. */
 schemas?:{readonly input:object;readonly output:object}
 readOnly?:boolean;classes?:ToolDefinition['classes'];facts?:(args:Args,ctx:ToolContext)=>Facts|Promise<Facts>
 /** The native input, when it is not the arguments themselves. */
 input?:(args:Args,ctx:ToolContext)=>Args|Promise<Args>;blog?:true
 summary?:Summary;kind?:string;untrusted?:true;/** Brings records in: refused while the owner of a paired Pane has that turned off. */imports?:true;standing?:ToolDefinition['standing'];output?:(result:Args,args:Args,ctx:ToolContext)=>Args|Promise<Args>
 /** One sentence for whoever said yes: what came of it. Without one they read only that the action ran. */
 did?:(result:Args,args:Args,ctx:ToolContext)=>string|Promise<string>
}
export const text=(description:string,extra:object={})=>({type:'string',minLength:1,description,...extra})
export const live:Facts[number]={class:'live',facts:{measure:1,service:'website'}}
export const everyone:Facts[number]={class:'external',facts:{measure:1,counterparty:'public'}}
