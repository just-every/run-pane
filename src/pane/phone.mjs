// One rule for every phone number Pane takes: as people write it anywhere, local
// or international, in any script's digits, with an optional extension. It is
// also the browser's `pattern`, so it stays valid under both the u and v flags.
const gap = String.raw`[\p{Zs}\(\)（）.\-‐-―−－\/]*`, digit = String.raw`\p{Nd}`
const extension = String.raw`(?:(?:[eE][xX][tT][nN]?\.?|[xX]|#)\p{Zs}*${digit}{1,6})?`
export const phonePattern = `${gap}(?:[+＋](?:${gap}${digit}){7,16}|${digit}(?:${gap}${digit}){4,17})${gap}${extension}`
const whole = new RegExp(`^(?:${phonePattern})$`, 'u')
export const phoneNumber = value => whole.test(value)

// Numbers in the North American plan have one national way to be written, so
// Pane can format them. Every other number is shown as its owner wrote it.
const northAmerican = /^(?:\+?1[ .-]?)?\(?([2-9]\d{2})\)?[ .-]?([2-9]\d{2})[ .-]?(\d{4})$/
export const northAmericanParts = value => northAmerican.exec(value)?.slice(1)

const plainDigit = character => {
  const code = character.codePointAt(0)
  let zero = code
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--
  return String((code - zero) % 10)
}
/** The address a tap dials. "+44 (0)20" drops the zero that is only for calls inside the country. */
export function phoneLink(value) {
  const digits = text => text.replace(/\P{Nd}/gu, '').replace(/\p{Nd}/gu, plainDigit)
  const [number, extra = ''] = value.normalize('NFKC').split(/[a-z#]+/i), abroad = number.includes('+')
  const parts = northAmericanParts(number.trim()), extension = digits(extra)
  const dialled = parts ? '+1' + parts.join('') : (abroad ? '+' : '') + digits(abroad ? number.replace(/\(0\)/, '') : number)
  return 'tel:' + dialled + (extension ? ';ext=' + extension : '')
}
