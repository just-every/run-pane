# Back up and restore

A backup is done when a copy of it has been opened somewhere else and compared.
Copies hold customer data and, some of them, keys: keep them private, outside
`public/`, source and build folders, and one of them on another device.

| Installation | Copy | Holds |
|---|---|---|
| Local | [A full copy](#a-full-copy) of the stopped folder | Everything, settings and keys too. The best one before an update |
| Local | [An archive](#an-archive) from `rer export` | Site, inbox, files, places, approvals and history in one checked file. Not the settings and connections [listed below](#what-an-archive-leaves-out) |
| Hosted | [A database file](#back-up-a-hosted-installation) from Cloudflare | Every table. Not the key that opens its stored secrets, which is in `.rer/deploy`, and not the settings of the Worker, such as the mail key, the sender and the domain. Nobody can read a Worker's secrets back: keep them in your password store |

## A full copy

Messages that visitors sent in the last minute wait outside the inbox. Let them
arrive first, then stop Pane and copy four folders and files:

```sh
rer dev            # wait for a line RER_SCHEDULED with ok, then stop it
rer dev --stop
rer preview --stop
mkdir -m 700 /private/path/pane-copy
cp -a .wrangler .rer .seed .dev.vars /private/path/pane-copy/
git rev-parse HEAD > /private/path/pane-copy/commit.txt
```

A name that does not exist in your checkout can be left out. To put it back:
take a checkout of the commit in `commit.txt`, run `rer install`, and copy the same names into
it before the first `rer dev`. It then is the same installation, with its agents, dates
and connections. Never run both at once: planned publications, reminders and
deliveries to the sales tool would happen twice.

To try the copy while the original is still in use, delete the `INSTALLATION_KEY` line from
the `.dev.vars` of the trial before its first start. Its sales tool and Stripe connection then stay
closed, and nothing reaches them. Give it another port with
`rer setup --owner-email THE_OWNER --port N`, compare as in [Prove it](#prove-it), and delete the trial afterwards.

## An archive

Let the last messages arrive and stop Pane as above, then:

```sh
rer export --output exports/pane.rer
```

Choose a new filename for each backup. `exports/` is protected from the app's
public listener. An absolute path outside the checkout is also accepted.

If the output says `NOT IN THIS ARCHIVE`, accepted messages are still waiting.
Start `rer dev`, wait for `RER_SCHEDULED` with `ok`, stop it and export again to a new
name. Keep `.dev.vars` beside the archive: it holds the settings, such as those for mail.
After a restore, copy the lines you still need into the new `.dev.vars`.

In `rer dev` started without a terminal, that line reads `"event":"scheduled"` with `"ok":true` in
the log that it names.

### What an archive leaves out

- The connections to a sales tool and to Stripe, and to your Business.
- Agent tokens, grants, planned dates that agents set, pending publication
  requests, and whether agents are stopped. A restored Pane has no agent access.
- Sign-in sessions. Team members come back without sign-in: the owner
  [invites each again](AGENT.md#composable-team-roles).
- The settings for keeping rejected messages and suspected spam. They come back off.
- The record of which comment notifications were sent.
- Messages that had not reached the inbox when you exported.
- The result of an unsent message about a place: it shows `unknown`, so that nobody sends it twice.

Attached files are in the archive's rows, so `0 files` in the output is no loss.

Everything else comes back, including what the owner approved for a later date,
each person's marketing choice, closed and refused states, and erasure marks.

### Restore an archive

Use an empty destination with the same commit. Do not import over an
installation you still need.

```sh
git clone https://github.com/just-every/run-pane.git pane-restored
cd pane-restored
git checkout COMMIT_OF_THE_BACKUP
rer install
rer import --input /private/path/pane.rer --yes
rer setup --owner-email THE_OWNER
rer dev
```

`THE_OWNER` is the owner's address in the backup. Without that setup step
`rer dev` makes up a local owner and is refused, because the data belongs to somebody else.
Import checks the archive and refuses a destination that holds data.

Then:

1. Approved work whose date has passed is published within the first minutes. Compare
   the live pages with what the owner expects before visitors see them.
2. Events appear on the website after the first `RER_SCHEDULED` with `ok`.
3. Let the owner invite the team, connect the sales tool and Stripe again, set the two spam
   settings, and [issue new grants deliberately](AGENT.md#stop-upgrade-and-recover).

### Prove it

Export the restored installation and compare the counts that both exports print:
tables and rows. A few rows more are normal, from setup and your own sign-in. Then open in the
copy, against the original: the live pages signed out, the number of inquiries
and the newest one with its attachment, an event with its list, the posts, and the planned
dates under Sites. Say which of these you compared. An import without an error is not a proof.

To deliberately empty a destination, stop it and export what you need.
`rer reset --yes` deletes its local state and private settings. It keeps source,
dependencies and files in `exports/`. Never reset the only copy.

## Back up a hosted installation

`rer export` does not read a hosted database. Cloudflare's own export does. It
needs `CLOUDFLARE_ACCOUNT_ID` and a `CLOUDFLARE_API_TOKEN` with `D1: Edit`. `DATABASE` is the
name that `rer deploy --dry-run` prints, usually `pane-production-db`.

```sh
pnpm exec wrangler d1 export DATABASE --remote --output /private/path/pane.sql
node scripts/hosted-copy.mjs prepare /private/path/pane.sql /private/path/pane-restore.sql
cp -a .rer/deploy /private/path/deploy-record
git rev-parse HEAD > /private/path/commit.txt
```

The second line matters. The exported file alone cannot be loaded again: D1 refuses
SQL statements over 100 KB, and one saved website version is often longer. `prepare` writes
a file with the same rows that D1 accepts, and checks that they are the same. It refuses a
file that broke off, or that another release made. D1 answers no requests while it exports, so choose a quiet minute.
Messages of the last minute may not be in it yet.

Prove it in an empty checkout of the same commit on your own computer:

```sh
rer install
pnpm exec wrangler d1 execute foundation --local --persist-to .wrangler/state --yes --file /private/path/pane-restore.sql
pnpm exec wrangler d1 export foundation --local --output /private/path/again.sql
node scripts/hosted-copy.mjs compare /private/path/pane.sql /private/path/again.sql
rer setup --owner-email THE_OWNER
rer dev
```

`compare` checks every row of every table and answers `"same": true`, or names the tables that differ.
Do it before setup, which adds rows. This gives you a working Pane that sends no mail.
A connected sales tool stays closed, because the copy has another `INSTALLATION_KEY`. Leave it so:
with the real key, both would deliver the same inquiries.

### Undo damage in a hosted database

Cloudflare keeps the last days of a D1 database: 30 on a paid plan, 7 on a free one.
Make a backup of the present state first, because everything written since that moment is undone.

```sh
pnpm exec wrangler d1 time-travel info DATABASE --timestamp 2026-12-01T08:00:00Z
pnpm exec wrangler d1 time-travel restore DATABASE --timestamp 2026-12-01T08:00:00Z
```

Before it, let your agent [read who said stop](AGENT.md#people-who-said-stop) and keep that list private.
Afterwards give Pane the stops of that list again, and [repeat every erasure](#an-older-backup-with-an-erased-person)
made since. Neither command compares the two states for you, and people could get letters that they had stopped.

### Put a hosted backup back on Cloudflare

Use this when the database or the whole installation is gone, or the damage is older than Time Travel
reaches. `rer deploy` refuses a missing database so that it does not start an empty one, so
the backup goes into a new environment:

1. Load the backup [on your own computer](#back-up-a-hosted-installation) first, so that the company can read
   its data while you work.
2. If the old installation still runs, make a last backup and delete its cron trigger in the
   Cloudflare dashboard (the Worker, Settings, Triggers), or both send and publish the same.
3. In a checkout of the commit in `commit.txt`, write `.rer/deploy/restored.secrets.env` with mode 0600
   and one line in it: `INSTALLATION_KEY=` from the saved `production.secrets.env`. rer then uses that key
   and does not make a new one. Put the mail settings in a second private file. Then:

   ```sh
   rer install
   rer deploy --environment restored --env-file /private/path/restored.env
   node scripts/hosted-copy.mjs prepare /private/path/pane.sql /private/path/pane-over.sql --replace
   pnpm exec wrangler d1 execute NEW_DATABASE --remote --yes --file /private/path/pane-over.sql
   pnpm exec wrangler d1 export NEW_DATABASE --remote --output /private/path/again.sql
   node scripts/hosted-copy.mjs compare /private/path/pane.sql /private/path/again.sql
   ```

   `NEW_DATABASE` is the name that the deployment printed, usually `pane-restored-db`. With `--replace` the
   file first deletes the tables of the database it is loaded into. Never load it into one whose data
   you need. The minute job may add a few rows to schedules, activity and visits before you compare.
4. Sign in with `rer signin --environment restored`, compare the pages and numbers, and only then
   [move the domain](MOVE-IN.md#move-the-domain).

These hosted commands were checked with a local D1 and the pinned tools. They have
not been run against a real Cloudflare account.

## An older backup with an erased person

A backup made before an erasure still contains that person. Keep a list of
erasures outside Pane: the date and the inquiry's ID, not the name. After each erasure make
a new backup and, once it is proven, destroy the older ones.

- **You have a backup from after the erasure:** use that one. The person is not in it.
- **You have both and need the older one:** Pane can check it for you. Copy the later
  archive into `exports/` of the destination; `--journal` takes a path inside the checkout.

  ```sh
  rer import --input /private/path/older.rer --journal exports/later.rer --yes
  ```

  If a person was erased between the two, the import is refused with `erasure_epoch`
  before anything is written. Restore the later archive alone, as the message says. If only
  single inquiries were erased, the older archive is restored without them. A place cancelled,
  an approval revoked or access closed since then is not in it: do those again before
  anybody uses it.

  It is refused in the same way, with `stops_missing`, when the later archive holds a
  [stop](AGENT.md#people-who-said-stop) that the older one lacks, also when nobody was erased.
  Those people told the company not to write to them, and after the older archive they could get letters
  again. A stop that a person said again at a later time counts too. An archive from Pane 0.1.33 or before
  holds no stops at all. The message says how many people it is and names nobody.
- **You have only the older one, or need something from it:** a fresh destination
  cannot know about the erasure, so the person comes back. Restore it on your own computer
  without `--journal` and sign in with the link that `rer preview` prints. Before
  anybody uses it, erase everybody on your list again under Inquiries → Person
  privacy request, and search for them once more. Repeat what else people asked
  for since that backup: stops, withdrawn marketing agreement, cancelled places, closed grants.
  If agents were stopped, press Stop agents again under Sites → Agent publishing.
  Then export it, and destroy the older file.

Erased text can stay readable inside the local database file, although no table holds
it any more. An archive does not contain it, but a full copy does. So after an erasure keep an
archive. To clean the installation itself, make a full copy, run
`rer export`, `rer reset --yes`, and [import the archive](#restore-an-archive); when it is
proven, destroy that full copy too. This loses [what an archive leaves out](#what-an-archive-leaves-out).

Pane erases its own copy only. Its answer names a sales tool that has one too, and the mail
service may keep sent mail.

## Check archive transport

The restore journey in `scripts/archive-transport-journey.mjs` creates
isolated local installations from the current checkout and its dependencies.
It prepares published revisions, a rollback, an unpublished draft and completed
and undone imports through native authenticated routes, then runs the documented
`rer export` and `rer import` commands. It compares every retained revision's
identity, snapshot, hash, actor and timestamp, the live selection, approvals and
all import journal and original-custody records. A fresh native owner sign-in
reopens the restored workspace and retained import reports; the source session
cannot sign in at the destination. A separate populated installation refuses
import and retains all its existing product and owner records. A database file with a
saved version over 100 KB is prepared, loaded into an empty database and compared,
and one changed row is found.

Run it after building the application:

```sh
node scripts/archive-transport-journey.mjs
```

The existing archive test in `tests/pane.test.mjs` runs this journey during
Verify and retains the later-erasure-journal refusal assertion. Optional
`--browser` captures the restored editor, import journals and live site at
1440 and 390 pixels. The journey deletes its isolated installations on exit.
It never resets or exports your checkout's local data.

Restoring content supplies neither permission to repeat outbound work nor the
credentials for it.

For all supported flags and the exact reset inventory, read the
[local command reference](../RUN-LOCALLY.md).
