// Finding an inquiry `m` by words of its name, email address or message, for people and agents alike.
/** Takes what `searched` returns, twice. */
export const matches="(?='[]' OR EXISTS(SELECT 1 FROM json_each(?) t WHERE instr(lower(m.name||char(10)||m.email||char(10)||m.message),t.value)>0))"
/** SQLite folds A to Z only, so an accented letter is looked for in both cases. */
const folded=(text:string)=>[...new Set([text.toLowerCase(),...[/(?<![\p{L}\p{M}])[^\u0000-\u007f]/gu,/[^\u0000-\u007f]/gu].map(letters=>text.toLowerCase().replace(letters,letter=>letter.toUpperCase()))])]
export const searched=(words:string)=>JSON.stringify(words?folded(words):[])
