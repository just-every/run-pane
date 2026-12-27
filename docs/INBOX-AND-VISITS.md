# Inbox and visits

Visitors read your live website and send messages from its Contact page. You
read those messages and the page visit totals in the Pane workspace.

## Read contact messages

Open **Inquiries**. Each message shows the sender's name, email address,
message and receipt time, newest first. The workspace displays up to 100 messages per page.
Use **Older inquiries** and **Newer inquiries** to move through them. The
summary counts the full inbox. The owner can [delegate private reading,
triage, replies, sending again and aggregate reporting separately](AGENT.md). **Visits by page** is on **Sites**.

Messages are stored in your installation's database. Pane can
[email people when one arrives](#email-when-a-form-arrives), and it emails a
person when an inquiry [stays unanswered](#reminders-about-unanswered-inquiries). **Reply to enquiry** sends an
email from your configured sender and marks the message **Replied** once the
provider accepts it. You can also answer from your usual mail application or
CRM, then set the status to **Replied** so reminders stop. An agent with triage
permission can do this with the other tool's message ID, which then appears
under **Replies**.

The live Contact form asks for a name, email address and message. A message
may contain up to 5,000 characters. Beside the send button stands one sentence,
“Please reply to me by email about this inquiry.”, unless you
[change it](FORMS-AND-ACCESS.md#the-sentence-beside-the-send-button). Each
inquiry shows the exact sentence its sender saw, with the time. The draft
preview disables this form, so send a message from the live Contact page when
checking your inbox.

## Find an inquiry

**Inquiries → Find an inquiry** looks through every name, email address and message, also those your company
brought along from an earlier website.

## When somebody wants no more mail

Tick **This person wants no more mail from us** at their message and choose **Save**. A message that still waited
is closed. Pane sends this person nothing more unless they write again. The one exception is what they need to know
about [a place they hold](PLACES.md) on an event, or money they owe for it. Pane hands the stop on where your mail goes
through your company's relay. Take the address off the list of every other tool that writes to people.
**Closed** by itself stops no mail.

## Email when a form arrives

The owner opens **Inquiries → Email when a form arrives** and chooses who is told.
The first row counts for every form. Give a form a choice of its own when somebody
else answers it, so that quote requests go to one person and contact messages to another.

| Choice | What is sent |
| --- | --- |
| The addresses below | Up to five people each get the answers, the form and the page. A consent box that was left empty reads **not ticked**. Uploaded files are named and stay in the inbox |
| The site owner | “New enquiry from your website” with the sender's name and a link to the inbox, without the message or contact details |
| Nobody | Nothing. [Reminders](#reminders-about-unanswered-inquiries) still go out |

Each person gets one email for an inquiry, within a minute. A choice applies from the next
message on, without publishing. Imported messages and refused spam send nothing.
Somebody who left the team or whose data you erased gets nothing more.

Replying to an email with the answers writes to that person from your own mail. Then
mark the inquiry **Replied**, or Pane still reminds you. With the `rer` mail provider
a reply does not reach the person, because the relay takes no reply address. The email
then asks you to answer in Pane.

The inquiry shows what became of the email. With several addresses it says accepted
only when the mail service took every one. When the mail service refuses the email for everybody, nothing
was sent, and Pane tries again every 15 minutes for a day. When it refuses only some of several addresses, Pane says so
and does not try again, because the others would get the email twice: check those addresses. When it is not known whether
the email left, Pane sends it once more while the inquiry waits: as soon as the mail service has taken another
email, an hour later at the earliest, or after a day. When the email of a day later gets no clear answer either, one
last email follows once the mail service has taken another. After more than an hour of refusals such an unclear answer is the
last attempt. With several addresses each of these later emails goes to all of them, also to somebody whose first one
was accepted. Every later email says that you may know the inquiry already. The message stays in the inbox whatever happens to the email. While mail is off, nobody
is told.

A website that Pane set up from your company's answers starts with the site owner. So does
one where the owner switched on **Email the site owner when an enquiry arrives** in
an earlier version. Everywhere else it is nobody until the owner chooses.

## Reminders about unanswered inquiries

Pane emails you when an inquiry still says **Needs reply** after its **Follow up by** time.
Unless someone changes that time, it is your reply window after the inquiry
arrived, at the same time of day. That is one business day until you set another
number, as described below. Weekends do not count. Public holidays do, because Pane does not
know yours: before one, choose a later **Follow up by** where it matters. Pane uses the time zone
from **Schedules**, or US Eastern when none is set.

- The first email, “Enquiry needs a reply”, goes to the person under **Owner** on
  the inquiry. If it is unassigned, it goes to the site owner.
- If that person was not the site owner and the inquiry still says **Needs reply** one
  reply window later, the site owner gets “Unanswered enquiry escalated”. The site
  owner also gets it when the mail service did not accept their own first email.

If the email about the inquiry's arrival may not have reached anybody, both say so.

Nobody gets more than these two reminders about one inquiry unless it is reopened.
They name the sender and link to the inbox, without the message or contact
details. The inquiry lists each reminder and whether the mail service accepted it.
Accepted means that the service took the mail, not that it was sent or read.

To stop them for one inquiry, answer it from Pane or set any status other than
**Needs reply**. To delay them, choose a later **Follow up by**. For all new inquiries,
set **Reply window (business days)** to as many as 10 and publish. It is in the page editor under
**Site name and description**. Inquiries that already wait keep their time.
There is no switch that turns reminders off for the whole site.

While mail is off, nobody gets a reminder, and **Inquiries** says so. Look at the
inbox regularly until mail is set up.

## Check that your forms take messages

**Inquiries** says at the top whether visitors can send you a message.

- **Your forms are closed**: the spam check is not set up, so every form refuses
  every message. The card says what is missing and who can add it. It is a step
  for the person who runs your hosting. Until then visitors see a short notice in
  place of each form, without questions or a Send button.
- **Your forms take messages**: a visitor's message came in during the last 30 days.
- **Pane does not know whether your forms work**: nothing has come in lately to
  show it. Send one message from the live page and look for it here.

## Send inquiries to your sales tool

Only the owner connects a sales tool. It gives you an address and a signing
secret. Paste both into **Inquiries → Sales tool** in Pane and choose **Connect
sales tool**. Pane encrypts the secret and never shows it again.

In Glove, for companies that go out to jobs, open **More → Team → Connected
tools** and choose **Connect the website**. It shows the address and the secret
together, the secret only once. Each inquiry then becomes a request with its customer.

In Orbit, for companies that follow up leads and deals:

1. Open **Settings › Capture**. Under **Connect a source**, name your website and
   set **What it sends** to **Website enquiries from its own form**. Choose who
   gets new enquiries, then choose **Connect source**.
2. Copy the signing secret at once. Orbit shows it a single time.
3. Open **Advanced** on the new source and copy its **Receiving address**. Ignore
   the recipes Orbit shows. They are for Orbit's own forms.

Another tool that takes the same signed events works alike. The address must be
public HTTPS, so a tool that runs only on your computer cannot be connected.

With Orbit's other choice, **Customer events for existing records**, it makes no
leads. Pane then says that the tool made no lead of an inquiry, or that it refuses
to report outcomes. Under **Advanced**, choose **Mark as sending website enquiries**. That
covers later inquiries. Add the people from earlier ones in Orbit by hand.

Pane sends each inquiry it accepts from then on within a minute, and keeps its
own copy whatever happens. Refused junk and spam are not sent. Uploaded files
stay in Pane. Each inquiry shows its delivery: **Waiting**, **Delivered**,
**Retrying**, **Failed** or **Not sent**, with the reason and what to do. Pane
retries for three days, then stops. **Send again** is safe to repeat, because the
tool recognizes the same inquiry.

If the tool refuses the signature, copy its current secret and save the
connection again. That also sends the refused inquiries again. Inquiries from
before the connection stay in Pane until you choose **Send earlier inquiries**
and a start date. Inquiries imported from an old website are never sent.

If the work is done at a place, ask for it on the form in a field of the type
**address**. The sales tool then gets the answer as the place, whatever the label says.

With each inquiry goes the sentence the person saw beside the send button and
the wording of any marketing box they ticked, each on one line and named for what
it is. What a visitor types never counts as agreement. In Orbit the sentence lets
an agent send one answer, and a ticked email box permits marketing email. Without
either, Orbit's agent sends nothing. Publish your contact page once from Pane 0.1.24 to
show the sentence. Inquiries from a page that never showed one are sent without it.

An inquiry without an email address waits in Orbit under **Review** for a person.
Someone Orbit already knows keeps their contact and open deal. If they write again
after an answer while that deal is open, a person answers in Orbit, not its agent.

When the tool reports that an inquiry was answered, booked, won or lost, Pane
shows it, updates the status and stops reminding you. A status or follow-up time
that someone sets in Pane after that stays as they left it. Two inquiries on one
deal share its result. If someone reopens a deal there, Pane shows the new outcome
within a day and leaves the status as it is. If the tool cannot report outcomes, Pane
says so and carries on.

**Disconnect sales tool** stops sending. The tool keeps what it already has.
Name the tool in your privacy policy.

A restored archive has no sales tool. Connect it again there.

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

## Erase a person

When somebody asks to be forgotten, only the owner can do it, for everything under one email address at once:

1. Under **Inquiries → Person privacy request** enter the complete address and choose **Find person data**.
   Pane may ask you to sign in again first.
2. Read how many messages, replies and other records it found. Somebody who wrote from two addresses needs this
   twice. If the person wants a copy, choose **Export person data** first.
3. Open **Erase all matched person data**, tick the box and choose **Permanently erase person data**.

It cannot be undone. Old backup files, the emails about each inquiry in your colleagues' mailboxes, files from
an earlier form service and your other tools still hold the person. Pane cannot reach any of them.

Pane keeps the numbers of the erased messages and a fingerprint of the address, so that no older backup or file
brings these messages back and no letter goes to the person. A later file from your earlier form service brings
[nothing else from that address](MOVE-IN.md#people-who-were-erased) either. Still erase the person there too. The fingerprint does
not show the address. Whoever already knows the address and can read the store could tell that it was erased here.
If the person writes on your website again, that is a new inquiry and arrives as usual.

Somebody you erased may write again, and then say stop. Their new message and their address are in Pane again, and
a flag beside the stop records that they were erased before, without the day or anything they wrote then.
If the stop already put the address back before migration 0074, Pane cannot recover that history.

## Erase a message

Only the owner can erase contact messages. Open **Erase personal data** on the
message, read the explanation, then choose **Permanently erase message**.
This deletes the message and the sender's personal details from the active
installation. It cannot be undone. If your sales tool holds a copy, Pane says so
and names the inquiry ID. Erase that copy in the tool. Pane cannot do it there, and
until you do, the tool can still answer the person and send the marketing they agreed
to. In Orbit, delete the contact. An agent there finds it by the inquiry ID, which
`orbit.enquiries.list` calls `enquiry_id`.

Pane retains a replay fence so the erased message cannot be submitted again
with the same identifier. Old backup files still contain the person: make a new
backup after an erasure, destroy the older ones, and follow
[An older backup with an erased person](BACKUP-RESTORE.md#an-older-backup-with-an-erased-person)
if you ever have to restore one.

## Understand visit totals

**Visits by page** on **Sites** shows recorded views for each page, by its title
and `/site` path, in the same order as the page bricks. Pane records aggregate counts per page
and day, without cookies or visitor IDs. It does not store an IP address, user
agent or the address of the page a visitor came from. It counts only that page's
domain, by name for up to 200 domains a day and together for all others. Requests
with Do Not Track or Global Privacy
Control enabled are excluded. Draft previews are excluded too. So is any browser
that signed in to this Pane: neither its visits nor a test message sent from it
counts. An agent that opens the website or tries the form sends `Sec-GPC: 1`
with every request, and marks its test message `spam` afterwards.

An advert sent through the form counts as an inquiry until somebody marks it
`spam`. Then it leaves the totals of the day it arrived too.

Counts are approximate: reloads can count, bots can count, and blocked scripts
or rate limiting can omit views. A visit is a page view, not a unique person.

## Connect Vane or Google Analytics

Owners and admins can connect analytics under **Site name and description** on the
home page: the address and site ID of your Vane installation, a Google Analytics 4
measurement ID, or both. An agent of your company can
[connect Vane under your own domain and add goals](AGENT.md#choose-what-the-website-counts)
if you give it that permission. Publish to turn them on; drafts and previews never load
them. Vane is cookie-free and counts page views and conversion goals. Google
Analytics shows visitors a choice, loads only after they choose **Allow
analytics**, and sends page views and goals. A form goal is sent once Pane has
stored the message and shows the thank-you page, never for a refused form. If a
form leads to an address that is not one of your pages, such as a blog post, no
form goal is sent. Visitors who send Global Privacy Control or Do Not Track get
neither. Clear a field and publish to disconnect.
