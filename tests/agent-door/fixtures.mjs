const journeys=['autonomous','held','blocked:external','blocked:live','blocked:commitment','blocked:sensitive']

/** One company website for the agent door conformance, written and published by its owner through Pane's own commands. */
export default async function agentDoorFixtures({request,origin,cookie,database,scheduled,tool,phase}){
 const owner=async(path,input)=>{
  const response=await request(origin+'/api/pane/'+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(input)}),text=await response.text()
  if(response.status!==200)throw Error('Owner '+path+' refused (HTTP '+response.status+') '+text)
  return JSON.parse(text)
 }
 const agent=async(name,args,write=true)=>{
  const answer=await tool(name,write?{...args,idempotency_key:crypto.randomUUID()}:args)
  if(answer.result?.structuredContent===undefined||answer.result.isError)throw Error(name+' refused '+JSON.stringify(answer.result??answer.status))
  return answer.result.structuredContent
 }
 const mark=crypto.randomUUID().slice(0,8),later=new Date(Math.ceil(Date.now()/60000)*60000+30*86400000).toISOString()
 const business={hours:['','09:00-17:00','09:00-17:00','09:00-17:00','09:00-17:00','09:00-17:00',''],prices:[{label:'Up to 20 windows',cents:24000}],
  phone:'6085550142',street:'418 Harrow Lane',city:'Madison',region:'WI',postal:'53703',country:'US'}
 const site={schemaVersion:1,name:'Harrow Lane Window Care',description:'Window cleaning in Madison.',pages:[
  {slug:'home',title:'Clear windows '+mark,body:'We clean windows for homes across Madison.',business},
  {slug:'contact',title:'Contact us',body:'Tell us about your home.'}],
  blogs:[{id:'news',title:'Notes',prefix:'notes'}],
  collections:[{id:'offers',prefix:'offers',title:'Offers',fields:[{id:'details',label:'Details',type:'text'}],items:[{id:'spring',slug:'spring',title:'Spring clean',values:{details:'Two visits.'}}]}]}
 // The first round removes what an earlier phase published and offers redirects for it. The second leaves the offers unused.
 let live
 for(let round=0;round<2;round++){
  ({id:live}=await owner('prepare',{site}))
  await owner('publish',{revision:live})
 }

 const db=await database('DB')
 await owner('sales-tool',{address:'https://crm.example.com/in',secret:'synthetic-sales-secret-1'})

 // A post this agent dated earlier is already public. Pane's own schedule put it there.
 let dated='missing',posted=live
 if(journeys.includes(phase)){
  const blog='news',{base,version}=await agent('pane.posts.list',{blog},false)
  const saved=await agent('pane.posts.save',{blog,base,version,byline:'Harrow Lane',content:{slug:'first-'+mark,title:'First note',body:'We are open.'}})
  await agent('pane.posts.submit',{blog,id:saved.id,base:saved.base,version:saved.version})
  const target='post:'+saved.id,copy=await agent('pane.posts.date_copy',{blog,target},false)
  const date=await agent('pane.posts.date',{blog,target,version:copy.version,revision:copy.revision,hash:copy.hash,at:new Date(Date.now()+1000).toISOString()})
  await new Promise(resolve=>setTimeout(resolve,1100))
  await scheduled()
  ;[{resultRevision:dated}]=(await agent('pane.posts.dates',{blog,id:date.id},false)).dates
  posted=dated
 }

 // The connected sales tool takes what arrives from now on. Nothing is sent before the journey asks.
 const inquiries=[]
 for(const [index,name] of ['Marta Oyelaran','Ilse Brandt','Ravi Anand'].entries()){
  const id=crypto.randomUUID();inquiries.push(id)
  await db.prepare('INSERT INTO pane_messages(id,name,email,message,created_at) VALUES(?,?,?,?,?)').bind(id,name,mark+index+'@example.test','How much for 18 windows?',new Date(Date.now()-index*1000).toISOString()).run()
 }
 return {values:{site:{live:posted,site:{...site,name:'Harrow Lane Windows'},later,posted:dated,slug:'offer-'+mark,post:'second-'+mark,inquiries,
  source:JSON.stringify({...site,name:'Imported '+mark}),from:new Date(Date.now()-86400000).toISOString().slice(0,10),to:new Date().toISOString().slice(0,10)}}}
}
