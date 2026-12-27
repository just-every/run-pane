import { expireRejected } from './rejected-content'
import { wireDatabase } from '@runeditrun/rer/internal/modules/d1-transport/index.mjs'
import { erasureStatements,invalidateTransfersStatements } from '@runeditrun/rer/internal/modules/portability/journal.mjs'
import type { QueuedEnquiry } from './outage'
import { discountSpam } from './outcomes'
import { copiesElsewhere } from './sales-tool'
import { agentErasure } from './agent-door/erasure'
import { forgetRecipient,listsWith } from './form-notices'
import { forgetStop,personStop } from './stops/stops'
import { erasePlaces,lowered,personPlaces,stopWriting,textsAbout } from './places/erasure'
export const personEmail=(value:unknown)=>{
 const email=typeof value==='string'?value.trim().toLowerCase():''
 if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw Error('Enter the person’s complete email address.')
 return email
}
/** Before the messages go, in the same batch. The other tool's message ID leaves
 * the activity record, and erased spam stays out of the outcome counts. */
export const inquiryErasure=(db:Pick<D1Database,'prepare'>,ids:string[])=>[
 db.prepare(`UPDATE pane_activity SET details=json_remove(details,'$.reference')
  WHERE action='inquiry.replied' AND subject IN (SELECT 'enquiry:'||value FROM json_each(?))`).bind(JSON.stringify(ids)),
 ...discountSpam(db,ids),
]
export async function findPersonData(db:D1Database,email:string,queued:QueuedEnquiry[]=[]){
 await expireRejected(db)
 const rejected=(await db.prepare(`SELECT * FROM pane_rejected_content WHERE ${lowered(email,'trim(email)')}=? ORDER BY created_at,id`).bind(email).all<import('./rejected-content').RejectedContent>()).results
 const comments=(await db.prepare('SELECT * FROM pane_comments WHERE email=? ORDER BY created_at,id').bind(email).all<import('./comments').Comment>()).results
 const messages=(await db.prepare(`SELECT * FROM pane_messages WHERE ${lowered(email,'trim(email)')}=? ORDER BY created_at,id`).bind(email).all<Record<string,any>>()).results
 const accounts=(await db.prepare(`SELECT id,email,display_name,role,status,version,created_at FROM oa_operators WHERE ${lowered(email,'trim(email)')}=? ORDER BY id`).bind(email).all<Record<string,any>>()).results
 const ids=JSON.stringify(messages.map(message=>message.id)),people=JSON.stringify(accounts.map(account=>account.id))
 const replies=(await db.prepare('SELECT id,message_id,subject,body,status,created_at FROM pane_inquiry_replies WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY created_at,id').bind(ids).all<Record<string,any>>()).results
 const files=(await db.prepare('SELECT * FROM pane_files WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY id').bind(ids).all()).results
 const fileChunks=(await db.prepare('SELECT * FROM pane_file_chunks WHERE file_id IN (SELECT id FROM pane_files WHERE message_id IN (SELECT value FROM json_each(?))) ORDER BY file_id,position').bind(ids).all()).results
 const activity=(await db.prepare('SELECT sequence,action,subject,created_at FROM pane_activity WHERE actor IN (SELECT value FROM json_each(?)) ORDER BY sequence').bind(people).all()).results
 const roles=(await db.prepare('SELECT operator_id,roles,changed_at FROM pane_roles WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people).all()).results
 const externalIdentities=(await db.prepare('SELECT operator_id,issuer,subject FROM oa_external_identities WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people).all()).results
 const credentials=(await db.prepare('SELECT id,name,operator_id,scopes,created_at,expires_at,revoked_at FROM pane_api_tokens WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people).all()).results
 const sessions=(await db.prepare('SELECT id,operator_id,kind,created_at,expires_at,revoked_at FROM oa_sessions WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people).all()).results
 const signInLinks=(await db.prepare('SELECT id,operator_id,kind,created_at,expires_at,consumed_at,revoked_at FROM oa_tokens WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people).all()).results
 const nativeCredentials=(await db.prepare('SELECT id,operator_id,kind,expires_at,revoked_at FROM oa_credentials WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people).all()).results
 const pending=queued.filter(message=>message.email.trim().toLowerCase()===email)
 const marketingConsents=[...messages.filter(message=>message.marketing_consent).map(message=>JSON.parse(message.marketing_consent) as import('./marketing-consent').MarketingConsent),...pending.flatMap(message=>message.consent?[message.consent]:[])]
 const deliveries=(await db.prepare('SELECT message_id,copies FROM pane_enquiry_deliveries WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY message_id').bind(ids).all<{message_id:string;copies:string}>()).results
 const crmDeliveries=copiesElsewhere(deliveries)
 const downstream=[...crmDeliveries.map(copy=>({service:copy.service,kind:'sales tool',messageId:copy.messageId,status:copy.status,receipt:null})),...messages.flatMap(message=>message.acknowledgment_provider?[{service:String(message.acknowledgment_provider),kind:'acknowledgment',messageId:message.id,status:message.acknowledgment_status,receipt:message.acknowledgment_provider_id??null}]:[])]
 const elsewhere=(await db.prepare(`SELECT substr(subject,9) AS message_id,json_extract(details,'$.reference') AS reference FROM pane_activity
  WHERE action='inquiry.replied' AND subject IN (SELECT 'enquiry:'||value FROM json_each(?)) ORDER BY sequence`).bind(ids).all<{message_id:string;reference:string}>()).results
 downstream.push(...elsewhere.map(row=>({service:'Another tool, reported by an agent',kind:'answer',messageId:row.message_id,status:'reported',receipt:row.reference})))
 const events=await personPlaces(db,email)
 downstream.push(...events.messages.flatMap(mail=>mail.provider?[{service:mail.provider,kind:'message about a place',messageId:mail.message,status:mail.status,receipt:mail.receipt}]:[]))
 const [emailedForms,stop]=await Promise.all([listsWith(db,email),personStop(db,email)])
 return {version:1,email,stop,emailedForms,events,comments,rejected,messages,marketingConsents,files,fileChunks,replies,queued:pending,accounts,roles,externalIdentities,credentials,sessions,signInLinks,nativeCredentials,activity,downstream,downstreamNext:downstream.length?'These services may hold copies. Pane has asked none of them to erase anything: that is still for the owner to do, in each service.':'Pane knows of no copy in another service.',crmDeliveries,notHeld:['Analytics and embed choices are browser-local and are not associated with an email address.','Marketing choices are recorded locally; no subscription is initiated.'+(crmDeliveries.length?' Agreed wording went with the inquiry to the listed sales tool.':' No CRM delivery is recorded.')],retainedAfterErasure:['Value-free message replay receipts and portability tombstones.','Anonymized account placeholder and activity metadata.','A one-way mark of this address, without the address, so that a stop still holds and a stop that arrives later does not bring the address back. It keeps saying that this address was erased here, also when the person writes again and then says stop.',...(events.places.length?['Places on events without name, address, answers or payment references, so that counts and amounts stay right.']:[]),...(events.messages.length?['Whether a message about an event was accepted for a place that names nobody. Its text stays when others got it too and it does not hold this person’s full name or address.']:[])],canErase:!accounts.some(account=>account.role==='owner')}
}
export type PersonPrivacy=Awaited<ReturnType<typeof findPersonData>>
/** All current rows are one guarded D1 batch. A concurrent new record aborts the
 * batch; the owner must rediscover before erasing. Queued IDs are fenced too. */
export async function erasePersonData(db:D1Database,email:string,confirm:unknown,actor:{id:string;version:number;sessionId?:string},queued:QueuedEnquiry[],secret:string){
 if(confirm!=='erase-person-data')throw Error('Confirm erase-person-data explicitly.')
 const found=await findPersonData(db,email,queued)
 if(!found.canErase)throw Error('Transfer ownership before erasing an owner account. Nothing was erased.')
 if(found.rejected.some(row=>row.held))throw Error('Release the legal hold before person erasure. Nothing was erased.')
 const wire=wireDatabase(db),messageIds=[...new Set([...found.rejected.map(row=>row.id),...found.messages.map(row=>row.id),...found.queued.map(row=>row.id)])],ids=JSON.stringify(found.messages.map(row=>row.id)),people=JSON.stringify(found.accounts.map(row=>row.id)),placeIds=found.events.places.map(place=>place.id),texts=await textsAbout(db,found.events.places,email),now=Date.now()
 const statements:any[]=[
  wire.prepare(`UPDATE pane_audit_context SET valid=CASE WHEN
   EXISTS(SELECT 1 FROM oa_operators WHERE id=? AND version=? AND role='owner' AND status='active')
   AND EXISTS(SELECT 1 FROM oa_sessions s JOIN oa_operators o ON o.id=s.operator_id WHERE s.id=? AND s.operator_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.operator_version=o.version AND (s.kind!='oidc' OR EXISTS(SELECT 1 FROM oa_provider_sessions p JOIN oa_auth_settings a ON a.singleton=1 AND a.idp_sign_in=1 AND a.generation=p.generation WHERE p.session_id=s.id)))
   AND NOT EXISTS(SELECT 1 FROM pane_rejected_content WHERE ${lowered(email,'trim(email)')}=? AND held=1)
   AND (SELECT COUNT(*) FROM pane_rejected_content WHERE ${lowered(email,'trim(email)')}=?)=?
   AND NOT EXISTS(SELECT 1 FROM pane_rejected_content WHERE ${lowered(email,'trim(email)')}=? AND id NOT IN (SELECT value FROM json_each(?)))
   AND (SELECT COUNT(*) FROM pane_comments WHERE email=?)=?
   AND NOT EXISTS(SELECT 1 FROM pane_comments WHERE email=? AND id NOT IN (SELECT value FROM json_each(?)))
   AND (SELECT COUNT(*) FROM pane_messages WHERE ${lowered(email,'trim(email)')}=?)=?
   AND NOT EXISTS(SELECT 1 FROM pane_messages WHERE ${lowered(email,'trim(email)')}=? AND id NOT IN (SELECT value FROM json_each(?)))
   AND (SELECT COUNT(*) FROM pane_inquiry_replies WHERE message_id IN (SELECT value FROM json_each(?)))=?
   AND NOT EXISTS(SELECT 1 FROM pane_places WHERE ${lowered(email,'email')}=? AND id NOT IN (SELECT value FROM json_each(?)))
   AND (SELECT COUNT(*) FROM oa_operators WHERE ${lowered(email,'trim(email)')}=?)=?
   AND NOT EXISTS(SELECT 1 FROM oa_operators o JOIN json_each(?) j ON o.id=json_extract(j.value,'$.id') WHERE o.version!=json_extract(j.value,'$.version') OR o.role='owner')
   THEN 1 ELSE 0 END WHERE id=1`).bind(actor.id,actor.version,actor.sessionId??'',actor.id,Date.now(),email,email,found.rejected.length,email,JSON.stringify(found.rejected.map(row=>row.id)),email,found.comments.length,email,JSON.stringify(found.comments.map(row=>row.id)),email,found.messages.length,email,ids,ids,found.replies.length,email,JSON.stringify(placeIds),email,found.accounts.length,JSON.stringify(found.accounts)),
  // Read with the erasure, so a delivery that started since the search is named too.
  wire.prepare('DELETE FROM pane_enquiry_deliveries WHERE message_id IN (SELECT value FROM json_each(?)) RETURNING message_id,copies').bind(ids),
 ]
 for(const id of messageIds)statements.push(...await erasureStatements(wire,'pane_messages',{id}),...await erasureStatements(wire,'pane_enquiry_deliveries',{message_id:id}),wire.prepare('INSERT OR IGNORE INTO pane_erased_messages(id,created_at) VALUES(?,?)').bind(id,new Date(now).toISOString()))
 for(const comment of found.comments)statements.push(...await erasureStatements(wire,'pane_comments',{id:comment.id}),wire.prepare('INSERT OR IGNORE INTO pane_erased_comments(id) VALUES(?)').bind(comment.id))
 for(const file of found.files)statements.push(...await erasureStatements(wire,'pane_files',{id:file.id}))
 for(const chunk of found.fileChunks)statements.push(...await erasureStatements(wire,'pane_file_chunks',{id:chunk.id}))
 for(const reply of found.replies)statements.push(...await erasureStatements(wire,'pane_inquiry_replies',{id:reply.id}))
 // A retained anonymized account/activity row cannot carry a row tombstone: the
 // shared redaction checkpoint refuses older archives while newer ones restore.
 statements.push(...await erasureStatements(wire,'rer_portability_state',{id:1}),...await invalidateTransfersStatements(wire),
  wire.prepare(`DELETE FROM pane_rejected_content WHERE ${lowered(email,'trim(email)')}=?`).bind(email),
  wire.prepare('DELETE FROM pane_comments WHERE email=?').bind(email),
  forgetRecipient(wire as unknown as D1Database,email),
  await forgetStop(wire as unknown as D1Database,email),
  ...inquiryErasure(wire,found.messages.map(row=>row.id)),
  wire.prepare('DELETE FROM pane_messages WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
  wire.prepare('INSERT OR IGNORE INTO pane_anonymized_people(id) SELECT value FROM json_each(?)').bind(people),
  wire.prepare('UPDATE pane_activity SET actor=NULL,agent=NULL WHERE actor IN (SELECT value FROM json_each(?)) OR agent IN (SELECT id FROM pane_api_tokens WHERE operator_id IN (SELECT value FROM json_each(?)))').bind(people,people),
  wire.prepare("UPDATE pane_activity SET subject='erased-person' WHERE subject IN (SELECT 'person:'||value FROM json_each(?))").bind(people),
  wire.prepare("UPDATE pane_inquiry_replies SET actor='erased-person' WHERE actor IN (SELECT value FROM json_each(?))").bind(people),
  wire.prepare("UPDATE oa_operators SET email=id||'@erased.invalid',display_name='Former person',status='inactive' WHERE id IN (SELECT value FROM json_each(?)) AND role!='owner'").bind(people),
  wire.prepare('DELETE FROM oa_provider_session_pins WHERE session_id IN (SELECT id FROM oa_sessions WHERE operator_id IN (SELECT value FROM json_each(?)))').bind(people),
  wire.prepare('DELETE FROM oa_provider_sessions WHERE session_id IN (SELECT id FROM oa_sessions WHERE operator_id IN (SELECT value FROM json_each(?)))').bind(people),
  wire.prepare('DELETE FROM oa_credentials WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people),
  wire.prepare('DELETE FROM oa_step_up_challenges WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people),
  wire.prepare('DELETE FROM oa_external_identities WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people),
  wire.prepare('DELETE FROM pane_roles WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people),
  stopWriting(wire as unknown as D1Database,people,now),
  wire.prepare('DELETE FROM pane_api_tokens WHERE operator_id IN (SELECT value FROM json_each(?))').bind(people),
  wire.prepare('UPDATE oa_sessions SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id IN (SELECT value FROM json_each(?))').bind(now,people),
  wire.prepare('UPDATE oa_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE operator_id IN (SELECT value FROM json_each(?)) OR issuer_id IN (SELECT value FROM json_each(?))').bind(now,people,people),
  ...erasePlaces(wire as unknown as D1Database,found.events.places,texts,now),
  ...await agentErasure(db,secret,[...messageIds,...placeIds,...found.events.receipts.map(row=>row.id),...new Set([...texts,...found.events.messages.map(mail=>mail.message)])],found.accounts.map(row=>row.id),true,{email,names:[...found.messages,...found.events.places].map(row=>row.name)}),
 )
 const crmDeliveries=copiesElsewhere((await wire.batch(statements))[1].results as {message_id:string;copies:string}[])
 return {erasedPlaces:placeIds.length,erasedComments:found.comments.length,erasedMessages:messageIds.length,erasedReplies:found.replies.length,anonymizedAccounts:found.accounts.length,downstream:found.downstream,downstreamNext:found.downstreamNext,crmDeliveries,backupFence:true,retained:found.retainedAfterErasure}
}
