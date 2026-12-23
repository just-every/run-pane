/** A name as mail may repeat it. Whatever holds a line break, a web address or a phone number, or is longer
 * than a name, is a message of the stranger who typed it, so the mail says the other word. */
export const mailName=(name:string,otherwise:string)=>name.length>80||/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069@\\<>[\]{}|]|:\/|www\.|[.\uff0e\u3002\uff61]\p{L}{2,}(?![\p{L}\p{N}])|\d(?:[^\p{L}\d]{0,3}\d){3}/iu.test(name.normalize('NFKC'))?otherwise:name
/** One bare address. Mail programs read `words<address>` as a name and an address, so the signs that part them are
 * refused: what a stranger types can then never stand as a name beside somebody else's address. */
export const isAddress=(value:string)=>value.length<=254&&/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(value)
