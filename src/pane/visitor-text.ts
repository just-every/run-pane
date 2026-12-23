/** A name as mail may repeat it. Whatever holds a line break, a web address or a phone number, or is longer
 * than a name, is a message of the stranger who typed it, so the mail says the other word. */
export const mailName=(name:string,otherwise:string)=>name.length>80||/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(name)||looksLikeMessage(name)?otherwise:name
// Address endings whose first letter carries a vowel sign. Any such word would take names like के.पी.सिंह for one.
const endings='भारत|भारतम्|भारोत|कॉम|नेट|संगठन|বাংলা|ভারত|ভাৰত|ਭਾਰਤ|ભારત|ଭାରତ|சிங்கப்பூர்|భారత్|ಭಾರತ|ഭാരതം|ලංකා'.normalize('NFKC')
const message=new RegExp(`[@\\\\<>[\\]{}|]|:/|www\\.|[.\\uff0e\\u3002\\uff61](?:\\p{L}{2,}(?![\\p{L}\\p{N}])|(?:${endings})(?![\\p{L}\\p{M}\\p{N}]))|\\p{Nd}(?:[^\\p{L}\\p{Nd}]{0,8}\\p{Nd}){3}`,'iu')
/** Read without the signs nobody sees, which could part an address. */
const looksLikeMessage=(name:string)=>message.test(name.normalize('NFKC').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu,''))
/** One bare address. Mail programs read `words<address>` as a name and an address, so the signs that part them are
 * refused: what a stranger types can then never stand as a name beside somebody else's address. */
export const isAddress=(value:string)=>value.length<=254&&/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(value)
