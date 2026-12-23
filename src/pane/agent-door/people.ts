import {operatorAuthPeople,type PeopleAdapter} from '../../modules/agent-door/index.ts'
import {authConfig,businessTrust,operatorAuth,type Bindings} from '../../auth.server'

/** Pane's own operators and sessions. A dev or review session decides nothing,
 * as in Sites → Agent publishing. In a local copy the dev session is the owner's. */
export function panePeople(env:Bindings):PeopleAdapter{
 const base=operatorAuthPeople({db:env.DB,allowList:authConfig(env).allowList,session:request=>operatorAuth(env).getSession(request),
  // A key outlives the session that makes it. Whoever mail can reach confirms first.
  provenNow:request=>operatorAuth(env).provenWhereMailReaches!(request)})
 const powerless=env.AUTH_LOCAL==='true'?['review']:['dev','review']
 return {
  person:id=>base.person(id),
  accessVersion:id=>base.accessVersion!(id),
  sponsor:claims=>base.sponsor(claims),
  businessRunningSql:base.businessRunningSql,
  businessMember:person=>base.businessMember!(person),
  businessStopped:base.businessStopped,
  provenNow:base.provenNow,
  // Where a Business opens this installation, a yes needs a session the person opened. Elsewhere there is no other kind.
  ...(businessTrust(env)?{provesPerson:(request:Request)=>operatorAuth(env).provesPerson!(request)}:{}),
  async session(request){
   const session=await operatorAuth(env).getSession(request)
   if(!session||powerless.includes(session.kind))return null
   const person=await base.person(session.operator.id)
   return person?.active?person:null
  },
 }
}
