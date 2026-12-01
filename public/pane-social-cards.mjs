const clean = value => value.normalize('NFC').trim()

for (const settings of document.querySelectorAll('[data-social-settings]')) {
 const page = settings.closest('[data-search-page]')
 const searchTitle = page.querySelector('[data-page-search-title]')
 const searchDescription = page.querySelector('[data-page-search-description]')
 for (const card of settings.querySelectorAll('[data-social-card]')) {
  const title = card.querySelector('[data-social-title]')
  const description = card.querySelector('[data-social-description]')
  const image = card.querySelector('[data-social-image]')
  const previewImage = card.querySelector('[data-card-image]')
  function updateText() {
   card.querySelector('[data-card-title]').textContent = clean(title.value) || clean(searchTitle.value) || settings.dataset.pageTitle
   card.querySelector('[data-card-description]').textContent = clean(description.value) || clean(searchDescription.value) || settings.dataset.pageDescription
  }
  function updateImage() {
   const url = new URL(previewImage.dataset.imagePath, location.origin)
   url.searchParams.set('image', 'asset:' + image.value)
   const source = image.value ? url.pathname + url.search : settings.dataset.brandImage
   previewImage.hidden = !source
   previewImage.alt = image.value ? image.selectedOptions[0].dataset.alt : source ? settings.dataset.brandAlt : ''
   if (source) previewImage.src = source
   else previewImage.removeAttribute('src')
  }
  for (const field of [title, description, searchTitle, searchDescription]) field.addEventListener('input', updateText)
  image.addEventListener('change', updateImage)
  updateText()
  updateImage()
 }
}
