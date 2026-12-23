// Private Miniflare service bound to this fixture's D1. Keep the loops next
// to D1 instead of crossing the synchronous Node proxy for each prepare,
// bind and statement method lookup. The application has no route to it.
import { createPortability } from '@runeditrun/rer/modules/portability'
import { productPolicy } from '../scripts/pane-policy.mjs'

export default {
 async fetch(request,{DB:db}) {
  const input=await request.json()
  if(input.action==='migrate') {
   // Preserve one transaction per migration and the caller's upgrade boundary.
   for(const queries of input.batches)await db.batch(queries.map(sql=>db.prepare(sql)))
   return new Response(null)
  }

  // A table of a later release, which an earlier one neither had nor named.
  const policy=input.without?{...productPolicy,includeTables:productPolicy.includeTables.filter(name=>name!==input.without)}:productPolicy
  const {exports,imports}=await createPortability({db,policy})
  if(input.action==='export') {
   const id=await exports.create()
   while((await exports.advance(id,{maxParts:100})).phase==='building'){}
   return new Response(await exports.download(id))
  }
  if(input.action==='stage'||input.action==='restore') {
   const id=await imports.create(input.manifest)
   for(const part of input.parts)await imports.uploadPart(id,part.index,part)
   if(input.action==='stage')return Response.json(id)
   return Response.json(await imports.finalize(id,input.options))
  }
  if(input.action==='finalize')return Response.json(await imports.finalize(input.id,input.options))
  throw Error('Unknown fixture action')
 }
}
