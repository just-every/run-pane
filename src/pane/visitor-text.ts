/** One bare address. Mail programs read `words<address>` as a name and an address, so the signs that part them are
 * refused: what a stranger types can then never stand as a name beside somebody else's address. */
export const isAddress=(value:string)=>value.length<=254&&/^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(value)
