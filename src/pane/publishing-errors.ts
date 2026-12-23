export class PublishingError extends Error {
 constructor(message:string, public status=409){super(message)}
}

/** Pane's own checks throw a plain Error written for the person who sent the
 * input. Pass those words on, with the place they are about. A database or
 * runtime error is not about the input and stays as it is, for the last catch. */
export function explained(error:unknown,status=400,place=''):unknown{
 return error instanceof Error&&error.name==='Error'&&!(error instanceof PublishingError)&&!error.message.includes('D1_')
  ?new PublishingError(place+error.message,status):error
}
export function written<T>(check:()=>T,place=''):T{
 try{return check()}catch(error){throw explained(error,400,place)}
}

export function onlyFields(value:unknown,allowed:string[],place='The input'){
 if(!value||typeof value!=='object'||Array.isArray(value))throw new PublishingError(`${place} ${value===undefined?'is missing. Send':'must be'} an object with ${allowed.join(', ')}.`,400)
 const other=Object.keys(value).filter(field=>!allowed.includes(field))
 if(other.length)throw new PublishingError((place==='The input'?'':place+': ')+'Unsupported fields for this action: '+other.join(', ').slice(0,200)+'. Allowed here: '+allowed.join(', ')+'.',400)
}
