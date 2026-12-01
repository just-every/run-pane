# Back up and restore

A Pane archive saves your local site and inbox, with an integrity receipt.
Keep it private: it contains customer data. Export and import are local
operations; remote transfer is unsupported.

## Make a backup

Before a final backup, pause submissions and publishing, then open **Sites → Installation
backup → Check backup status** as the owner. The page reports whether the
durable intake queue holds inquiries and whether an existing durable live
snapshot differs from the database selection. The same check is available
at `GET /api/pane/backup/status` with a native owner session. If inquiries
are waiting, leave the source running and allow its scheduled drain to
finish. Confirm the inquiries and any files are in the inbox. If the status
is unavailable or the live revisions differ, resolve that before relying on
the archive. The status is a point-in-time check.

Then stop development or preview so nothing writes while you export.
Create a private directory outside the checkout and keep its path handy.

```sh
rer dev --stop
rer preview --stop
rer export --output /absolute/private/path/pane.rer
```

Choose a new filename for each backup. `exports/` is protected from the app's
public listener. An absolute path outside the checkout is also accepted, such
as a private backup directory. Do not put archives in `public/`, source or
build folders. Copy a verified backup somewhere safe before deleting or
resetting your installation.

The archive includes site revisions and their assets, the database's live
selection, messages and structured answers, private uploads, replies,
inquiry assignments and follow-up history, visits, approvals, import
records, and durable operator records and Pane grants. The archive is the
Pane-to-Pane restore format. To take readable inquiry data to another
tool, use **Inquiries → Download submissions** once per form, with both
dates blank. Keep the native archive for historical unstructured messages,
private file bytes and records outside those CSVs.

Keep the exact source revision, dependency lock and private configuration
in separate custody. Sessions, local sign-in identities, agent credentials,
private configuration, AI proposals and history, retained rejected content,
and transient runtime state are outside the installation archive. Independent
durable live snapshots and undrained receipts also require separate custody.
The archived database can seed the live site on a fresh install, subject to
the publication check above. The [adapter policy](../scripts/pane-policy.mjs)
lists Pane's table coverage.

## Restore into an empty installation

Check out the same source in a separate directory and install its pinned
dependencies with `rer install`. Import before running setup or dev on the
destination. Use a different, free port when running it alongside the source.

```sh
rer import --input /absolute/private/path/pane.rer --yes
rer dev
```

Import validates the archive and refuses a nonempty destination. `rer dev`
establishes any missing local setup and opens a fresh owner session. Open its
private `RER_OPEN` link and confirm the owner again if requested. Saved domain
and owner records are retained; active sessions and private local settings
are not restored. Verify the live site, a known inquiry and its private file
if present, a CSV download, and both owner and teammate access. An inquiry
assignee should still have their saved Pane grant and inbox-only landing page.
If the owner used a custom mailbox, keep it when providing local setup answers.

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

For all supported flags and the exact reset inventory, read the
[local command reference](../RUN-LOCALLY.md).

## Check archive transport

The restore journey in `scripts/archive-transport-journey.mjs` creates three
isolated local installations from the current checkout and its dependencies.
It prepares published revisions, a rollback, an unpublished draft and completed
and undone imports through native authenticated routes, then runs the documented
`rer export` and `rer import` commands. It compares every retained revision's
identity, snapshot, hash, actor and timestamp, the live selection, approvals and
all import journal and original-custody records. A fresh native owner sign-in
reopens the restored workspace and retained import reports; the source session
cannot sign in at the destination. A separate populated installation refuses
import and retains all its existing product and owner records.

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
separate custody; they are not covered by this local archive. Restoring content
supplies neither outbound-work replay permission nor restored credentials.
