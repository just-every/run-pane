# Northwind Freight

Northwind is a fictional 60-truck carrier based in Columbus, Ohio. Its
[site snapshot](site.json) uses Pane's existing site, visual style, reusable
form and inquiry settings. It makes no changes to the starter defaults and
requires no business-specific database migration.

## Try the snapshot

1. In a fresh local Pane installation, finish owner setup. Prepare the example
   using the [agent helper](../../docs/AGENT.md#give-the-helper-a-session):
   `node scripts/pane.mjs prepare --origin http://127.0.0.1:8787 --session-file /private/path/session --input examples/northwind-freight/site.json`.
   Use your saved loopback origin. This prepares a whole-site draft. Use a
   fresh installation so the example can't replace an existing site's draft.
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
