export function collectionListEditor(form,{block,section,newBlock,select,commit}){
 const source=form.querySelector('[data-collection-list-context]')
 if(!source)return
 const context=JSON.parse(source.value),panel=form.querySelector('[data-collection-list-settings]')
 const control=key=>panel.querySelector(`[data-collection-list-field="${key}"]`)
 const filterValue=panel.querySelector('[data-collection-filter-value]')
 const findCollection=id=>context.collections.find(collection=>collection.id===id)
 const defaults=id=>({collection:id,layout:'list',featuredOnly:false})
 const choices=field=>field.type==='option'?field.options.map(value=>[value,value]):
  field.type==='reference'?(findCollection(field.reference)?.items??[]).map(item=>[item.id,item.title]):null
 function options(input,entries,value){
  input.replaceChildren(...entries.map(([id,label])=>new Option(label,id)))
  if(value&&!entries.some(([id])=>id===value))input.add(new Option('Unavailable',value))
  input.value=value
 }
 function filterControl(field,value){
  filterValue.hidden=!field
  if(!field)return
  const entries=choices(field),numeric=['number','price'].includes(field.type)
  const type=entries?'select':numeric?'number':field.type==='date'?'date':'text'
  const slot=filterValue.querySelector('span')
  let input=slot.firstElementChild
  if(input?.dataset.field!==field.id||input?.dataset.type!==type){
   input=document.createElement(entries?'select':'input')
   input.setAttribute('aria-label','Filter value')
   if(!entries){input.type=type;input.step=field.type==='price'?'0.01':'any';input.maxLength=20000}
   Object.assign(input.dataset,{collectionListField:'filterValue',field:field.id,type})
   slot.replaceChildren(input)
  }
  if(entries)options(input,entries,String(value))
  else input.value=value
 }
 function refresh(){
  const config=block()?.collectionList
  panel.hidden=panel.disabled=!config
  if(!config)return
  const collection=findCollection(config.collection),fields=collection?.fields??[]
  options(control('collection'),context.collections.map(item=>[item.id,item.title]),config.collection)
  options(control('filter'),[['','No field filter'],...fields.map(field=>[field.id,field.label])],config.filter?.field??'')
  options(control('visitorFilter'),[['','No visitor filter'],...fields.filter(field=>field.type==='option').map(field=>[field.id,field.label])],config.visitorFilter??'')
  options(control('sort'),[['','Collection order'],['@title','Item title'],...fields.map(field=>[field.id,field.label])],config.sort?.field??'')
  options(control('dateField'),[['','No date filter'],...fields.filter(field=>field.type==='date').map(field=>[field.id,field.label])],config.date?.field??'')
  filterControl(fields.find(field=>field.id===config.filter?.field),config.filter?.value)
  control('layout').value=config.layout
  control('featuredOnly').checked=config.featuredOnly
  control('limit').value=config.limit??''
  control('direction').value=config.sort?.direction??'asc'
  control('dateMode').value=config.date?.mode??'upcoming'
  control('dateDays').value=config.date?.days??7
  panel.querySelector('[data-collection-sort-direction]').hidden=!config.sort
  panel.querySelector('[data-collection-date-mode]').hidden=!config.date
  panel.querySelector('[data-collection-date-days]').hidden=config.date?.mode!=='next'
 }
 form.querySelector('[data-add-collection-list]')?.addEventListener('click',()=>{
  const current=section(),added={...newBlock(),kind:'collection',text:'',row:Math.max(...current.blocks.map(item=>item.row))+1,collectionList:defaults(context.collections[0].id)}
  current.blocks.push(added);select(added.id);commit();control('collection').focus()
 })
 panel.addEventListener('change',event=>{
  const input=event.target,key=input.dataset.collectionListField,config=block()?.collectionList,value=input.value
  if(!key||!config)return
  if(!input.checkValidity()||(['dateDays','filterValue'].includes(key)&&input.type!=='text'&&value==='')){refresh();return}
  if(key==='collection')block().collectionList={...defaults(value),layout:config.layout,featuredOnly:config.featuredOnly,...(config.limit?{limit:config.limit}:{})}
  if(key==='layout')config.layout=value
  if(key==='featuredOnly')config.featuredOnly=input.checked
  if(key==='limit'){if(value)config.limit=Number(value);else delete config.limit}
  if(key==='visitorFilter'){if(value)config.visitorFilter=value;else delete config.visitorFilter}
  if(key==='sort'){if(value)config.sort={field:value,direction:config.sort?.direction??'asc'};else delete config.sort}
  if(key==='direction')config.sort.direction=value
  if(key==='dateField'){if(value)config.date={...config.date,field:value,mode:config.date?.mode??'upcoming'};else delete config.date}
  if(key==='dateMode')config.date={field:config.date.field,mode:value,...(value==='next'?{days:7}:{})}
  if(key==='dateDays')config.date.days=Number(value)
  if(key==='filter'){
   if(!value)delete config.filter
   else{
    const field=findCollection(config.collection).fields.find(field=>field.id===value)
    const fallback=field.type==='date'?context.today:['number','price'].includes(field.type)?0:''
    config.filter={field:value,value:choices(field)?.[0]?.[0]??fallback}
   }
  }
  if(key==='filterValue')config.filter.value=input.type==='number'?Number(value):value.normalize('NFC').trim()
  commit()
 })
 return {context,refresh}
}
