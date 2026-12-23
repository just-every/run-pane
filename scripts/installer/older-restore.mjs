import { basename, relative } from 'node:path';
import { RerError } from '@runeditrun/rer/errors';
import { fileRecords } from '@runeditrun/rer/internal/modules/portability/files.mjs';
import { tombstone } from '@runeditrun/rer/internal/modules/portability/journal.mjs';

/** What an archive says about itself. Undefined when it cannot be read: the restore then says why. */
async function manifest(path) {
 try { for await (const record of fileRecords(path)) return record.kind === 'manifest' ? record : undefined; } catch { return undefined; }
}

// Pane erases a person in place: a place on a list, a former teammate and the activity log keep their rows without
// the name. An older archive still has the name in those rows, and nothing in it says which ones to change. It also
// lacks every cancelled place, revoked approval and closed access since. A backup from after the erasure has it all.
/** Refuses an older archive when people were erased in place between it and the later one given with --journal. */
export function withLaterErasures(portability) {
 return { ...portability, async import(context) {
  const [older, later] = context.journal ? await Promise.all([manifest(context.path), manifest(context.journal)]) : [];
  const newer = older && later && older.sourceIdentity === later.sourceIdentity && later.epoch > older.epoch;
  if (newer && later.journal?.includes(await tombstone(later.sourceIdentity, 'rer_portability_state', { id: 1 })))
   throw new RerError('restore_refused', `Restore refused (erasure_epoch): people were erased after ${basename(context.path)} was made, and it still holds them. Nothing was restored. Restore the later backup alone: rer import --input ${JSON.stringify(relative(context.root, context.journal))} --yes. Those people are not in it, and it has every cancellation and withdrawal up to the day it was made.`, 4);
  const receipt = await portability.import(context);
  if (newer) context.store.report(`Taken from the later archive: only what was erased since. A place cancelled, an approval revoked or access closed after ${older.exportedAt.slice(0, 16).replace('T', ' ')} UTC is not in this restore. Do those again before anybody uses it.`);
  return receipt;
 } };
}
