# Inbox and visits

Visitors read your live website and send messages from its Contact page. You
read those messages and the page visit totals in the Pane workspace.

## Read contact messages

Open **Inquiries**. Each message shows the sender's name, email address,
message and receipt time, newest first. The workspace displays up to 100 messages per page.
Use **Older inquiries** and **Newer inquiries** to move through them. The
summary counts the full inbox. The owner can [delegate private reading,
triage, replies and aggregate reporting separately](AGENT.md). **Visits by page** is on **Sites**.

Messages are stored in your installation's database. Pane does not forward
them by email or send new-message notifications. **Reply to enquiry** sends an
email from your configured sender and marks the message **Replied** once the
provider accepts it. You can also answer from your usual mail application or
CRM, then set the status to **Replied** so reminders stop. An agent with triage
permission can do this with the other tool's message ID, which then appears
under **Replies**.

The live Contact form asks for a name, email address and message. A message
may contain up to 5,000 characters. The draft preview disables this form, so
send a message from the live Contact page when checking your inbox.

## Report current bookings

Mark an inquiry **Booked** when confirmed. A reporting agent can
[compare current bookings by campaign and rendered page](AGENT.md#compare-current-bookings-by-campaign-and-revision)
without reading your inbox. For measurable forms, Pane keeps a private link
from the retained message to its reporting group. An agent with the owner's
inbox permission also sees the page and campaign from that link beside the
message. A later status change
updates that group's booked count on the original submission day. Erasing
the message deletes the link and removes status coverage. The aggregate
submission count stays intact, except that spam is not counted, before or after
it is erased. Review your privacy notice for this use.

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
analytics**, and sends page views and goals. A form goal is sent once Pane has
stored the message and shows the thank-you page, never for a refused form. If a
form leads to an address that is not one of your pages, such as a blog post, no
form goal is sent. Visitors who send Global Privacy Control or Do Not Track get
neither. Clear a field and publish to disconnect.
