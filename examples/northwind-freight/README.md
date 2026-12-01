# Northwind Freight

Northwind is a fictional 60-truck carrier based in Columbus, Ohio. Its
[site snapshot](site.json) uses Pane's existing site, visual style, reusable
form and inquiry settings. The business configuration lives entirely in
this snapshot.

## Try the snapshot

1. In a fresh local Pane installation, finish owner setup. Open **Moves**
   and use [the reviewed import flow](../../docs/MOVE-IN.md) to paste the
   entire example snapshot and apply it as a draft. An agent with an
   [owner session file](../../docs/AGENT.md#give-the-helper-a-session) can
   also run `node scripts/pane.mjs prepare --origin http://127.0.0.1:8787 --session-file /private/path/session --input examples/northwind-freight/site.json`.
   Substitute your saved loopback origin. Use a fresh installation because
   the example is a whole-site draft.
2. Preview the returned revision's home and contact pages, then choose
   **Sites → Approve & publish** as the owner. Check the teal action color,
   freight wording and **Equipment needed** choice on the published Contact page.
3. Submit a test quote with **Flatbed**. Use Turnstile on a configured
   installation. Open **Inquiries** to see `Equipment needed: Flatbed`.
   The two-business-day reply window uses Eastern time and skips weekends.
4. Use browser Find for `Equipment needed: Flatbed` in the latest 100 displayed
   inquiries. For older quotes, download the `freight-quote` CSV with both
   dates blank and filter the `field:equipment` column for `Flatbed` in a
   spreadsheet. Keep downloads private.

The snapshot can be versioned in source. Published copy and follow-up changes
made through the workspace live in the database, so keep an installation
archive as well.

## Hand a quote to dispatch

As owner, open **Account and team → Team access** and invite a dispatcher
with only **Inbox** selected. After their invitation is accepted, choose them
in the quote's **Owner** list and save. They can open Inquiries, handle the
quote, and download submissions. The hosted invitation needs configured
mail. The archive journey exercises local sign-in and form verification with
fixtures, without external mail or provider credentials.

Use the [backup guide](../../docs/BACKUP-RESTORE.md) to restore into an empty
copy. Check that the teal site, equipment answers, reply window and
dispatcher's assignment and Inbox grant survived. Use the
[upgrade guide](../../docs/UPGRADING.md) when adopting another Pane release.
