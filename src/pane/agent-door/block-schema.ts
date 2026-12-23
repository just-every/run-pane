// How an agent lays out a page in blocks. Pane checks the rules and its refusals name the page.
const id = (of: string) => ({ type: 'string', description: `Your own id for this ${of}: letters, digits, _ and -, used once on the page.` })
const row = { type: 'integer', minimum: 1, maximum: 100, description: 'Blocks stand under each other in rows 1, 2, 3 and so on. Two blocks in one row cover each other.' }
const align = { type: 'string', enum: ['left', 'center', 'right'] }
const count = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum })

const words = { type: 'object', description: 'Text.', required: ['id', 'kind', 'text', 'row'], properties: {
  id: id('block'), kind: { const: 'text' }, text: { type: 'string' }, row, align } }
const picture = { type: 'object', description: 'A new picture.', required: ['id', 'kind', 'image', 'row'], properties: {
  id: id('block'), kind: { const: 'image' }, text: { type: 'string', description: 'Leave it out: Pane takes the words of image.alt.' },
  image: { type: 'object', required: ['src', 'width', 'height', 'alt', 'decorative'], properties: {
    src: { type: 'string', description: 'The PNG itself as data:image/png;base64,… and never an address. Up to 256 KiB. Pane does not shrink it. Fill it in with a script, not by hand.' },
    width: { ...count(1, 1600), description: 'The real width of the PNG in pixels.' }, height: { ...count(1, 1600), description: 'The real height of the PNG in pixels.' },
    alt: { type: 'string', description: 'What the picture shows, for people who cannot see it. Without it the page cannot be published.' },
    decorative: { type: 'boolean', description: 'false. Only a picture that says nothing is true, with an empty alt.' } } }, row, align } }
const reused = { type: 'object', description: 'Pictures that are public already.', required: ['id', 'kind', 'text', 'gallery', 'row'], properties: {
  id: id('block'), kind: { const: 'gallery' }, text: { type: 'string' }, row, align,
  gallery: { type: 'object', required: ['layout', 'columns', 'phoneColumns', 'gap', 'phoneGap', 'lightbox', 'items'], properties: {
    layout: { type: 'string', enum: ['grid', 'masonry', 'slideshow', 'carousel'] }, columns: count(1, 6), phoneColumns: count(1, 6), gap: count(0, 80), phoneGap: count(0, 80),
    lightbox: { type: 'boolean', description: 'true opens a picture large when somebody presses it.' },
    items: { type: 'array', minItems: 1, items: { type: 'object', required: ['asset', 'caption'], properties: {
      asset: { type: 'string', description: 'An id from pane.site.library.' }, caption: { type: 'string', description: 'May be empty.' } } } } } } } }

const button = { type: 'object', description: 'A button that leads somewhere. It needs the permission for page links too.', required: ['id', 'kind', 'text', 'link', 'row'], properties: {
  id: id('block'), kind: { const: 'button' }, text: { type: 'string', description: 'What the button says, up to 120 characters.' },
  link: { type: 'object', required: ['href'], properties: { href: { type: 'string', description: 'A page of this website such as /site/contact, a full https address, tel: or mailto:.' }, newTab: { type: 'boolean' } } }, row, align } }

const sections = { type: 'array', minItems: 1, description: 'All texts, pictures and buttons of the page in reading order. They replace its plain text, so send the words you keep as text blocks. Leave body out: Pane takes it from these blocks.',
  items: { type: 'object', required: ['id', 'blocks'], properties: { id: id('section'), blocks: { type: 'array', minItems: 1, items: { anyOf: [words, button, picture, reused] } } } } }
const example = { pages: [{ slug: 'home', sections: [{ id: 'main', blocks: [
  { id: 'intro', kind: 'text', text: 'One page for the whole week.', row: 1 },
  { id: 'start', kind: 'button', text: 'Start 14 days free', row: 2, link: { href: 'https://app.example.com/signup' } },
  { id: 'week', kind: 'image', row: 3, image: { src: 'data:image/png;base64,…', width: 1100, height: 520, alt: 'The week of a cafe with seven people, one row for each person', decorative: false } }] }] }] }

type Copy = { properties: { pages: { items: { properties: object } } } }
/** Page copy whose pages may hold sections. */
export const withBlocks = <Site extends Copy>(copy: Site) => ({ ...copy, examples: [example], properties: { ...copy.properties,
  pages: { ...copy.properties.pages, items: { ...copy.properties.pages.items, properties: { ...copy.properties.pages.items.properties, sections } } } } })
