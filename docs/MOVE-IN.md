# Move in a website

| You come from | Read |
| --- | --- |
| WordPress | [Move a WordPress site](#move-a-wordpress-site) |
| Squarespace | [Move from Squarespace](MOVE-FROM-SQUARESPACE.md) |
| HubSpot forms or another form service, on any website | [Past form answers](#bring-past-form-answers), beside the row for the website itself |
| Wix, Webflow, Framer or Durable | [Offline published-site captures](#offline-published-site-captures), or a [controlled crawl](#controlled-published-site-crawls) |
| Another service | [One JSON file](#export-format) with your pages |

The importer always makes an unpublished draft of a whole website. For the last row it accepts one UTF-8 JSON object
in the `static-site-json-v1` format. See [the complete fixture](../fixtures/static-site.json).

## Move in through the workspace

1. Sign in as an owner or admin and choose **Moves**.
2. Paste the whole export into **Source JSON** under **Import a site**,
   including `schemaVersion`, the site name, description and your complete page inventory.
3. Choose **Check import**. This check creates no draft or import job.
4. On **Review your move-in**, read every page. **Import identity** shows the
   exact source fingerprint. Choose **Approve import** to apply that reviewed
   source, or **Cancel** to return without applying it.
5. Follow **Preview draft** in the workspace. The owner chooses
   **Approve & publish** only after checking the preview.

An import creates an unpublished draft; it never changes the live website by
itself. To remove that imported draft, the operator who applied it can choose
**Undo import** in Imports. A published revision cannot be undone: publish or
restore another revision first. An import that has changed since application
is protected by a conflict refusal. Undo retains its source and journal.

The workspace paste importer accepts exports rather than an address or an HTML folder. The authenticated helper can also capture a published site after the explicit DNS proof described below.
The additional documented WXR and capture formats are described below. For another route, your agent can use
[the authenticated helper](AGENT.md).

## Move a WordPress site

An agent with an `imports:write` token does the import, or one your Business
connected [through its own tools](AGENT.md#move-a-website-through-the-business).
The owner downloads the files, publishes and moves the domain. In this section `pane_import` stands for
`node scripts/pane.mjs` with `--origin` and a private `--token-file`.

### What to ask the owner for

1. **Tools → Export → All content** in WordPress. This one XML file holds pages,
   posts, menus, Yoast titles and descriptions, Contact Form 7 forms and the
   messages Flamingo kept. A file up to 8 MB works as it is.
2. **Tools → Redirection → Import/Export → CSV**, if that plug-in is in use.
3. The address where the old website stays reachable for its pictures and PDFs,
   such as `https://old.example.com`. The hosting company sets it up. The export
   holds only the addresses of these files, and Pane does not copy them.
4. The enquiries that still wait for an answer. No export says which they are. If nobody
   has answered since some date, ask for that date: [`openSince`](#people-who-still-wait) brings them in open.

Flamingo's own CSV leaves out answers given on older forms, so use the XML.

### Preview, apply and check

```sh
pane_import import-plan --input EXPORT.xml --redirects REDIRECTS.csv \
  --files-at https://old.example.com --save plan.json
pane_import import-apply --input EXPORT.xml --redirects REDIRECTS.csv \
  --files-at https://old.example.com --fingerprint HASH --save applied.json
```

`--save` keeps the full report in a private file and prints its summary:
`brought` and `left`, each with a count, a reason and examples. Compare the
counts with WordPress. The same files again change nothing. `import-undo --job ID`
takes the draft and the imported enquiries back while nothing is published.
Enquiries somebody has worked on here stay. To start again after an undo,
download a fresh export.

| In WordPress | Here |
| --- | --- |
| Published pages | Pages with their text, headings, lists and links |
| Draft, private, pending, trashed and password pages | Left out and listed, so nobody can open them by address |
| Published posts | Blog posts with their date, author, categories and tags. One site holds 1.75 MB, which is about 125 posts of 400 words or 340 of 100 words. When it is full, the oldest stay behind and are listed |
| Draft, pending and scheduled posts | Private drafts. **None publishes by itself** |
| Yoast titles, descriptions and noindex | The same words, with Yoast's variables filled in |
| Main and footer menu | The same menu, without entries for pages that are not public. Other menus are listed |
| Contact Form 7 form on a page | A form on that page. Its messages come to the inbox here. Checkbox, consent and file fields are listed for the owner |
| Flamingo messages | Closed enquiries with their date and answers, marked `imported`. Spam stays spam |
| Redirection rows and every old page, post, category, tag, author, month and feed address | Answered here with a redirect. A row that leads to another website is listed, and the owner decides whether to add it in the page editor under **Redirects** |
| Other shortcodes | Taken out of the page and listed with the pages they stood on. Look at those pages before the old site closes |
| Comments | Listed. The owner can [bring them in per post](#wxr-comment-carrier) from an export of Posts only |
| Pictures and files | Listed. Their old addresses lead to `--files-at` |

An import leaves this website's own site password, coming-soon page and page
rules as they are. A page keeps its rule when the imported one has the same address.
It also leaves the colours and fonts, language, currency, time zone, planned
announcements, reply window and the email to the owner about each new inquiry.

Nobody is written to because of an import. Imported enquiries get no
acknowledgment, count in no report and never go to the sales tool. Closed ones bring no reminder. To look one up, use
`inquiries --find NAME`. To answer one that still waits, use `reply`.

### Move the domain

The old website goes on answering until step 6, and its form with it.

1. **Owner:** publish the draft at the `workers.dev` address.
2. **Agent:** open old addresses there, such as `/contact-us/` and `/?p=12`, and
   send one test message through the form.
3. **Owner:** in Cloudflare, onboard the domain and compare every DNS record with
   the present provider before changing nameservers. If DNSSEC is on where the
   domain is registered, switch it off there and wait a day first. Otherwise the
   website and mail stop for many people. Keep `MX` and the `TXT`
   records for SPF, DKIM and DMARC exactly as they are, or email stops. Keep the
   `A` or `CNAME` records of the website too, and write them down: they are the
   way back. Set them to **DNS only** with a TTL of 5 minutes. Add the record for
   the `old` address.
4. **Owner:** in Turnstile, open this Worker's widget and add the bare domain
   under **Settings → Hostname Management**. That covers `www` too. Without it
   the form refuses every message.
5. **Owner:** deploy with `PUBLIC_ORIGIN=https://www.example.com`. Sign-in,
   forms and links then belong to that address. After step 6 sign in
   again at `/app` there, because the bare address shows the published website.
   An agent with a token goes on with the new address in `--origin`. The old one
   answers `Canonical host required.`
   An agent connected through a Business stops working at this step, and in this version
   connecting again does not bring it back. Let it finish first, or give an agent
   a token under **Sites → Agent publishing** for the rest.
6. **Owner:** delete the website's own `A`, `AAAA` or `CNAME` records for `www`
   and the bare domain. Right after that, add both names under **Workers & Pages →
   this Worker → Settings → Domains & Routes → Add → Custom Domain**. Cloudflare
   makes the new records and certificates. Ask the hosting company to set
   WordPress's `WP_HOME` and `WP_SITEURL` to the `old` address, so that you can
   still sign in there.
7. **Agent:** open the old addresses again and send a test message from the
   public form. It reaches the inbox at the next minute tick.
8. **Owner:** unschedule every scheduled post in WordPress and schedule its draft
   here under **Posts**, so that each goes out once.

| Record | Until step 6 | After step 6 |
| --- | --- | --- |
| `www` and the bare domain | `A`, `AAAA` or `CNAME` to the old host | Made by Cloudflare for each Custom Domain |
| `old` | `A` to the old host's IP address | The same |
| `MX`, SPF, DKIM, DMARC and all others | As they were at the previous provider | The same |

Some visitors reach the old server until the old record's TTL has passed. A day
later, export **Flamingo Inbound Messages** from the old site and import that
file with the same two commands. Only messages that are not here yet are added.

**Way back.** Remove both Custom Domains and put the written-down records back.
The old site answers again within the TTL. Messages received here stay here.
Cloudflare describes [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
and [widget hostnames](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/).

**When WordPress can go.** After the late import shows nothing new, no scheduled
post is left there, comments are in, and the pictures, PDFs and shortcode pages
are dealt with. Closing it ends the `--files-at` addresses.

## Bring past form answers

For a company whose forms were on Squarespace, HubSpot forms or another form service,
whatever its old website was made with. The answers come into the inbox with
their dates, marked `imported` and closed, except [those who still wait](#people-who-still-wait). Nobody is written to. This import does not touch the website,
so it can run before, after and more than once around the move.

**Not tried with a real account.** The reader is proven on invented files. HubSpot and Squarespace
do not publish the exact column names and dates of their files, so some names below are
assumed. Pane refuses a file it cannot read and names its columns. It does not guess. Compare
the counts and the first and last date with the old service before you apply, and look at a few
answers in the inbox after.

### Files the owner downloads

- **One CSV for each form,** also for forms that nobody uses any more.
  - **HubSpot:** open **Marketing → Forms**, choose **Export submissions** for a form, then CSV.
    HubSpot emails a link to the file. Its page
    [Export form submissions](https://knowledge.hubspot.com/forms/export-form-submissions)
    says that the file holds the form's fields, the conversion date and the conversion page.
  - **Squarespace:** open the form's storage and choose **Export submissions**. Its help page is
    "Form and newsletter storage".
- **The contacts, with their opt-outs,** when a form signed people up for a
  newsletter. Pane keeps no mailing list, so this file goes to the newsletter tool.
- The time zone the account or website is set to, since when nobody has answered in the old
  tool, the names of others who still wait, and who got an email from each form. No export says these.

### Check and bring them

With the helper, name each file after its form:

```sh
pane_import import-plan --submissions "Contact us.csv" --submissions "Request a quote.csv" \
  --service "HubSpot forms" --time-zone America/New_York --save plan.json
pane_import import-apply … the same … --fingerprint HASH --save applied.json
```

With a website's XML file, add the same options to [its own import](#preview-apply-and-check).
As a tool call, send this as `source` to `pane.imports.plan` and `pane.imports.apply`:

```json
{
  "format": "inquiries-csv-v1",
  "from": "HubSpot forms",
  "site": "https://www.example.com",
  "timeZone": "America/New_York",
  "files": [
    {"form": "Contact us", "csv": "First name,Email,Message,Conversion Date,Conversion Page\n…"},
    {"form": "Request a quote", "csv": "…"}
  ]
}
```

- `from` and `form` are the names people see in the inbox later. `csv` is the text
  of the file as it was exported.
- **Columns.** The date is found under names such as `Conversion Date`, `Submitted On`, `Submission date`, `Timestamp` or
  `Date`, and the sender under `Email`, `First name`, `Last name` and `Name`. The page is found under `Conversion Page`.
  Another file names its columns:
  `{"form":"…","csv":"…","date":"Sent","page":"Page","email":"Your email","name":["Your name"]}`.
- **Dates.** Pane reads `2026-03-17 16:40`, `3/17/2026 4:40 PM`, `17.03.2026 16:40` and times with
  their own offset. It asks for `timeZone` when a date has none, and for `dateOrder`
  (`--date-order`), `month-first` or `day-first`, when every date can be read both ways. Ask the
  owner. Another date is refused with its row.
- **What stands between the columns** may be a comma, a semicolon or a tab. A spreadsheet often saves semicolons.
- **Answers.** Every other column with an answer is kept. A tick for a newsletter
  stays an answer: it is not a consent given to this site.
- **Rows without a date or without any answer** are counted under `unreadable` and stay behind. The title of the page is no answer. `left` names their file and row.
  To bring one that has answers, write a date into a copy of the file, and tell the owner that you chose it.

The plan's `enquiries` counts what is new, and `first` and `last` are the oldest and newest
date. Then apply with the `fingerprint`. `import-undo --job ID` takes back what nobody has worked on.

**Sending a file again** adds only what is new: each row is recognised by its date, its sender and, when the file has no
page, its answers. Use the same options and column names each time. If the plan says that many have the words of one that is
here under another date, or its sender and minute with other words, something in the file
or the options is different: do not apply. An answer that somebody edited in the old service stays as it came first.

### People who were erased

After the owner [erased a person](INBOX-AND-VISITS.md#erase-a-person), no import brings in past answers from that address, not even
those that were never in Pane, nor with a plan made before the erasure. The plan and the result count them under
`enquiries.erased`, and `enquiries.personErased` has the `count` of those that were never here and when the `newest` was received.
Neither says who it was. This applies to the messages in a WordPress export too. It is about erased people only:

- **One erased message** stays away by itself, as long as the file comes with the same options and column names. Other answers of
  the same person come in.
- **Somebody who only wants no more mail** was not erased. Their past answers come in, and Pane still sends them no mail.
- **A new inquiry on this website** arrives as usual, also from somebody who was erased. Older answers still stay away.

What Pane cannot tell:

- **When the person was erased.** So what the same person sent through the old form after the erasure stays away as well. If
  `newest` is later than the erasure, the owner looks for it in the old service.
- **Another address of the same person,** or an answer in which Pane found no sender's address. Those come in. Erase each address, and
  delete the person's answers in the old service before you export.
- **A person erased before 0.1.34.** Only their erased messages stay away. Erase the address once more, and the others stay away too.
- **A mark lost before migration 0074.** If a new stop had already put the address back, it looks like any ordinary stop.
  Pane cannot recover that history. Repeat the person erasure where appropriate. After the migration, a later stop keeps the mark.
- **Teammates erased under People.** This does not mark the address. Use the person privacy request to erase their inquiries.

Check the inbox for answers restored by earlier imports. The update leaves them there.

### People who still wait

Ask the owner: since when has nobody answered in the old tool? Send that date as `openSince`, beside `source`, to
`pane.imports.plan` and `pane.imports.apply`, such as `"openSince": "2027-02-25"`. New answers received since then come in as
**Needs reply** instead of closed. The helper has no option for it.

1. Call `pane.imports.plan` with `openSince`. `enquiries.needsReply` has their `count` and the `newest`, at most 50, each with
   `received`, `form` and `name`. Without `openSince`, `enquiries.newest` lists the newest that are not here yet, so a later
   export shows who is new.
2. Tell the owner who they are. Somebody who was answered from the mailbox meanwhile comes in open too, and the owner closes that one after.
3. Call `pane.imports.apply` with the same `source`, the same `openSince` and the new `fingerprint`. A plan made without
   `openSince`, or a yes to it, opens nobody.

- **The date** starts at midnight in the `timeZone` of the files, or in UTC when they name none, as in a WordPress export. A
  moment such as `2027-02-25T09:00:00-05:00` works too. A date in the future is refused.
- **Every form in the files counts**, also a newsletter sign-up. Bring such a form in an import of its own, without `openSince`.
- **What is here already stays as it is.** Somebody who came in closed is set to **Needs reply** by the owner under **Inquiries**.
  Were it many, undo that import with `pane.imports.undo` and apply the same files again with `openSince`.
- **The time to answer** starts with the import, as when a person reopens an inquiry. Where mail is on,
  [reminders](INBOX-AND-VISITS.md#reminders-about-unanswered-inquiries) follow, one email for each person who is still
  unanswered then: 15 people are 15 emails at once. Set the reply window first. The inbox shows beside each when the person wrote.
- **Undo** takes back those nobody has worked on, open ones too.

### The new pages and forms

- **Pages.** For a site made by hand or in another tool, an agent with a publishing
  grant writes the pages with `pane.site.prepare_pages` and the forms with
  `pane.site.prepare_forms`, or an [import](#export-format) brings the pages. After an
  import that brings pages the owner publishes first: until then an agent can neither preview nor change
  that draft, except to put [pictures and PDFs](MOVE-FROM-SQUARESPACE.md#bring-pictures-and-pdfs) in their places.
- **The time zone.** Times in the inbox and in emails follow the website's time zone, and
  New York until one is set. The agent sends `timeZone` with its first `pane.site.prepare_pages`, or the
  owner chooses it in the page editor under **Site name and description**.
- **One form for each page.** A page shows one form, under its text. A second form needs a page of its own.
- **Several ticks on one question** have no field here. Offer the likely answers as a choice, or ask for them in a text field.
- **Old addresses** such as `/pricing.html`: the owner adds each one in the page editor
  under **Redirects** and publishes, before the domain moves. The agent writes the lines for it. Until then
  they answer "not found", also `/prices` where the new page is `/site/prices`.
- **Who gets each form by email.** Pane emails nobody until the owner chooses the
  people under **Inquiries → [Email when a form arrives](INBOX-AND-VISITS.md#email-when-a-form-arrives)**,
  one list for each form. Do this before the switch. The names are on the old
  service's form settings.
- **A newsletter box** is always a free choice and starts unticked. Somebody can send the
  form without it, so word the thank-you for both. The owner adds the box and any file field in the page editor under
  **Form settings**: open the form, add a field and choose its type, for a newsletter **Email marketing consent**.
- **What the owner changes in the draft**, an upload to the library included, closes that draft
  to agents until the owner publishes. So let the agent finish the pages and forms first, or
  publish and let it go on from there.
- **A file to download**, such as a PDF guide of up to 512 KB. The owner uploads it to the
  library and links it from a published page or post: **Media library → Add to a page → Place on page** puts it above the
  page's form, so a guide that people should ask for first needs a page of its own. Only then is it public, at
  `/site/files/` and its ID. Redirect the old address of the file there too, and let the form's
  **Confirmation redirect** under **Form settings** open the page with the link. An address inside the thank-you text cannot be clicked.

### The last days of the old service

1. Bring the answers so far, before anything changes.
2. Publish the new site, move the domain and send a test through each form at the public
   address. Each test is in the inbox, and its email reached the right person.
3. A week later export every form again and [send the files in the same way](#check-and-bring-them).
   Visitors can have the old page open for days. Only answers that are not here yet are added. With the same
   [`openSince`](#people-who-still-wait) they come in as **Needs reply**, and the plan names them.
4. Close the old service only when a last export brings nothing new, each form's
   test message reached the person who answers it, and the newsletter tool has
   the opt-outs. HubSpot can no longer export the submissions of a form that was deleted.

**Going back.** Under **Inquiries → Download submissions** the owner gets a CSV for each form,
the imported ones included. HubSpot takes such people back as contacts. We found no
page that says it takes past submissions, so keep the old exports and, while you are
undecided, the old account. Subscribers and opt-outs come from the newsletter tool. The pages
and posts leave as one XML file: [Take your website with you](#take-your-website-with-you).

## Export format

```json
{
  "schemaVersion": 1,
  "name": "Your business",
  "description": "A short description",
  "pages": [
    { "slug": "home", "title": "Home", "body": "Welcome" },
    { "slug": "about", "title": "About", "body": "Our story" },
    { "slug": "services", "title": "Services", "body": "What we do" },
    { "slug": "hours", "title": "Hours", "body": "When we open" },
    { "slug": "contact", "title": "Contact", "body": "Get in touch" }
  ]
}
```

Page slugs must be unique and follow the ordinary editor URL rules. At least one page is required for a native site snapshot. The importer normalizes the site with
the same validator and content hash used by the editor. A name and each page
title may contain at most 120 characters; the description at most 500; each page
body at most 20,000. Names, titles and bodies must contain text. The whole source
is limited to 512,000 UTF-8 bytes. Bodies are plain text; HTML-looking text is
retained as text and must be rendered through ordinary escaped text nodes.

## Review, apply and undo

1. `planMoveIn(db, actor, source)` performs a SELECT-only Base dry run. It returns
   the complete plan, including `fingerprint`, counts, diagnostics and the single
   proposed revision effect. It creates no revision, job or journal rows.
2. Show that plan for review. Pass its exact fingerprint and the same source text
   to `applyMoveIn(db, actor, source, reviewedFingerprint)`. The server recomputes
   the deterministic plan. A changed source, actor or fingerprint cannot publish
   that reviewed operation. The return value includes the Base job `id` and
   `state`; one supported site is one effect in one publication batch.
3. Applying creates a new `pane_revisions` snapshot. It becomes the newest draft
   through the normal revision ordering. It does not change `pane_state.live`.
4. `undoMoveIn(db, actor, jobId)` delegates to Base's strict reversal. It removes
   only that import's unchanged native revision and records the reversal.

Each byte-identical source and actor has a deterministic source and target
identity. Retrying apply resumes/replays the same reviewed operation instead of
creating duplicate revisions. A changed source, including changed whitespace,
has a different artifact identity. Jobs stay bound to the operator that created
them. A different owner or admin cannot take over that operator's job.

Undo refuses a revision that is currently published. Publish another revision
first, then undo. The native foreign key and guarded DELETE also protect against
a publish racing the undo. A newer ordinary draft also makes the import
ineligible, even though the imported revision itself remains immutable. Both
refusals leave retained originals and journals unchanged. The guarded deletion
rechecks the newest draft inside Base's strict reversal transaction. A change to the imported site's stored JSON, content
hash, actor, timestamp or kit revision evidence blocks reversal with a conflict;
it never deletes the edited revision. The Base reversal may retain `undoing`
intent after a native conflict; once the conflict is deliberately resolved,
calling undo again resumes it. Completed reversal retains the source originals,
plan, provenance and journal. Replaying that same operation does not create a
fresh import after it was undone.

The HTTP handler must validate origin and the native session before invoking
these functions. Active owners and admins may import; members are denied.
Every Base plan/read or write boundary independently consults `oa_operators`
for the exact operator ID, role, active status and captured version. Base repeats
the SQL authorization predicate inside each publication or reversal transaction.
A role/status/version change after preflight therefore invalidates the batch.

## Durable storage

`migrations/core/0016_import_kit.sql` materializes Base's `d1Schema` and every
dependent schema export in the canonical initializer's order. Requests do not
initialize schema. Base owns `ik_jobs`, exact originals and chunks,
`ik_sources`, `ik_provenance`, `ik_batches` and its D1 custody, checkpoint,
assertion and reversal tables.

Base `ik_jobs` contains `id`, `state`, `fingerprint`, `principal_id`, destination,
namespace, mapping version, operation key, retained plan, checkpoint, total,
fence, error and reversal fields. Pane adds `created_at TEXT NOT NULL`, filled
by an insert trigger with a UTC ISO timestamp, so the dashboard can select
`id,state,created_at`. `pane_import_targets(revision_id,kit_revision,created_at)`
links native revisions to Base's applied revision evidence. That evidence is
immutable while present and deleted by cascade only when the native revision is
removed. Exact native snapshots guard every field, including timestamps.

## Source provenance

`src/modules/import-kit` and `src/modules/d1-transport` are Base copies, recorded
with the Base commit they come from in `base-copies.json` and moved together by
`refresh-base`; `verify-base` checks their bytes. The engine, guards and schema
mechanisms are Base's, unchanged.

`src/pane/import-source.ts`, `import-authority.ts`, `import-targets.ts`
and `src/pane/imports.ts` are Pane's product integration. Native writes return
inert D1 SQL to Base; they do not run a parallel journal or custom undo engine.

## Migration inventory and retained reports

The importer also accepts WordPress WXR 1.0–1.2 XML and brings pages, posts,
menus, forms and past enquiries as [described above](#move-a-wordpress-site).
Comments (including parent ID, source post and moderation state), media and
unknown shortcodes stay explicit exceptions. An item without a status or date,
as in the documented synthetic WXR fixture's 100 posts, is listed and not
published by guesswork.

Retained source leaves out Flamingo's messages, address book and sent mail, and the
camera and thumbnail data of pictures. The report keeps the messages' count, dates, forms and SHA-256, and
the messages themselves live only in the inbox, where a person can be erased.
An erased message is never brought back by another import, and neither is any other message from [an erased person](#people-who-were-erased). Comments stay in the
retained source with the email address of whoever wrote them, and erasing a person
does not change it. Delete a person's comments in WordPress before you export, if
they asked for that. Details of a page or
post that no import reads, such as another plug-in's settings, are left out too.
After this reduction
the retained WordPress source may hold 1,000,000 bytes. A direct API call may
send `source` as `{"format":"wordpress-export-v1","xml":"…","redirects":"…","filesAt":"https://…"}`
and gzip the request body with `Content-Encoding: gzip`.

A static JSON export may include `oldUrl` on each page and this optional field:

```json
{
  "migration": {
    "origin": "https://your-old-site.example",
    "items": [
      {"kind":"post","title":"Old story","oldUrl":"https://your-old-site.example/story","html":"<p>Source body</p>"},
      {"kind":"comment","title":"Comment on Old story","state":"pending"},
      {"kind":"media","title":"Source image","oldUrl":"https://your-old-site.example/image.png"},
      {"kind":"form","title":"Contact","destination":"mailto:old-recipient@example.test"}
    ]
  }
}
```

`kind` is page, post, comment, collection-item, event, gallery, media, product,
form, author, taxonomy, menu or unsupported. Items are inventory-only; they do
not activate recipients, comments, products, marketing consent or connections.
Source HTML is parsed as data and never executed. Document types/entities are
refused. No HTTP request, DNS change or old-host cutover occurs during import.
Unknown site/page fields are named as unsupported rather than silently dropped.

Before apply the report explains that supported semantic page markup is preserved with Pane styling, while original visual layout, interactive widgets and media delivery may not be recreated. Exception counts include partially mapped pages with fidelity warnings as well as wholly unsupported items; they are not subtracted from the planned counts.

Before apply the report shows source, planned and exception counts for every
content type, comment counts by state, the inventory/URL map, form destinations,
unfetched media and history left with the old platform. For a site file it also
lists what the file sets for the whole website and at which addresses, such as
counters, code, forwarded addresses, goals and forms: read that before you
apply a file somebody else made. A reviewed map is not
proof of a redirect on the old domain. Apply rechecks the stored native snapshot,
per-type applied counts, text/fields, link destinations and missing internal
links. It also parses the actual production-rendered page output to check
visible text, link/button destinations, heading levels, list types/items and
inline images, and flags old-domain redirects that have not been verified. Page heading/list/link/formatting and section-anchor fidelity is checked against the rendered native DOM. Captured sites also compare the complete visible page text, including native navigation and framing; body-only WXR exports explicitly retain an unverified whole-page comparison instead of claiming a match. Missing media, interactive buttons and unsupported widgets remain explicit failures. Rich editing and native post/item bodies remain open. Malformed link and image references, including images with no source, are listed as unresolved exceptions without preventing review of the other content. A failure stays
visible; it never becomes an invented successful import.

Choose **View report** on the applied job to reopen the report from the exact
retained original bytes, or call `import-plan` with a JSON request containing
`job` through `/api/pane/import/dry-run`. The same applying owner/admin and the
existing `imports:write` scope are required. Reopening uses the current stored
snapshot, so later changes are detected. Undo leaves the source/report in
custody and shows zero applied content.

## Offline published-site captures

### Squarespace

For a whole website with a blog, forms and old addresses, follow
[Move from Squarespace](MOVE-FROM-SQUARESPACE.md): it sends the XML export as it is. The capture described here is for a
few pages that the export leaves out. It brings no post and no redirect.

In **Moves → Import from Squarespace**, upload the Squarespace WXR XML export
and a capture JSON file for the same origin. Start with the published site's
`/sitemap.xml`. If it lists child sitemaps, combine their URL entries into a
single `<urlset>`. For each page you want to capture, save its original URL,
title and page source HTML in `documents`.

```json
{
  "origin": "https://flowers.example",
  "sitemap": "<urlset><url><loc>https://flowers.example/studio</loc></url></urlset>",
  "documents": [{"url":"https://flowers.example/studio","title":"Studio","html":"<main><h1>Studio</h1><p>Visit our workshop.</p></main>"}]
}
```

Set a document's `kind` to `post`, `collection-item`, `event` or `gallery` when
it represents one of those content types. For the API, submit the capture
object as `source` with `format: "squarespace-snapshot-v1"` and the XML text in
`exportXml`.

The review combines pages by source URL path and lists any distinct addresses
from the export, capture and sitemap under the same mapping.
The XML supplies page titles and slugs where available. Captured main content
supplies the page body, with the XML body used when the page has no usable capture.
Pages found only in the capture can move too. The report shows uncaptured sitemap
URLs without an XML body and names skipped Squarespace blocks in both captured
and XML bodies. When captured HTML wins, the report names XML-only exceptions
and XML fields left in the retained export. Internal links without an imported
target are listed before approval. Review the URL map, then approve to create a
private draft with mapped internal links, including query strings and fragments.
Published pages and old-domain redirects stay as they were until a separate
publication or cutover. Uploads make no requests to the source site.

### Other platforms

Pane also reads its own `wix-snapshot-v1`, `webflow-snapshot-v1`,
`framer-snapshot-v1` and `durable-snapshot-v1` JSON envelopes:

```json
{
  "format": "webflow-snapshot-v1",
  "origin": "https://your-old-site.example",
  "name": "Your site",
  "sitemap": "<urlset><url><loc>https://your-old-site.example/</loc></url></urlset>",
  "documents": [{"url":"https://your-old-site.example/","title":"Home","html":"<h1>Welcome</h1><p>Our studio.</p>"}],
  "collections": [{"name":"Services","csv":"Name,Slug,Description\nRepair,repair,Original description\n"}]
}
```

Each captured document needs a unique same-origin HTTP(S) URL and HTML text.
Documents may declare `kind` as page, post, collection-item, event or gallery;
only supported pages map to native semantic drafts. The optional flattened URL sitemap
contributes uncaptured URLs as exceptions.
Wix captures additionally require the sitemap and an RSS channel in `rss`;
RSS URLs classify blog posts and detect missing captured posts. This is an
**offline capture only**: controlled live crawling and owner domain-control
proof remain open under IMPORT-003. Do not treat uploaded HTML as authority to
fetch a host. Webflow and Framer `collections` contain separate named official
CSV exports; every row/field is retained and listed as a collection exception
until CMS-001/CMS-007 provide native destinations. Durable has no CSV requirement.
There is no claim that this envelope is any provider's official export format.

Apart from WordPress exports, the entire submitted source is limited to 512,000 UTF-8 bytes. Pages use the
current editor's variable inventory (at least one valid page, no fixed five-page
requirement), with the existing title/body limits. An inventory-only import with
no supported pages creates no native page revision. See
[documented source fixtures](../fixtures/imports/README.md) for boundaries and
examples. These offline readers supply no network authority, native CMS, original-media storage or arbitrary
old-domain redirects.


## Controlled published-site crawls

A native owner or admin can explicitly capture a Wix, Webflow, Framer or Durable
published site through the authenticated helper. Scoped tokens and members cannot
start crawls; only the exact DNS-controlled public HTTPS origin is fetched;
there is no automatic capture, form submission, media fetch, redirect following,
DNS write, cutover or publication. Source requests send no installation cookie
or Authorization header. Cloudflare's public DNS-over-HTTPS resolver checks the
TXT proof and screens public A/AAAA answers before each source request.

1. Save a private JSON input such as
   `{"origin":"https://your-old-site.example","provider":"wix"}`. Supported
   providers are `wix`, `webflow`, `framer` and `durable`.
2. Run `node scripts/pane.mjs import-crawl-challenge --origin INSTALLATION_ORIGIN --session-file PRIVATE_SESSION --input PRIVATE_INPUT`.
   Publish the returned TXT record at `_pane-import.SOURCE_HOSTNAME` yourself.
   No source page has been requested. The challenge binds the exact origin,
   provider, native operator and account version and expires after 15 minutes.
3. Save a second private JSON input containing the returned `challenge` and
   `"confirm":"crawl-source"`. For Wix, `/blog-feed.xml` is the default RSS
   path; set `rssPath` to another same-origin path if needed. Webflow/Framer
   inputs may also include the named `collections` CSV exports documented above.
4. Run `node scripts/pane.mjs import-crawl --origin INSTALLATION_ORIGIN --session-file PRIVATE_SESSION --input PRIVATE_INPUT`.
   The server checks the DNS proof before any source page request. It reads
   `/sitemap.xml` (including up to ten child sitemaps), the Wix RSS, and HTML
   pages discovered through same-origin links. No source script runs.
5. Read `plan.report`, save the returned `source` string as an export file,
   preview its mapped pages, and apply only with `plan.fingerprint` through the
   existing `import-apply` command. A crawl itself creates no revision/import job.
   An ordinary `import-plan` of those exact bytes returns the same reviewed plan.
6. Undo through the normal unpublished-draft door. The retained report keeps
   the exact actor-bound capture receipt, including after undo. It does not
   authorize any future network request; another capture needs another explicit
   confirmation and a still-valid proof. Remove the temporary DNS TXT record
   when finished. Pane never changes it for you.

Captures stop at 100 discovered URLs, 120 source requests, a 45-second crawl
window, 100 KB per HTML page and the import's 512,000-byte source limit. A source
that exceeds the URL/map/export limits is refused. Unfetched individual pages,
HTTP failures, denied redirects and oversized pages remain in the inventory
with reasons. RSS contributes every post URL even if its HTML cannot be captured.
Native posts/comments/collections, responsive media and live old-URL redirects
remain explicit exceptions, so these import clauses stay partial.

The receipt is bound to the captured bytes' SHA-256 and the operator, held in
`pane_import_crawls`, and included in installation archives. It contains public
source-origin/provider/time metadata and no DNS challenge or session credential.
The owner-readable audit records the explicit capture using its opaque hash.
An uploaded capture with changed bytes or invented provenance cannot inherit a
verified receipt. No live provider/sandbox receipt is claimed by the synthetic
DNS/source-network fixtures.


## Preserved page bodies

Mapped HTML pages keep supported heading levels, paragraphs, ordered/unordered
and nested lists, inline emphasis, quotes, section IDs, link positions and
safe external/mail/phone/SMS destinations. Internal links resolve through the
reviewed source URL map; draft links stay within that draft. New-tab links get
`noopener noreferrer`. Source scripts, styles, handlers and widgets never run;
source images stay inert, retaining their alternative text and captions while
the report names the missing native media copy.

An imported structured body is shown read-only in the existing page editor so
an ordinary text save cannot silently discard its headings and links. Title,
visibility and other page settings keep their existing draft/approval behavior.
An agent with a publishing grant can change its words with the ordinary
`pages` and `prepare` commands. Each changed word goes where the old one stood,
and links and pictures cannot change this way. On screen the body stays read-only. PAGE-018, PAGE-019 and
CMS-011 inherit safe rich-body editing with PAGE-006 autosave/undo/conflict
protection; this reader does not claim those editors or native post/item/comment
targets are complete. Standard native JSON plain-text pages remain editable.


## Take your website with you

The owner can leave with everything at any time. These are on screen, for the owner.

| What | Where | Format |
| --- | --- | --- |
| Published pages and posts with dates, authors, categories and tags, your drafts, comments, and the address of every picture and PDF | **Moves → Download the website** | One XML file in WordPress's export format, WXR 1.2 |
| Messages from each form, those from before a move included | **Inquiries → Download submissions** | One CSV file per form |
| Old addresses that lead somewhere | **Pages → Redirects**, copy the field **Redirect map (CSV)** | `from,to,status` |
| Everything, as the database has it | [A backup](BACKUP-RESTORE.md) by whoever runs the installation | SQL |

WordPress reads the XML under **Tools → Import → WordPress**. Choose **Download and import file attachments**: it fetches
pictures and PDFs from this website, so keep this website running until that is done. Squarespace takes the same format under its
import from WordPress. These are marked private: hidden pages, pages with a password or for members,
everything while the whole website is closed, and those you have closed or put in the trash in your draft since. Look at them
after the import. Nobody has tried this file with a real WordPress or Squarespace account yet.

The file has no design, menu, form, booking or collection, because the format has no place for them. A picture has the size
it has here, so keep your originals. Move the domain last, with [the same care for its mail records](#move-the-domain).

## WXR comment carrier

The native owner's post Settings includes Comment portability. This is a comment
transfer for an existing native post; it does not complete the whole-site import.
Paste WXR, enter the original post URL, choose the existing destination post
and review the complete comment set. No request is sent to the original URL. Up to 100 comments from one source post can be transferred together.

Review makes no writes. Apply checks the reviewed fingerprint and current native
revision, validates the entire set, and atomically stores the original names,
private email addresses, websites, UTC dates, text, states and parent references.
Unknown states, invalid dates, missing parents and threads deeper than one level
are refused without partial writes. Source text is escaped on native screens.
A previously imported or erased source identifier cannot be replayed.

Conservative default pending CT approval: only the native owner imports or
releases a transfer. Imported comments remain private, including source-approved
comments. From Comments, the owner explicitly selects and releases imported
comments; their original approved, pending or spam states remain unchanged.
Visitors see released comments once the owner switches on **Posts → Settings →
Comment settings → Enable comments** for that blog, which it is not at first.
Moderation cannot bypass the owner's release. No import or release sends email
or push. Original author names are preserved without inventing native accounts
or granting author permissions. Imported records participate in person lookup,
portable person export, guarded erasure and the existing archive fence.

Export comments as WXR requires a fresh native owner sign-in. The private download
contains commenter addresses and original states and threads; it must be handled
as personal data. It is a comment carrier with post identifiers and plain body
text, not a complete rich-body, media or whole-site export. The ordinary public
RSS feed never contains commenter email. Full WordPress and Squarespace migration
journeys and the remaining open-format exports retain their contract gaps.
