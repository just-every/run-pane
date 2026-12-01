import type {Dashboard} from '../model'
import type {CollectionEventTime,Collection,CollectionField,CollectionItem,CollectionRichText} from '../collection-types'
import type {ImageContent} from '../images'
import {escape,hidden,key,form} from './kit'
import {collectionItemPath} from '../collection-page'
import {eventTimeField} from '../event-time'
import {timeZoneOptions} from './schedule-settings'
import {collectionTemplateEditor} from './collection-template'

const fieldTypes={text:'Text',richText:'Rich description',image:'Image',number:'Number',price:'Price in USD',date:'Date',link:'Link',reference:'Related item',option:'Option',eventTime:'Event dates and times'} as const
const url=(collection:string,item?:string)=>'/app/collections?collection='+encodeURIComponent(collection)+(item?'&item='+encodeURIComponent(item):'')
const text=(value:unknown)=>typeof value==='string'||typeof value==='number'?String(value):''
const eventZones=['UTC',...Intl.supportedValuesOf('timeZone')]

function schemaField(field:CollectionField|undefined,collections:Collection[],collectionId:string):string {
 const type=field?.type??'text'
 return `<fieldset data-schema-field><legend data-field-heading>${escape(field?.label??'New field')}</legend><input type="hidden" data-field-id value="${escape(field?.id??'')}"><label>Field name<input data-field-key="label" required maxlength="120" value="${escape(field?.label??'')}"></label><label>Field type<select aria-label="Field type" data-field-key="type">${Object.entries(fieldTypes).map(([value,label])=>`<option value="${value}"${value===type?' selected':''}>${label}</option>`).join('')}</select></label><label><input type="checkbox" data-field-key="required"${field?.required?' checked':''}${type==='eventTime'?' disabled':''}>Required field</label><label>Help text<input data-field-key="help" maxlength="1000" value="${escape(field?.help??'')}"></label><label data-option-settings${type==='option'?'':' hidden'}>Choices, one per line<textarea aria-label="Choices, one per line" data-field-options rows="3"${type==='option'?' required':' disabled'}>${escape(field?.options?.join('\n')??'')}</textarea></label><label data-reference-settings${type==='reference'?'':' hidden'}>Related collection<select aria-label="Related collection" data-field-reference${type==='reference'?' required':' disabled'}><option value="">Choose a collection</option>${collections.map(collection=>`<option value="${escape(collection.id)}"${collection.id===field?.reference?' selected':''}>${escape(collection.title)}</option>`).join('')}${collections.some(collection=>collection.id===collectionId)?'':`<option value="${escape(collectionId)}"${field?.reference===collectionId?' selected':''}>This collection</option>`}</select></label><div class="actions"><button type="button" class="secondary" data-field-action="earlier">Move field earlier</button><button type="button" class="secondary" data-field-action="later">Move field later</button><button type="button" class="secondary" data-field-action="remove">Remove field</button></div></fieldset>`
}

function eventTimeEditor(field:CollectionField,value:CollectionEventTime|undefined,defaultZone:string):string{
 const allDay=value?.allDay===true
 const controls=(dates:boolean)=>{
  const active=dates===allDay,type=dates?'date':'datetime-local'
  const input=(label:string,value:string|undefined)=>`<label>${label}<input type="${type}" required value="${escape(active?value??'':'')}"></label>`
  return `<fieldset ${dates?'data-event-dates':'data-event-hours'}${active?'':' disabled hidden'}>${input(dates?'First day':'Starts at',value?.start)}${input(dates?'Last day (included)':'Ends at',value?.end)}</fieldset>`
 }
 const zone=value?.timeZone??defaultZone
 const options=eventZones.includes(zone)?eventZones:[zone,...eventZones]
 return `<fieldset data-event-time="${escape(field.id)}"><legend>${escape(field.label)}</legend><label>Event duration<select data-event-mode><option value="timed">Has start and end times</option><option value="all-day"${allDay?' selected':''}>All day</option></select></label><label>Event time zone<select data-event-zone>${options.map(option=>`<option value="${escape(option)}"${option===zone?' selected':''}>${escape(option.replaceAll('_',' '))}</option>`).join('')}</select></label>${controls(false)}${controls(true)}</fieldset>`
}

function itemField(field:CollectionField,item:CollectionItem|undefined,collections:Collection[],collectionId:string,itemId:string,defaultZone:string):string {
 const value=item?.values[field.id],required=field.required?' required':'',name=escape(field.label),attribute=`data-item-value="${escape(field.id)}" data-item-type="${field.type}"`,help=field.help?`<p class="help">${escape(field.help)}</p>`:''
 let control=''
 if(field.type==='eventTime'){
  control=eventTimeEditor(field,value as CollectionEventTime|undefined,defaultZone)
 }else if(field.type==='richText'){
  const rich=value as CollectionRichText|undefined,canvas='/app/collections/canvas?collection='+encodeURIComponent(collectionId)+'&item='+encodeURIComponent(itemId)+'&field='+encodeURIComponent(field.id)
  control=`<label>${name}<textarea ${attribute} rows="5" maxlength="20000"${required}${rich?.sections?' readonly':''}>${escape(rich?.body??'')}</textarea></label><a class="text-link" data-item-canvas href="${escape(canvas)}"${item?'':' hidden'}>Edit ${name} formatting</a>${item?'':'<p data-save-before-canvas>Save this item to edit description formatting.</p>'}`
 }else if(field.type==='image'){
  const image=value as ImageContent|undefined
  control=`<fieldset data-item-image="${escape(field.id)}"><legend>${name}</legend><label>${name} file<input type="file" accept="image/png,image/jpeg,image/webp" data-collection-image${field.required&&!image?' required':''} data-image-required="${field.required?'1':'0'}"></label><figure data-image-preview${image?'':' hidden'}>${image?`<img src="${escape(image.src)}" width="240" height="${Math.max(1,Math.round(image.height*240/image.width))}" alt="${escape(image.alt??'')}">`:''}</figure><label>${name} alternative text<input data-collection-image-alt maxlength="500" value="${escape(image?.alt??'')}"${image?.decorative?' disabled':''}></label><label><input type="checkbox" data-collection-image-decorative${image?.decorative?' checked':''}>Decorative image</label><button type="button" class="secondary" data-collection-image-remove>Remove image</button><p data-collection-image-status role="status"></p></fieldset>`
 }else if(field.type==='option'||field.type==='reference'){
  const choices=field.type==='option'?(field.options??[]).map(choice=>({id:choice,title:choice})):(collections.find(collection=>collection.id===field.reference)?.items??[]).map(item=>({id:item.id,title:item.title}))
  control=`<label>${name}<select ${attribute}${required}><option value="">Choose ${name}</option>${typeof value==='string'&&value&&!choices.some(choice=>choice.id===value)?`<option value="${escape(value)}" selected>Previously selected value is unavailable</option>`:''}${choices.map(choice=>`<option value="${escape(choice.id)}"${choice.id===value?' selected':''}>${escape(choice.title)}</option>`).join('')}</select></label>`
 }else{
  const type=field.type==='number'||field.type==='price'?'number':field.type==='date'?'date':'text'
  control=`<label>${name}<input ${attribute} type="${type}" value="${escape(text(value))}"${required}${field.type==='price'?' min="0" step="0.01"':field.type==='number'?' step="any"':''}${field.type==='link'?' placeholder="https://example.com"':''}></label>`
 }
 return `<div>${control}${help}</div>`
}

export function collectionsEditor(data:Dashboard,collectionId?:string,itemId?:string):string {
 if(!['owner','admin','member'].includes(data.role))return '<h1>Collections</h1><p>Collection editing requires native collection access.</p>'
 const revision=data.draft
 if(!revision)return '<h1>Collections</h1><p>Prepare the site before creating a collection.</p>'
 const collections:Collection[]=revision.site.collections??[],collection=collections.find(collection=>collection.id===collectionId)
 if(collectionId&&!collection)return '<h1>Collections</h1><p>This collection is not available.</p><a href="/app/collections">Back to Collections</a>'
 const id=collection?.id??crypto.randomUUID(),item=collection?.items.find(item=>item.id===itemId)
 if(itemId&&itemId!=='new'&&!item)return '<h1>Collections</h1><p>This item is not available.</p><a href="'+escape(url(id))+'">Back to collection</a>'
 const selectedId=item?.id??crypto.randomUUID()
 const schema=`<details${collection?'':' open'}><summary>${collection?'Edit collection schema':'Create collection'}</summary><form class="edit-form" method="post" action="/app/collections/schema" data-collection-schema>${key()}${hidden('base',revision.id)}${hidden('id',id)}<label>Collection title<input name="title" required maxlength="120" value="${escape(collection?.title??'')}"></label><label>URL prefix<input name="prefix" required maxlength="240" value="${escape(collection?.prefix??'')}"></label><textarea name="fields" data-schema-state hidden>${escape(JSON.stringify(collection?.fields??[]))}</textarea><div data-schema-fields>${(collection?.fields??[]).map(field=>schemaField(field,collections,id)).join('')}</div><template data-schema-template>${schemaField(undefined,collections,id)}</template><button type="button" class="secondary" data-add-field>Add field</button><button type="submit" class="secondary">Save collection schema</button><p data-collection-status role="status"></p></form></details>`
 const eventCollection=collection&&eventTimeField(collection),liveCollection=data.live?.site.collections?.find(candidate=>candidate.id===id)
 const calendarLink=liveCollection&&eventTimeField(liveCollection)?`<a class="text-link" href="/site/${escape(liveCollection.prefix)}">Open live calendar</a>`:''
 const defaultZone=revision.site.automations?.timeZone??'America/Chicago'
 const items=collection?`<section aria-labelledby="collection-items-title"><h2 id="collection-items-title">${escape(collection.title)}</h2><p class="actions"><a class="text-link" href="${escape(url(id,'new'))}">${eventCollection?'Add event':'Add item'}</a>${calendarLink}<a class="text-link" href="/app/content/trash?kind=item&collection=${encodeURIComponent(id)}">Item trash</a></p><ul data-collection-item-list>${collection.items.map(item=>`<li data-collection-item="${escape(item.id)}"><a href="${escape(url(id,item.id))}">${escape(item.title)}</a></li>`).join('')}</ul>${collection.items.length?'':'<p data-collection-empty>No items yet. Create the first item below.</p>'}</section><form class="edit-form" method="post" action="/app/collections/items/save" data-collection-item-form>${key()}${hidden('base',revision.id)}${hidden('collection',id)}${hidden('id',selectedId)}<h2>${item?'Edit item':'New item'}</h2><label>Item title<input name="title" required maxlength="120" value="${escape(item?.title??'')}"></label><label>Item URL<input name="slug" required maxlength="240" value="${escape(item?.slug??'')}"></label><textarea name="values" data-item-values hidden>${escape(JSON.stringify(item?.values??{}))}</textarea>${collection.fields.map(field=>itemField(field,item,collections,id,selectedId,defaultZone)).join('')}<button type="submit" class="secondary">Save item draft</button><p data-collection-status role="status"></p></form>`:''
 const approved=item&&liveCollection?.items.find(candidate=>candidate.id===item.id)
 const preview=item?`<a class="text-link" href="/preview/${encodeURIComponent(revision.id)}/${escape(collection!.prefix)}/${escape(item.slug)}">Preview item draft</a>`:''
 const actions=item?`<div class="actions">${approved&&liveCollection?`<a class="text-link" href="${escape(collectionItemPath(liveCollection,approved))}">Open live item</a>`:''}<a class="text-link" href="/app/content/history?kind=item&collection=${encodeURIComponent(id)}&id=${encodeURIComponent(item.id)}">Item history</a>${form('/app/content/delete',hidden('base',revision.id)+hidden('kind','item')+hidden('collection',id)+hidden('id',item.id),'Move item to trash','secondary')}${data.role==='owner'?form('/app/collections/items/publish',hidden('base',revision.id)+hidden('collection',id)+hidden('id',item.id),'Approve and publish item','secondary'):''}</div>`:''
 const itemSchedule=data.schedules?.items.filter(entry=>entry.collection===id&&entry.item===item?.id).at(-1)
 const schedule=item&&data.role==='owner'?`<details><summary>Publication settings</summary>${itemSchedule?`<p role="status">${escape(itemSchedule.state)} for ${escape(itemSchedule.occurrence)} (${escape(itemSchedule.timeZone)}). Source <code>${escape(itemSchedule.source.slice(0,8))}</code>.</p>`:''}<form class="edit-form content-schedule" method="post" action="/app/collections/items/schedule">${key()}${hidden('base',revision.id)}${hidden('collection',id)}${hidden('id',item.id)}<label>Item publication time zone<select name="timeZone" aria-label="Item publication time zone">${timeZoneOptions(itemSchedule?.timeZone??revision.site.automations?.timeZone??'America/Chicago')}</select></label><label>Publish item at<input type="datetime-local" name="start" required value="${escape(itemSchedule?.occurrence??'')}"></label><label>Unpublish item at (optional)<input type="datetime-local" name="end" value="${escape(itemSchedule?.end??'')}"></label><button class="secondary">Save unapproved item schedule</button><button class="secondary" name="approve" value="yes">Approve item schedule</button><button class="secondary" name="cancel" value="yes" formnovalidate>Cancel item schedule</button></form><p>Only this saved version is approved. Later drafts stay private. Execution and failures appear in Sites.</p></details>`:''
 const starters=collectionId?'':form('/app/collections/starters',hidden('base',revision.id),'Add starter collections','secondary')
 return `<section class="screen-sites edit-form" data-collections-editor><h1>Collections</h1><p>Collection changes stay in the draft until the owner publishes them.</p><nav class="actions" aria-label="Collections"><a href="/app/collections">New collection</a>${collections.map(collection=>`<a href="${escape(url(collection.id))}"${collection.id===id?' aria-current="page"':''}>${escape(collection.title)}</a>`).join('')}</nav>${starters}${collection?'<details><summary>Settings</summary>'+schema+collectionTemplateEditor(collection,revision.id)+'</details>':schema}${items}${preview}${actions}${schedule}</section><script type="module" src="/pane-collections.mjs"></script>`
}
