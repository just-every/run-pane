# Run, update and recover Pane

For the person or agent that keeps one company's Pane working. Every command
runs in the Pane checkout. All flags are in [RUN-LOCALLY.md](RUN-LOCALLY.md).

| You want to | Go to |
|---|---|
| Save everything, prove the copy, put it back | [Back up and restore](docs/BACKUP-RESTORE.md) |
| Move to a newer release | [Update](#update) |
| Undo an update | [Go back](#go-back) |
| Finish an update that stopped half way | [An update that stopped](#an-update-that-stopped) |
| Find out why something stopped working | [When something stopped working](#when-something-stopped-working) |
| Restore a backup from before a deletion | [An older backup with an erased person](docs/BACKUP-RESTORE.md#an-older-backup-with-an-erased-person) |

Two kinds of installation need different commands. **Local** runs with
`rer dev` or `rer preview` and keeps its data in `.wrangler/state`. **Hosted**
runs on Cloudflare and has `.rer/deploy/production.json` in the checkout that
deployed it. That checkout is part of the installation: only it holds the
deployment record and the installation key.

## Update

An update needs these steps, in this order. `RELEASE.json` of the new release
says in `agentUpdateInstructions` what differs for places, prices, permissions
and connected agents: search it for the parts this company uses. Where it asks to
settle or cancel dated work, that is for work due during the switch. Work the
owner approved for later stays approved and happens once on the new release.

### Local

1. Let the last messages arrive. Start `rer dev`, wait until it prints
   `RER_SCHEDULED` with `ok` after the last visitor, then `rer dev --stop`.
   Started without a terminal, it writes `"event":"scheduled"` with `"ok":true` to
   the log that it names. That log keeps earlier runs, so check the time.
2. Copy the stopped installation, as in
   [A full copy](docs/BACKUP-RESTORE.md#a-full-copy). This copy is the way back.
3. Write down the numbers on the Inquiries and Sites pages, and the planned dates.
4. Switch and start:

   ```sh
   git fetch --tags origin
   git checkout TAG
   rer install
   rer dev
   ```

   `TAG` is the release you want, such as `v0.1.29`. `rer dev` applies the new migrations by
   itself, each once, before it starts. Nothing else is needed for them.
5. Compare the numbers and dates, open the live pages signed out, and wait for
   one more `RER_SCHEDULED` with `ok`.

You may skip releases: the migrations of all releases between are applied in order.

### Hosted

1. Make a [hosted backup](docs/BACKUP-RESTORE.md#back-up-a-hosted-installation)
   and prove it. Keep `.rer/deploy` with it.
2. Write down the numbers, the planned dates and the Worker version that serves
   (`pnpm exec wrangler deployments list --name WORKER`).
3. In the checkout that deployed Pane, with the new release committed there
   beside the company's own changes:

   ```sh
   rer install
   rer deploy --dry-run
   rer deploy
   ```

   The dry run names the Worker, the database and every migration without
   contacting Cloudflare. `rer deploy` applies new migrations, switches the Worker
   and checks its health. It keeps all settings and secrets that the Worker has.
4. Compare the numbers and dates, open the live site signed out, and see under
   Sites that **Last checked** moves on within two minutes.

Visitors can write during the switch. Accepted messages wait in the Worker's own
storage, which an update leaves alone, and reach Inquiries with the next minute.

## Go back

Applied migrations stay. Never delete their tables or their records: the
earlier release runs beside them unless its notes say otherwise. Read what
`agentUpdateInstructions` says after "To undo".

- **Local:** stop, make another full copy, `git checkout` the earlier tag,
  `rer install`, `rer dev`. The earlier release starts on the newer database.
  What came in since the update is kept.
- **Hosted, no new migrations in the update:** `rer deploy --put-back VERSION_ID`
  with the version you wrote down.
- **Hosted, with new migrations:** the earlier `rer deploy` refuses the newer
  database, and `--put-back` refuses too. Bring the earlier Worker version back with
  `pnpm exec wrangler rollback VERSION_ID --name WORKER`. Before the next
  `rer deploy`, bring the newer version back the same way: rer refuses a Worker
  whose serving version is not the one in its record. If it still refuses, keep
  the site as it serves and ask for help. Do not delete the record in `.rer/deploy`.

Go back to the copy from before the update only when data was damaged. Everything
that came in since then is missing from it, so save the present state first.

## An update that stopped

Nothing is lost by stopping. Do not edit or delete tables in your only copy.

1. Make a [full copy](docs/BACKUP-RESTORE.md#a-full-copy) of the present state, or
   a hosted backup.
2. Run the same command again: `rer setup --owner-email THE_OWNER` locally
   (`OWNER_EMAIL` in `.dev.vars` is the address), `rer deploy` when hosted. It continues after the last recorded migration.
   Use `rer setup`, not `rer dev`, because it names the migration that fails.
3. See what is recorded and what is open. `rer doctor` does not check this.

   ```sh
   pnpm exec wrangler d1 migrations list foundation --local --persist-to .wrangler/state
   ```

   Hosted: `pnpm exec wrangler d1 execute DATABASE --remote --command "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 5"`.
4. If it stops with `already exists` or `duplicate column`, a migration ran in part
   without being recorded. Local: put back the full copy from before the update
   and update again. Messages that arrived since are only in the copy from step 1.
   Hosted: use [Time Travel](docs/BACKUP-RESTORE.md#undo-damage-in-a-hosted-database)
   to the moment before the update, then `rer deploy`.
5. Without a copy from before: rehearse in a second checkout with a full copy. There run
   only the commands below, never `rer dev`, which would send to the sales tool a second time. Read
   the failing file in `migrations/core`. Only a table that this file creates and that
   holds no row may be dropped, and then step 2 runs the whole file:

   ```sh
   pnpm exec wrangler d1 execute foundation --local --persist-to .wrangler/state --command "SELECT count(*) FROM TABLE_NAME"
   pnpm exec wrangler d1 execute foundation --local --persist-to .wrangler/state --command "DROP TABLE TABLE_NAME"
   ```

   Run `pnpm exec wrangler d1 export foundation --local --output FILE` before and after, and
   `node scripts/hosted-copy.mjs compare` on the two files: only the new tables and
   `d1_migrations` may differ. Then do the same to the original.
6. Messages that came in just before the stop reach Inquiries with the first minute
   after the start, so the number may grow. That is right.

## When something stopped working

Look first. Make a backup before you change the database; putting back one setting needs
none. `/health` and `rer doctor` can be fine in every one of these cases.

| What you see | Look at | Mend |
|---|---|---|
| Planned publications, reminders or new messages do not appear. Sites says **Planned work stands still**, or **Last checked** is older than ten minutes | The job that runs every minute: `crons` in `deploy.json` and `triggers.crons` in `wrangler.jsonc` must both hold `* * * * *` | Put it back, commit, `rer deploy`. Locally `rer dev` runs it, and nothing runs while Pane is stopped |
| Answers show **failed**, sign-in links do not arrive | `why` beside the answer, or under it in Inquiries. The mail service refused the key or the sender | Ask the owner for a new key from the mail service. `rer deploy --set-secret MAIL_API_KEY` with the value in a private `--env-file`. Then send one failed answer again. When it is accepted the key works: send the others that failed, and none that was accepted. A sign-in link proves it only in the owner's mailbox, because the page says the same either way, and after a few tries it refuses for 15 minutes |
| The sales tool or Stripe no longer works, and Pane names `INSTALLATION_KEY` | The key that seals stored secrets is missing or was replaced | Hosted: the line `INSTALLATION_KEY=` in `.rer/deploy/production.secrets.env` must hold the earlier key. Take the file from your backup if it is not there, then `rer deploy`, which gives the Worker a key it lacks. Local: put the line back into `.dev.vars` and start again. Inquiries that failed for this reason go out by themselves. In Stripe, look at the webhook's failed events since then and resend them; Pane counts each once |
| The same, and the earlier key is lost, or the Worker holds another one | Nothing can open those two secrets again. rer does not replace a key by hand | Without any key: `rer deploy` makes a new one, locally `rer setup --owner-email THE_OWNER`. Then the owner enters the secret again under Inquiries → Sales tool, and connects Stripe again. Connections to other services that Pane holds a key for are made again too. The website, inbox, places and payment records do not depend on this key |
| The form tells visitors it cannot take messages | `formStatus` names what is missing | Usually Cloudflare Turnstile: `rer deploy` makes the widget and names what it lacks |
| Pane does not start after an update | `rer setup --owner-email THE_OWNER` names the failing step | [An update that stopped](#an-update-that-stopped) |
| `This action requires a native owner sign-in` | You used the link of `rer dev` | Stop it and use the link that `rer preview` prints |

When the minute job returns, everything that the owner had approved happens late,
once, within a minute or two. So look at the planned work under Sites first.
Cancel a post in Posts and an item in its Publication settings when it should no
longer appear. A page cannot be cancelled: approve a later time for it. Dates that an agent set do not run
when they are more than fifteen minutes late: the agent asks again. Reminders
go out once.

Do not use `rer deploy --rotate-secret INSTALLATION_KEY` while a sales tool or
Stripe is connected. It does not carry those two secrets over, so the owner
would have to enter them again.

Tell the owner what was wrong, since when, what happened late, and what you could not
check. An accepted mail is not a read one.

## Set up and check a checkout

```sh
rer install
rer setup --owner-email you@example.com
rer dev
```

Without `rer`, start with `npx -y @runeditrun/rer dev just-every/run-pane`
(without Node: `curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-pane`).
Use the owner's real mailbox. Development mail is not sent. Private settings are in
`.dev.vars` with mode 0600; keep `RER_OPEN` links private. `rer verify` builds and
tests, `rer describe` lists what the checkout can do, and
`rer check --profile first-party` checks the command contract. `rer reset --yes`
deletes all local data and settings except files in `exports/`.

Never put a credential, owner secret or local resource ID in source. A schema
change needs a forward migration; applied migration files never change.

## Deployment

`rer deploy --dry-run` checks the declaration and builds without contacting
Cloudflare. A real deployment needs `CLOUDFLARE_ACCOUNT_ID` and
`CLOUDFLARE_API_TOKEN` and, unless `MAIL_PROVIDER=none`, a mail service and a verified
sender. rer makes the session secret and `INSTALLATION_KEY` itself and keeps
them in `.rer/deploy/production.secrets.env`. Git ignores that folder, so back it
up. Account scope, ownership, migrations and health checks are described under
`node_modules/@runeditrun/rer/modules/deploy-kit`. A local check does not prove
that a hosted installation or its mail works.

## Business schedules

The Worker cron runs each minute through `src/server.ts`. The Pages editor's Schedules controls use the business's US IANA time zone. Publish approves the exact revision's holiday/promotion windows and quarterly page-review rule; draft rules never run. Sites shows the last platform check, actual transitions, overdue unapproved drafts and outstanding stale-page reviews. Mark reviewed records the signed-in owner/admin and clears that page's reminders.


The native owner can schedule one reviewed page from its editor, one submitted post from Posts, or one saved collection item under its Publication settings. Each approval binds the immutable saved source and its business-local start and optional end. Later private drafts remain private. Saving an unapproved time never grants publication: Sites flags it when due. Rescheduling replaces the active time for that content; item and post schedules also offer explicit cancellation.

Cron processes content independently, records completed publications and expiries in Sites, and reports sanitized refusals without stopping unrelated schedules. Revoked sources and inactive approving owners cannot publish. Expiry withdraws the version that the schedule published and preserves a separately approved newer version. Schedule records are retained in native installation exports; no external delivery or provider scheduling is involved.

A page is stale when neither its published content nor its recorded review changed since the previous quarterly occurrence. Reminder recurrence preserves local time across daylight saving; nonexistent or repeated dates are rejected on entry. A later recurring occurrence that crosses a clock gap or repetition is flagged in schedule event history for correction instead of choosing an offset. Banners use plain escaped text; reminders stay in the workspace. The schedule clock, execution history, active banners and page reviews are included in native exports.

## Hosted delivery

Build with `pnpm run build`, then write the source deployment specification with
`pnpm delivery:spec`. `pnpm check:deployment-spec` checks freshness against the
real emitted Worker configuration and the seed-owned `packaging.json` policy.
Package with `node scripts/delivery/base/cli.mjs package --config packaging.json
--output rer-package`; artifact generation uses the same CLI with `artifact`.
These commands prepare source and payloads without deploying or releasing.

Managed hosting supplies the RER mail relay URL, sender and private installation
credential. Assisted hosting exposes the selected RER, Resend, SendGrid or
Cloudflare provider setup fields. Development and demo delivery stay suppressed.
Configure production mail through setup; keep private values outside source.

A backup of the database does not hold the live snapshot and the accepted
messages that wait in `PANE_LIVE`. The minute job empties those into the database,
so before you move an installation, wait for it after the last message. Never
discard messages that still wait.

The RER mail relay answers 202 when it accepts a mail. It checks the company's
mail switch, Stop and opt-outs again before each attempt, so accepted mail can
still be refused. Pane therefore says accepted and never sent. It gives each of
its own mails a `messageKey`, and the Business shows the outcome under
`outside/status` by email address and that key. After an unconfirmed answer Pane
never sends again. The relay adds one-click unsubscribe and the footer with the
company, its postal address and the link. Pane adds none of its own.
