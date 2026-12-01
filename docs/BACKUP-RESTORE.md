# Back up and restore

A Pane archive saves your local site and inbox, with an integrity receipt.
Keep it private: it contains customer data. Export and import are local
operations; remote transfer is unsupported.

## Make a backup

Stop development or preview so nothing writes while you export:

```sh
rer dev --stop
rer preview --stop
rer export --output exports/pane.rer
```

Choose a new filename for each backup. The checkout's `exports/` directory is
Git-ignored and protected from the app's public listener. Prefer an absolute
path in a private backup directory outside the checkout. Do not put archives
in `public/`, source or build folders. Copy a verified backup somewhere safe
before deleting or resetting your installation. If an older checkout already
tracked an archive, an ignore rule does not remove it from Git.

The archive includes site revisions (including styles, form definitions and
settings), the live selection in D1, messages with their submitted field keys
and values, private attachments, visits, approvals, import records and durable
owner records. Active sessions, local development identities, secrets and
transient runtime state are excluded. Retain the exact adaptation commit and
its lockfile alongside the backup, and preserve private runtime settings in
your credential store. See the custody limits below for durable live storage.

## Restore into an empty installation

Use a destination with the same code and dependencies and no existing local
data. Do not import over an installation you still need.

```sh
rer import --input /absolute/private/path/pane.rer --yes
rer dev
```

Import validates the archive and refuses a nonempty destination. `rer dev`
establishes any missing local setup and opens a fresh owner session. Open its
private `RER_OPEN` link and confirm the owner again if requested. Saved domain
and owner records are retained; active sessions and private local settings
are not restored.

To deliberately empty an existing destination, first stop it and export any
data you need. `rer reset --yes` deletes its declared local state and private
settings. It keeps source, dependencies and files in `exports/`. Never reset
the only copy of your site or inbox.

## Restore with erasure history

An archive made before a message was erased may still contain that message.
Supply a later archive from the same installation as an erasure journal:

```sh
rer import --input /private/path/older.rer --journal /private/path/later.rer --yes
```

If the older archive contains rows that the later journal marks erased, the
restore is refused. This is a refusal, not automatic removal from the archive.
A fresh destination cannot know about an erasure without that later journal.
Keep an up-to-date backup after erasing data, and manage older copies accordingly.

## Rehearse a seed upgrade

1. Record the running adaptation commit with `git rev-parse HEAD` and make a
   fresh native archive while the installation is stopped. Keep this archive
   and the original installation available throughout the rehearsal.
2. Create an empty checkout at that exact commit under a separate directory.
   Install its locked dependencies with `rer install`, then import the
   archive there using the restore command above. Start it and confirm the
   live site, native owner sign-in and a known enquiry and its CSV values.
3. Stop the rehearsal server, then merge the reviewed upstream seed revision
   into the **rehearsal checkout**.
   Resolve conflicts in the adaptation and dependency lockfile, keeping
   applied migration filenames and bytes. Put any schema changes in forward
   migrations under `migrations/core/`. If you add tables containing business
   data, update the archive policy in `scripts/pane-policy.mjs` and test
   export and restore for them.
4. Run `rer install` and `rer dev` on the merged checkout to apply migrations
   to the **restored data in place**. Repeat the checks from step 2, submit a
   fresh enquiry and verify the adapted workflow. Stop it and run `rer verify`.
   Record the tested source revision before repeating the upgrade on the real
   copy.
5. If the upgrade fails, keep the failed store for diagnosis. Restore the
   pre-upgrade archive into an empty checkout at its recorded pre-upgrade
   commit. Reverting Git alone leaves migrated D1 data on disk.

Keep reviews and smoke-test data private. If the original installation has
accepted new enquiries or erasures since the rehearsal backup, take a fresh
backup before the real upgrade and retain the current erasure journal.

For all supported flags and the exact reset inventory, read the
[local command reference](../RUN-LOCALLY.md).

## Check archive transport

The restore journey in `scripts/archive-transport-journey.mjs` creates three
isolated local installations from the current checkout and its dependencies.
It prepares published revisions, a rollback, an unpublished draft and completed
and undone imports through native authenticated routes, then runs the documented
`rer export` and `rer import` commands. It compares every retained revision's
identity, snapshot, hash, actor and timestamp, the live selection, approvals and
all import journal and original-custody records. It also checks the adaptation's
confirmation page and reproduces its filtered field CSV after restore. A fresh
native owner sign-in reopens the restored workspace and retained import reports.
The source session cannot sign in at the destination. A separate populated
installation refuses import and retains its existing product and owner records.

Run it after building the application:

```sh
node scripts/archive-transport-journey.mjs
```

The existing archive test in `tests/pane.test.mjs` runs this journey during
Verify and retains the later-erasure-journal refusal assertion. Optional
`--browser` captures the restored editor, import journals and live site at
1440 and 390 pixels. The journey deletes its isolated installations on exit.
It never resets or exports your checkout's local data.

This is installation-archive proof. Open-format exports and remote transfer are
separate capabilities. Durable live snapshots and pending enquiry receipts need
separate custody. An empty live cache can rebuild on the first public read
from the restored D1 live selection. If the installation uses durable intake,
leave it running after intake has stopped so the scheduled drain can write the
remaining enquiries to D1. Check that the latest expected receipts and
attachments appear in Inquiries before stopping the app and exporting.
Keep the original durable storage if delivery is still pending. Restoring
content supplies neither outbound-work replay permission nor restored credentials.
