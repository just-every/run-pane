import { basename, relative } from 'node:path';
import { RerError } from '@runeditrun/rer/errors';
import { fileRecords } from '@runeditrun/rer/internal/modules/portability/files.mjs';
import { tombstone } from '@runeditrun/rer/internal/modules/portability/journal.mjs';

/** What an archive says about itself. Undefined when it cannot be read: the restore then says why. */
async function manifest(path) {
 try { for await (const record of fileRecords(path)) return record.kind === 'manifest' ? record : undefined; } catch { return undefined; }
}

const listsStops = archive => archive.tables.some(table => table.name === 'pane_stops' && table.count);
/** The stops in an archive, read part by part. An erased person's stop counts, a mark without any stop does not. */
async function* stopsIn(path) {
 for await (const record of fileRecords(path)) for (const item of record.items ?? []) if (item.table === 'pane_stops' && item.row.source !== 'erased') yield item.row;
}
/** How many people's stops only the later archive knows. The older one may know an earlier word of the same person: a yes
 * after that would win over it, so it does not count. An archive from before Pane kept stops knows none. */
async function stopsLacking(context, older, later) {
 const lacking = new Map();
 if (listsStops(later)) for await (const { hash, at } of stopsIn(context.journal)) lacking.set(hash, at);
 if (lacking.size && listsStops(older)) for await (const { hash, at } of stopsIn(context.path)) if (at >= lacking.get(hash)) lacking.delete(hash);
 return lacking.size;
}

// Pane erases a person in place: a place on a list, a former teammate and the activity log keep their rows without
// the name. An older archive still has the name in those rows, and nothing in it says which ones to change. It also
// lacks every cancelled place, revoked approval and closed access since. A backup from after the erasure has it all.
// A stop moves no epoch, so it is looked up in the rows. Stops are only ever added: the later of two archives lacks
// none, also when the two are given the wrong way round.
/** Refuses an older archive when people were erased in place, or said stop, between it and the later one given with --journal. */
export function withLaterErasures(portability) {
 return { ...portability, async import(context) {
  const [older, later] = context.journal ? await Promise.all([manifest(context.path), manifest(context.journal)]) : [];
  const related = older && later && older.sourceIdentity === later.sourceIdentity, newer = related && later.epoch > older.epoch;
  const chosen = basename(context.path), alone = path => `rer import --input ${JSON.stringify(relative(context.root, path))} --yes`;
  if (newer && later.journal?.includes(await tombstone(later.sourceIdentity, 'rer_portability_state', { id: 1 })))
   throw new RerError('restore_refused', `Restore refused (erasure_epoch): people were erased after ${chosen} was made, and it still holds them. Nothing was restored. Restore the later backup alone: ${alone(context.journal)}. Those people are not in it, and it has every cancellation and withdrawal up to the day it was made.`, 4);
  // An archive that cannot be read to its end is read again by the restore before it writes anything, and refused there with the reason.
  const lacking = related && later.epoch >= older.epoch ? await stopsLacking(context, older, later).catch(() => 0) : 0;
  if (lacking) {
   const refused = `Restore refused (stops_missing): ${lacking.toLocaleString('en-US')} ${lacking === 1 ? 'person' : 'people'} told the company not to write to them, and only ${basename(context.journal)} knows it. After a restore of ${chosen} they could get letters again. Nothing was restored.`;
   // Two copies of one installation went on side by side, or a clock was wrong. Neither archive has to hold everything.
   throw new RerError('restore_refused', later.exportedAt < older.exportedAt
    ? `${refused} By its date ${chosen} is the later backup of the two, so find out first which one is right. Then restore that one alone: ${alone(context.journal)}, or ${alone(context.path)} and give Pane the missing stops before anybody writes.`
    : `${refused} Restore the later backup alone: ${alone(context.journal)}. It has every stop, cancellation and withdrawal up to the day it was made.`, 4);
  }
  const receipt = await portability.import(context);
  if (newer) context.store.report(`Taken from the later archive: only what was erased since. A place cancelled, an approval revoked or access closed after ${older.exportedAt.slice(0, 16).replace('T', ' ')} UTC is not in this restore. Do those again before anybody uses it.`);
  return receipt;
 } };
}
