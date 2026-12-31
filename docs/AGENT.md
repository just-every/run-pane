# Work with your agent

There are three ways in. All do the same work in the same workspace and can run side by side.

- **An agent on the owner's own computer**, such as Claude Code or Codex: the owner
  [makes a key in the browser](#let-your-own-agent-in). It takes a minute and needs no
  Business account and no mail. It works the same in a local copy.
- **The agents of a company that runs its tools through its Business**:
  [connect Pane to it](#connect-pane-to-your-business). They work here under the company's
  own policy, and nobody copies a key.
- **A script without MCP**: give it its own token file, as described from
  [Discover calls](#discover-calls-before-requesting-access) on.

Never give an agent a person's sign-in link, session or browser profile.

## Let your own agent in

1. Sign in to Pane as its owner. In a copy on your own computer that is the private
   `RER_OPEN` link that `rer dev` prints. In a hosted copy without mail, `rer signin` prints a sign-in link.
2. Choose **Sites → Let your own agent in**. The address ends in `/agents/keys`.
3. Give the agent a name, choose what it may do and for how long (7, 30 or 90 days), and
   choose **Make key**. You can see the key only once. Keep this page private.
4. For Claude Code, run the **whole Claude Code block** in interactive Bash or zsh
   with `stty`. Wait for **Paste key (hidden)**. Only then copy **Key** separately,
   paste it into that prompt and press Enter. Nothing should appear as you paste.
   Never paste it at a shell prompt. If Claude Code cannot read JSON from standard
   input, update it before trying the block again. Check with `claude mcp list`.
   For Codex, add the private block to your own `~/.codex/config.toml`. Other HTTP
   MCP clients use **Address** and **Key**.
5. Choose **I have saved it** to reload the list. Start a new session of the agent
   and ask *What is on my website in Pane?*

Where Pane can mail you, step 3 needs a sign-in or a confirmation from the last ten minutes. The page
then offers **Mail me a link**: open it, confirm, and make the key.

A copy on your own computer answers only there and only while it runs, so the agent has to
run on the same computer.

| Key | What the agent can do |
| --- | --- |
| **Look only** | Read the pages and drafts, visits and results, inquiries, who has a place on a class or event, and who told your company to stop writing. That includes names, addresses and messages of your customers. It can change nothing. |
| **Look and work** | Also draft and lay out pages, publish, restore and schedule, write and date posts, answer and sort inquiries, keep events, their lists and payments, write to the people on them, bring in stops that people said to your other tools, and bring in an earlier website. |

A key keeps what it could do on the day you made it. A key from before 0.1.34 neither reads nor
brings in [who said stop](#people-who-said-stop): make a new key for that, and stop the old one.

No key gives consent, changes legal wording, the domain, roles or access, erases anybody,
or answers what waits for you.

**Stop any exposed key immediately** in Pane. The Codex block contains the key.
Both clients can save it in plain text. Protect the clipboard, settings and backups.
Keep keys out of chats, command lines and logs.

Each key makes a different agent, even with the same name. Check its permissions
and rules separately. The new setup suggests a name for this connection under **Keys**.
Older connections may be called `pane` or have a name you chose. When changing keys,
**Stop** the previous key in Pane. Remove its client entry separately. Match the profile,
address, scope and actual name first. For a confirmed Claude Code user entry, run
`claude mcp remove --scope user NAME` with that name. In Codex remove only the matching
server section. Leave uncertain entries in place. Deleting client settings alone leaves
the key active.

Where your Business is connected too, making a key and saying yes need a sign-in that shows
it is you: a link mailed to you, a password, your company sign-in or **Open** in the
Business. After the setup link or `rer signin` alone you can read and stop.

### Keep the last word

Unless you say otherwise, an agent with a **Look and work** key publishes without asking you,
and only the first mail of each kind to customers waits for your yes. The keys page lists under the
choice everything your policy lets it do alone.

To see each change before it happens, open **Agents** (`/agents`). Under **Agent policy** set these
two and choose **Save policy**:

- **Running services**, which means your live website, to **Ask first**.
- **Sending outside the company** to **Ask first**. Do not leave it on **Allow**: once you have saved this form,
  Allow includes the first mail to a customer.

Look through the other lines too, because the form is shown once. After that you change your answers
under **Edit policy document**. With your Business connected, its policy decides instead, and you change it there.

The agent then gives you a link. You see the exact change there, and **Approve** carries it
out. What waits is also listed at `/agents`. Where no mail is set up, an agent can send no answer and says so.

### Take back a lasting yes

At `/agents`, **Goes out without asking you** lists each kind of mail you gave a lasting yes to.
Choose **Take back** there. The next mail of that kind asks you again, unless company policy or a
newer lasting yes decides it:

| What your policy says about sending outside the company (`external`) | The next mail |
| --- | --- |
| Nothing by name, only a `*` rule that allows | Asks you, unless you gave a newer lasting yes |
| **Allow**, or **Allow, then review** | Goes out without asking, also right after **Take back** |
| **Ask first** | Asks whomever the rule names, each time |
| **Block** | Is refused, and nobody is asked |

A narrower `external` rule, such as one for a single agent, wins over the general one for the mail it
covers, whether it is stricter or not. So read them all under **Edit policy document**, or in your Business.
These mails also count as reading personal data, and the strictest answer decides.
To be asked for the first mail of each kind again, remove the `external` rules that allow it.

**Take back** calls back nothing you already approved. A mail you said yes to can still go out, once, also
when it had not left yet. If a message you approved with **Yes to this one only** did not reach
everybody, the agent may send it to the rest on that same yes, unless your policy asks or blocks.
A message that runs on the lasting yes itself stops before the people it has not
come to yet. Planned dates of pages, posts and items do not rest on a lasting yes. Cancel them where they were planned.

### See and stop it

`/agents/keys` shows for each key when it was last used and what it
did last. **Stop** there ends one key at once and what it still had planned or asked for;
the others go on. **Pause** at `/agents` holds every agent until you choose **Resume**. **Stop agents** under
**Sites → Agent publishing** also cancels what they scheduled. A key also ends on its last day and when
the person who made it is no longer an owner. It is never carried in a backup of the workspace.

### For the agent

Connect to `/mcp` on the address of the owner's Pane, with the key as a bearer token.
`tools/list` shows only what your key opens, and `pane.site.status` is the first call. If a
call is refused as `insufficient_scope`, your key only looks, or is older than the tool: ask the owner
for a new one that looks and works. If it is refused as `unauthenticated`, the key was stopped, has ended or
was copied wrong: ask for a new one. `pane.outside.list` names who wrote, took a place or
gave one back since a time, by ids alone, with the read that shows the words.

## Connect Pane to your Business

An installation set up by your Business already trusts it. In the Business, connect
Pane and choose which agents work in it, for whom and with which permissions. Each agent acts for one person in Pane and can never do more
than that person's role allows.

The agent finds everything at `/mcp` on the installation. Its tools explain
themselves and `tools/list` shows only what this agent was granted.

| Job | Permissions | First tool |
| --- | --- | --- |
| Write or change pages | `pane:site.read`, `pane:site.draft`. Separately `pane:site.links`, `pane:site.forms`, `pane:site.media` and `pane:site.pages` for new pages | `pane.site.status` |
| [Choose what the website counts](#choose-what-the-website-counts) | `pane:site.measure` with `pane:site.read` | `pane.site.pages` |
| Publish, restore or schedule the site | `pane:site.publish`, `pane:site.rollback`, `pane:site.schedule` | `pane.site.preview` |
| Date one post or collection item | `pane:dates.write` | `pane.dates.date_copy` |
| Write and date its own posts | `pane:posts.write`, `pane:posts.schedule` | `pane.posts.list` |
| Read, answer and sort inquiries, or send one to the sales tool | `pane:inquiries.read`, `pane:inquiries.reply`, `pane:inquiries.triage`, `pane:inquiries.send` | `pane.inquiries.list` |
| [Carry stops](#people-who-said-stop) between the company's tools, so that nobody who said stop gets another letter | `stops:read`, `stops:write` | `pane.stops.take` |
| Offer [places on a class or event](PLACES.md), and keep its list and payments | `pane:places.read`, `pane:places.write`. Separately `pane:places.offer` for the event and its price, and `pane:places.message` to [write to the people on the list](PLACES.md#write-to-the-people-on-a-list) | `pane.places.events` |
| Learn who wrote, took a place or gave one back since a time, by ids and times only | `events:read` | `pane.outside.list` |
| Read what each page and version brought | `pane:results.read`, `pane:analytics.read` | `pane.results.outcomes` |
| Read or save a whole-site draft | `pane:workspace.read`, `pane:workspace.draft` | `pane.workspace.status` |
| Move a whole website in from WordPress, [Squarespace](MOVE-FROM-SQUARESPACE.md) or an export, as a draft: [the steps](#move-a-website-through-the-business) | `pane:imports.write` | `pane.imports.plan` |
| Bring [past form answers](MOVE-IN.md#bring-past-form-answers) into the inbox from HubSpot forms, Squarespace or another service | `pane:imports.write` | `pane.imports.plan` |

The company's policy decides every call. It can allow an action, let it through for
later review, hold it until a person approves, or block it. Publishing, restoring,
scheduling and dating count as sending to the public and changing a live service.
While public pages carry prices, changing the whole site also counts as a commitment,
with the highest price as its value. So does dating a collection item that has a price.
Answering an inquiry counts as sending outside the company and reading personal data,
and an import that brings past inquiries counts as reading personal data.
Offering an event counts as sending to the public, changing a live service and, with a price, a commitment.
Reading or changing its list counts as reading personal data. Writing to the people on it also counts as sending outside the company.

On top of that, Pane keeps one rule of its own. If the agent acts for anyone but the
owner, the owner approves each publication, restore, schedule, date and event offered.

**The first mail of each kind to customers waits for the owner**, unless a rule of the
company's policy names the class `external` and lets it go. A `*` rule does not count.
There are three kinds: an answer to an inquiry, a message to people who have a place, and
a message to people who wait for one, were offered one or lost theirs. The owner reads the
exact words and says yes to that one mail, or to that kind from then on. Such a lasting
yes covers all of the company's agents and ends when the owner [takes it back](#take-back-a-lasting-yes)
at `/agents`. The next one of that kind then asks again, unless company policy or a newer lasting yes
decides it. An `external` rule that asks a person or blocks still decides every mail it covers.
One that was taken back on 0.1.30 to 0.1.34 may stand again. So once 0.1.35 serves, the owner looks at `/agents`
and at the `external` rules, as [the switch notes](#reverse-and-return-with-the-same-installation) say.

### Choose what the website counts

With `pane:site.measure` an agent drafts conversion goals, the campaign names its links
carry and the connection to the company's own Vane, and publishes them like any other
draft. Do it before the first link goes out, because nothing is counted for earlier visitors.

1. Read `version`, `goals`, `campaigns` and `analytics` with `pane.site.pages`.
2. In Vane, read the ID of this website and make sure its consent setting is chosen.
   Vane counts nothing before that.
3. Call `pane.site.prepare_measurement`, then `pane.site.publish`:

```json
{
  "version": 7,
  "site": {
    "goals": [
      {"name":"Trial started","type":"outbound","target":"app.example.com"},
      {"name":"Question sent","type":"form","page":"contact"}
    ],
    "campaigns": ["spring-fair"],
    "analytics": {"vane":{"origin":"https://stats.example.com","site":"3b7aaf9f-afe8-4fc0-a1da-9e7211f66eeb"}}
  }
}
```

`goals` replaces the whole list, so send the ones you keep. A part you leave out stays as
it is, and `{"vane":null}` ends the connection. Vane receives each goal under its name.
An outbound goal counts the click, not what happens on the other website. Read Pane's own
counts with `pane.results.analytics`.

`campaigns` adds `utm_campaign` names to those already there, so agents that write posts
and mail for the same company cannot drop each other's. Only a person removes one. Visits
by a name that is not published count together as `Unapproved campaign tag`.

#### An address on paper

People type an address from a letter, a card or a van by hand, and drop everything after a
`?`. So give each of them a short page of its own instead of a tagged link:

1. With `pane.site.prepare_pages`, add a page for each, such as `letter` and `card`, with its
   own form (`formId`) and `"search":{"noindex":true}`. An inquiry sent there then names that page.
   Add a form goal for each page if you want its rate.
2. Every new page also appears in the website's automatic menu, and `noindex` does not
   change that. Visitors who click it there would count as readers of the paper, so ask the
   owner to take it out, after the page is live: at `/app` open the front page, choose
   **Navigation and brand links**, and under **Main menu** keep one line for each page that
   belongs there, such as `Contact | page:contact`. Then **Approve & publish**. A page that is
   not in the menu still opens at its address.
3. Settle the website's final domain before anything is printed.
4. For the report, read `pane.results.outcomes` for the dates. It lists visits, inquiries
   and bookings by page. Nobody can count people who saw the paper and called instead.

Vane's script runs on every public page. So an agent can only name an address under the
website's own registered domain, such as `stats.example.com` for `www.example.com`. The
owner enters any other address, and Google Analytics, under **Site name and description**.
Goals on private pages also stay with the owner, and `pane.site.pages` does not show them.
Restoring an earlier version cannot bring back a Vane address that is no longer in use.

### What people do

- **Approve** at `/agents`. A publication shows a private preview, its changed pages and
  new prices, and what a preview cannot show: site name, form texts, link addresses and
  search results. While the forms are closed, or Pane does not know whether they work, it
  says so as it was when you asked. A yes does not depend on that line.
  A date shows the copy itself, and for a post a preview that only the owner can open.
  Approving carries the call out at once,
  and the agent repeats the same call to read the result: with the same
  `idempotency_key` for a change, or for a read, which takes none, with the
  `requestState` from that answer beside the arguments. There are 30 days to answer,
  or as long as the company's policy says, also after the agent's access token has
  ended. Where Pane's own owner rule holds the call, there are at most 30 days. **No**,
  **Stop**, unpairing, and a revoked token, agent or consent end a waiting request at
  once. After a request has expired, the agent checks that nothing happened and asks
  again with a new `idempotency_key`. An agent that lost its first answer reads
  `waiting` in `pane.site.status`, or for its post dates in `pane.posts.status`. It lists
  what the agent asked for, when, until when it waits, the approval address and the exact
  arguments to repeat. It shows only this agent's own requests for the same person.
  `current` is false once what it names has changed. A request to publish now ends with any
  change of the draft or the live site. A request for a **date** ends only when the same page,
  form, setting, post or entry changes. The yes is judged on the state at that moment.
  `dates` in `pane.site.status` lists what goes public by itself and when, what waits for a yes
  to its date and until when a yes works (`answerBy`), and each date that was dropped in the last two weeks,
  with the reason. A request that nobody answered in time is one of them. A date with a `problem` will
  not go public as the website is now: the owner took away the form the page shows, or changed the currency
  in which its prices were written. It is the same when the website around an agreed page changed, so that
  only the owner may publish it now: the page or the whole website was closed, its form got a part that the
  owner manages or stands on a closed page too, or its picture left the public galleries. Then `problem` says
  what changed and what the owner can do before that day. The date and its words stay as they were agreed, so
  do not prepare the page again: tell the owner. Pane judges this by the permissions the date was made with,
  and says it only to agents of the person whose agent planned it. The owner reads the
  same list under **Sites**, with a link to every request. A change that ends a date says so in
  its own answer, in `datesDropped`.
- **Several dates** can stand beside each other. After a request for a date the next draft starts
  from the live website again, whatever the answer was, so each date takes only its own pages along.
  A page whose date got a no or no answer goes public only when the agent sends it again.
  Where the site, a place, an offer or a payment has changed since the agent asked,
  nothing happens: the agent reads again and asks again.
  A request to publish changes or to change an event shows what differs, old beside new.
  After a **No** to a website version its changes are still in the draft, and the owner's
  own **Approve & publish** would publish them. Sites tells the owner so. The agent reads
  the draft with `pane.workspace.pages` and writes back what is live, or the owner uses
  **Throw this draft away** in Sites.
- **A notice for some days on every page**, such as closed over a holiday, needs no change to a page.
  The owner enters it as [holiday banner](PUBLISHING.md#show-a-notice-for-some-days) with a start and
  an end. It ends no date that an agent set. The owner publishes it with everything else in the draft, so a page
  the owner gave a day of its own goes public with it. No tool sets it, so the agent gives the owner the words and both times.
- **The same page on several days**, such as a note that goes up and comes down again, is one
  request. The agent prepares each version on top of the one before, then calls
  `pane.site.schedule` once: `version`, `revision` and `at` name the last day, `before` lists up to
  five earlier ones as `{revision, at}`. All days must change the same pages. Another page gets a
  date of its own, prepared after this request. After a series is refused because its days change
  different pages, the next draft starts from the live website again. Do the pages already have an
  agreed date? Preparing them with other words ends it. Say home, contact and prices change on
  15 March, and now home and contact need a note from 19 to 30 March: ask for one series of home and
  contact on the 15th, 19th and 30th, then for prices alone on the 15th. The request tells the owner
  which agreed date it ends or has ended. No day takes a page off the website, and none can come
  after the agent's key ends. The owner reads each day with what it changes
  against the day before, and one yes sets them all. When one day falls, all later ones fall with
  it, and each is listed with its day and the reason. In `dates` and in `pane.site.schedules` a
  later day has `follows`, the id of the day or request it depends on. Cancel that one to end the rest.
- **When nobody knows whether a mail left**, the agent reads `uncertain`, or that the outcome of
  the call is unknown. For an agent Pane never sends the same words to that inquiry again. Other
  words go out only after a yes to that very mail, which shows the earlier one, and never on a
  lasting yes or a rule that allows mail. The same address may have sent several inquiries, for
  example because somebody pressed send twice. Then this counts for each of them, and the same
  words wait there too. Somebody asks the person or looks in the mail service first. Then they
  send the answer under **Inquiries**, or set the status there to **Replied**, on any of these
  inquiries. **Closed** settles nothing, because it does not say whether the answer arrived. After that, or once the person has written again, other answers and answers to the
  other inquiries go out as before. The same holds for an answer that surely
  did not leave where Pane could not write that down: `unrecorded` says so.
  [A message to the people of an event](PLACES.md#write-to-the-people-on-a-list) follows the same rule for
  whoever has the same address. Everybody else on it still gets theirs.
- **A page for later** is in the draft like every other change, so it goes out with the
  next publication. The agent takes a page that was never on the website out again with
  `leaveOut` in `pane.site.prepare_pages`, or gives it its own time first.
- **Pause or Stop** in the Business, or pause at `/agents`. Pause refuses every call
  until it is lifted. A schedule whose time comes during a pause does not publish
  and must be set again. **Stop agents** under
  **Sites → Agent publishing** also stops them, cancels their schedules and ends
  their waiting requests.
- **Withdraw** one agent in the Business or at `/agents`. Its access and schedules
  end. The website stays as it is.
- Choose consent and legal wording, connect or change the domain, manage people and
  roles, remove or rename pages, and erase personal data. No tool does these.

**Sites → Agent publishing** lists the access each agent holds as “through your
Business”. Revoking it there, or taking away the person's role, also ends it. Connect
the agent again in the Business to restore it. An agent whose permissions change gets new
access: it prepares its page draft again, and the owner can
[transfer its private posts](#transfer-one-private-draft).

### Move a website through the Business

Ask the owner for the files, [from WordPress](MOVE-IN.md#what-to-ask-the-owner-for) or [from Squarespace](MOVE-FROM-SQUARESPACE.md#ask-the-owner-once), then:

1. Call `pane.imports.plan` with `source`
   `{"format":"wordpress-export-v1","xml":"…","redirects":"…","filesAt":"https://old.example.com"}`.
   An export can have 8 MB. Above about 7 MB, or above 1.8 MB when a person must approve
   the import, send `packed` instead: base64 of the gzip of the same JSON text. `summary` counts what comes and what stays behind.
   `kind`, such as `redirect` or `page`, also lists each item of that kind.
2. Compare the counts with the old website, and tell the owner what stays behind and why.
3. Call `pane.imports.apply` with the same source and the `fingerprint`. This makes a
   private draft and stores past inquiries, closed. Nobody is written to. If nobody has answered in the old
   tool since some date, `openSince` in both calls brings the inquiries since then in as
   [Needs reply](MOVE-IN.md#people-who-still-wait). Ask the owner for the date.
4. The owner looks at the draft, publishes it in Pane under **Sites** and moves the
   domain. No tool publishes an imported site. Then open the old addresses and check
   where they lead.

The answer `imports_closed` means that the owner turned **Records coming in** off at `/agents`.
Nothing was imported. Ask the owner to turn it on again there. A Pane without a Business has no such switch.

Past answers from HubSpot forms or another form service come through the same two
tools, whatever the old website was: [Bring past form answers](MOVE-IN.md#bring-past-form-answers).

After the owner has looked, `pane.imports.files` lists the old pictures and PDFs and `pane.imports.place_files`
puts copies in their places. Before that, `pane.imports.undo` takes the import back while it is unpublished. Read
`pane.imports.plan` with `job` to see its report again. Later, find a past inquiry with
`find` on `pane.inquiries.list`. Its `imported` field names the old website or service, and the `page` when the old export told it.

## Discover calls before requesting access

By default, only the owner publishes. An owner can delegate public page updates or posts
to a named agent and decide who reviews publication. The agent uses a separate token.

From the unpacked bundle, use Node 22.20.0. These commands work offline,
without a credential, running Worker or installed dependencies.

```sh
node scripts/pane.mjs --help
node scripts/pane.mjs --surface
node --input-type=module -e '
  import surface from "./docs/agent-surface.json" with {type:"json"}
  for (const t of surface.tools)
    console.log(t.grant, t.scope, t.command, t.usage, t.method, t.path, t.review, t.effect)'
```

Use `transport.argv`, append the tool's **command** and its flags, then
`--origin URL --token-file FILE`. The dotted `name` identifies an inventory
entry. Only the short command runs. The same command can have different
inputs and results depending on the file. The owner supplies a private file
outside the bundle, owned by the caller with mode 0600. Never pass the value
on the command line. Keep `nativeOnly` commands with the signed-in person.

| Manager's job | Ask the owner for | First call |
| --- | --- | --- |
| [Create the first website](#create-the-first-website) | Page writer and a `site:publish` grant with links, search and rollback, plus a separate `inquiries:read` token | `status`, then `pages` |
| [Take back page copy](#publish-and-check-the-exact-version) | The same `site:publish` grant with rollback | `rollback`, or `pages --revision` after a post |
| [Compare two windows](#compare-campaigns-for-one-published-goal) | Reporting access and `analytics:read` | `analytics --view goals` |
| Compare accepted inquiries and bookings | Reporting access and `reports:read` | `outcomes --bookings current` |
| Inspect private receipts | Inbox assignment and `inquiries:read` | `inquiries --limit 10` |
| Change receipt status | Inbox assignment and separate `inquiries:triage` permission | Review a current ID and version before `triage` |
| [Answer inquiries](#answer-an-inquiry) | Inbox assignment and separate `inquiries:reply` permission, with `inquiries:read` | `inquiries`, then `reply` |
| [Carry inquiries into a CRM](#carry-inquiries-into-a-crm) | Inbox assignment, `inquiries:read` and `inquiries:triage`, plus the CRM's own access | `inquiries --limit 50` |
| [See and repair delivery to the sales tool](#check-delivery-to-the-sales-tool) | Inbox assignment and separate `inquiries:send` permission, with `inquiries:read` | `inquiries`, then `send-again` |
| [Carry stops between the company's tools](#people-who-said-stop) | Inbox assignment, `stops:read` and separate `stops:write` permission | `stops`, then `stops-take` |
| Save a whole site without publication rights | Page writer and `draft:write` integration | Obtain the current full site and base from its editor before `prepare` |
| [Continue a predecessor’s draft](#transfer-one-private-draft) | Explicit owner transfer to an active grant for the same blog | `status`, then `posts` with the successor file |
| [Write and schedule a post](#write-and-schedule-a-post) | One live blog, `posts:write` and optional `posts:schedule` | `status`, then `posts` |
| [Review a copy change](#publish-and-check-the-exact-version) | Page writer and a `site:publish` grant with **Review every revision here** | `status`, then `pages` |

For example, find Parts guide in the published directory, compare Spring
Fair using the same returned goal ID and revision in both periods, and
agree on the copy change with the owner. Keep the analytics file separate.
Switch to the reviewed publisher file and confirm `publishing.policy` is
`review` before proceeding. Stop if it is `autonomous` and review is required.
Check `publishing.scopes` and `publishing.commands` against the proposed work.
A page publisher needs the base grant plus any extra scope and, for post or item
dates, a matching target grant. An integration's `status:read` gives only role
and IDs. No report, draft or inbox permission implies publication rights.

Use the [owner controls](#give-an-agent-publishing-access) for publication
and [inbox and reporting](#handle-inquiries-and-measure-the-next-change).
For other integration scopes see **Private credentials and scoped integrations** below.
Never try another person's session after a refusal.

### Check the inventory against a bundle

Pane uses the static `rer-agent-surface/1` vocabulary for its helper and
HTTP API. The five required capability labels are qualified by `limits`.
Stop agents covers bearer calls. Versions and fingerprints protect specific
operations. Never assume a general retry guarantee. Reads can leave audit
metadata. Classes describe possible effects, including commitment when
prices are present. The Worker enforces the current grant and review policy.
The journey contains examples with illustrative files, IDs and dates. Do
not run it as a batch. The inventory of token commands lives in `docs/agent-surface.json`.
The root `agent-surface.json` declares the separate tools a
[connected Business](#connect-pane-to-your-business) uses at `/mcp`. Token files do
not work there. Use `node scripts/pane.mjs --surface` to
read the JSON. The product tests validate it against the pinned schema,
contract and helper without starting a Worker.

The inventory has 37 entries across 28 token commands: 15 for page
publishers, 13 for integrations and nine for post grants. Seven other commands still require a native session.

Build repaired 0.1.19 (`5470cad8c21b99bf3922996e80c3ec86c37ed267`) and
0.1.20 separately with the pinned frozen install and `pnpm build`. From
0.1.20 run `node tests/agent-surface.mjs /path/to/built-0.1.19`. From this version
pass a built 0.1.26, 0.1.25, 0.1.24 or 0.1.19. This checks
the pinned static validator, help and actual CLI requests against a local Worker.
It compares both inventories and checks that existing grants cannot write posts.
It uses synthetic data and one disposable installation through both switches.
The manager runs with only this guide, the inventory and helper.
The local journey compares one visit in each week,
with one conversion then zero. A denied change stays private through return.
On rollback discard the cached inventory and use the old helper and guide.
On return rediscover the inventory and check current decisions before writing.
See the [switch checklist](../CHANGELOG.md).

## Give an agent publishing access

1. Sign in as the owner and open **Sites → Agent publishing**. Choose a name
   and a person with page editing access (owner, admin or assigned editor).
   A dev or review session cannot issue or decide a grant. That person's own
   workspace permissions stay the same.
2. Choose **Review every revision here** to preview, approve or deny each
   request, or **Publish without review** for autonomous changes including
   prices and offers. **Allow rollback** (`site:rollback`) separately permits restoration under
   the same policy. Choose 1–30 days (default 7) or explicitly **Until revoked**.
3. Choose **Grant and download token**. Store the downloaded file outside the
   checkout, owned by the helper's user with mode 0600. Give the agent access
   to that file through your private credential store. Pane stores a hash and
   cannot show the credential again. Reload to see the grant. Revoke and
   reissue to replace a lost file or change any permission, policy or deadline.

The default publishing grant covers the site name, description, page titles,
plain text, hours and prices. It excludes messages, reports, roles, tokens,
imports, assistance, activity and owner controls. Protect unrelated drafts,
restricted pages and private data. Choose optional permissions below only
when the company wants the agent to perform that work.

## Create the first website

Ask the owner for two files before starting. The first is a publishing grant
with **Edit page links and search settings** and **Allow rollback** checked,
under the policy the company chooses. The second is an inbox token with
`inquiries:read`. Ask for `reports:read` too if you will compare campaigns.
`pane_agent` below is the function in the next section and `pane_inbox` is the
same function with the inbox file.

1. Run `status` and `pages`. If `site` is null, nothing has been written yet.
   If `pages` also returns `setup`, its pages are a private draft from the company's
   details, which nobody published. Your first `prepare` replaces all of them, so
   take over what is true and go to step 2. Language, currency and time zone stay.
   If it holds pages and no `setup`, the installer already published a first
   version. Edit those pages instead and go to step 3. To see the website before
   anybody else does, [set Pane up with `"draft": true`](../README.md#set-it-up-for-a-business).
2. Write `site.json` in the shape of the [example site](../fixtures/static-site.json),
   using only facts the business gave you. Leave out what you were not told and
   ask. **Send every page the site needs now.** Later edits can change these
   pages. Adding one needs [`site:pages`](#maintain-a-live-site), and only a
   person can remove or rename one in the workspace.
   `business` on a page holds its opening hours, prices and contact facts: seven
   `hours` from Sunday, each like `09:00-17:00` or empty for closed, `prices` with
   `label` and `cents`, and `phone`, `street`, `city`, `region`, `postal` and
   `country`, each a text that may be empty. Send all of them together. Outside North
   America write a ten-digit `phone` that does not begin with 0 or 1 as `+` and its
   country code, because without them it is dialled as a US number. A refusal
   names the page, the part and the rule. `pages` returns the `currency` prices are
   shown in. If it is not the company's, ask the owner to choose it in the page
   editor under **Language and formats** and publish before you write prices.
   `timeZone` is null until somebody names the company's time zone. Then send it once
   beside the pages, such as `"timeZone":"Europe/Berlin"`. Until it is published Pane
   shows every time in New York time. Later only a person changes it.
   Use the slug `home` for `/site`. The slug `contact` carries a working form
   for name, email and message without the forms permission. Give other pages a
   way there, for example
   `"links":[{"label":"Ask about a repair","url":"/site/contact"}]`.
   Pane adds a [sentence beside its send button](#maintain-a-live-site) that
   asks for an answer by email.
3. Run `prepare` with the version from `pages`, then look at the draft as below.
4. Run `publish`, wait for the owner if the policy is `review`, then run
   `verify` and open `/site` signed out. Follow [the exact steps](#publish-and-check-the-exact-version).
   `formStatus` in the same answers says whether visitors can send a message. If it is `closed`, tell the owner its `reason`, `next` and `who`.
5. Read the first inquiry with `pane_inbox inquiries`. It appears after the
   next minute tick. [`cameFrom`](#handle-inquiries-and-measure-the-next-change)
   names the page and campaign. A campaign has a name there only after it is
   published, which an agent can [draft](#choose-what-the-website-counts) and the
   owner can do under **Analytics campaign labels** in the home page editor.
   Before that, tagged links still show
   their page and a known source such as Facebook.
6. Improve one page with `pages`, `prepare`, `preview` and `publish`. To undo
   it, run `rollback` with the previous live ID from `history` in `status`.

### See the draft before it is public

```sh
pane_agent preview --revision DRAFT_ID
npx playwright screenshot --full-page --viewport-size=390,844 PAGE_URL phone.png
npx playwright screenshot --full-page --viewport-size=1280,900 PAGE_URL desktop.png
```

`preview` (`GET /api/pane/preview?revision=DRAFT_ID`) returns one `url` per page
for the `id` from your latest `prepare`. Open each in any browser at 390 and
1280 pixels wide and read every page. The addresses need no token or sign-in,
so keep them private. They last until `expiresAt`, 15 minutes. A newer draft
by anyone, Stop, revocation or lost page access ends them sooner. Run
`preview` again for new ones. To show the draft to the owner, send them
`forOwner.url`: it asks for their sign-in to Pane and does not run out. Tell them
too that Pane can ask for their own yes on a page of its own once you publish. A
yes in your conversation does not replace it. Links between the draft’s own pages stay in the
draft, where forms are disabled and nothing counts as a visit. A link to
anything else, such as a post or a file, opens the live site: a form there
sends a real inquiry and the visit counts. If you have no browser, say so and
ask the owner to check **Preview exact revision** at both widths. Never ask
for a person's session.

## Publish and check the exact version

Run `node scripts/pane.mjs --help` for the command list. Supply the installation
origin (HTTPS or local loopback) and your private file with every call. The
values below are examples. Replace each version and ID with the corresponding
response from this installation.

```sh
pane_agent() {
  node scripts/pane.mjs "$@" --origin http://127.0.0.1:8787 --token-file /private/path/pane-publisher
}
pane_agent status
pane_agent pages
pane_agent prepare --version 17 --input /private/path/edit.json
pane_agent preview --revision DRAFT_ID
pane_agent publish --version 18 --revision DRAFT_ID
pane_agent status
pane_agent verify --revision DRAFT_ID
```

- `status` shows `publishing.policy`, `rollback`, `expiresAt` (milliseconds or
  null), current `draft` and `live` IDs, the current `version` and recent requests
  for this grant. A version covers both the draft and live selection.
- `pages` returns the editable `site` and its version. On an existing site,
  `edit.json` can contain just
  `{"pages":[{"slug":"home","title":"Open late on Fridays"}]}`. Omitted pages
  and fields are preserved. Start an empty site with the complete
  [example site](../fixtures/static-site.json). Resolve an unrelated open
  private draft with the owner before proceeding. Private and published posts
  do not block page work. Each preparation carries them along unchanged.
- Use the version read with the copy. `prepare` returns a new immutable `id`
  and a new `version`. Supply both to `publish`. An agent can publish only its
  own current preparation. A newer save, live change or Stop invalidates it.
- **Exit 2** means HTTP 202 and `state: "pending"`. Keep the `request` ID.
  In **Sites → Agent publishing**, the owner follows **Preview exact revision**
  and chooses **Approve and publish**, **Approve and restore** or **Deny**.
  Approval makes exactly that revision live once. Denial leaves the site
  unchanged. Check `requests` in `status` for the decision. A denied request
  cannot be reused. Discuss any changes before preparing another draft.
- **Exit 0** on publication or rollback means `state: "live"`. Run `verify`
  after either autonomous publication or owner approval. It compares the
  exact revision with the live selection and, where configured, the durable
  snapshot used by `/site`. Also open `/site` signed out and check the
  changed pages. Verification returns no draft, visitor data or proof secrets.
- `formStatus` in `status`, `publish`, `verify`, `rollback` and `inquiries` gives a
  `state`, the slugs of live `pages` with a form, a `reason`, the `next` step and `who`
  can take it. `closed` means the spam check is not set up and every form refuses
  every message. `open` means a visitor's message came in during the last 30
  days. `unknown` means nothing shows that yet, so ask a person to send one message
  from the live page. The spam check may ask them to tick a box. `none` means no public page has a form.
- `visitCounting` in `status` names the `vane` address and site ID that count the
  live website. `not_connected` comes with the `next` step and `who` can take it. Do it
  before the first newsletter or post goes out, since Vane never counts earlier visits.
- **Exit 1** means an error. A refused `prepare` names the rule or the fields
  this grant cannot change. For 409, read status again, compare the latest
  pages, then prepare afresh. Never substitute a newer version into an old
  publication. For 401 or 403 ask the owner to check Stop, expiry, revocation
  and current page permissions. After an uncertain response verify before
  resubmitting. A persistent snapshot mismatch needs owner recovery below.

For authorized reversal, look up a previously live ID in `history` (50 distinct approved revisions per page,
newest first), read the current version and run
`pane_agent rollback --version 19 --revision PREVIOUS_ID`. Follow the same
review and verification steps with `PREVIOUS_ID`. A revoked or never-live
revision cannot be restored. For a change outside the grant, such as
reinstating an older consent prompt, ask the owner to review the entire
snapshot in **Sites**. Restore leaves newer drafts and inquiries intact.

A restore replaces the whole site, so it is refused when a post was published
or a page added since. Take back only the page copy instead:

```sh
pane_agent pages --revision PREVIOUS_ID
pane_agent prepare --version 19 --input /private/path/earlier.json
```

`pages --revision` needs the rollback permission. It returns the current
`version` and the permitted copy of a revision that was live before, for pages
that are public now. `leftOut` says how many pages of that version are missing and
why, such as hidden then or in the trash now, without their names. Save its `site`,
or only the pages to take back, as the input. A `business` or `search` of null
removes facts added since. Continue with preview, publication and `verify` under
the same policy. Newer posts and pages stay live.

## Write and schedule a post

**Owner setup.** Publish the site and blog first. Under **Sites → Agent
publishing → Delegate posts**, choose the responsible author, one published
blog, duration and policy. An owner, admin or active member with the author
role qualifies. Check scheduled publication only if wanted. Download once
and store the file privately as above. The equivalent native owner call is
`POST /api/pane/publishers/create` with values from `GET /api/pane/publishers`
(`postWriters`, `blogs`, `generation`).

```json
{"name":"Garden desk","operatorId":"WRITER_ID","generation":1,"postBlog":"news","policy":"review","days":"until-revoked","schedule":true}
```

Use `autonomous` only for dates the company wants executed without a human
decision. Omit `schedule` for writing alone. Omitting `postBlog` selects the
separate **page** grant. Never combine their options. A replacement grant starts
without its predecessor’s posts, even for the same responsible person.
Only the native owner can [transfer one draft](#transfer-one-private-draft). Existing publishers, including
those with `date:post:*`, gain no writing rights.

**Manager example.** Use this site's origin and the post file. Check
`publishing.policy`, `expiresAt`, `commands` and `scopes` for `posts:write`
and `blog:news`. For a date also require `posts:schedule`. Stop on a mismatch.
The examples assume a blog with ID `news` and public prefix `notes`.

```sh
garden_post() {
  node scripts/pane.mjs "$@" --origin http://127.0.0.1:8787 --token-file /private/path/garden
}
garden_post status
garden_post posts
garden_post post-save --input create.json
garden_post post-save --input edit-post.json
garden_post post-submit --input submit.json
```

Prepare each file only after reading the preceding result. Start with
`base`, numeric `version` and `blog.id` from `posts` (`GET /api/pane/posts`).
Use the returned post `id` and **new** base and version for each next write.
Here are the three files in order.

```json
{"base":"BASE","version":18,"blog":"news","idempotency":"garden-create-1","byline":"Garden desk","authorSlug":"garden-desk","tags":["Winter"],"content":{"slug":"garden-notes","title":"Garden notes","body":"Our planting window opens soon."}}
```
```json
{"base":"CREATED_BASE","version":19,"blog":"news","id":"POST_ID","idempotency":"garden-edit-1","content":{"slug":"garden-notes","title":"Garden notes","body":"Plant winter bulbs before the first frost."}}
```
```json
{"base":"EDITED_BASE","version":20,"blog":"news","id":"POST_ID","idempotency":"garden-submit-1"}
```

`POST /api/pane/posts/save` takes complete plain text content. Optional
excerpt, categories, tags and byline carry over on edit. Supply an explicit
public byline before submission. The public author slug stays fixed. Pane
assigns private authorship. Media, settings, code and assistance stay outside
this grant. `POST /api/pane/posts/submit` returns `state: "review"` and sends
nothing. Without scheduling, stop here. Only the owner can publish immediately.

**Schedule and verify.** Inspect the submitted text. Use exactly the target,
version, revision and hash from `date-copy`, with a future UTC instant inside
the grant. The [date calls](#date-one-submitted-post-or-collection-item)
below use the same paths and timing rules.

```sh
garden_post date-copy --target post:POST_ID
garden_post date --target post:POST_ID --version 21 --revision SOURCE --hash HASH --at 2032-12-01T12:00:00Z
garden_post dates --id DATE_ID
garden_post verify --revision RESULT_REVISION
```

Review returns exit 2. The native owner inspects the exact copy and time
in Agent publishing and approves or denies the date. Autonomous dates
start scheduled. Neither outcome means live. After the minute tick, look for
`published` and pass **resultRevision** to `verify`. Check its target and
read the returned path signed out, here `/site/notes/garden-notes`. Compare
title, byline and body. A later publication can supersede that exact revision.

**Recovery.** Use a new `idempotency` value (1–100 letters, digits, underscores
or hyphens) per save and submission. After a lost response, repeat the same
file unchanged with the same grant to recover the receipt. It describes the
original write. Refresh `posts` before continuing. Changed input with the
same key or a stale base or version conflicts. Compare fresh copy on 409.
After a lost date response inspect `dates --target post:POST_ID` first.
An identical open request returns the same ID. Withdraw with
`garden_post cancel-date --id DATE_ID`. An open date falls when its own post changes. Other saves leave it alone.
Stop suspends bearer calls and cancels plans. Resume leaves them closed.
For a cancelled source, save and submit afresh before requesting a new date.
Revocation and loss of the author role retire the grant. Native edits can
take a post out of this file's view. Do not recreate missing work blindly.

### Transfer one private draft

Suppose the Garden desk writer leaves after saving Garden notes. The owner
can revoke that grant immediately. Keep the old file out of the successor’s
hands. In **Sites → Agent publishing → Transfer a private draft**, inspect the
post, revision, blog and outgoing grant ID. Choose a different active writer
for that blog, confirm its policy and select **Transfer this draft**. A page
grant, integration or post token cannot make the decision. The owner needs
to do this once per draft. Routine saves need no owner action.

For the equivalent native owner request, read `GET /api/pane/publishers`.
Find the exact row in `transfers`, verify its title and ID against Posts,
and match a `successors` ID to `grants`. Send that ID as `to`, the top-level
`generation` and the row’s exact fields below as same-origin JSON to
`POST /api/pane/publishers/transfer` in the signed-in workspace.

```json
{"generation":1,"version":19,"base":"DRAFT_REVISION","blog":"news","id":"POST_ID","hash":"COPY_HASH","from":"OLD_GRANT_ID","to":"NEW_GRANT_ID","idempotency":"garden-handoff-1"}
```

Keep the site open with matching published blog settings. The last grant
receipt must still match the working draft. Native changes, deleted posts,
submitted reviews, live posts and active post dates are excluded. An open
agent review, schedule or date anywhere blocks transfer because changing
the draft would invalidate that decision. Let it finish or resolve it
separately. Stop suspends transfer. Resume requires fresh controls.

The receipt gives the same post ID, both grants, blog, new base and version
and draft state. After a lost response repeat the identical owner request.
This returns the original receipt even after further edits. On conflict,
check Activity for `post.transfer` and reread controls before deciding again.
A retired grant stays retired. An active predecessor keeps its other posts.
Earlier revisions stay private. No approval or date follows the draft.

Point `garden_post` above at the **successor’s** private file. Run
`garden_post status` and `garden_post posts`. Check policy, blog and post ID.
Compare the returned text and latest base with the expected handoff before
editing. For example, if the current version is 20, save this as `continue.json`.

```json
{"base":"CURRENT_BASE","version":20,"blog":"news","id":"POST_ID","idempotency":"garden-continue-1","content":{"slug":"garden-notes","title":"Garden notes","body":"Plant bulbs before the first frost."}}
```

Run `garden_post post-save --input continue.json`, then `garden_post posts`
to verify the change. Use the new base and version for `post-submit` as
above. Only a grant with `posts:schedule` can request a fresh date under
its own policy. Stop on missing work, withdrawal or lost authority.

### Reverse and return with the same installation

For a content reversal the owner reviews and restores an eligible previous
live revision in Sites. This restores the whole snapshot. Withdrawal takes
the site offline. A post grant cannot restore it, approve dates or issue access.

For 0.1.46 follow the [switch checklist](../CHANGELOG.md). Copy unsaved words privately,
pause edits, drain work and verify a fresh backup before either switch. Keep migration
`0074` and the same current stores. Switch the Worker and its assets together and reload
every editor tab. Tabs left open on 0.1.45 can still lose saved work. Before publishing,
look for duplicate sections and compare pages edited by two people with **History**.
The update cannot repair a draft already saved incorrectly.

Returning to the signed 0.1.45 Worker and assets brings both faults back. Never restore
or replay work for this switch. On 0.1.45 choose **Linked component** or **Detach copy**
only when you intend to keep the change. Undo can leave the section in place or add a
second copy. After **Save merged draft**, use **Undo** at most once. Another Undo can
replace a colleague's newer words with older ones even when the bar says **Draft saved**.

**Earlier 0.1.45 switch.** Use the [switch checklist](../CHANGELOG.md). It has no migration. Every editor copies
unsaved words somewhere private first. Pause work and drain edits before switching in either
direction, serve the Worker with its own assets on the same current stores, keep `0074`, and
reload every editor tab. An old tab can still lose saved draft work until it is reloaded.

For a return use the whole signed 0.1.44 release after the same pause, drain and backup.
Never restore, import or replay work. **That version can lose saved draft work again** while
the bar says **Draft saved**. In **Start your site** never choose **Save merged draft**. Choose
**Download my copy**, then **Use latest draft**. Put back only the words you meant to change,
wait for **Draft saved. Not published.**, reload and check both pages. In the page editor,
reload after each save that changes an address, a redirect, a linked section or a deletion.
Check that the right page is open afterwards. The old address can belong to another page now.

**Earlier 0.1.44 switch.** Use the [switch checklist](../CHANGELOG.md). It has no migration. Every editor copies
unsaved words somewhere private first. Pause work and drain edits before switching in either
direction, serve the Worker with its own assets on the same current stores, keep `0074`, and
reload every editor tab. An old tab still merges the old way until it is reloaded.

For a return use the whole signed 0.1.43 release after the same pause, drain and backup.
Never restore, import or replay work. **That version brings the overwrite back.** There, never
choose **Save merged draft**. It puts this tab's older titles, addresses, menus and settings
over what someone else saved. Choose **Download my copy**, then **Use latest draft**. Put back
only the words you meant to change, and reopen both tabs.

**Earlier 0.1.43 switch.** Use the [switch checklist](../CHANGELOG.md). It has no migration. Every editor copies
unsaved words somewhere private first. Pause work and drain edits before switching in either
direction, serve the Worker with its own assets on the same current stores, keep `0074`, and
reload every editor tab. If the editor says **Save not confirmed**, read the
[draft and compare](PUBLISHING.md#if-a-save-is-refused-or-not-confirmed) before saving again.

For a return use the whole signed 0.1.42 release after the same pause, drain and backup.
Never rewind, import or replay work. That version brings the misleading signs back. The page
bar can say the draft was saved after a later save was refused. A lost reply reads as not
saved, and the next try blames another editor. Trust the line beside the fields, keep the
tab open and compare the latest draft before leaving.

**Earlier 0.1.42 switch.** Use the [switch checklist](../CHANGELOG.md). Copy any unsaved words
somewhere private, pause work and drain edits before switching in either direction.
Use the matching Worker and assets together. Keep both current stores, approvals and
`0074`. Reload every editor tab. Compare the saved words and the public site separately.
After **Undo**, wait for **Draft saved. Not published.** before closing the page.
If a save fails, keep the tab open. Compare any newer draft before saving a merge.

For a post or item, compare the pictures and details in [History](PUBLISHING.md).
To keep a correction, open the current draft and copy only the words you want.
A whole restore also replaces details outside the preview. Read the result as a
draft before publishing. A 409 saves nothing. Read the current draft before deciding
again. Never resend the stale form.

For a return use the whole signed 0.1.41 release on the same stores after the same
pause, drain and backup. Never rewind, import or replay work. That version can lose
**Undo** during a save. Wait for each save before undoing or leaving and reopen to
check. Its restore preview omits pictures and post details. Avoid whole restores
there. Keep new connections on hold until 0.1.42 is back. Never use the older inline
Claude Code command or follow its instruction to remove a connection by name alone.

**Earlier 0.1.41 switch.** It has no migration. Pause and drain before each switch, serve
the Worker with its own assets, and reload every open editor tab after it. When a colleague saves first, an editor
compares the post or item in the browser, as [Publishing](PUBLISHING.md) describes under Recover a post or collection
item after a newer save. Open the current text first: restoring a whole version can take out the correction. HTTP
clients still get 409 JSON: read the current draft, then decide. If you go back to 0.1.40, keep the same stores and
`0074` and use [Go back](../OPERATIONS.md#go-back) for no new migrations. A refused post or item restore there shows raw 409 text, so
open the current post or item, then its trash or History, and choose again. Never resend the form, run imports or replay
event mail for the return.

**Earlier 0.1.40 switch.** It has no migration. Pause and drain before each switch, serve
the Worker with its own assets, and reload every open editor tab after it. When a colleague saves first, an editor
[reviews the restore again](PUBLISHING.md#restore-one-deleted-draft-page) in the browser. HTTP clients still get 409 JSON:
read the current draft, then decide. If you go back to 0.1.39, keep the same stores and `0074` and use
[Go back](../OPERATIONS.md#go-back) for no new migrations. A refused page restore there shows raw 409 text, so open Page
trash or History again and choose again. Do not run imports or replay event mail for the return.

**Earlier 0.1.39 switch.** It has no migration. Pause and drain before each switch, serve
the Worker with its own assets, and reload every open editor tab after it. If you go back to 0.1.38, keep the same stores
and `0074` and use [Go back](../OPERATIONS.md#go-back) for no new migrations. Its review can miss a second menu link with
the same name, so [check both destinations](PUBLISHING.md#restore-one-deleted-draft-page) by hand.
Do not run imports or replay event mail for the return.

**Earlier 0.1.38 switch.** It has no migration. Pause and drain before each switch, and
reload every open editor tab after it. To bring back a deleted draft page, see
[Restore one deleted draft page](PUBLISHING.md#restore-one-deleted-draft-page). If you go back to 0.1.37, use
[Go back](../OPERATIONS.md#go-back) for no new migrations. While it serves, a page whose address is in use cannot be restored.

**Earlier 0.1.37 switch.** Apply `0074_erased_before.sql` once before serving.
Check planned dates, uncertain replies and [erased people in old exports](MOVE-IN.md#people-who-were-erased).
If you go back to 0.1.36, keep 0074 applied and recorded and use the 0.1.37 checkout for both archive export
and restore. While the old Worker serves, do not import old inquiries or approve such imports. Check planned
pages yourself and keep event mail away from anyone whose inquiry reply is uncertain.

**Earlier 0.1.36 switch.** It applies `0070_plan_forms.sql`, `0071_unanswered_dates.sql`,
`0072_series.sql` and `0073_stopped_requests.sql` once, in this order, before its Worker serves. Pause and drain before each
switch, and wait until no request at `/agents` still reads **Approved. The action is running**. Keep both stores, the
full ledger, audit, receipts and access controls.

After the update compare `dates` in `pane.site.status` with what the owner expects. Until 0.1.35 a new plan took the
pages of an earlier one along, and the update leaves such a plan as it is. Prepare a page with the wrong day again and
ask for its date again. Then have the owner look under **Inquiries** for answers marked as unknown.

Before an undo to 0.1.35, and while 0.1.36 still serves, decide what waits at `/agents`. While 0.1.35 serves, plan no
second page, because that takes the first one's day away, and send no answer twice when a call ends in an error: the
mail may have left. 0.1.35 publishes the agreed days of a series and shows only the next one. Go back as
[Go back](../OPERATIONS.md#go-back) says for new migrations, and leave 0070 to 0073 recorded.

**Earlier 0.1.35 switch.** It has no migration. From 0.1.30 to 0.1.34 a lasting yes that the owner took back could return, when an earlier yes to the same kind
finished after it. The update stops that and does not undo it: a lasting yes that already returned still
stands. So have the owner open `/agents` once 0.1.35 serves and take back, under
**Goes out without asking you**, every kind they do not want. Only then may they loosen a rule they set to
**Ask first** for this reason. [What decides the next mail](#take-back-a-lasting-yes) names the rules to read.
Where a request reads that the action may have taken effect, do not send it again. Look first whether it went out.

The fault is back after an undo to 0.1.34. So let approved actions finish first, and have the owner choose only
**Yes to this one only** while 0.1.34 serves. Go back as [Go back](../OPERATIONS.md#go-back) says for no new migrations,
and look at **Goes out without asking you** after each switch.

**Earlier 0.1.34 switch.** It applies `0069_stops.sql` once, before its Worker serves. Decide what waits at `/agents`
before each switch, above all on the way back. A yes afterwards can answer
`approval_evidence_changed`: nothing was done, and the agent asks again. After the update ask the owner for
new access, because no key and no agent gains any by the update, and bring in the
[stops](#people-who-said-stop) your other tools have before Pane writes to anybody. Planned dates stay.

Before an undo to 0.1.33, and while 0.1.34 still serves, finish the letters to people on events.
0.1.33 keeps the stops stored and does not read them. While it serves, write to nobody who
waits, was offered a place or lost one, and look at your own list of stops before you answer an inquiry. An
erasure made there leaves the address among the stops, so repeat it once 0.1.34 serves again. Then go back as
[Go back](../OPERATIONS.md#go-back) says for new migrations, and leave 0069 recorded.

**Earlier 0.1.33 switch.** It applies `0066_own_agent_keys.sql`, `0067_business_open.sql` and
`0068_keep_planned_dates.sql` once, in this order, before its Worker serves. Where a Business is
connected, an owner who came in with the setup link or `rer signin` signs in once more before a
yes: by a mailed link, a password, the company sign-in or **Open** in the Business. Planned dates stay.

Before an undo to 0.1.32, and while 0.1.33 still serves, stop every key at `/agents/keys`,
because 0.1.32 does not know them, and read the planned publications of the whole website.
0.1.32 publishes such a plan only when nothing else changed since it was made, and otherwise refuses it at its time.
Publish it now, or cancel it and plan it again after the switch. Dates of single
posts and items go on. Then go back as [Go back](../OPERATIONS.md#go-back) says for new
migrations, and leave 0066 to 0068 recorded.

**Earlier 0.1.32 switch.** It applies `0065_form_notices.sql` once, before its Worker serves.
After the update read under **Inquiries → Email when a form arrives** who is emailed: the choice from before stands there.

Before an undo to 0.1.31, and while 0.1.32 still serves, let the mail on its way finish and
change every form question of the type `message` to `text`, and publish that: 0.1.31 does not
know the type and saves no change of the website while it is there. It does not read the lists
of people either, and emails the owner or nobody, as it did before the update. A website
moved in with 0.1.32 shows no imported pictures there, and its PDF links lead to the old
service again. All of it stays stored and shows again on the return. Then go back as
[Go back](../OPERATIONS.md#go-back) says for new migrations, and leave 0065 recorded.

**Earlier 0.1.31 switch.** It has no migration. After the update look first at the planned
dates of pages, posts and items that were closed or put in the
trash, at the live menu, and signed out at each closed page.

Before an undo to 0.1.30, and while 0.1.31 still serves, cancel the planned date of every
page, post and item that was closed or put in the trash: 0.1.30 does not hold these dates
back. Restore what is in the trash, cancel its date and put it there again. Then bring 0.1.30 back as [Go back](../OPERATIONS.md#go-back) says.

**Earlier 0.1.30 switch.** It applies `0063_agent_door_standing_approvals.sql` and
`0064_inquiry_notice.sql` once, in this order, before its Worker serves. Read which
`external` rules the company's policy has. Where none lets customer mail go, the first mail
of each kind waits for the owner.

Before an undo to 0.1.29, take a photo question off every form and publish that: 0.1.29 does
not know it and saves no change of the website while it is there. Publish or replace a
private first draft from setup, because 0.1.29 lets no agent change it. Then go back as
[Go back](../OPERATIONS.md#go-back) says for new migrations, and leave 0063 and 0064 recorded.
0.1.29 knows no lasting yes: the company's policy alone decides each mail, and a `*` rule
that allows everything lets customer mail go without asking. So first give the policy an
`external` rule that says what the owner wants.

**Earlier 0.1.29 switch.** It has no migration. A drafting key or an integration
no longer changes forms, blogs, posts or access.

Before an undo to 0.1.28, and while 0.1.29 still serves, look under **Places** for money that
Stripe reported and nobody has decided about. Record it, give the payment a new due time or waive it.
0.1.28 does not show these notes and releases an overdue place within a minute. Then bring
0.1.28 back as [Go back](../OPERATIONS.md#go-back) says. A hosted 0.1.28 has no
`INSTALLATION_KEY` of its own: a sales tool or Stripe connected on 0.1.29 stays closed there
and opens again on return. Payment links with `#plink_…` keep working there, but 0.1.28 does not compare them.

**Earlier 0.1.28 switch.** It applies `0061_place_messages.sql` and `0062_place_link_offer_address.sql` once,
in this order, before its Worker serves. Keep both stores, the full ledger, audit,
receipts and access controls. An agent that should write to the people on a list needs
`pane:places.message` from the owner: no connected agent gains it by the update.
Before each switch, decide what waits at `/agents` about a live website, a change of an event or
its joining link. The two versions show these requests in different words, so a
yes after the switch changes nothing and the agent asks again.

Before an undo to 0.1.27, and while 0.1.28 still serves, look at each event whose joining link
waits for the first payment. 0.1.27 shows the link to everybody with a place, paid or not,
so take it away there with `pane.places.set_link` and send it to those who have paid. Let
messages on their way finish and finish every erasure. 0.1.27 keeps messages and results
and does not show them, and an erasure there leaves a name in the text of a message.
Then publish a version of the website that 0.1.27 can show: a language other than `en-NZ`, a
currency other than `NZD`, and each phone number in the business facts as ten US digits
or as `+` and digits without spaces. With `en-NZ` or `NZD` live, 0.1.27 answers every page
that has business facts with an error. Changing the currency converts no price, so first
move prices into the page text. Then restore the complete 0.1.27 bundle, bring its Worker
version back in Cloudflare and use its helper. Leave 0061 and 0062 recorded. There the bare
address shows the Lobby again, and forms refuse phone numbers from outside the US
numbering plan.

**Earlier 0.1.27 switch.** It applies `0060_places.sql` once, before its Worker serves. The
number 0059 is not used. Before an undo to 0.1.26, close every event, export each list,
give people with an unconfirmed payment more time, send the people with a place
their joining link, change a text-message help line that begins with "Email
marketing:", and decide what waits at `/agents`. Then restore the complete 0.1.26
bundle, bring its Worker version back in Cloudflare and use its helper. Leave 0060
recorded. That Worker shows no places and no private pages, and answers Stripe with
404. The lists stay stored. On return to 0.1.27 or later repeat the erasures made
meanwhile, compare each list with Stripe and refresh discovery.

**Earlier 0.1.26 switch.** Restore the complete 0.1.25 bundle to undo it. It needs
no migration. A request made on 0.1.26 that still waits there closes when a yes
comes after the asking token has ended, so do not answer old requests on 0.1.25.

**Earlier 0.1.25 switch.** Restore the complete 0.1.24 bundle to undo it. Leave 0052
to 0058 recorded. Before that undo, pause, withdraw or stop connected agents in the
Business and decide what waits at `/agents`. That Worker has no `/mcp` and hears
nothing from the Business. A schedule or date that a connected agent set still runs
there, unless it was withdrawn before or the owner uses **Stop agents** or revokes
the grant. Do not undo while a domain moved from WordPress points here: that Worker
answers no old address and refuses drafts that hold them.

**Earlier 0.1.24 switch.** Restore the complete 0.1.23 bundle to undo it. Leave
0049 recorded. That Worker sends nothing to the sales tool and refuses
`send-again`. Inquiries it accepts wait and go out after the return. It shows no
reply sentence, and refuses page agents until the owner saves and publishes once.
After the return the owner saves and publishes the forms again.

**Earlier 0.1.23 switch.** Restore the complete 0.1.22 bundle to undo it. Pages
already added stay live, and replies and statuses stay recorded. That Worker
refuses `preview`, `reply` and new pages, counts spam in `outcomes`, and answers
`pages?revision=` with the current copy.

**Earlier 0.1.22 switch.** Restore the complete 0.1.21 bundle to undo it.
Completed transfers remain effective. Check both writers’ lists, live
delivery, dates, Stop and revoked grants on each side. To reverse a handoff,
explicitly transfer the current eligible draft to an active grant. Never
revive one.

Build 0.1.21 (`9e508b1fada04ec4855f42a87278da9c6bff04d7`) and this version
separately with the pinned frozen install and `pnpm build`. From this version run
`node tests/post-transfer.mjs /path/to/built-0.1.21`, or pass a built 0.1.26, 0.1.25 or 0.1.24. This exercises the
native form, owner HTTP decisions, helper, lost responses, competing edits,
review, retirement and both switches on one synthetic installation.

**Earlier 0.1.20 switch.** Follow the [0.1.20 checklist](../CHANGELOG.md).
Pause and drain before each switch. Apply `0048_post_delegation.sql` once.
Before restoring repaired 0.1.19 settle or cancel all post grant dates.
Check for open dates in Agent publishing. Keep D1, live storage,
migration 0048, grant history, Stop and revocations. The previous Worker refuses
these post tokens and cannot execute their dates. On return refresh the helper,
guide and inventory together, then recheck status, posts, dates and public
delivery. Never replay old writes to reconstruct state.

With both builds available run
`node tests/post-delegation.mjs /path/to/built-0.1.19` from the candidate root.
It uses one disposable installation across both switches and a second empty
Worker to prove site isolation. The helper runs over loopback HTTP.
The synthetic check at 2026-12-20T23:48:13Z recovered lost create, edit,
submission and date responses and delivered reviewed and autonomous posts
once each. Repaired 0.1.19 refused all nine calls with the post grant.
Write receipts, revocations and the owner's reversal survived the return.

## Date one submitted post or collection item

In **Sites → Agent publishing**, enable scheduling and enter space-separated
IDs under **Optional scheduled targets**. The equivalent additions to the
owner’s `POST /api/pane/publishers/create` are
`"schedule":true,"dates":["post:POST_ID","item:offers:morning"]`.
This publisher also has immediate and whole-site permissions. Check
`status` for `site:schedule` and the matching `date:post:POST_ID` or
`date:item:offers:morning`. Existing grants keep their scopes and deadlines.
Scheduling alone grants no access to private posts or items.

Prefer exact IDs. A whole ID segment of `*` includes future matches.
For example, `post:*` covers every submitted post, `item:offers:*` every
item in offers, and `item:*:*` every collection item. A grant lets its holder
inspect and request publication of matching copy. Ask the owner for concrete
IDs. Authors or separately granted post writers submit posts and collection editors
save items in the workspace. These commands cannot edit the source.

```sh
pane_agent date-copy --target post:POST_ID
pane_agent date --target post:POST_ID --revision SOURCE --hash HASH --version 21 --at 2030-05-01T13:00:00Z
pane_agent dates --id PLAN
pane_agent date --target post:POST_ID --revision SOURCE --hash HASH --version 21 --at 2030-05-01T14:00:00Z --replace PLAN
pane_agent cancel-date --id REPLACEMENT
pane_agent date-copy --target item:offers:morning
pane_agent date --target item:offers:morning --revision SOURCE --hash HASH --version 22 --at 2030-05-02T14:00:00Z
pane_agent dates
```

1. Read `GET /api/pane/date-copy?target=TARGET` and inspect `copy` privately.
   Send the returned `target`, numeric `version`, `revision` and `hash` unchanged
   in JSON to `POST /api/pane/dates`. Add `at`, a future UTC instant before
   grant expiry with seconds and optional three-digit milliseconds. The hash
   binds the entire immutable source including referenced media. Only the
   selected target is merged into live. A first entry can introduce its blog
   or collection. Publish changes to existing shared settings, files,
   redirects or navigation separately.
2. Review returns HTTP 202, helper exit 2 and `pending`. Autonomy returns
   HTTP 200, exit 0 and `scheduled`. The signed-in owner inspects the exact
   copy and time in Agent publishing or the `dates` array of
   `GET /api/pane/publishers`. Send exactly `id`, `target`, `revision`, `hash`
   and the returned canonical `at` to `POST /api/pane/publishers/date-approve`,
   `date-deny` or `date-cancel` under the same prefix. Approval schedules
   a future effect.
3. Before your open date is due, repeat its original fields with a new
   `at` and `replace` set to its ID. The replacement gets a new ID and
   requires fresh review under review policy. To withdraw send only
   `{"id":"PLAN"}` to `POST /api/pane/dates/cancel`. Read
   `GET /api/pane/dates` for your newest 20 requests or add `?id=PLAN`.
   Recover older IDs as below. An identical open proposal returns
   the same ID. Terminal decisions cannot be reused.
4. Only the scheduled Worker executes a date. A pending date becomes
   `missed` at its deadline. Scheduled work has a 15-minute window. The
   Worker rechecks the issuing owner, assigned writer, reviewer, policy,
   scope, expiry, Stop generation, live approval and source at commit.
   The result, approval, live pointer and retained draft commit together.
   For `published`, check `resultRevision` and the public URL. Run
   `pane_agent verify --revision RESULT` while that result is current.
   Another date may have advanced live again. Check Activity and the
   target before assuming a failed verification needs a new publication.

**Collisions and recovery.** Each target can have one open agent date.
A native date, even awaiting approval or expiry, takes priority. A new
human date cancels the competing agent plan. Leave human dates intact and
ask the owner to resolve conflicts. Independent delegated dates can run
together. A plan becomes stale when its own post or item changes, in the draft
or on the website. Other saves and publications leave it alone. If storage is interrupted, inspect the record and
let ticks retry within the window or reconcile a committed snapshot.
Never replay a successful effect. For `stale`, `missed`, `refused`, `denied`
or `cancelled`, resolve the reason with the owner, obtain a fresh saved
source and inspect again before choosing a new time. Respect a denial.
Stop or grant changes cancel open work. Resume cannot revive it.

### Recover a calendar or a lost date response

```sh
pane_agent dates --state open --limit 20
pane_agent dates --state open --cursor NEXT
pane_agent dates --state missed
pane_agent dates --target item:offers:morning
pane_agent dates --id PLAN
```

Use the flag names as query keys, e.g. `GET /api/pane/dates?state=open&limit=20`.
For the full history omit both filters. Follow each non-null `next` as
`cursor` with the same grant, `state` and `target`. Set `limit` from 1 to
100 (default 20). Use each key once and `id` alone. Only this grant’s
currently permitted targets appear. Use a concrete target without wildcards.
`open` includes `pending` and `scheduled`, even overdue work awaiting a tick.
Filter by either exact state or `missed`, `refused`, `denied`, `stale`,
`cancelled`, `replaced` or `published`. Reading never runs a date.

Pages follow request order, newest first, even for identical UTC times.
New requests and replacements appear on a fresh traversal. Decisions and
outcomes are current on each read. Refresh from the start to catch changes
to rows already passed. Restart after a cursor error, scope change, Stop
and resume, or key rotation. Inquiry cursors and whole-site schedules
remain separate.

After a lost response, search the exact target **across all states**.
Match `target`, `revision`, `hash`, `version`, canonical UTC `at` and
`replaces` (null for an initial request). Save the matching `id`, confirm
with `--id` and inspect `state`, `reason`, `finishedAt` (milliseconds if
recorded) and `resultRevision`. Follow a replacement by its `replaces`
link. Do not schedule again. If the match is uncertain, reconcile with the
owner in Agent publishing and Activity.

**Retained rehearsal, 2026-12-20T16:24:58Z.** Save `dist/server` as `server/`
and `scripts/pane.mjs` as `pane.mjs` from 0.1.15
(`6c261961e2442bcbc7abafa58b0e1fe8b714a63f`). Build 0.1.16 and run
`node tests/calendar-upgrade.mjs /path/to/saved-0.1.15`. The synthetic
manager recovered a dropped response below 22 newer requests. After
approval, 0.1.15 published it once. Returning to 0.1.16 preserved the
result, live revision and earlier calendar and inbox cursors. The parent
supports only the default and ID lookups. Save IDs before undo and follow
the [0.1.16 switch instructions](../CHANGELOG.md).

### Upgrade dates from 0.1.14 and reverse safely

1. Rehearse on a restored copy. Before each switch, pause intake, edits,
   triage and agent jobs. Finish requests. Keep D1, the current Worker and
   minute cron running until queued forms and uploads reach zero. Reconcile
   receipts, attachments and goal counts. Record live and check the signed-out
   pages. Save ordinary, device and current booking totals for the same UTC
   acceptance window, including entry and form revisions and untracked counts.
2. Inventory pending publication reviews, whole-site schedules and single
   targets in **Agent publishing**. Record IDs, times and states, including
   interrupted and due work. Check native page, post and item dates, approvals
   and expiries separately. Stop leaves human work active. Choose a quiet
   interval between deadlines. Let intended due work settle once and check
   Activity, results and delivery. Hold writes and wait for ticks to finish.
3. From 0.1.14 (`48fbd8e0206b30ec160bd676a13fc3da46665459`), keep
   `0046_booking_outcomes.sql` intact. Apply only
   `migrations/core/0047_publisher_dates.sql` once through the D1 ledger.
   From 0.1.13, first follow the booking migration below and verify 0.1.14.
   Switch Worker, assets and helper together. Verify existing permissions,
   Stop, revocations, native deadlines, live delivery and the saved reports.
4. **Undo on 0.1.15** after repeating steps 1 and 2. Resolve held reviews.
   Drain intended dates and schedules or cancel them before they fall due.
   Inspect any retry against the selected revision before acting. Stop agents,
   wait for calls and ticks, and confirm no pending or scheduled agent work
   remains. Recheck Activity, live and signed-out delivery. If uncertain,
   keep writes paused. Never replay a submission or publication.
5. Restore the 0.1.14 Worker, assets and helper together. Keep Stop active.
   That version cannot show or execute agent target dates. Revoke date grants
   before resuming agents there because their other permissions still apply.
   Keep both migrations, ledger entries, links, triggers and decisions, D1,
   live storage, bindings, signing settings, histories, consent, queues,
   approvals, withdrawals, erasure fences, grants, revocations and audit.
   The dates queue stays local to the installation. A portable export cannot
   restore it. Follow the booking recovery instructions for any further undo.
6. On return, repeat the drain, skip applied migrations and switch together.
   Check Stop and revocations before resuming. Compare reports, human dates,
   live and public delivery again. Leave access paused on discrepancies.
   Never reconstruct booking links from private records.

**Synthetic rehearsal, 2026-12-20T12:09:20Z.** Save each earlier build’s
`dist/server` as `server/` and `scripts/pane.mjs` as `pane.mjs` in a separate
directory. With the candidate built, run both checks.

```sh
node tests/booking-upgrade.mjs /path/to/saved-0.1.13 /path/to/saved-0.1.14
node tests/dates-upgrade.mjs /path/to/saved-0.1.14
```

The first check follows populated storage through both upgrades, retained
reversal and return. It compares UTC device and booking reports with the
private message and link tables unavailable. The second exercises the helper,
owner HTTP forms, native dates, partial publication, interruptions and repeated
ticks. Two bookings credited the earlier form, including one submitted after
publication. One credited the new form. Both native dates ran during Stop
on 0.1.14. Returning to 0.1.15 left cancelled work closed. Withdrawal kept
the site offline. The older scheduling and publishing rehearsals apply all
remaining migrations before exercising the current Worker.

## Schedule an exact publication

The owner can check **Schedule whole revisions under the same policy** when
issuing a publisher or send `"schedule":true` to
`POST /api/pane/publishers/create`. Check for `site:schedule` in
`status.publishing.scopes`. It defaults off. Existing publishers and integration
tokens gain no permission. Explicit **Until revoked** access still works.
The grant includes immediate publishing under the selected policy. There
is no schedule-only grant.

Use your own latest preparation. This publishes **what that revision changes** once.
If other pages were published meanwhile, they stay as they are on the website.
It cannot select individual pages, schedule a rollback, expire a page, repeat
a publication, or change a human's schedule. Use the native owner tools for
business-local page scheduling and expiry. Choose a future UTC instant before
grant expiry. Include seconds and optionally three digits of milliseconds.
For example, after preparing revision DRAFT_ID at version 18, run these as
needed, substituting the actual returned IDs.

```sh
pane_agent schedule --version 18 --revision DRAFT_ID --at 2030-05-01T13:00:00Z
pane_agent schedules
pane_agent schedules --id PLAN_ID
pane_agent schedule --version 18 --revision DRAFT_ID --at 2030-05-01T15:00:00Z --replace PLAN_ID
pane_agent cancel-schedule --id REPLACEMENT_ID
```

- `POST /api/pane/schedules` takes JSON with numeric `version`, `revision`,
  `at` and optionally `replace`, or `before` for earlier days of the same pages, a list
  of `{revision, at}` in their order. The response includes `id`, canonical `at`
  and `state`, and with `before` the later days in `then`. A grant whose publications are
  reviewed one by one takes no `before`. Autonomous plans return `scheduled` (exit 0). Review plans
  return `pending` (HTTP 202, exit 2). Neither response means the copy is live.
- `GET /api/pane/schedules` lists the latest 20 for this grant. Add `?id=ID`
  to inspect one, including older results. On an uncertain response, read
  the list first. Repeating a matching open request returns the same ID.
  A different time requires the current ID in `replace`. The old plan becomes
  `replaced` and the new one requires its own decision under review policy.
- In **Sites → Agent publishing**, preview the exact revision and check
  the UTC time. Approve before that time, deny, or cancel. The native owner
  API lists open plans in `GET /api/pane/publishers` under `schedules`.
  POST the listed `id`, `revision` and `at` to
  `/api/pane/publishers/schedule-approve`, `schedule-deny` or `schedule-cancel`
  under the same prefix. Approval queues the change. Activity records the
  owner's decision separately from the writer and agent that publish it.
- A writer can withdraw its own open plan via
  `POST /api/pane/schedules/cancel` with `{"id":"PLAN_ID"}`. If execution
  won the race, read the result and verify live. Cancellation cannot undo
  publication. Ask the owner about withdrawal or use authorized rollback.

The minute cron uses the first eligible tick at or after the chosen time.
There is no exact-second guarantee. A pending plan misses its deadline at
the requested time. An approved or autonomous plan misses it 15 minutes
later. The Worker rechecks the exact copy, grant boundaries, policy, writer,
issuing owner, reviewer and deadline at execution. The plan becomes stale when
one of the pages or settings it changes gets other words, in the draft or on
the website, or when another request plans the same page. Everything else can be
saved and published meanwhile. `resultRevision` names what went live; verify that one. The owner can still publish independently. Stop cancels
open agent schedules. Resume cannot revive them. Withdrawal of live approval
leaves the site offline until the owner restores it.

Check `state` and `reason`. For `denied`, `cancelled`, `missed`, `refused` or
`stale`, resolve any refusal with the owner and prepare again. An immediate
publication request and a schedule cannot share a preparation. A storage
interruption before commit leaves the plan eligible for retry inside the
window. The live pointer, approval and `published` result commit together.
Run `pane_agent verify --revision DRAFT_ID` and check signed-out delivery.
If the durable snapshot lags, let the next page sweep reconcile it and verify
again before taking further action. Lost access requires help from the owner,
who can inspect Activity even when agent reads are blocked.

### Upgrade, drain and reversal

Pause new changes. Let existing human work finish on its usual ticks or
review outstanding native dates with the owner. Stop agents affects only
agent work. Preserve D1, its ledger, live storage and settings. Apply
`0045_publisher_schedules.sql` once after 0044, then switch Worker, assets
and helper together. No credential or plan backfill runs. Plans stay local
to the installation and are excluded from portable exports.

Before reversing, pause intake and edits. To drain, leave the new Worker and
cron running through the intended dates, check results and verify live.
To hold publication, cancel open plans or **Stop agents** before their
deadlines. This discards their authority and requires fresh preparation
later. Wait for in-flight ticks, confirm the live selection and check no
open plans remain. Stop agents before switching back, and revoke scheduling
grants if the older Worker will resume agent access. It still understands
their immediate publishing permission. Keep the applied migration and
storage intact. Restore Worker, assets and helper from
`86cce17f34c70de3915a27eaf851be268592b488` together. Check Stop, human
schedules, live delivery and deadlines before reopening. Returning to the
new Worker requires no replay of 0045.

**Synthetic check, Sun Dec 20 08:44:28 UTC 2026.** Save the base build's
`dist/server` as `server/` and `scripts/pane.mjs` as `pane.mjs` in one
directory. After rebuilding, run `node tests/schedule-upgrade.mjs DIRECTORY`.
The old helper refused scheduling and published immediately. The old Worker refused the new
permission. After upgrade, the reviewed replacement survived restart and
two ticks produced one approval. Autonomous cancellation and publication
worked separately. A human schedule ran during Stop. Reversal and return
on retained storage preserved live content and ongoing access without
reviving the cancelled plan.

## Maintain a live site

A new publisher gets public copy only unless the owner checks additional
permissions. The owner can use the same switches in
`POST /api/pane/publishers/create` with boolean `forms`, `media`, `upkeep`, `pages` and `measure`.
Each defaults to false. Check `status.publishing.scopes` before editing.
Use separate grants if different changes need different policies. Review,
denial, version checks and rollback scope apply to the entire revision.
A publisher can never add a permission or read an inquiry.

| Permission | Fields in the existing `pages` and `prepare` commands |
| --- | --- |
| `site:upkeep` | Page `links`, `searchBox` and `search` (title, description, canonical, noindex). Supply complete replacements for changed lists or settings. |
| `site:forms` | Site `forms` merged by ID and public page `formId`. Supply the whole definition of each changed form. |
| `site:media` | Simple text, inline PNG, public gallery and, with `site:upkeep`, button `sections`. Run `library` for reusable IDs. |
| `site:pages` | A page with a new `slug`, title, body, and optional prices, links and search under `site:upkeep`, and `formId` under `site:forms`. `"kind":"service"` makes a service page, which passes its campaign and source on to the contact form. |
| `site:measure` | Site `goals` and `analytics.vane`, as in [Choose what the website counts](#choose-what-the-website-counts). |

On an imported page, send back the whole `body` from `pages` with your words
changed. Keep the blank lines between its paragraphs. Changed words go where the
old ones stood, and a paragraph added after a blank line becomes a paragraph or
list item. Links and pictures stay as they are, and an edit that would remove one
is refused.

A new page appears in the automatic menu, also with `noindex`. How the owner takes one
out is under [An address on paper](#an-address-on-paper). Where the owner arranged the menu,
link to it from another page. The page cannot take the address of a hidden,
deleted, renamed or restricted page, and it cannot become the front page. A page
at `contact` opens a public form, so it also needs `site:forms`. Only a person
can remove or rename a page.

For example, use this input with the forms, upkeep and pages permissions and the
version from `pages`. It adds the page `quote` together with its form, so the
page is never public without it. The same edit can go through either publication policy.

```json
{
  "pages": [
    {"slug":"home","search":{"title":"Winter repairs"},"links":[{"label":"Get a quote","url":"/site/quote"}]},
    {"slug":"quote","title":"Get a quote","body":"Tell us what needs repair.","formId":"quote"}
  ],
  "forms": [{
    "id":"quote","name":"Quote","submit":"Request estimate","confirmation":"Received",
    "fields":[
      {"key":"name","type":"text","label":"Your name","help":"","placeholder":"","required":true},
      {"key":"email","type":"email","label":"Email","help":"","placeholder":"","required":true},
      {"key":"when","type":"choice","label":"How soon?","help":"","placeholder":"","required":true,"options":["This week","This month"]},
      {"key":"message","type":"text","label":"Repairs","help":"","placeholder":"","required":true}
    ]
  }]
}
```

Run `node scripts/pane.mjs --forms` for every part of a form, its limits and a
complete example. Through the company agent door the input schema of
`pane.site.prepare_forms` says the same. `help`, `placeholder`, `required` and
`error` can be left out. When a form is refused, the answer lists each problem
with its form, field and rule, so one correction can put all of them right.

Place each new form on a public page, or on a page added in the same draft.
Include a required email field. Other ordinary fields can be text, message (a box of
several lines), phone, address, date or choice. A choice lists its answers in
`options`. The inbox shows the answer to the field with the key `name` as the sender,
or those to `first_name` and `last_name` when a form asks for the names apart, or
“Website visitor” without any, and the first answered email field as their address.
Preserve unrelated forms. On forms with consent, uploads or redirects, keep their
placements, redirect, identity and contact fields and every consent and file
field intact. You can still edit ordinary questions, submit text and
confirmation. Unplaced definitions and forms used on restricted, hidden or
deleted pages stay with the owner. A new consent prompt or private upload
control requires the native owner. Never take an inquiry as marketing permission.

Each form that asks for an email address shows one sentence beside its send
button, such as “Please reply to me by email about this inquiry.” Pane adds the
standard one in the page's language when you prepare a page with such a form, so
look for it in `preview`. You cannot send your own wording. If the company
wants other words, ask a person to change **Sentence beside the send button**
in the page editor.

To show a picture or a button, lay out the page in blocks. The input schema of
`pane.site.prepare_blocks` on the company agent door describes every part. Leave
`body` out: Pane takes it from the blocks. A picture is a PNG data URL of up to
256 KiB and 1600 pixels per side, so fill it in with a script. A button needs
`site:upkeep` too and leads only where a page link may. Page links stand in a list
below everything else, so give the step you want visitors to take a button:

```json
{"pages":[{"slug":"home","sections":[{"id":"main","blocks":[
  {"id":"intro","kind":"text","text":"One page for the whole week.","row":1},
  {"id":"start","kind":"button","text":"Start 14 days free","link":{"href":"https://app.example.com/signup"},"row":2},
  {"id":"week","kind":"image","row":3,
   "image":{"src":"data:image/png;base64,…","width":1100,"height":520,"alt":"The week of a cafe with seven people","decorative":false}}
]}]}]}
```

The helper's `library`
calls `GET /api/pane/library` with the publishing token. Only currently public
gallery images appear, with ID, alt text, decorative flag and public path.
Reuse those IDs in unlinked gallery items. Keep components, backgrounds,
rich text, links inside blocks, originals and private library files in the
native editor. Each gallery holds up to 100 placements. Library totals are
bounded by the 1.75 MB draft budget and the PDF byte limits (512 KiB each,
1 MiB combined). A rollback cannot expose a now-private gallery asset.

## Measure outbound clicks across pages

In the home page editor, open **Site name and description**. The owner or
admin can add one line per conversion goal and one business label per line
under **Analytics campaign labels**. Keep existing entries you still want.
Have the owner review and publish the whole draft.

An agent with `site:measure` does both itself, as in
[Choose what the website counts](#choose-what-the-website-counts).

For example, add these goals and approve the label `Spring Fair`.

```text
Parts guide | outbound | services | parts.example.org
Workshop map | outbound | hours | map.example.org
```

Link from Services to `https://parts.example.org/`. A measured visit to
`/site/services?utm_campaign=Spring%20Fair` followed by that click adds one
visit and one conversion to Parts guide. It adds neither to Workshop map.
Check **Sites → Conversion goals** or use an existing analytics reader
(`analytics:read`). The second call needs separate `reports:read` authority
and compares visits and inquiries by revision. Clicks add no inquiry.

```sh
node scripts/pane.mjs analytics --origin http://127.0.0.1:8787 --token-file /private/analytics
node scripts/pane.mjs outcomes --origin http://127.0.0.1:8787 --token-file /private/reports --from 2026-12-01 --to 2026-12-20
```

- Goal names (up to 60 characters) and target hosts are public where they
  count. Omit the page to count across pages. Use a distinct name for a
  new measure. Reusing a name includes earlier hits in its current page
  scope, even if the target changes. Extra fields after the host are rejected.
- Approved labels (up to 80 characters) are public across the site. Use
  business names only, never personal details. Matching ignores case and
  keeps the first approved spelling. Remove a label and publish to stop new
  links matching it. Unapproved campaign tags share one anonymous count.
  Unknown source text is discarded. Known sources still work, with the names that
  Stump and Mango write as `utm_source`, such as `bluesky`, `x` and `mango`. Earlier
  aggregates and signed visits already opened keep their original attribution.
- There is no list count limit. Pane checks the declared 1,800,000-byte
  request limit and the existing 1,750,000-character serialized draft budget.
  Generated IDs and revision metadata count toward the [2,000,000-byte D1
  row limit](https://developers.cloudflare.com/d1/platform/limits/). Shorten the content if rejected. Large lists increase page
  size. Each goal repeats its observed visit groups in the report. Above the 16,384-character
  proof limit Pane uses the signed revision and page to resolve goals.
  Visits and clicks retain separate 300-per-minute limits. DNT and GPC
  suppress tracking.

**Synthetic check, 2026-12-20T18:44:28Z.** Save the 0.1.16 `dist/server` separately.
After building 0.1.17 run `node tests/measure-upgrade.mjs /path/to/saved/server`.
The parent accepted both overlapping 12/32 sets and rejected each union.
The candidate counted 13 goals across 33 labels. A separate 260-goal page
with 400 labels retained a delayed click and counted 130 form goals once
through drain, erasure and replay. Follow the [switch instructions](../CHANGELOG.md)
before undo. Both the latest draft and live revision must fit the old reader.

## Compare campaigns for one published goal

With existing `analytics:read` access, find **Parts guide** by its published
name, type and page. The directory lists goals in publication order. Use the
returned ID and revision, even for a site with hundreds of goals. A missing
page means site-wide. No live publication gives a null revision and no goals.

```sh
analytics() {
  node scripts/pane.mjs analytics --origin http://127.0.0.1:8787 --token-file /private/analytics "$@"
}
analytics --view goals --limit 50
# If needed, repeat with the exact next string from the preceding page.
analytics --view goals --limit 50 --cursor "$NEXT"
# Set REV to the returned revision. Check that parts-guide is outbound on services.
analytics --view campaigns --revision "$REV" --goal parts-guide --from 2026-12-01 --to 2026-12-07
analytics --view campaigns --revision "$REV" --goal parts-guide --from 2026-12-08 --to 2026-12-14
```

The same reads use `GET /api/pane/analytics?view=goals&limit=50` and
`GET /api/pane/analytics?view=campaigns&revision=REV&goal=parts-guide&from=2026-12-01&to=2026-12-07`.
URL-encode values. Both dates are required, inclusive UTC calendar days.
`localWindow` gives their local times when the live website has its own time zone.
Omit the entire query for the original lifetime response. Wrong, repeated
or mixed selectors, invalid dates, stale revisions and unpublished IDs give
HTTP 400. Both views accept `limit` from 1 to 100 (default 50).

- Check `revision`, `goal` (ID, name, type and optional page) and `window` before
  comparing. The revision pins the live definition. Counts include earlier
  revisions in scope. IDs derive from names. Reusing a name or page slug
  can combine different offers, targets or goal types. Give new measures
  distinct names. Rediscover after publication and check what changed.
- `total` counts labels in the union of visits and conversions. `visits`,
  `conversions` and `rate` cover the entire selection and repeat on every
  page. Never sum those repeated totals. Read `byCampaign` in descending
  conversions, then visits, then ascending binary label order. An empty
  label means untagged. `Unapproved campaign tag` pools unknown text.
  Previously approved spellings remain in history after removal.
- Follow `next` until null by repeating all options with `--cursor "$NEXT"`
  (HTTP `cursor`). A changed selection, limit, publication or matching count
  invalidates the continuation. Restart from page one and discard partial
  pages. This is a live read. Busy windows may need a quieter interval.
  Each request groups the matching ledger records again. Output is bounded,
  while database work grows with the period and traffic.
- Compare like periods and labels. For example, Spring Fair going from
  2 conversions on 20 visits to 3 on 60 means more clicks but a lower
  rate (10% to 5%). Visits include every counted visit in the current page
  or site scope. Clicks count on event day and forms on receipt day, even
  after a later drain. These independent events can exceed visits. A label
  with only conversions still appears. With zero visits the rate is null.
  No events gives zero totals and an empty list. Opt-outs, delayed receipts
  and incomplete days limit what you can infer from a zero.
- Version 0.1.17 rejects these queries and flags. The current helper checks
  the returned selection and refuses a substituted lifetime response.
  Switch Worker, assets and helper together following [undo](../CHANGELOG.md).

**Synthetic check, 2026-12-20T21:28:01Z.** Save the 0.1.17 `dist/server` before
building 0.1.18. Run `node tests/campaign-upgrade.mjs /path/to/saved/server`.
With 260 published goals and 400 observed labels, compact lifetime JSON
used 5,458,687 bytes for 104,000 campaign rows. At limit 100 the three
directory pages used 20,422 bytes combined. Four pages for one goal used
22,378 bytes combined (5,644 maximum per page). These are UTF-8 JSON sizes
before compression, excluding headers and CLI indentation. Label lengths
affect bytes. The test compares rows and totals, crosses UTC midnight and
reopens the same installation on the parent and back without remigration.

## Handle inquiries and measure the next change

Under **Sites → Agent publishing → Delegate inbox or reporting**, the owner
selects a person, explicit permissions and lifetime. Download the separate
file once. Give an inbox role to an intake worker and a reporting role to an
analyst. Owners and admins also qualify. Grant read alone to keep decisions
with a person. Triage authorizes immediate status changes. It cannot reply
(a [separate permission](#answer-an-inquiry)), reopen, assign, erase, change consent or download attachments. Removing an
inbox assignment revokes that person's inbox tokens. Stop covers all tokens.

Equivalent owner calls use `POST /api/pane/tokens/create`. For example,
`{"name":"Intake","operatorId":"PERSON_ID","scopes":["inquiries:read","inquiries:triage"],"days":"until-revoked"}`.
Use a separate `reports:read` token for [current bookings](#compare-current-bookings-by-campaign-and-revision).
Add `analytics:read` only for the separate analytics command.
Keep the inbox separate from site changes. Protect the output as personal
data. Never paste it into public copy, analytics labels, logs or model prompts.

```sh
node scripts/pane.mjs inquiries --origin http://127.0.0.1:8787 --token-file /private/inbox --limit 50
node scripts/pane.mjs inquiries --origin http://127.0.0.1:8787 --token-file /private/inbox --cursor CURSOR
node scripts/pane.mjs triage --origin http://127.0.0.1:8787 --token-file /private/inbox --input /private/update.json
node scripts/pane.mjs analytics --origin http://127.0.0.1:8787 --token-file /private/analytics
node scripts/pane.mjs outcomes --origin http://127.0.0.1:8787 --token-file /private/reports --breakdown device
```

- `GET /api/pane/inquiries?limit=50` returns newest first, with `total`,
  `items` and `next`. Use 1–100 per page. Pass the URL-encoded cursor until
  `next` is null. Restart at the top for new arrivals. Durable intake appears
  after the scheduled drain. If delayed, check storage and the drain before
  asking anyone to resubmit.
- `formStatus` says whether [visitors can send a message](#publish-and-check-the-exact-version).
  While it is `closed`, an empty list does not mean that nobody wanted to write.
- `notices` says who gets an email when a form arrives. `notices.forms` lists the
  forms with a choice of their own, and `notices.otherForms` who is emailed for every
  other form. An empty list is nobody. The word `owner` in place of an address is the
  site owner, who gets the sender's name and a link without the answers. Only the
  owner changes this, in **Inquiries → [Email when a form arrives](INBOX-AND-VISITS.md#email-when-a-form-arrives)**.
  `notices.trouble` is there only while the mail service did not clearly take the email about
  an inquiry that still waits. Tell the owner the same day, for no email can.
  `noticeStatus` on an item is `accepted` when the mail service took that email,
  `pending` until then, also while Pane tries a refused email again, `suppressed` when it did not, `failed` when at least one of the
  chosen people did not get it,
  `uncertain` when nobody knows, and `off` when nobody was to be emailed.
- `reminders.email` is false where mail is off. Pane then reminds nobody about an
  unanswered inquiry, so read the inbox regularly. `reminders.onArrival` says
  whether somebody gets an email as soon as an inquiry arrives, from every form
  that has no choice of its own.
- `reminders.replyWindow` holds the company's own time for an answer. `businessDays`
  counts Monday to Friday, and the owner sets it in the page editor under **Site name and description** as **Reply window (business days)**.
  `companySet` is false while they chose no other number than Pane's standard, and
  `note` says so. `businessDays` is null while no website is live. Use this number
  when you plan answers or write a confirmation, never one of your own.
- `agreed` on each item holds the exact sentence (`text`) that stood beside the
  send button when this person sent the form, and the time (`at`). It agrees to an
  answer by email, never to marketing. It is null when their page showed none,
  which is so for every inquiry from before Pane 0.1.24. Never fill it in.
- `--find TEXT` returns only inquiries whose name, email address or message has
  those words, in any letter case. `total` then counts the matches. Use it to look
  one person up instead of reading everyone's messages.
- `--status new` returns only inquiries that still wait, and `total` is their number. The other
  statuses are `replied`, `booked`, `closed` and `spam`.
- `noMail` on an item says that this person told the company not to write to them, when and
  where, and whether an answer to this inquiry may still go out. Ask the company to ring them.
- `sameAs` on an item is the `id` of the first inquiry from the same address with
  the same words on the same form, or null. One person pressed send twice. Count
  them once, answer one of the two, and set the other to `closed`. When the answer
  to one of them is `uncertain`, do not send it on the other.
- `imported` on an item names the website it was received on before the company
  moved here. It is null for this site's own inquiries.
- `cameFrom` on each item says what brought the inquiry. `page` and `revision`
  are the page the visitor arrived on, `formPage` the page they sent the form
  from, and `campaign`, `source`, `campaignSource` and `medium` match the
  [outcomes](#compare-published-pages-by-inquiries-per-visit) rows. A tagged
  landing, a service page, and a page reached from a search or another website
  carry over to the form one link away. Otherwise `page` is the form page itself. An untagged value is null and an unapproved one reads
  `Unapproved campaign tag`. The whole field is null when the visitor opted out
  of measurement (DNT or GPC) or an older Worker stored the receipt. Never
  guess it. This ties a campaign to a person, so protect it like the message.
- `POST /api/pane/inquiries/triage` takes the same JSON as the input file,
  for example `{"id":"RECEIPT_ID","version":0,"status":"booked"}`. Use the
  actual item version. Choose a status only when established. A 409
  requires a fresh read. It also answers a change that the current status does
  not allow. Duplicates, stale changes and erased rows have no effect. A person
  can correct a status in **Inquiries**.
- `replied` means another tool answered the customer. Send that tool's ID for
  the accepted message as `reference`, for example
  `{"id":"RECEIPT_ID","version":0,"status":"replied","reference":"MESSAGE_ID"}`.
  It works only on a `new` inquiry, ends Pane's reply reminders and shows the
  reference under **Replies**. The reference allows 200 characters without
  spaces or `@`. Pane records your report and cannot check the other tool.
- A person who writes "stop mailing me" is asking the whole company. Close the
  inquiry with `"stopMail":true`. Pane keeps the stop first and sends them no more
  [letters](#people-who-said-stop). Where the company's mail goes through its
  Business, Pane then gives the stop to it, and that service holds back
  mail to them from every tool that sends through it. `stopMail` reads `recorded`
  in the answer. An error means the inquiry is still open and the mail service has not
  confirmed the stop. Pane tells it again by itself. Where the mail goes another way, or that
  service does not take the address, `next` says to take the stop to the other tools. The stop covers only the address
  the person wrote from.
- `spam` works on a `new` or `closed` inquiry. `outcomes` stops counting it,
  and counts it again if a person changes the status back. Erasing spam does not
  bring it back. Spam stored by an older Worker without a reporting link stays
  counted.
- `acknowledgment` on each item is what became of the automatic "we got your message"
  email. `accepted` means that the mail service took it, `failed` that nobody got it,
  and `uncertain` that it may have arrived. `off` means that the form sent none. The owner
  switches it on under **Acknowledgment email** in the settings of the page with the form.
- `answers` on each item lists replies oldest first. `from` is `Pane` with the
  reply `id` and its mail result as `delivery`, or `elsewhere` with `delivery`
  `reported` and the `reference`. `sending` and `uncertain` may have reached the
  customer. An empty list means none is recorded, never proof that nobody
  answered. If the status is `replied`, a person marked it by hand or the sales
  tool reported it in `salesTool.outcome`. Reply text stays with native people.
- `GET /api/pane/analytics` returns lifetime traffic and aggregate results
  for currently published goals. See [paged campaign reads](#compare-campaigns-for-one-published-goal) for one goal over UTC dates. Use `outcomes` for dated revision comparisons.
  Match the live ID from `verify` to `rows[].revisionId`. Compare like periods,
  then read `pages` again before preparing the next revision. A status change
  never creates a second conversion.

### People who said stop

A person who tells one tool of the company to stop writing is written to by none.
Pane keeps each stop with the day and the place where it was said.

| | After a stop |
| --- | --- |
| Messages to `waiting`, `offered`, `cancelled`, `released` and `lapsed` people on an event | Not sent, also when prepared or approved before |
| An answer to an inquiry from before the stop | Not sent |
| An answer to an inquiry the person sent after the stop | Sent. The company's Business still refuses it while it holds the stop |
| The automatic receipt for an inquiry, and mail about a place the person holds or money owed for it | Sent |
| Sign-in mail and mail to the company's own team | Sent |

At `/mcp` the calls are `pane.stops.read` (`stops:read`) and `pane.stops.take` (`stops:write`).
The owner grants them in the Business. Of the owner's own keys, **Look only** reads and **Look and work** also
takes. The helper has the same two:

```sh
node scripts/pane.mjs stops --origin http://127.0.0.1:8787 --token-file /private/inbox --since MARK
node scripts/pane.mjs stops-take --origin http://127.0.0.1:8787 --token-file /private/inbox --input /private/stops.json
```

The file holds up to 1,000 stops:
`{"stops":[{"email":"ned@example.com","at":"2026-03-31","said_to":"Newsletter, unsubscribe link"}]}`.

- `at` is when the person said it, a day or a time with its zone. `said_to` is where.
  Pass both on as you read them.
- `taken` counts the new stops and `already` those Pane had. The same stop again changes nothing.
  Said again later it counts as new, so that your other tools get the later day. Of two on one day the later
  counts only where it comes with its time.
  `unreadable` names the row and what is wrong with it.
- `newer_yes` lists people who ticked the box for email on a form here after that stop. Their yes stays, for
  Pane alone. Pane never passes a yes on.
- Keep `mark` and send it as `since` next time. Read again at once while `more` is true.
- `address_unknown` counts stops of people who were erased. Pane still holds letters back from them and
  can no longer name them.
- Where the mail relay knows that somebody said stop and not when, Pane holds its letters back and says so.
  The list leaves that person out until there is a day.
- Neither call lifts a stop.

Pane tells the company's mail relay each stop it hears or takes, and asks the relay before it writes to
people who hold no place, or answers an inquiry. While the relay cannot say who stopped, that mail does not leave and the
result says why. An erasure waits until the relay has heard the person's stop, unless it refuses the key or does not know the call.
An installation without the relay needs you to carry stops between the tools, at least once a day.

### Answer an inquiry

The owner checks **Email replies to people who inquired, without review**
(`inquiries:reply`). Existing tokens do not gain it. Mail goes out at once from
the company's own sender, so state only prices, dates and promises the company
gave you, and leave its reserved questions to a person. Read the inquiry first.
Write only when its status is `new` and `answers` holds nothing `accepted`,
`reported`, `sending` or `uncertain`.

```sh
node scripts/pane.mjs reply --origin http://127.0.0.1:8787 --token-file /private/inbox --input /private/reply.json
```

`POST /api/pane/inquiries/reply` takes the same JSON:
`{"id":"RECEIPT_ID","version":4,"idempotency":"UUID","subject":"Your question","body":"Yes, on Friday."}`.
The address always comes from the inquiry. The result holds the `reply` ID,
`delivery`, and the inquiry's `status` and new `version` for a following `triage`.

- `delivery: "accepted"` means the mail provider took the message. Only then
  does the inquiry become `replied`. It proves neither that the mail was sent nor
  that a person read it.
  A booked inquiry stays booked.
- Mail through the company's Business can still be refused after `accepted`: the
  Business checks its mail switch, Stop and opt-outs again before each attempt.
  The answer then holds a `messageKey`, which is `pane-reply:` and the reply `id`.
  Read the outcome in the Business under `outside/status` with the email address
  and that key, as its [mail relay page](https://app.runeditrun.com/agents/mail-relay.md)
  describes, before you say that the mail was sent. It also shows what became of
  an `uncertain` one.
- The Business adds a footer with the company, its postal address and an
  unsubscribe link. Write none of these in `body`.
- Every other `delivery` exits 1 and leaves the status alone. `failed` was not
  sent. `why` says that the person opted out of the company's mail, or that they may
  have where the service gives no cause. Then do not write to them from another mail
  tool either. For another cause, correct it, read the new version and use a fresh
  UUID. If every answer fails, see
  [When something stopped working](../OPERATIONS.md#when-something-stopped-working).
  `suppressed` means development mail. For `uncertain` or `sending`, ask a
  person to check the provider. Pane refuses another reply to that inquiry until the person
  has sent one or set the status under Inquiries, or the customer has written again.
- After a lost response repeat the exact file. The same UUID returns the first
  outcome and never sends twice. A 409 means the inquiry changed. Read it again.
- Stop, expiry or withdrawal refuses the next reply. Mail already handed over
  cannot be recalled, so its result is still recorded.

## Carry inquiries into a CRM

Pane keeps the receipt and its source. The CRM keeps the person, the
conversation and the deal. Read the top-level `salesTool` of `inquiries` first.
When it is not null, Pane already [sends each inquiry there](#check-delivery-to-the-sales-tool).
Skip steps 2 and 3, since adding one by hand can make a second record.
When it is null, no connection is needed. The commands below use Orbit as the
example, and any CRM with a delivery key works alike.

1. Read every `inquiries` page. Skip `spam`, `closed` and anything already
   carried over. Mark junk `spam` so that a later agent skips it too.
2. Add each real inquiry once. Use its `id` as the delivery key, `created_at`
   as the source date, and a source name built from `cameFrom`, such as
   `Website sail-repair / winter-refit`. Name it `Website, page unknown` when
   `cameFrom` is null. In Orbit this is `orbit.prospects.add` with `source` and
   `deliveryKey`. Repeat a lost call with identical input and the same
   idempotency key.
   Check first that the CRM lists public mail domains such as
   `gmail.com`. Otherwise strangers can be filed under one company.
3. Expect `duplicate` or `existing` when a receipt is sent twice or a known
   person writes again. Continue that person's record. Phone numbers and
   consent stay in the inquiry text, so copy a phone number separately and
   never infer marketing consent. If the CRM asks for the words the person
   agreed to, copy `agreed` unchanged. When it is null, say that none were shown.
4. Choose one tool to answer. Read the inquiry again immediately before
   sending. Send only when its status is `new` and `answers` holds nothing
   `accepted`, `reported`, `sending` or `uncertain`, and `salesTool.outcome` does
   not say `answered` or `booked`. Two people sending at the same moment can
   still both succeed, so agree who answers.
5. If you answered with Pane's `reply`, or `salesTool.outcome` already reports
   `answered`, the inquiry is already `replied`. Set nothing. Otherwise, after
   the CRM reports the message accepted, set `replied` with its message ID.
   Leave the inquiry `new` when the result is a draft, failed or unknown.
6. When the deal is won, set `booked` on the one inquiry that led to it, not on
   every message from that person. Then `outcomes --bookings current` names the
   page and campaign that brought the customer. For customers with a null
   `cameFrom`, report the page as unknown. They are absent from that report.

## Check delivery to the sales tool

The owner connects one sales tool under **Inquiries → Sales tool** with the
HTTPS address and signing secret it gives them. Pane then sends each accepted
inquiry there within a minute and keeps its own copy. An agent cannot read or
change the connection.

`inquiries` answers with a top-level `salesTool`: null when none is connected,
otherwise `receiver`, `connectedAt`, `outcomes` and the `undelivered` counts.
Each item has its own `salesTool`, null when there is nothing to report:

| `state` | Meaning |
| --- | --- |
| `waiting` | Goes out within a minute |
| `delivered` | The tool accepted it at `at`. A `reason` here says that it made no lead of it, and `next` what the owner changes there |
| `retrying` | `reason` says what went wrong. Pane tries again at `nextAttempt`, 12 times over three days |
| `failed` | Pane stopped. `reason` says why and `next` who can repair it |
| `not sent` | Spam, or received before the tool was connected |

- `outcome` is what the tool last reported, with its time: `received`, `held`,
  `answered`, `booked`, `won`, `lost` or `unknown`. Null means nothing reported yet.
  `answered` sets the inquiry `replied`, `booked` sets `booked`, `won` and `lost`
  set `closed`, and Pane stops its reminders. A choice made in Pane after the
  reported time stays. A `reply` or a recorded answer is no such choice, so a
  booking reported from before it still counts. `won` is not counted as a booking.
  Say that nobody knows yet when it is null or `unknown`. After `won` or `lost`
  Pane asks once a day, so a deal reopened there shows its new outcome while the
  status here stays `closed`.
- Top-level `outcomes` says whether the tool answers this question at all. When
  it is not available, check **replied** or **booked** with a person. When it is
  refused, the outcomes shown are the last ones heard.
- The tool receives the words the person agreed to as `data.consent`, with the
  time. `Reply to this enquiry, not marketing:` comes before the item's `agreed.text`,
  and `Email marketing:` or `SMS marketing:` before the wording of a box they ticked.
  Each agreement is one line, and nothing the person typed is ever among them.
  It is left out when they agreed to neither. Some tools, Orbit among them, let
  nobody answer an inquiry without it. Then `reply` from Pane, or ask a person.
- `copies` names every tool that holds (`held`) or may hold (`possible`) the inquiry.

Once the cause is repaired, send one again (`inquiries:send`, which existing
tokens do not gain):

```sh
node scripts/pane.mjs send-again --origin http://127.0.0.1:8787 --token-file /private/inbox --id RECEIPT_ID
```

`POST /api/pane/inquiries/send` takes `{"id":"RECEIPT_ID"}` and answers with the
item's `salesTool` and new `version`. It exits 1 unless `delivered`. Repeating it
is safe: every attempt carries the same inquiry ID and content, and a delivered
inquiry is not sent again. Never retype an inquiry into the tool while its state
is `retrying`. A 409 means spam, erased, or an older inquiry that only the owner sends.

## HTTP calls

Use the same canonical origin for the request URL and the `Origin` header on
POST. Send JSON. Agent calls use the bearer token exclusively. Native owner
calls use the authenticated owner session. Do not combine the two.

| Agent call | Input or result |
| --- | --- |
| `GET /api/pane` | Status, version, permitted commands and up to 20 requests |
| `GET /api/pane/pages` | Public copy from live or this agent's current draft |
| `POST /api/pane/prepare` | `{"version":17,"site":{"pages":[{"slug":"home","title":"Open late"}]}}` |
| `GET /api/pane/preview?revision=DRAFT_ID` | Private browser addresses for your latest preparation |
| `POST /api/pane/publish` | `{"version":18,"revision":"DRAFT_ID"}` |
| `GET /api/pane/verify?revision=DRAFT_ID` | Expect `verified: true` with exactly that revision. `liveSince` is when it last went live (UTC), or null when no record shows it |
| `GET /api/pane/pages?revision=PREVIOUS_ID` | Permitted copy of an earlier live revision, with rollback permission |
| `POST /api/pane/rollback` | `{"version":19,"revision":"PREVIOUS_ID"}` |

Use `status --offset N` or `GET /api/pane?offset=N` for older records. Follow
`nextHistory` and `nextRequests` separately until null. Restart at zero if
the site changes while paging.

Only the owner has these controls under `/api/pane/publishers`.

| Call | Input or result |
| --- | --- |
| `GET /api/pane/publishers` | Eligible people, grants, pending requests, Stop and control `generation` |
| `POST /api/pane/publishers/transfer` | [Move one exact working draft](#transfer-one-private-draft) using the current generation and a row from `transfers`. |
| `POST /api/pane/publishers/create` | `{"name":"Friday editor","operatorId":"PERSON_ID","policy":"review","rollback":false,"days":7,"generation":1}`. Save `token` once. Other choices are `"autonomous"` and `"until-revoked"`. |
| `POST /api/pane/publishers/approve` or `POST /api/pane/publishers/deny` | `{"id":"REQUEST_ID","revision":"EXACT_ID"}`. The stored request determines the action. |
| `POST /api/pane/publishers/revoke` | `{"id":"GRANT_ID"}`. Cancels pending requests permanently. |
| `POST /api/pane/publishers/stop` or `POST /api/pane/publishers/resume` | Use `{"generation":1}` with the latest control generation from GET. |

The company makes the choice per grant. Pane records drafts as standard and
publication and rollback as external and live, adding commitment for structured
public prices. Both policies cover the whole revision, including offers in
free text. History distinguishes autonomous actions from owner decisions.
The activity log pairs the requesting agent ID with the bound writer or the
owner who decided the request. Erasure anonymizes that attribution.

## Stop, upgrade and recover

**Stop agents** suspends all Pane bearer tokens, including reporting and
import integrations. It cancels outstanding publication requests and leaves
the live site online. Native owners can revoke grants while stopped. **Resume
agents** re-enables still-authorized, unexpired tokens. Cancelled requests
stay cancelled. Removing a page writer's editor role or a post writer's
author role retires the corresponding grant. Deactivating the writer or
changing the issuing owner's native authority also invalidates the grant. The
owner can take the site offline separately with **Revoke publication approval**.
Only the owner can bring a withdrawn site back online.

To update Pane, go back a release or mend an installation, follow
[Run, update and recover Pane](../OPERATIONS.md). The section below is about one
earlier build only.

### Returning to the policy build

The earlier forms, media, upkeep and inbox extension uses the existing 0044 schema. There is no migration or
backfill. Keep D1, its ledger, the durable store and installation settings
together. To return to the policy build, pause writes and intake, let the
scheduled drain finish, Stop agents and revoke the new grants. Verify an
eligible revision before the switch. For libraries beyond the older limits
of 100 images or 20 PDFs, select a compatible revision for further editing
before downgrading. Keep the larger snapshots and all private data intact.
Restore the Worker, assets and helper together from
`ac32de3bfb4d441302dff48ca05139881ff59fca`. Confirm Stop, live content,
inbox counts and grant deadlines before resuming. Reissue newly needed
permissions only after returning to a build that understands them.

**Synthetic check, Sun Dec 20 07:40:14 UTC 2026.** Run
`node tests/delegation-upgrade.mjs /path/to/saved-policy` after building.
Save the policy build's `dist/server` as `server/` and its `scripts/pane.mjs`
as `pane.mjs` in that directory. The earlier helper refused form, image
and search changes. Its Worker refused new permissions and ongoing
reporting. On the same disposable storage, a denied form revision left the
original live. A second request survived restart and owner approval.
An autonomous publisher changed an image, search title and links. The
signed public page produced one visit and one inquiry from two submissions
with the same receipt. The agent recorded one booking, verified the next
revision and rolled back. Returning to the policy Worker and back preserved
the live selection, Stop, revocations, totals and the old reporting deadline.

### Upgrading from or returning to 0043

1. Preserve D1, its migration ledger, live storage and installation secrets.
   Apply missing migrations through `0043_device_outcomes.sql`, then
   `0044_agent_publishing.sql` once before switching Worker, assets and helper.
   Existing tokens keep their scopes and expiry. All publishing grants start
   with a fresh credential. No existing draft gains approval.
2. For an unexpected live result, Stop agents and check **Sites**, the public
   pages and activity. Verify the exact ID. If D1 and the durable snapshot
   diverge after an interrupted write, have the owner preview and republish
   the intended revision or restore a known good, unrevoked one. Check the
   public result before resuming.
3. To reverse the software change, pause writes and intake. Stop agents,
   let in-flight calls finish, revoke publishing grants and revoke any
   ordinary tokens that must stay disabled. The earlier Worker does not
   enforce Stop. Let the existing scheduled drain finish pending inquiry
   receipts and uploads with D1 available. Preserve the live store, revisions,
   approvals, audit, consent records, erasure fences, revocations and migration
   history. Do not drop the new columns or tables.
4. Restore Worker, assets and helper together from
   `2ac64fc34cb5b12807e758dc3764aab3e0be8052`. Check the public site and
   native owner access before reopening intake. On return reuse the same
   storage and skip applied migrations. Verify live, inspect grants and
   resume deliberately. A portable archive excludes credentials, pending
   reviews and Stop state. An empty restore needs new grants.

**Synthetic check, Sun Dec 20 06:43:46 UTC 2026.** On the same populated storage,
the 0043 helper saved a draft but could neither publish nor roll back. After
0044, denial kept the live site unchanged, an owner approved an exact request
after restart, and revocation and Stop invalidated pending restorations. A
separate ongoing grant published and restored autonomously. Verification and
signed-out page reads agreed. Returning to 0043 and back retained the native
reversal, original token deadline, Stop and revocations.

Reproduce the synthetic upgrade with
`node tests/publishing-upgrade.mjs /path/to/saved-0043`. Put the previous
build's `dist/server` there as `server/` and its `scripts/pane.mjs` as
`pane.mjs`. Run from this checkout after building. The test uses disposable
populated storage and stops its loopback transport and Workers.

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
identifiers only. It works across publication rollbacks. Inquiries marked
`spam` are left out, so marking one lowers an earlier window too. Visits and
goal counts in `analytics` do not change.

Check `window.from`, `window.to` and `window.timeZone` (UTC) before comparing.
When the live website has its own time zone, `localWindow` gives the local times
at which that window `begins` and `ends`. In Chicago, a UTC week from Monday
begins on Sunday at 18:00 in winter. Say so when you report a week to the owner.
Counts are kept by UTC day, so a Sunday evening cannot be moved afterwards.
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
- A tagged landing, a service page, or a page reached from a search or another
  website can pass its approved campaign, its source and a signed page reference
  through one internal link to a form. A link with its own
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

### Compare current bookings by campaign and revision

Give the marketing agent only `reports:read` and a reporting assignment.
Keep private intake and status changes with the owner or a separate inbox
delegate. Use the same reporting file and dates as for inquiries.

```sh
node scripts/pane.mjs outcomes --origin http://127.0.0.1:8787 --token-file /private/path/reporting --bookings current --from 2026-12-07 --to 2026-12-13
```

This requests `GET /api/pane/outcomes?bookings=current&from=2026-12-07&to=2026-12-13`.
Omit both dates for lifetime results. Add `--breakdown device` to split by
device. The helper requires the response to confirm `bookings: "current"`.
Omitting the booking option preserves the original report.

Group by `campaign` and the entry `pageId` and `revisionId`. Check `forms` for
the actual rendered form revision, which can differ after a scheduled change.
Read these fields on totals, each row and each form. Count each inquiry once.

- `inquiries` counts measurable accepted submissions that are not marked spam.
  The inclusive UTC window selects by **acceptance day**, even across a delayed drain. Visits
  retain their own dates. The existing `rate` remains inquiries per visit.
- `booked` counts retained inquiries currently marked **booked** in Pane.
  Changing a status revises the original cohort even after its window ends.
  Closing, reopening, marking replied or spam removes a booking. Marking it
  booked again restores one. Withdrawing a publication leaves prior counts
  with their original revision. None of these actions adds a conversion.
- `untracked` counts inquiries without current status coverage. These include
  receipts stored by older Workers and erased messages other than spam. They
  remain in `inquiries`. Where none are tracked, `booked` is null, including empty
  windows. Zero means no current booked marks among the tracked inquiries.
  For partial coverage, report the observed count alongside the gap even
  when the date coverage says `recorded`. Keep unknown campaigns and revisions
  separate. Never reconstruct them from today's site or private records.

This is a snapshot. Record when you read it. Unmarked inquiries may still
lead to bookings. The counts cannot establish past status, completed work,
payments or revenue. DNT, GPC and tracker opt-outs exclude measurement.
Marketing choices remain independent. The report grants no inbox access.

#### Migrate and reverse booking reporting

1. Rehearse on a restored copy. Pause intake and agent jobs, finish in-flight
   writes and let the current Worker drain pending forms and uploads. With
   the existing DB through `0045_publisher_schedules.sql`, apply exactly
   `migrations/core/0046_booking_outcomes.sql` once using the D1 migration
   ledger before switching Worker, assets and helper. It extends
   `pane_device_inquiries`, adds private `pane_booking_links` and installs
   status and erasure triggers. Existing counts start untracked. No backfill.
2. For undo, quiesce and drain again, then restore the 0.1.13 Worker,
   assets and helper from `8bf92776e7539c8668609ced2d6dcdcf3e5dc9c9`.
   **Keep 0046 applied**, including its columns, indexes, table, triggers
   and ledger entry. Keep D1, live storage, signing settings, consent,
   erasure fences, Stop, grants and revocations. Verify the live revision
   and ordinary outcomes before resuming. Disable booking queries during
   reversal. The triggers follow changes to linked messages. Receipts stored
   by 0.1.13 get no link. Use the matching upgraded code for archives.
3. On return, pause and drain as above, reuse both stores and skip applied
   migrations. Restore the upgraded build and helper. Verify live, Stop
   and revocations. Check ordinary and booking reports agree on visits,
   inquiries and rates. Check `untracked` before comparing campaigns.

**Synthetic rehearsal, 2026-12-20T10:38:42Z.** Save the base build's
`dist/server` as `server/` and its `scripts/pane.mjs` as `pane.mjs` in a
private directory. After building this checkout, run
`node tests/booking-upgrade.mjs /path/to/saved-0.1.13`. The original helper
reported two visits and one inquiry, with no booking field. After the switch,
restart and drain, six visits and four inquiries produced four form goal
conversions. Triage moved winter on revision A and spring on revision B
from zero to one booked each. One historical winter inquiry was untracked.
After a close, an erasure and another submission on 0.1.13, re-upgrade
showed five inquiries, zero current bookings and three untracked. Marking
the remaining winter referral booked credited entry A and form B.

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

## Native draft review

For the ordinary draft-only workflow, `status` returns revision IDs. Preview
`/preview/REVISION/home` or use the relevant page slug. Open the preview as an owner, admin or assigned editor, inspect every page, then
return to the workspace and choose **Approve & publish** yourself.

## Native helper commands

A person using the helper can pass their own private `--session-file` with
`--origin`. Native owners, admins and assigned editors can prepare drafts.
Use `prepare --base CURRENT_ID --input FILE` with a whole site to detect conflicts.

| Command | Additional arguments | Role |
| --- | --- | --- |
| `import-crawl-challenge` | `--input FILE` (source origin and provider) | Native owner or admin session only |
| `import-crawl` | `--input FILE` (challenge and explicit confirmation) | Native owner or admin session only |
| `import-plan` | `--input FILE [--redirects FILE] [--files-at URL] [--save FILE]` | Owner or admin |
| `import-apply` | The same options and `--fingerprint HASH` | Owner or admin |
| `import-undo` | `--job ID` | Original operator with owner or admin access |
| `publish` | `--revision ID` | Owner |
| `rollback` | `--revision ID` (a revision that was live before) | Owner |
| `erase` | `--id ID` | Owner |

Keep these session-based commands with the signed-in person. For agents use
a publishing grant or a narrower integration token. Read
[Move in a site](MOVE-IN.md) before applying or undoing imports.

## Private credentials and scoped integrations

Automated tests create their session file directly from the `Set-Cookie` response
of their own authorized native sign-in. Do not obtain it from a browser profile,
cookie jar or exported `storageState`. The helper refuses symlinks, non-regular
files, files not owned by the caller and permissions other than 0600. Credentials
never belong in arguments or repository files.

For an ordinary integration, the owner uses native sign-in to call
`POST /api/pane/tokens/create` with a name, explicit scopes, an optional active
`operatorId` (the owner by default), and `days` (7 by default, 1–30 or `"until-revoked"` allowed).
Save the returned `token` directly to a private 0600 file; it is shown once and
only its SHA-256 hash is stored. `GET /api/pane/tokens` lists metadata;
`POST /api/pane/tokens/revoke` takes its `id`. Dev/review sessions cannot create
persistent tokens. Tokens are excluded from installation archives.

Run the same helper with `--token-file PRIVATE_FILE` instead of `--session-file`.
Every token call also needs its bound person's current server permissions:

| Scope | Door |
| --- | --- |
| `status:read` | `status`: role, draft/live IDs and `formStatus` only. A token with an `inquiries:*` scope but not this one gets its own `scopes`, `commands`, `formStatus` and `reminders` instead |
| `reports:read` | `outcomes` returns aggregate visits and accepted inquiries by published revision with optional current bookings and device breakdown |
| `analytics:read` | `analytics` reads aggregate traffic and current goal results |
| `inquiries:read` | `inquiries` reads private receipt text, sender details, the page and campaign that led to each, the reply sentence agreed to, recorded answers, delivery to the sales tool, status and version |
| `inquiries:triage` | `triage` marks a current receipt answered elsewhere, booked, closed or spam |
| `inquiries:reply` | `reply` emails the person who inquired |
| `inquiries:send` | `send-again` sends an undelivered inquiry to the connected sales tool |
| `stops:read` | `stops` reads who said not to write to them, when and where |
| `stops:write` | `stops-take` gives Pane the stops said elsewhere |
| `pages:read` | `pages`: current draft page inventory |
| `collections:read` | `collections` reads the collection draft for authorized writers |
| `draft:write` | `prepare` / autosave. A page's `replySentence` is the sentence beside its form's send button, up to 300 characters |
| `imports:write` | `import-plan`, `import-apply`, `import-undo` |

An absent scope is refused. These integration scopes cannot publish, roll back, erase people or
messages, read activity, manage roles, or mint tokens. Deactivation, native role
changes and erasure invalidate tokens; Pane grant changes apply on the next
request. Attributable API calls, including refusals, add an owner-readable audit
entry containing a fixed route label, method, result status, actor and an opaque agent-token ID, without
request bodies, queries or credentials. A refused call presenting an expired or
revoked token, or one whose person is deactivated, keeps that token's ID until erasure. All `site:*` publisher scopes are unavailable through ordinary token creation.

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
identity associations and its Pane roles, deactivates it, revokes sessions/links/tokens and removes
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

## Text section draft data

A page supplied to the existing `prepare` door may carry `sections`. This
stores layout and reading order for the native renderer. The following
example covers text blocks. See the media permission above for images.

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
search and export truthful while the site is edited across multiple interfaces.
Change both together; editing only the plain-text body is refused rather
than silently discarding section structure. Keep the existing identities
when editing. Use the current revision `base` with the authenticated prepare
API to detect concurrent edits; a 409 returns the latest snapshot for
comparison. For an integration token it leaves out posts, collections and the
trash, and names a page password without its secret. Send it back like that:
what a token leaves out of `prepare` stays as it is. A token cannot change posts, blog settings, files,
forms or access. Use the native editor for structures outside the grant. Rollback restores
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
Settings, and upload bounded PDFs under PDF library, which shows each file's
public address. The address answers once a published page or post links the file.
Authors choose a blog,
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
