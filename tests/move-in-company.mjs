// Tamarack Hearth & Chimney, an invented company that moves from WordPress.
// Everything here is made up. `node tests/move-in-company.mjs DIR` writes the
// three files its WordPress would give: the All content export (WXR 1.2), the
// Redirection plug-in's CSV and Flamingo's inbound CSV. Same bytes every run.
//
// Who works there: Ingrid Solheim owns it. Marcus Bellweather runs the office,
// the website and every enquiry. Rosa Quispe is lead sweep and writes the posts.
// Eero Lahti sweeps and takes the pictures. Jody Pruitt did the books and left;
// her login still wrote six posts.
// What nobody wrote down: Marcus answers from Gmail and never touches Flamingo,
// so an answered enquiry looks the same as an open one. Rosa schedules posts for
// 8 on a Wednesday. The truck magnet says /book and the fridge magnet /safety.pdf.
// Nobody knows what [season_banner] and [crew_hours] print or who added them.
import {mkdir,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {posts as topics,pages as pageCopy,guide} from './move-in-copy.mjs'

export const old='https://www.tamarackhearth.example'
export const people={owner:'Ingrid Solheim',office:'Marcus Bellweather',lead:'Rosa Quispe',sweep:'Eero Lahti',left:'Jody Pruitt'}
// Moving day is Thursday 30 September 2032. Duluth, Minnesota is UTC-5 then.
export const movingDay=Date.parse('2032-09-30T09:00:00-05:00')
export const scheduled={title:'What we found in the first fifty flues this fall',slug:'first-fifty-flues',at:'2032-10-06T13:00:00Z'}

const cdata=value=>'<![CDATA['+String(value).replaceAll(']]>',']]]]><![CDATA[>')+']]>'
const bytes=value=>Buffer.byteLength(value)
const php=value=>value===null?'N;':typeof value==='number'?`i:${value};`:typeof value==='string'?`s:${bytes(value)}:"${value}";`
 :`a:${Object.keys(value).length}:{${Object.entries(value).map(([key,item])=>php(/^\d+$/.test(key)?Number(key):key)+php(item)).join('')}}`
const summer=ms=>{const d=new Date(ms),y=d.getUTCFullYear(),sunday=(month,nth)=>{const first=new Date(Date.UTC(y,month,1)).getUTCDay();return Date.UTC(y,month,1+(7-first)%7+7*(nth-1),8)};return ms>=sunday(2,2)&&ms<sunday(10,1)-3600000}
const offset=ms=>summer(ms)?-5:-6
const stamp=ms=>new Date(ms).toISOString().slice(0,19).replace('T',' ')
const local=ms=>stamp(ms+offset(ms)*3600000)
const iso=ms=>local(ms).replace(' ','T')+(summer(ms)?'-05:00':'-06:00')
/** The same small sequence on every run. */
function sequence(seed){let state=seed;return max=>{state=(state*48271)%2147483647;return state%max}}

let id=100
const next=()=>id+=3
function item({title,link,author='marcus',at,modified=at,postId=next(),name='',status='publish',parent=0,order=0,type,password='',content='',excerpt='',terms=[],meta={},comments=[],attachment}){
 const dated=status!=='draft'&&status!=='pending'
 return `\t<item>\n\t\t<title>${cdata(title)}</title>\n\t\t<link>${link}</link>\n\t\t<pubDate>${dated?new Date(at).toUTCString().replace('GMT','+0000'):''}</pubDate>\n\t\t<dc:creator>${cdata(author)}</dc:creator>\n\t\t<guid isPermaLink="false">${old}/?${type==='page'?'page_id':type==='post'?'p':'post_type='+type+'&#038;p'}=${postId}</guid>\n\t\t<description></description>\n\t\t<content:encoded>${cdata(content)}</content:encoded>\n\t\t<excerpt:encoded>${cdata(excerpt)}</excerpt:encoded>\n\t\t<wp:post_id>${postId}</wp:post_id>\n\t\t<wp:post_date>${cdata(local(at))}</wp:post_date>\n\t\t<wp:post_date_gmt>${cdata(dated?stamp(at):'0000-00-00 00:00:00')}</wp:post_date_gmt>\n\t\t<wp:post_modified>${cdata(local(modified))}</wp:post_modified>\n\t\t<wp:post_modified_gmt>${cdata(stamp(modified))}</wp:post_modified_gmt>\n\t\t<wp:comment_status>${cdata(type==='post'?'open':'closed')}</wp:comment_status>\n\t\t<wp:ping_status>${cdata('closed')}</wp:ping_status>\n\t\t<wp:post_name>${cdata(name)}</wp:post_name>\n\t\t<wp:status>${cdata(status)}</wp:status>\n\t\t<wp:post_parent>${parent}</wp:post_parent>\n\t\t<wp:menu_order>${order}</wp:menu_order>\n\t\t<wp:post_type>${cdata(type)}</wp:post_type>\n\t\t<wp:post_password>${cdata(password)}</wp:post_password>\n\t\t<wp:is_sticky>0</wp:is_sticky>\n`
  +(attachment?`\t\t<wp:attachment_url>${cdata(attachment)}</wp:attachment_url>\n`:'')
  +terms.map(([domain,slug,label])=>`\t\t<category domain="${domain}" nicename="${slug}">${cdata(label)}</category>\n`).join('')
  +Object.entries(meta).map(([key,value])=>`\t\t<wp:postmeta>\n\t\t<wp:meta_key>${cdata(key)}</wp:meta_key>\n\t\t<wp:meta_value>${cdata(value)}</wp:meta_value>\n\t\t</wp:postmeta>\n`).join('')
  +comments.map(comment=>`\t\t<wp:comment>\n\t\t\t<wp:comment_id>${comment.id}</wp:comment_id>\n\t\t\t<wp:comment_author>${cdata(comment.name)}</wp:comment_author>\n\t\t\t<wp:comment_author_email>${cdata(comment.email)}</wp:comment_author_email>\n\t\t\t<wp:comment_author_url></wp:comment_author_url>\n\t\t\t<wp:comment_author_IP>${cdata('203.0.113.'+comment.id%250)}</wp:comment_author_IP>\n\t\t\t<wp:comment_date>${cdata(local(comment.at))}</wp:comment_date>\n\t\t\t<wp:comment_date_gmt>${cdata(stamp(comment.at))}</wp:comment_date_gmt>\n\t\t\t<wp:comment_content>${cdata(comment.text)}</wp:comment_content>\n\t\t\t<wp:comment_approved>${cdata(comment.state)}</wp:comment_approved>\n\t\t\t<wp:comment_type>${cdata('comment')}</wp:comment_type>\n\t\t\t<wp:comment_parent>${comment.parent}</wp:comment_parent>\n\t\t\t<wp:comment_user_id>0</wp:comment_user_id>\n\t\t</wp:comment>\n`).join('')
  +'\t</item>\n'
}
const slugged=value=>value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f’']/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
const yoast=(title,description,extra={})=>({...(title?{_yoast_wpseo_title:title}:{}),...(description?{_yoast_wpseo_metadesc:description}:{}),_yoast_wpseo_content_score:'60',_yoast_wpseo_linkdex:'47',...extra})

const forms=[
 {id:812,hash:'4b7e19c2d05a',title:'Contact form',slug:'contact-form',body:'<label> Your name\n    [text* your-name autocomplete:name] </label>\n\n<label> Your email\n    [email* your-email autocomplete:email] </label>\n\n<label> Phone\n    [tel your-phone] </label>\n\n<label> What do you need?\n    [select service "Chimney sweep" "Inspection" "Stove or insert" "Dryer vent" "Something else"] </label>\n\n<label> Your message\n    [textarea* your-message] </label>\n\n[submit "Send to the office"]'},
 {id:215,hash:'9f3c60a81e77',title:'Quote request (old)',slug:'quote-request-old',body:'[text* name] [email email] [tel phone-number] [text chimney-type] [textarea message] [submit "Get a quote"]'},
]
const firstNames=['Marta','Colin','Ines','Peter','Ruth','Samir','Lena','Graham','Tess','Omar','Hannah','Victor','Beth','Joel','Nadia','Walt','Aisha','Ron','Åsa','Zoë','Iván','Mai','Oksana','Dale'],lastNames=['Oyelaran','Brandt','Falk','Aldous','Kessler','Haddad','Voss','Pike','Morrow','Reyes','Lund','Amory','Tan','Quinn','Bell','Ibarra','Lindqvist','Núñez','Vang','Hrynko']
const asks=['We have not used the fireplace since we bought the house. Could someone look before we light it?','Smoke comes back into the room when the wind is from the lake.','How much for a sweep and a level 1 inspection? Two flues.','The cap blew off in the storm. Can you replace it this week?','We are selling and the buyer wants an inspection report.','Is Saturday possible? We both work days.','Do you service pellet stoves? Ours is a 2014 model.','The dryer takes two cycles. I think the vent is blocked.','Same as last year please, whichever day suits you.','¿Hablan español? Necesitamos limpiar la chimenea antes del invierno.','Peut-on payer par chèque ? Nous sommes à Two Harbors.','You came last October. What did you say about the crown? I lost the paper.']
/** 300 messages kept by Flamingo, from two forms, with the double clicks and spam of a real inbox. */
export const enquiries=(()=>{
 const pick=sequence(2032),rows=[]
 for(let n=0;n<300;n++){
  // The last six arrive in the days before the move, one of them the evening before.
  const at=n<294?Date.parse('2029-02-03T15:12:09Z')+Math.floor(n*(1328/294)*86400000)+pick(30000)*1000:movingDay-[6.2,4.1,3.3,1.9,1.1,.55][n-294]*86400000
  const previous=rows.at(-1)
  if(n%50===37){rows.push({...previous,n,at:previous.at+2000});continue}
  const form=n<120?forms[1]:forms[0],first=firstNames[pick(24)],last=lastNames[pick(20)],name=first+' '+last,spam=n%22===9
  let email=slugged(first+' '+last)+(n%5?'':n)+'@'+['example.com','example.net','mail.example','EXAMPLE.org'][pick(4)]
  if(n%47===20)email=''
  let message=spam?'We put YOUR site on page 1!!! Reply for a free audit https://rank.example/'+n:asks[pick(12)]
  if(n===251)message=Array(48).fill('The insurer sent a long letter about the liner and I am copying all of it here because they want an answer from a certified sweep by the end of the month. ').join('')
  if(n%13===4)message+='\n\nThanks,\n'+first+' "from the blue house" on 4th, next to Vang’s; ring twice'
  rows.push({n,at,form,name,email,phone:n%4===1?'+1 218 555 01'+String(n%100).padStart(2,'0'):n%4===2?'':'218-555-01'+String(n%100).padStart(2,'0'),service:['Chimney sweep','Inspection','Stove or insert','Dryer vent','Something else'][pick(5)],message,spam})
 }
 return rows
})()
// Marcus knows from Gmail that these two still wait for an answer on moving day.
export const waiting=enquiries.slice(-2)
/** Two people still used the old form after the first export: that evening, and early the next day. */
export const late=[['Mai Vang','mai-vang@example.net',.4,'Can you come before the 20th? The baby is due.'],['Dale Aho','dale-aho@example.com',.9,'Same as last year please.']].map(([name,email,days,message],n)=>({n:300+n,at:movingDay+days*86400000,form:forms[0],name,email,phone:'',service:'Chimney sweep',message,spam:false}))
const fields=row=>row.form.id===812?{'your-name':row.name,'your-email':row.email,'your-phone':row.phone,service:{0:row.service},'your-message':row.message}:{name:row.name,email:row.email,'phone-number':row.phone,'chimney-type':row.service==='Inspection'?'brick, two flues':'',message:row.message}
function flamingo(row){
 const values=fields(row)
 return item({title:row.form.title==='Contact form'?'Tamarack Hearth & Chimney "'+row.service+'"':'(No Title)',link:old+'/?post_type=flamingo_inbound&#038;p='+(4000+row.n),author:'',at:row.at,postId:4000+row.n,name:'flamingo-'+(4000+row.n),status:row.spam?'flamingo-spam':'publish',type:'flamingo_inbound',content:Object.values(values).flatMap(value=>typeof value==='object'?Object.values(value):value).filter(Boolean).join('\n')+'\n203.0.113.'+row.n%250,
  terms:[['flamingo_inbound_channel',row.form.slug,row.form.title]],
  meta:{_submission_status:row.spam?'spam':'mail_sent',_subject:'',_from:row.name+' <'+row.email+'>',_from_name:row.name,_from_email:row.email,...Object.fromEntries(Object.entries(values).map(([key,value])=>['_field_'+key,typeof value==='object'?php(value):value])),_fields:php(Object.fromEntries(Object.keys(values).map(key=>[key,null]))),_meta:php({serial_number:String(row.n+1),remote_ip:'203.0.113.'+row.n%250,user_agent:'Mozilla/5.0 (iPhone; CPU iPhone OS 25_1 like Mac OS X)',url:old+'/contact-us/',date:local(row.at).slice(0,10),time:local(row.at).slice(11,16),post_id:'140',post_name:'contact-us',post_title:'Contact us',post_url:old+'/contact-us/',site_title:'Tamarack Hearth & Chimney'}),_akismet:'',_recaptcha:'',_spam_log:'',_consent:php({}),_hash:''}})
}

/** Pictures: 132 JPEGs and 8 documents. The export holds their addresses, never the files. */
const library=Array.from({length:140},(_,n)=>{
 const year=2023+n%10,month=String(1+n*7%12).padStart(2,'0'),document=n%18===17
 const name=document?['stove-safety','burn-permit-2031','price-list-2029','crew-handbook','w9-tamarack','flue-diagram','warranty'][Math.floor(n/18)%7]+'.pdf':['IMG_'+(4100+n),'crew-on-roof-'+n,'Kakelugn-före-'+n,'WhatsApp-Image-'+n+'-at-09.14.22'][n%4]+'.jpg'
 return {n,id:1000+n,name,document,path:`${year}/${month}/${name}`,url:`${old}/wp-content/uploads/${year}/${month}/${encodeURI(name)}`,at:Date.UTC(year,Number(month)-1,4+n%20,16),alt:n%3===0?['Sweep on a slate roof','Cracked crown before repair','New cap on a brick chimney','Stove in a cabin near Two Harbors'][n%4]:''}
})
export const pictures=library
function attachment(file){
 const sizes=Object.fromEntries([['medium',300,200],['large',1024,683],['thumbnail',150,150],['medium_large',768,512],['1536x1536',1536,1024]].map(([key,width,height])=>[key,{file:file.name.replace('.jpg',`-${width}x${height}.jpg`),width,height,'mime-type':'image/jpeg',filesize:width*height/9|0}]))
 return item({title:file.name.replace(/\.\w+$/,''),link:old+'/?attachment_id='+file.id,author:'eero',at:file.at,postId:file.id,name:slugged(file.name.replace(/\.\w+$/,'')),status:'inherit',type:'attachment',attachment:file.url,
  meta:{_wp_attached_file:file.path,...(file.alt?{_wp_attachment_image_alt:file.alt}:{}),...(file.document?{}:{_wp_attachment_metadata:php({width:4032,height:2688,file:file.path,filesize:2412331,sizes,image_meta:{aperture:'1.8',credit:'',camera:'iPhone 14',caption:'',created_timestamp:'1701427200',copyright:'',focal_length:'5.7',iso:'64',shutter_speed:'0.0083',title:'',orientation:'1',keywords:{}}})})}})
}
const picture=(n,caption)=>{const file=library[n];return `<!-- wp:image {"id":${file.id},"sizeSlug":"large"} -->\n<figure class="wp-block-image size-large"><img src="${file.url.replace('.jpg','-1024x683.jpg')}" alt="${file.alt}" class="wp-image-${file.id}"/>${caption?`<figcaption class="wp-element-caption">${caption}</figcaption>`:''}</figure>\n<!-- /wp:image -->`}
const block=text=>text.split('\n\n').map(part=>part.startsWith('## ')?`<!-- wp:heading -->\n<h2 class="wp-block-heading">${part.slice(3)}</h2>\n<!-- /wp:heading -->`
 :part.startsWith('- ')?`<!-- wp:list -->\n<ul class="wp-block-list">${part.split('\n').map(line=>`<!-- wp:list-item -->\n<li>${line.slice(2)}</li>\n<!-- /wp:list-item -->`).join('\n')}</ul>\n<!-- /wp:list -->`
 :/^\[/.test(part)?`<!-- wp:shortcode -->\n${part}\n<!-- /wp:shortcode -->`:/^!(\d+)/.test(part)?picture(Number(part.match(/^!(\d+)/)[1]),part.replace(/^!\d+ ?/,'')):`<!-- wp:paragraph -->\n<p>${part}</p>\n<!-- /wp:paragraph -->`).join('\n\n')
/** Before 2030 everyone typed in the Classic editor, which stores bare lines. */
const classic=text=>text.split('\n\n').map(part=>part.startsWith('## ')?`<h2>${part.slice(3)}</h2>`:part.startsWith('- ')?`<ul>\n${part.split('\n').map(line=>` \t<li>${line.slice(2)}</li>`).join('\n')}\n</ul>`
 :/^!(\d+)/.test(part)?`[caption id="attachment_${library[Number(part.match(/^!(\d+)/)[1])].id}" align="alignright" width="300"]<a href="${library[Number(part.match(/^!(\d+)/)[1])].url}"><img class="size-medium" src="${library[Number(part.match(/^!(\d+)/)[1])].url.replace('.jpg','-300x200.jpg')}" alt="" width="300" height="200" /></a> ${part.replace(/^!\d+ ?/,'')||'Photo'}[/caption]`:part).join('\n\n')

/** 25 pages: 19 published, and six that were never public or no longer are. */
export const pages=pageCopy(old).map((page,index)=>({order:index,status:'publish',parent:'',at:Date.UTC(2024+index%8,index%12,3+index,15),...page,postId:page.postId??2000+index*4}))
const pagePath=page=>page.front?'/':'/'+(page.parent?page.parent+'/':'')+page.slug+'/'
function pageItem(page){
 const parent=pages.find(other=>other.slug===page.parent&&page.parent)
 return item({title:page.title,link:page.status==='publish'?old+pagePath(page):old+'/?page_id='+page.postId,at:page.at,modified:page.at+86400000*40,postId:page.postId,name:page.slug,status:page.status,parent:parent?.postId??0,order:page.order,type:'page',password:page.password??'',content:page.body?block(page.body):'',meta:{_wp_page_template:'default',...yoast(page.seoTitle,page.seoDescription,page.noindex?{'_yoast_wpseo_meta-robots-noindex':'1'}:{})}})
}

const categories=[['tips','Tips for your stove'],['news','News'],['safety','Safety &amp; smoke'],['jobs-we-did','Jobs we did'],['uncategorized','Uncategorized']]
const writers=['rosa','rosa','rosa','eero','jody']
/** 60 posts: 52 published, one due next Wednesday, four drafts, one pending, one private, one in the trash. */
export const posts=(()=>{
 const pick=sequence(60)
 return topics.map((topic,n)=>{
  const status=n<52?'publish':n===52?'future':n<57?'draft':['pending','private','trash'][n-57]
  const at=status==='future'?Date.parse(scheduled.at):n<52?Date.parse('2024-03-06T14:00:00Z')+Math.floor(n*(3100/52))*86400000+(n%3)*5400000:Date.parse('2032-08-02T19:20:00Z')+n*3600000
  const title=n===52?scheduled.title:topic.title,slug=n===52?scheduled.slug:status==='draft'||status==='pending'?'':status==='trash'?slugged(title)+'__trashed':topic.slug??slugged(title),[year,month]=local(at).split('-')
  const body=n===31?guide:topic.body+(n%4===2?'\n\n!'+(pick(17)+n)%17+' '+['Before we started','Eero on the ridge','What came out'][n%3]:'')+(n%6===1?`\n\n<a href="${old}/services/chimney-sweep/">Book a sweep</a> or read <a href="${old}/faq/#how-often">how often</a> you need one.`:'')+(n%9===5?'\n\n[season_banner]':'')
  return {n,status,at,title,slug,author:n<6?'jody':writers[n%4],body,postId:300+n*5,path:`/${year}/${month}/${slug}/`,classic:at<Date.parse('2030-01-01T00:00:00Z'),category:categories[n%5],tags:n%3===0?[['duluth','Duluth'],['wood-stoves','wood stoves']]:n%3===1?[['wood-stoves','wood stoves']]:[],
   seo:n%5===0?[`${title.slice(0,40)} %%sep%% %%sitename%%`,'']:n%5===1?['',topic.body.split(/\. |\n\n/)[0].replace(/<[^>]+>/g,'').replace(/\.$/,'').slice(0,150)+'.']:['','']}
 })
})()
const commenters=['Birgit','Tomas','Mai','Dale','Priya','Oksana']
let commentId=0
function postItem(post){
 const comments=post.status==='publish'&&post.n%4===0?Array.from({length:1+post.n%3},(_,n)=>({id:++commentId,name:commenters[(post.n+n)%6],email:commenters[(post.n+n)%6].toLowerCase()+'@example.net',at:post.at+86400000*(n+1),state:commentId%5===0?'0':'1',parent:n===1?commentId-1:0,text:['We had the same with ours, thank you.','Does this go for pellet stoves too?','Rosa did our flue in March. Tidy work!'][n]})):[]
 return item({title:post.title,link:post.status==='publish'?old+post.path:old+'/?p='+post.postId,author:post.author,at:post.at,modified:post.at+(post.n%7===0?86400000*90:0),postId:post.postId,name:post.slug,status:post.status,type:'post',content:post.classic?classic(post.body):block(post.body),excerpt:post.n%8===0?post.body.split(/\. |\n\n/)[0].replace(/<[^>]+>/g,'').replace(/\.$/,'')+'.':'',
  terms:[['category',post.category[0],post.category[1]],...post.tags.map(([slug,label])=>['post_tag',slug,label])],
  meta:{...(post.n%4===2?{_thumbnail_id:String(library[post.n%17].id)}:{}),...yoast(...post.seo),...(post.status==='trash'?{_wp_trash_meta_status:'publish'}:{})},comments})
}

const menus=[
 ['main-menu','Main menu',[['page','services'],['page','chimney-sweep','services'],['page','stove-installation','services'],['page','dryer-vents','services'],['page','prices','','What it costs'],['page','service-area'],['page','blog','','Notes from the roof'],['page','about'],['page','contact-us','','Book a visit'],['custom','https://www.facebook.example/tamarackhearth','','Facebook']]],
 ['footer','Footer',[['page','faq'],['page','privacy-policy'],['page','limpieza-de-chimeneas','','Español'],['custom','tel:+12185550142','','218-555-0142']]],
 ['old-menu-2027','Old menu 2027',[['page','about'],['custom',old+'/old-home/','','Home']]],
]
function menuItems([slug,label,entries]){
 const ids=entries.map(()=>next())
 return entries.map(([kind,target,under='',title=''],index)=>{
  const page=pages.find(candidate=>candidate.slug===target),parent=under?ids[entries.findIndex(entry=>entry[1]===under)]:0
  return item({title,link:old+'/?p='+ids[index],at:Date.UTC(2031,3,2),postId:ids[index],name:String(ids[index]),type:'nav_menu_item',order:index+1,terms:[['nav_menu',slug,label]],
   meta:{_menu_item_type:kind==='page'?'post_type':'custom',_menu_item_menu_item_parent:String(parent),_menu_item_object_id:String(page?.postId??ids[index]),_menu_item_object:kind==='page'?'page':'custom',_menu_item_target:'',_menu_item_classes:php({0:''}),_menu_item_xfn:'',_menu_item_url:kind==='page'?'':target}})
 }).join('')
}
const formItem=form=>item({title:form.title,link:old+'/?post_type=wpcf7_contact_form&#038;p='+form.id,at:Date.UTC(2028,5,1),postId:form.id,name:form.slug,type:'wpcf7_contact_form',content:form.body+'\n1\nTamarack "[your-subject]"\noffice@tamarackhearth.example',
 meta:{_form:form.body,_mail:php({active:1,subject:'Website: [service]',sender:'Tamarack <wordpress@tamarackhearth.example>',recipient:'office@tamarackhearth.example',body:'[your-name] [your-phone]\n[your-message]'}),_messages:php({mail_sent_ok:'Thank you. Marcus will call or write back within a day.'}),_additional_settings:'',_locale:'en_US',_hash:form.hash+'0'.repeat(28)}})

/** Flamingo's address book: everybody who ever wrote, a second time. */
const contacts=since=>[...new Map(enquiries.filter(row=>row.email&&row.at>=since).map(row=>[row.email.toLowerCase(),row])).values()].map((row,n)=>item({title:row.email,link:old+'/?post_type=flamingo_contact&#038;p='+(9000+n),author:'',at:row.at,postId:9000+n,name:slugged(row.email.replace('@','-')),type:'flamingo_contact',content:row.email+'\n'+row.name,
 terms:[['flamingo_contact_tag','contact-form-7','Contact Form 7']],meta:{_email:row.email,_name:row.name,_props:php({}),_last_contacted:local(row.at)}}))

export function exportXml({since=0,only,later=false}={}){
 id=100;commentId=0
 const terms=`${categories.map(([slug,label],n)=>`\t<wp:category><wp:term_id>${n+1}</wp:term_id><wp:category_nicename>${cdata(slug)}</wp:category_nicename><wp:category_parent>${cdata('')}</wp:category_parent><wp:cat_name>${cdata(label.replace('&amp;','&'))}</wp:cat_name></wp:category>\n`).join('')}${[['duluth','Duluth'],['wood-stoves','wood stoves']].map(([slug,label],n)=>`\t<wp:tag><wp:term_id>${20+n}</wp:term_id><wp:tag_slug>${cdata(slug)}</wp:tag_slug><wp:tag_name>${cdata(label)}</wp:tag_name></wp:tag>\n`).join('')}${menus.map(([slug,label],n)=>`\t<wp:term><wp:term_id>${40+n}</wp:term_id><wp:term_taxonomy>nav_menu</wp:term_taxonomy><wp:term_slug>${cdata(slug)}</wp:term_slug><wp:term_name>${cdata(label)}</wp:term_name></wp:term>\n`).join('')}`
 const authors=[['ingrid','Ingrid Solheim'],['marcus','Marcus Bellweather'],['rosa','Rosa Quispe'],['eero','Eero Lahti'],['jody','jody.p']].map(([login,name],n)=>`\t<wp:author><wp:author_id>${n+1}</wp:author_id><wp:author_login>${cdata(login)}</wp:author_login><wp:author_email>${cdata(login+'@tamarackhearth.example')}</wp:author_email><wp:author_display_name>${cdata(name)}</wp:author_display_name><wp:author_first_name>${cdata('')}</wp:author_first_name><wp:author_last_name>${cdata('')}</wp:author_last_name></wp:author>\n`).join('')
 const messages=[...enquiries,...(later?late:[])].filter(row=>row.at>=since).map(flamingo).join('')
 const content=only==='flamingo_inbound'?messages:only==='post'?posts.map(postItem).join(''):[...pages.map(pageItem),...library.map(attachment),...posts.map(postItem),...menus.map(menuItems),...forms.map(formItem),...contacts(since)].join('')+messages
 return `<?xml version="1.0" encoding="UTF-8" ?>\n<!-- This is a WordPress eXtended RSS file generated by WordPress as an export of your site. -->\n<!-- generator="WordPress/7.2" created="${local(movingDay).slice(0,16)}" -->\n<rss version="2.0"\n\txmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"\n\txmlns:content="http://purl.org/rss/1.0/modules/content/"\n\txmlns:wfw="http://wellformedweb.org/CommentAPI/"\n\txmlns:dc="http://purl.org/dc/elements/1.1/"\n\txmlns:wp="http://wordpress.org/export/1.2/"\n>\n\n<channel>\n\t<title>Tamarack Hearth &#038; Chimney</title>\n\t<link>${old}</link>\n\t<description>Chimney sweeps on the North Shore since 1998</description>\n\t<pubDate>${new Date(movingDay).toUTCString().replace('GMT','+0000')}</pubDate>\n\t<language>en-US</language>\n\t<wp:wxr_version>1.2</wp:wxr_version>\n\t<wp:base_site_url>${old}</wp:base_site_url>\n\t<wp:base_blog_url>${old}</wp:base_blog_url>\n\n${authors}\n${only?'':terms}\n\t<generator>https://wordpress.org/?v=7.2</generator>\n\n${content}</channel>\n</rss>\n`
}

/** Tools, Redirection, Import/Export, CSV: every group, switched-off rows included. */
export const redirects=[
 ['/book','/contact-us/',0,301,'url',2214,'Truck magnet','active'],
 ['/safety.pdf',library.find(file=>file.name==='stove-safety.pdf').url.slice(old.length),0,301,'url',871,'Fridge magnet','active'],
 ['/chimney-cleaning/','/services/chimney-sweep/',0,301,'url',1440,'','active'],
 ['/chimney-cleaning-duluth/','/chimney-cleaning/',0,301,'url',302,'','active'],
 ['/pellet-stoves/','/services/stove-installation/#pellet',0,302,'url',17,'','active'],
 ['/reviews','https://reviews.example/tamarack-hearth',0,302,'url',96,'','active'],
 ['/Prices-2029/','/services/prices/',0,301,'url',12,'','active'],
 ['/prices-2029','/prices/',0,301,'url',0,'duplicate?','disabled'],
 ['^/blog/([0-9]+)/?$','/?p=$1',1,301,'url',44,'','active'],
 ['/winter-sale-2028/','',0,410,'error',5,'','active'],
 ['/book','/services/',0,301,'url',0,'Jody','active'],
]
export const redirectsCsv='source,target,regex,code,type,hits,title,status\r\n'+redirects.map(row=>row.map(value=>typeof value==='string'?'"'+value.replaceAll('"','""')+'"':value).join(',')).join('\r\n')+'\r\n'

/** Flamingo, Inbound Messages, Export. Its columns are the newest message's fields, so older forms come out empty. */
export function flamingoCsv(){
 const cell=value=>{const text=Array.isArray(value)?value.join(', '):String(value??'');return '"'+((/^[=+\-@]/.test(text)?'(Security Alert: Suspicious content is detected. See https://contactform7.com/heads-up-about-spreadsheet-vulnerabilities for details.) ':'')+text).replaceAll('"','""')+'"'}
 const rows=enquiries.filter(row=>!row.spam).reverse(),keys=Object.keys(fields(rows[0]))
 return [[...keys,'Date'],...rows.map(row=>{const values=fields(row);return [...keys.map(key=>typeof values[key]==='object'?Object.values(values[key]):values[key]),iso(row.at)]})].map(line=>line.map(cell).join(',')).join('\r\n')
}

export const files=()=>({'tamarackhearthampchimney.WordPress.2032-09-30.xml':exportXml(),'redirection-all-groups.csv':redirectsCsv,'tamarack-hearth-chimney-flamingo-inbound-2032-09-30.csv':flamingoCsv()})
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const target=process.argv[2]
 if(!target)throw Error('Name a folder: node tests/move-in-company.mjs DIR')
 await mkdir(target,{recursive:true})
 for(const [name,text] of Object.entries(files())){await writeFile(target+'/'+name,text);console.log(name,Buffer.byteLength(text))}
}
