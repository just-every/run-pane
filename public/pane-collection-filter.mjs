for(const block of document.querySelectorAll('[data-collection-block]')){
 const label=block.querySelector('[data-collection-filter]')
 if(!label)continue
 const select=label.querySelector('select'),items=block.querySelectorAll('[data-collection-value]')
 function update(){
  for(const item of items)item.hidden=select.value!==''&&item.dataset.collectionValue!==select.value
 }
 select.addEventListener('change',update)
 window.addEventListener('pageshow',update)
 update()
 label.hidden=false
}
