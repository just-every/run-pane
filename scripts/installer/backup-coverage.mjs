import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

// The form accepts an enquiry into the live store first; the job that runs each
// minute moves it to the database, which is all that an archive reads.
/** How many accepted enquiries are not in the database yet; null when the live store cannot be read. */
export async function waitingEnquiries(root) {
 const stores = join(root, '.wrangler/state/v3/do'), files = [];
 try {
  for (const store of (await readdir(stores)).filter(name => name.endsWith('-PaneLive')))
   for (const name of await readdir(join(stores, store))) if (name.endsWith('.sqlite') && name !== 'metadata.sqlite') files.push(join(stores, store, name));
 } catch (error) { return error.code === 'ENOENT' ? 0 : null; }
 try {
  const { DatabaseSync } = await import('node:sqlite');
  let waiting = 0;
  for (const file of files) {
   const store = new DatabaseSync(file, { readOnly: true });
   try {
    if (store.prepare("SELECT 1 FROM sqlite_master WHERE name='_cf_KV'").get()) waiting += store.prepare("SELECT COUNT(*) AS n FROM _cf_KV WHERE key>='message:' AND key<'message;'").get().n;
   } finally { store.close(); }
  }
  return waiting;
 } catch { return null; }
}

/** Says after an export what the archive leaves out that a restore would miss. */
export function withCoverage(portability) {
 return { ...portability, async export(context) {
  const receipt = await portability.export(context), waiting = await waitingEnquiries(context.root);
  if (waiting === null) context.store.report('Unknown: the live store could not be read, so enquiries that are not in the inbox yet may be missing from this archive.');
  else if (waiting) context.store.report(`NOT IN THIS ARCHIVE: ${waiting} accepted ${waiting === 1 ? 'enquiry' : 'enquiries'} not in the inbox yet. Run rer dev until it prints RER_SCHEDULED with ok, stop it with rer dev --stop, then export again to a new file.`);
  context.store.report('Not in any archive: .dev.vars (with INSTALLATION_KEY), sessions, agent keys and the planned dates agents made. Copy .dev.vars to the same private place as the archive.');
  return { ...receipt, waitingEnquiries: waiting };
 } };
}
