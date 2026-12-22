/** The owner opens the signed claim and finishes the ordinary first-run form. */
export default async function initialize({request,origin,claim,displayName,returnTo}){
 const post=(path,headers,body)=>request(origin+path,{method:'POST',redirect:'manual',headers:{Origin:origin,...headers},body})
 const claimed=await post(claim.path,{'Content-Type':'application/json'},JSON.stringify({token:claim.token,displayName,returnTo}))
 const cookie=claimed.headers.getSetCookie().map(value=>value.split(';',1)[0]).join('; ')
 const setup=await post('/setup',{Cookie:cookie,'Content-Type':'application/x-www-form-urlencoded'},'confirm=yes')
 if(claimed.status!==303||setup.status!==303)throw Error('First-run setup refused (HTTP '+claimed.status+', '+setup.status+')')
 return claimed
}
