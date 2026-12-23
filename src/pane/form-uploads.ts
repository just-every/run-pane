/** What a visitor can attach to a form. Pane checks the declared type, the file's ending and its first bytes. */
type Format={type:string;endings:string[];start:number[]}
const formats={
 file:{ask:'Choose a PDF file.',help:'PDF only',accepted:[{type:'application/pdf',endings:['.pdf'],start:[0x25,0x50,0x44,0x46,0x2d]}]},
 photo:{ask:'Choose a JPEG or PNG photo.',help:'JPEG or PNG',accepted:[{type:'image/jpeg',endings:['.jpg','.jpeg'],start:[0xff,0xd8,0xff]},{type:'image/png',endings:['.png'],start:[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]}]},
} satisfies Record<string,{ask:string;help:string;accepted:Format[]}>
export type UploadField=keyof typeof formats
export const isUpload=(type:string):type is UploadField=>Object.hasOwn(formats,type)
export const uploadAsk=(type:UploadField)=>formats[type].ask
export const uploadHelp=(type:UploadField)=>formats[type].help+', up to 5 MB. Files are private to the inbox. Choose the file again after an error.'
export const uploadAccept=(type:UploadField)=>formats[type].accepted.flatMap(format=>[format.type,...format.endings]).join(',')
/** The stored type of a file that is what its field asks for. */
export const uploadType=(field:UploadField,file:File,bytes:Uint8Array)=>formats[field].accepted.find(format=>
 file.type===format.type&&format.endings.some(ending=>file.name.toLowerCase().endsWith(ending))&&format.start.every((byte,index)=>bytes[index]===byte))?.type
