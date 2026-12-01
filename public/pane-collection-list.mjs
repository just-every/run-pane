// The canvas and server evaluate the same saved block against their own revision.
const listFieldTypes=['text','number','price','date','option','reference']
export const isCollectionListField=field=>listFieldTypes.includes(field.type)

export function collectionListItems(context,settings){
 const collection=context?.collections.find(item=>item.id===settings.collection)
 if(!collection)return []
 const {date,filter,sort,featuredOnly,limit}=settings
 const field=id=>collection.fields.find(candidate=>candidate.id===id)
 if(filter&&!field(filter.field)||date&&field(date.field)?.type!=='date'||sort&&sort.field!=='@title'&&!field(sort.field))return []
 // The next N days are N local calendar dates, starting with today.
 const day=Date.parse(context.today+'T00:00:00Z')
 const items=collection.items.filter(item=>{
  if(featuredOnly&&!item.featured||filter&&item.values[filter.field]!==filter.value)return false
  if(!date)return true
  const value=item.values[date.field]
  if(typeof value!=='string')return false
  if(date.mode==='today')return value===context.today
  if(date.mode==='past')return value<context.today
  if(date.mode==='upcoming')return value>=context.today
  return value>=context.today&&Date.parse(value+'T00:00:00Z')<day+date.days*86400000
 })
 if(sort){
  const value=item=>sort.field==='@title'?item.title:item.values[sort.field]
  const collator=new Intl.Collator(context.locale)
  items.sort((a,b)=>{
   const left=value(a),right=value(b)
   if(left===undefined)return right===undefined?0:1
   if(right===undefined)return -1
   const comparison=typeof left==='number'?left-right:collator.compare(left,right)
   return sort.direction==='desc'?-comparison:comparison
  })
 }
 return items.slice(0,limit).map(item=>({title:item.title,href:'/site/'+collection.prefix+'/'+item.slug,date:date?item.values[date.field]:undefined}))
}
