// Eight million bytes of XML grow when they are written as JSON text.
const limit=13000000
/** A gzip body, unpacked no further than the largest export this door accepts. */
export async function packedJson(request:Request):Promise<any>{
 if(!request.body)throw Error('Send a JSON body.')
 const reader=request.body.pipeThrough(new DecompressionStream('gzip')).getReader(),decoder=new TextDecoder()
 let text='',size=0
 for(;;){
  const {done,value}=await reader.read()
  if(done)break
  size+=value.byteLength
  if(size>limit){await reader.cancel();throw Error('The export is larger than 8 MB. Take entries that can stay behind, such as old spam, out of a copy of the file.')}
  text+=decoder.decode(value,{stream:true})
 }
 return JSON.parse(text+decoder.decode())
}
