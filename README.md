# Pane

![Pane](public/brand/mark.svg)

Your website, finally yours. Pane is the free, open source website builder a
small business runs on its own account. Today it runs your pages, posts and
forms with one inbox for every inquiry: prepare a draft, preview every page,
publish, and roll back in one step. It can bring in a WordPress or Squarespace
export, and keep the list of places on your classes. Pane is free and
open source under the MIT license. It runs on your computer or in your own
Cloudflare account, and needs a mail service of yours only to send email. Your
installation stores the site and inbox in Cloudflare D1. [CONTRACT.md](CONTRACT.md) is the product Pane is being built
toward, clause by clause, with how close the code is today.

## Let the agent on your computer in

Claude Code, Codex or another agent you run yourself can work in your Pane a minute
from now. You need no Business account and no mail set-up. It works the same in a copy
[on your own computer](#run-pane-on-your-computer) and in one you host.

1. Sign in to your Pane as its owner and choose **Sites → Let your own agent in**
   (the address ends in `/agents/keys`).
2. Name the agent and choose **Look only**, which reads and can change nothing, or
   **Look and work**, which also drafts, publishes and answers. Then choose **Make key**.
   Where Pane can mail you, it may first ask you to confirm by a link that it is you.
3. For Claude Code, run the entire **Claude Code** block in interactive Bash or zsh
   with `stty`. Wait for **Paste key (hidden)**, then copy **Key** separately, paste
   it there and press Enter. For Codex, use the private settings block instead.
   Protect the clipboard, settings and backups. Start a new session and ask
   *What is on my website in Pane?*

An agent that works publishes without asking you, until you choose **Ask first** for it:
[keep the last word](docs/AGENT.md#keep-the-last-word). The key is shown once. On the same page you see what each key did last, and **Stop** ends
it at once. [What a key opens](docs/AGENT.md#let-your-own-agent-in).

**You are the agent?** Ask your owner to do these three steps: only a person signed in to
Pane can make a key. Then connect to `/mcp` on the address of their Pane and call
`pane.site.status` first.

## Try the demo

[demo.run-pane.com](https://demo.run-pane.com/) opens your own throwaway copy of Pane,
signed in as Elena Ortega, owner of Ortega Bakery in San Antonio, with two
months of versions, Mateo's wedding-cakes draft waiting for approval and a
stream of inquiries. It ends
after an hour and sends nothing to anyone. `rer demo` runs the same copy on your computer.

## Guides

- [Getting started](docs/GETTING-STARTED.md): launch Pane and prepare your first pages.
- [Preview, publish and restore](docs/PUBLISHING.md): change your website with a preview first.
- [Inbox and visits](docs/INBOX-AND-VISITS.md): read messages and understand page counts.
- [Places on classes and events](docs/PLACES.md): offer places, keep the waiting list and know who still owes what.
- [Move in a website](docs/MOVE-IN.md): bring your pages, posts, forms, messages and old addresses from WordPress or another service as a draft.
- [Move from Squarespace](docs/MOVE-FROM-SQUARESPACE.md): what to download, what comes across, how to keep the mail working and when to cancel.
- [Bring past form answers](docs/MOVE-IN.md#bring-past-form-answers) from HubSpot forms or another form service, whatever the website was made with.
- [Back up and restore](docs/BACKUP-RESTORE.md): keep a private copy of your site and inbox.
- [Native agent inventory](docs/agent-surface.json) lists commands, permissions and effects. Read it offline with `node scripts/pane.mjs --surface`.
- [Work with your agent](docs/AGENT.md): [let your own agent in](docs/AGENT.md#let-your-own-agent-in), [connect Pane to your Business](docs/AGENT.md#connect-pane-to-your-business), delegate publishing, review drafts and verify exact revisions.

## Run Pane on your computer

Install rer, then start Pane. These are the same two lines as the
[Run page](https://run-pane.com/run):

```sh
curl -fsSL https://runeditrun.com/install.sh | sh
rer dev just-every/run-pane
```

The installer brings its own Node when you have no Node 22 or later. If it ends
with a line to run, run it before the second line. Already have Node 22 or
later? One line does both:

```sh
npx -y @runeditrun/rer dev just-every/run-pane
```

To start it again later, run `cd run-pane && rer dev`. Pane pins Node
**22.20.0** and pnpm **10.12.4**; rer selects them.

`rer dev` installs the pinned dependencies, sets up a fresh local installation and
prints progress. Allow ten minutes on a fresh computer. A repeated invocation
resumes the same installation. Open its private `RER_OPEN` link to sign in as the
local owner. If it asks, confirm the owner at **Finish setup**. Keep that link private.
Development sends no external mail. Stop with `rer dev --stop` before building,
verification or export. `rer dev --as admin` and `rer dev --as member` provide local
role journeys; they do not grant access on a hosted install.

For an installation with your real mailbox, run `npx -y @runeditrun/rer setup just-every/run-pane`
in place of the one line and enter it at the prompt, then `cd run-pane && rer dev`.

## Set it up for a business

An agent setting Pane up for a business gives `rer setup` what it already knows from the business's current website and the proposal, as `company` in the private answers file, and runs `rer setup --answers FILE --non-interactive` (then `rer deploy` to host it):

```json
{
  "OWNER_EMAIL": "owner@business.example",
  "company": {
    "name": "Ortega Bakery", "about": "A family bakery and cake shop in San Antonio, Texas, baking since 2004.",
    "timeZone": "America/Chicago", "phone": "+1 210 555 0144", "email": "hello@ortegabakery.example",
    "address": "2214 Fredericksburg Road, San Antonio, TX 78201", "website": "https://ortegabakery.example",
    "offers": [{ "name": "Custom cakes", "description": "Birthdays and weddings, 8 to 150 servings.", "price": 45 }],
    "hours": { "mon": "06:00-18:00", "sat": "06:00-16:00", "sun": "07:00-13:00" }
  }
}
```

`hours` are the times people can come in. If somebody only answers the phone at those times, leave `hours` out and say it in the words of a page.

`company` also takes `locale` and `currency`. Without them setup derives both from the time zone and says so. Pane has the languages `en-US`, `en-GB`, `en-AU`, `en-NZ`, `es-US` and `fr-CA` and the currencies `USD`, `CAD`, `GBP`, `EUR`, `AUD` and `NZD`. For any other, the website uses US English or US dollars. The owner can change both later in the page editor under **Language and formats**.

**If the owner wants to see the website before anybody else does, or it needs other pages than Home, About, Services, Hours and Contact, add `"draft": true` to `company`.** Then nothing is published. `/site` says that the website is getting ready, and the same pages wait as a private draft in the company's language, currency and time zone. The owner can edit and publish them, or the agent [writes the first website](docs/AGENT.md#create-the-first-website): its pages take the place of these.

**If the company goes to its customers, as a plumber or a cleaner does, add `"visits": true`.** The form on Contact then also asks for a phone number and the address of the work. `website` is where the company's website is today, and About links to it. Leave it out if Pane will take over that address.

`PRIMARY_COLOR` in the answers file is the main colour, such as `#1f5a6b`, for the workspace and for the links and buttons of the website that setup makes from `company`. Without it Pane keeps its own pink, `#E8176E`. Choose one that white text can be read on. Later the owner changes the website's colours and fonts in the page editor under **Settings → Site styles**, and its menu under **Navigation and brand links**.

Setup prints what it applied and what it assumed; tell the owner those in one line. Without `draft`, on its first start Pane publishes the business's first version of its pages from those details (Home, About, Services with prices, Hours and location when you gave opening hours or an address, and Contact with its form, whose messages arrive in the **Inbox** once `rer deploy` has made the form's Turnstile widget), recorded as the installer's version, so `/site` opens to customers at once. Search engines are asked not to list it until somebody publishes, even if that is the same version. It publishes only on an installation where nothing was ever prepared or published; from then on the owner edits, republishes or rolls back under **Versions** as usual.

## Do the first jobs

1. Open your workspace at `/app`. Start with your own five pages or copy the
   documented example from [fixtures/static-site.json](fixtures/static-site.json).
   The five route slugs are `home`, `about`, `services`, `hours`, `contact`.
   **Start your site** takes a title and text for each page, while **Moves**
   accepts the **whole fixture**. Page bodies are plain text;
   HTML is escaped.
2. Prepare a draft, follow its preview link, and inspect all five pages. The
   owner chooses **Approve & publish**. Open `/site` to see the live version. From then on
   the bare address leads there too, so staff sign in at `/app` or `/signin`. Admins may
   prepare and preview. Members may read the workspace. Owners publish and
   restore by default. They can delegate public copy updates under **Sites →
   Agent publishing**. Only owners erase inbox messages. `/auth/operators`
   manages invitations.
3. Send a message from the live Contact page. Return to the inbox at `/app`.
   Messages stay in D1. Under **Inquiries → Email when a form arrives** the owner
   chooses who also gets each form by email. The visit totals count
   page views without cookies or visitor IDs, respect DNT/GPC, and are approximate
   (reloads count; bots can count). No IP address, user agent or referrer is stored.
4. Prepare a changed draft and preview it. Publish it, then choose **Restore live**
   on the earlier revision. Publishing and rollback records show the approving
   operator's ID, exact revision and time.
5. Use **Imports** → **Paste an export** → **Check import** to review a whole static-site JSON export,
   and approve its fingerprint. It creates an unpublished draft. Undo it before
   publishing. See [MOVE-IN.md](docs/MOVE-IN.md) for validation and conflict rules.

The first release is described in [ACCEPTANCE.md](ACCEPTANCE.md).

## Agent commands

In **Sites → Agent publishing**, the owner can require review of each revision
or allow autonomous publication, choose expiry or ongoing access, and authorize
rollback separately. Optional permissions cover public forms, gallery and inline
images, links, search settings and new pages. Issue a separate token for private inbox
reading, triage, replies, sending again to a connected sales tool or aggregate reporting. Each agent uses its own revocable token file. Keep owner
sessions private. Existing tokens cannot reply, add pages or send to a sales tool.

```sh
node scripts/pane.mjs --help
node scripts/pane.mjs status --origin http://127.0.0.1:8787 --token-file /private/path/pane-publisher
```

Follow [Work with your agent](docs/AGENT.md) to prepare, publish, verify,
restore, stop access and recover after an interrupted publication.

## Backup, restore and deploy

- [Back up and restore](docs/BACKUP-RESTORE.md): local and hosted copies, how to
  prove one, what an archive leaves out, and an older backup with an erased person.
- [Run, update and recover](OPERATIONS.md): an update in order, the way back, an update that
  stopped half way, and what to look at when something stopped working.

```sh
# After the last message has arrived, that is after RER_SCHEDULED with ok:
rer dev --stop
rer export --output exports/pane.rer
# In an empty destination with the same code and dependencies:
rer import --input /private/path/pane.rer --yes
rer setup --owner-email THE_OWNER
rer dev
```

Backups contain customer data: keep them private. An archive leaves out settings, secrets,
sign-ins, agent access and connected services, so keep `.dev.vars` beside it. Do not reset the only
copy of your data. `rer reset --yes` deletes local state and settings.

Deployment uses your own **Cloudflare account**, never this repository's author
credentials:

```sh
rer deploy --dry-run
rer deploy
rer signin
```

The dry run validates and builds without provider calls. For real deployment,
follow the credential/setup prompts and [RUN-LOCALLY.md](RUN-LOCALLY.md); provide
the account, Worker/D1 permissions, owner mailbox and session/setup secrets.
To deploy without outbound email, set `MAIL_PROVIDER=none`. Otherwise configure
your mail provider and verified sender through setup. Commit reviewed source
before a real deploy. `rer signin` supplies the hosted owner's one-time sign-in
link when mail is off. The deployed Worker's `/site` is the business website.
The contact form needs a Cloudflare Turnstile widget for its spam check, and
`rer deploy` makes it for the Worker's own address and sets `TURNSTILE_SITE_KEY`
and `TURNSTILE_SECRET` (declared as `turnstile` in `deploy.json`). With your own
Cloudflare token, give the token the `Turnstile: Edit` permission; a deploy under
a Business grant gets the widget from the Business. If the deploy cannot make it,
its last lines name the one thing missing, and until then the form tells
visitors plainly that it cannot take messages yet.
To serve the business website on its own domain, deploy with `PUBLIC_ORIGIN` set
to that address and add it to the Worker as a Cloudflare Custom Domain. The order
of steps and the way back are in [Move the domain](docs/MOVE-IN.md#move-the-domain).
Pane does not change DNS itself. The separate public
run site includes the landing page, `/run` and these docs. It is published at
[https://run-pane.com](https://run-pane.com), and its run page is
[https://run-pane.com/run](https://run-pane.com/run). To see the same page from
a local checkout, use the local `/run` page on the `RER_SITE` address printed by
`rer dev`. The run-site deployment workflow stays disabled unless
`RUN_SITE_DEPLOY` is explicitly enabled.

## Development

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck
pnpm test
rer verify
```

Tests exercise the real Worker/D1 and native authentication through HTTP, plus
backup/restore through Base's transfer transport. CI shards build/types and the
product journey, then keeps the required Verify result. Build and deploy do not
run tests. New clone/installer journeys belong on release tags and nightly.
See [PROVENANCE.md](docs/PROVENANCE.md) for Base and sibling source origins.
