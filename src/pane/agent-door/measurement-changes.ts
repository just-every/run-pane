// What a new version changes about counting visits. A preview never loads analytics, so a person reads it here.
import {goalTypeName,type Goal} from '../goals'
import type {Site} from '../model'

const counts=({type,page,target}:Goal)=>`${goalTypeName(type)}${target?' to '+target:''}${page?' on page '+page:' on every page'}`
const vane=(site:Site|undefined)=>site?.analytics?.vane?`${site.analytics.vane.origin}, site ${site.analytics.vane.site}`:'nothing'
const google=(site:Site|undefined)=>site?.analytics?.ga4??'nothing'

export function measurementChanges(old:Site|undefined,now:Site):string[]{
 const before=new Map(old?.goals?.map(goal=>[goal.id,goal])),kept=new Set(now.goals?.map(goal=>goal.id))
 return [
  ...(vane(old)===vane(now)?[]:[`Vane counts visits: ${vane(old)} → ${vane(now)}. Its script runs on every public page.`]),
  ...(google(old)===google(now)?[]:[`Google Analytics: ${google(old)} → ${google(now)}`]),
  ...(now.goals??[]).flatMap(goal=>{const was=before.get(goal.id);return !was?[`New goal: ${goal.name}, ${counts(goal)}`]:was.name===goal.name&&counts(was)===counts(goal)?[]:[`Goal ${goal.name}: ${was.name}, ${counts(was)} → ${counts(goal)}`]}),
  ...(old?.goals??[]).filter(goal=>!kept.has(goal.id)).map(goal=>'Goal no longer counted: '+goal.name)]
}
