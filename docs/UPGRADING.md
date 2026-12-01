# Upgrade an adapted installation

Keep a Git reference to the exact source currently running and another to the
last upstream Pane release you merged. Use release tags from the upstream
Pane repository. Store business content and settings as a revision in Pane.
If you also track a starting snapshot or repeatable configuration in Git,
keep it under a business-owned directory such as
[examples/northwind-freight](../examples/northwind-freight/README.md).

## Merge and check the source

From the adapted checkout, set `installed` to the exact deployed commit and
`release` to the new Pane tag. Set `pane_remote` to the remote pointing at the
upstream Pane repository. In a direct clone it is usually `origin`. In a fork
it is often `upstream`.
Read the target tag's release notes and `RELEASE.json` first.

```sh
git fetch "$pane_remote" --tags
git switch -c pane-upgrade "$installed"
git merge --no-commit --no-ff "$release"
```

A business snapshot kept in its own directory normally merges cleanly.
Live copy, styles, form placements, reply windows, roles and submissions
are database records, so Git can't merge or validate them. Shared code
changes can conflict. Review them against the expected behavior and keep the
incoming toolchain pins and migration declarations with their implementation.
Regenerate the dependency lock with that pnpm version if both sides changed
dependencies, then use a frozen install to verify it.

If `CONTRACT.md` conflicts, resolve it first using the incoming release's
current judgments and the actual behavior of your edition. For conflicts in
`ACCEPTANCE.md`, `docs/CLAIMS.md` or `sources.lock.json`, take one side as
temporary input and regenerate. Stage the resolved source and generated
contract views before rebuilding the source lock. These commands also apply
when Git has merged the lock without a conflict.

After resolving and staging the merge, check the existing migrations.

```sh
git diff --cached --exit-code --diff-filter=DMRT "$installed" -- migrations/core
```

Any output or
nonzero exit means the merge changed, removed or renamed an existing
migration. Preserve its original path and bytes and put corrective SQL in
a new migration after the applied history. A clean result proves the paths
and bytes match Git. The actual migration run still has to pass against
restored data.

Once the migration check passes, regenerate the contract views and lock.

```sh
node src/base/contract-docs.mjs write
git add -u
# Stage any new files chosen during conflict resolution here, too.
node scripts/edition-authoring/cli.mjs lock >/dev/null
git add sources.lock.json
node src/base/contract-docs.mjs check
node scripts/edition-authoring/cli.mjs check
```

## Rehearse with data before switching versions

1. Take a fresh [installation archive](BACKUP-RESTORE.md) from the running
   version and retain it with the installed commit and private configuration
   in separate custody.
2. Create an empty checkout at the installed commit under a different path,
   install its pinned dependencies and import the archive before first setup.
   Confirm live content, known inbox records and the intended member role.
3. Stop that rehearsal instance. Switch its **source** to the reviewed upgrade
   commit in the same rehearsal checkout, keeping its restored database in
   place. Install the target pins and run `rer setup` with the same saved
   owner and origin to apply migrations. Run `rer dev` and repeat the checks.
   Check the live revision, a draft preview, one newly submitted inquiry,
   a CSV download and sign-in as the limited teammate. Run `rer verify`
   after stopping the rehearsal instance.
   If setup reports a launch error after listing the applied migrations and
   keeping the existing owner, resume with the
   [checkout runner](../RUN-LOCALLY.md#recover-a-managed-launch) and finish
   the data checks before accepting the upgrade.
4. If a merge, migration or data check fails, keep the original installation
   on its current version. To recover from a forward migration, restore the
   pre-upgrade archive into a separate empty checkout at the old commit.
   Checking out older code over a migrated database is unsafe.

These commands rehearse a local upgrade. For a hosted installation, follow
its provider-specific recovery procedure and confirm custody for the database
and independent durable storage before changing versions.
