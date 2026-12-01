import { paneRoles, type PaneRole } from '../roles'
import { escape, hidden, key } from './kit'

export type TeamMember = {id:string;display_name:string;role:string;status:string;roles:string|null}
const labels:Record<PaneRole,string> = {
 editor:'Editor', author:'Author', 'comment-moderator':'Comment moderator', inbox:'Inbox', reporting:'Reporting'
}
const choices = (selected:PaneRole[] = []) => paneRoles.map(role =>
 `<label><input type="checkbox" name="roles" value="${role}"${selected.includes(role)?' checked':''}> ${labels[role]}</label>`).join('')

export function teamSettings(people:TeamMember[]) {
 const assignments=people.filter(person=>person.role==='member'&&['active','invited'].includes(person.status)).map(person=>
  `<details><summary>${escape(person.display_name)} · ${escape(person.status)}</summary><form method="post" action="/app/roles/set" class="edit-form">${key()}${hidden('operatorId',person.id)}<p>${person.roles===null?'This member currently has legacy read-only access.':''} Saving with every box cleared removes all content permissions.</p><fieldset><legend>Pane roles</legend>${choices(JSON.parse(person.roles??'[]'))}</fieldset><button type="submit" class="secondary">Save roles</button></form></details>`).join('')
 return `<h1>Team access</h1><section class="card"><h2>Invite a teammate</h2><p>Choose at least one role. Inbox lets a teammate manage inquiries, send replies and download submissions.</p><form method="post" action="/app/roles/invite" class="edit-form">${key()}<label>Name<input name="displayName" required maxlength="120"></label><label>Email<input name="email" type="email" required maxlength="254"></label><fieldset><legend>Pane roles</legend>${choices()}</fieldset><button type="submit" class="secondary">Send invitation</button></form></section><section class="card"><h2>Member assignments</h2>${assignments||'<p>No active or invited members.</p>'}</section>`
}
