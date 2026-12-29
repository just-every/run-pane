import type {PostOrItem,RestoreCopy} from '../lifecycle-preview'
import {escape} from './kit'

type Picture=RestoreCopy['pictures'][number]

function picture({label,image,difference}:Picture){
 const heading=`<strong>${escape(label)}</strong>`
 if(!image)return `<p>${heading} · No image</p>`
 const alt=image.decorative?'':image.alt??''
 const description=image.decorative?'Decorative image':alt?'Alternative text · '+escape(alt):'No alternative text'
 return `<figure>${heading}
  <img src="${escape(image.src)}" width="${image.width}" height="${image.height}" alt="${escape(alt)}">
  <figcaption>${difference?'<strong>'+escape(difference)+'</strong> · ':''}${description} · ${image.width} × ${image.height}</figcaption></figure>`
}

function card(heading:string,copy:RestoreCopy,stamp:string){
 const details=copy.details.map(({label,value})=>{
  const text=Array.isArray(value)?value.map(name=>`<bdi>${escape(name)}</bdi>`).join(' · '):escape(value)
  return `<div><dt>${escape(label)}</dt> <dd>${text||'None'}</dd></div>`
 }).join('')
 return `<article class="card state-card">
  <h2>${heading}</h2><p>${stamp}</p>
  <h3>${escape(copy.title)}</h3><p><bdi>${escape(copy.address)}</bdi></p>
  <p class="plain-text">${escape(copy.body)||'This version has no body text.'}</p>
  ${details?'<dl>'+details+'</dl>':''}${copy.pictures.map(picture).join('')}</article>`
}

function changeList({changes}:RestoreCopy){
 return changes.length?`<div class="actions"><strong>What would change</strong><ul class="decisions">${changes.map(label=>`<li>${escape(label)}</li>`).join('')}</ul></div>`
  :'<p>The compared values match the current draft.</p>'
}

type Review={current?:RestoreCopy;copy?:RestoreCopy}
type Stamps={current:string;heading:string;selected:string}

/** Both a refused form and History use the same read-only comparison. Only
 * their caller can offer a form, bound to a reviewed draft and source. */
export function restorePreview(target:PostOrItem,{current,copy}:Review,stamp:Stamps){
 const post=target.kind==='post',noun=post?'post':'item'
 const edit=post?'/app/posts?id='+encodeURIComponent(target.id)
  :'/app/collections?collection='+encodeURIComponent(target.collection)+'&item='+encodeURIComponent(target.id)
 const open=`<a class="text-link" href="${escape(edit)}" target="_blank" rel="noopener">Open current ${noun} (new tab)</a>`
 const latest=current?card('Current draft',current,stamp.current):''
 if(!copy)return `<div class="restore-copies">${latest}</div><p>${open}</p>`
 const effect=current?`Restoring replaces the whole ${noun} in the draft.`:`Restoring brings back the whole ${noun} as a draft.`
 const keep=current?`<p>To keep the latest edits, copy just the words you need into the current ${noun}. ${open}</p>`:''
 const scope=post?'The author account stays the same. Restoring clears any review, so submit the post again before publishing.'
  :'The collection keeps its field labels and template.'+(current?' Empty fields in the saved version clear current values.':'')
 const unshown=[...new Set([...(current?.unshown??[]),...copy.unshown])]
 const limits=unshown.length?`<p><strong>This comparison leaves out</strong> ${unshown.map(escape).join(' · ')}. Restoring replaces these details too. Check the draft before publishing.</p>`:''
 return `<div class="restore-preview">
  <div><p><strong>${effect}</strong> ${scope}</p>${keep}</div>
  ${current?changeList(copy):''}
  <div class="restore-copies">${latest}${card(stamp.heading,copy,stamp.selected)}</div>${limits}</div>`
}
