# Work with your agent

Your agent can prepare a draft through Pane's authenticated command helper.
You preview the result and approve publication in the workspace.

## Give the helper a session

The helper uses the same native session and server permissions as the forms.
Store the session's Cookie header value in a private mode-0600 file outside
the checkout. Do not commit it or put it in command arguments. The helper does
not read browser cookies or print credentials.

Use the origin printed by `rer dev`; the port below is an example. Pass an
actual whole-site JSON file, including `name`, `description` and all five pages:

```sh
node scripts/pane.mjs status --origin http://127.0.0.1:8787 --session-file /private/path/session
node scripts/pane.mjs prepare --origin http://127.0.0.1:8787 --session-file /private/path/session --input /private/path/site.json
```

The [example site export](../fixtures/static-site.json) shows the whole-site
shape. Owners, admins and assigned editors may prepare; unassigned members remain read-only. The helper returns JSON
and a nonzero exit status when the request fails.

## Compare published pages by inquiries per visit

Give the manager the **reporting** role. An agent can use a token with just
`reports:read` bound to that manager. Keep the file outside the checkout with
mode 0600. A signed-in manager can use `--session-file /private/path/session`.
For two consecutive Monday–Sunday weeks, use the installation origin and run
each report separately.

```sh
node scripts/pane.mjs outcomes --origin http://127.0.0.1:8787 --token-file /private/path/reporting --from 2026-11-30 --to 2026-12-06
node scripts/pane.mjs outcomes --origin http://127.0.0.1:8787 --token-file /private/path/reporting --from 2026-12-07 --to 2026-12-13
```

The equivalent authenticated requests are
`GET /api/pane/outcomes?from=2026-11-30&to=2026-12-06` and
`GET /api/pane/outcomes?from=2026-12-07&to=2026-12-13`.
Both dates are **inclusive UTC calendar days**. Use equal dates for one day.
A missing end or start, a repeated parameter, an impossible date, a timestamp
or a reversed range returns HTTP 400. Omit both dates for the original lifetime
`GET /api/pane/outcomes`. The report contains aggregate counts and published
identifiers only. It works across publication rollbacks.

Check `window.from`, `window.to` and `window.timeZone` (UTC) before comparing.
The helper refuses a lifetime response from an older Worker for a dated call.
Check `coverage.status` in each response.

- `recorded` means the window falls between `firstRecordedDay` and today
  with no detected older-Worker visits. Today's figures are still changing.
  The first day is the earliest dated visit or inquiry observed. It cannot
  prove the exact upgrade time or continuous operation.
- `unavailable` means no dated recording has been observed yet, or the entire
  window precedes that first day or is in the future. Zero recorded inquiries
  here cannot establish a zero conversion rate.
- `partial` flags a window crossing those bounds or containing older traffic.
  `legacyVisits` counts visits in this window without a daily outcome record.
  They stay in visits under unknown revisions. Their row rates and the affected
  total rate are null. Avoid comparing incomplete weeks.
- `lifetimeOnlyInquiries` counts **all** undated 0041 outcomes across the
  installation. They remain in lifetime totals and cannot be placed in any
  window. An older Worker accepting inquiries without visits can leave an
  undetectable gap. Check known rollout and rollback dates too.

Compare `rows` with the same `pageId`, `path` (the published slug), `campaign`,
`source` (channel), `campaignSource` and `medium` across different `revisionId`
values. For example, three views and two inquiries give a `rate` of 2/3.
For a whole page revision, divide its summed inquiries by its summed visits.
Zero visits give a null rate. Compare page rows separately from site totals.
Visits use the day the tracker request reached the Worker. Inquiries use
the day of acceptance, even if storage recovers later. A form opened Sunday
and submitted Monday can contribute a view to one week and an inquiry to the
next. These are event counts, so the ratio can exceed one.

- `totals.inquiries` counts each accepted, measurable receipt once, even with
  overlapping goals or no goals. Retries, rejections and clicks add nothing.
  Outage receipts appear after the queue drains.
- A tagged landing or service page can pass its approved campaign and signed
  page reference through one internal link to a form. A link with its own
  campaign tags starts a new attribution. The entry row gets the inquiry.
  Its `forms` list shows the actual submitting pages, revisions and form IDs.
  Those counts are already included in the row. Each view counts on the page
  viewed. No cookie or visitor history is needed.
- A form left open across publication keeps its rendered revision when the
  placement still matches. Changed marketing wording requires a fresh choice.
  DNT and GPC exclude measurements while leaving inquiry delivery available.
- A missing campaign is `null`. Unapproved tags share the label
  `Unapproved campaign tag`. An unsigned or invalid form reference leaves the
  rendered page ID, revision and campaign unknown. Older visits retain their
  recorded dimensions with a null revision and page ID when a signed render
  is unavailable. Earlier receipts and goal totals cannot establish past
  attribution or opt-out choices.

### Compare phone and desktop

Use the same reporting-only access and inclusive UTC dates. Request
`GET /api/pane/outcomes?breakdown=device&from=2026-12-07&to=2026-12-13`
or run the shipped helper.

```sh
node scripts/pane.mjs outcomes --origin http://127.0.0.1:8787 --token-file /private/path/reporting --breakdown device --from 2026-12-07 --to 2026-12-13
```

Omit both dates for lifetime counts. Expect `breakdown: "device"` even for
an empty result. The helper refuses a successful response missing that
confirmation. Without the option the original combined report is unchanged.

Match rows on revision, page ID, path, campaign, source, campaign source and
medium. Compare `inquiries / visits` for `phone` and `desktop`. Keep `tablet`
and `unknown` separate. Across rows, divide summed counts instead of averaging
rates. Each row includes its form counts. Sum rows once to recover `totals`.

- A visit uses the coarse classification of the **visit beacon request**.
  An inquiry uses the **accepted form POST**. Neither uses a client-supplied
  device field. The existing classifier discards the raw user agent. Bots
  and unrecognized agents count as `unknown`. No visitor identifier is added.
- A phone visit on a tagged service page followed by a desktop submission
  through its signed Contact link credits the entry revision with one phone
  visit and one desktop inquiry. Contact's own beacon counts on Contact.
  The form detail retains its own rendered revision across publication.
  No submission supplies a missing view or changes its device.
- Midnight UTC separates events. A queued receipt keeps the original POST
  bucket and acceptance day when it reaches D1. Retries cannot replace it.
  Opted-out events add no counters. Erasure leaves anonymous counts intact
  and a replay cannot recreate the receipt or increment them.
- `device: null` means the device was never recorded at these dimensions.
  Its rate is null. `missingDevice.visits` and `missingDevice.inquiries`
  summarize these rows within the report, already included in totals.
  Even a `recorded` window can contain such gaps during an upgrade or rollback.
  The older traffic ledger cannot tie a device to a particular revision.
  Undated receipts still appear only in lifetime results.

Prefer complete windows with zero missing counts. A null rate with zero
visits, a rate above one, or a difference between devices may reflect
timing, changed devices or missing beacons. These event ratios cannot
identify individual drop-offs or establish why a page loses inquiries.

### Upgrade and roll back the Worker

1. Keep the existing D1 binding, live storage and signing secret. Apply
   unapplied migrations in order through `0042_daily_outcomes.sql`, then
   apply `0043_device_outcomes.sql` once before switching Workers. It adds
   `pane_device_visits` and `pane_device_inquiries` without rewriting history.
   A test database with the superseded, unreleased 0041 needs a fresh copy of 0040.
2. To reverse the device change, pause intake and let scheduled runs drain
   pending inquiries after D1 recovers. Restore the Worker, assets and helper
   from `5efdc47035b8b4f3bac9b26a1a7185bef10fd2bb` and resume intake.
   Keep both new tables, the migration ledger and erasure records. The previous
   Worker continues writing combined daily and lifetime totals. Omit the
   breakdown until the new Worker returns.
3. Reuse the same storage on return. Skip applied migrations and do no
   backfill. Compare split and combined totals during idle traffic. Counts
   recorded by the prior Worker should appear under a null device. Across
   disjoint windows covering all history, visits sum to lifetime visits.
   Add `lifetimeOnlyInquiries` once to dated inquiries to reconcile lifetime
   inquiries. Workers before 0041 cannot add inquiry outcomes.

**Synthetic check, 2026-12-20 UTC.** One published winter campaign in the
built Worker recorded 1 inquiry from 2 phone visits and 2 from 2 desktop
visits. Tablet and unknown each had 1 visit and no inquiry. The combined
report showed 3 inquiries from 6 visits. These small counts exercise the
comparison and provide no evidence about a live site.

With the current build in place, run
`node tests/device-upgrade.mjs /path/to/saved-0042/dist/server` using the
saved build from the rollback commit. On disposable storage the sequence
0042 → 0043 → 0042 → 0043 retained all 4 visits and 4 inquiries. The two
pairs written by 0042 stayed under a null device.

## Review the draft

`status` returns revision IDs. In your running app, a preview is at
`/preview/REVISION/home`, with the other four page slugs available through its
navigation. Open the preview as an owner, admin or assigned editor, inspect every page, then
return to the workspace and choose **Approve & publish** yourself.

## Other helper commands

Every command takes `--origin` and `--session-file`. These commands use the same
authorization and recorded approval paths as the app:

| Command | Additional arguments | Role |
| --- | --- | --- |
| `import-crawl-challenge` | `--input FILE` (source origin and provider) | Native owner or admin session only |
| `import-crawl` | `--input FILE` (challenge and explicit confirmation) | Native owner or admin session only |
| `import-plan` | `--input FILE` | Owner or admin |
| `import-apply` | `--input FILE --fingerprint HASH` | Owner or admin |
| `import-undo` | `--job ID` | Owner or admin; the job's original operator |
| `publish` | `--revision ID` | Owner |
| `rollback` | `--revision ID` (a revision that was live before) | Owner |
| `erase` | `--id ID` | Owner |

Use publication commands only with the owner's explicit approval of the exact
revision. The normal agent workflow ends at preparing a draft for a person to
review. Read [Move in a site](MOVE-IN.md) before applying or undoing imports.

## Private credentials and scoped integrations

Automated tests create their session file directly from the `Set-Cookie` response
of their own authorized native sign-in. Do not obtain it from a browser profile,
cookie jar or exported `storageState`. The helper refuses symlinks, non-regular
files, files not owned by the caller and permissions other than 0600. Credentials
never belong in arguments or repository files.

For an integration, the owner uses native sign-in to call
`POST /api/pane/tokens/create` with a name, explicit scopes, an optional active
`operatorId` (the owner by default), and `days` (7 by default, 1–30 allowed).
Save the returned `token` directly to a private 0600 file; it is shown once and
only its SHA-256 hash is stored. `GET /api/pane/tokens` lists metadata;
`POST /api/pane/tokens/revoke` takes its `id`. Dev/review sessions cannot create
persistent tokens. Tokens are excluded from installation archives.

Run the same helper with `--token-file PRIVATE_FILE` instead of `--session-file`.
Every token call also needs its bound person's current server permissions:

| Scope | Door |
| --- | --- |
| `status:read` | `status`: role and draft/live IDs only |
| `reports:read` | `outcomes` returns aggregate visits and accepted inquiries by published revision with an optional device breakdown |
| `pages:read` | `pages`: current draft page inventory |
| `collections:read` | Reserved `collections` door; currently 501 until CMS-001 |
| `draft:write` | `prepare` / autosave |
| `imports:write` | `import-plan`, `import-apply`, `import-undo` |

An absent scope is refused. Tokens cannot publish, roll back, erase people or
messages, read activity, manage roles, or mint tokens. Deactivation, native role
changes and erasure invalidate tokens; Pane grant changes apply on the next
request. All API responses, including refusals, add an owner-readable audit
entry containing a fixed route label, method, result status, actor and an opaque agent-token ID, without
request bodies, queries or credentials. A refused call presenting an expired or
revoked token, or one whose person is deactivated, keeps that token's ID. Use native owner sign-in for explicitly
approved publication. ct approved these token defaults on 22 Oct; API-001
remains partial until the collection reader exists (CMS-001).

## Composable team roles

The owner calls `POST /api/pane/roles/invite` with `email`, `displayName` and a
nonempty `roles` array. It uses Base's native member invitation and withholds
its email until Pane grants are saved. No separate sign-in system is created.
`GET /api/pane/roles` lists native people and their Pane assignments;
`POST /api/pane/roles/set` takes `operatorId` and a `roles` array. An empty array
removes all content permissions immediately. Owners and admins retain native
permissions. Existing native members without a Pane assignment retain their
published read-only workspace access; an explicit Pane assignment replaces it.

| Role | Current access |
| --- | --- |
| `editor` | Edit/preview pages and search drafts; no publication or inbox/reporting |
| `inbox` | Read enquiries, explicitly send replies and manage their follow-up |
| `reporting` | Read aggregate traffic and goal reports; no drafts or enquiries |
| `author` | Write and submit own private posts through the native API and helper; assistance on those posts only |
| `comment-moderator` | No content access yet; queue/notifications await CMS-010 |

Roles compose by union. Every Pane handler and search/preview door checks them
on the server; dashboard responses omit inaccessible content. Only the owner
can assign roles. ct approved that default and the author and reserved moderator
behavior on 22 Oct; ROLE-001 stays partial until every role's doors exist.
Future collection, post and moderation
doors must implement their named permission and audit before shipping.

Enquiry replies require a unique `idempotency` key and explicit
`confirm: "send-reply"`, plus `id`, `subject` and `body`, at
`POST /api/pane/messages/reply`. The inbox supplies these through its reply
form. Only accepted provider sends mark the enquiry replied. Development/demo
mail is suppressed. Failed or uncertain sends retain their text and status;
a key is never automatically retried. Erasing the enquiry also erases replies,
and the existing backup-erasure fence rejects an older archive containing it.

## Owner activity and account erasure

The owner reads the Activity log on Sites or `GET /api/pane/activity` and exports
it through `/api/pane/activity/export`. Events use a monotonic sequence, time,
actor attribution and an opaque subject. Successful mutations and their audit
record commit together; native connection callbacks attribute the persisted
owner approval. API call outcomes are also recorded. No automatic purge runs.

`POST /api/pane/people/erase` requires a non-owner `id` and explicit
`confirm: "erase-person"`. It erases the account's email/name and external
identity associations, deactivates it, revokes sessions/links/tokens and removes
its activity attribution, including its tokens' IDs, while keeping events. It does not erase authored
business content or implement PRIV-002's complete person discovery or older
account-backup fencing. ct approved the retention/anonymization policy on
22 Oct; those boundaries keep AUDIT-001 partial. Last-owner protection is preserved.


## Explicit published-site capture

The `import-crawl-challenge` and `import-crawl` helper commands use the existing
native session file. Scoped agent tokens cannot authorize outbound crawling.
They do not apply content or publish. Follow the [controlled crawl steps](MOVE-IN.md#controlled-published-site-crawls)
to prove the exact source hostname by DNS and explicitly approve each capture.
The returned `source` is the exact export text to review and later pass to
`import-apply`; its `plan.fingerprint` approves only those bytes.

## Section draft data (partial foundation)

A page supplied to the existing `prepare` door may carry `sections`. This
currently stores layout intent only; the page still renders its `body` as
paragraphs. There is no visual section editor yet. Do not treat these fields
as a finished visual layout or media feature.

Each section has a unique `id`, `kind` (`text` or `columns`), `ratio`
(`1:1`, `1:2`, `2:1`, `1:1:1`), integer `gap` (0–160), integer
`paddingTop` and `paddingBottom` (0–240), an optional six-digit hex
`background`, and a nonempty `blocks` array. Each text block has a unique
`id`, `kind: "text"`, nonempty `text`, `column` (1–12), `span` (1–12,
ending within the grid), `row` (1–100), overlap `order` (0–100),
`align` (`left`, `center`, `right`) and `vertical` (`start`, `center`,
`end`). Omitted geometry uses column 1, span 12, row 1, order 0, left
and start alignment; section spacing defaults to 24 and 32 pixels.

Identities must be unique across the page and contain only ASCII letters,
digits, underscores and hyphens (at most 80 characters). A page permits up
to 100 sections and 100 blocks per section, with at most 20,000 text
characters in total. Unknown fields and unsupported block kinds are refused.
Sections cannot coexist with imported HTML or a starter layout.

The page `body` must equal the trimmed, NFC-normalized block texts joined
with a blank line in stored reading order. This keeps current rendering,
search and export truthful while the shared layout renderer is unfinished.
Change both together; editing only the plain-text body is refused rather
than silently discarding section structure. Keep the existing identities
when editing. Use the current revision `base` with the authenticated prepare
API to detect concurrent edits; a 409 returns the latest full snapshot for
comparison. Publication still requires owner approval, and rollback restores
section data with the rest of the immutable revision.

## Native post writing, review and assistance

An assigned native author can write and submit their own posts through the
helper, the Posts screen or the matching native HTTP API. Posts use the shared
section editor, with durable saves, five-step undo and redo, retained conflict
copies and explicit latest-draft selection. Submitting records a review state
without publishing or sending notifications. The native owner separately reviews
and approves that exact submitted version. ROLE-002 retains notification and
delegated-publication obligations; CMS-010 retains visitor comments.

`posts` reads `GET /api/pane/posts` and returns `base` and the caller's posts.
Owners and native admins can read all posts; assigned authors see only their
own. A page editor cannot read or change these private posts. Combined editor
and author grants retain both permissions without revealing another author's
posts. Every mutation requires the current `base`; stale writes return 409
with only content that the caller can read. Post content and review state live
in the existing immutable revisions and installation archives.

```sh
node scripts/pane.mjs posts --origin http://127.0.0.1:8787 --session-file /private/path/session
node scripts/pane.mjs post-save --origin http://127.0.0.1:8787 --session-file /private/path/session --input /private/path/post.json
node scripts/pane.mjs post-submit --origin http://127.0.0.1:8787 --session-file /private/path/session --input /private/path/submit.json
```

A new post input has this shape. For an edit, also include its returned `id`.
The server assigns authorship and the immutable revision; the caller cannot
impersonate another author. Content accepts native text and raster sections,
inert imported text, links and search fields; it does not accept forms,
executable code or access settings. A post owns its gallery assets. Referenced
PDFs are uploaded by the owner and remain private until an explicitly published
public page or post references them. Authors can choose those already-public
PDFs in the native body destination picker; private uploads stay owner-only.

```json
{"base":"CURRENT_REVISION","blog":"news","content":{"slug":"workshop-story","title":"Workshop story","body":"The paragraph to review."}}
```

Submission takes `{"base":"CURRENT_REVISION","id":"POST_ID"}`. Posts and
translated posts remain private when the owner publishes website pages. An
owner publishes one submitted post with `POST /api/pane/posts/publish`, sending
its current `base`, `id` and `review` token. The server refuses stale or changed
submissions and preserves unrelated live content and newer private drafts.

In Posts, owners configure each blog title, URL prefix and page size under
Settings, and upload bounded PDFs under PDF library. Authors choose a blog,
write their post, supply an explicit public byline and author-page slug, and
submit for review. Account identifiers and sign-in addresses are never used as
public bylines. A published blog serves its own index, RSS feed, category, tag,
author and month archive routes. Post references follow a renamed post URL.
Share links contact a network only after the visitor selects one. The published
post body supports semantic headings and nested lists, formatting, captioned
images, attributed quotes, consent-gated YouTube video, page buttons and links
to posts, published PDFs and telephone numbers. Collection-item bodies and the
remaining general block catalog still belong to CMS-001, CMS-011 and PAGE-014; PAGE-018 owns rich text, PAGE-019 owns stable destinations, and CMS-012 owns feed, search and export distribution. Input-custody and history riders are AI-005 and AI-006.

For assistance, native page writers use the existing Pages AI panel or
`ai-propose`. Authors can use `ai-propose` for their own post, including its
`post` ID in every proposal, decision and undo request. An explicit generation
command sends the selected post text and necessary local context, or exactly
the named native images, to OpenAI through Base AI. Reading, saving and
submitting content never sends it to the model. Before sending, review the
selected paragraph or named images and the provider's actual retention terms.
The command's `consent: true` records that explicit send; it does not authorize
publication. AI-003 search review remains owner-only and applies to pages.
Scoped integration tokens cannot use post or assistance commands.

```json
{"base":"CURRENT_REVISION","post":"POST_ID","mode":"rewrite","selection":"The paragraph to review.","consent":true}
```

Pass that private JSON file to `ai-propose --input FILE`. Supported writing
modes are `rewrite`, `shorten`, `tone` (with `tone`), `alt` (with the exact
`images` target IDs from the selected content), and `translate` (with
`language`, such as Spanish). Generation returns pending suggestions and
changes no draft. `ai-decide --input FILE` takes `id`, `base`, the same `post`
and one `{ "id": "SUGGESTION_ID", "accept": true }` or false per suggestion
in `decisions`. Accepted edits create a private immutable draft; rejection
changes no content. Translation creates a separate private own-post draft and
preserves the source. For page requests, omit `post`; non-owner translation
cannot duplicate a page containing owner-authored code.

`ai-history --post POST_ID` reads only that post's actor-owned history.
`ai-undo --input FILE` takes the current `base`, the accepted proposal `id`,
its `post` and `direction` (`undo` or `redo`). Five durable undo and redo steps
are proved. A newer save fences the stack and decisions, preserving the newer
content. Revoking the author or editor grant takes effect on the next request,
including history, pending decisions and undo. AI activity retains identifiers
and sanitized outcomes, never the selected text, model output or image bytes.
