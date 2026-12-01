export async function readBoundedBody(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> {
 if (Number(request.headers.get('content-length') ?? 0) > limit) throw Error('Request body is too large.')
 const reader = request.body?.getReader()
 const chunks: Uint8Array[] = []
 let size = 0
 if (reader) {
  while (true) {
   const {done, value} = await reader.read()
   if (done) break
   size += value.length
   if (size > limit) {
    await reader.cancel()
    throw Error('Request body is too large.')
   }
   chunks.push(value)
  }
 }
 const bytes = new Uint8Array(size)
 let offset = 0
 for (const chunk of chunks) {
  bytes.set(chunk, offset)
  offset += chunk.length
 }
 return bytes
}
