/** The company's sales tool, and the address lookup Pane makes before it sends anything there. */
export default {async fetch(request){
 const url=new URL(request.url)
 if(url.hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:url.searchParams.get('type')==='A'?[{name:url.searchParams.get('name'),type:1,data:'93.184.216.34'}]:[]})
 return url.pathname==='/in/outcomes'?new Response(null,{status:404}):Response.json({linked:false},{status:201})
}}
