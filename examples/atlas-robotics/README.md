# Atlas Robotics

This example is a public website for an invented warehouse robot maker in
Berlin. The site uses English for a deployment desk serving customers across
Europe, with euro amounts and Monday as the first day of the week. The public
hours are written in Berlin time. Pane's scheduled rules support US time zones,
so this example adds no scheduled rules. The workspace uses Pane's branding.

1. In a fresh local installation, use the native owner session to prepare
   [site.json](site.json) through the [agent helper](../../docs/AGENT.md).
   From the repository root, pass
   `--input examples/atlas-robotics/site.json` to `prepare`. This is a
   complete starting site, so use a scratch installation to try it.
   You can also review the same file through [Moves](../../docs/MOVE-IN.md).
2. Preview Home and Contact for the teal accent and Atlas wording. Open
   `/preview/REVISION/deployment-next-steps` directly to review the handoff.
   The form is disabled in preview. Publish the whole revision so the form
   and destination go live together.
3. Submit an enquiry with **Planning a pilot** from `/site/contact` on an
   installation with Turnstile configured. The visitor goes to
   `/site/deployment-next-steps` after acceptance. This directs qualified
   prospects to the information Atlas needs for a first call.
4. In **Inquiries**, check the saved **Deployment stage** answer. Under
   **Find submissions**, select **Warehouse enquiry**, enter
   `deployment_stage` and the exact answer `Planning a pilot`. Open
   **Download submissions** to export that cohort. The matching rows carry
   the answer under `field:deployment_stage`.

See [Forms and access](../../docs/FORMS-AND-ACCESS.md) for field identity and
confirmation settings. Keep the site input in Git and use [native installation
backups](../../docs/BACKUP-RESTORE.md) for live and draft revisions and enquiries.
