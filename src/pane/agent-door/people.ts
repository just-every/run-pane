import {operatorAuthPeople,type PeopleAdapter} from '../../modules/agent-door/index.ts'
import {authConfig,operatorAuth,type Bindings} from '../../auth.server'

/** Pane's own operators and sessions. A dev or review session decides nothing,
 * as in Sites → Agent publishing. */
export function panePeople(env:Bindings):PeopleAdapter{
 const base=operatorAuthPeople({db:env.DB,allowList:authConfig(env).allowList,session:request=>operatorAuth(env).getSession(request)})
 return {
  person:id=>base.person(id),
  sponsor:claims=>base.sponsor(claims),
  businessRunningSql:base.businessRunningSql,
  businessMember:person=>base.businessMember!(person),
  businessStopped:base.businessStopped,
  async session(request){
   const session=await operatorAuth(env).getSession(request)
   if(!session||['dev','review'].includes(session.kind))return null
   const person=await base.person(session.operator.id)
   return person?.active?person:null
  },
 }
}
