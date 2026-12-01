# Inbox and visits

Visitors read your live website and send messages from published forms. You
read those messages and the page visit totals in the Pane workspace.

## Read contact messages

Open **Inquiries**. Each message shows the sender's name, email address,
message and receipt time, including the labels and answers from reusable forms.
**Search inquiries** matches a phrase in the sender name, email or message,
including a choice such as a venue name. It searches older messages too and
shows up to 100 matches. **Clear search** returns to the usual inbox, which
shows the latest 100 and groups them by whether they need a reply.
**Visits by page** is on **Sites**.

Under **Download submissions**, choose a form and, optionally, a UTC date
range. The CSV contains every matching structured submission for that form
and date range. It uses stable field keys in the column names, such as
`field:venue`. Older messages without structured values are searchable and
are included in installation archives.

Messages are stored in your installation's database. Inbox operators can
mark them replied, booked, closed or spam and use **Reply to enquiry** when
outbound mail is configured. The reply window defaults to one weekday in US
Eastern time. A site's published reply window and schedule time zone determine
the deadline for new enquiries. Local development suppresses outbound mail.

The built-in Contact form asks for a name, email address and message. A
message may contain up to 5,000 characters. Preview disables submission.
For live form checks see [Turnstile setup](../RUN-LOCALLY.md#contact-form-verification)
or the [offline form check](ADAPT-PANE.md#verify-the-changes).

## Erase a message

Only the owner can erase contact messages. Open **Erase personal data** on the
message, read the explanation, then choose **Permanently erase message**.
This deletes the message and the sender's personal details from the active
installation. It cannot be undone.

Pane retains a replay fence so the erased message cannot be submitted again
with the same identifier. Old backup files are separate copies: protect or
retire them, and use a later erasure journal when restoring an older archive.
See [Back up and restore](BACKUP-RESTORE.md#restore-with-erasure-history).

## Understand visit totals

**Visits by page** on **Sites** shows recorded views for each page, by its title
and `/site` path, in the same order as the page bricks. Pane records aggregate counts per page
and day, without cookies or visitor IDs. It does not store an IP address, user
agent or referrer with a visit. Requests with Do Not Track or Global Privacy
Control enabled are excluded. Draft previews are excluded too.

Counts are approximate: reloads can count, bots can count, and blocked scripts
or rate limiting can omit views. A visit is a page view, not a unique person.

## Connect Vane or Google Analytics

Owners and admins can connect analytics under **Site name and description** on the
home page: the address and site ID of your Vane installation, a Google Analytics 4
measurement ID, or both. Publish to turn them on; drafts and previews never load
them. Vane is cookie-free and counts page views and conversion goals. Google
Analytics shows visitors a choice, loads only after they choose **Allow
analytics**, and sends page views and goals. Visitors who send Global Privacy
Control or Do Not Track get neither. Clear a field and publish to disconnect.
