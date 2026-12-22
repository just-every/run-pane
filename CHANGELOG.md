# Changelog

## 0.1.26 — 2026-12-22

A person now has 30 days to answer when a connected agent asks for a yes, or as long as the company's own policy says. Until now the request ended with the agent's access token, after 15 minutes at most and often after about five, so there was hardly time to approve anything. A request answered hours or weeks later is now carried out once, and the agent reads its receipt with a later token. No, Stop, unpairing and a revoked token, agent or consent still end it at once. A policy that has since come to forbid the act stops it at the yes, and where what the request showed has changed since, nothing happens. Pane's own rule is shorter: where an agent acts for someone other than the owner and asks to publish, date, schedule or restore, the owner has 7 days. Requests already waiting at the update keep their short deadline. There is no migration.

Rehearse on an isolated copy. Before each switch pause intake, uploads, edits, tracking, triage, replies, reviews and agent jobs. Finish in-flight requests. Keep the current Worker, both stores and minute cron available while draining forms and uploads. Reconcile receipts, counts, live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once and avoid deadlines.

From 0.1.25 switch the Worker, assets, helper, guide and native inventory together. No new migration is needed, and there is no new setting or binding. Keep 0058 recorded. Read Connect Pane to your Business in docs/AGENT.md. Then check that `/.well-known/oauth-protected-resource/mcp` shows `"bearer_max_lifetime_seconds":86400`, and that `com.runeditrun/approval.expires_at` of a held call lies as far ahead as the policy's wait.

Requests already waiting keep the deadline they were given. Answered in time, they run. One that has expired stays expired. Nothing revives it: the agent asks again and then has 30 days.

These answers differ on purpose. The door now accepts access tokens from the Business that last up to one day, and says so in its protected-resource metadata. A token that lasts longer than 15 minutes ends when the company adopts a newer policy. A held call answers with the request's own `expires_at`, not the token's end. The same agent with a later token, the same arguments and the same `idempotency_key` reads the same request, and after a yes its one receipt. Stop agents under Sites → Agent publishing now also ends the requests that connected agents have waiting, so Resume does not let a later yes run them. A date or schedule approved after its time has passed does not run. Where a company's policy sets a shorter wait, that wait still applies.

To undo, repeat the drain. Settle or explicitly cancel dated work, including pending reviews and interrupted plans. Confirm none remains open and wait for the last tick. While 0.1.26 still serves, decide what waits at `/agents`, and say No to what is no longer wanted. Restore the complete 0.1.25 bundle from 1b9bffacd0b99969e90d07326104623c92a2f8f5, including its helper. There is no migration to reverse. 0.1.25 accepts access tokens of 15 minutes at most, so it refuses day-long ones and the Business issues short ones again. A request made on 0.1.26 that still waits stays listed there, but a yes given after the asking token has ended closes it as `approval_authority_lost`. Nothing runs, and it stays closed after the return: the agent must ask again. So after an undo, do not answer old requests. Requests that nobody answers can be approved again after the return, also where Stop agents was used and then resumed on 0.1.25, which does not end them. Repeat the checks on return to 0.1.26.

Known money faults: none is known. Pane takes no payments and moves no money.

Retain D1 and separate live storage, installation identity, bindings, keys, settings, branding, original bodies, files, grants and restrictions, consent, approvals, Pause, Stop, withdrawals, revocations, retirements, erasure fences, histories, queues, cursors, audit, receipts and the full migration ledger. Hold writes on discrepancies. Never replay jobs, rewind storage or replace it with an archive.

## 0.1.25 — 2026-12-22

A company can now connect Pane to its Business, and its agents work on the website without anybody copying a token file. An agent can write, preview, publish, restore and schedule pages, write and date posts, read, answer and sort inquiries, and read what each page brought. Each kind of work has its own permission, and the company's policy decides what happens at once, what waits for a person and what is refused. Whoever approves sees what they approve: the copy of a dated post, new prices, changed pages, form texts and link addresses. Pause, Stop and withdrawal hold for every call and for what an agent scheduled. An agent can also move a company's website over from WordPress, through its Business or with a token. The export brings public pages and posts, menus, contact forms, search titles and past inquiries, and the old addresses lead to the new pages. Drafts, private pages and pages with a password never become public. Past inquiries arrive closed, nobody is written to, and they never go to the sales tool. The owner looks at the draft and publishes it. A company without a Business and every token already issued work as before.

Rehearse on an isolated copy. Before each switch pause intake, uploads, edits, tracking, triage, replies, reviews and agent jobs. Finish in-flight requests. Keep the current Worker, both stores and minute cron available while draining forms and uploads. Reconcile receipts, counts, live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once and avoid deadlines.

From 0.1.24 apply 0052_business_settings.sql, 0053_business_people.sql, 0054_business_retired.sql, 0055_agent_door.sql, 0056_agent_door_stop.sql, 0057_agent_door_replay_aliases.sql and 0058_pane_agent_door.sql once, in this order, through the migration ledger after 0049, before the new Worker serves. The numbers 0050 and 0051 are not used. No backfill is needed. 0.1.24 was run while these were applied and afterwards, and gave the same answers, so it can serve until the switch. Then switch the Worker, assets, helper, guide and native inventory together. Read Connect Pane to your Business, Handle inquiries and measure the next change and Maintain a live site in docs/AGENT.md, and Move a WordPress site in docs/MOVE-IN.md, then refresh discovery with node scripts/pane.mjs --surface. Check status for each grant, inquiries, report totals, transfer activity, withdrawals and signed-out delivery before resuming. To use the new way in, the owner connects Pane in the Business and chooses which agents work in it, for whom and with which permissions. Then let one agent read pane.site.status.

Existing tokens gain no permission and do not work at /mcp. A connected agent uses its own tools, listed in agent-surface.json, and cannot use a token file there. These rules from 0.1.24 still apply. Only the owner connects a sales tool. Sending an inquiry again needs a token with inquiries:send. inquiries:read returns the sentence each person agreed to, the sales tool's host name, and the delivery and outcome of each inquiry, so revoke tokens that should not have this. Null means that no tool is connected, or that no words were shown. Never fill in either. Read the outcome before you answer anyone, and do not also copy inquiries into a connected tool by hand. Where nobody has published the contact page since 0.1.23, publish it once so that new inquiries carry the sentence.

These answers differ on purpose. Each item in inquiries has imported, which names the old website a past inquiry came from and is null for every other. inquiries --find searches name, email address and message. A WordPress export now brings menus, forms, search titles, past inquiries and old addresses, so its plan, counts and fingerprint differ from 0.1.24: plan again before you apply. A redirect to another website is listed for the owner and not made. import-undo also takes back past inquiries that nobody has worked on. An import does not change a sales tool's queue, and Send earlier inquiries leaves imported ones out. After a published post is deleted, post-save goes on working and is no longer refused with 409. A request for approval waits as long as the connected agent's access token, 15 minutes at most. After that the agent checks that nothing happened and asks again with a new idempotency_key.

To undo, repeat the drain. Settle or explicitly cancel dated work, including pending reviews and interrupted plans. Confirm none remains open and wait for the last tick. While 0.1.25 still serves, pause, withdraw or stop agents in the Business, decide what waits at /agents, and finish every erasure. Restore the complete 0.1.24 bundle from 9437d8bec11301aab65bc085e02ef08370b6c718, including its helper. Its deploy command refuses a store that already has these migrations, so bring its earlier Worker version back in Cloudflare. Leave 0052 to 0058 applied and recorded. Its export command refuses such a store too, so make archives with the 0.1.25 checkout. 0.1.24 was tried on such a store. The site, workspace, posts, inquiries, tokens, schedules and approvals work as before, and drafts, posts and publications made by connected agents stay. It has no /mcp and no /agents, so connected agents can do nothing there, and it does not hear a Pause, withdrawal or Stop sent from the Business. One sent before the undo holds. Without one, a schedule or date that a connected agent set runs once at its time. Stop agents and Revoke under Sites → Agent publishing end it there too. Requests that waited for approval are not shown there and expire. Erasing someone there leaves their name in the record of the connected agents' calls, so repeat that erasure with the same ID after the return.

Do not undo while a company's domain has moved here from WordPress, unless something else answers its front page and old addresses. 0.1.24 answers none of them. It refuses to save drafts and posts, for people and agents, while the draft holds redirects from old addresses, and dated posts fail. The pages under /site, the inbox and the forms go on working. Do not use Send earlier inquiries there, because it would include imported ones. After the return the old addresses answer again. Repeat the checks on return to 0.1.25.

Retain D1 and separate live storage, installation identity, bindings, keys, settings, branding, original bodies, files, grants and restrictions, consent, approvals, Pause, Stop, withdrawals, revocations, retirements, erasure fences, histories, queues, cursors, audit, receipts and the full migration ledger. Hold writes on discrepancies. Never replay jobs, rewind storage or replace it with an archive.

## 0.1.24 — 2026-12-22

Pane can now send every accepted inquiry to the company's sales tool, such as Orbit, at one signed address the owner connects. An agent sees whether each inquiry arrived, why not and what to do next. With a new owner permission it can send a failed one again, and the same inquiry ID never adds a second one. When the tool reports an inquiry answered, booked, won or lost, Pane updates its status and stops the reminder, and a later choice made in Pane stays. Every form that asks for an email address can now show one plain sentence beside its send button that asks for an answer by email. Pane keeps the exact words with the inquiry and sends them along, apart from any marketing box the person ticked. Without a connected tool nothing is sent and Pane works as before. Pane also updates its HTML parser, parse5, to 8.1.1, which closes a known denial-of-service fault. Broken characters in imported HTML or custom header code no longer stop an import or take live pages down.

Rehearse on an isolated copy. Before each switch pause intake, uploads, edits, tracking, triage, replies, reviews and agent jobs. Finish in-flight requests. Keep the current Worker, both stores and minute cron available while draining forms and uploads. Reconcile receipts, counts, live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once and avoid deadlines.

From 0.1.23 apply 0049_sales_tool.sql once through the migration ledger after 0048, before the new Worker serves. It needs no backfill. Then switch the Worker, assets, helper, guide and native inventory together. Read Handle inquiries and measure the next change, Answer an inquiry, Carry inquiries into a CRM, Check delivery to the sales tool and Maintain a live site in docs/AGENT.md, then refresh discovery with node scripts/pane.mjs --surface. Check status for each grant, inquiries, report totals, transfer activity, withdrawals and signed-out delivery before resuming. Only the owner can connect a sales tool, under Inquiries, with its address and signing secret. Then send one inquiry from the live site and check that its salesTool state is delivered.

Existing tokens cannot send an inquiry again. The owner issues a new token for inquiries:send. inquiries:read now also returns the sentence each person agreed to, the sales tool's host name, and the delivery and outcome of each inquiry. Revoke tokens that should not have this. Compare the published privacy notice with the current starter, which now names the connected sales tool and the sentence. Pages already published keep their old text.

These answers differ on purpose. inquiries has salesTool at the top, and salesTool and agreed on each item. Null means that no tool is connected, or that no words were shown. Never fill in either. A status can become replied, booked or closed because the sales tool reported it, so read the outcome before you answer anyone. While a tool is connected, do not also copy inquiries into it by hand. Live forms stay as they are until someone publishes them again. The next draft saved by a person adds the sentence to each form that asks for an email address, so those pages show as changed. A page agent adds it to the first website, or with site:forms to the forms it edits, and cannot choose the words. Orbit lets nobody answer an inquiry that came without words, so publish the contact page once before you rely on it.

To undo, repeat the drain. Settle or explicitly cancel dated work, including pending reviews and interrupted plans. Confirm none remains open and wait for the last tick. Restore the complete 0.1.23 bundle from 1cd8d4083942d7fed71a00e8c0501c8b0ee873d6, including its helper. Leave 0049 applied and recorded. 0.1.23 was tried on such a store, with and without a connected tool. It accepts, shows, answers, triages and erases inquiries as before. With a tool connected it sends nothing and keeps each new inquiry waiting, and those go out once after the return to 0.1.24. Until then it reports no outcomes, so reminders continue for inquiries answered in the other tool. An answer sent there counts as a chosen status, so a booking reported from before it shows only in salesTool.outcome after the return. It refuses send-again. It shows no sentence, and inquiries from then carry no words. Saving the site there removes the sentences, so after the return save and publish the forms again. Page agents are refused there until the owner saves and publishes once. Erasing a person there also cancels a waiting delivery, but does not say that the sales tool may hold a copy, so erase before the undo or after the return. 0.1.23 still has the older HTML parser. There, broken characters (two unpaired low surrogates in a row) stop an import, make a page already imported with them answer with an error, and in header code do so on every live page. Remove them before the undo. Take no installation archive there while a tool is connected, because 0.1.23 would include the encrypted connection. Repeat the checks on return to 0.1.24.

Retain D1 and separate live storage, installation identity, bindings, keys, settings, branding, original bodies, files, grants and restrictions, consent, approvals, Pause, Stop, withdrawals, revocations, retirements, erasure fences, histories, queues, cursors, audit, receipts and the full migration ledger. Hold writes on discrepancies. Never replay jobs, rewind storage or replace it with an archive.

## 0.1.23 — 2026-12-22

An agent can now carry a small company's website from the first page to the answered inquiry. It can open its own draft in a browser through private 15-minute addresses before anything is public. It sees which page and campaign brought each inquiry, unless the visitor opted out of measurement. With a new owner permission it can email the person who inquired, and with another it can add public pages. It can record that another tool answered, mark spam, take back page copy while newer posts stay live, and work on pages while posts are in progress. verify says since when a revision has been live, and reports leave out spam. Vane counts a form goal only after Pane has stored the message, and analytics now also runs on pages with custom code.

Rehearse on an isolated copy. Before each switch pause intake, uploads, edits, tracking, triage, replies, reviews and agent jobs. Finish in-flight requests. Keep the current Worker, both stores and minute cron available while draining forms and uploads. Reconcile receipts, counts, live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once and avoid deadlines.

From 0.1.22 switch the Worker, assets, helper, guide and native inventory together. No new migration is needed. Keep 0048 recorded. Read Create the first website, Handle inquiries and measure the next change, Answer an inquiry and Maintain a live site in docs/AGENT.md, then refresh discovery with node scripts/pane.mjs --surface. Check status for each grant, a preview address signed out, inquiries, report totals, transfer activity, withdrawals and signed-out delivery before resuming.

Existing tokens cannot reply or add pages. The owner issues a new grant for site:pages and a new token for inquiries:reply. Some existing permissions show or do more. Every page grant can preview its own latest draft. inquiries:read now returns the page, campaign and recorded answers of each inquiry. inquiries:triage can now also mark spam, or replied with the other tool's message ID. Revoke tokens that should not have this. Before resuming, compare the published privacy notice with the current starter, which now says that inbox readers see the page and campaign. Pages already published keep their old text.

These answers differ on purpose. outcomes leaves out inquiries marked spam, so earlier totals can fall. verify returns liveSince. prepare works beside private and published posts. A refused prepare or rollback names the reason or the next step. Vane receives form goals only from the thank-you page, so its count can fall, and none when a form leads to an address that is not a page. On sites with both custom code and analytics, analytics starts to run. Allowing custom code there also allows Google Analytics. Links between pages of a draft stay in the preview.

To undo, repeat the drain. Settle or explicitly cancel dated work, including pending reviews and interrupted plans. Confirm none remains open and wait for the last tick. Restore the complete 0.1.22 bundle from b633335aa5c4dc54e5304b100e4c73ef747f61f8, including its helper. There is no migration to reverse. Added pages stay live and editable, sent replies and statuses stay recorded, and tokens keep their other permissions. 0.1.22 refuses replies, previews and new pages, counts spam in reports again, and ignores revision on pages. Erase a message answered in another tool before the undo or after the return, because 0.1.22 leaves that tool's message ID in Activity. Repeat the checks on return to 0.1.23.

Retain D1 and separate live storage, installation identity, bindings, keys, settings, branding, original bodies, files, grants and restrictions, consent, approvals, Pause, Stop, withdrawals, revocations, retirements, erasure fences, histories, queues, cursors, audit, receipts and the full migration ledger. Hold writes on discrepancies. Never replay jobs, rewind storage or replace it with an archive.

## 0.1.22 — 2026-12-21

In Sites → Agent publishing, the owner can transfer one exact unpublished working draft to another active post grant in the same blog, even after the first grant retires. The successor continues with the existing HTTP helper. Review, scheduling and publishing permissions stay with each grant.

Rehearse on an isolated copy. Before each switch pause intake, uploads, edits, tracking, triage, reviews and agent jobs. Finish in-flight requests. Keep the current Worker, both stores and minute cron available while draining forms and uploads. Reconcile receipts, counts, live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once and avoid deadlines.

From 0.1.21 switch the Worker, assets, helper, guide and native inventory together. No new migration is needed. Keep 0048 recorded. Check node scripts/pane.mjs --surface, private post access for both writers, transfer activity, withdrawals, signed-out delivery and report totals before resuming.

To undo, repeat the drain. Settle or explicitly cancel dated work, including pending reviews and interrupted plans. Confirm none remains open and wait for the last tick. Restore the complete 0.1.21 bundle from 9e508b1fada04ec4855f42a87278da9c6bff04d7. That Worker honors completed transfers but cannot initiate one. Repeat the checks on return to 0.1.22. Use a new explicit transfer to change writers again while the draft qualifies.

Retain D1 and separate live storage, installation identity, bindings, keys, settings, branding, original bodies, files, grants and restrictions, consent, approvals, Pause, Stop, withdrawals, revocations, retirements, erasure fences, histories, queues, cursors, audit, receipts and the full migration ledger. Hold writes on discrepancies. Never replay jobs, rewind storage or replace it with an archive.

## 0.1.21 — 2026-12-21

Pane updates its build tools, web routing, XML parsing and mail development dependencies. The native HTTP commands, grants and publishing rules stay the same.

Rehearse on an isolated copy. Before each switch pause intake, uploads, edits, tracking, triage, reviews and agent jobs. Finish in-flight requests. Keep the current Worker, both stores and minute cron available while draining forms and uploads. Reconcile receipts, counts, live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once and avoid deadlines.

Switch the Worker, assets, helper, guide and native inventory together. There is no new migration. Keep 0048 recorded. Check node scripts/pane.mjs --surface, current authority, private access, withdrawals, live delivery and report totals before resuming.

To undo, repeat the drain. Settle or explicitly cancel all dated work, including pending reviews and interrupted plans. Confirm none remains open and wait for the last tick. Restore the complete 0.1.20 bundle from 215c37026b298445356b23d1b1460571d90d320f. Repeat the checks on return to 0.1.21.

Retain D1 and separate live storage, installation identity, bindings, keys, settings, branding, original bodies, files, grants and restrictions, consent, approvals, Pause, Stop, withdrawals, revocations, retirements, erasure fences, histories, queues, cursors, audit, receipts and the full migration ledger. Keep private reads isolated throughout. Hold writes on discrepancies. Never replay jobs, rewind storage or replace it with an archive.

## 0.1.20 — 2026-12-20

In Sites → Agent publishing, owners can delegate plain text posts for one published blog. The manager can write, edit and submit its own posts. Optional scheduling follows the owner’s review or autonomous policy and verifies the exact published result. Existing tokens gain no permissions.

Rehearse on a restored copy. Before each switch pause intake, edits, triage and agent jobs. Finish in-flight calls and drain queued forms and uploads with the current Worker, D1 and minute cron available. Reconcile receipts and counts. Record live and draft IDs, grants, reviews, human and delegated dates and expiries. Let due work settle once, avoid deadlines and wait for the last tick.

From repaired 0.1.19 apply 0048_post_delegation.sql once through the migration ledger after 0047. Switch the Worker, assets, helper, guide and docs/agent-surface.json together. Check node scripts/pane.mjs --surface and leave the root inventory absent. The new views, role revocation trigger and grant-local write receipts require no backfill.

To undo, repeat the drain on 0.1.20. Settle or cancel every post grant date, including interrupted and pending work. Verify no open dates for these grants and keep their jobs paused. Restore the complete repaired 0.1.19 bundle from 5470cad8c21b99bf3922996e80c3ec86c37ed267. It refuses post grants and cannot execute their dates. Retain D1, live storage, installation identity, bindings, keys, settings, branding, first-run content, histories, queues, cursors, original bodies, consent, approvals, withdrawals, Pause, Stop, grants, revocations, erasure fences, retirements, audit, write receipts and all migrations and ledger entries through 0048. Avoid portable archive replacement.

On return repeat the drain, restore 0.1.20 together and skip applied migrations. Discard cached discovery and refresh status, posts, dates, live revision and signed-out delivery. Confirm Stop, revocations and aggregate totals before resuming. Hold writes on discrepancies. Never replay submissions or publications.

## 0.1.19 — 2026-12-20

Managers can find Pane’s publishing and integration calls in docs/agent-surface.json and check arguments with node scripts/pane.mjs --help. The inventory distinguishes private drafts, owner review, immediate publication, inbox access and aggregate reports. Existing grants and behavior are unchanged.

Rehearse on a restored copy. Before each switch pause intake, edits, triage and agent jobs. Finish calls, drain forms and uploads with the current Worker, D1 and minute cron available, and reconcile receipts and counts. Record live and draft IDs, reviews, human and delegated dates and expiries. Let due work settle once, avoid deadlines and wait for the last tick.

From 0.1.18 switch the bundle together, including the helper, docs and native inventory. No migration. To undo, repeat the drain and restore the 0.1.18 bundle together. Remove cached inventories and use its docs and helper directly. On return repeat the drain, restore 0.1.19 and rediscover commands and current authority before resuming.

Retain D1, live storage, installation identity, bindings, keys, settings, branding, first-run content, histories, queues, cursors for existing jobs, original bodies, consent, approvals, withdrawals, Pause, Stop, grants, revocations, erasure fences, retirements, audit and all migrations and ledger entries through 0047. Avoid portable archive replacement. Verify Stop, access, dates, signed-out delivery and aggregate totals before resuming. Hold writes on discrepancies and never replay submissions or publications.

## 0.1.18 — 2026-12-20

Managers with analytics:read can find published goals and compare campaign visits and conversions over inclusive UTC dates. Both views return up to 100 rows at a time. The original analytics call still returns lifetime results.

Rehearse on a restored copy. Before each switch pause intake, edits, triage and agent jobs. Finish calls, drain forms and uploads with the current Worker, D1 and minute cron available, and reconcile receipts and counts. Record live and draft IDs, reviews, human and delegated dates and expiries. Let due work settle once, avoid deadlines and wait for the last tick.

From 0.1.17 switch Worker, assets and helper together. No migration. To undo, stop paged reads, discard cursors and repeat the drain before restoring the 0.1.17 set together. Its Worker rejects the new queries and its helper rejects the new flags. Allow for large lifetime responses. On return repeat the drain, switch together, skip applied migrations and start again with published goal discovery.

Retain D1, live storage, installation identity, bindings, keys, settings, branding, first-run content, histories, queues, cursors for existing jobs, original bodies, consent, approvals, withdrawals, Pause, Stop, grants, revocations, erasure fences, retirements, audit and all migrations and ledger entries through 0047. Avoid portable archive replacement. Verify Stop, access, dates, signed-out delivery and aggregate totals before resuming. Hold writes on discrepancies and never replay submissions or publications.

## 0.1.17 — 2026-12-20

Owners and admins can prepare more than 12 goals and 32 approved campaign labels across a site. Publication still controls what counts. Each page gets its own goals and the approved public labels. Unknown campaign text stays out of reports.

Rehearse on a restored copy. Before each switch pause intake, edits, triage and agent jobs. Finish calls, drain forms and uploads with the current Worker, D1 and minute cron available, and reconcile receipts and counts. Record live and draft IDs, reviews, human and delegated dates and expiries. Let due work settle once, avoid deadlines and wait for the last tick. From 0.1.16 switch Worker, assets and helper together. No migration.

To undo, first use 0.1.17 to prepare an owner-reviewed compatible latest draft and select compatible live content. Version 0.1.16 rejects saves above 12 goals or 32 labels. Check its editor fields too (2,400 and 2,600 characters). Rolling back live alone leaves the draft unchanged. Preserve expanded revisions but keep them out of edits, restorations, pending approvals and schedules on the older Worker. If compatibility is uncertain, stay on 0.1.17. Repeat the drain before switching back together. Version 0.1.16 cannot count goals from compact proofs or drain their goal references correctly. Compact proofs have no time expiry. Pause new intake and tracking during the switch. Have visitors reload open pages and forms. If old compact proofs may still arrive and counts must be complete, stay on 0.1.17.

Retain D1, live storage, installation identity, bindings, keys, settings, branding, first-run content, histories, queues, cursors, original bodies, consent, approvals, withdrawals, Stop, grants, revocations, erasure fences, retirements, audit and all migrations and ledger entries through 0047. Avoid portable archive replacement. On return repeat the drain, switch together and skip applied migrations. Verify Stop, access, dates, signed-out delivery and aggregate totals before resuming. Review any expanded revision anew before restoring it. Hold writes on discrepancies and never replay submissions or publications.

## 0.1.16 — 2026-12-20

Publishing agents can recover older post and item dates, find open work and inspect missed deadlines. Page through dates or filter by state and exact target. The default still shows the newest 20 requests. Existing grants and publication rules stay in force.

Rehearse on a restored copy. Before each switch pause intake, edits, triage and agent jobs. Finish requests, drain queued forms and uploads on the current Worker with D1 and minute cron available, and reconcile receipts and goals. Record open reviews, whole-site schedules, date IDs and outcomes, human starts and expiries, live revision and signed-out delivery. Let due work settle once, avoid crossing deadlines and wait for the last tick. From 0.1.15 switch Worker, assets and helper together. No migration.

To undo, pause and drain again. Save exact date IDs, source and result references before restoring the 0.1.15 Worker, assets and helper together. It still runs scheduled work but only lists the latest 20 or one known ID. Suspend paged calls there. Retain D1, live storage, installation identity, settings, branding, first-run content, bindings, keys, histories, queues, cursors, Stop, revocations, grants, consent, original bodies, approvals, withdrawals, erasure fences, retirements, audit and all migrations and ledger entries through 0047. Avoid portable archive replacement.

On return repeat the drain and switch together without reapplying migrations. Check Stop, revocations, human and delegated dates, inquiry continuity, live and public delivery. Restart from the newest page and reconcile by ID before resuming. Keep writes paused on discrepancies. Never replay submissions or publications.

## 0.1.15 — 2026-12-20

Owners can let a publisher schedule one submitted post or collection item. Enable scheduling and grant exact targets or whole ID segments with `*`. Human dates take priority. Under review, approval covers one copy and UTC time. Replacements need fresh approval. The Worker rechecks authority at execution and retries interruptions within 15 minutes. Existing permissions and booking reports by rendered revision stay intact.

Rehearse on a restored copy. Keep installation identity, settings, branding and first-run content. Before each switch pause intake, editing, triage and agent jobs. Finish in-flight requests. Keep D1, the current Worker and minute cron available until queued forms and uploads reach zero. Reconcile receipts, attachments and goals. Inventory reviews, whole-site schedules, post and item dates, human starts and expiries. Let intended due work settle once, verify live against signed-out delivery and avoid crossing deadlines. Hold writes and wait for the last tick. From 0.1.14 apply 0047_publisher_dates.sql once through the ledger after unchanged 0046_booking_outcomes.sql. Switch Worker, assets and helper together.

To undo, pause and drain as above on 0.1.15. Resolve or cancel held reviews, queued dates and schedules, including interrupted work. Stop agents, wait for calls and ticks to finish and confirm zero open agent work in Agent publishing and Activity. Recheck live and human deadlines separately. Keep Stop in force on 0.1.14. Before resuming there, revoke date grants because 0.1.14 still honors their publishing and whole-site permissions. Restore the 0.1.14 Worker, assets and helper together. Retain D1, live storage, bindings, signing settings, histories, queues, cursors, consent, original bodies, approvals, withdrawals, Stop, grants, revocations, erasure fences, retirements, audit and all migrations and ledger entries, including 0046 links and triggers and 0047 decisions. Avoid portable archive replacement.

On return, pause and drain again, skip applied migrations and switch together. Verify Stop, revocations, human dates, live revision and public delivery. Compare ordinary, device and current booking outcomes over the same UTC acceptance window, including rendered revisions and untracked counts. Keep writes paused on discrepancies. Never replay submissions or publications or reconstruct links. For a further reversal follow the 0.1.14 recovery instructions below.

## 0.1.14 — 2026-12-20

Agents with reports:read can use `outcomes --bookings current` to count inquiries currently marked booked by campaign, entry revision and rendered form revision. Filter by inclusive UTC acceptance dates and optionally split by device. Booking adds no conversion. This snapshot cannot show historical status or revenue. A null booked count means no tracked inquiries. Always report untracked inquiries alongside partial counts. The report contains no private message data or receipt IDs.

Rehearse on a restored copy. Preserve installation identity, settings, branding and first-run content. Before each switch, pause public intake, editing, triage and agent jobs. Finish in-flight requests. Keep the current Worker and minute cron running with D1 available until queued forms and uploads reach zero. Reconcile receipts, attachments and goal totals. Check human and delegated schedules, allow due work to settle once and avoid crossing publication deadlines. Verify the selected revision against the signed-out page. Hold writes and wait for the last tick to finish. Apply 0046_booking_outcomes.sql exactly once after 0045 through the migration ledger before switching Worker, assets and helper together.

To undo, pause and drain as above. Disable booking queries and restore the v0.1.13 Worker, assets and helper together. Keep 0046 with its triggers, links and ledger entry. Retain D1, live storage, all bindings, keys, histories, consent, original bodies, queues, cursors, approvals, schedules, Stop state, grants, revocations, withdrawals, erasure fences, retirements, audit, migrations and ledgers. Avoid portable archive replacement. Version 0.1.13 status changes and erasures still update linked records. Its new receipts remain untracked.

On return, pause and drain again, skip applied migrations and switch the components together. Verify access, Stop, revocations, schedules, live delivery and ordinary outcomes before reopening. Compare visits, inquiries and rates with both booking and device reports for the same window. Reconcile untracked counts with earlier writes and erasures. If checks disagree, keep writes paused and inspect the queue and migration history. Never replay submissions or reconstruct links from private records.

## 0.1.13 — 2026-12-20

Owners can delegate public form changes, media and site upkeep to page writers. Choose the permissions for each grant and require review or allow autonomous publication. Scheduling needs separate opt-in. A replacement needs its own approval under review. The Worker rechecks authority and the exact revision in a 15-minute UTC window. Separate integration permissions cover private inquiry reading, booking or closing, and aggregate reports. Existing grants keep their scopes and deadlines.

Preserve installation identity, settings, branding and first-run content. Rehearse on a restored copy. Apply 0045_publisher_schedules.sql once after 0044 before switching Worker, assets and helper together.

Before returning to v0.1.12, pause intake, edits and agent jobs. Drain intended schedules or cancel them. Reconcile human schedules separately. Stop agents, revoke affected publishing and integration grants explicitly, settle reviews and wait for calls and ticks to finish. Drain queued inquiries and uploads on the new Worker with D1 available. Check for zero pending work and verify both the live revision and public delivery. Hold writes through the switch.

Version 0.1.12 enforces Stop but cannot run agent schedules or interpret new permissions and ongoing integration access. It shows at most the latest 100 inquiries and supports editing libraries of up to 100 images and 20 PDFs. Select a compatible revision before reversal. Restore the v0.1.12 Worker, assets and helper together. Retain D1, live storage, bindings, signing configuration, histories, grants, withdrawals, consent, erasure records, retirements, audit, both migrations and all ledger entries. Verify live content and deadlines before reopening. Skip applied migrations on return and check Stop and revocations before resuming. The older v0.1.11 warning about ignoring Stop still applies to a further reversal.

## 0.1.12 — 2026-12-20

In Sites, the owner can grant an agent permission to publish public page text, hours and prices. Choose review for each exact revision or allow autonomous publication. Enable rollback separately under the same policy. Grants last 1 to 30 days or until revoked. Existing tokens keep their scopes and expiry. Stop suspends all Pane tokens and cancels pending reviews.

Apply 0044_agent_publishing.sql once after 0043 before switching Workers. To return to v0.1.11, pause intake and agent jobs, use Stop and explicitly revoke all affected grants, including older tokens. The previous Worker ignores Stop. Finish in-flight calls and drain queued inquiries and uploads with the current Worker. Verify the live revision, then restore the previous Worker, assets and helper. Keep D1, live storage, bindings, signing configuration, all migrations and ledger entries, grants and revocations, approvals, audit, consent, erasure records and retirements. Skip applied migrations on re-upgrade and check Stop and revocations before resuming.

## 0.1.11 — 2026-12-20

Agents with reports:read can add breakdown=device to GET /api/pane/outcomes or use --breakdown device with the helper. Compare visits and accepted inquiries by published revision and campaign over inclusive UTC dates. The beacon and submission can come from different devices. A null device marks a gap in coverage. An unknown device means the request could not be classified. Event ratios cannot establish abandonment.

Apply 0043_device_outcomes.sql once after 0042 before switching Workers. To return to v0.1.10, pause intake and let the current Worker drain pending inquiries. Restore the previous Worker, assets and helper, then resume intake. Keep D1, live storage, signing configuration, all migrations and ledger entries, grants, revocations and retirements. Skip applied migrations on re-upgrade. Check split totals against combined reports. Traffic during reversal has no device breakdown.

## 0.1.10 — 2026-12-20

Use GET /api/pane/outcomes or the Pane helper with from and to for inclusive UTC days. Visits count on arrival and inquiries on acceptance. Omit both dates for lifetime totals. Check coverage before comparing rates. Older inquiries remain lifetime-only and mixed traffic can leave rates unknown.

Apply 0042_daily_outcomes.sql once after 0041_rendered_outcomes.sql before switching Workers. To return to v0.1.9, pause intake, drain pending inquiries with the current Worker, restore the previous Worker and assets, then resume intake. Keep D1, live storage, signing configuration, access revocations, both migrations, their tables and the migration ledger. Skip applied migrations on re-upgrade. Reconcile lifetime and dated totals as described in docs/AGENT.md.

## 0.1.9 — 2026-12-20

Use `GET /api/pane/outcomes` with `reports:read` to compare visits and accepted inquiries by published page revision and campaign. The report shows lifetime totals. Older visits keep their counts with an unknown revision. Do Not Track and Global Privacy Control exclude measurements without blocking inquiries.

Apply 0041_rendered_outcomes.sql after 0040 before switching Workers. The two new tables leave the existing visit key intact, so both Worker versions can count visits. To return to v0.1.8, pause intake, drain pending inquiries with the new Worker and restore the previous Worker and assets. Keep D1, both added tables, the migration ledger, live storage and signing configuration. Resume intake after the switch. The older Worker accepts inquiries without recording rendered outcomes. On re-upgrade skip 0041 and compare the visit totals as described in docs/AGENT.md.

## 0.1.8 — 2026-12-12

A paired Business can verify the active Pane owner after setup. Open uses a one-time sign-in link. Mailbox verification stays local to the installation. Contact forms stay closed until spam protection is configured. With rer 0.2.245, preview and demo open directly in the signed-in workspace.

## 0.1.5 — 2026-12-03

Pane declares a read-only smoke operation in `OPERATIONS.json` covering the public website (`/site`), workspace (`/app`) and page list (`/api/pane/pages`), refreshes `src/modules/operator-auth` and wires `mailProofDeployment` in `src/auth.server.ts` so `rer smoke` proves owner mail through the deployed Worker's own operator-auth sender, and updates its `@runeditrun/rer` pin to `0.2.186`. Owner claim via `rer setup --answers` or `rer deploy` now completes `oa_first_run` automatically (unless `RER_REVIEW_FIRST_RUN=1`), so the owner's first sign-in opens `/app` without a pending Finish setup screen. First-run company answers (`src/first-run.json`) now accept safe `http(s)` links (`links`, `offers[].url`, `website`) and `bookingUrl`, publishing a `/site/booking` page, clickable Book online links on Home and Services, and a `Book` navigation CTA. No database migrations.

## 0.1.4 — 2026-12-03

Pane accepts en-AU, AUD and Australia/Brisbane in company answers and publishes the first site using those settings. Schedule forms offer every IANA time zone available in the runtime. No database migrations.

## 0.1.3 — 2026-12-02

Backups taken after Pane published a company's first version restore again: rer 0.2.178 keeps first-run's applied marker out of archives, so `rer import` into an empty installation no longer refuses them. The first-run about line, services and opening hours are optional, so a production deploy does not stop for them; each page says plainly what to ask when they were not given. Also: a draft site from confirmed hours, services and prices; a reviewed Squarespace move-in into a private draft with its old links; accessible FAQ blocks in the visual editor; paired English and Spanish drafts, each approved; posts, collection items and bilingual alternates in site search and the sitemap; section backgrounds from the protected media library; and a readable guided draft form at 390 px. No migrations change; reinstall dependencies and redeploy the existing Worker.

## 0.1.2 — 2026-12-02

Pane's contact form gets its Cloudflare Turnstile widget from rer deploy (rer 0.2.174): under a Business grant the Business makes it for the Worker's own address, with your own Cloudflare token rer makes it (the token needs `Turnstile: Edit`). Until the widget exists the form says plainly that it cannot take messages yet, instead of failing at Send. An agent setting Pane up for a business can give `rer setup` the business's details as `company` in its answers file (name, about line, services, hours, contact): on its first start Pane publishes the five pages from them as the installer's first version, on an installation where nothing was ever published, and setup prints what it applied and assumed. No migrations change; reinstall dependencies and redeploy the existing Worker.

## 0.1.1 — 2026-12-02

Pane installs, verifies and deploys with rer 0.2.164, which never needs `/bin/ps`, so a coding agent's sandbox that refuses process listing no longer stops set-up. No migrations change; reinstall dependencies and redeploy the existing Worker.

## 0.1.0 — 2026-11-27

First release of Pane, with a hosted demo and setup for a Business with or without a mail provider.

- Draft, preview and publish a small business website, and manage its contact inbox.
- Deploy with a configured mail provider or set `MAIL_PROVIDER=none` and use `rer signin` for the owner.
- The hosted demo deploys from the published release tag.

This is the first tagged release. Apply all migrations on new installations and preserve any migration bytes already applied.

## 2026-10-28 — Adobe font status carried from main

Source: main `ddd123a340b811ad2fef47993c1cc2eedffe6bc0`, STYLE-002.

*Status:* partial. Native owner settings retain separate built-in and uploaded heading and body fonts, colors, button shape, page spacing and section background in immutable drafts. Font files are self-hosted with swap display and follow preview, publication and rollback. Adobe web project settings now retain explicit native-owner authorization, project ID and CSS family names; selected fonts load directly from Adobe through its CSS embed in previews and approved revisions. Disconnecting is revisioned and resets Adobe selections, with undo and redo. Gap: authorized Adobe provider access and the uploaded and Adobe heading and body live-render receipt remain unavailable. Conservative default: native owner only, explicit authorization before any preview load, separate publication approval; provider boundaries and scoped delegation remain held under the standing scope policy.

## Unreleased

- Connect Vane and Google Analytics 4 from the site settings: Vane counts page views and goals cookie-free; Google loads only after a visitor allows it, never for Global Privacy Control or Do Not Track. Give icon-only controls tooltips.
- Rebuild the app as the owner-picked phone-first editor: one top bar with the site switcher and Sites, Pages, Inquiries and Moves; the page on a phone with its edit card and not-live card, the desktop preview and the five pages as bricks. Edit one page at a time instead of a pages JSON field.
- Carry the fuchsia homepage look through the Lobby, sign-in, setup, dev sign-in and the published business site; show app times in the viewer's own zone, US style.
- Make the demo Ortega Bakery in San Antonio, from the homepage's records, dated back from today at office hours in San Antonio.
- Fit Pages into one screen from 1240 px wide: the phone runs from the page bar to the brick dock, which stays pinned along the bottom, with the card stack and the desktop preview beside it.
- Offer Approve & publish, not Restore live, on a draft that was never published; restoring is refused for a revision that was never live.
- Name pages by title and path, in dock order, in Visits by page; keep Inquiries times on one line; lay the brick floor as one continuous row.
- Apply Pane's picked window, paper and cerulean style to the run site, account screens, setup and workspace, with self-hosted Noto type.
- Add the static run-site homepage, local run instructions and seven documentation pages rendered from repository Markdown.
- Keep the installed homepage as the shared Lobby and the public business site free of Pane branding.
- Add a gated run-site deployment workflow; deployment stays off until the domain is ready.

## Contract source before 4e8e903fcb5d4b1c99f29788291251412757dd2a

# CONTRACT.md — Pane

Target edition: 16 October 2026. Pane is the owned website builder and CMS a US small business uses instead of Squarespace, Wix or WordPress.com: a visual editor with unlimited pages, responsive templates and brand styles, a media library, CMS collections and a blog, custom domains on fast hosting, a full search toolkit, forms that route leads to a person and a CRM, and booking, checkout and newsletter blocks handed to the products that own those jobs. Agents build the site from verified business facts and keep it current, discoverable and converting.

This is a target contract: it describes the product Pane is being built towards and marks how close the current code is. Every clause has a stable ID, states the behavior a buyer gets and names the acceptance evidence that proves it through a public door (a route, a command, the built site or a browser journey). The [Status](#status) table judges each clause `done`, `partial` or `missing` from the code and tests at one commit. A clause is not accepted until its acceptance evidence runs; code presence is not acceptance. [ACCEPTANCE.md](ACCEPTANCE.md) lists every clause's acceptance journey with its status.

Missing implementation never reduces this target: provider apps, native mobile apps, domain and DNS automation and third-party connectors are engineering work recorded as clauses.

## Product target — 16 October 2026

| | |
| --- | --- |
| Category | Small-business website builder and CMS |
| Incumbents a buyer switches from | Squarespace, Wix, WordPress.com |
| Up-and-comers it must also beat | Framer, Webflow, Durable |
| First buyer | The owner or marketing generalist of a 1 to 50 person US local or professional-service business (a restaurant, salon, trade, clinic, studio or practice) moving a site from an existing website platform; costs in USD on the buyer's own Cloudflare account, with no per-feature upsells |
| What switching means | Their pages, posts, collections, media and old URLs arrive with an explicit list of what did not map; their domain moves without breaking their email; every daily job (editing, publishing, blogging, answering enquiries, taking bookings, reading results) has a Pane equivalent; their CRM, booking, checkout, newsletter, analytics and search accounts plug in; and they can leave with open-format exports |

A buyer replacing an incumbent needs the whole job, so the target is the whole job:

- **Build visually.** Unlimited pages with folders, clean URLs and an editable not-found page, a section and block editor with grid placement, column ratios, section backgrounds (image, color, video), spacing and image cropping, a separate phone layout, galleries with lightbox, menus with social icons, reusable components, pop-ups, autosave, page status and review, custom code, a coming-soon gate, accessible output, a trash with single page and post restore and a full block catalog whose text carries heading levels, formatting, lists and links to pages, anchors, files, URLs, email, phone and text messages (`PAGE-001` to `PAGE-015`), on responsive templates with site-wide brand styles that survive a template switch (`STYLE-001` to `STYLE-004`), with a media library that optimizes images and embeds video and maps (`MEDIA-001` to `MEDIA-004`).
- **Publish content.** CMS collections for services, team, projects, testimonials, locations, FAQs and menus with template pages, lists, a blog whose posts and rich-text fields use the same block editor as pages, moderated comments, an events calendar, scheduling, RSS and podcast feeds, CSV import and site search (`CMS-001` to `CMS-011`), always through immutable revisions, preview, approval and one-action rollback (`PUBLISH-001` to `PUBLISH-004`).
- **Be found.** A custom domain at apex and `www`, plus alias domains, with managed HTTPS that keeps the business's email working, mailboxes and registrar email forwarding alike, fast edge hosting that survives an admin outage, updates without plugin upkeep, a visible USD running cost and an install from the browser with no terminal (`DOMAIN-001` to `DOMAIN-005`, `HOST-001` to `HOST-005`); titles, descriptions, redirects, sitemap, canonical URLs, local-business structured data, social cards, Search Console, Bing, Google Business Profile and multilingual sites with `hreflang` (`SEO-001` to `SEO-010`).
- **Turn visitors into business.** Forms with spam protection, email notification and reply, acknowledgments, CRM routing to Orbit or HubSpot, enquiry ownership and follow-up, Google Sheets export and consent capture (`FORM-001` to `FORM-008`); booking, checkout, newsletter and automation connections with a health panel (`LINK-001` to `LINK-005`, `API-001`); traffic, conversion goals, Vane or GA4, Meta Pixel and Google Ads conversions on those goals and a monthly report (`STATS-001` to `STATS-005`); form-triggered and scheduled automations, social sharing and problem alerts (`AUTO-001` to `AUTO-004`).
- **Run it as a team, anywhere.** Owner, admin, editor, author, inbox and reporting roles, delegated publishing, designer handover, passkeys and two-step sign-in and a full activity log (`ACCESS-*`, `ROLE-001` to `ROLE-004`, `AUDIT-001`); a phone-ready workspace and native iOS and Android owner apps (`MOBILE-001`, `MOBILE-002`).
- **Move in and out.** Imports from hosted and self-hosted WXR publishing platforms, XML-export and crawl-only site builders, collection-based and design-first visual site builders, and AI-generated site builders with a migration report, URL map, comments, events, enquiry and subscriber history and verified cutover (`MOVEIN-001`, `IMPORT-001` to `IMPORT-007`); open-format exports, backups, person-level privacy requests, US policy starters, security headers and US defaults (`BACKUP-001`, `ERASE-001`, `EXPORT-001`, `PRIV-001` to `PRIV-004`, `LOCALE-001`).
- **Let AI and agents do the work.** AI drafts a whole site from business facts, assists writing, alt text and translation, suggests search fixes and edits collections in bulk (`AI-001` to `AI-004`); agents interview the owner, keep facts current, prove enquiries reach a person, recover lost search traffic, measure changes against real leads, migrate platforms and follow up enquiries, all under owner control and a USD budget (`AGENT-001` to `AGENT-008`).

### Neighboring products stay separate

Pane is one product: the website. Where the market sells a neighboring product separately, Pane connects to it and does not rebuild it; when the neighbor is a Run Edit Run sibling, Pane links to that sibling first and to the US incumbent second.

| Job | Owned by | How Pane meets it |
| --- | --- | --- |
| CRM, contacts and sales pipeline | [Orbit](https://github.com/just-every/run-orbit) (or HubSpot, Pipedrive) | Lead routing from forms with delivery state (`FORM-005`); facts for agents (`AGENT-001`, `AGENT-002`) |
| Appointment booking | [Dial](https://github.com/just-every/run-dial) (or Calendly, Acuity Scheduling) | Booking blocks and booking conversions (`LINK-001`) |
| Online store, cart and checkout | [Stall](https://github.com/just-every/run-stall) (or Squarespace Commerce, Shopify, Stripe Payment Links, PayPal) | Product blocks and buy buttons that hand off checkout (`LINK-002`) |
| Paid memberships and subscriptions | [Nectar](https://github.com/just-every/run-nectar) or Stall (or Stripe Billing) | Member-only pages check access (`PAGE-011`); billing stays with the provider |
| Email marketing and newsletters | [Mango](https://github.com/just-every/run-mango) (or Mailchimp, Kit) | Signup blocks and pop-ups, consent, new-post sends and subscriber import (`LINK-003`, `FORM-008`, `CMS-006`, `PAGE-013`, `IMPORT-007`) |
| Web analytics | [Vane](https://github.com/just-every/run-vane) (or Google Analytics 4) | Built-in counts and goals plus a connection (`STATS-001` to `STATS-003`); ad conversions to Meta and Google Ads (`STATS-005`) |
| Standalone forms and surveys | [Pencil](https://github.com/just-every/run-pencil) (or Typeform, Jotform) | Pane builds site forms (`FORM-001`); multi-step surveys and quizzes embed from Pencil |
| Help desk and live chat | [HappyToHelp](https://github.com/just-every/run-happytohelp) (or Zendesk, Intercom) | Enquiry follow-up only (`FORM-006`, `AGENT-007`); support queues and chat widgets embed from HappyToHelp |
| Workflow automation across apps | [Crank](https://github.com/just-every/run-crank) (or Zapier, Make) | Signed webhooks and published triggers (`LINK-004`) |
| Observability | [Porthole](https://github.com/just-every/run-porthole) (sibling seed) | Observability stays with Porthole |
| Uptime monitoring | [Uptime](https://github.com/just-every/run-uptime) (or UptimeRobot) | Problem alerts hand external checks to Uptime (`AUTO-004`) |
| Team chat | [Nook](https://github.com/just-every/run-nook) (or Slack, Microsoft Teams) | Enquiry and review notifications (`AUTO-001`) |
| Restaurant reservations | [Placemat](https://github.com/just-every/run-placemat) (or OpenTable, Resy) | Embedded through the booking and custom embed blocks (`LINK-001`, `PAGE-008`) |
| Class schedules for studios | [Strap](https://github.com/just-every/run-strap) (or Mindbody) | Embedded through the booking and custom embed blocks |
| File storage | [Chest](https://github.com/just-every/run-chest) (or Google Drive) | Media is Pane's own (`MEDIA-001`); shared drives stay in Chest |
| Workforce sign-in | [Auth](https://github.com/just-every/run-auth) (or Okta, Microsoft Entra ID) | Optional identity provider for the workspace through Base's native sign-in |

Observability stays with [Porthole](https://github.com/just-every/run-porthole); external uptime checks stay with Uptime (`AUTO-004`).

A business phone system has no sibling; Pane links phone numbers for click-to-call and counts the clicks (`STATS-002`) and does not route calls.

### How to read this contract

- **Published clauses** are the `- **ID — Title.**` bullets in [Released guarantees](#released-guarantees). The previous contract and ACCEPTANCE.md already promised them; this edition gives them IDs and keeps every guarantee, widening only where a target clause names the change.
- **Target clauses** are the `#### ID — Title.` headings in [Target clauses](#target-clauses), and **push-further clauses** are those in [Push further](#push-further). They are binding product requirements; each carries its status beside it.
- **Status** is judged from the code and tests at commit `3b35726211c3a5ac20eeba8b0f8b82b37d2995d4` (27 October 2026). `done` means the behavior ships and a cited test or journey exercises it; `partial` means some of it ships, or it ships without a test; `missing` means there is no implementation. Status is a build-planning judgment, not acceptance.

## Target amendment — 16 October 2026

The owner directed on 16 October 2026 that every seed's contract describe a genuine competitor to its category's incumbents. This amendment records how the target changes the released promises. It removes no guarantee and renames nothing.

- **The five-page ceiling goes.** The released contract fixed "the complete five-page snapshot"; revisions now hold the whole site, whatever it contains (`PUBLISH-001`, `PAGE-001`).
- **The business site moves to its own domain root.** It stays served at `/site` on the installation origin until `DOMAIN-001` and `HOST-001` are met; then `/site` redirects to the primary domain.
- **The released exclusions become targets.** The first release excluded custom domains, a shop, bookings, payments, email delivery, external provider calls and a template marketplace. Each is now a target clause: domains (`DOMAIN-*`), checkout and bookings handed to Stall and Dial (`LINK-001`, `LINK-002`), email delivery (`FORM-003`, `FORM-004`), provider connections (`FORM-005`, `LINK-*`, `SEO-007`, `SEO-008`, `STATS-003`) and templates (`STYLE-001`). Pane still never holds card details or registers domains itself (see [Honest boundaries](#honest-boundaries)).
- **Publishing can be delegated.** Owner approval stays the default; the owner may delegate publishing to named people under `ROLE-002`, and every approval is still recorded (`PUBLISH-003`).
- **Erasure widens from one message to one person** (`ERASE-001` → `PRIV-002`), keeping the backup fence.

Security consequences:

- **Third-party code on the live site** (embeds, custom code, analytics) is confined to the live site's origin and policy; it never runs on workspace pages, and the workspace never shares cookies with it (`PAGE-008`, `PRIV-004`).
- **Provider credentials** (Cloudflare API tokens, CRM and booking keys, Search Console and Google Business Profile grants, mail relay keys, webhook signing secrets) are installation secrets: stored server-side only, never sent to the browser, excluded from exports and restored archives, and rotated from the connection panel (`LINK-005`).
- **Uploaded media and form files** are untrusted. They are stored privately, served with a download disposition unless they are images Pane has re-encoded, and size and type limited (`MEDIA-001`, `FORM-001`).
- **Agents** act only through the same server permissions as people, under budgets, and every action is logged (`AGENT-008`, `AUDIT-001`).

## Released guarantees

These clauses restate what the previous contract and first-release acceptance promised. They still hold; where the target widens one, the clause names the target clause.

### Sign-in, roles and authority

- **ACCESS-001 — Server-side role authorization.** Native operator sessions authorize every private handler, including direct API and command-helper calls, never only a route guard. Owners publish, roll back and erase messages; owners and admins prepare, preview and import; members read the workspace. A deactivated operator loses access at the next request. Target roles (`ROLE-001`) extend this table; none of them bypasses the server check. **Acceptance evidence:** Sign in as owner, invite and confirm an admin and a member, then call `/api/pane` routes signed out, as each role and after deactivating the admin. Signed-out calls get 401, a member is refused prepare, an admin is refused publish, and the deactivated admin gets 401 with no write.

- **ACCESS-002 — Canonical-origin mutations.** Every private mutation and every public form or visit post requires the installation's canonical origin; a cross-origin request is refused before any write. **Acceptance evidence:** Post a prepare request and a contact message with a foreign `Origin` header and see 403 with no new revision or message.

### Revisions and publication

- **PUBLISH-001 — Immutable complete revisions.** A revision holds the complete site snapshot and its SHA-256. It is never edited after it is created. As the target editor, collections, navigation, styles and media arrive (`PAGE-*`, `CMS-*`, `STYLE-*`, `MEDIA-*`), the snapshot grows to hold all of them, so a revision always reproduces the whole public site. **Acceptance evidence:** Prepare two revisions, read them back through `/api/pane` and compare their snapshots and hashes; neither changes after a later prepare, publish or rollback.

- **PUBLISH-002 — Private draft preview.** An owner or admin previews any revision before it is live, at its own private URL, with an explicit draft banner and contact sending disabled. Signed-out visitors are sent to sign in and members are refused. **Acceptance evidence:** Open a revision's preview signed out (redirect to sign-in), as a member (403) and as an admin (the draft's pages with the banner).

- **PUBLISH-003 — Owner-approved atomic publication.** Publication selects one revision as live and records the owner's approval (actor, revision, time) in one atomic write. An admin can prepare but cannot publish unless the owner delegates that right under `ROLE-002`. **Acceptance evidence:** As owner, publish a prepared revision; every public page serves it and the approval record names the owner and revision. As admin, publishing is refused.

- **PUBLISH-004 — One-action rollback.** The owner restores any earlier immutable revision as the live site in one action, and the rollback is recorded like a publication. **Acceptance evidence:** Publish a change, roll back to the first revision, and see the public site lose the change and the approval record gain one rollback entry.

### Contact inbox and visit counts

- **INBOX-001 — Durable, escaped and idempotent contact submissions.** A visitor's contact message is stored once per submission key, so a retried post never creates a duplicate, and it is shown escaped in the workspace. An erased submission key cannot be replayed into the inbox. **Acceptance evidence:** Submit the same contact form twice with one key and see one inbox message; submit a name containing markup and see it escaped in `/app`.

- **VISIT-001 — Cookie-free aggregate visit counts.** Live page views store only a day and path count. No cookie, identifier or address is stored, previews are not counted, and a browser sending Do Not Track or Global Privacy Control is not counted. **Acceptance evidence:** Post a visit with `DNT: 1` and one without; the page's count rises by exactly one and no visitor record exists.

### Move-in, backup and erasure

- **MOVEIN-001 — Reviewed static-site move-in with guarded undo.** An owner or admin dry-runs the documented static-site JSON through Base's import kit, approves the plan's fingerprint and imports an unpublished draft. Undo reverses an unchanged, unpublished import and keeps its journal; undoing a published import is refused. **Acceptance evidence:** Dry-run the fixture, apply with a wrong fingerprint (refused), apply with the reviewed one, confirm the live site is unchanged, undo as a member (refused) and as an admin (undone, journal kept).

- **BACKUP-001 — Export and restore into an empty installation.** The owner exports installation data and restores it into an empty installation; the live revision, history and import journals come back. **Acceptance evidence:** Export a populated installation, restore it into a fresh empty D1 and read the live revision and import jobs.

- **ERASE-001 — Message erasure fenced against old backups.** The owner erases a contact message. The erasure commits with the portability fence in one batch, so a backup taken before the erasure cannot restore the message and the same submission cannot be replayed. **Acceptance evidence:** Erase a message as admin (refused) and as owner, replay its submission (not stored), then restore an older archive with the later journal and see it refused.

### Operation and presentation

- **HEALTH-001 — Deployment health and unknown paths.** `/health` identifies the Worker deployment (source, fingerprint, version) and unknown paths return 404. **Acceptance evidence:** Read `/health` on a local and a deployed Worker and compare its deployment fields with the deploy record; request an unknown app path and an unknown site page and see 404.

- **DEPLOY-001 — Install on the owner's Cloudflare account.** `rer deploy` installs the Worker, D1 database and migrations on the owner's own Cloudflare account and checks health; the owner pays Cloudflare directly in USD. **Acceptance evidence:** Run `rer deploy` against a test Cloudflare account, see migrations applied and `/health` match, then remove the deployment.

- **RUNSITE-001 — Public run site and documentation.** The public run site is a static build of the picked Pane homepage, `/run` and the Markdown guides, with no installation sign-in links. **Acceptance evidence:** Build with `rer build --site`, open `/`, `/run` and every linked `/docs` page (200) and an unknown path (404).

- **LOBBY-001 — Shared Lobby, workspace and theme.** The installed `/` is the shared Lobby; `/app` keeps its anchored workspace sections; the fuchsia (`--pn-fuchsia: #f5026f`, with `--pn-action: #e8176e` actions) and self-hosted Figtree theme is shared across `/`, `/signin`, `/setup` and `/app`. **Acceptance evidence:** Open `/`, `/signin`, `/setup` and `/app` at 1440 and 390 wide and see the shared theme, the workspace anchors and no horizontal overflow.

- **PRESENT-001 — Labeled previews and unbranded live pages.** Previews use the business site's typography with an explicit draft banner. Live business pages carry the business's name only: no Pane branding in the page, title, footer or metadata. **Acceptance evidence:** Open a preview and see the banner; open every live page and find no Pane name or mark in the HTML, including `<title>`.

## Target clauses

The whole job a Squarespace, Wix or WordPress.com buyer needs on the day they switch. Each clause states the behavior, its acceptance evidence and its current status.

### Pages and the visual editor

#### PAGE-001 — Unlimited pages, folders and clean URLs.

An editor adds, renames, reorders, hides and deletes any number of pages, groups them in folders, and sets each page's clean URL slug. The home page is chosen, not fixed. Deleting or renaming a published page offers a redirect (`SEO-002`). The five-page ceiling is removed; the five starter pages become a template (`STYLE-001`). The not-found page is an ordinary editable page (heading, text, search box, links, any section) that the live site serves for every unknown URL with HTTP status 404.

**Acceptance evidence:** Create 40 pages in three folders through the editor, rename two slugs, delete one, publish, and open every URL; renamed and deleted pages answer 301 to the chosen targets, and the revision snapshot holds all 40. Edit the not-found page, publish, request an unknown URL and see the edited page with status 404.

*Status:* done. Stable page identities and immutable whole-site revisions support any page inventory, folders, clean nested URLs, ordering, hiding, chosen home and deletion. Deleted entries retain their content in the snapshot. Retired published URLs offer explicitly accepted redirects before publication. The chosen not-found page uses the ordinary page renderer for heading, text, search box, links and embeds, with HTTP 404; PAGE-002 and PAGE-014 inherit that renderer for future sections. The organizer uses PAGE-006 autosave, five-step undo/redo, durable reopen and explicit conflict comparison/copy/latest selection.

#### PAGE-002 — Visual section and block editor with layout controls.

Pages are built visually from sections (hero, text, image, gallery, columns, list, testimonials, pricing, FAQ, contact, map, call-to-action) and the blocks inside them, drawn from the block catalog of `PAGE-014`, whose text blocks carry the headings, formatting, lists and links that clause states. An editor adds, moves by drag or keyboard, duplicates and deletes sections and blocks, and edits text in place on the page as it will look. New sections and blocks start from the site's styles (`STYLE-002`), and the editor then controls the layout of each one: blocks are placed and resized on a 12-column grid (column span, row placement, overlap order) with left, center or right alignment and vertical alignment; a columns section sets its column ratio (for example 1:1, 1:2, 2:1 or 1:1:1) and gap; each section sets its background (a color from the palette or any hex color, an image with a focal point and overlay opacity, or a muted looping background video from the media library or a YouTube or Vimeo link, with a still image shown while it loads, under reduced motion and on data saver), its minimum height (auto, small, medium, large or full screen) and its top and bottom padding; and an image block is cropped to a chosen aspect ratio (original, 1:1, 4:3, 3:2, 16:9 or free) around its focal point (`MEDIA-003`). Every control is reachable by keyboard and every override can be reset to the style default.

**Acceptance evidence:** Build a services page with a 2:1 columns section, an image block cropped to 4:3, a block spanning columns 2 to 7 and right-aligned, a section with an image background and focal point, a section with a background video and a section with a hex background color and large padding, using drag and keyboard on a phone and a desktop browser; then publish. A browser test reads every block's bounding box in the editor canvas and on the live page at 1440 and 390 wide: each box matches in position and size within 2 CSS pixels, and a screenshot comparison of canvas and live page differs in no more than 0.5% of pixels (editor chrome masked). Under `prefers-reduced-motion` the video section shows its still image.

*Status:* partial. A focused visual canvas extends the approved Pages editor without replacing its composition. Editors add, duplicate, delete and reorder text sections and text blocks, edit text in place, set twelve-column placement, row and overlap order, horizontal and vertical alignment, column ratios and gaps, hex backgrounds, minimum height and padding, and reset local layout overrides to the existing theme defaults. The canvas and live page import one section renderer. Immutable revisions retain stable identities and reading text; the existing autosave, undo, redo, retained conflict copy and explicit latest-version selection apply. Native text canvas and live block boxes match within two CSS pixels at 1440 and 390; the chrome-masked native content screenshots differ by no more than 0.5%. Native raster image blocks now support original, square, 4:3, 3:2, 16:9 and free aspect ratios, bounded focal points and reset without changing the retained pixels. Gap: media-library integration, image backgrounds and overlays, background video with loading, reduced-motion and data-saver stills need MEDIA-001 and MEDIA-003 or MEDIA-004. The native canvas now retains structured inline formats, nested lists, large and small paragraphs and justified text through the shared renderer. The full PAGE-014 catalog and destinations, all section presets, touch-gesture drag proof, STYLE-002 owner-configured site defaults and full media-page geometry and screenshot parity remain unproved. PAGE-002 stays partial.

#### PAGE-003 — Navigation menus, header and footer.

The owner edits the main menu (order, labels, dropdown groups, external links, a call-to-action button), a footer with business details and secondary links, and a mobile menu. Hidden pages stay out of menus. The header and footer can each show social icons linking to the business's Facebook, Instagram, LinkedIn, X, YouTube, TikTok, Yelp and Google Business Profile pages, entered once in the brand kit (`STYLE-004`), each with an accessible name.

**Acceptance evidence:** Build a menu with two dropdowns, an external link and a Book button, hide one page, add Instagram, Facebook and Yelp links to the brand kit with icons in header and footer, publish, and use the menu and icons with a mouse, keyboard and a 390-wide phone; each icon link has an accessible name and opens its profile.

*Status:* done. Revisioned menus support ordered labels, dropdown groups, external links and CTA buttons; footer details/secondary links and mobile disclosures share the published snapshot. Hidden pages leave every menu. Brand-kit social profiles are entered once and rendered as named icons in both header and footer; STYLE-004 image uploads and SEO-005 sameAs inherit these fields.

#### PAGE-004 — Reusable sections and global components.

An editor saves a section as a reusable component (an announcement bar, a contact block, a promotion). Changing it once updates every page that uses it, in the next revision, and the editor shows where it is used.

**Acceptance evidence:** Place one component on five pages, edit it once, preview all five changed, and detach one copy that then stays unchanged.

*Status:* done. Editors save a validated section or the current page text as a reusable component with a stable identity. Linked placements resolve in each new immutable site revision, the editor lists every page using the component, and detachment retains an independent section snapshot. Component text uses the existing autosave, undo, redo and conflict boundary. Shared changes require whole-site approval; old revisions remain unchanged. PAGE-002 retains its separate visual-canvas and media obligations.

#### PAGE-005 — Device previews and a separate mobile layout.

The editor and preview switch between desktop, tablet and phone widths. Pane derives a phone layout automatically by stacking each section's blocks in reading order; the editor can then arrange the phone layout separately (move, resize and reorder blocks on the phone grid, change a section's height and padding, hide a block or section on phones) without changing desktop, and changes on desktop never move an arranged phone block. The editor marks which blocks have phone overrides and can reset them.

**Acceptance evidence:** Preview a draft at 1440, 768 and 390 wide from the editor; in the phone view move a block above another, resize a block, reduce a section's padding and hide one section; publish. On the live page the section is absent at 390 and present at 1440, and a browser test reads block bounding boxes in the editor's phone view and on the live page at 390 wide (and the desktop view and live page at 1440) and finds each within 2 CSS pixels in position and size; the desktop layout is unchanged from before the phone edits.

*Status:* done. The native canvas provides real desktop, tablet and phone widths. Phone blocks start stacked in stored reading order; explicit phone geometry, section height, gap and padding, visibility, indicators and reset are independent. Arranging phone blocks snapshots their section geometry, so later desktop spacing and height edits preserve that arrangement. The shared renderer and responsive reading order keep editor and live geometry within two CSS pixels at both acceptance widths.

#### PAGE-006 — Autosave, undo and safe concurrent editing.

Edits save as a draft continuously, an editor can undo and redo within a session, and two editors on the same page never silently overwrite each other: the second sees the other's change and merges or keeps their own copy. Every future page or body editor introduced by `PAGE-001`, `PAGE-002` or `CMS-011` inherits these requirements before it ships.

**Acceptance evidence:** Edit, close the tab and reopen to find the draft kept; undo and redo five steps; edit one page from two browsers and see the conflict surfaced, never lost.

*Status:* done. The page editor automatically prepares immutable drafts, keeps a session undo/redo history, and compares the opened revision atomically before saving. Conflicts retain the current fields, show the newer version and offer a merged draft, a downloaded copy or the latest draft. New editor doors introduced by `PAGE-001`, `PAGE-002` and `CMS-011` inherit this obligation before they ship.

#### PAGE-007 — Page status and review requests.

Each page and post carries draft, needs review, scheduled or published status. An editor sends a page for review; the owner (or a delegated publisher, `ROLE-002`) approves it from the workspace or a notification. Publishing one page leaves other unfinished drafts unpublished, while every publication still creates an immutable whole-site revision (`PUBLISH-001`).

**Acceptance evidence:** Edit two pages, send one for review, approve and publish only that one, and see the other stay draft while the revision history records the publication.

*Status:* partial. Current pages have draft, needs-review and published states. Editors request review of exact immutable page content; only the owner approves a selected page. A new immutable whole-site live revision starts from the previous live site, while a separate draft retains every unrelated edit. Stale content and concurrent approvals are refused. Gap: scheduled page publication, post states and review, delegated publishing and notification approval through ROLE-002 remain unimplemented. URL and shared organization changes still use explicit whole-site approval with reviewed redirects.

#### PAGE-008 — Custom code, embeds and CSS.

An owner adds custom CSS, an HTML embed block, site-wide header and footer code (for example a verification tag) and per-page header code on any page, including a form's or booking's thank-you page (for example a Google Ads conversion snippet). Custom code can subscribe to Pane's goal events (`STATS-002`) through a documented `pane:goal` browser event carrying the goal name and value, so a hand-written tag fires on a lead rather than a page view. Custom header code is marked third-party and waits for consent under `PRIV-001`. Embeds run sandboxed under a per-site content security policy the owner sees, and nothing they add can reach the workspace or a session.

**Acceptance evidence:** Add a custom CSS rule, an embed block, a site-wide header verification tag and per-page header code on a quote form's thank-you page; see the per-page code only on that page, see a listener on `pane:goal` receive the quote-form goal when the form is submitted, and see custom code not run before consent or under GPC; see them live, see the policy list the embed's host, and see the embed unable to read workspace cookies or call `/api/pane`.

*Status:* done. Native owners author revisioned site CSS, HTML, header and footer code and page header or HTML code. Only an explicitly approved immutable live revision can execute it. Third-party HTML and scripts run in an opaque sandbox with outbound connections, forms and nested frames denied; the live CSP authorizes only the exact approved inline script and style hashes. Consent also applies resource-free CSS to the live document and copies inert verification metadata into its header. Workspace and preview documents stay inert. The shared pane:consent:analytics browser choice controls activation; no choice means off, GPC and DNT override saved grants, and withdrawal removes the active frame, CSS and metadata and clears analytics cookies in the open session. The sandbox receives pane:goal with the public goal name and numeric occurrence value 1; form events arrive on the accepted thank-you view, including a configured page redirect, without sending answers or identity. Permissions Policy remains camera=(), microphone=(), geolocation=() for every nested frame; no allow attribute delegates a feature. Approved by ct (25 October 20:55Z): native owner-only authoring, deny by default, audited immutable approval, live-only opaque execution, no automatic outbound action, no external custom scripts or resource-loading CSS. Published code is never edited in place: every change creates a new immutable draft and needs a new explicit approval. The opaque sandbox cannot read cookies, local or session storage, other frame documents or visitor identity. The owner can revoke an approval in Publication settings; the live page is unavailable on the next request, including isolated live storage, and a revoked revision cannot be restored or republished. Revocation remains in the activity log; restoring delivery requires a new draft and explicit approval. Third-party tag and pixel marketplace with per-tag consent categories is provided separately by PAGE-017. PRIV-001 and STATS-005 inherit this gate and immediate withdrawal duty.

#### PAGE-009 — Accessible output by default.

Published pages meet WCAG 2.2 AA by default: images need alt text (or an explicit decorative mark) before publishing, headings are in order, colors in styles meet contrast, forms are labeled, everything works by keyboard, and a skip link is present. The editor warns before publishing a page that fails.

**Acceptance evidence:** Run axe and a keyboard pass over every template and a populated site at 1440 and 390 wide with zero serious violations; try to publish an image without alt text and see the warning.

*Status:* done. All seven current starters and populated native canvas output pass the cited axe and keyboard journey at both acceptance widths. Native raster uploads retain explicit alternative text or a decorative choice; whole-site publication, isolated live publication and selected page approval refuse missing image descriptions. Imported images preserve a missing description rather than inventing a decorative choice. Draft warnings identify heading order, phone-hidden parent headings and section contrast before approval. Published form actions use the existing darker brand token for AA contrast. Responsive DOM reading order follows the active grid. MEDIA-001, MEDIA-002, PAGE-014, STYLE-002 and CMS-011 inherit these image-description, semantic, contrast, keyboard and output checks when their additional authoring doors ship.

#### PAGE-010 — Duplicate pages and starter layouts.

An editor duplicates a page or starts one from a starter layout (landing page, service detail, team, menu, pricing, FAQ, location) that already uses the site's styles.

**Acceptance evidence:** Create a page from each starter layout and one duplicate, publish, and see each use the site's fonts and colors.

*Status:* done. Seven editable starters cover landing, service detail, team, menu, pricing, FAQ and location pages. Duplication gives the copy a fresh identity and address while preserving its content. All use the existing shared site font and color rules; the organizer retains autosave, undo and conflict safety.

#### PAGE-011 — Password-protected and member-only pages and site.

The owner protects a page or folder with a password, or limits it to signed-in site members. Pane checks native member access on every request and never serves protected content in the public cache. Paid membership connection to Stall or Nectar remains a separate obligation (`PAGE-016`, `LINK-002`). Before launch, or during a rebuild, the owner can put the whole site behind a site-wide password or an editable coming-soon page (with an optional signup block, `LINK-003`); the gate answers `noindex`, and the workspace and preview links keep working.

**Acceptance evidence:** Protect a folder with a password and another with member sign-in; signed-out requests see the gate, the right password or member sees the page, and no cached response leaks it. Turn on the coming-soon page: every live URL shows it with `noindex`, the site password opens the site, preview still works, and turning it off restores the published site.

*Status:* done. Page and folder passwords, explicitly admitted native members, private no-store delivery, protected search and sitemap exclusions, editable coming-soon and site-password gates, preview bypass and disabling are proved. Approved ct semantics (25 Oct 18:50Z): only the native owner configures access; admission is an explicit allowlist of active invited native accounts checked on every request. Unadmitted and inactive accounts are refused beside an admitted active account; removal or deactivation takes effect on the next request. The owner is not admitted automatically; owner preview works without changing member state. No paid entitlement is inferred. Password proofs expire after one hour and rotation invalidates earlier proofs. Paid-access connection remains missing in PAGE-016; Pane never rebuilds billing. LINK-003 owns the optional coming-soon signup.

#### PAGE-012 — Gallery blocks with grid, slideshow and lightbox.

A gallery block shows images from the media library as a grid (column count and gap set per device), masonry, a slideshow or a carousel, with captions, an optional click-to-enlarge lightbox (keyboard and swipe navigation, focus kept inside, Escape closes) and per-image links. Galleries reuse the image optimization of `MEDIA-002` and lazy-load beyond the first screen.

**Acceptance evidence:** Build one gallery of 24 images in each layout, open the lightbox and move through it by keyboard and swipe, set three columns on desktop and one on phones, and see each layout on the live site at 1440 and 390 wide with no layout shift and a passing accessibility run.

*Status:* done. Native galleries select revision-owned library images and reuse the approved responsive renditions without exposing retained uploads. Grid, masonry, slideshow and carousel layouts carry captions, per-image links, independent desktop and phone columns and gaps, and an optional lightbox. Keyboard and real touch navigation, focus containment, Escape and focus return are proved at 1440 and 390 with 24 images in every layout, stable loading geometry, zero gallery cumulative layout shift and zero serious or critical axe violations. Gallery editing inherits immutable autosave, undo, redo, reopening and conflicts; public image delivery inherits the current page gate and immediate revocation. The native library is bounded by the existing whole-draft image budget. MEDIA-001 retains its separate file, organization and Unsplash obligations.

#### PAGE-013 — Promotional pop-up and announcement bar.

The owner shows a promotional pop-up (newsletter signup, offer or announcement) and an announcement bar. The pop-up opens after a delay, a scroll depth or exit intent on desktop, on chosen pages only, at most once per visitor per chosen number of days (remembered without cookies, in the visitor's browser storage), and never on the first screen of a phone visit in a way that hides content. It is an accessible dialog (focus trapped, Escape and a visible close button), and it can be scheduled (`CMS-005`).

**Acceptance evidence:** Configure a newsletter pop-up after 10 seconds on two pages with a seven-day frequency cap and exit intent on desktop; see it appear on those pages only, not again within seven days, and close by keyboard; on a 390-wide phone see no full-screen interstitial on arrival; schedule an announcement bar and see it appear and expire on time.

*Status:* partial. Owner-approved offers and announcements now use chosen-page pop-ups with delay, scroll and desktop exit triggers, a site-wide browser-storage frequency cap, a focus-contained native dialog, keyboard dismissal and scheduled windows. Phone visitors must scroll beyond their first screen; the dialog is at most half the viewport tall. Announcement-bar timing remains proven. Gap: newsletter signup awaits LINK-003 and an authorized audience. Conservative default: no address collection or automatic subscription action; the newsletter obligation remains open pending ct scope approval.

#### PAGE-014 — Block catalog, text formatting and links.

The editor's block catalog is: text, heading, image, button, quote (with attribution), line (divider), spacer, list, accordion, social links (`STYLE-004`), audio (an uploaded MP3 or M4A from the library with a native player and download option, or a SoundCloud or Spotify embed), code (preformatted text), chart (bar, line or pie from an entered table, with the table available to screen readers), scrolling text (marquee, paused under `prefers-reduced-motion`), shape (a filled or outlined shape from a set, with a color and optional link), and the blocks other clauses define: HTML embed (`PAGE-008`), video, map and social-post embeds (`MEDIA-004`), form (`FORM-001`), newsletter signup (`LINK-003`), booking (`LINK-001`), product and buy button (`LINK-002`), summary and collection list (`CMS-003`), events calendar (`CMS-009`), site search (`CMS-008`) and gallery (`PAGE-012`). Every block in the catalog can be added to any section, placed on the grid of `PAGE-002`, duplicated and deleted. A text block offers the paragraph styles Heading 1 to Heading 4, paragraph, large paragraph, small paragraph, quote and preformatted, each rendered as its semantic element (`h1` to `h4`, `p`, `blockquote`, `pre`) and styled by `STYLE-002`; bold, italic, underline and strikethrough; bulleted and numbered lists with one level of nesting; and left, center, right or justified alignment per paragraph. Any selected text and any button links to: a page on the site (chosen from the page list, so it follows a slug change), a section anchor on the same or another page (each section has an editable anchor ID), an external URL with an optional open-in-new-tab setting, a media-library file (`MEDIA-001`, for example a PDF price list), a `mailto:` address with optional subject, a `tel:` number and an `sms:` number with optional message body. A button block has the same destinations plus a label and a primary, secondary or tertiary style from `STYLE-002`. Links to internal pages and anchors are stored by reference, so renaming a page or anchor updates every link, and a link whose target is deleted is listed in the editor before publishing. Markdown shortcuts (`#`, `**`, `-`, `1.`) and pasted HTML from Word or Google Docs map to the same styles, with unsupported markup stripped.

**Acceptance evidence:** Build one page holding every block in the catalog and one text block using every paragraph style, every inline format, both list types with a nested item, all four alignments and one link of each destination type (a page, an anchor on another page, an external URL with new tab on, a library PDF, `mailto:` with subject, `tel:` and `sms:`), plus a button of each destination type; publish it. A browser test on the live page finds every catalog block by its block type attribute; finds each heading as the `h1` to `h4` element chosen and each list as a `ul` or `ol` with its nested list; finds `strong`, `em`, `u` and `s` around the formatted words; checks each link's and button's `href` against its destination type (the page's live URL, `/<page>#<anchor>` that scrolls to the section, the external `https://` URL with `target="_blank"` and `rel="noopener"` only where new tab is on, the file's served URL, `mailto:` with the encoded subject, `tel:` and `sms:`); tabs through the page and reaches every link and button in reading order with a visible focus ring; and passes an axe accessibility run. Rename the linked page and the anchor, republish, and see both links follow. Delete the linked page and see the editor list the broken link before publishing. Paste a Google Docs fragment with headings, a list and a link and see them kept as styles.

*Status:* partial. Native page links now use a page picker and stable page identities, follow renamed URLs without redirect hops, and report deleted destinations in Search with a route to the link editor. Native post inline and button references now resolve approved pages, posts and public PDFs; editable section anchors and the remaining destinations remain unproved.  The shared native canvas retains structured text with Heading 1 to Heading 4, paragraph, large and small paragraph, quote and preformatted styles, bold, italic, underline and strikethrough, bulleted and numbered lists with one nested level, and four block alignments including justified text. Paragraphs and list items inside a mixed document also retain independent left, center, right or justified alignment. Semantic trees are validated at the immutable revision boundary and use the same canvas and live renderer; search reads their matching text. Literal Word and Google Docs text formatting and list markup can be pasted without executing scripts, loading media or retaining arbitrary attributes. Safe HTML paste now keeps supported links, headings, formatting and lists without loading remote media. CMS-004 proves captioned images, an attributed quote, a consented YouTube embed, a page button and stable post and PDF and telephone links in the native post body. Gap: the remaining block catalog, every remaining link and button destination, cross-page anchors, Markdown, complete Word and Google Docs paste fidelity and the full catalog keyboard and axe journey remain unproved.

#### PAGE-015 — Trash and single page or post restore.

A deleted page, blog post, collection item or event goes to a trash and stays there for at least 30 days, with who deleted it and when; an editor restores any one of them, with its URL, menu place and body, without touching the rest of the site, and a restored published item goes live at its next publication with the redirect offered at deletion removed. Separately, the history of any one page, post or item lists its earlier published and draft versions, and an editor restores one version of that page, post or item alone as a new draft, keeping every later edit to every other page; the whole-site rollback of `PUBLISH-004` stays for undoing a whole publication. Restores are recorded in the activity log (`AUDIT-001`).

**Acceptance evidence:** Publish a site, then delete one page and one post and edit three other pages; restore the post from the trash and publish: the post answers 200 at its old URL, the earlier redirect is gone, and the three edited pages keep their edits. Restore an earlier version of one of the edited pages from its own history as a draft, publish, and see only that page change. See an item deleted 31 days ago gone from the trash and both restores in the activity log with actor and time.

*Status:* partial. Native pages and author-owned posts retain server-recorded deletion actor, time, immutable source, original URL and menu placement. Focused restores and single-item history create private drafts with stale-base protection; native owner approval publishes only the selected item and removes only its recorded deletion redirect. Other pages, posts and immutable source snapshots stay exact. Trash is available for 30 days and is absent after 31 days; expiration changes restore availability and does not purge retained revision history or private bodies. Restore activity records the exact native actor and server time. Gap: CMS-009 inherits event trash and the same lifecycle obligations before shipping.

#### PAGE-016 — Paid membership access connection.

Paid membership is sold through Stall or Nectar (`LINK-002`). Pane connects that paid-access source, checks its entitlement on every protected request and never serves protected content in the public cache. Native account admission alone supplies no paid entitlement, and billing stays with the provider.

**Acceptance evidence:** Connect Stall or Nectar paid membership access and request a protected page with and without its entitlement; only the entitled member receives it, checks repeat on every request and no public cache response leaks it.

*Status:* missing. No paid-access connection to Stall or Nectar exists. PAGE-011 proves explicit native admission only; LINK-002 must supply the provider connection and every-request entitlement proof. Billing is never rebuilt in Pane.

### Templates and brand styles

#### PAGE-017 — Third-party tag and pixel marketplace with per-tag consent categories.

An owner selects third-party tags and pixels from a marketplace and assigns each its consent category. Each tag loads only after the visitor grants its category, honors GPC and immediate withdrawal, and stays outside the workspace. PAGE-008 custom code and its shared analytics choice do not supply this marketplace.

**Acceptance evidence:** Configure two tags with different categories, grant one category and see only its tag load; withdraw it and see execution stop, then visit under GPC and see advertising tags refused.

*Status:* done. Native owners select Plausible Analytics and Meta Pixel from site settings and assign each a consent category; Meta requires advertising. Every configuration change is a new immutable draft requiring explicit publication approval. Live tags remain off until their separate category is granted, with GPC and DNT overriding saved grants. Withdrawal destroys the executing frame in the current session. Each provider executes in an opaque sandbox without cookies, storage, other frame documents or visitor identity, with only its named script and connection origins permitted; forms and nested frames remain denied. Workspace and preview pages stay inert. Existing owner-only audited approval revocation takes down the live page and tag delivery on the next request in both live stores. PAGE-008 owner-authored code retains its separate resource-free sandbox and shared analytics choice. PRIV-001 and STATS-005 inherit this category gate and withdrawal boundary; actual goal mapping and provider conversion receipts remain STATS-005 work.

#### STYLE-001 — Responsive templates for US local businesses.

A new site starts from a template catalog for common US small businesses (restaurant, salon and spa, trades and home services, professional services, clinic, studio, retail, nonprofit), each responsive and fully editable.

**Acceptance evidence:** See at least 40 templates in the catalog, at least four in each of the eight categories; start a site from each template, publish, and check every page at 1440 and 390 wide with no overflow and a passing accessibility run.

*Status:* partial. One fixed responsive layout; no template catalog.
 Every future template must provide the native CMS-001 starter collection pack.

#### STYLE-002 — Site-wide brand styles.

The owner sets fonts, colors, button shapes, spacing and section backgrounds once for the whole site, with live preview. Fonts come from a built-in catalog, from font files the owner uploads (WOFF2, WOFF, TTF or OTF, self-hosted on the site's origin with `font-display: swap`) or from an Adobe Fonts web project the owner connects by project ID. A change applies everywhere in the next revision.

**Acceptance evidence:** Change the heading font, primary color and button style, preview three pages showing the change, publish, and roll back to the earlier styles. Upload a WOFF2 font and connect a test Adobe Fonts project, set one as the heading and one as the body font, and see both render on the live site, the uploaded one served from the site's own origin.

*Status:* partial. Styles are fixed in source CSS; no owner style controls.

#### STYLE-003 — Switch templates without rebuilding content.

Changing template restyles the site and keeps every page, collection item, image and form. Anything the new template cannot place is listed before the switch. This answers the incumbent complaint that a template change means rebuilding.

**Acceptance evidence:** Switch a populated site between two templates, read the pre-switch list, publish, and see every page and item present; roll back to the previous template.

*Status:* missing. No templates to switch between.

#### STYLE-004 — Logo, favicon and brand kit.

The owner uploads a logo, favicon and social image once and enters the business's social profile links once; Pane sizes the images for the header, browser tab, home-screen icon and social cards (`SEO-006`), and uses the profile links for social icons (`PAGE-003`) and structured data `sameAs` (`SEO-005`).

**Acceptance evidence:** Upload a logo and favicon and see them in the header, browser tab and a social card preview; enter two social profile links and see them in the header icons and the LocalBusiness `sameAs`.

*Status:* done. Revisioned public brand settings prepare a header logo, favicon and home-screen icon, and social-card image from explicit uploads. The editor previews the card and publishes image bytes only with owner approval; brand settings retain prepared variants rather than private originals. Header icons and LocalBusiness sameAs use the existing single profile source. Browser proof covers upload, autosave, header, icon delivery, card preview, structured data, profile destinations and tooltips at 1440 and 390. SEO-006 retains its separate external validator obligations.

### Media library

#### MEDIA-001 — Media library with alt text and usage.

Images, video files (MP4 and MOV, transcoded for the web with a poster frame), PDFs (menus, price lists) and other files upload once into a searchable library with folders, alt text, captions and a list of where each is used. Deleting a file in use is refused with its uses listed. The image picker also searches free stock photos from Unsplash through its official API; a chosen photo is copied into the library with its photographer credit and Unsplash link kept as attribution, and Unsplash's download event is triggered as its API terms require.

**Acceptance evidence:** Upload 50 images and three PDFs, search and filter them, set alt text, place one image on three pages, and try to delete it (refused, uses listed). Search Unsplash for plumber photos, add a photo to a page, and see it in the library with the photographer's name and link and the download event recorded by the Unsplash API.

*Status:* partial. The owner manages native raster images and PDFs in a searchable, type-filtered and folder-filtered library with captions, editable alternative text and stable revision-owned references. Three-page reuse and deletion refusal list current draft and approved uses. Native uploads retain private originals, prepared responsive delivery, immutable revisions, autosave, undo and redo, durable reopen and explicit conflict resolution; publication still refuses missing image descriptions. Gap: official Unsplash search and import, photographer attribution and download-event proof require an owner-authorized Unsplash developer app and key not held. Live provider-storage qualification remains held with the shared Cloudflare family; MP4 and MOV transcoding and poster frames and other-file support remain unimplemented. Existing whole-draft storage limits apply. PAGE-002 and collection holds remain unchanged.

#### MEDIA-002 — Responsive image optimization.

Pane serves every image in modern formats (AVIF or WebP with a fallback), at sizes matched to the screen (`srcset`), lazily below the fold and with dimensions set so the layout does not shift.

**Acceptance evidence:** Upload a 6000-pixel photo and see the live page serve a phone-sized WebP or AVIF at 390 wide, a larger one at 1440, with width and height attributes and lazy loading below the fold.

*Status:* done. Native image uploads retain their original privately and prepare bounded 480, 960 and 1600-pixel WebP renditions, without upscaling smaller images, plus a PNG fallback. The shared renderer supplies srcset, screen-matched sizes, intrinsic dimensions and stable aspect ratios, and loads below-fold live images lazily. Public image requests read only the current approved page, enforce its access gate on every request, never serve the original and use private no-store delivery so revocation and protection cannot leak through public caches. Rotation and reset regenerate the matching rendition set. Native PNG, JPEG and WebP uploads allow up to 768 KiB, with a bounded whole-draft budget; a 6000-pixel photographic upload is proved at both widths. MEDIA-001, MEDIA-004 and CMS-011 inherit this rendition and custody pipeline when their image doors ship.

#### MEDIA-003 — Basic image editing.

An editor crops, rotates and sets a focal point on an image in the browser; the original is kept and edits are reversible.

**Acceptance evidence:** Crop and set a focal point, see the hero keep the subject at 390 and 1440 wide, then revert to the original.

*Status:* done. Native image settings crop, rotate by quarter turns and set a focal point without replacing the privately retained upload. Accepted PNG, JPEG and WebP uploads are bounded to 768 KiB; their exact bytes remain in immutable private revisions before preparation of the bounded display PNG. Public documents render only prepared renditions, with a PNG fallback. Crop and rotation reset restore the original prepared pixels and proportions. Autosave, undo, redo, reopen and stale-revision refusal retain the upload and edit state. The published hero retains its chosen subject and resets at 1440 and 390. MEDIA-001 retains the separate media-library obligation and MEDIA-002 proves the responsive-rendition obligation.

#### MEDIA-004 — Video, map, social embeds and Instagram feed.

A video block plays an uploaded library video (`MEDIA-001`) in an accessible player with controls, captions from an uploaded WebVTT file, a poster frame, and optional autoplay-muted and loop, streamed at sizes matched to the screen; or it embeds YouTube and Vimeo videos. Blocks also embed a Google Maps location for each business address, and Instagram or Facebook posts. An Instagram feed block connects the business's Instagram professional account through Instagram's official API and shows its most recent posts (count and grid or carousel layout chosen by the editor) on the live site, refreshed automatically at least hourly, with images re-served through `MEDIA-002` and each tile linking to its post; the access token is an installation secret refreshed before it expires, and a broken connection shows in `LINK-005` while the block keeps the last posts it fetched. Third-party embeds load only after consent where `PRIV-001` requires it.

**Acceptance evidence:** Upload a 200 MB MOV and place it in a video block with a WebVTT caption file; see it play with controls and captions by keyboard on the live site at 1440 and 390 wide, start from its poster frame and stream a phone-sized rendition at 390. Add a YouTube video, a Vimeo video, a Google Map, an Instagram post and a Facebook post; see each on the live site, see them wait for consent where required, and see the CSP list only their hosts. Connect a test Instagram professional account, place a nine-post feed block, publish a new Instagram post and see it on the live site within an hour; revoke the token and see the connection fail in `LINK-005` while the block still shows the last nine posts.

*Status:* partial. The owner-added YouTube URL embed uses the page-only CSP and consent boundary. Uploaded video, other provider rendering and the Instagram feed remain unproved.

### Collections and blog

#### CMS-001 — Structured collections with typed fields.

*Cites:* ACCESS-001, ACCESS-002, PUBLISH-001, PUBLISH-002, PUBLISH-003, PUBLISH-004, PAGE-006, PAGE-009 and CMS-011.

The owner keeps structured collections such as services, team members, projects, testimonials, locations, FAQs and menu items, with typed fields (text, rich text, image, number, USD price, date, link, reference to another collection, option), each of which can be marked required with help text. A rich-text field is edited and rendered with the body editor of `CMS-011`: the `PAGE-014` paragraph styles, inline formats, lists, links and buttons, and inline blocks, never plain text or bold and italic alone. Starter collections come with each template.

**Acceptance evidence:** Create a services collection with ten fields including a USD price, a reference to team members and a required rich-text description, add 30 items, and edit an item; validation refuses wrong types and an empty required field. Give one item's description an H2, a bulleted list, bold text, an inline image and links to a page, a library PDF and a `tel:` number, publish, and see the item page render them as `PAGE-014` requires (`CMS-011`).

*Status:* done. Native owners, administrators and granted editors maintain typed collection schemas and items through authenticated draft routes. Every field has its concrete type, optional required rule and help text. The shared semantic canvas edits rich descriptions with prepared image custody, autosave, durable undo and redo, retained conflicts and single-item history. Thirty service items, required rich text, USD price and team reference are proved. Public item pages and exact native-owner selected-item approval retain unrelated approved content and private drafts. Collection items inherit and prove PAGE-015 trash, immutable history, original URL and menu placement, draft-only restore, separate owner approval, matching deletion-redirect removal, exact actor and server time and 30-day availability. Each current starter template initializes editable services, team and projects schemas without invented items or replacement of owner collections. CMS-011 and PAGE-014 retain their additional catalog obligations; STYLE-001 retains future starter-template coverage.


#### CMS-002 — Collection template pages with item URLs.

*Cites:* ACCESS-001, ACCESS-002, PUBLISH-001, PUBLISH-002, PUBLISH-003, PUBLISH-004, PAGE-006, PAGE-009 and CMS-011.

Each collection can have a template page that renders every item at its own clean URL, with item-level title, description and social image for search (`SEO-001`).

**Acceptance evidence:** Design a service template page, publish, and open every service item's URL with its own title, description and structured data.

*Status:* done. Native owners design ordered reusable collection templates and bind item search titles, descriptions and prepared social images; explicit whole-site approval publishes every item with structured data.

#### CMS-003 — Collection lists and filters on any page.

Any page can show a list or grid of collection items, filtered, sorted, limited and optionally featured (for example the three newest projects or testimonials for one service). Date fields support relative filters evaluated at request time in the business's time zone (upcoming only, past only, today, the next N days), so a list of upcoming items stays correct without republishing.

**Acceptance evidence:** Place a filtered, sorted list of three featured projects on the home page and a full filterable list on a projects page; change an item and see both update in the next revision. Place an upcoming-only list of dated items, let the clock pass one item's date in America/Chicago, and see that item leave the list without a new publication.

*Status:* missing. Collection list authoring and relative-date filtering remain unimplemented.

#### CMS-004 — Blog with categories, tags and authors.

One or more blogs (for example News and Recipes), each with its own URL prefix, index, RSS feed (`CMS-006`) and comment settings (`CMS-010`), holding posts with excerpts, featured images, categories, tags, author pages, archives and pagination. Each post's body is written in the block editor of `CMS-011`, so a post holds the same blocks, headings, formatting, lists, links and buttons as a page. Each post can show share buttons for Facebook, X, LinkedIn, Pinterest and email that open the network's share URL with the post's link and social card (`SEO-006`) and load no third-party script. Authors write and submit posts within their role (`ROLE-001`).

**Acceptance evidence:** Create two blogs, News and Recipes. As an author, write three posts in each with categories and tags, submit them for review, have the owner publish, and open each blog's index and feed, a category, a tag, an author page and each post; see each feed hold only its own blog's posts. One of the posts carries the `CMS-011` acceptance body, and its live DOM passes the `CMS-011` checks. Click each share button and see the network's share URL carry the post's URL, with no request to the network before the click.

*Status:* done. Native authors compose their own structured posts in the shared canvas, submit an exact review, and the native owner explicitly approves that reviewed post. Each approval publishes only that post and its blog metadata, preserving unrelated live content and private drafts. News and Recipes each have three posts, their own public index and RSS feed, categories, tags, explicit public bylines and author pages, month archives and pagination. Featured and inline images use the existing prepared rendition boundary. The acceptance body, stable destinations, absolute-URL semantic RSS, consented video, keyboard and axe checks and click-only Facebook, X, LinkedIn, Pinterest and email sharing are proved through the route test and native browser journey. Comments remain off.  `scripts/posts-journey.mjs` additionally proves each named share origin and endpoint, email’s mailto scheme, exact post URLs and complete retained conflict-download title and body; `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery” additionally refuses reviewed inline images lacking alt text or an explicit decorative choice, returns an accessibility warning and preserves every revision and approval. Gap: CMS-006 retains feed validation, podcast support and subscriber delivery; CMS-010 retains comments; CMS-011 retains its remaining catalog, and PAGE-014 retains the remaining blocks and destinations.

#### CMS-005 — Scheduled publishing and expiry.

Pages, posts, collection items and announcement sections can be scheduled to publish and to unpublish at a date and time in the business's US time zone, daylight saving included. The workspace shows what actually went live and flags a scheduled change that has not been approved by its time.

**Acceptance evidence:** Schedule a post for 9:00 America/Chicago and a promotion to expire across a daylight saving change; see each happen at the right local time and see an unapproved schedule flagged, not published.

*Status:* partial. Approved immutable posts now publish and optionally unpublish at the chosen business-local time. Later private edits remain private; replacement publications are preserved. Announcement sections activate and expire across daylight saving. Sites records actual execution and flags overdue unapproved post and announcement schedules without publishing them. Gap: Selective page and collection-item publication and expiry remain unimplemented. These future scheduling doors must retain the approved immutable-revision fence, actual execution history and due-unapproved refusal. Native post publication and expiry now isolate invalidated schedules, show their sanitized failures and reconcile committed changes to public durable state even when another entry fails. Announcement schedules retain their existing proof. This does not complete the remaining page and item target.

#### CMS-006 — RSS and podcast feeds and new-post notifications.

The blog and each collection with a template page publish an RSS feed. A blog whose posts carry an audio file can also publish a podcast feed with the Apple Podcasts (iTunes) tags (show title, author, artwork, category, explicit flag, episode duration and enclosure) for Apple Podcasts and Spotify. On publication, subscribers who opted in receive the new post through Mango or Mailchimp (`LINK-003`), whichever the owner connected, and the owner sees the send state.

**Acceptance evidence:** Validate the RSS feed and a podcast feed with two audio posts against the W3C feed validator and the Apple Podcasts feed requirements. With Mango connected, publish a post and see the Mango campaign queued with its delivery state in Pane; repeat with a Mailchimp test audience and see the Mailchimp campaign created and sent to the audience with its delivery state in Pane.

*Status:* partial. Native blog RSS serves only the current approved posts of its own blog and carries the same semantic body with absolute destinations. Gap: W3C validator and Apple Podcasts validation, two audio episodes, collection feeds, Mango and Mailchimp consented campaign delivery and visible delivery state remain unproved.

#### CMS-007 — Collection CSV import and export.

Collections import from and export to CSV, matching collection-based visual site builder's and design-first visual site builder's CMS exports, with a field-mapping preview and a list of rows that could not be imported.

**Acceptance evidence:** Import a collection-based visual site builder CMS CSV and a design-first visual site builder CSV with images, review the mapping and rejected rows, apply, export the collection again and compare.

*Status:* missing. Only the static-site JSON move-in exists (`MOVEIN-001`).

#### CMS-008 — Site search.

Visitors search the site's pages, posts and collection items; results respect password and member-only pages (`PAGE-011`).

**Acceptance evidence:** Search for a service name, a post tag and a word on a protected page; the first two return results and the protected page does not for a signed-out visitor.

*Status:* partial. Visitors search the current published pages at `/site/search`, with Unicode-normalized matching and links to results. Drafts stay private and publication/rollback update results atomically. Posts, collection items and protected-page filtering still await CMS-001, CMS-002, CMS-004 and PAGE-011.

#### CMS-009 — Events calendar with list and month views.

An events collection holds each event's title, description, image, start and end date and time with its IANA time zone (all-day and multi-day events included), location (address with a map, `MEDIA-004`, or an online link), price in USD, capacity note and a register or buy action. Recurring events (weekly, monthly, custom dates) produce one item per occurrence. An events page shows them as a list or a month calendar (switchable by the visitor, keyboard-navigable), splits upcoming and past automatically at request time in the event's time zone, and each event has its own page (`CMS-002`) with add-to-calendar links (an ICS download and Google Calendar and Outlook links) and Event structured data (`SEO-005`). Calendar and summary blocks (`CMS-003`) put upcoming events on any page. The register or buy action hands off to Dial for a booked session (`LINK-001`), to Stall, a Stripe Payment Link or PayPal for a paid workshop or ticket (`LINK-002`), or to a Pane registration form (`FORM-001`), and a completed registration or purchase counts as a conversion on that event (`STATS-002`).

**Acceptance evidence:** Create a one-off workshop in America/New_York, a weekly class in America/Los_Angeles that crosses a daylight saving change and an all-day event; see the events page in list and month views, each occurrence at the right local time, and an upcoming-events block on the home page. Let one event's end time pass and see it move to past without a new publication. Download the ICS and import it into Google Calendar and Outlook with the right times, pass Google's Rich Results Test for the Event page, and complete a test-mode Stall purchase and a Dial booking from two events, each counted as a conversion on its event.

*Status:* missing. No events or calendar. PAGE-015 requires this future content door to retain deletion actor and time, at least 30-day trash availability, immutable source, original URL and menu place, draft-only single-item restoration and history without changing unrelated content, separate permission-checked publication that removes only its deletion redirect, and exact restore actor and time in activity.


#### CMS-010 — Blog comments and moderation.

The owner turns comments on or off for the whole blog, per post and automatically after a chosen number of days. Visitors comment with a name and email (and optionally a website); comments can be threaded one level deep, and posts can show a simple like count kept without cookies. New comments are held for approval by default (or approved automatically for previously approved commenters, as the owner chooses), and a moderation queue lets an owner or comment moderator (`ROLE-001`) approve, mark as spam, delete, edit or reply as the post's author, singly or in bulk. Spam protection reuses the form protection of `FORM-002` (honeypot, rate limits and Turnstile) and holds comments with many links or blocked words. Moderators receive an email and push notification (`MOBILE-002`) for each new comment, or a daily digest. Commenter emails are never shown publicly, comments are included in person-level privacy requests (`PRIV-002`) and in the WXR export (`EXPORT-001`), and imported comments keep their author, date, approval state and threading (`IMPORT-001`, `IMPORT-002`).

**Acceptance evidence:** Enable comments with approval required; post three comments as visitors (one with a filled honeypot, one with six links), see the honeypot comment refused and the link-heavy one held as spam, approve one as a comment moderator from the notification, reply as the post's author and see the threaded reply live; close comments on one post and see the form gone; run a privacy request for a commenter's email and see their comments exported and erased.

*Status:* partial. Native blog and post comment settings, approval by default, one-level threads, escaped public text, private email, bulk moderation, explicit author-attributed replies, bounded cookie-free likes and scheduled email digests now use the existing native authority, form-protection and person-custody doors. SendGrid-edge fakes prove email acceptance and failed delivery retention; the existing Turnstile fixture proves fail-closed application behavior, not live provider acceptance. Gap: Native push notification proof requires MOBILE-002 device and signing authority. Live Turnstile acceptance is not proved by the existing provider fixture. WXR comment export and imported author, date, approval state and threading remain unproved under EXPORT-001, IMPORT-001 and IMPORT-002. A recorded exact-candidate Verify and guarded landing remain pending; no DONE claim is made.

#### CMS-011 — Post and collection item bodies in the block editor.

A blog post's body, and every rich-text field of a collection item (`CMS-001`) or event (`CMS-009`), is written in the same editor as a page (`PAGE-014`), shown as the post or item will look on the live site. It offers every `PAGE-014` paragraph style (Heading 1 to Heading 4 rendered as `h1` to `h4`, paragraph, large and small paragraph, quote and preformatted), every inline format (bold, italic, underline, strikethrough), bulleted and numbered lists with one level of nesting, alignment, and every link and button destination (a page, a post, a collection item, a section anchor, an external URL with an optional new tab, a media-library file, `mailto:`, `tel:` and `sms:`). Between paragraphs the author inserts at least the image (with caption, alt text and link), gallery (`PAGE-012`), video and social-post embed (`MEDIA-004`), quote, button, line, spacer, HTML embed (`PAGE-008`), audio, code, accordion, form (`FORM-001`), newsletter signup (`LINK-003`), booking (`LINK-001`), product (`LINK-002`) and summary (`CMS-003`) blocks; a post or item body can also hold a section with the `PAGE-002` grid when the author chooses a wide layout. Links to pages, posts, items and anchors are stored by reference, as in `PAGE-014`, so renaming or moving any of them updates every link in every post and item, and a link whose target is deleted is listed before publishing. Markdown shortcuts and pasted Word or Google Docs content map to the same styles. The body is stored as structured blocks, rendered to semantic HTML on the live post, included in the post's RSS item (`CMS-006`) with absolute URLs, indexed by site search (`CMS-008`) and exported with the post (`EXPORT-001`).

**Acceptance evidence:** As an author, write a post containing an H2 and an H3, a bulleted list with a nested item, bold and italic text, two inline images with captions, a quote with attribution, a YouTube embed, a button to a page, and links to another post, a library PDF and a `tel:` number; submit it, have the owner publish it, and read the live post DOM with the same checks as `PAGE-014`: each heading is the chosen `h2` or `h3`, the list is a `ul` holding a nested `ul`, `strong` and `em` wrap the formatted words, each image is a `figure` with its `figcaption` and alt text, the quote is a `blockquote` with its attribution, the video is the `MEDIA-004` embed, the button's `href` is the page's live URL, and each link's `href` is the other post's live URL, the PDF's served URL and the `tel:` number; tab through the post and reach every link and button in reading order; and pass an axe run. Rename the linked post's slug, republish, and see the link follow to the new URL with no redirect hop. Do the same in a services item's rich-text description and check its item page the same way. Read the blog's RSS feed and see the post's item carry the same headings, list, images and links with absolute URLs.

*Status:* partial. The native post limb is proved by the CMS-004 route test and native browser journey: the complete acceptance post body, semantic live DOM, keyboard reading order, axe, linked-post rename without a redirect hop and absolute-URL semantic RSS. The services-item rich field and semantic item page are proved by CMS-001. Gap: the remaining PAGE-014 catalog, destinations and Markdown, search indexing under CMS-008 and open post export under EXPORT-001 remain unproved. Future collection and event editors inherit the same shared semantic body, safe references, image-description and rendition custody, autosave, five-step undo and redo, conflict retention and transactional activity obligations before shipping.

### Domains and hosting

#### DOMAIN-001 — Connect a custom domain with apex and www.

The owner connects a domain they own, at the apex and `www`, with one chosen as primary and the other redirecting to it. Pane creates the Cloudflare Workers custom domain in the owner's Cloudflare account, or shows the exact records to add at another DNS host (GoDaddy, Namecheap, Squarespace Domains, Google Cloud DNS, Network Solutions) and checks them. The owner can also connect any number of additional domains (a `.net`, a common misspelling, an old brand) as aliases, each at apex and `www` with HTTPS, that answer 301 to the same path on the primary domain.

**Acceptance evidence:** Connect a test domain held in Cloudflare and one at an external DNS host, see the status move from pending to live, and see `www` redirect to the apex with 301. Connect two alias domains and see `https://alias/services?x=1` and `http://www.alias/services` each answer 301 to `https://primary/services` with the path and query kept.

*Status:* missing. The business site is served only at `/site` on the Worker origin; no domain connection or alias domains.

#### DOMAIN-002 — Managed HTTPS and certificate status.

Every connected domain is served over HTTPS with an automatically issued and renewed certificate; HTTP redirects to HTTPS; the workspace shows certificate status and expiry, and alerts before a renewal problem (`AUTO-004`).

**Acceptance evidence:** Connect a domain, see the certificate issued and listed with its expiry, and see `http://` redirect to `https://`.

*Status:* missing. No domain or certificate handling beyond the Worker's default hostname.

#### DOMAIN-003 — DNS status that preserves business email.

Before cutover Pane reads the domain's existing DNS and keeps every record it does not own, especially MX, SPF, DKIM and DMARC for Google Workspace or Microsoft 365, so connecting the website never breaks the business's email. It shows each record as kept, added or needing action. Mail records that point at a registrar's or site builder's email forwarding service are flagged as forwarding, not mailboxes, and handled by `DOMAIN-005` before any nameserver or transfer change.

**Acceptance evidence:** Connect a domain that has Google Workspace MX, SPF and DKIM records; after connection the mail records are unchanged and mail still delivers, and the status screen lists them as kept. Connect a domain whose MX records point at Squarespace email forwarding and see them flagged as forwarding with the `DOMAIN-005` step required.

*Status:* missing. No DNS reading or writing.

#### DOMAIN-004 — Domain registration and transfer guidance.

An owner without a domain is guided to register one in their own Cloudflare Registrar account (at cost, in USD) or keep their current registrar; an owner leaving XML-export site builder Domains, crawl-only site builder or hosted WXR publishing platform gets the transfer or nameserver steps for that registrar. Before the owner closes the old account, Pane lists the services billed through it that will stop with it: email forwarding (`DOMAIN-005`), and a Google Workspace subscription bought through XML-export site builder or crawl-only site builder, with the steps to move that subscription to direct billing with Google first so mailboxes are not interrupted. Pane never holds the registration.

**Acceptance evidence:** Follow the guided path for a new domain and for a domain at XML-export site builder Domains with XML-export site builder email forwarding and a Google Workspace subscription billed through XML-export site builder, ending with a connected domain in each case; the XML-export site builder path shows the forwarding and Workspace billing steps as required before account closure, and marks each done only when the owner confirms it.

*Status:* missing. No domain guidance.

#### DOMAIN-005 — Registrar email forwarding carried over.

Squarespace Domains, Wix, WordPress.com and GoDaddy include free email forwarding (aliases such as `info@` and a catch-all) that stops when the domain's nameservers move or it transfers. Before cutover Pane detects that forwarding from the domain's MX records and the registrar, asks the owner for the alias list and destinations (which the existing records do not reveal), and recreates every alias and the catch-all in Cloudflare Email Routing in the owner's Cloudflare account, including the destination-address verification Cloudflare requires. Pane then sends a test message to each alias and records it as arrived only when its unique token is confirmed at the destination (by the owner's confirmation link or a connected mailbox), and keeps the cutover (`IMPORT-006`) blocked until every alias has passed. After cutover it repeats the test and alerts (`AUTO-004`) if any alias stops delivering.

**Acceptance evidence:** Cut over a test domain using Squarespace email forwarding with a catch-all and two aliases: see the forwarding detected, enter the aliases, see them created in Cloudflare Email Routing with verified destinations, see cutover refused while one alias is unconfirmed, then confirm all three; after cutover, send mail from an outside account to each alias and to an unlisted address and see every message arrive at its destination, and see the post-cutover check pass.

*Status:* missing. No DNS reading, forwarding detection or Email Routing setup.

#### HOST-001 — The business site at the domain root, fast.

The live site is served at the root of its domain (not under `/site`), cached at Cloudflare's edge and purged on publication. Each template meets Core Web Vitals at the 75th percentile on a mid-range phone over 4G: Largest Contentful Paint 2.5 s or less, Interaction to Next Paint 200 ms or less, Cumulative Layout Shift 0.1 or less. Before a site has field data, the same budgets are checked in the lab: Lighthouse's default mobile profile (emulated Moto G Power, simulated throttling at 150 ms round trip, 1.6 Mbps down and 4x CPU slowdown) with Largest Contentful Paint 2.5 s or less, Total Blocking Time 200 ms or less and Cumulative Layout Shift 0.1 or less, median of five runs. A publication reaches the edge everywhere within 30 seconds.

**Acceptance evidence:** Publish a populated site on a connected domain and run Lighthouse with the stated mobile profile five times on every template's home, collection and blog pages; the medians meet the lab budgets. Where Vane (`STATS-003`) has 28 days of field data, its 75th percentiles meet the field budgets. Publish a change and request the changed page from probes in Virginia, California, Frankfurt, Singapore and Sydney every two seconds: every probe serves the new revision within 30 seconds of the publication.

*Status:* partial. Live pages are served at `/site` with `no-store`, reading D1 on every request; no edge cache or performance budget.

#### HOST-002 — The live site survives an admin outage.

Publishing writes a static snapshot of the live revision, so visitors keep getting the published site if the workspace, database or an integration is unavailable. Forms queue submissions and deliver them when service returns.

**Acceptance evidence:** Make the database unavailable on a deployed site; every live page still loads and a contact submission is accepted and appears in the inbox once the database returns.

*Status:* done. Publication stores the approved complete revision in independent SQLite-backed durable storage. Live pages, search metadata and sitemap use that snapshot, including reconstruction from an owner-approved D1 backup when the snapshot is empty. Validated forms receive durable immutable-ID receipts independently of D1; the native minute cron drains after recovery, using message primary keys and erasure fences so retries do not duplicate or resurrect an enquiry. Per-form limits and rejection review remain independent during the outage. Deployed proof uses only a Turnstile network-edge fake and a test adapter for the native scheduled event; production has no outage switch or test HTTP route.

#### HOST-003 — Updates without plugin maintenance.

Pane ships platform, security and template updates as signed releases, whose signature the installation verifies against the published release key before applying (an unsigned or tampered release is refused), that the owner applies in one action (or automatically, if they choose), with a preview of what changes and a rollback. There are no third-party plugins to keep updated.

**Acceptance evidence:** Apply a release to a running installation, see the change list, its signature verified against the published release key and a passing health check, then roll it back. Offer the installation a release with a tampered artifact and one with no signature, and see each refused with the reason shown and nothing changed.

*Status:* missing. No in-product update channel.

#### HOST-004 — Transparent running cost in USD.

The workspace shows the site's Cloudflare usage this month and the estimated cost in USD against the owner's plan, with no feature that is locked behind an upsell. This answers incumbent complaints about add-on pricing.

**Acceptance evidence:** Generate traffic and storage on a test account and see usage and the USD estimate match the Cloudflare dashboard within 5%.

*Status:* missing. No usage or cost view.

#### HOST-005 — Install from the browser with no terminal.

An owner who has never opened a terminal installs Pane from its run site in a browser: they sign up for or sign in to Cloudflare through Cloudflare's own authorization screen, grant a token limited to the account resources Pane needs, and Pane deploys the Worker, database and storage into that account, creates the first owner sign-in and opens the workspace, showing each step's progress and a plain-language error with a retry when a step fails. The same path upgrades an installation (`HOST-003`). `rer deploy` (`DEPLOY-001`) stays for technical owners and both produce the same installation.

**Acceptance evidence:** From a fresh Cloudflare account and a browser with no local tools, start the install on the run site, complete Cloudflare's authorization, and reach a signed-in Pane workspace on the account's `workers.dev` hostname with no command typed; the granted token holds only the listed scopes. Cancel authorization once and see the plain-language error and a working retry.

*Status:* missing. Installation runs through `rer deploy` or the `npx @runeditrun/rer` command line only; no browser install path.

### Search visibility

#### SEO-001 — Page titles and meta descriptions.

Every page, post and collection item has an editable search title and meta description, with sensible defaults and a search-result preview; the site name appears as the owner chooses.

**Acceptance evidence:** Set a title and description on a page and an item, see the preview, publish, and read them in each page's `<title>` and `<meta name="description">`.

*Status:* partial. Current pages have editable search titles and descriptions, defaults and a saved search preview. Posts and collection items still depend on CMS-001, CMS-002 and CMS-004.

#### SEO-002 — Redirect manager and slug-change redirects.

The owner manages 301 and 302 redirects one by one or by CSV import, and Pane offers a redirect automatically whenever a published URL changes or a page is deleted. Imported sites bring their old URL map (`IMPORT-005`).

**Acceptance evidence:** Rename a published slug and accept the offered redirect, import 200 redirects by CSV, and request each old URL to get the right status and target.

*Status:* done. Published revisions own exact 301/302 redirect maps, individual addition/retargeting/deletion and explicit offers for retired published URLs after slug changes or deletion. CSV import is an explicit undoable editor action supporting quoted fields and 200-row maps. Every imported source returns its chosen status and target; malformed input never partially saves, drafts do not change live routes, and rollback restores the map. IMPORT-005 and DOMAIN-001 inherit this map when adding imported and custom-domain public doors.

#### SEO-003 — Automatic sitemap and robots.txt.

Pane generates `sitemap.xml` (pages, posts, items, last-modified dates; excluding hidden, protected and noindex pages) and an editable `robots.txt`, updated on every publication.

**Acceptance evidence:** Publish a site with hidden, protected and noindex pages, validate the sitemap, and see only public indexable URLs listed; edit `robots.txt` and see it served.

*Status:* partial. Published revisions generate sitemap.xml with last-modified dates and noindex exclusions, and editable robots.txt; drafts never change either and rollback restores them. Hidden/protected pages and post/item URLs await PAGE-001, PAGE-011 and CMS-001 to CMS-004.

#### SEO-004 — Canonical URLs and indexing controls.

Every page carries a canonical URL on the primary domain; the owner can mark a page noindex or set a custom canonical, and preview and staging addresses are always noindex.

**Acceptance evidence:** Read canonical tags across `www` and apex, set one page noindex, and confirm previews send `noindex`.

*Status:* partial. Current pages have canonical URLs, custom canonical overrides and noindex controls; draft previews and development-origin pages send noindex. Primary custom-domain routing and www/apex acceptance await DOMAIN-001.

#### SEO-005 — Structured data for local businesses.

Pane emits JSON-LD from the site's business facts and collections: LocalBusiness (name, address, phone, opening hours, service area, price range, social profiles as `sameAs`), Service, Article, FAQPage, BreadcrumbList and Event, validated before publication.

**Acceptance evidence:** Publish a site with hours, services, FAQs and posts, and pass Google's Rich Results Test and the Schema.org validator on each page type.

*Status:* missing. No structured data.

#### SEO-006 — Social preview cards.

Every page has Open Graph and X card title, description and image, defaulting from the page and brand kit (`STYLE-004`), with a preview in the editor.

**Acceptance evidence:** Share a page URL into the Facebook Sharing Debugger and an X card validator and see the chosen title, description and image.

*Status:* missing. No social metadata.

#### SEO-007 — Google Search Console and Bing Webmaster Tools.

The owner connects Google Search Console and Bing Webmaster Tools: Pane verifies the domain, submits the sitemap, and shows queries, clicks, impressions and indexing problems per page in the workspace.

**Acceptance evidence:** Connect a test Google Search Console property and a test Bing Webmaster Tools site for the same domain; for each, see verification succeed and the sitemap submitted, and see per-page clicks and impressions imported for the last 28 days, labeled by search engine.

*Status:* missing. No search console connection.

#### SEO-008 — Google Business Profile consistency.

The owner connects their Google Business Profile. Pane compares its name, address, phone, hours and holiday hours with the site and shows differences; the owner chooses which is right and Pane updates the other with their approval.

**Acceptance evidence:** Connect a test profile whose holiday hours differ from the site, see the difference listed, approve the site's version and see the profile updated.

*Status:* missing. No Google Business Profile connection.

#### SEO-009 — Per-page search checks.

Before publication the editor lists search problems per page: missing or duplicate titles and descriptions, missing alt text, broken internal links, noindex mistakes and very large images. Title and description checks compare the effective metadata, including the site defaults, after Unicode NFKC normalization, whitespace folding and en-US lowercasing. A noindex setting is flagged for owner review, since excluding a page may be intentional; the check never changes that setting. Each future block, media and content capability inherits the corresponding checks before it ships (`PAGE-014`, `MEDIA-001`, `MEDIA-002`, `CMS-001` to `CMS-004`).

**Acceptance evidence:** Publish a draft with a duplicate title, a broken internal link and a missing alt text, and see each listed with a link to fix it.

*Status:* done. Draft Search and Sites checks compare effective titles and descriptions with the stated normalization, flag noindex for review, report missing native and imported image descriptions, identify very large prepared public images, and list broken current internal URLs and native page references with working fix links. The native page picker stores stable identities: renamed URLs resolve without a redirect hop and deleted destinations remain visible as findings before publication. Retained private originals are excluded from size warnings. PAGE-014 inherits these checks for its future inline, button, anchor and file destinations; MEDIA-001, MEDIA-004 and CMS-001 to CMS-004 inherit the matching image and link checks when their additional doors ship.

#### SEO-010 — Multilingual sites with per-language URLs.

The owner adds languages to the site (Spanish first for US businesses). Each page, post, collection item, menu, form label and search title has a version per language, drafted by `AI-002` or written by hand and published only when approved; a missing translation is listed rather than falling back silently. Each language has its own URL prefix (for example `/es/servicios`), pages carry `hreflang` alternates and `x-default`, the sitemap lists every language version, and a language switcher in the header goes to the same page in the other language.

**Acceptance evidence:** Add Spanish to a five-page site, translate three pages and leave two untranslated; see the untranslated pages listed, publish, and open `/es/` pages through the switcher; read reciprocal `hreflang` and `x-default` tags on each translated page, see them in the sitemap, and see a crawl of the live site report no `hreflang` errors (missing return links, invalid language codes or alternates that do not answer 200).

*Status:* missing. No languages or translated pages.

### Forms and enquiries

#### FORM-001 — Form builder with multiple forms.

The owner builds any number of forms (contact, quote request, job application, event registration) with text, email, US phone, address, choice, date, file upload and consent fields, places them on any page, and sets each form's confirmation message or redirect. Each field has a label, optional help text shown under it, an optional placeholder and a required setting; required fields are marked visibly and with `required`/`aria-required`, and a submission with an empty required field or a badly formed email, phone or date is refused both in the browser and by the server, with a validation message beside each failing field, announced to screen readers and tied to it by `aria-describedby`, and the visitor's other answers kept. Uploaded files go to private storage with size and type limits.

**Acceptance evidence:** Build a quote form with a file upload and a US phone field, place it on two pages, submit it with a 5 MB PDF, and see the submission and file in the inbox; an oversized or wrong-type file is refused. Mark the phone field required with help text, then submit with it empty and with an invalid email, in the browser and by a direct POST: both are refused, the page shows each field's message linked by `aria-describedby`, the other answers stay filled, and the help text is the field's accessible description.

*Status:* done. Reusable revisioned forms support text, email, US phone, address, choice, date, PDF upload and consent fields with configurable labels, required settings, help, placeholders, validation messages, submit labels and confirmations or local redirects. Accepted PDFs are private, limited to 5 MB and checked by signature and type; person export, erasure, replay fencing, current archive restore, old-backup refusal and durable outage intake include their custody. Approved ct semantics (25 Oct 18:50Z): rejected upload bytes are discarded from every store; only validated text and file metadata can enter owner-opted-in spam review for the stated 30-day period, subject to explicit legal holds. Rejection reasons reach the submitter. Rescue creates a normal submission only on explicit confirmed owner action, carries no file bytes and sends no automatic reply. Visitors reselect a file after rejection.

#### FORM-002 — Spam protection.

Every form is protected by a hidden honeypot, per-form rate limits and Cloudflare Turnstile, without image puzzles for real visitors. Rejected spam is counted and can be reviewed, never silently mixed into the inbox.

**Acceptance evidence:** Submit with the honeypot filled, in a burst over the limit and with a failed Turnstile token; each is refused or quarantined and counted, while a normal submission arrives.

*Status:* done. Every current contact-form door has a honeypot, independent 20-attempt minute bucket and fail-closed Turnstile hostname, action and form verification. Rejections are counted separately. Approved ct semantics (23 Oct 09:30Z and 11:28Z): rejected-content retention is off by default; explicit owner opt-in retains validated names, email addresses and answers for 30 days. Only the owner reviews retained content, marks it not spam for one-time inbox delivery without an automatic reply, confirms permanent purge, and explicitly places or releases legal holds. Holds prevent expiry, rescue, purge and person erasure until released; person export includes held records. Expiry runs on scheduled processing and before review. Person lookup, export and guarded atomic erasure include retained rejections and replay fences. Rejected content and its opt-in setting are excluded from installation archives, so restore starts with capture off. Metadata remains separate and contains no answers or addresses. FORM-001 and CMS-010 inherit all three protection checks, owner review, retention, hold and privacy boundaries before shipping.

#### FORM-003 — Enquiry email to named recipients and reply.

Each form notifies named recipients by email (sent through the installation's mail relay or the business's Google Workspace or Microsoft 365 account) with the sender as Reply-To, so the owner replies from Gmail or Outlook. The workspace shows each notification's provider acceptance separately from the stored enquiry, and an owner can also reply from the inbox.

**Acceptance evidence:** Submit a form three times, sending its notification once through each of the installation relay, a Google Workspace test account and a Microsoft 365 test account, and see each notification accepted by its provider with Reply-To set; reply from the inbox and see the reply recorded on the enquiry; a failed send is shown as failed, with the enquiry kept.

*Status:* partial. Enquiries appear in the workspace inbox only; no notification email or reply.

#### FORM-004 — Automatic acknowledgment to the sender.

Each form can send the visitor an acknowledgment email with the owner's wording and expected response time.

The current Contact form defaults off. Its subject, wording and response time live in the immutable site revision and take effect only when the owner publishes it. The enquiry and its acknowledgment outcome are stored independently; one atomic send claim prevents replay, and uncertain provider outcomes are never automatically resent. Development and demo mail stays suppressed. FORM-001 inherits these optional per-form settings and durable provider outcomes for every form it adds.

**Acceptance evidence:** Enable an acknowledgment, submit, and see the sender's message accepted by the provider edge with the configured wording.

*Status:* done. An enabled, published acknowledgment reaches the configured shared mail provider with the owner’s wording and response time. Durable acceptance, refusal, uncertainty, suppression and replay/erasure fences are proved through the public form and workspace.

#### FORM-005 — Lead routing to Orbit, HubSpot and signed webhooks.

Each form routes submissions to Orbit, HubSpot or a signed HTTPS webhook (Zapier, Crank or the buyer's own endpoint), with field mapping, retries with backoff, and a visible per-submission delivery state (delivered, retrying, failed) that never hides the stored inbox copy.

**Acceptance evidence:** Route a form to Orbit and to HubSpot test accounts and to a webhook that fails twice then succeeds; see the contact created in each CRM, the webhook signature verify, and the delivery state per submission.

*Status:* missing. Submissions are stored locally only.

#### FORM-006 — Enquiry ownership, status and follow-up.

Each enquiry has an owner, a status (new, replied, booked, closed, spam) and a follow-up time. An enquiry with no reply after the owner's response window (default one business day in the business's time zone) is escalated to its owner and then the site owner.

**Acceptance evidence:** Assign an enquiry, leave another unanswered past the window, and see the reminder and escalation; mark one replied and see it leave the queue.

*Status:* done. Every contact enquiry carries a status (new, replied, booked, closed, spam), an owner (an active owner or admin, or none) and a follow-up time. The follow-up time is the received time plus the site's reply window in business days (Monday to Friday, the local clock time kept, one day by default and set in the editor from 1 to 10), counted in the business time zone from Schedules (US Eastern until one is set); an owner or admin may edit it. The Worker cron reminds the owner of a new enquiry once its follow-up time passes (the site owner when it has no owner) and, if an assigned owner was reminded and it is still new one window later, tells the site owner once; each message is claimed once and its delivery status is kept on the enquiry. The mail goes to the existing team member's address, names the enquirer and carries no message text or contact details. The inbox lists new enquiries by follow-up time under 'Needs reply' with overdue marked, and any other status under 'Handled', so a replied enquiry leaves the queue; reopening restarts the window. Owners and admins manage enquiries, and members cannot yet (`ROLE-001` adds the inbox permission). Assignment and status changes are not yet in an audit log (`AUDIT-001`), and typed forms (`FORM-001`) inherit the status, owner and follow-up fields.

#### FORM-007 — Submission export and Google Sheets.

Submissions export to CSV per form and date range, and a form can append each submission to a Google Sheet in the owner's Google Drive.

**Acceptance evidence:** Export a form's submissions to CSV, connect a Google Sheet, submit, and see the row appended.

*Status:* partial. Native CSV downloads use the published stable form identity and inclusive UTC date ranges, retain the original structured field values and include matching records beyond the latest 100 shown in the inbox. Downloads require the existing native inbox read authority; scoped tokens cannot export. Structured values share the enquiry receipt, archive custody, person erasure and replay fences. Spreadsheet formula prefixes are made inert in CSV without altering stored answers. Earlier flattened enquiries lack a reliable form identity and structured fields and remain available in installation archives. Google Sheets remains unimplemented and unproved.

#### FORM-008 — Consent capture for email and SMS.

A form can ask for marketing consent with the owner's wording, record the exact text, time and page, and pass it with the contact to Mango, Mailchimp or Orbit. SMS consent follows TCPA practice: a separate unchecked box naming the business and message frequency. Consent records are kept with the enquiry and travel in exports.

**Acceptance evidence:** With Mango connected, submit a form with email consent ticked and SMS consent unticked; see consent text, time and page recorded and only the email consent reach the Mango contact. Repeat with a Mailchimp test audience and see the contact subscribed with marketing permission and the consent text, time and page stored on the Mailchimp member, and the SMS consent absent. Repeat with Orbit and see the consent on the Orbit contact.

*Status:* partial. Native email and SMS marketing choices are separate optional unchecked boxes. SMS names the business and message frequency. Exact published wording, explicit affirmative and absent choices, server acceptance time, page, publication and enquiry identity remain immutable through retries, durable intake, person export and erasure, native CSV and installation archives. Stale published prompts require a new explicit choice. Recording consent initiates no subscription delivery. Gap: Mango email-only propagation, Mailchimp subscription with marketing permission and member consent metadata while SMS consent remains absent, Orbit contact consent delivery and all real-provider proofs require authorized Mango and Orbit tenants and a Mailchimp test audience and key, none held for this run.

### Bookings, checkout and connections

#### LINK-001 — Booking through Dial, Calendly or Acuity.

A booking block embeds Dial (first), Calendly or Acuity Scheduling (Squarespace Scheduling) inline or as a pop-up, passes the page and campaign as booking source (Calendly UTM parameters, Acuity URL parameters or intake field), and reports completed bookings back to Pane's conversion goals (`STATS-002`): from Dial's booking event, Calendly's `event_scheduled` embed event or webhook, and Acuity's appointment-scheduled webhook. An owner moving from an existing website platform pastes their existing Acuity scheduling link or owner ID and keeps their Acuity account, appointment types and calendar. A restaurant adds a reservation block for Placemat (first), OpenTable or Tock and an online-ordering block for Toast or ChowNow by pasting its widget or ordering link; each embeds inline or opens as a button, and clicks through to it count as an outbound goal (`STATS-002`).

**Acceptance evidence:** On one service page, embed Dial, Calendly and Acuity Scheduling (a test Acuity account with one appointment type); complete a test booking in each from a UTM-tagged visit, and see each booking counted as a conversion for that page and campaign, with the Acuity booking confirmed by its webhook and carrying the page as its source; cancel the Acuity booking and see the conversion marked canceled. On a restaurant page, add OpenTable and Tock reservation widgets and Toast and ChowNow ordering buttons from test restaurant IDs; see each widget render on the live site after consent where `PRIV-001` requires it, and each click counted as an outbound goal for that page.

*Status:* missing. No booking embeds; the previous contract excluded bookings.

#### LINK-002 — Checkout through Stall, Stripe Payment Links or PayPal.

A buy or pay button and a product block hand visitors to Stall (first), a Stripe Payment Link or PayPal. Pane never handles card details; completed payments come back as conversions where the provider reports them. Sales tax is calculated by Stall or Stripe.

**Acceptance evidence:** Add a Stall product block, a Stripe Payment Link button and a PayPal button, complete a test-mode (PayPal sandbox) purchase through each, and see each counted as a conversion with no card data reaching Pane.

*Status:* missing. No checkout; the previous contract excluded payments.

#### LINK-003 — Newsletter signup through Mango or Mailchimp.

A signup block (inline, in the footer, on the coming-soon page or in a pop-up, `PAGE-011`, `PAGE-013`) adds consenting visitors to an audience in Mango (first) or Mailchimp, with double opt-in when the owner chooses, the signup's consent text, time and page sent with the contact (`FORM-008`), optional tags or groups, and CAN-SPAM details (business postal address) checked. A failed handoff keeps the signup and retries, with its state shown in `LINK-005`.

**Acceptance evidence:** With Mango connected, sign up through the block, confirm the double opt-in email and see the contact in the Mango audience with its consent record. With a Mailchimp test audience connected, sign up with double opt-in on: see the member created as pending, follow Mailchimp's confirmation email, and see the member subscribed with its tag and the consent text, time and page recorded; make the Mailchimp key invalid, sign up again and see the signup kept, retried and shown as failing in the health panel.

*Status:* missing. No newsletter signup.

#### LINK-004 — Zapier, Crank and outgoing webhooks.

Form submissions, publications and enquiry status changes are available as signed outgoing webhooks and as triggers in published Zapier and Crank apps.

**Acceptance evidence:** Connect a Zapier test zap and a Crank flow to form submission and publication triggers, fire each, and see the payload arrive signed.

*Status:* missing. No outgoing events.

#### LINK-005 — Connection health panel.

One panel lists every connected service (domain, mail, email forwarding, CRM, booking, checkout, newsletter, analytics, search consoles, Google Business Profile, Instagram feed, social accounts, webhooks) with its state, last success, last failure and how to fix it.

**Acceptance evidence:** Break a CRM credential and a webhook endpoint and see both shown as failing with their last success and a fix action; repair them and see them recover.

*Status:* missing. No connections to show.

#### API-001 — Agent command helper and API.

Agents and scripts act through an authenticated helper and API with the same server permissions as the workspace: read status, prepare drafts, run imports and, for the owner, publish and roll back. Target: scoped API tokens per agent or integration, a read API for pages and collections, and every call recorded in the activity log (`AUDIT-001`).

**Acceptance evidence:** Run the helper's status, prepare and import commands as an admin with a private session file; see publish refused for the admin; create a scoped token and see a call outside its scope refused and logged.

*Status:* partial. The real helper is proved as a natively signed-in admin using a caller-owned mode-0600 file: status, preparation and reviewed import succeed; publication is refused. Scoped tokens store only hashes, bind to an active native person and credential version, and each call, including refusals and calls presenting an expired or revoked token, logs its opaque token ID, its actor when authenticated, and its fixed route and outcome. Pages have a current-draft read API. Approved by ct (22 Oct): only a natively signed-in owner creates and revokes tokens, each shown once; seven-day default, thirty-day hard maximum; explicit status, page-read and collection-read, draft-write and import-write scopes; a token cannot mint tokens, publish, roll back, erase, read the audit log or administer roles (those stay human); an out-of-scope call is refused and logged with its token ID; credentials are excluded from archives. Native collection reads and immediate grant revocation are implemented. Complete public-door proof of populated scoped collection reads through the helper remains required. AGENT-008 inherits the same native authority, scope, credential custody and audit boundaries.

### Analytics and reporting

#### STATS-001 — Traffic by page, source, device and campaign.

The workspace shows visits by page, day, referrer, device type, country or US state and UTM campaign, still without cookies or personal identifiers, and still not counting browsers that send Global Privacy Control or Do Not Track.

**Acceptance evidence:** Visit pages from a phone and a desktop with UTM tags and a referrer, then read the dashboard by page, source, device and campaign; a GPC visit is not counted.

*Status:* done. Public visits and the owner dashboard aggregate page, day, registrable referrer domain and channel, phone/tablet/desktop, country or US state, UTM medium/source and published owner-approved business campaign labels. GPC and DNT exclude visits before storage. Collection policy (ct 22 Oct 2026): `utm_campaign` is retained only when it matches, case-insensitively, a label approved in the published revision, stored as that label; other tagged visits count under 'Unapproved campaign tag' with no text kept; `utm_term`/`utm_content` are discarded. `utm_medium` maps to a fixed set (email, social, paid search, display, referral, affiliate, other); `utm_source` is kept only as an approved label or known source. Referrers keep only the registrable domain (no subdomain, path, query or port; IP literals, single-label, localhost and private hosts are Unknown), grouped into Search, AI assistants, Social, Local and review, Email and Other website. No cookies, raw URLs, IPs, user agents or visitor identifiers are stored. STATS-002, STATS-003 and STATS-005 inherit these collection boundaries and PRIV-001 consent obligations when their doors ship. Public visit responses set no cookie, and a tagged browser visit leaves the visitor with no cookie, so the clause's "without cookies" holds at the public door.

#### STATS-002 — Conversion goals and click insights.

The owner sets goals (form submissions, bookings, checkouts, signups, phone-number and email clicks, outbound clicks) and sees conversions and conversion rate by page, source and campaign, plus a simple funnel from landing page to goal. Each goal can be mapped to a Meta standard event and a Google Ads conversion action (`STATS-005`) and is raised in the browser as a `pane:goal` event for custom code (`PAGE-008`).

**Acceptance evidence:** Define a quote-form goal and a phone-click goal, complete each from a tagged campaign, and see them counted by page and campaign with a funnel.

*Status:* done. The owner lists goals in the editor (name, type, optional page and, for outbound, site) and publishes them with the site: form submissions (the page holding the contact form), phone-number clicks (`tel:` links), email clicks (`mailto:` links) and outbound clicks. A phone or email address becomes a link through the page-links field. A completion is stored as an aggregate count under the same coarse page, day, channel, device, location, approved campaign, referrer-domain, medium and source dimensions a visit keeps, from the page view it happens on: nothing is written to the visitor's device, no visitor identifier links a visit to a later goal, and a journey across pages is not stitched. A form goal counts once per stored message on the server, with the submitting page view's attribution; click goals post to `/site/visit/goal`. GPC and DNT visitors count nothing, no cookie is set and unapproved campaign text is discarded as in `STATS-001`. The dashboard shows each goal's visits and conversions with the conversion rate by page, channel and campaign and a visit-to-goal funnel, where visits are those of the goal's page (or the whole site). The tracker raises a browser `pane:goal` event carrying the goal name on each completion. Booking, checkout and signup goals arrive with `LINK-001`, `LINK-002` and `LINK-003`: each must record its completion through the same aggregate door and GPC refusal. Mapping goals to Meta and Google Ads events is `STATS-005`'s; the documented event value and consent gating for custom code are `PAGE-008`'s and `PRIV-001`'s.

#### STATS-003 — Vane and Google Analytics 4 with consent.

The owner connects Vane (first) or Google Analytics 4 by measurement ID through one Google tag that `STATS-005` reuses for Google Ads. Vane runs cookie-free; GA4 loads only after consent where `PRIV-001` requires it, and never under GPC.

**Acceptance evidence:** Connect Vane and see events arrive; connect GA4 and see it load only after consent and send page views and goals.

*Status:* done. Owners and admins publish, in the site settings, a Vane address (an HTTPS web address; a pasted `/vane.js` link is reduced to its origin) with its site ID, and/or a GA4 measurement ID (`G-` and 4 to 12 letters or digits); blank fields disconnect. Connections are part of the revision, so drafts and previews load nothing. A live page renders Vane's own cookie-free script tag and forwards each `pane:goal` to `vane(name)`; its content-security policy widens only for what is connected. GA4 renders a choice banner (Allow analytics, No thanks) that starts hidden; Google's tag loads only after Allow, the choice is remembered in the browser as `pane:consent:analytics` (a choice, not an identifier, and the only value the tag writes to the device), and it can be withdrawn at any time (analytics storage denied, `_ga` cookies cleared, no further events). Consent grants analytics storage only: advertising storage, user data and personalization stay denied and Google signals stay off. Page views and each goal reach Google as a snake_case event with `goal_name`; a form goal is sent from the thank-you view (`?sent`) of the stored message, because Google sends queued events seconds later than a form post allows, and that marker is dropped so a reload does not repeat it. Visitors who send Global Privacy Control or Do Not Track (header or browser property) get no Vane script, banner, loader or Google request, even with an allow choice saved earlier. Pane's server makes no request to either provider. `STATS-005` shares this Google tag: Ads and Meta events must extend this loader's consent state and keep advertising storage denied until `PRIV-001` advertising consent, and `PAGE-008` custom code inherits the same consent gate.

#### STATS-004 — Monthly owner report.

On the first business day of each month the owner receives a short report: visits, top pages, search clicks (`SEO-007`), enquiries and bookings by source, unanswered enquiries and open site problems.

**Acceptance evidence:** Advance the clock to a month boundary and see the report accepted by the mail provider with figures that match the dashboard.

*Status:* missing. No reports.

#### STATS-005 — Meta Pixel and Google Ads conversion tracking.

The owner connects the Meta Pixel by pixel ID and the Google tag for Google Ads by its `AW-` conversion ID from native connection panels, with no code. Page views go to both. Each `STATS-002` goal maps to a Meta standard event and to a Google Ads conversion action the owner picks from the connected account (or enters as a conversion label): by default a form submission sends `Lead`, a booking confirmed through `LINK-001` sends `Schedule`, a checkout confirmed through `LINK-002` sends `Purchase` with its USD value, a newsletter signup sends `CompleteRegistration` and a phone or email click sends `Contact`. Browser events fire when the goal completes, with an event ID. Optionally, Pane also sends the same event server-side from the stored submission through the Meta Conversions API and Google Ads enhanced conversions, with the visitor's email and phone normalized and SHA-256 hashed and the same event ID so the platform de-duplicates it. Everything waits for consent and nothing is sent under GPC (`PRIV-001`); the access tokens are installation secrets with their health in `LINK-005`.

**Acceptance evidence:** Connect a test Meta pixel and a test Google Ads account. From a visit tagged with `fbclid` and `gclid`, accept consent, then submit a quote form, complete a Dial booking and click a phone number. See `Lead`, `Schedule` and `Contact` in Meta Events Manager's Test Events with those names, see each mapped Google Ads conversion recorded through Tag Assistant, and with server-side sending on see the Conversions API events de-duplicated against the browser events by event ID and the enhanced conversion carrying only hashed identifiers. Repeat without consent and with GPC and see no request to Meta or Google, browser or server-side.

*Status:* missing. No Meta Pixel, Google Ads connection, goal-to-event mapping or server-side conversions.

### Team, roles and activity

#### ROLE-001 — Roles for editors, authors, moderators and reporting.

Beyond owner, admin and member, the owner assigns editor (edits pages and collections, cannot publish), author (writes and submits own posts only), comment moderator (approves, marks spam, deletes and replies to blog comments and receives comment notifications, `CMS-010`), inbox (reads and replies to enquiries) and reporting (reads analytics) roles. A person can hold several roles. Every role is enforced on the server (`ACCESS-001`).

**Acceptance evidence:** Invite one person per role and exercise every route as each; each sees and does only what its role allows, and only the owner, admins and comment moderators can act on the comment queue or receive comment notifications.

Assistance initiation: Native page writers and own-post authors explicitly initiate assistance within their current content authority. `tests/search.test.mjs` — “native page writers initiate private assistance within their current grant and retain actor-owned decisions” and “native authors write and submit only own posts and use assistance without exposing other content” prove direct server calls, own-post restrictions, refusal outside authority, combined grants, metadata audit, conflicts and next-request revocation. `scripts/ai-journey.mjs` — “editorInitiation” proves the existing editor at 1440 and 390. Assistance grants no publication rights. ROLE-002 retains review notifications and publishing delegation; ACCESS-001 retains server-side enforcement.

*Status:* partial. Pane-owned composable grants extend native member invitations without changing Base copies, sessions or last-owner protection. Editors edit and preview page and search drafts; inbox users read, explicitly reply and manage enquiries; reporting users read aggregate reports. Every current Pane route, preview and search handler enforces capabilities and omits inaccessible response data; grants revoke on the next request, including token calls. Approved by ct (22 Oct): only the owner assigns roles; grants compose by union and an explicit assignment replaces legacy member access; unassigned native members keep their ACCESS-001 read-only access until a grant replaces it; editors cannot change business and robots settings or publish; authors write and submit their own private posts through the native API; comment-moderator authority remains denied until its CMS doors exist. Inbox replies are explicit, idempotent sends that retain provider status and never retry automatically. Gap: the clause stays partial until every role is exercised: editor collection editing is now proved by CMS-001, and comment queue and notifications await CMS-010 (which must admit only owner, admin and comment moderators).

#### ROLE-002 — Review requests and publish delegation.

The owner can delegate publishing to named people, for all pages or one folder or collection. A review request notifies the publisher by email and push (`MOBILE-002`), and every delegated publication records who approved it.

**Acceptance evidence:** Delegate the blog to an admin, have an author submit a post, approve it as the admin from a notification, and see the approval recorded under the admin.

*Status:* missing. Only the owner can publish.

#### ROLE-003 — Designer-to-client handover.

A designer or agency builds a site, transfers ownership to the business owner, and keeps a contributor role the owner can revoke at any time.

**Acceptance evidence:** Build a site as a designer, transfer ownership to a new owner, see the designer drop to editor, and revoke them.

*Status:* done. The current owner explicitly transfers to an already admitted active business user after native fresh sign-in proof and confirmation of the target email. One audited transaction checks current session/operator authority, promotes the business user and demotes the designer to the Pane editor grant. Native last-owner and version fences remain; both people sign in again and prior agent tokens are revoked. The new owner revokes the contributor through native status administration, taking effect on the next request. No Base copies or alternative account/session system are introduced.

#### ROLE-004 — Two-step sign-in and passkeys for workspace users.

Every workspace person signs in through Base's native operator sign-in: an email sign-in link, or an identity provider (Auth, Google, Microsoft Entra ID or Okta) over OIDC. On top of that, each person can register passkeys (WebAuthn) and an authenticator-app one-time code (TOTP) with single-use recovery codes, and the owner can require two-step sign-in for every role or for owner and admin only; a person without it is sent to enroll before reaching the workspace. Signing in through an identity provider that reports multi-factor authentication satisfies the requirement. Losing a second factor is recovered by the owner, never by email alone, and every enrollment, removal and recovery is in the activity log (`AUDIT-001`).

**Acceptance evidence:** Require two-step sign-in for all roles; sign in as an editor with an email link and see the enrollment step before `/app`; register a passkey and sign in with it; register TOTP and see a wrong or reused code refused; use a recovery code once and see it refused the second time; sign in through an OIDC provider that reports MFA and reach `/app` without a second prompt; and read each event in the activity log.

*Status:* partial. Email-link and OIDC sign-in exist; no passkeys, TOTP, recovery codes or owner-required two-step sign-in.

#### AUDIT-001 — Activity log of every change.

One log records every edit, publication, rollback, setting change, connection change, import, erasure, role change and agent action (`AGENT-008`) with actor, time and subject. It is readable by the owner, exportable and survives erasure of the subject with the actor anonymized where required.

**Acceptance evidence:** Perform each kind of action, read the log in order, export it, erase a person and see their actor entries anonymized while the log remains.

*Status:* done. Successful current revision, publication, rollback, import, enquiry, native person/role and connection writes are recorded atomically with request attribution. The owner reads and exports the ordered metadata log; explicit non-owner account erasure removes identifying account data and anonymizes its activity attribution. Approved by ct (22 Oct): an owner-only, append-only metadata log and export, and owner-only erasure; no bodies, addresses, request queries or credentials in events; no automatic purge; explicit non-owner account erasure permanently anonymizes that actor's entries while the log stays. Future content, connector, agent and role doors (CMS-001, CMS-004, CMS-010, LINK-005, AGENT-008, ROLE-002/003/004) inherit transactional audit before shipping. Native link approval/callback/unlink and settings are proved with a network-edge provider, using persisted owner approval attribution. The shared erasure checkpoint refuses a pre-erasure archive when supplied with the current erasure journal. A current archive restores the retained ordered metadata log with anonymous actor attribution; the erased address, prior session and API token cannot regain access. A fresh destination requires that current journal to know about later erasure. Recorded publication approvals are migrated; other events before this migration cannot be reconstructed.

### Moving in from incumbents

#### IMPORT-001 — WXR publishing platform import.

Pane imports a WXR publishing platform export (WXR XML) from hosted WXR publishing platform or self-hosted WXR publishing platform: pages, posts, categories, tags, authors, featured images and media files fetched from their references, menus where present, comments (approved, pending and spam, with author name, email, URL, date and reply threading) into `CMS-010`, and every old URL mapped for redirects. Shortcodes and plugin blocks it cannot render are listed, not dropped silently.

**Acceptance evidence:** Import a real hosted WXR publishing platform export with 100 posts, media and at least 50 comments including threaded replies and pending ones, review the plan and its exceptions (including the comment counts by state), apply as an unpublished draft, see every comment on its post with the same threading and state, and open every old URL on the new site through its redirect. The import passes only when: every source page, post, collection item, event and gallery image is present on the new site or listed in the `IMPORT-005` report with a reason; each page's, post's and item's visible text matches the source's after whitespace normalization; every source image is fetched and served through `MEDIA-002` or listed as unfetchable; every old URL from the source sitemap and crawl answers 301 to a new URL that answers 200; on each imported page, blog post, collection item and event (its body and every rich-text field, held in the `CMS-011` editor) every source link and button is present with the same destination (internal targets resolved through the URL map to the new URL, anchors to the matching section anchor, files to their `MEDIA-001` copy, and external, `mailto:`, `tel:` and `sms:` targets unchanged), each source heading has the same level, each source list is a list of the same type with the same items, and each inline image is in the same place in the body with its caption and alt text; and the applied counts per content type equal the report's counts.

*Status:* partial. Documented synthetic WXR 1.0–1.2 reader imports supported pages as unpublished semantic snapshots with heading/list/inline-link/formatting and section-anchor fidelity and reports posts, comment state/parent/post metadata, authors, taxonomy, menus, shortcodes and media references as exceptions. The fixture inventories 100 posts and 50 threaded/approved/pending/spam comments; two supported pages are applied and reconciled, with no native post/comment success claimed. Gap: native posts/taxonomy/authors/menus and threaded comments, complete published-page capture/fidelity, original media delivery, editable rich bodies and every old-URL redirect await CMS-004/010/011, PAGE-014, MEDIA-001/002 and IMPORT-006.

#### IMPORT-002 — XML-export site builder import.

Pane imports an XML-export site builder site from its WXR publishing platform-format export plus a crawl of the published site for what the export omits, keeping the URL map. Each XML-export site builder blog page becomes its own blog (`CMS-004`) with its posts, feed URL and comments (`CMS-010`). Restaurant menu blocks become items in a menu-items collection (`CMS-001`) with section, name, description and USD price, shown through a collection list (`CMS-003`). Calendar (events) pages are imported into the events collection (`CMS-009`) with each event's title, description, image, start and end time in the site's time zone, location and its register or buy link, read from the calendar page's published event data, and old event URLs redirect to the new event pages. Gallery pages and gallery sections are rebuilt as gallery blocks (`PAGE-012`) with their images and captions, and other page layouts are rebuilt as sections from the crawl, with XML-export site builder blocks mapped to the `PAGE-014` catalog (text with its heading levels, formatting, lists and links; button, quote, line, spacer, accordion, social links, audio, code, chart, scrolling text and shape blocks) and every link and button target kept. Blog post bodies are mapped the same way into the `CMS-011` editor, keeping inline images with their captions, quotes, video embeds, buttons and links. Each XML-export site builder form block becomes a working `FORM-001` form on the same page with the same fields in the same order, each field's type, label, description and required setting, the submit label, the confirmation message or redirect, and the notification recipients (`FORM-003`); a field type with no equivalent is listed in the report. Products are written to a Stall product import file (or listed with their Stripe or PayPal replacements) because checkout belongs to Stall (`LINK-002`), and scheduling blocks keep their Acuity link (`LINK-001`). Whatever still cannot map is listed in the report (`IMPORT-005`), never left as an unexplained to-do.

**Acceptance evidence:** Import a test XML-export site builder site with two blog pages with comments, a calendar page of 12 events (past and upcoming, one with a product block), a gallery page, a menu block of 20 items and a scheduling block; review the report and apply. The import passes only when: every source page, post, collection item, event and gallery image is present on the new site or listed in the `IMPORT-005` report with a reason; each page's, post's and item's visible text matches the source's after whitespace normalization; every source image is fetched and served through `MEDIA-002` or listed as unfetchable; every old URL from the source sitemap and crawl answers 301 to a new URL that answers 200; on each imported page, blog post, collection item and event (its body and every rich-text field, held in the `CMS-011` editor) every source link and button is present with the same destination (internal targets resolved through the URL map to the new URL, anchors to the matching section anchor, files to their `MEDIA-001` copy, and external, `mailto:`, `tel:` and `sms:` targets unchanged), each source heading has the same level, each source list is a list of the same type with the same items, and each inline image is in the same place in the body with its caption and alt text; and the applied counts per content type equal the report's counts. In addition: each blog page is its own blog with its own feed and every comment on its post with threading and state; every event is in the events collection with correct local times, its old URL redirecting to it and the upcoming split right; the 20 menu items are in the menu-items collection with their prices; the scheduling block keeps its Acuity link; the product is in a Stall import file; a post holding headings, a list, two inline images with captions, a quote, a YouTube video, a button and links to a service page, another post and a PDF passes the link, heading, list and inline-image checks; and a contact form block with a required field and a field description becomes a `FORM-001` form that refuses the empty required field and delivers a test submission to the same recipient.

*Status:* missing. No XML-export site builder import.

#### IMPORT-003 — Crawl-only site builder import.

Because crawl-only site builder offers no full site export, Pane imports a crawl-only site builder site by crawling its published pages and blog (and the blog's RSS) with the owner's proof of domain control, rebuilding pages from the content and keeping the URL map.

**Acceptance evidence:** Import a published crawl-only site builder test site with a blog by crawl, review the mapping and apply. The import passes only when: every source page, post, collection item, event and gallery image is present on the new site or listed in the `IMPORT-005` report with a reason; each page's, post's and item's visible text matches the source's after whitespace normalization; every source image is fetched and served through `MEDIA-002` or listed as unfetchable; every old URL from the source sitemap and crawl answers 301 to a new URL that answers 200; on each imported page, blog post, collection item and event (its body and every rich-text field, held in the `CMS-011` editor) every source link and button is present with the same destination (internal targets resolved through the URL map to the new URL, anchors to the matching section anchor, files to their `MEDIA-001` copy, and external, `mailto:`, `tel:` and `sms:` targets unchanged), each source heading has the same level, each source list is a list of the same type with the same items, and each inline image is in the same place in the body with its caption and alt text; and the applied counts per content type equal the report's counts. The source's page and post list is its published sitemap plus the crawl, and blog posts are checked against the blog's RSS.

*Status:* partial. Native owners and admins explicitly capture a published crawl-only site builder sitemap, same-origin linked pages and blog RSS after an operator-bound expiring DNS TXT proof. The reviewed exact-byte capture maps supported semantic pages (headings and lists and inline destinations and section anchors) to an unpublished draft, retains an auditable proof receipt, reconciles counts and supports retained report and undo; missing captures and native post and media and form and fidelity exceptions remain explicit. Offline uploads grant no network authority. Gap: native blog bodies, rich editing, complete-page text and framing fidelity, original media delivery and every old-URL redirect await CMS-004 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. Conservative default ADOPTED pending ct approval: native owner and admin consent per crawl, exact DNS-controlled public HTTPS origin only, public-address screening, no source redirects and credentials and scripts and forms, bounded capture, receipt retained with import custody; scoped tokens cannot start outbound crawls. DNS and source edges are synthetic; no live incumbent receipt is claimed.

#### IMPORT-004 — Visual and generated site builder import.

Pane imports collection-based visual site builder and design-first visual site builder CMS CSV exports (`CMS-007`) and their published pages by crawl, and AI-generated site builder sites by crawl, with the same review, exceptions and URL map.

**Acceptance evidence:** Import a collection-based visual site builder site with two collections, a design-first visual site builder site with one collection and a published AI-generated site builder site by crawl, review exceptions for each and apply. The import passes only when: every source page, post, collection item, event and gallery image is present on the new site or listed in the `IMPORT-005` report with a reason; each page's, post's and item's visible text matches the source's after whitespace normalization; every source image is fetched and served through `MEDIA-002` or listed as unfetchable; every old URL from the source sitemap and crawl answers 301 to a new URL that answers 200; on each imported page, blog post, collection item and event (its body and every rich-text field, held in the `CMS-011` editor) every source link and button is present with the same destination (internal targets resolved through the URL map to the new URL, anchors to the matching section anchor, files to their `MEDIA-001` copy, and external, `mailto:`, `tel:` and `sms:` targets unchanged), each source heading has the same level, each source list is a list of the same type with the same items, and each inline image is in the same place in the body with its caption and alt text; and the applied counts per content type equal the report's counts. The rule is applied to each of the three sites separately, and every CSV row of each collection-based visual site builder and design-first visual site builder collection is an item with each field's value equal to the CSV's.

*Status:* partial. Separate DNS-controlled, explicitly authorized collection-based visual site builder, design-first visual site builder and AI-generated site builder crawls and offline captures map supported semantic pages to unpublished drafts, preserve their headings and lists and inline destinations and anchors and report capture and media and form and fidelity exceptions. Every row and exact field value in two collection-based visual site builder collections and one design-first visual site builder collection is retained as an unsupported collection item. Exact-byte proof receipts, reviewed apply, retained reports and undo use the same import doors. Gap: native CMS CSV item writes and bodies, rich editing, complete-page text and framing fidelity, original media delivery and every old-URL redirect await CMS-001, CMS-007 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. IMPORT-003 conservative crawl default ADOPTED pending ct approval applies to all three providers; synthetic DNS and source-network proof is not a live incumbent receipt. Offline capture envelopes are Pane interchange, not official provider export claims.

#### IMPORT-005 — Migration report and URL map.

Every import shows, before anything is written, a report of what will map where, what will not (with reasons), counts per content type (pages, posts, comments by state, collection items, events, galleries, media, products handed to Stall), every old URL and its new target, media that could not be fetched, and each form's old destination. Apply needs the report's fingerprint; undo works while the draft is unpublished (`MOVEIN-001`). After apply, the report is re-checked against the new site with the import pass rule every incumbent import (`IMPORT-001` to `IMPORT-004`) states, including its link, button, heading, list and inline-image checks on every page, post, collection item and event, and any item that fails it (for example a link whose internal target did not import) is added to the report with its reason. The report also states plainly what stays behind with the old platform, including its traffic and sales analytics history.

**Acceptance evidence:** Run an import with unsupported content, comments, a post linking to a page the import skips and a broken image link; read the report, see the post's dangling link listed after apply, with its per-type counts, apply with its fingerprint, see the applied counts equal the report's, and undo.

*Status:* done. All current import doors show a SELECT-only reviewed inventory with mapped targets and unsupported reasons, per-type source/planned/applied/exception counts and comment states, every supplied source URL, media not fetched, old form destinations and traffic/sales history left behind. Apply requires the exact fingerprint; the retained report rechecks native snapshot fields plus production-rendered text, links, buttons, headings, lists and inline images, marks missing internal targets and unverified old-domain redirects, and reconciles each applied count to its reviewed planned count. Unsupported posts/comments/items/events/galleries/media remain reasoned exceptions, not successful imports. The applying operator can reopen the report from retained original bytes and undo an unpublished draft. IMPORT-001/002/003/004 and CMS-007 inherit these report, reconciliation and undo obligations as additional native targets ship.

#### IMPORT-006 — Verified cutover with the old site kept.

Cutover is a checked step: Pane confirms the new site's pages, redirects, forms and lead routes work on a preview hostname, that mailbox records are kept (`DOMAIN-003`) and that every registrar email forwarding alias has been recreated and proven (`DOMAIN-005`), then switches the domain (`DOMAIN-001`) while the old site stays reachable until the owner closes it, and rolls the DNS back in one action if needed.

**Acceptance evidence:** Cut a test domain with Google Workspace MX records and XML-export site builder email forwarding over from an old host: see cutover refused until every forwarding alias is proven, see pre-cutover checks pass, then roll back and forward again with mailbox mail and every forwarded alias still delivering.

*Status:* missing. No cutover.

#### IMPORT-007 — Enquiry and subscriber history import.

An owner moving in brings their history: past form submissions exported from XML-export site builder (form storage and contacts), crawl-only site builder (form submissions CSV) or hosted WXR publishing platform (form responses CSV) import into the inbox with their original dates, form and fields, marked as imported and not re-notified; and the old platform's newsletter subscriber list imports into Mango or Mailchimp (`LINK-003`) with each subscriber's original consent date and source carried and unsubscribed or bounced contacts kept suppressed, never re-subscribed. Analytics history can come too: a monthly visits-by-page CSV exported from XML-export site builder Analytics (or crawl-only site builder or hosted WXR publishing platform stats) imports as a baseline that `STATS-001` charts before Pane's own counts begin, marked as imported; without one, the migration report (`IMPORT-005`) says that traffic and sales history stays with the old platform.

**Acceptance evidence:** Import an XML-export site builder form-submissions CSV of 200 rows and a subscriber list with 20 unsubscribed contacts; see the 200 enquiries in the inbox with original dates and no notifications sent, and see the subscribers in Mango and in a Mailchimp test audience with consent dates and source kept and the 20 unsubscribed contacts suppressed. Import a 12-month XML-export site builder Analytics visits-by-page CSV and see each month's visits per page in `STATS-001`, labeled imported, matching the CSV's totals.

*Status:* missing. Only the static-site JSON move-in exists; no submission or subscriber import.

### Portability, privacy and US norms

#### EXPORT-001 — Open-format site export.

Besides the installation archive (`BACKUP-001`), the owner exports content in open formats: WordPress WXR for pages and posts, CSV for each collection and form, a ZIP of original media, and a static HTML copy of the live site that runs on any host.

**Acceptance evidence:** Export a populated site in every format, import the WXR into WordPress, open the CSVs, and serve the static copy from a plain web server.

*Status:* partial. Only Pane's own installation archive exports.

#### PRIV-001 — Consent for analytics and third-party embeds.

Pane's own counting needs no consent. When the owner adds GA4, the Meta Pixel, the Google tag for Google Ads (`STATS-005`), custom header code (`PAGE-008`) or a third-party embed, a consent banner appears with US-appropriate choices, Global Privacy Control is honored as an opt-out of sale and sharing, and nothing third-party loads before the choice. Under GPC no advertising pixel or tag loads at all and no server-side conversion (`STATS-005`) is sent for that visit.

**Acceptance evidence:** Add GA4, the Meta Pixel, a Google Ads tag and a YouTube embed, visit with and without GPC, and see no third-party request before consent, and none at all under GPC for GA4, the Meta Pixel or the Google tag; submit a form under GPC and see no Conversions API or enhanced-conversion request sent.

*Status:* partial. Current GA4 and embed doors are consent-gated, revocable and suppressed under GPC, including saved grants. Gap: the explicit Meta and Google Ads and server-conversion journey requires STATS-005, while PAGE-008 now proves custom-code consent, privacy refusal and current-session withdrawal under its ct-approved default. The provider journey remains unproved.

#### PRIV-002 — Person-level privacy requests.

For a CCPA or similar request, the owner finds everything stored about one email address (enquiries, consents, files, blog comments, subscriber records and the CRM deliveries Pane made), exports it for the person and erases it in one action, with the erasure fenced against old backups (`ERASE-001`) and the downstream services listed for follow-up.

**Acceptance evidence:** Submit three forms as one person, run a request by email, export their data, erase it, and see every record gone, the fence in place and the CRM deliveries listed.

*Status:* partial. Owner-only email lookup/export covers current enquiries, replies, queued intake, account/role/external-identity records, credential-free access metadata and activity. Explicit erasure requires native fresh proof and commits all matched D1 deletions, account/activity anonymization, replay tombstones, old-archive redaction checkpoint and transfer invalidation in one guarded transaction. A concurrent new record aborts rather than permitting partial erasure. Pending durable enquiries are included and fenced before deletion; an owner account requires handover first. Existing single-account erasure now carries the same old-archive checkpoint. Browser-local consent choices have no email identifier; recorded acknowledgment mail services are listed for owner follow-up without automatic outbound erasure. Gap: real CRM delivery inventory/receipt proof awaits FORM-005. FORM-001 files, FORM-008 consents, CMS-010 comments and LINK-003 subscribers inherit lookup, export, erasure and backup fencing before shipping.

#### PRIV-003 — Policy and accessibility statement starters.

Pane offers starter privacy policy, terms and accessibility statement pages that list what this site actually collects and which services it connects, for the owner to review; they are clearly marked as starters, not legal advice.

When AI assistance is connected, the actual-service inventory and privacy starter name OpenAI as the AI processor accessed through Base AI and describe the selected page and named image inputs sent only after the owner’s explicit request; pre-request consent copy makes the same disclosure. This addition does not certify provider terms, legal compliance or accessibility.

**Acceptance evidence:** Connect GA4 and a CRM, generate the privacy policy starter, and see both services named; edit and publish it.

*Status:* partial. Privacy, terms and accessibility starters derive from the actual revision and are clearly labeled for owner review, not legal advice. GA4, Vane, connected embed origins, current form fields, Turnstile and applicable acknowledgment relay are named truthfully. Generation never overwrites an existing page and uses the normal immutable draft and owner publication path. Gap: the acceptance journey naming a real connected CRM still requires FORM-005 and an authorized CRM tenant. FORM-005, FORM-008, CMS-010, FORM-001 and LINK-003 must extend the real collection and connection inventory when they add a door.

#### PRIV-004 — Security headers on every page.

Workspace and live pages send a strict content security policy, frame protection, `nosniff`, a referrer policy and a permissions policy; the live site's policy widens only for embeds the owner added (`PAGE-008`).

The installation's shared Lobby (`/`), sign-in (`/signin` and `/auth/*` pages) and setup (`/setup`) documents are workspace pages for this clause: each sends the same permissions policy, `camera=(), microphone=(), geolocation=()`, as workspace and live pages, without changing their sign-in behavior or content security policy. That policy also applies to every frame inside a page and an embed's `allow` attribute cannot override it; the live site delegates one of these features only to a named embed's own origin, on the page holding it, after consent (`PRIV-001`), and only where a target clause names that need.

The current embed door stores a supported HTTPS provider URL in an immutable page revision. Only its published page lists that exact origin in frame-src; workspace and draft previews stay inert. Visitor consent is per provider origin and can be revoked; GPC keeps these embeds off even after saved consent. PAGE-008, MEDIA-004, PRIV-001, LINK-001, STATS-003 and STATS-005 inherit the same origin, consent and workspace boundaries when they add a door. No current embed delegates device permissions.

**Acceptance evidence:** Read the headers on every page type and see the policy; add an embed and see only its host added.

*Status:* done. Current first-party HTML page types carry their security policy. Native auth refusals are preserved, and owner-approved embeds widen only their published page’s frame policy after an inert draft, with explicit visitor consent and GPC suppression.

#### LOCALE-001 — US defaults.

The workspace and live site default to US English, the business's US time zone with daylight saving, US date and time formats, USD prices, US phone and address formats, and Sunday-start calendars; a business can change each.

**Acceptance evidence:** Set the time zone to America/Denver, and see workspace dates, scheduled times and opening hours in local US format with USD prices.

*Status:* done. US English, USD, US phone and address formatting and Sunday-start calendars are the defaults. Owners and admins can change locale, currency, phone and address formats and calendar start through revisioned settings; the saved business zone applies to opening hours and all current workspace and schedule dates, including daylight saving. Editable page details publish formatted opening hours, prices, phone and address with a business-local month calendar. New calendar and CMS doors inherit these published defaults.

### Owner mobile

#### MOBILE-001 — Responsive owner workspace on a phone.

Every workspace task works on a 390-wide phone browser: editing, previewing, approving, replying to enquiries and reading stats, with no horizontal scroll.

**Acceptance evidence:** Run the full browser journey at 390 wide, including the target editor, approvals and inbox replies, with no overflow and a passing accessibility run.

*Status:* partial. The current workspace is checked for overflow at 390 wide; the target editor, inbox replies and approvals on a phone are not built.

#### MOBILE-002 — Native iOS and Android owner app.

A native owner app sends push notifications for new enquiries, review requests and site problems, lets the owner reply, approve and publish, post to the blog with photos from the camera, and read stats. Its post editor writes `CMS-011` bodies with every paragraph style, inline format, list and link destination, and image (camera or library, with caption and alt text), gallery, quote, button, line and video embed blocks; any other block in a post is shown as a labeled placeholder and kept unchanged when the post is saved from the phone. It uses the installation's own sign-in and holds no content offline beyond what the owner opens.

**Acceptance evidence:** Install the app on iOS and Android test devices, receive a push for a new enquiry, reply, approve a review request and publish a photo post holding an H2, a bulleted list, a link to a page and two camera photos with captions; the live post passes the `CMS-011` DOM checks. Edit a desktop-written post containing a form block on the phone and see the form block unchanged after saving.

*Status:* missing. No native app.

### Automation and follow-up

#### AUTO-001 — Form-triggered automations.

The owner sets rules on form submission: acknowledge the sender, notify people, create a follow-up task, post to Nook, Slack or Microsoft Teams, route to a CRM or tag the enquiry, with conditions on form and field values.

**Acceptance evidence:** Create a rule that posts quote requests over $5,000 to a Nook channel, a Slack test channel and a Microsoft Teams test channel and tags them; submit two forms and see only the large one posted to all three and tagged.

*Status:* missing. No automations.

#### AUTO-002 — Scheduled automations.

Time-based rules run on the owner's schedule in their US time zone: holiday-hour banners, recurring reminders to review stale pages, and expiring promotions.

**Acceptance evidence:** Schedule a holiday banner for Thanksgiving and a quarterly page-review reminder, advance the clock, and see both happen at local time.

*Status:* done. Approved holiday/promotion windows and recurring stale-page reminders execute through the Worker cron in the business US time zone. Exact revision approval, durable execution history, review actions, replay refusal and daylight-saving behavior are proven; reminders remain in the workspace.

#### AUTO-003 — Share new posts to social accounts.

On publication a post can be shared to the business's connected Facebook Page, Instagram, LinkedIn Page or X account with owner-approved text.

**Acceptance evidence:** Connect a test Facebook Page, Instagram professional account, LinkedIn Page and X account, publish a post with sharing on, and see each of the four shares created with its link (the Instagram share with the post's featured image).

*Status:* missing. No social connections.

#### AUTO-004 — Site problem alerts.

Pane alerts the owner when a form delivery fails, a connection breaks, a certificate or domain is near expiry, a page returns errors or links break, and can hand external uptime checks to Uptime.

**Acceptance evidence:** Break a webhook, expire a test certificate and add a broken link; see one alert per problem by email and push, and see Uptime monitors created for the live site on request.

*Status:* missing. No alerts.

### AI site building

#### AI-001 — Draft a whole site from business facts.

From the owner's business facts (name, services, service area, hours, prices, team, tone, photos), Pane drafts a complete site: pages, sections, collections, copy, menus, search titles and structured data, using the owner's photos or clearly marked placeholders. The result is an unpublished draft the owner previews and edits; nothing is published without approval, and no reviews, credentials or prices are invented.

**Acceptance evidence:** Enter facts for a test plumbing business (six services with USD prices, two staff, weekly hours, two real reviews), receive a draft site within two minutes and preview every page. A check over the draft's text and structured data passes only when: every price, review, staff name, credential, phone number and opening hour in the draft equals an entered fact or is marked as a placeholder; every entered service has its own page or collection item; every entered staff member and review appears; and every image is an owner photo or a marked placeholder. Publish after edits.

*Status:* missing. Whole-site generation from verified business facts is not implemented; current owner assistance is scoped by AI-002 and AI-003.

#### AI-002 — Writing, alt text and translation assist.

In the editor, AI rewrites, shortens and adjusts the tone of selected text, drafts alt text for images, and translates pages into Spanish or other languages as separate draft pages; every suggestion is accepted or rejected by the editor.

**Acceptance evidence:** Rewrite a paragraph, draft alt text for five images and translate the home page to Spanish; accept some suggestions and reject others, and see only accepted text in the draft.

Interim product default approved by CT with riders on 26 October 2026: only the authenticated native owner may explicitly request assistance. The server records the generation click with actor, time, operation, selected page, source revision, named image identifiers and request identifier. Before the request, consent copy names OpenAI as the AI processor accessed through Base AI and identifies the selected content and named images being sent. Only that selected page’s content and necessary page-local context and explicitly named image inputs may be sent. Other pages, unrelated unpublished material, revision history, visitor data, form submissions, enquiries, account records and secrets are excluded. Linked targets are not fetched. Every proposal remains pending until individually accepted or rejected; generation changes no draft. Acceptance creates only a new immutable unpublished draft, and translations create separate draft pages. Acceptance atomically checks the reviewed revision and inherits PAGE-006 durable reopen, five-step undo and redo, retained work and explicit conflict resolution without silent overwrite. Publication remains a separate explicit approval under the existing publication guarantees. No automatic publication or other outbound action follows generation or acceptance. The audit records only actor, action, time, operation, identifiers, revisions, provider, model, decision and sanitized outcome metadata; it contains no prompt or output bodies, content excerpts, image bytes, signed image links, credentials or raw provider errors. PRIV-003 policy starters name OpenAI when assistance is connected, remain labeled editable drafts and preserve existing pages.

Evidence limits: approval of these defaults is not implementation acceptance. Provider-fake evidence and real-model evidence must be labeled separately. Provider-fake journeys do not establish OpenAI acceptance, provider data handling, model quality or cost. Privacy, legal compliance, accessibility, translation quality and search rankings are not certified by this ruling. The original target and acceptance journey remain binding, and this ruling changes no clause status.

CMS-011 retains the remaining full catalog and destinations; PAGE-014 retains its remaining catalog and destinations. AI-004 retains bulk work, SEO-010 retains multilingual-site delivery and AGENT-008 retains USD budgets and agent controls.

Scope clarification: A native owner using the editor can satisfy AI-002’s functional acceptance; that journey does not require a non-owner actor. ROLE-001 owns editor and author initiation of assistance within their existing content permissions, enforced server-side by ACCESS-001. The owner-only interim default grants no additional role authority. AI-002 remains partial while applicable ROLE-001 initiation is unproved, even if its owner functional journey passes. Retain selected-text rewriting, shortening and tone adjustment, alt text for five images, Spanish and other-language translation into separate draft pages, individual acceptance and rejection, accepted-only draft changes, and every standing payload, audit, five-step undo and redo, and conflict rider. This clarification approves no implementation, status promotion or completion.

*Status:* done. CMS-011 retains the remaining full catalog and destinations; PAGE-014 retains its remaining catalog and destinations. AI-004 retains bulk work, SEO-010 retains multilingual-site delivery and AGENT-008 retains USD budgets and agent controls.

The ROLE-001 scope clarification now admits writing assistance by native page writers and authors of their own private posts, within those existing content grants. The historical owner-only interim boundary remains in force for AI-003 search review.

Current scope proof: Provider fake: `tests/search.test.mjs` — “native page writers initiate private assistance within their current grant and retain actor-owned decisions” (native grant checks, private decisions, refusal, revocation, stale conflicts and code-authoring boundary); “native authors write and submit only own posts and use assistance without exposing other content” (native own-post foundation, all five writing modes, five image inputs, separate Spanish draft, unchanged source and unrelated content, individual decisions, five durable undo and redo steps, conflicts and combined-grant privacy). `scripts/ai-journey.mjs` — “editorInitiation” (all writing modes, five named images, separate Spanish draft, private decisions, five durable undo and redo steps, audit, publication refusal, revocation, icon tooltips and no overflow at 1440 and 390).

#### AI-003 — Search and content suggestions with approval.

AI reviews pages for search and clarity (titles, descriptions, headings, internal links, structured data gaps) and proposes edits as a draft the owner approves.

**Acceptance evidence:** Run the review on a weak page, see proposed titles, descriptions and links, accept two and publish.

Interim product default approved by CT with riders on 26 October 2026: only the authenticated native owner may explicitly request assistance. The server records the generation click with actor, time, operation, selected page, source revision, named image identifiers and request identifier. Before the request, consent copy names OpenAI as the AI processor accessed through Base AI and identifies the selected content and named images being sent. Only that selected page’s content and necessary page-local context and explicitly named image inputs may be sent. Other pages, unrelated unpublished material, revision history, visitor data, form submissions, enquiries, account records and secrets are excluded. Linked targets are not fetched. Every proposal remains pending until individually accepted or rejected; generation changes no draft. Acceptance creates only a new immutable unpublished draft, and translations create separate draft pages. Acceptance atomically checks the reviewed revision and inherits PAGE-006 durable reopen, five-step undo and redo, retained work and explicit conflict resolution without silent overwrite. Publication remains a separate explicit approval under the existing publication guarantees. No automatic publication or other outbound action follows generation or acceptance. The audit records only actor, action, time, operation, identifiers, revisions, provider, model, decision and sanitized outcome metadata; it contains no prompt or output bodies, content excerpts, image bytes, signed image links, credentials or raw provider errors. PRIV-003 policy starters name OpenAI when assistance is connected, remain labeled editable drafts and preserve existing pages.

Evidence limits: approval of these defaults is not implementation acceptance. Provider-fake evidence and real-model evidence must be labeled separately. Provider-fake journeys do not establish OpenAI acceptance, provider data handling, model quality or cost. Privacy, legal compliance, accessibility, translation quality and search rankings are not certified by this ruling. The original target and acceptance journey remain binding, and this ruling changes no clause status.

SEO-005 retains structured-data implementation, AI-004 retains bulk work and AGENT-008 retains USD budgets and agent controls.

*Status:* done. SEO-005 retains structured-data implementation, AI-004 retains bulk work and AGENT-008 retains USD budgets and agent controls.

#### AI-004 — AI collection and bulk content operations.

AI creates a collection schema from a description or a pasted list, fills items from source text the owner provides, and makes bulk edits (for example update every service's price range) as one reviewable draft.

**Acceptance evidence:** Paste a price list, see a services collection proposed and filled, then ask for a bulk change and approve the diff.

*Status:* missing. No collection or bulk AI operations.

## Push further

Agents run the website for the owner, beyond what Framer, Webflow and Durable ship today: they build from verified facts, keep the site true, and measure its results in real enquiries and bookings. Each clause names what the agent does, on which data, and under what human control. No agent publishes, spends or contacts anyone outside the owner's grants.

### Agents that build and keep the site true

#### AGENT-001 — Interview the owner and build from verified facts.

*What the agent does:* Interviews the owner by chat or voice (on the web or the phone app) about the business, then checks each fact against sources the owner names: their Google Business Profile, existing website, Orbit services and Dial availability. It builds the draft site (`AI-001`) only from confirmed facts, marks each claim with its source, and asks about anything it could not confirm instead of guessing.

*Data:* The interview, the owner's connected profiles and existing site, and the business's own records in Orbit and Dial when connected.

*Human control:* The owner confirms every fact, offer, price and staff name, and approves the preview before publication. The agent cannot publish, invent reviews, credentials or prices, or contact anyone.

**Acceptance evidence:** Run the interview for a test business with a connected Google Business Profile that disagrees with one answer; see the conflict raised, each published claim traced to a source, and nothing live before the owner approves.

*Status:* missing. No agent; the interview, fact store and sourcing do not exist.

#### AGENT-002 — Keep business facts current across the site.

*What the agent does:* Watches for facts going stale: hours and holiday hours that differ from Google Business Profile, services or prices changed in Orbit, staff who left, seasonal promotions past their date, and pages not reviewed in six months. It drafts only the affected pages, items and redirects as one revision.

*Data:* Site revisions, collections, Google Business Profile (`SEO-008`), Orbit and Dial records, schedules (`CMS-005`).

*Human control:* Each change arrives as a draft with its reason and source; the owner previews and approves. Price and offer changes always need the owner, even when publishing is delegated.

**Acceptance evidence:** Change a service price in Orbit and holiday hours in the profile; see one draft that changes only the affected page, item and structured data, with sources, waiting for approval.

*Status:* missing. No fact watching.

#### AGENT-003 — Prove every enquiry reaches a person.

*What the agent does:* With the owner's permission, sends clearly labeled test submissions through each form on a schedule and checks the whole path: stored, notification accepted, CRM record created (`FORM-005`), booking handoff working. On a failure it identifies the broken step, files a repair task to the right person and re-checks after repair; it also flags real enquiries that have no owner or reply (`FORM-006`).

*Data:* Forms, delivery states, CRM and booking connection states, enquiry status.

*Human control:* The owner turns test submissions on, sets their schedule and label, and they are excluded from stats and CRM pipelines. The agent cannot pose as a customer to anyone outside the business or change a route without approval.

**Acceptance evidence:** Break the HubSpot connection; the next scheduled test finds it, names the failing step, notifies the owner, and passes after repair, with no test record left in reports.

*Status:* missing. Enquiries reach the workspace inbox (`INBOX-001`) but nothing checks delivery; no agent.

#### AGENT-004 — Recover lost search traffic and broken paths.

*What the agent does:* Watches Search Console clicks (`SEO-007`), 404s from old URLs, broken links and slow pages. When traffic to a page drops or an old URL starts failing, it explains the likely cause with evidence and drafts the fix: a redirect, a restored page, a better title or a smaller image.

*Data:* Search Console data, server 404 counts, link checks, Core Web Vitals (`HOST-001`), revision history.

*Human control:* Fixes are drafts the owner approves. The agent never promises rankings and reports uncertainty with each diagnosis.

**Acceptance evidence:** Delete a page that receives search clicks without a redirect; the agent reports the 404s with the lost clicks and drafts the redirect; approve it and see the 404s stop.

*Status:* missing. No search data or link checks.

#### AGENT-005 — Measure changes against real leads and bookings.

*What the agent does:* Joins page revisions with conversions (`STATS-002`): enquiries, bookings and purchases confirmed by Orbit, Dial, Stall or Stripe. It proposes a limited change (headline, form length, call-to-action) with a stated hypothesis, runs it as a before-and-after comparison or an A/B split, and reports the result with its confidence.

*Data:* Revisions, conversion goals, CRM and booking outcomes, traffic by source.

*Human control:* The owner approves each experiment, its traffic split and duration, and every live claim. The agent reports uncertainty, never treats clicks as revenue and ends an experiment the owner stops.

**Acceptance evidence:** Approve an A/B test of two contact-page headlines; see traffic split as approved, conversions counted from real form submissions, and a final report with confidence and a recommended winner the owner can publish.

*Status:* missing. Revisions and day counts exist but no conversion data or experiments.

#### AGENT-006 — Move a business off its old platform.

*What the agent does:* Reads the old site (`IMPORT-001` to `IMPORT-004`), proposes the page and collection mapping, rebuilds layouts it cannot import directly, tests every old URL's redirect and every form's lead route on a preview hostname, and prepares the cutover plan (`IMPORT-006`).

*Data:* The old site's export and published pages, its URL list, its form destinations and DNS records.

*Human control:* The owner reviews the migration report and every listed loss, proves domain control and chooses when to cut over and roll back. The old site stays live until the owner closes it.

**Acceptance evidence:** Migrate a test XML-export site builder site; see the mapping, the rebuilt pages, a redirect test with every old URL passing, form routes tested, and a cutover the owner approves and then rolls back once.

*Status:* missing. Only the reviewed static JSON move-in exists (`MOVEIN-001`).

#### AGENT-007 — Follow up unanswered enquiries under an approved policy.

*What the agent does:* Drafts replies to new enquiries from the site's facts and the owner's past replies, and sends the owner's approved holding reply when an enquiry passes the response window (`FORM-006`). Full help-desk work stays in HappyToHelp.

*Data:* Enquiries, the site's published facts, the owner's sent replies, booking availability from Dial.

*Human control:* The owner approves a response policy (which enquiries, what wording, when). Anything outside it is a draft for the owner. The agent never quotes a price, promises availability or sends marketing.

**Acceptance evidence:** Approve a holding-reply policy, leave a quote request unanswered past the window, and see the holding reply sent within policy while a draft full reply waits for the owner.

*Status:* missing. No reply drafting or sending.

#### AGENT-008 — Agent controls, budgets and audit.

*What the agent does:* Governs every agent above: each proposal arrives as a draft revision or a queued action with its reason and evidence, every action is recorded in the activity log (`AUDIT-001`), and each agent runs within a monthly USD budget for model and provider costs.

*Data:* The agents' proposals, actions and costs.

*Human control:* The owner turns each agent on or off, sets its budget and its permissions, and can undo any agent change in one action. When the budget is reached the agent stops and says so.

**Acceptance evidence:** Turn on two agents with a $5 budget, let one reach the budget, and see it stop with a notice; undo an agent's approved change and see the log record both.

*Status:* missing. No agents run inside Pane; outside agents use the command helper (`API-001`).

## Honest boundaries

- **Card processing, money movement and a full store.** Pane hands checkout to Stall, Stripe Payment Links or PayPal (`LINK-002`) and never holds card details or funds. Sales tax, refunds and inventory live there.
- **Domain registration, certificate authority and the delivery network.** The owner registers domains in their own Cloudflare Registrar account or keeps their registrar; Cloudflare issues certificates and serves traffic in the owner's account (`DOMAIN-001` to `DOMAIN-004`). Pane operates them for the owner and never holds a registration.
- **Business email hosting.** Mailboxes stay with Google Workspace or Microsoft 365; Pane preserves their DNS records (`DOMAIN-003`), recreates registrar email forwarding in the owner's Cloudflare Email Routing (`DOMAIN-005`) and sends form mail through the installation relay or the owner's account.
- **Rebuilding neighboring products.** CRM, booking, store, memberships billing, email marketing, help desk, surveys, chat, uptime monitoring and observability stay with the sibling or incumbent named in [Neighboring products stay separate](#neighboring-products-stay-separate), each with its connection status visible.
- **WordPress plugins and lossless import of every site.** Pane does not run WordPress plugins or themes. Imports bring content, media and URLs with every exception listed (`IMPORT-005`); a site that depends on a specialist plugin keeps that service through an embed, a connection or WordPress hosting.
- **Rankings, legal compliance and invented claims.** Pane provides search controls and agents that report evidence, not guaranteed rankings. Policy starters and accessibility checks support, but do not replace, the owner's own legal review. Pane never publishes invented reviews, credentials, staff or prices.
- **US first.** Defaults are US English, US time zones, USD and US formats (`LOCALE-001`); other locales and currencies are settings, and translated pages are drafts the owner approves (`AI-002`). No HIPAA business associate agreement is offered; a clinic keeps patient intake in its practice system (for example Balm) and links to it.

## Retained safety rules

The released security, erasure, audit and portability rules continue under every target clause: server-side authorization on every handler (`ACCESS-001`), canonical-origin mutations (`ACCESS-002`), immutable revisions with recorded approvals (`PUBLISH-001`, `PUBLISH-003`), idempotent public submissions (`INBOX-001`), cookie-free counting (`VISIT-001`), erasure committed with the portability fence (`ERASE-001`), journaled import undo (`MOVEIN-001`) and restore only into an empty installation (`BACKUP-001`). `/health` identifies the deployment and unknown paths return 404 (`HEALTH-001`). See README.md for public operations and SEED-COMMAND-CONTRACT.md for the shared command contract.

## Presentation and run site

The public run site is a static build of the picked Pane homepage, `/run` and Markdown documentation, with no installation sign-in links (`RUNSITE-001`). The installed `/` uses the shared Lobby; `/app` keeps its anchored workspace sections; the fuchsia (`--pn-fuchsia: #f5026f`, with `--pn-action: #e8176e` actions) and self-hosted Figtree theme is shared across `/`, `/signin`, `/setup` and `/app` (`LOBBY-001`). Previews use the public business site typography and an explicit draft banner; live business pages carry no Pane branding (`PRESENT-001`). Owner-approved homepage, interface and behavior are unchanged by this edition.

## Scope list mapping

How the owner-approved scope for Pane (16 October 2026) maps to clauses:

| Scope item | Clauses |
| --- | --- |
| Remove the five-page ceiling: a visual section/block editor with unlimited pages, navigation, responsive templates and site-wide brand styles | `PAGE-001` to `PAGE-015`, `STYLE-001` to `STYLE-004` |
| Custom domain connection with apex routing, SSL and clear DNS status, plus fast global hosting | `DOMAIN-001` to `DOMAIN-005`, `HOST-001` to `HOST-005` |
| CMS collections and a blog (services, team, articles, testimonials, projects) with scheduling and RSS | `CMS-001` to `CMS-011` |
| SEO toolkit: titles, descriptions, clean URLs, sitemap, redirects, canonical and structured data, social cards and Search Console | `SEO-001` to `SEO-010`, `PAGE-001` |
| Forms with spam protection that route leads to Orbit/HubSpot and email, plus Dial booking, Stall checkout and Mango signup embeds; analytics via Vane | `FORM-001` to `FORM-008`, `LINK-001` to `LINK-005`, `STATS-001` to `STATS-005` |
| Media library with image optimization, and an AI site builder that drafts the site from business facts | `MEDIA-001` to `MEDIA-004`, `AI-001` to `AI-004` |
| Push further: an agent interviews the owner and builds the site from verified facts, then watches for outdated services, broken forms, lost search traffic and unanswered enquiries, proposing changes through preview and approval and measuring the leads and bookings they produce | `AGENT-001` to `AGENT-008` |

The category inventory's table-stakes features and integrations are each covered by a clause above: contributor permissions (`ROLE-001`), revision rollback (`PUBLISH-004`), content export (`EXPORT-001`), Google Maps, YouTube and Vimeo (`MEDIA-004`), Gmail and Google Workspace (`FORM-003`, `DOMAIN-003`), Google Drive and Sheets (`FORM-007`), Zapier (`LINK-004`), automatic platform updates (`HOST-003`) and form acknowledgments and staff tasks (`FORM-004`, `AUTO-001`).

## Homepage claims

The generated `docs/CLAIMS.md` register maps every implementation status to its contract clause. Homepage claims remain owned by the design lane.

## Status

Judged from the code and tests at commit `3b35726211c3a5ac20eeba8b0f8b82b37d2995d4` (27 October 2026). Continued on candidate branch `cloud/sx-pane-c-i983`. The final candidate additionally isolates the existing starter-template proof with its own native owner session. Exact-candidate Verify loads the route assertions and both collection browser journeys. CMS-001 and CMS-002 retain their acceptance sentences and explicit receiving-duty citations. Other clause statuses retain their earlier judgments; PAGE-015 and API-001 remain partial.

| Clauses | Done | Partial | Missing | Total |
| --- | ---: | ---: | ---: | ---: |
| Published | 16 | 0 | 0 | 16 |
| Target and push further | 35 | 32 | 44 | 111 |
| All | 51 | 32 | 44 | 127 |

| Clause | Title | Kind | Status | Evidence | Gap |
| --- | --- | --- | --- | --- | --- |
| `ACCESS-001` | Server-side role authorization | published | done | `src/pane/handler.ts`; `tests/pane.test.mjs` |  |
| `ACCESS-002` | Canonical-origin mutations | published | done | `src/pane/handler.ts`; `src/pane/public.ts`; `tests/pane.test.mjs` |  |
| `PUBLISH-001` | Immutable complete revisions | published | done | `src/pane/content.ts`; `tests/pane.test.mjs` |  |
| `PUBLISH-002` | Private draft preview | published | done | `src/pane/handler.ts`; `src/pane/public-view.ts`; `tests/pane.test.mjs` |  |
| `PUBLISH-003` | Owner-approved atomic publication | published | done | `src/pane/content.ts`; `tests/pane.test.mjs`; `scripts/browser-journey.mjs` |  |
| `PUBLISH-004` | One-action rollback | published | done | `src/pane/content.ts`; `tests/pane.test.mjs`; `scripts/browser-journey.mjs` |  |
| `INBOX-001` | Durable, escaped and idempotent contact submissions | published | done | `src/pane/public.ts`; `tests/pane.test.mjs` |  |
| `VISIT-001` | Cookie-free aggregate visit counts | published | done | `src/pane/public.ts`; `tests/pane.test.mjs` |  |
| `MOVEIN-001` | Reviewed static-site move-in with guarded undo | published | done | `src/pane/imports.ts`; `tests/pane.test.mjs`; `docs/MOVE-IN.md` |  |
| `BACKUP-001` | Export and restore into an empty installation | published | done | `scripts/pane-policy.mjs`; `tests/pane.test.mjs`; `docs/BACKUP-RESTORE.md` |  |
| `ERASE-001` | Message erasure fenced against old backups | published | done | `src/pane/handler.ts`; `tests/pane.test.mjs` |  |
| `HEALTH-001` | Deployment health and unknown paths | published | done | `tests/search.test.mjs` — health identifies the local deployment and unknown installed paths return 404; `scripts/deployment-journey.mjs` — deployment identity, migrations and removal (local and hosted identity against the deploy record, RunEditRun sandbox 2026-10-21, source dfc3ce80c9d4806c8c0e13363d786dee4e12cbb9); `scripts/health-browser-journey.mjs` — health and unknown installed path at 1440 and 390 |  |
| `DEPLOY-001` | Install on the owner's Cloudflare account | published | done | `scripts/deployment-journey.mjs` — “deployment identity, migrations and removal”: owner-account identity checked against the deployment receipt; applied migration names and SHA-256 values read from hosted D1; local and hosted “/health” deployment identity compared with that receipt; guarded removal and missing local record asserted. Runner: “rer deploy --environment test-pane --non-interactive”, then “node scripts/deployment-journey.mjs test-pane” (RunEditRun live sandbox receipt 2026-10-21, source dfc3ce80c9d4806c8c0e13363d786dee4e12cbb9, 16 migrations). `tests/search.test.mjs` — “health identifies the local deployment and unknown installed paths return 404”, loaded by “pnpm test” through “pnpm verify” in Verify's product journey job. `scripts/health-browser-journey.mjs` — “Health and unknown installed path browser journey”, run with “node scripts/health-browser-journey.mjs” at 1440 and 390. Provider acceptance is the live sandbox receipt, never the local fixture |  |
| `RUNSITE-001` | Public run site and documentation | published | done | `tests/site.test.mjs`; `docs/site.json` |  |
| `LOBBY-001` | Shared Lobby, workspace and theme | published | done | `scripts/browser-journey.mjs` — “Shared Lobby and workspace theme”: “capture” asserts self-hosted loaded Figtree, both fuchsia tokens and no overflow on “/”, “/signin”, “/setup” and “/app” at 1440 and 390; native owner bootstrap and setup reach “/app”; keyboard activation proves the workspace “#main” anchor; visible icon-only controls have tooltips, with delayed hover and immediate keyboard focus on the account control. Runner: Verify browser job builds with “pnpm exec vite build”, then “node scripts/browser-proof.mjs” imports the journey and its native fixture. Focused runner: “PANE_BROWSER_FIXTURE=1 node scripts/browser-journey.mjs --lobby-only” after that build |  |
| `PRESENT-001` | Labeled previews and unbranded live pages | published | done | `src/pane/public-view.ts`; `src/pane/views.ts`; `tests/pane.test.mjs`; `scripts/browser-journey.mjs` |  |
| `PAGE-001` | Unlimited pages, folders and clean URLs | target | done | `tests/pane.test.mjs` — “page organization keeps stable identities, complete revisions, safe edits and chosen public home and not-found content” (identities, folders, chosen home, nested preview, deleted retention, edited 404/search/links, conflict refusal, publication/rollback); `tests/search.test.mjs` — “published URL changes offer explicit redirects and each revision owns its exact status and target map” (rename/deletion offers, chosen 301 targets); `scripts/pages-journey.mjs` — “Forty-page editor journey” (40 pages created through editor in three folders, order/hide/home, two renamed slugs and one deletion, all current/old URLs, complete 40-entry snapshot, edited 404, tab reopen, five undo/redo steps and structural conflicts at 1440/390; exact candidate heavy-slot run cited in campaign plan) | None. |
| `PAGE-002` | Visual section and block editor with layout controls | target | partial | `tests/pane.test.mjs` — “section drafts preserve validated layout and reading text through publication, conflict and rollback” (validated immutable geometry, semantic heading, shared CSS, search, conflict, publication and rollback); `scripts/components-code-journey.mjs` — “Reusable components and isolated custom code journey” (native canvas text, column placement, ratio, hex background and padding, reset, section drag and keyboard reorder, duplication and deletion, reopen, undo and redo, retained conflict copy and latest selection, native geometry and pixel parity, reversible raster image ratios and focal points, keyboard crop selection and retained original pixels at 1440 and 390) | A focused visual canvas extends the approved Pages editor without replacing its composition. Editors add, duplicate, delete and reorder text sections and text blocks, edit text in place, set twelve-column placement, row and overlap order, horizontal and vertical alignment, column ratios and gaps, hex backgrounds, minimum height and padding, and reset local layout overrides to the existing theme defaults. The canvas and live page import one section renderer. Immutable revisions retain stable identities and reading text; the existing autosave, undo, redo, retained conflict copy and explicit latest-version selection apply. Native text canvas and live block boxes match within two CSS pixels at 1440 and 390; the chrome-masked native content screenshots differ by no more than 0.5%. Native raster image blocks now support original, square, 4:3, 3:2, 16:9 and free aspect ratios, bounded focal points and reset without changing the retained pixels. Gap: media-library integration, image backgrounds and overlays, background video with loading, reduced-motion and data-saver stills need MEDIA-001 and MEDIA-003 or MEDIA-004. The native canvas now retains structured inline formats, nested lists, large and small paragraphs and justified text through the shared renderer. The full PAGE-014 catalog and destinations, all section presets, touch-gesture drag proof, STYLE-002 owner-configured site defaults and full media-page geometry and screenshot parity remain unproved. PAGE-002 stays partial. |
| `PAGE-003` | Navigation menus, header and footer | target | done | `tests/pane.test.mjs` — “published navigation keeps ordered dropdowns, links, CTA, footer and shared accessible social profiles with hidden pages excluded” (order, both dropdowns, external and CTA destinations, hidden exclusion, footer details and links, all eight named social profiles, draft isolation and rollback); `scripts/navigation-journey.mjs` — “Navigation editor and published menus” (editor controls, mouse and keyboard, 1440/390 mobile disclosure and Instagram/Facebook/Yelp destinations in header and footer) | None. |
| `PAGE-004` | Reusable sections and global components | target | done | `tests/pane.test.mjs` — “reusable section references propagate across five immutable pages and detached copies remain independent” (five linked placements, one edit, all five previews, detached isolation, old snapshots, conflict and approval fences); `scripts/components-code-journey.mjs` — “Reusable components and isolated custom code journey” (save, five placements, usage links, one edit, all five previews, detached isolation, autosave, undo and redo, tooltips and no overflow at 1440 and 390) | Editors save a validated section or the current page text as a reusable component with a stable identity. Linked placements resolve in each new immutable site revision, the editor lists every page using the component, and detachment retains an independent section snapshot. Component text uses the existing autosave, undo, redo and conflict boundary. Shared changes require whole-site approval; old revisions remain unchanged. PAGE-002 retains its separate visual-canvas and media obligations. |
| `PAGE-005` | Device previews and a separate mobile layout | target | done | `scripts/device-journey.mjs` — “Device canvas journey” (real 1440, 768 and 390 previews at both screen widths; automatic reading-order stacking; independent phone move, reorder, resize, height, gap, padding, block and section visibility; override indicators and reset; reopening; unchanged desktop before and after phone edits; desktop edits preserve arranged phone geometry; editor and live block boxes within two CSS pixels at 1440 and 390); `tests/pane.test.mjs` — “section drafts preserve validated layout and reading text through publication, conflict and rollback” (validated phone geometry and visibility retained in immutable drafts, publication and rollback; invalid overrides refused) | None. |
| `PAGE-006` | Autosave, undo and safe concurrent editing | target | done | `src/pane/content.ts`; `src/pane/handler.ts`; `src/pane/ui/editor.ts`; `public/pane-autosave.js`; `tests/pane.test.mjs`; `scripts/editing-journey.mjs` |  |
| `PAGE-007` | Page status and review requests | target | partial | `tests/pane.test.mjs` — “page review binds the exact content and selective owner approval keeps other drafts and records an immutable revision” (two edited pages, review request, owner approval, unrelated draft retention, immutable history and stale and concurrent refusals); `scripts/pages-journey.mjs` — “Forty-page editor journey” (review, selected publication, retained other draft and revision history at 1440 and 390). | scheduled page publication, post states and review, delegated publishing and notification approval through ROLE-002 remain unimplemented. URL and shared organization changes still use explicit whole-site approval with reviewed redirects. |
| `PAGE-008` | Custom code, embeds and CSS | target | done | `tests/pane.test.mjs` — “custom code requires owner authoring and approved immutable live revisions while previews and privacy refusals stay inert” (owner authority including import refusal, unchanged published source, every edit requiring new approval, audited revocation and next-request takedown in both live stores, preview isolation, page scope, resource-loading CSS refusal, GPC and DNT); `scripts/components-code-journey.mjs` — “Reusable components and isolated custom code journey” (custom HTML, effective live CSS, site verification and footer, separate quote thank-you header and goal name and value, no-choice and refusal gating, opaque cookie, storage, other-frame and identity isolation and API refusal including blocked navigation and provider-consent bypass, immediate withdrawal, owner revocation and unavailable live page, saved-grant GPC and DNT, tooltips and no overflow at 1440 and 390); `tests/search.test.mjs` — “only an approved page embed widens its frame policy and workspace previews stay inert”; `scripts/privacy-journey.mjs` — “Privacy browser journey” (existing URL-embed host policy and consent boundary) | Native owners author revisioned site CSS, HTML, header and footer code and page header or HTML code. Only an explicitly approved immutable live revision can execute it. Third-party HTML and scripts run in an opaque sandbox with outbound connections, forms and nested frames denied; the live CSP authorizes only the exact approved inline script and style hashes. Consent also applies resource-free CSS to the live document and copies inert verification metadata into its header. Workspace and preview documents stay inert. The shared pane:consent:analytics browser choice controls activation; no choice means off, GPC and DNT override saved grants, and withdrawal removes the active frame, CSS and metadata and clears analytics cookies in the open session. The sandbox receives pane:goal with the public goal name and numeric occurrence value 1; form events arrive on the accepted thank-you view, including a configured page redirect, without sending answers or identity. Permissions Policy remains camera=(), microphone=(), geolocation=() for every nested frame; no allow attribute delegates a feature. Approved by ct (25 October 20:55Z): native owner-only authoring, deny by default, audited immutable approval, live-only opaque execution, no automatic outbound action, no external custom scripts or resource-loading CSS. Published code is never edited in place: every change creates a new immutable draft and needs a new explicit approval. The opaque sandbox cannot read cookies, local or session storage, other frame documents or visitor identity. The owner can revoke an approval in Publication settings; the live page is unavailable on the next request, including isolated live storage, and a revoked revision cannot be restored or republished. Revocation remains in the activity log; restoring delivery requires a new draft and explicit approval. Third-party tag and pixel marketplace with per-tag consent categories is provided separately by PAGE-017. PRIV-001 and STATS-005 inherit this gate and immediate withdrawal duty. |
| `PAGE-009` | Accessible output by default | target | done | `scripts/accessibility-journey.mjs` — “Accessible output journey” (all seven current starter layouts and populated native canvas output, axe with zero serious or critical violations and keyboard passes at 1440 and 390; skip links, menu and FAQ disclosures, labeled contact fields, keyboard submission and visible focus; real raster upload, missing-alt publication warning, descriptive and decorative images, heading and contrast owner warnings, tooltips); `tests/pane.test.mjs` — “image drafts preserve explicit descriptions and publication refuses missing alt while warning about headings and contrast” (missing-alt refusal in both live stores and selected page approval, explicit decorative choice, descriptive alt, imported missing-alt preservation, invalid raster and metadata refusal); `scripts/device-journey.mjs` — “Device canvas journey” (responsive DOM reading order follows the arranged phone grid) | None. |
| `PAGE-010` | Duplicate pages and starter layouts | target | done | `tests/pane.test.mjs` — “starter layouts and duplicates retain editable content and shared published styles” (all seven starters, duplicate content, independent editing and published routes); `scripts/pages-journey.mjs` — “Forty-page editor journey” (each starter and duplicate created and published with matching computed site font and color, editable FAQ disclosure and editor tooltip at 1440 and 390). |  |
| `PAGE-011` | Password-protected and member-only pages and site | target | done | `tests/pane.test.mjs` — “page and folder gates require passwords or explicitly admitted active native members without leaking through discovery” (page and folder passwords, signed-out gates, admitted and unadmitted native accounts, removal and deactivation on the next request, owner preview without admission or member-state change, no inferred paid access, non-owner setting refusal, password rotation, private delivery, separate-visitor refusal and discovery exclusions); “coming-soon and site password gates cover every live URL while previews and disabling restore the published site” (every live path, noindex, site password, preview bypass and disabling); `scripts/gates-journey.mjs` — “Gate browser journey” (owner settings, both admission modes, errors, coming soon, site password, owner preview without member admission, removal refusal, disabling and hover and keyboard tooltips at 1440 and 390) | Page and folder passwords, explicitly admitted native members, private no-store delivery, protected search and sitemap exclusions, editable coming-soon and site-password gates, preview bypass and disabling are proved. Approved ct semantics (25 Oct 18:50Z): only the native owner configures access; admission is an explicit allowlist of active invited native accounts checked on every request. Unadmitted and inactive accounts are refused beside an admitted active account; removal or deactivation takes effect on the next request. The owner is not admitted automatically; owner preview works without changing member state. No paid entitlement is inferred. Password proofs expire after one hour and rotation invalidates earlier proofs. Paid-access connection remains missing in PAGE-016; Pane never rebuilds billing. LINK-003 owns the optional coming-soon signup. |
| `PAGE-012` | Gallery blocks with grid, slideshow and lightbox | target | done | `scripts/components-code-journey.mjs` — Gallery, brand and content checks (24 library images in grid, masonry, slideshow and carousel, columns and gaps, captions and links, autosave, undo, redo, reopen, keyboard, real touch swipe, focus, Escape, intrinsic geometry, zero gallery cumulative layout shift, axe and tooltips at 1440 and 390; outside Verify heavy-slot run sx-pane-c-i822 on the reported candidate SHA); `tests/pane.test.mjs` — gallery publications resolve immutable library images and enforce the page gate and revocation for every rendition | None. |
| `PAGE-013` | Promotional pop-up and announcement bar | target | partial | `scripts/scheduling-journey.mjs` — “Business-local scheduling journey” (scheduled announcement bar appears and expires on time at 1440/390); `tests/pane.test.mjs` — “published promotions target selected pages while invalid settings and unauthorized changes stay fenced” (published targeting, draft and preview isolation, schedule validation and mutation refusals); `scripts/promotions-journey.mjs` — “Promotional popup journey” (owner settings and undo, ten-second delay on selected pages, scroll and desktop exit triggers, seven-day browser cap and repeat eligibility, focus containment, Escape and visible close, scheduled start and expiry, safe phone arrival and icon tooltips at 1440 and 390; exact-candidate timing receipt in the campaign report) | Newsletter signup awaits LINK-003 and an authorized Mango or Mailchimp audience. No address collection or automatic subscription action is added; this conservative default keeps PAGE-013 partial pending ct scope approval. |
| `PAGE-014` | Block catalog, text formatting and links | target | partial | `tests/pane.test.mjs` — “rich section text keeps semantic formatting and nested lists through immutable publication and rollback” (semantic inline formats, nested lists, matching search text, publication, rollback and invalid-tree refusals); `scripts/components-code-journey.mjs` — “Reusable components and isolated custom code journey” (all paragraph styles, pointer and keyboard inline format controls, independent paragraph and list-item alignments, nested list authoring and inert styled paste, autosave and reopen, rich canvas and live geometry and pixel parity at 1440 and 390) | The shared native canvas retains structured text with Heading 1 to Heading 4, paragraph, large and small paragraph, quote and preformatted styles, bold, italic, underline and strikethrough, bulleted and numbered lists with one nested level, and four block alignments including justified text. Paragraphs and list items inside a mixed document also retain independent left, center, right or justified alignment. Semantic trees are validated at the immutable revision boundary and use the same canvas and live renderer; search reads their matching text. Literal Word and Google Docs text formatting and list markup can be pasted without executing scripts, loading media or retaining arbitrary attributes. Safe HTML paste now keeps supported links, headings, formatting and lists without loading remote media. CMS-004 proves captioned images, an attributed quote, a consented YouTube embed, a page button and stable post and PDF and telephone links in the native post body. Gap: the remaining block catalog, every remaining link and button destination, cross-page anchors, Markdown, complete Word and Google Docs paste fidelity and the full catalog keyboard and axe journey remain unproved. |
| `PAGE-015` | Trash and single page or post restore | target | partial | `src/pane/content.ts`; `tests/pane.test.mjs` | Native page, post and collection-item trash and selective history are implemented. Exact-candidate lifecycle clock proof and fresh completion judgment remain required. |
| `PAGE-016` | Paid membership access connection | target | missing | — | No paid-access connection to Stall or Nectar exists. PAGE-011 proves explicit native admission only; LINK-002 must supply the provider connection and every-request entitlement proof. Billing is never rebuilt in Pane. |
| `PAGE-017` | Third-party tag and pixel marketplace with per-tag consent categories | target | done | `tests/pane.test.mjs` — “custom code requires owner authoring and approved immutable live revisions while previews and privacy refusals stay inert” (owner-only marketplace configuration, invalid category refusal, inert previews, immutable approval, GPC and DNT, audited revocation in both live stores); `scripts/privacy-journey.mjs` — “Privacy browser journey” (marketplace settings, two categories, only the granted provider script loading, opaque cookie and storage and frame and identity isolation, current-session execution stopping on withdrawal, saved advertising grant refused under header GPC and browser GPC, workspace refusal, tooltips and no overflow at 1440 and 390; provider scripts are network-edge fakes) | Native owners select Plausible Analytics and Meta Pixel from site settings and assign each a consent category; Meta requires advertising. Every configuration change is a new immutable draft requiring explicit publication approval. Live tags remain off until their separate category is granted, with GPC and DNT overriding saved grants. Withdrawal destroys the executing frame in the current session. Each provider executes in an opaque sandbox without cookies, storage, other frame documents or visitor identity, with only its named script and connection origins permitted; forms and nested frames remain denied. Workspace and preview pages stay inert. Existing owner-only audited approval revocation takes down the live page and tag delivery on the next request in both live stores. PAGE-008 owner-authored code retains its separate resource-free sandbox and shared analytics choice. PRIV-001 and STATS-005 inherit this category gate and withdrawal boundary; actual goal mapping and provider conversion receipts remain STATS-005 work. |
| `STYLE-001` | Responsive templates for US local businesses | target | partial | `public/pane.css`; `src/pane/public-view.ts` | One fixed responsive layout; no template catalog. Every future template must provide the native CMS-001 starter collection pack. |
| `STYLE-002` | Site-wide brand styles | target | partial | `public/pane.css` | Styles are fixed in source CSS; no owner style controls. |
| `STYLE-003` | Switch templates without rebuilding content | target | missing |  | No templates to switch between. |
| `STYLE-004` | Logo, favicon and brand kit | target | done | `scripts/components-code-journey.mjs` — Gallery, brand and content checks (logo, favicon, social image upload and preview, public header and icon bytes, social card metadata, two profile icons, LocalBusiness sameAs and tooltips at 1440 and 390); `tests/pane.test.mjs` — brand uploads stay draft until approval and publish served icons, social images and profile structured data | None. |
| `MEDIA-001` | Media library with alt text and usage | target | partial | `tests/pane.test.mjs` — "native media library uploads, organizes and reuses private assets while refusing used deletion and stale edits" and "gallery publications resolve immutable library images and enforce the page gate and revocation for every rendition"; `scripts/media-library-journey.mjs` — "mediaLibraryJourney", invoked by `scripts/components-code-journey.mjs`: native 50-image and three-PDF upload, search and type and folder filters, metadata and alternative text, three-page reuse and exact usage refusal, missing-alt publication refusal, private originals and immutable approval, reopen and conflict resolution, automatic metadata saves, five-step undo and redo, protected PDF delivery, keyboard and axe at 1440 and 390 | Official Unsplash search and import, photographer attribution and download-event proof require an owner-authorized Unsplash developer app and key not held. Live provider-storage qualification remains held with the shared Cloudflare family; MP4 and MOV transcoding and poster frames and other-file support remain unimplemented. Native owner-only image and PDF library uses existing whole-draft storage bounds. PAGE-002 and collection holds remain unchanged. |
| `MEDIA-002` | Responsive image optimization | target | done | `scripts/components-code-journey.mjs` — “Native canvas and reversible image journey” (real photo uploaded at 6000 pixels, distinct phone and desktop WebP network responses with one selected payload at 390 and 1440, intrinsic width and height, below-fold lazy loading, private original retention, rotation and reset of matching renditions, shared canvas and live pixels, tooltips and no overflow); `tests/pane.test.mjs` — “image drafts preserve explicit descriptions and publication refuses missing alt while warning about headings and contrast” (public PNG fallback bytes, HEAD, unknown width refusal, invalid rendition rejection, private original custody, membership-gated delivery and immediate revocation in both live stores) | Native image uploads retain their original privately and prepare bounded 480, 960 and 1600-pixel WebP renditions, without upscaling smaller images, plus a PNG fallback. The shared renderer supplies srcset, screen-matched sizes, intrinsic dimensions and stable aspect ratios, and loads below-fold live images lazily. Public image requests read only the current approved page, enforce its access gate on every request, never serve the original and use private no-store delivery so revocation and protection cannot leak through public caches. Rotation and reset regenerate the matching rendition set. Native PNG, JPEG and WebP uploads allow up to 768 KiB, with a bounded whole-draft budget; a 6000-pixel photographic upload is proved at both widths. MEDIA-001, MEDIA-004 and CMS-011 inherit this rendition and custody pipeline when their image doors ship. |
| `MEDIA-003` | Basic image editing | target | done | `tests/pane.test.mjs` — “image drafts preserve explicit descriptions and publication refuses missing alt while warning about headings and contrast” (exact original bytes through immutable save and authenticated reopen, original omitted from public delivery, native refusal, invalid original and rotation rejection, and stale-base conflict); `scripts/components-code-journey.mjs` — “Native canvas and reversible image journey” with PANE_CANVAS_ONLY=1 (6000-pixel original retained before downsampling, pixel-exact quarter turns, crop ratios and focal point, undo and redo, reopen, hero subject bounds, published crop and reset at 1440 and 390, shared-renderer geometry and pixel parity, and icon-control tooltip audit) | None. Native uploads are bounded to 768 KiB and kept privately; public documents use only the prepared display image. |
| `MEDIA-004` | Video, map, social embeds and Instagram feed | target | partial | `scripts/privacy-journey.mjs` — owner-added YouTube URL embed waits for consent, keeps only its host in CSP and is suppressed under GPC | YouTube URL embed isolation is proved at both widths. Uploaded video, captions/renditions, actual playback, other named provider embeds and the official Instagram feed/refresh/revocation remain unproved. |
| `CMS-001` | Structured collections with typed fields | target | done | `tests/posts.test.mjs` — “typed service collections validate thirty items and publish rich descriptions with selective item restoration” (ten typed fields, thirty retained items, native editor writes with private-post exclusion, required and wrong-type and reference and calendar refusal without mutation, starter collections, semantic heading and nested list and bold and inline raster and stable page and PDF and telephone destinations, USD value and team reference, native admin and editor publication refusal, exact selected native-owner publication, original URL and menu placement, unchanged unrelated live and draft work and immutable source hashes, metadata-only restore actor and server time, zero outbound action, 31-day exclusion and guessed expired restore refusal); `scripts/collections-journey.mjs` — “Collections browser journey” (native ten-field schema creation, thirty items, typed item editing, the shared visual rich description editor, five durable undo and redo steps, two-tab conflict comparison and retained copy, exact owner approval and public live link, semantic public DOM, keyboard reading order and focus, axe, tooltip hover and keyboard focus, schema and details and rich body and published item and history and trash and expired end states at 1440 and 390). The canvas shard in `scripts/browser-proof.mjs` always runs the journey. Its exact-candidate outside-Verify clock run is identified in the lane handoff.  `tests/posts.test.mjs` also asserts every wrong field type and missing-alt item-publication refusal without any revision or approval change; `scripts/collections-journey.mjs` compares every downloaded personal conflict field with the retained losing-tab state.  `tests/posts.test.mjs` also proves native administrator item preview with a draft banner, signed-out refusal and unchanged anonymous delivery; `scripts/collections-journey.mjs` opens that private preview at both acceptance widths.  `tests/pane.test.mjs` — “starter layouts and duplicates retain editable content and shared published styles” independently initializes each current template with editable empty starter collections. `tests/posts.test.mjs` additionally asserts all six mutation actions through both native form and API doors with signed-out, wrong-role, revoked-grant and foreign or absent origin refusal; identical role-filtered conflict bodies; H3, nested lists, italic, both actual inline images with their own descriptions and captions, attributed quote, consent-gated video, every stated destination and direct renamed-post resolution; exact selected approval actor and revision; transactional metadata-only edit and publication activity. `tests/posts.test.mjs` — “designed collection templates publish every item with exact metadata and prepared social images” also proves populated whole-site rollback with original values, bindings, all thirty item URLs and unchanged source snapshots and hashes. The collection journey repeats the complete rich body and renamed destination at both acceptance widths. | |
| `CMS-002` | Collection template pages with item URLs | target | done | `tests/posts.test.mjs` — “designed collection templates publish every item with exact metadata and prepared social images” (native owner design and whole-site approval, invalid binding refusal, all thirty item URLs, exact bound titles and descriptions, ordered visible fields, safe Service structured data and selected USD offers, canonical URLs, prepared social-image bytes and selective update isolation); `scripts/collection-template-journey.mjs` — “Collection template browser journey” (native template settings, ordered fields and search bindings, explicit whole-site owner approval, all thirty anonymous URLs and structured data, public social image, keyboard order, axe, tooltips and both settings and published item end states at 1440 and 390), always loaded by the canvas shard. The same typed-service route test covers collection-template authority and canonical-origin refusal. The template route test also asserts populated whole-site rollback, exact original metadata and item values at every URL, retained current draft and immutable source snapshots. | |
| `CMS-003` | Collection lists and filters on any page | target | missing |  | Collection-list authoring, filtering and date-relative evaluation remain unimplemented. |
| `CMS-004` | Blog with categories, tags and authors | target | done | `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery” (six posts in two blogs, native author isolation, signed-out and foreign-origin refusal, native owner-only current-review approval, stale review and revision refusal, exact approving owner and transactional activity, immutable sources and unrelated live content, exact filtered post sets, isolated RSS, semantic body and stable destinations, approved PDF bytes and private-file refusal, click-only share URLs); `scripts/posts-journey.mjs` — “Posts browser journey” (native blog settings autosave with stale-save value retention and private PDF upload, author composition, both blog indices and isolated feeds, category and tag and author and month archive pages, excerpts and responsive featured images, pagination, full body composition and live semantic DOM, keyboard reading order and axe, two captioned raster images, attributed quote, consented YouTube, page button and post and PDF and telephone links, post rename without a redirect hop, semantic absolute-URL RSS, all five share actions with zero third-party requests before a click, five durable undo and redo steps, reopen and stale-tab retention, account and editor tooltips, native post-screen axe, 1440 and 390). The canvas shard in `scripts/browser-proof.mjs` always loads this journey.  `scripts/posts-journey.mjs` additionally proves each named share origin and endpoint, email’s mailto scheme, exact post URLs and complete retained conflict-download title and body; `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery” additionally refuses reviewed inline images lacking alt text or an explicit decorative choice, returns an accessibility warning and preserves every revision and approval.| CMS-006 retains feed validation, podcast support and subscriber delivery; CMS-010 retains comments; CMS-011 retains its remaining catalog, and PAGE-014 retains the remaining blocks and destinations. |
| `CMS-005` | Scheduled publishing and expiry | target | partial | `tests/posts.test.mjs` — “approved immutable posts publish at Chicago nine while unapproved times are flagged and retries stay fenced” (09:00 Chicago publication and optional expiry, approved immutable source, actual execution history, retained later drafts, unapproved post flag and refusal, native owner authority, invalid DST choices, cancellation and replay fences with ordinary and durable live storage); `tests/posts.test.mjs` — “an invalidated blog schedule cannot starve other publications or leave an expired post public” and “committed publications and expiries reconcile durable reads even when failure recording is unavailable” (independent due entries, visible sanitized failure history, public state matching committed publications and expiries through a later failure, banner reconciliation before surfacing a storage failure); `tests/pane.test.mjs` — “approved business-local schedules drive banners and reminders while drafts, roles and invalid DST dates stay fenced” (Denver promotion expiry across spring DST and unapproved schedule refusal); `scripts/scheduling-journey.mjs` — “Business-local scheduling journey” (native post scheduling controls, 09:00 Chicago execution history, optional post expiry, unapproved post flag, Chicago announcement activation and expiry across fall DST, changed screens at 1440 and 390); `scripts/post-schedules-journey.mjs` — “Invalidated post schedule journey” (native invalidated approval, unrelated publication, successful expiry, matching public durable state and visible failure screens at 1440 and 390) | Selective page and collection-item publication and expiry remain unimplemented. These future scheduling doors must retain the approved immutable-revision fence, actual execution history and due-unapproved refusal. Native post publication and expiry now isolate invalidated schedules, show their sanitized failures and reconcile committed changes to public durable state even when another entry fails. Announcement schedules retain their existing proof. This does not complete the remaining page and item target. |
| `CMS-006` | RSS and podcast feeds and new-post notifications | target | partial | `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery” (six posts in two blogs, native author isolation, signed-out and foreign-origin refusal, native owner-only current-review approval, stale review and revision refusal, exact approving owner and transactional activity, immutable sources and unrelated live content, exact filtered post sets, isolated RSS, semantic body and stable destinations, approved PDF bytes and private-file refusal, click-only share URLs); `scripts/posts-journey.mjs` — “Posts browser journey” (native blog settings autosave with stale-save value retention and private PDF upload, author composition, both blog indices and isolated feeds, category and tag and author and month archive pages, excerpts and responsive featured images, pagination, full body composition and live semantic DOM, keyboard reading order and axe, two captioned raster images, attributed quote, consented YouTube, page button and post and PDF and telephone links, post rename without a redirect hop, semantic absolute-URL RSS, all five share actions with zero third-party requests before a click, five durable undo and redo steps, reopen and stale-tab retention, account and editor tooltips, native post-screen axe, 1440 and 390). The canvas shard in `scripts/browser-proof.mjs` always loads this journey. | Native blog RSS serves only the current approved posts of its own blog and carries the same semantic body with absolute destinations. Gap: W3C validator and Apple Podcasts validation, two audio episodes, collection feeds, Mango and Mailchimp consented campaign delivery and visible delivery state remain unproved. |
| `CMS-007` | Collection CSV import and export | target | missing |  | Only the static-site JSON move-in exists (`MOVEIN-001`). |
| `CMS-008` | Site search | target | partial | `src/pane/site-search.ts`; `src/pane/public.ts`; `src/pane/public-view.ts`; `tests/search.test.mjs`; `scripts/search-journey.mjs` | Visitors search the current published pages at `/site/search`, with Unicode-normalized matching and links to results. Drafts stay private and publication/rollback update results atomically. Posts, collection items and protected-page filtering still await CMS-001, CMS-002, CMS-004 and PAGE-011. |
| `CMS-009` | Events calendar with list and month views | target | missing |  | No events or calendar. PAGE-015 requires this future content door to retain deletion actor and time, at least 30-day trash availability, immutable source, original URL and menu place, draft-only single-item restoration and history without changing unrelated content, separate permission-checked publication that removes only its deletion redirect, and exact restore actor and time in activity. |
| `CMS-010` | Blog comments and moderation | target | partial | `tests/posts.test.mjs` — “native comment moderation protects notifications, threaded replies, closure and person erasure” (approval by default, honeypot refusal, six-link and blocked-word spam, native role and notification boundaries, notification-linked approval, author and authorized moderator replies, one-level public threads, per-post and timed closure, cookie-free counts, daily digest, metadata-only audit, person export, guarded erasure with both cross-store replay fences and old-archive refusal; matching private review links in plain-text and HTML immediate mail and daily digests); `scripts/comments-journey.mjs` — “Comments browser journey” (native comment settings autosave and durable reopen, selection-only bulk actions, visitor form, moderator notification review, author reply, approved thread, closed form, person export and erasure, axe and tooltips, screens at 1440 and 390). | Native push notification proof requires MOBILE-002 device and signing authority. Live Turnstile acceptance is not proved by the existing provider fixture. WXR comment export and imported author, date, approval state and threading remain unproved under EXPORT-001, IMPORT-001 and IMPORT-002. A recorded exact-candidate Verify and guarded landing remain pending; no DONE claim is made. |
| `CMS-011` | Post and collection item bodies in the block editor | target | partial | `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery” (six posts in two blogs, native author isolation, signed-out and foreign-origin refusal, native owner-only current-review approval, stale review and revision refusal, exact approving owner and transactional activity, immutable sources and unrelated live content, exact filtered post sets, isolated RSS, semantic body and stable destinations, approved PDF bytes and private-file refusal, click-only share URLs); `scripts/posts-journey.mjs` — “Posts browser journey” (native blog settings autosave with stale-save value retention and private PDF upload, author composition, both blog indices and isolated feeds, category and tag and author and month archive pages, excerpts and responsive featured images, pagination, full body composition and live semantic DOM, keyboard reading order and axe, two captioned raster images, attributed quote, consented YouTube, page button and post and PDF and telephone links, post rename without a redirect hop, semantic absolute-URL RSS, all five share actions with zero third-party requests before a click, five durable undo and redo steps, reopen and stale-tab retention, account and editor tooltips, native post-screen axe, 1440 and 390). The canvas shard in `scripts/browser-proof.mjs` always loads this journey.  `tests/posts.test.mjs` — “typed service collections validate thirty items and publish rich descriptions with selective item restoration” (ten typed fields, thirty retained items, native editor writes with private-post exclusion, required and wrong-type and reference and calendar refusal without mutation, starter collections, semantic heading and nested list and bold and inline raster and stable page and PDF and telephone destinations, USD value and team reference, native admin and editor publication refusal, exact selected native-owner publication, original URL and menu placement, unchanged unrelated live and draft work and immutable source hashes, metadata-only restore actor and server time, zero outbound action, 31-day exclusion and guessed expired restore refusal); `scripts/collections-journey.mjs` — “Collections browser journey” (native ten-field schema creation, thirty items, typed item editing, the shared visual rich description editor, five durable undo and redo steps, two-tab conflict comparison and retained copy, exact owner approval and public live link, semantic public DOM, keyboard reading order and focus, axe, tooltip hover and keyboard focus, schema and details and rich body and published item and history and trash and expired end states at 1440 and 390). The canvas shard in `scripts/browser-proof.mjs` always runs the journey. Its exact-candidate outside-Verify clock run is identified in the lane handoff. | The native post limb is proved by the CMS-004 route test and native browser journey: the complete acceptance post body, semantic live DOM, keyboard reading order, axe, linked-post rename without a redirect hop and absolute-URL semantic RSS. Gap: the remaining PAGE-014 catalog, destinations and Markdown, search indexing under CMS-008 and open post export under EXPORT-001 remain unproved. Future collection and event editors inherit the same shared semantic body, safe references, image-description and rendition custody, autosave, five-step undo and redo, conflict retention and transactional activity obligations before shipping. |
| `DOMAIN-001` | Connect a custom domain with apex and www | target | missing |  | The business site is served only at `/site` on the Worker origin; no domain connection or alias domains. |
| `DOMAIN-002` | Managed HTTPS and certificate status | target | missing |  | No domain or certificate handling beyond the Worker's default hostname. |
| `DOMAIN-003` | DNS status that preserves business email | target | missing |  | No DNS reading or writing. |
| `DOMAIN-004` | Domain registration and transfer guidance | target | missing |  | No domain guidance. |
| `DOMAIN-005` | Registrar email forwarding carried over | target | missing |  | No DNS reading, forwarding detection or Email Routing setup. |
| `HOST-001` | The business site at the domain root, fast | target | partial | `src/pane/public.ts` | Live pages are served at `/site` with `no-store`, reading D1 on every request; no edge cache or performance budget. |
| `HOST-002` | The live site survives an admin outage | target | done | `tests/pane.test.mjs` — “published snapshot and queued forms survive missing workspace tables and drain once after recovery” (every live page, acceptance while D1 is unavailable and exactly-once recovery); `scripts/outage-journey.mjs` — “Outage browser journey” (live pages, contact and recovered inbox at 1440/390); `scripts/hosted-outage-journey.mjs` — “Hosted outage journey” (RunEditRun deployed D1 disconnection, two accepted/recovered enquiries and guarded cleanup; receipt sx-pane-c9-hosted-final) |  |
| `HOST-003` | Updates without plugin maintenance | target | missing |  | No in-product update channel. |
| `HOST-004` | Transparent running cost in USD | target | missing |  | No usage or cost view. |
| `HOST-005` | Install from the browser with no terminal | target | missing |  | Installation runs through `rer deploy` or the `npx @runeditrun/rer` command line only; no browser install path. |
| `SEO-001` | Page titles and meta descriptions | target | partial | `src/pane/search.ts`; `src/pane/search-settings.ts`; `src/pane/search-view.ts`; `tests/search.test.mjs`; `scripts/search-journey.mjs` | Current pages have editable search titles and descriptions, defaults and a saved search preview. Posts and collection items still depend on CMS-001, CMS-002 and CMS-004. |
| `SEO-002` | Redirect manager and slug-change redirects | target | done | `tests/search.test.mjs` — “published URL changes offer explicit redirects and each revision owns its exact status and target map” (rename/deletion offers, chosen 301/302 GET/HEAD targets, draft isolation, invalid/cyclic targets, atomic malformed-CSV refusal and rollback); `scripts/redirects-journey.mjs` — “Redirect manager journey” (accepted published-slug offer, individual 301/302 addition/retargeting/deletion, quoted 200-row CSV import with every status/target requested, import undo/redo, publication and rollback at 1440/390; exact candidate heavy-slot run cited in campaign plan) | None. |
| `SEO-003` | Automatic sitemap and robots.txt | target | partial | `src/pane/search.ts`; `src/pane/search-settings.ts`; `src/pane/search-view.ts`; `tests/search.test.mjs`; `scripts/search-journey.mjs` | Published revisions generate sitemap.xml with last-modified dates and noindex exclusions, and editable robots.txt; drafts never change either and rollback restores them. Hidden/protected pages and post/item URLs await PAGE-001, PAGE-011 and CMS-001 to CMS-004. |
| `SEO-004` | Canonical URLs and indexing controls | target | partial | `src/pane/search.ts`; `src/pane/search-settings.ts`; `src/pane/search-view.ts`; `tests/search.test.mjs`; `scripts/search-journey.mjs` | Current pages have canonical URLs, custom canonical overrides and noindex controls; draft previews and development-origin pages send noindex. Primary custom-domain routing and www/apex acceptance await DOMAIN-001. |
| `SEO-005` | Structured data for local businesses | target | missing |  | No structured data. |
| `SEO-006` | Social preview cards | target | missing |  | No social metadata. |
| `SEO-007` | Google Search Console and Bing Webmaster Tools | target | missing |  | No search console connection. |
| `SEO-008` | Google Business Profile consistency | target | missing |  | No Google Business Profile connection. |
| `SEO-009` | Per-page search checks | target | done | `scripts/search-journey.mjs` — Search journey (effective metadata normalization, missing and duplicate titles and descriptions, noindex and fix links at 1440 and 390); `scripts/components-code-journey.mjs` — Gallery, brand and content checks (combined duplicate title, deleted native reference, broken gallery URL, missing alt and large public image warnings with fix links at both widths); `tests/search.test.mjs` — native page references follow renamed URLs and report a deleted destination before publication | None. |
| `SEO-010` | Multilingual sites with per-language URLs | target | missing |  | No languages or translated pages. |
| `FORM-001` | Form builder with multiple forms | target | done | `tests/pane.test.mjs` — “reusable typed forms preserve invalid answers, enforce every field type, accept a private five MB PDF and refuse unsafe files through public doors” (two placements, typed validation, required fields, retained direct-POST answers, accessible errors and help, 5 MB PDF, inbox, private download, confirmation, size and type refusals, honeypot and verification refusal); “private uploads join native archive restore and person export and erasure without replaying old files” (private bytes in person export and current archive restore, fresh-proof erasure and old-backup refusal); “durable typed intake retains private upload chunks through workspace outage and drains once after recovery” (durable intake and one-time recovery); “rejected PDFs leave no stored bytes and only opted-in validated text and metadata can be rescued by the owner” (regular D1 and durable intake contain no rejected bytes, default-off retention, 30 days when enabled, reason reaches submitter, text and metadata only, confirmed owner rescue and no automatic reply); `scripts/forms-journey.mjs` — “Typed form browser journey” (real builder, configurable help and validation message, two placements, browser and direct-POST errors with retained answers, private 5 MB PDF, refusals, confirmation, inbox download, rejected-file reason, owner-visible 30-day review and explicit text-only rescue, and hover and keyboard tooltips at 1440 and 390) | Reusable revisioned forms support text, email, US phone, address, choice, date, PDF upload and consent fields with configurable labels, required settings, help, placeholders, validation messages, submit labels and confirmations or local redirects. Accepted PDFs are private, limited to 5 MB and checked by signature and type; person export, erasure, replay fencing, current archive restore, old-backup refusal and durable outage intake include their custody. Approved ct semantics (25 Oct 18:50Z): rejected upload bytes are discarded from every store; only validated text and file metadata can enter owner-opted-in spam review for the stated 30-day period, subject to explicit legal holds. Rejection reasons reach the submitter. Rescue creates a normal submission only on explicit confirmed owner action, carries no file bytes and sends no automatic reply. Visitors reselect a file after rejection. |
| `FORM-002` | Spam protection | target | done | `tests/pane.test.mjs` — “form protection refuses and separately counts honeypot, per-form bursts and invalid provider proofs” (all current form doors, independent limits, fail-closed verification, normal delivery and separate counts); “rejected content is opt-in, owner-only and expires after thirty days unless explicitly held” (default off, explicit opt-in, owner boundary, escaping, exact retention duration and scheduled expiry); “owner rescues a rejection once without an automatic reply and confirmed purge fences replay” (concurrent rescue, no acknowledgment, confirmed purge and value-free audit); “rejected answers join person export and atomic erasure while legal holds refuse deletion and archives exclude content” (lookup, export, holds, whole-request erasure refusal, erasure and replay fencing, archive exclusion and restore default); `scripts/privacy-journey.mjs` — “Privacy browser journey” (retention settings, rejected answers, holds, rescue, purge confirmation, person export and erasure, no overflow and delayed hover and keyboard focus tooltips at 1440 and 390) | Every current contact-form door has a honeypot, independent 20-attempt minute bucket and fail-closed Turnstile hostname, action and form verification. Rejections are counted separately. Approved ct semantics (23 Oct 09:30Z and 11:28Z): rejected-content retention is off by default; explicit owner opt-in retains validated names, email addresses and answers for 30 days. Only the owner reviews retained content, marks it not spam for one-time inbox delivery without an automatic reply, confirms permanent purge, and explicitly places or releases legal holds. Holds prevent expiry, rescue, purge and person erasure until released; person export includes held records. Expiry runs on scheduled processing and before review. Person lookup, export and guarded atomic erasure include retained rejections and replay fences. Rejected content and its opt-in setting are excluded from installation archives, so restore starts with capture off. Metadata remains separate and contains no answers or addresses. FORM-001 and CMS-010 inherit all three protection checks, owner review, retention, hold and privacy boundaries before shipping. |
| `FORM-003` | Enquiry email to named recipients and reply | target | partial | `src/pane/views.ts`; `src/pane/data.ts` | Enquiries appear in the workspace inbox only; no notification email or reply. |
| `FORM-004` | Automatic acknowledgment to the sender | target | done | `tests/pane.test.mjs` — an approved form acknowledgment reaches the provider once with owner wording and durable independent status (SendGrid network edge acceptance, configured recipient/text/time, one send, failure/uncertainty retained, replay/erasure and development suppression); `scripts/acknowledgment-journey.mjs` — saved wording, explicit enable, owner publication, durable inquiry, suppression and disable at 1440 and 390 |  |
| `FORM-005` | Lead routing to Orbit, HubSpot and signed webhooks | target | missing |  | Submissions are stored locally only. |
| `FORM-006` | Enquiry ownership, status and follow-up | target | done | `tests/pane.test.mjs` — enquiries carry an owner, status and follow-up time; unanswered ones are reminded then escalated by business day and replied ones leave the queue (SendGrid network edge: assignee reminder, owner fallback, one-time owner escalation, no enquiry text in mail; weekend and daylight-saving business days; role refusals; replied leaves the queue; reopen); `scripts/acknowledgment-journey.mjs` — assign an owner and mark an enquiry replied from the inbox into Handled at 1440 and 390 | |
| `FORM-007` | Submission export and Google Sheets | target | partial | `tests/pane.test.mjs` — native submission CSV filters stable forms and inclusive UTC dates beyond the inbox limit without exposing erased or unauthorized records; composable Pane roles; private uploads join native archive restore and person export and erasure; durable typed intake; rejected PDFs remain absent until explicit rescue. `scripts/forms-journey.mjs` — native CSV downloads through Inquiries at 1440 and 390. | Google Sheet connection, append on submission, connector lifecycle and real provider proof remain unimplemented. Held: an owner-authorized Google user and Sheet, test-user access, OAuth scopes and callback registration on the real origin. Earlier flattened enquiries remain archive-only because their original form identity and structured values were not captured. |
| `FORM-008` | Consent capture for email and SMS | target | partial | `tests/pane.test.mjs` — marketing choices bind published wording to immutable enquiry receipts and travel through export, archives and erasure without subscription delivery; durable typed intake retains private upload chunks through workspace outage and drains once after recovery. `scripts/forms-journey.mjs` — native owner configuration, separate unchecked choices, keyboard and axe, inbox records and CSV at 1440 and 390. `scripts/custody-journey.mjs` — portable marketing records, person erasure and captured retry refusal at both widths. | Mango email-only propagation, Mailchimp subscription with marketing permission and member consent text, time and page while SMS consent remains absent, Orbit contact consent delivery and all real-provider proofs remain unimplemented. Held: authorized Mango and Orbit tenants and a Mailchimp test audience and key, none supplied for this run. |
| `LINK-001` | Booking through Dial, Calendly or Acuity | target | missing |  | No booking embeds; the previous contract excluded bookings. |
| `LINK-002` | Checkout through Stall, Stripe Payment Links or PayPal | target | missing |  | No checkout; the previous contract excluded payments. |
| `LINK-003` | Newsletter signup through Mango or Mailchimp | target | missing |  | No newsletter signup. |
| `LINK-004` | Zapier, Crank and outgoing webhooks | target | missing |  | No outgoing events. |
| `LINK-005` | Connection health panel | target | missing |  | No connections to show. |
| `API-001` | Agent command helper and API | target | partial | `tests/pane.test.mjs` — “the real helper uses an authorized admin private session file for status, prepare and import and refuses publication”; “scoped agent tokens intersect native authority and audit allowed, denied, expired and revoked calls without exposing credentials”; `scripts/pane.mjs`; `docs/AGENT.md` | Complete public-door proof of populated scoped collection reads through the helper remains required. AGENT-008 retains budgets and agent controls. |
| `STATS-001` | Traffic by page, source, device and campaign | target | done | `tests/pane.test.mjs` — traffic groups real public visit events without retaining raw referrers or unapproved identifiers and excludes privacy opt-outs (page/day/device/trusted location; registrable domains and channel groups; fixed medium and approved/known source; canonical case-insensitive campaigns and separate unapproved counts; no discarded text in any table; GPC/DNT zero writes; every public visit response carries no Set-Cookie); `scripts/traffic-journey.mjs` — published label settings, actual tagged phone/desktop visits, Yelp/ChatGPT domain/channel dashboard output, IP refusal, safe source/medium and unapproved counts, GPC exclusion and an empty browser cookie jar at 1440 and 390 | |
| `STATS-002` | Conversion goals and click insights | target | done | `tests/pane.test.mjs` — conversion goals count quote-form submissions and phone clicks by page, channel and campaign with a funnel, never for opt-outs or replays (goal definition validation; tagged form and phone completions; campaign, channel and page conversion rates; opt-out, replay, honeypot and unapproved-text refusals; no cookie); `scripts/traffic-journey.mjs` — goals defined in the editor and published, a tagged quote form and phone tap, the dashboard funnel and rates, an empty visitor cookie jar and no GPC goal request at 1440 and 390 | |
| `STATS-003` | Vane and Google Analytics 4 with consent | target | done | `tests/pane.test.mjs` — connected Vane and Google Analytics 4 render only on live pages, widen the policy only for what is connected and stay absent for GPC and DNT visitors; `scripts/analytics-journey.mjs` — published connections, Vane page views and goals arriving, zero Google requests before consent or after refusal, consented page views and goals with advertising storage denied, withdrawal clearing cookies, thank-you-view form goal sent once, zero third-party requests under GPC even with an allow choice saved, and tooltips on icon-only controls at 1440 and 390 (network-edge Vane and Google script stand-ins); live receipt 2026-10-23 (real run-vane main 8549e6e129e1725d8e85d8d25ca3814831f204da and the real Google tag over the public network with a synthetic measurement ID: Vane stored 3 page views and both goals, Google received page views, phone and quote events with analytics-only consent, no policy violations; source c6e92e3cc67f19d98aeb16cf3661b987e01b8cd7) |  |
| `STATS-004` | Monthly owner report | target | missing |  | No reports. |
| `STATS-005` | Meta Pixel and Google Ads conversion tracking | target | missing |  | No Meta Pixel, Google Ads connection, goal-to-event mapping or server-side conversions. |
| `ROLE-001` | Roles for editors, authors, moderators and reporting | target | partial | `tests/pane.test.mjs` — “composable Pane roles are invited natively and enforced across workspace, preview, search and every existing API action”; “explicit enquiry replies are retained, delivered once at the provider edge and erased with the parent enquiry”; `scripts/access-journey.mjs` — “Access browser journey” (owner, editor, inbox and reporting at 1440/390)  `tests/search.test.mjs` — “native page writers initiate private assistance within their current grant and retain actor-owned decisions”; “native authors write and submit only own posts and use assistance without exposing other content”; `scripts/ai-journey.mjs` — “editorInitiation”.  `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery”; `scripts/posts-journey.mjs` — “Posts browser journey” (native own-post visual authoring, review, owner approval and publication at 1440 and 390). | Pane-owned composable grants extend native member invitations without changing Base copies, sessions or last-owner protection. Editors edit and preview page and search drafts; inbox users read, explicitly reply and manage enquiries; reporting users read aggregate reports. Every current Pane route, preview and search handler enforces capabilities and omits inaccessible response data; grants revoke on the next request, including token calls. Approved by ct (22 Oct): only the owner assigns roles; grants compose by union and an explicit assignment replaces legacy member access; unassigned native members keep their ACCESS-001 read-only access until a grant replaces it; editors cannot change business and robots settings or publish; authors write and submit their own private posts through the native API; comment-moderator authority remains denied until its CMS doors exist. Inbox replies are explicit, idempotent sends that retain provider status and never retry automatically. Gap: the clause stays partial until every role is exercised: editor collection editing is now proved by CMS-001, and comment queue and notifications await CMS-010 (which must admit only owner, admin and comment moderators). |
| `ROLE-002` | Review requests and publish delegation | target | missing |  | Only the owner can publish. |
| `ROLE-003` | Designer-to-client handover | target | done | `tests/pane.test.mjs` — “ownership handover atomically grants the business owner, demotes the designer and permits immediate revocation” (native fresh-proof refusal, explicit target and email confirmation, racing transfers, promotion and demotion, session and token fences, editor-only authority, audit and revocation); `scripts/custody-journey.mjs` — “Custody browser journey” (unobstructed transfer controls, new owner, designer editor, revoked sign-in and icon tooltips at 1440 and 390) |  |
| `ROLE-004` | Two-step sign-in and passkeys for workspace users | target | partial | `src/modules/operator-auth/identity/email-link/index.mjs`; `src/modules/operator-auth/identity/oidc/index.mjs` | Email-link and OIDC sign-in exist; no passkeys, TOTP, recovery codes or owner-required two-step sign-in. |
| `AUDIT-001` | Activity log of every change | target | done | `tests/pane.test.mjs` — “activity records successful existing changes atomically and exports ordered owner-only metadata”; “explicit person erasure preserves anonymous ordered activity through archive restore and revokes access” (erasure, journal refusal, restored anonymous history, ordered export and denied account and credential access); “native connection approval, callback, settings and unlink produce owner-attributed secret-free activity”; `scripts/access-journey.mjs` — “Access browser journey” (owner ordered log and export before and after actor erasure, access refusal and icon tooltips at 1440 and 390) | Successful current revision, publication, rollback, import, enquiry, native person/role and connection writes are recorded atomically with request attribution. The owner reads and exports the ordered metadata log; explicit non-owner account erasure removes identifying account data and anonymizes its activity attribution. Approved by ct (22 Oct): an owner-only, append-only metadata log and export, and owner-only erasure; no bodies, addresses, request queries or credentials in events; no automatic purge; explicit non-owner account erasure permanently anonymizes that actor's entries while the log stays. Future content, connector, agent and role doors (CMS-001, CMS-004, CMS-010, LINK-005, AGENT-008, ROLE-002/003/004) inherit transactional audit before shipping. Native link approval/callback/unlink and settings are proved with a network-edge provider, using persisted owner approval attribution. The shared erasure checkpoint refuses a pre-erasure archive when supplied with the current erasure journal. A current archive restores the retained ordered metadata log with anonymous actor attribution; the erased address, prior session and API token cannot regain access. A fresh destination requires that current journal to know about later erasure. Recorded publication approvals are migrated; other events before this migration cannot be reconstructed. |
| `IMPORT-001` | WXR publishing platform import | target | partial | `tests/pane-imports.test.mjs` — "documented WXR inventories 100 posts and 50 comments by state while applying only supported unpublished pages"; `fixtures/imports/README.md`; `tests/pane-imports.test.mjs` — "imported page bodies preserve semantic headings, nested lists, anchors and inline destinations while scripts, media and widgets stay inert"; `scripts/imports-journey.mjs` — exact-candidate WXR inventory and apply and undo and semantic page and readonly editor at 1440/390 | Documented synthetic WXR 1.0–1.2 reader imports supported pages as unpublished semantic snapshots with heading and list and inline-link and formatting and section-anchor fidelity and reports posts, comment state and parent and post metadata, authors, taxonomy, menus, shortcodes and media references as exceptions. The fixture inventories 100 posts and 50 threaded and approved and pending and spam comments; two supported pages are applied and reconciled, with no native post and comment success claimed. Gap: native posts and taxonomy and authors and menus and threaded comments, complete published-page capture and fidelity, original media delivery, editable rich bodies and every old-URL redirect await CMS-004, CMS-010 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. |
| `IMPORT-002` | XML-export site builder import | target | missing |  | No XML-export site builder import. |
| `IMPORT-003` | Crawl-only site builder import | target | partial | `tests/pane-imports.test.mjs` — "captured Wix sitemap and RSS preserve the source inventory and explicitly report unverified live crawl"; `scripts/imports-journey.mjs` — real helper DNS-controlled Wix capture, reviewed apply and undo and retained proof at 1440/390; `tests/pane-imports.test.mjs` — "a controlled published Wix crawl proves DNS ownership before capture and retains exact-source proof through reviewed apply and undo", "crawl consent and authority refuse unsafe origins, altered challenges, members and scoped tokens before outbound work", "controlled crawls refuse private DNS and source redirects without contacting another origin" | Native owners and admins explicitly capture a published crawl-only site builder sitemap, same-origin linked pages and blog RSS after an operator-bound expiring DNS TXT proof. The reviewed exact-byte capture maps supported semantic pages (headings and lists and inline destinations and section anchors) to an unpublished draft, retains an auditable proof receipt, reconciles counts and supports retained report and undo; missing captures and native post and media and form and fidelity exceptions remain explicit. Offline uploads grant no network authority. Gap: native blog bodies, rich editing, complete-page text and framing fidelity, original media delivery and every old-URL redirect await CMS-004 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. Conservative default ADOPTED pending ct approval: native owner and admin consent per crawl, exact DNS-controlled public HTTPS origin only, public-address screening, no source redirects and credentials and scripts and forms, bounded capture, receipt retained with import custody; scoped tokens cannot start outbound crawls. DNS and source edges are synthetic; no live incumbent receipt is claimed. |
| `IMPORT-004` | Visual and generated site builder import | target | partial | `tests/pane-imports.test.mjs` — "Webflow, Framer and Durable captures are reconciled separately with every collection CSV field retained as an exception"; `fixtures/imports/README.md`; `scripts/imports-journey.mjs` — separate DNS-controlled Webflow and Framer and Durable captures, CSV exceptions, reviewed apply and undo and retained proof at 1440/390 | Separate DNS-controlled, explicitly authorized collection-based visual site builder, design-first visual site builder and AI-generated site builder crawls and offline captures map supported semantic pages to unpublished drafts, preserve their headings and lists and inline destinations and anchors and report capture and media and form and fidelity exceptions. Every row and exact field value in two collection-based visual site builder collections and one design-first visual site builder collection is retained as an unsupported collection item. Exact-byte proof receipts, reviewed apply, retained reports and undo use the same import doors. Gap: native CMS CSV item writes and bodies, rich editing, complete-page text and framing fidelity, original media delivery and every old-URL redirect await CMS-001, CMS-007 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. IMPORT-003 conservative crawl default ADOPTED pending ct approval applies to all three providers; synthetic DNS and source-network proof is not a live incumbent receipt. Offline capture envelopes are Pane interchange, not official provider export claims. |
| `IMPORT-005` | Migration report and URL map | target | done | `tests/pane-imports.test.mjs` — "migration preflight reports complete typed inventory, exceptions, old URLs, form destinations and history without writes" (preflight map/counts/reasons/media/forms/history), "reviewed apply reconciles the stored draft, lists dangling post links and reopens the retained report" (fingerprint/applied counts/dangling link/reopen/undo), "captured Wix sitemap and RSS preserve the source inventory and explicitly report unverified live crawl" (production-rendered text/link/button/heading/list/image and redirect failures), "native JSON custom home and separately declared links keep their rendering semantics in the fidelity report" (positive rendered fidelity); `scripts/imports-journey.mjs` — 1440/390 review/apply/retained report/undo/tooltips | IMPORT-001/002/003/004 and CMS-007 inherit report/reconciliation/undo when additional targets ship. |
| `IMPORT-006` | Verified cutover with the old site kept | target | missing |  | No cutover. |
| `IMPORT-007` | Enquiry and subscriber history import | target | missing |  | Only the static-site JSON move-in exists; no submission or subscriber import. |
| `EXPORT-001` | Open-format site export | target | partial | `scripts/pane-policy.mjs` | Only Pane's own installation archive exports. |
| `PRIV-001` | Consent for analytics and third-party embeds | target | partial | `tests/pane.test.mjs` — “connected Vane and Google Analytics 4 render only on live pages, widen the policy only for what is connected and stay absent for GPC and DNT visitors”; `scripts/analytics-journey.mjs` — “Analytics browser journey” (zero Google loads before consent, refusal, withdrawal and GPC); `scripts/privacy-journey.mjs` — “Privacy browser journey” (per-origin embeds, revocation and saved-consent GPC refusal at 1440/390) | Current GA4 and embed doors are consent-gated, revocable and suppressed under GPC, including saved grants. Gap: the explicit Meta and Google Ads and server-conversion journey requires STATS-005, while PAGE-008 now proves custom-code consent, privacy refusal and current-session withdrawal under its ct-approved default. The provider journey remains unproved. |
| `PRIV-002` | Person-level privacy requests | target | partial | `tests/pane.test.mjs` — “person privacy finds three enquiries, exports portable records, atomically erases and fences old account backups” (email lookup, portable export, guarded all-record erasure, other-person isolation, account/session refusal and old-backup fence); “person erasure includes pending durable enquiries and prevents their recovery delivery” (queued intake and replay fence); `scripts/custody-journey.mjs` — “Custody browser journey” (lookup/export/confirmation/erased inbox at 1440/390) | Owner-only email lookup/export covers current enquiries, replies, queued intake, account/role/external-identity records, credential-free access metadata and activity. Explicit erasure requires native fresh proof and commits all matched D1 deletions, account/activity anonymization, replay tombstones, old-archive redaction checkpoint and transfer invalidation in one guarded transaction. A concurrent new record aborts rather than permitting partial erasure. Pending durable enquiries are included and fenced before deletion; an owner account requires handover first. Existing single-account erasure now carries the same old-archive checkpoint. Browser-local consent choices have no email identifier; recorded acknowledgment mail services are listed for owner follow-up without automatic outbound erasure. Gap: real CRM delivery inventory/receipt proof awaits FORM-005. FORM-001 files, FORM-008 consents, CMS-010 comments and LINK-003 subscribers inherit lookup, export, erasure and backup fencing before shipping. |
| `PRIV-003` | Policy and accessibility statement starters | target | partial | `tests/pane.test.mjs` — “policy starters name actual services, remain editable drafts and require owner publication” (actual GA4/Vane/form/Turnstile inventory, all three labeled starters, editability, no overwrite and draft isolation); `scripts/custody-journey.mjs` — “Custody browser journey” (generate, edit and publish all three starter pages at 1440/390) | Privacy, terms and accessibility starters derive from the actual revision and are clearly labeled for owner review, not legal advice. GA4, Vane, connected embed origins, current form fields, Turnstile and applicable acknowledgment relay are named truthfully. Generation never overwrites an existing page and uses the normal immutable draft and owner publication path. Gap: the acceptance journey naming a real connected CRM still requires FORM-005 and an authorized CRM tenant. FORM-005, FORM-008, CMS-010, FORM-001 and LINK-003 must extend the real collection and connection inventory when they add a door. When AI assistance is connected, the actual-service inventory and privacy starter name OpenAI as the AI processor accessed through Base AI and describe the selected page and named image inputs sent only after the owner’s explicit request; pre-request consent copy makes the same disclosure. This addition does not certify provider terms, legal compliance or accessibility. |
| `PRIV-004` | Security headers on every page | target | done | `tests/search.test.mjs` — PRIV-004: current Pane workspace, preview, live, search and not-found documents retain their security headers; shared entry documents deny device permissions while native authentication and origin refusals remain intact; only an approved page embed widens its frame policy and workspace previews stay inert; `scripts/privacy-journey.mjs` — owner approval, page-only CSP, consent, GPC, opaque sandbox and API refusal at 1440 and 390 |  |
| `LOCALE-001` | US defaults | target | done | `tests/pane.test.mjs` — “US business defaults render Denver hours, currency, phone, address and Sunday calendars and owners can change the formats” (US defaults, Denver, changed formats and draft isolation); “approved business-local schedules drive banners and reminders while drafts, roles and invalid DST dates stay fenced” (DST and schedule execution); `scripts/scheduling-journey.mjs` — “Business-local scheduling journey” (Denver hours, USD, phone, address, Sunday calendar and changed formats at 1440 and 390); `scripts/access-journey.mjs` — “Access browser journey” (all current workspace dates remain in Denver in a Tokyo browser at 1440 and 390). |  |
| `MOBILE-001` | Responsive owner workspace on a phone | target | partial | `scripts/browser-journey.mjs` | The current workspace is checked for overflow at 390 wide; the target editor, inbox replies and approvals on a phone are not built. |
| `MOBILE-002` | Native iOS and Android owner app | target | missing |  | No native app. |
| `AUTO-001` | Form-triggered automations | target | missing |  | No automations. |
| `AUTO-002` | Scheduled automations | target | done | `tests/pane.test.mjs` — “approved business-local schedules drive banners and reminders while drafts, roles and invalid DST dates stay fenced” (US business zone, spring DST expiry, duplicate/late cron, page review and approval fences); `scripts/scheduling-journey.mjs` — “Business-local scheduling journey” (Thanksgiving holiday banner and quarterly stale-page reminders at local time, fall DST promotion expiry and spring DST recurring reminders, unapproved schedules flagged without publication, durable editor reopen/undo and 1440/390 screens; exact-candidate timing run cited in campaign plan) | None. |
| `AUTO-003` | Share new posts to social accounts | target | missing |  | No social connections. |
| `AUTO-004` | Site problem alerts | target | missing |  | No alerts. |
| `AI-001` | Draft a whole site from business facts | target | missing |  | Whole-site generation from verified business facts is not implemented; current owner assistance is scoped by AI-002 and AI-003. |
| `AI-002` | Writing, alt text and translation assist | target | done | Provider fake: `tests/search.test.mjs` — “Pane AI writing modes change selected text only and fence both saved and in-flight stale revisions” (rewrite, shorten, tone, accepted-only selected text, imported formatting, five durable undo and redo steps and saved or in-flight revision conflicts); “Pane AI reviews five real page images individually and creates a hidden translated draft without changing its source” (five named raster inputs, selective alt edits, unchanged sixth image, separate Spanish and French drafts and unchanged source). `scripts/ai-journey.mjs` — “AI-003 and AI-002 browser journey” (editor controls, five actual raster inputs, mixed decisions, separate Spanish draft, private previews, retained comparison, copy and guarded undo at 1440 and 390). Real model: `docs/evidence/ai-live.json` — OpenAI, gpt-4.1-mini, 2026-10-26, implementation 57911f06018582251d41429c9cec40750ae17734, 8 explicit requests, sanitized provider response identifiers and operation outcomes. Provider fake: `scripts/ai-riders.mjs` — “riderProof”, loaded by the existing AI journey in the canvas shard (pre-send disclosure and named inputs at both widths, scoped-token refusal, complete provider body exclusion of private sentinels, fixture credential and private signed image URL; full audit allowlists for request, proposal, mixed decision, rejection-only, undo, redo and failure with outcome-specific revision references; all private-data classes, pending decisions, source display, immutable source, sanitized provider failure and connected policy starter); `tests/browser-ai-riders.mjs` — “providerInput” and “auditMetadata”; `docs/evidence/ai-riders.md` — prior 17 source mutations and four fix-round counterexample mutations with before and after output.  Provider fake: `tests/search.test.mjs` — “native page writers initiate private assistance within their current grant and retain actor-owned decisions” (native grant checks, private decisions, refusal, revocation, stale conflicts and code-authoring boundary); “native authors write and submit only own posts and use assistance without exposing other content” (native own-post foundation, all five writing modes, five image inputs, separate Spanish draft, unchanged source and unrelated content, individual decisions, five durable undo and redo steps, conflicts and combined-grant privacy). `scripts/ai-journey.mjs` — “editorInitiation” (all writing modes, five named images, separate Spanish draft, private decisions, five durable undo and redo steps, audit, publication refusal, revocation, icon tooltips and no overflow at 1440 and 390). Provider fake: `tests/search.test.mjs` — “native authors write and submit only own posts and use assistance without exposing other content” now checks the entire provider body, including system instructions and exact output schema; author request, proposal, mixed acceptance, rejection-only, five undo and redo outcomes and sanitized failure through full audit allowlists; and every outbound request around generation and decisions. `tests/pane.test.mjs` — “PRESENT-001: five pages preview with a draft banner and publish without product branding” asserts the exact approving native owner; “later change and rollback restore the exact immutable site with recorded decisions” rereads both complete source snapshots and hashes after later prepare, publication and rollback. `docs/evidence/ai-riders.md` records all five CT counterexample mutations failing at the intended assertion and the restored normal route and browser proof. | CMS-011 retains the remaining catalog-wide rich body workflow. AI-004 retains bulk work, SEO-010 retains multilingual-site delivery and AGENT-008 retains USD budgets and agent controls. |
| `AI-003` | Search and content suggestions with approval | target | done | Provider fake: `tests/search.test.mjs` — “Pane AI search decisions require the native owner, preserve rejected edits and publish approved native links” (titles, descriptions, accepted heading and native link destinations, read-only structured data findings, individual decisions, two accepted metadata edits, separate publication, unchanged reusable placements and pending redirects); “Pane AI writing modes change selected text only and fence both saved and in-flight stale revisions” (five durable undo and redo steps and saved or in-flight revision conflicts). `scripts/ai-journey.mjs` — “AI-003 and AI-002 browser journey” (review, two accepted search edits, rejected remainder, separate publication, retained comparison and download, explicit latest selection and undo or redo at 1440 and 390). Real model: `docs/evidence/ai-live.json` — OpenAI, gpt-4.1-mini, 2026-10-26, implementation 57911f06018582251d41429c9cec40750ae17734, 8 explicit requests, sanitized provider response identifiers and operation outcomes. Provider fake: `scripts/ai-riders.mjs` — “riderProof”, loaded by the existing AI journey in the canvas shard (pre-send disclosure and named inputs at both widths, scoped-token refusal, complete provider body exclusion of private sentinels, fixture credential and private signed image URL; full audit allowlists for request, proposal, mixed decision, rejection-only, undo, redo and failure with outcome-specific revision references; all private-data classes, pending decisions, source display, immutable source, sanitized provider failure and connected policy starter); `tests/browser-ai-riders.mjs` — “providerInput” and “auditMetadata”; `docs/evidence/ai-riders.md` — prior 17 source mutations and four fix-round counterexample mutations with before and after output. | SEO-005 retains structured-data implementation, AI-004 retains bulk work and AGENT-008 retains USD budgets and agent controls. |
| `AI-004` | AI collection and bulk content operations | target | missing |  | No collection or bulk AI operations. |
| `AGENT-001` | Interview the owner and build from verified facts | push-further | missing |  | No agent; the interview, fact store and sourcing do not exist. |
| `AGENT-002` | Keep business facts current across the site | push-further | missing |  | No fact watching. |
| `AGENT-003` | Prove every enquiry reaches a person | push-further | missing |  | Enquiries reach the workspace inbox (`INBOX-001`) but nothing checks delivery; no agent. |
| `AGENT-004` | Recover lost search traffic and broken paths | push-further | missing |  | No search data or link checks. |
| `AGENT-005` | Measure changes against real leads and bookings | push-further | missing |  | Revisions and day counts exist but no conversion data or experiments. |
| `AGENT-006` | Move a business off its old platform | push-further | missing |  | Only the reviewed static JSON move-in exists (`MOVEIN-001`). |
| `AGENT-007` | Follow up unanswered enquiries under an approved policy | push-further | missing |  | No reply drafting or sending. |
| `AGENT-008` | Agent controls, budgets and audit | push-further | missing |  | No agents run inside Pane; outside agents use the command helper (`API-001`). Every future agent door must enforce the existing API-001 native authority intersection, explicit scope, credential custody and transactional metadata audit. |
 Every future agent door must enforce the existing API-001 native authority intersection, explicit scope, credential custody and transactional metadata audit.

Scheduling replay implementation note (CMS-005 remains partial; current Status judgment retained): selective reviewed page publication and expiry are implemented by src/pane/page-schedules.ts. tests/posts.test.mjs and scripts/scheduling-journey.mjs retain the candidate page and immutable-source assertions alongside the current post-schedule failure-isolation proof. This replay does not promote CMS-005 or alter its current acceptance judgment.

*Status:* done. Stable page identities and immutable whole-site revisions support any page inventory, folders, clean nested URLs, ordering, hiding, chosen home and deletion. Deleted entries retain their content in the snapshot. Retired published URLs offer explicitly accepted redirects before publication. The chosen not-found page uses the ordinary page renderer for heading, text, search box, links and embeds, with HTTP 404; PAGE-002 and PAGE-014 inherit that renderer for future sections. The organizer uses PAGE-006 autosave, five-step undo/redo, durable reopen and explicit conflict comparison/copy/latest selection.

*Status:* partial. A focused visual canvas extends the approved Pages editor without replacing its composition. Editors add, duplicate, delete and reorder text sections and text blocks, edit text in place, set twelve-column placement, row and overlap order, horizontal and vertical alignment, column ratios and gaps, hex backgrounds, minimum height and padding, and reset local layout overrides to the existing theme defaults. The canvas and live page import one section renderer. Immutable revisions retain stable identities and reading text; the existing autosave, undo, redo, retained conflict copy and explicit latest-version selection apply. Native text canvas and live block boxes match within two CSS pixels at 1440 and 390; the chrome-masked native content screenshots differ by no more than 0.5%. Native raster image blocks now support original, square, 4:3, 3:2, 16:9 and free aspect ratios, bounded focal points and reset without changing the retained pixels. Gap: media-library integration, image backgrounds and overlays, background video with loading, reduced-motion and data-saver stills need MEDIA-001 and MEDIA-003 or MEDIA-004. The native canvas now retains structured inline formats, nested lists, large and small paragraphs and justified text through the shared renderer. The full PAGE-014 catalog and destinations, all section presets, touch-gesture drag proof, STYLE-002 owner-configured site defaults and full media-page geometry and screenshot parity remain unproved. PAGE-002 stays partial.

*Status:* done. Revisioned menus support ordered labels, dropdown groups, external links and CTA buttons; footer details/secondary links and mobile disclosures share the published snapshot. Hidden pages leave every menu. Brand-kit social profiles are entered once and rendered as named icons in both header and footer; STYLE-004 image uploads and SEO-005 sameAs inherit these fields.

*Status:* done. Editors save a validated section or the current page text as a reusable component with a stable identity. Linked placements resolve in each new immutable site revision, the editor lists every page using the component, and detachment retains an independent section snapshot. Component text uses the existing autosave, undo, redo and conflict boundary. Shared changes require whole-site approval; old revisions remain unchanged. PAGE-002 retains its separate visual-canvas and media obligations.

*Status:* done. The native canvas provides real desktop, tablet and phone widths. Phone blocks start stacked in stored reading order; explicit phone geometry, section height, gap and padding, visibility, indicators and reset are independent. Arranging phone blocks snapshots their section geometry, so later desktop spacing and height edits preserve that arrangement. The shared renderer and responsive reading order keep editor and live geometry within two CSS pixels at both acceptance widths.

*Status:* done. The page editor automatically prepares immutable drafts, keeps a session undo/redo history, and compares the opened revision atomically before saving. Conflicts retain the current fields, show the newer version and offer a merged draft, a downloaded copy or the latest draft. New editor doors introduced by `PAGE-001`, `PAGE-002` and `CMS-011` inherit this obligation before they ship.

*Status:* partial. Current pages have draft, needs-review and published states. Editors request review of exact immutable page content; only the owner approves a selected page. A new immutable whole-site live revision starts from the previous live site, while a separate draft retains every unrelated edit. Stale content and concurrent approvals are refused. Gap: scheduled page publication, post states and review, delegated publishing and notification approval through ROLE-002 remain unimplemented. URL and shared organization changes still use explicit whole-site approval with reviewed redirects.

*Status:* done. Native owners author revisioned site CSS, HTML, header and footer code and page header or HTML code. Only an explicitly approved immutable live revision can execute it. Third-party HTML and scripts run in an opaque sandbox with outbound connections, forms and nested frames denied; the live CSP authorizes only the exact approved inline script and style hashes. Consent also applies resource-free CSS to the live document and copies inert verification metadata into its header. Workspace and preview documents stay inert. The shared pane:consent:analytics browser choice controls activation; no choice means off, GPC and DNT override saved grants, and withdrawal removes the active frame, CSS and metadata and clears analytics cookies in the open session. The sandbox receives pane:goal with the public goal name and numeric occurrence value 1; form events arrive on the accepted thank-you view, including a configured page redirect, without sending answers or identity. Permissions Policy remains camera=(), microphone=(), geolocation=() for every nested frame; no allow attribute delegates a feature. Approved by ct (25 October 20:55Z): native owner-only authoring, deny by default, audited immutable approval, live-only opaque execution, no automatic outbound action, no external custom scripts or resource-loading CSS. Published code is never edited in place: every change creates a new immutable draft and needs a new explicit approval. The opaque sandbox cannot read cookies, local or session storage, other frame documents or visitor identity. The owner can revoke an approval in Publication settings; the live page is unavailable on the next request, including isolated live storage, and a revoked revision cannot be restored or republished. Revocation remains in the activity log; restoring delivery requires a new draft and explicit approval. Third-party tag and pixel marketplace with per-tag consent categories is provided separately by PAGE-017. PRIV-001 and STATS-005 inherit this gate and immediate withdrawal duty.

*Status:* done. All seven current starters and populated native canvas output pass the cited axe and keyboard journey at both acceptance widths. Native raster uploads retain explicit alternative text or a decorative choice; whole-site publication, isolated live publication and selected page approval refuse missing image descriptions. Imported images preserve a missing description rather than inventing a decorative choice. Draft warnings identify heading order, phone-hidden parent headings and section contrast before approval. Published form actions use the existing darker brand token for AA contrast. Responsive DOM reading order follows the active grid. MEDIA-001, MEDIA-002, PAGE-014, STYLE-002 and CMS-011 inherit these image-description, semantic, contrast, keyboard and output checks when their additional authoring doors ship.

*Status:* done. Seven editable starters cover landing, service detail, team, menu, pricing, FAQ and location pages. Duplication gives the copy a fresh identity and address while preserving its content. All use the existing shared site font and color rules; the organizer retains autosave, undo and conflict safety.

*Status:* done. Page and folder passwords, explicitly admitted native members, private no-store delivery, protected search and sitemap exclusions, editable coming-soon and site-password gates, preview bypass and disabling are proved. Approved ct semantics (25 Oct 18:50Z): only the native owner configures access; admission is an explicit allowlist of active invited native accounts checked on every request. Unadmitted and inactive accounts are refused beside an admitted active account; removal or deactivation takes effect on the next request. The owner is not admitted automatically; owner preview works without changing member state. No paid entitlement is inferred. Password proofs expire after one hour and rotation invalidates earlier proofs. Paid-access connection remains missing in PAGE-016; Pane never rebuilds billing. LINK-003 owns the optional coming-soon signup.

*Status:* done. Native galleries select revision-owned library images and reuse the approved responsive renditions without exposing retained uploads. Grid, masonry, slideshow and carousel layouts carry captions, per-image links, independent desktop and phone columns and gaps, and an optional lightbox. Keyboard and real touch navigation, focus containment, Escape and focus return are proved at 1440 and 390 with 24 images in every layout, stable loading geometry, zero gallery cumulative layout shift and zero serious or critical axe violations. Gallery editing inherits immutable autosave, undo, redo, reopening and conflicts; public image delivery inherits the current page gate and immediate revocation. The native library is bounded by the existing whole-draft image budget. MEDIA-001 retains its separate file, organization and Unsplash obligations.

*Status:* partial. Owner-approved offers and announcements now use chosen-page pop-ups with delay, scroll and desktop exit triggers, a site-wide browser-storage frequency cap, a focus-contained native dialog, keyboard dismissal and scheduled windows. Phone visitors must scroll beyond their first screen; the dialog is at most half the viewport tall. Announcement-bar timing remains proven. Gap: newsletter signup awaits LINK-003 and an authorized audience. Conservative default: no address collection or automatic subscription action; the newsletter obligation remains open pending ct scope approval.

*Status:* partial. Native page links now use a page picker and stable page identities, follow renamed URLs without redirect hops, and report deleted destinations in Search with a route to the link editor. Native post inline and button references now resolve approved pages, posts and public PDFs; editable section anchors and the remaining destinations remain unproved.  The shared native canvas retains structured text with Heading 1 to Heading 4, paragraph, large and small paragraph, quote and preformatted styles, bold, italic, underline and strikethrough, bulleted and numbered lists with one nested level, and four block alignments including justified text. Paragraphs and list items inside a mixed document also retain independent left, center, right or justified alignment. Semantic trees are validated at the immutable revision boundary and use the same canvas and live renderer; search reads their matching text. Literal Word and Google Docs text formatting and list markup can be pasted without executing scripts, loading media or retaining arbitrary attributes. Safe HTML paste now keeps supported links, headings, formatting and lists without loading remote media. CMS-004 proves captioned images, an attributed quote, a consented YouTube embed, a page button and stable post and PDF and telephone links in the native post body. Gap: the remaining block catalog, every remaining link and button destination, cross-page anchors, Markdown, complete Word and Google Docs paste fidelity and the full catalog keyboard and axe journey remain unproved.

*Status:* partial. Native pages and author-owned posts retain server-recorded deletion actor, time, immutable source, original URL and menu placement. Focused restores and single-item history create private drafts with stale-base protection; native owner approval publishes only the selected item and removes only its recorded deletion redirect. Other pages, posts and immutable source snapshots stay exact. Trash is available for 30 days and is absent after 31 days; expiration changes restore availability and does not purge retained revision history or private bodies. Restore activity records the exact native actor and server time. Gap: CMS-009 inherits event trash and the same lifecycle obligations before shipping.

*Status:* missing. No paid-access connection to Stall or Nectar exists. PAGE-011 proves explicit native admission only; LINK-002 must supply the provider connection and every-request entitlement proof. Billing is never rebuilt in Pane.

*Status:* done. Native owners select Plausible Analytics and Meta Pixel from site settings and assign each a consent category; Meta requires advertising. Every configuration change is a new immutable draft requiring explicit publication approval. Live tags remain off until their separate category is granted, with GPC and DNT overriding saved grants. Withdrawal destroys the executing frame in the current session. Each provider executes in an opaque sandbox without cookies, storage, other frame documents or visitor identity, with only its named script and connection origins permitted; forms and nested frames remain denied. Workspace and preview pages stay inert. Existing owner-only audited approval revocation takes down the live page and tag delivery on the next request in both live stores. PAGE-008 owner-authored code retains its separate resource-free sandbox and shared analytics choice. PRIV-001 and STATS-005 inherit this category gate and withdrawal boundary; actual goal mapping and provider conversion receipts remain STATS-005 work.

*Status:* partial. One fixed responsive layout; no template catalog.
 Every future template must provide the native CMS-001 starter collection pack.

*Status:* partial. Styles are fixed in source CSS; no owner style controls.

*Status:* missing. No templates to switch between.

*Status:* done. Revisioned public brand settings prepare a header logo, favicon and home-screen icon, and social-card image from explicit uploads. The editor previews the card and publishes image bytes only with owner approval; brand settings retain prepared variants rather than private originals. Header icons and LocalBusiness sameAs use the existing single profile source. Browser proof covers upload, autosave, header, icon delivery, card preview, structured data, profile destinations and tooltips at 1440 and 390. SEO-006 retains its separate external validator obligations.

*Status:* partial. The owner manages native raster images and PDFs in a searchable, type-filtered and folder-filtered library with captions, editable alternative text and stable revision-owned references. Three-page reuse and deletion refusal list current draft and approved uses. Native uploads retain private originals, prepared responsive delivery, immutable revisions, autosave, undo and redo, durable reopen and explicit conflict resolution; publication still refuses missing image descriptions. Gap: official Unsplash search and import, photographer attribution and download-event proof require an owner-authorized Unsplash developer app and key not held. Live provider-storage qualification remains held with the shared Cloudflare family; MP4 and MOV transcoding and poster frames and other-file support remain unimplemented. Existing whole-draft storage limits apply. PAGE-002 and collection holds remain unchanged.

*Status:* done. Native image uploads retain their original privately and prepare bounded 480, 960 and 1600-pixel WebP renditions, without upscaling smaller images, plus a PNG fallback. The shared renderer supplies srcset, screen-matched sizes, intrinsic dimensions and stable aspect ratios, and loads below-fold live images lazily. Public image requests read only the current approved page, enforce its access gate on every request, never serve the original and use private no-store delivery so revocation and protection cannot leak through public caches. Rotation and reset regenerate the matching rendition set. Native PNG, JPEG and WebP uploads allow up to 768 KiB, with a bounded whole-draft budget; a 6000-pixel photographic upload is proved at both widths. MEDIA-001, MEDIA-004 and CMS-011 inherit this rendition and custody pipeline when their image doors ship.

*Status:* done. Native image settings crop, rotate by quarter turns and set a focal point without replacing the privately retained upload. Accepted PNG, JPEG and WebP uploads are bounded to 768 KiB; their exact bytes remain in immutable private revisions before preparation of the bounded display PNG. Public documents render only prepared renditions, with a PNG fallback. Crop and rotation reset restore the original prepared pixels and proportions. Autosave, undo, redo, reopen and stale-revision refusal retain the upload and edit state. The published hero retains its chosen subject and resets at 1440 and 390. MEDIA-001 retains the separate media-library obligation and MEDIA-002 proves the responsive-rendition obligation.

*Status:* partial. The owner-added YouTube URL embed uses the page-only CSP and consent boundary. Uploaded video, other provider rendering and the Instagram feed remain unproved.

*Status:* done. Native owners, administrators and granted editors maintain typed collection schemas and items through authenticated draft routes. Every field has its concrete type, optional required rule and help text. The shared semantic canvas edits rich descriptions with prepared image custody, autosave, durable undo and redo, retained conflicts and single-item history. Thirty service items, required rich text, USD price and team reference are proved. Public item pages and exact native-owner selected-item approval retain unrelated approved content and private drafts. Collection items inherit and prove PAGE-015 trash, immutable history, original URL and menu placement, draft-only restore, separate owner approval, matching deletion-redirect removal, exact actor and server time and 30-day availability. Each current starter template initializes editable services, team and projects schemas without invented items or replacement of owner collections. CMS-011 and PAGE-014 retain their additional catalog obligations; STYLE-001 retains future starter-template coverage.

*Status:* done. Native owners design ordered reusable collection templates and bind item search titles, descriptions and prepared social images; explicit whole-site approval publishes every item with structured data.

*Status:* missing. Collection list authoring and relative-date filtering remain unimplemented.

*Status:* done. Native authors compose their own structured posts in the shared canvas, submit an exact review, and the native owner explicitly approves that reviewed post. Each approval publishes only that post and its blog metadata, preserving unrelated live content and private drafts. News and Recipes each have three posts, their own public index and RSS feed, categories, tags, explicit public bylines and author pages, month archives and pagination. Featured and inline images use the existing prepared rendition boundary. The acceptance body, stable destinations, absolute-URL semantic RSS, consented video, keyboard and axe checks and click-only Facebook, X, LinkedIn, Pinterest and email sharing are proved through the route test and native browser journey. Comments remain off.  `scripts/posts-journey.mjs` additionally proves each named share origin and endpoint, email’s mailto scheme, exact post URLs and complete retained conflict-download title and body; `tests/posts.test.mjs` — “authors submit two isolated blogs for exact owner approval and public semantic delivery” additionally refuses reviewed inline images lacking alt text or an explicit decorative choice, returns an accessibility warning and preserves every revision and approval. Gap: CMS-006 retains feed validation, podcast support and subscriber delivery; CMS-010 retains comments; CMS-011 retains its remaining catalog, and PAGE-014 retains the remaining blocks and destinations.

*Status:* partial. Approved immutable posts now publish and optionally unpublish at the chosen business-local time. Later private edits remain private; replacement publications are preserved. Announcement sections activate and expire across daylight saving. Sites records actual execution and flags overdue unapproved post and announcement schedules without publishing them. Gap: Selective page and collection-item publication and expiry remain unimplemented. These future scheduling doors must retain the approved immutable-revision fence, actual execution history and due-unapproved refusal. Native post publication and expiry now isolate invalidated schedules, show their sanitized failures and reconcile committed changes to public durable state even when another entry fails. Announcement schedules retain their existing proof. This does not complete the remaining page and item target.

*Status:* partial. Native blog RSS serves only the current approved posts of its own blog and carries the same semantic body with absolute destinations. Gap: W3C validator and Apple Podcasts validation, two audio episodes, collection feeds, Mango and Mailchimp consented campaign delivery and visible delivery state remain unproved.

*Status:* missing. Only the static-site JSON move-in exists (`MOVEIN-001`).

*Status:* partial. Visitors search the current published pages at `/site/search`, with Unicode-normalized matching and links to results. Drafts stay private and publication/rollback update results atomically. Posts, collection items and protected-page filtering still await CMS-001, CMS-002, CMS-004 and PAGE-011.

*Status:* missing. No events or calendar. PAGE-015 requires this future content door to retain deletion actor and time, at least 30-day trash availability, immutable source, original URL and menu place, draft-only single-item restoration and history without changing unrelated content, separate permission-checked publication that removes only its deletion redirect, and exact restore actor and time in activity.

*Status:* partial. Native blog and post comment settings, approval by default, one-level threads, escaped public text, private email, bulk moderation, explicit author-attributed replies, bounded cookie-free likes and scheduled email digests now use the existing native authority, form-protection and person-custody doors. SendGrid-edge fakes prove email acceptance and failed delivery retention; the existing Turnstile fixture proves fail-closed application behavior, not live provider acceptance. Gap: Native push notification proof requires MOBILE-002 device and signing authority. Live Turnstile acceptance is not proved by the existing provider fixture. WXR comment export and imported author, date, approval state and threading remain unproved under EXPORT-001, IMPORT-001 and IMPORT-002. A recorded exact-candidate Verify and guarded landing remain pending; no DONE claim is made.

*Status:* partial. The native post limb is proved by the CMS-004 route test and native browser journey: the complete acceptance post body, semantic live DOM, keyboard reading order, axe, linked-post rename without a redirect hop and absolute-URL semantic RSS. The services-item rich field and semantic item page are proved by CMS-001. Gap: the remaining PAGE-014 catalog, destinations and Markdown, search indexing under CMS-008 and open post export under EXPORT-001 remain unproved. Future collection and event editors inherit the same shared semantic body, safe references, image-description and rendition custody, autosave, five-step undo and redo, conflict retention and transactional activity obligations before shipping.

*Status:* missing. The business site is served only at `/site` on the Worker origin; no domain connection or alias domains.

*Status:* missing. No domain or certificate handling beyond the Worker's default hostname.

*Status:* missing. No DNS reading or writing.

*Status:* missing. No domain guidance.

*Status:* missing. No DNS reading, forwarding detection or Email Routing setup.

*Status:* partial. Live pages are served at `/site` with `no-store`, reading D1 on every request; no edge cache or performance budget.

*Status:* done. Publication stores the approved complete revision in independent SQLite-backed durable storage. Live pages, search metadata and sitemap use that snapshot, including reconstruction from an owner-approved D1 backup when the snapshot is empty. Validated forms receive durable immutable-ID receipts independently of D1; the native minute cron drains after recovery, using message primary keys and erasure fences so retries do not duplicate or resurrect an enquiry. Per-form limits and rejection review remain independent during the outage. Deployed proof uses only a Turnstile network-edge fake and a test adapter for the native scheduled event; production has no outage switch or test HTTP route.

*Status:* missing. No in-product update channel.

*Status:* missing. No usage or cost view.

*Status:* missing. Installation runs through `rer deploy` or the `npx @runeditrun/rer` command line only; no browser install path.

*Status:* partial. Current pages have editable search titles and descriptions, defaults and a saved search preview. Posts and collection items still depend on CMS-001, CMS-002 and CMS-004.

*Status:* done. Published revisions own exact 301/302 redirect maps, individual addition/retargeting/deletion and explicit offers for retired published URLs after slug changes or deletion. CSV import is an explicit undoable editor action supporting quoted fields and 200-row maps. Every imported source returns its chosen status and target; malformed input never partially saves, drafts do not change live routes, and rollback restores the map. IMPORT-005 and DOMAIN-001 inherit this map when adding imported and custom-domain public doors.

*Status:* partial. Published revisions generate sitemap.xml with last-modified dates and noindex exclusions, and editable robots.txt; drafts never change either and rollback restores them. Hidden/protected pages and post/item URLs await PAGE-001, PAGE-011 and CMS-001 to CMS-004.

*Status:* partial. Current pages have canonical URLs, custom canonical overrides and noindex controls; draft previews and development-origin pages send noindex. Primary custom-domain routing and www/apex acceptance await DOMAIN-001.

*Status:* missing. No structured data.

*Status:* missing. No social metadata.

*Status:* missing. No search console connection.

*Status:* missing. No Google Business Profile connection.

*Status:* done. Draft Search and Sites checks compare effective titles and descriptions with the stated normalization, flag noindex for review, report missing native and imported image descriptions, identify very large prepared public images, and list broken current internal URLs and native page references with working fix links. The native page picker stores stable identities: renamed URLs resolve without a redirect hop and deleted destinations remain visible as findings before publication. Retained private originals are excluded from size warnings. PAGE-014 inherits these checks for its future inline, button, anchor and file destinations; MEDIA-001, MEDIA-004 and CMS-001 to CMS-004 inherit the matching image and link checks when their additional doors ship.

*Status:* missing. No languages or translated pages.

*Status:* done. Reusable revisioned forms support text, email, US phone, address, choice, date, PDF upload and consent fields with configurable labels, required settings, help, placeholders, validation messages, submit labels and confirmations or local redirects. Accepted PDFs are private, limited to 5 MB and checked by signature and type; person export, erasure, replay fencing, current archive restore, old-backup refusal and durable outage intake include their custody. Approved ct semantics (25 Oct 18:50Z): rejected upload bytes are discarded from every store; only validated text and file metadata can enter owner-opted-in spam review for the stated 30-day period, subject to explicit legal holds. Rejection reasons reach the submitter. Rescue creates a normal submission only on explicit confirmed owner action, carries no file bytes and sends no automatic reply. Visitors reselect a file after rejection.

*Status:* done. Every current contact-form door has a honeypot, independent 20-attempt minute bucket and fail-closed Turnstile hostname, action and form verification. Rejections are counted separately. Approved ct semantics (23 Oct 09:30Z and 11:28Z): rejected-content retention is off by default; explicit owner opt-in retains validated names, email addresses and answers for 30 days. Only the owner reviews retained content, marks it not spam for one-time inbox delivery without an automatic reply, confirms permanent purge, and explicitly places or releases legal holds. Holds prevent expiry, rescue, purge and person erasure until released; person export includes held records. Expiry runs on scheduled processing and before review. Person lookup, export and guarded atomic erasure include retained rejections and replay fences. Rejected content and its opt-in setting are excluded from installation archives, so restore starts with capture off. Metadata remains separate and contains no answers or addresses. FORM-001 and CMS-010 inherit all three protection checks, owner review, retention, hold and privacy boundaries before shipping.

*Status:* partial. Enquiries appear in the workspace inbox only; no notification email or reply.

*Status:* done. An enabled, published acknowledgment reaches the configured shared mail provider with the owner’s wording and response time. Durable acceptance, refusal, uncertainty, suppression and replay/erasure fences are proved through the public form and workspace.

*Status:* missing. Submissions are stored locally only.

*Status:* done. Every contact enquiry carries a status (new, replied, booked, closed, spam), an owner (an active owner or admin, or none) and a follow-up time. The follow-up time is the received time plus the site's reply window in business days (Monday to Friday, the local clock time kept, one day by default and set in the editor from 1 to 10), counted in the business time zone from Schedules (US Eastern until one is set); an owner or admin may edit it. The Worker cron reminds the owner of a new enquiry once its follow-up time passes (the site owner when it has no owner) and, if an assigned owner was reminded and it is still new one window later, tells the site owner once; each message is claimed once and its delivery status is kept on the enquiry. The mail goes to the existing team member's address, names the enquirer and carries no message text or contact details. The inbox lists new enquiries by follow-up time under 'Needs reply' with overdue marked, and any other status under 'Handled', so a replied enquiry leaves the queue; reopening restarts the window. Owners and admins manage enquiries, and members cannot yet (`ROLE-001` adds the inbox permission). Assignment and status changes are not yet in an audit log (`AUDIT-001`), and typed forms (`FORM-001`) inherit the status, owner and follow-up fields.

*Status:* partial. Native CSV downloads use the published stable form identity and inclusive UTC date ranges, retain the original structured field values and include matching records beyond the latest 100 shown in the inbox. Downloads require the existing native inbox read authority; scoped tokens cannot export. Structured values share the enquiry receipt, archive custody, person erasure and replay fences. Spreadsheet formula prefixes are made inert in CSV without altering stored answers. Earlier flattened enquiries lack a reliable form identity and structured fields and remain available in installation archives. Google Sheets remains unimplemented and unproved.

*Status:* partial. Native email and SMS marketing choices are separate optional unchecked boxes. SMS names the business and message frequency. Exact published wording, explicit affirmative and absent choices, server acceptance time, page, publication and enquiry identity remain immutable through retries, durable intake, person export and erasure, native CSV and installation archives. Stale published prompts require a new explicit choice. Recording consent initiates no subscription delivery. Gap: Mango email-only propagation, Mailchimp subscription with marketing permission and member consent metadata while SMS consent remains absent, Orbit contact consent delivery and all real-provider proofs require authorized Mango and Orbit tenants and a Mailchimp test audience and key, none held for this run.

*Status:* missing. No booking embeds; the previous contract excluded bookings.

*Status:* missing. No checkout; the previous contract excluded payments.

*Status:* missing. No newsletter signup.

*Status:* missing. No outgoing events.

*Status:* missing. No connections to show.

*Status:* partial. The real helper is proved as a natively signed-in admin using a caller-owned mode-0600 file: status, preparation and reviewed import succeed; publication is refused. Scoped tokens store only hashes, bind to an active native person and credential version, and each call, including refusals and calls presenting an expired or revoked token, logs its opaque token ID, its actor when authenticated, and its fixed route and outcome. Pages have a current-draft read API. Approved by ct (22 Oct): only a natively signed-in owner creates and revokes tokens, each shown once; seven-day default, thirty-day hard maximum; explicit status, page-read and collection-read, draft-write and import-write scopes; a token cannot mint tokens, publish, roll back, erase, read the audit log or administer roles (those stay human); an out-of-scope call is refused and logged with its token ID; credentials are excluded from archives. Native collection reads and immediate grant revocation are implemented. Complete public-door proof of populated scoped collection reads through the helper remains required. AGENT-008 inherits the same native authority, scope, credential custody and audit boundaries.

*Status:* done. Public visits and the owner dashboard aggregate page, day, registrable referrer domain and channel, phone/tablet/desktop, country or US state, UTM medium/source and published owner-approved business campaign labels. GPC and DNT exclude visits before storage. Collection policy (ct 22 Oct 2026): `utm_campaign` is retained only when it matches, case-insensitively, a label approved in the published revision, stored as that label; other tagged visits count under 'Unapproved campaign tag' with no text kept; `utm_term`/`utm_content` are discarded. `utm_medium` maps to a fixed set (email, social, paid search, display, referral, affiliate, other); `utm_source` is kept only as an approved label or known source. Referrers keep only the registrable domain (no subdomain, path, query or port; IP literals, single-label, localhost and private hosts are Unknown), grouped into Search, AI assistants, Social, Local and review, Email and Other website. No cookies, raw URLs, IPs, user agents or visitor identifiers are stored. STATS-002, STATS-003 and STATS-005 inherit these collection boundaries and PRIV-001 consent obligations when their doors ship. Public visit responses set no cookie, and a tagged browser visit leaves the visitor with no cookie, so the clause's "without cookies" holds at the public door.

*Status:* done. The owner lists goals in the editor (name, type, optional page and, for outbound, site) and publishes them with the site: form submissions (the page holding the contact form), phone-number clicks (`tel:` links), email clicks (`mailto:` links) and outbound clicks. A phone or email address becomes a link through the page-links field. A completion is stored as an aggregate count under the same coarse page, day, channel, device, location, approved campaign, referrer-domain, medium and source dimensions a visit keeps, from the page view it happens on: nothing is written to the visitor's device, no visitor identifier links a visit to a later goal, and a journey across pages is not stitched. A form goal counts once per stored message on the server, with the submitting page view's attribution; click goals post to `/site/visit/goal`. GPC and DNT visitors count nothing, no cookie is set and unapproved campaign text is discarded as in `STATS-001`. The dashboard shows each goal's visits and conversions with the conversion rate by page, channel and campaign and a visit-to-goal funnel, where visits are those of the goal's page (or the whole site). The tracker raises a browser `pane:goal` event carrying the goal name on each completion. Booking, checkout and signup goals arrive with `LINK-001`, `LINK-002` and `LINK-003`: each must record its completion through the same aggregate door and GPC refusal. Mapping goals to Meta and Google Ads events is `STATS-005`'s; the documented event value and consent gating for custom code are `PAGE-008`'s and `PRIV-001`'s.

*Status:* done. Owners and admins publish, in the site settings, a Vane address (an HTTPS web address; a pasted `/vane.js` link is reduced to its origin) with its site ID, and/or a GA4 measurement ID (`G-` and 4 to 12 letters or digits); blank fields disconnect. Connections are part of the revision, so drafts and previews load nothing. A live page renders Vane's own cookie-free script tag and forwards each `pane:goal` to `vane(name)`; its content-security policy widens only for what is connected. GA4 renders a choice banner (Allow analytics, No thanks) that starts hidden; Google's tag loads only after Allow, the choice is remembered in the browser as `pane:consent:analytics` (a choice, not an identifier, and the only value the tag writes to the device), and it can be withdrawn at any time (analytics storage denied, `_ga` cookies cleared, no further events). Consent grants analytics storage only: advertising storage, user data and personalization stay denied and Google signals stay off. Page views and each goal reach Google as a snake_case event with `goal_name`; a form goal is sent from the thank-you view (`?sent`) of the stored message, because Google sends queued events seconds later than a form post allows, and that marker is dropped so a reload does not repeat it. Visitors who send Global Privacy Control or Do Not Track (header or browser property) get no Vane script, banner, loader or Google request, even with an allow choice saved earlier. Pane's server makes no request to either provider. `STATS-005` shares this Google tag: Ads and Meta events must extend this loader's consent state and keep advertising storage denied until `PRIV-001` advertising consent, and `PAGE-008` custom code inherits the same consent gate.

*Status:* missing. No reports.

*Status:* missing. No Meta Pixel, Google Ads connection, goal-to-event mapping or server-side conversions.

*Status:* partial. Pane-owned composable grants extend native member invitations without changing Base copies, sessions or last-owner protection. Editors edit and preview page and search drafts; inbox users read, explicitly reply and manage enquiries; reporting users read aggregate reports. Every current Pane route, preview and search handler enforces capabilities and omits inaccessible response data; grants revoke on the next request, including token calls. Approved by ct (22 Oct): only the owner assigns roles; grants compose by union and an explicit assignment replaces legacy member access; unassigned native members keep their ACCESS-001 read-only access until a grant replaces it; editors cannot change business and robots settings or publish; authors write and submit their own private posts through the native API; comment-moderator authority remains denied until its CMS doors exist. Inbox replies are explicit, idempotent sends that retain provider status and never retry automatically. Gap: the clause stays partial until every role is exercised: editor collection editing is now proved by CMS-001, and comment queue and notifications await CMS-010 (which must admit only owner, admin and comment moderators).

*Status:* missing. Only the owner can publish.

*Status:* done. The current owner explicitly transfers to an already admitted active business user after native fresh sign-in proof and confirmation of the target email. One audited transaction checks current session/operator authority, promotes the business user and demotes the designer to the Pane editor grant. Native last-owner and version fences remain; both people sign in again and prior agent tokens are revoked. The new owner revokes the contributor through native status administration, taking effect on the next request. No Base copies or alternative account/session system are introduced.

*Status:* partial. Email-link and OIDC sign-in exist; no passkeys, TOTP, recovery codes or owner-required two-step sign-in.

*Status:* done. Successful current revision, publication, rollback, import, enquiry, native person/role and connection writes are recorded atomically with request attribution. The owner reads and exports the ordered metadata log; explicit non-owner account erasure removes identifying account data and anonymizes its activity attribution. Approved by ct (22 Oct): an owner-only, append-only metadata log and export, and owner-only erasure; no bodies, addresses, request queries or credentials in events; no automatic purge; explicit non-owner account erasure permanently anonymizes that actor's entries while the log stays. Future content, connector, agent and role doors (CMS-001, CMS-004, CMS-010, LINK-005, AGENT-008, ROLE-002/003/004) inherit transactional audit before shipping. Native link approval/callback/unlink and settings are proved with a network-edge provider, using persisted owner approval attribution. The shared erasure checkpoint refuses a pre-erasure archive when supplied with the current erasure journal. A current archive restores the retained ordered metadata log with anonymous actor attribution; the erased address, prior session and API token cannot regain access. A fresh destination requires that current journal to know about later erasure. Recorded publication approvals are migrated; other events before this migration cannot be reconstructed.

*Status:* partial. Documented synthetic WXR 1.0–1.2 reader imports supported pages as unpublished semantic snapshots with heading/list/inline-link/formatting and section-anchor fidelity and reports posts, comment state/parent/post metadata, authors, taxonomy, menus, shortcodes and media references as exceptions. The fixture inventories 100 posts and 50 threaded/approved/pending/spam comments; two supported pages are applied and reconciled, with no native post/comment success claimed. Gap: native posts/taxonomy/authors/menus and threaded comments, complete published-page capture/fidelity, original media delivery, editable rich bodies and every old-URL redirect await CMS-004/010/011, PAGE-014, MEDIA-001/002 and IMPORT-006.

*Status:* missing. No XML-export site builder import.

*Status:* partial. Native owners and admins explicitly capture a published crawl-only site builder sitemap, same-origin linked pages and blog RSS after an operator-bound expiring DNS TXT proof. The reviewed exact-byte capture maps supported semantic pages (headings and lists and inline destinations and section anchors) to an unpublished draft, retains an auditable proof receipt, reconciles counts and supports retained report and undo; missing captures and native post and media and form and fidelity exceptions remain explicit. Offline uploads grant no network authority. Gap: native blog bodies, rich editing, complete-page text and framing fidelity, original media delivery and every old-URL redirect await CMS-004 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. Conservative default ADOPTED pending ct approval: native owner and admin consent per crawl, exact DNS-controlled public HTTPS origin only, public-address screening, no source redirects and credentials and scripts and forms, bounded capture, receipt retained with import custody; scoped tokens cannot start outbound crawls. DNS and source edges are synthetic; no live incumbent receipt is claimed.

*Status:* partial. Separate DNS-controlled, explicitly authorized collection-based visual site builder, design-first visual site builder and AI-generated site builder crawls and offline captures map supported semantic pages to unpublished drafts, preserve their headings and lists and inline destinations and anchors and report capture and media and form and fidelity exceptions. Every row and exact field value in two collection-based visual site builder collections and one design-first visual site builder collection is retained as an unsupported collection item. Exact-byte proof receipts, reviewed apply, retained reports and undo use the same import doors. Gap: native CMS CSV item writes and bodies, rich editing, complete-page text and framing fidelity, original media delivery and every old-URL redirect await CMS-001, CMS-007 and CMS-011, PAGE-014, MEDIA-001 and MEDIA-002 and IMPORT-006. IMPORT-003 conservative crawl default ADOPTED pending ct approval applies to all three providers; synthetic DNS and source-network proof is not a live incumbent receipt. Offline capture envelopes are Pane interchange, not official provider export claims.

*Status:* done. All current import doors show a SELECT-only reviewed inventory with mapped targets and unsupported reasons, per-type source/planned/applied/exception counts and comment states, every supplied source URL, media not fetched, old form destinations and traffic/sales history left behind. Apply requires the exact fingerprint; the retained report rechecks native snapshot fields plus production-rendered text, links, buttons, headings, lists and inline images, marks missing internal targets and unverified old-domain redirects, and reconciles each applied count to its reviewed planned count. Unsupported posts/comments/items/events/galleries/media remain reasoned exceptions, not successful imports. The applying operator can reopen the report from retained original bytes and undo an unpublished draft. IMPORT-001/002/003/004 and CMS-007 inherit these report, reconciliation and undo obligations as additional native targets ship.

*Status:* missing. No cutover.

*Status:* missing. Only the static-site JSON move-in exists; no submission or subscriber import.

*Status:* partial. Only Pane's own installation archive exports.

*Status:* partial. Current GA4 and embed doors are consent-gated, revocable and suppressed under GPC, including saved grants. Gap: the explicit Meta and Google Ads and server-conversion journey requires STATS-005, while PAGE-008 now proves custom-code consent, privacy refusal and current-session withdrawal under its ct-approved default. The provider journey remains unproved.

*Status:* partial. Owner-only email lookup/export covers current enquiries, replies, queued intake, account/role/external-identity records, credential-free access metadata and activity. Explicit erasure requires native fresh proof and commits all matched D1 deletions, account/activity anonymization, replay tombstones, old-archive redaction checkpoint and transfer invalidation in one guarded transaction. A concurrent new record aborts rather than permitting partial erasure. Pending durable enquiries are included and fenced before deletion; an owner account requires handover first. Existing single-account erasure now carries the same old-archive checkpoint. Browser-local consent choices have no email identifier; recorded acknowledgment mail services are listed for owner follow-up without automatic outbound erasure. Gap: real CRM delivery inventory/receipt proof awaits FORM-005. FORM-001 files, FORM-008 consents, CMS-010 comments and LINK-003 subscribers inherit lookup, export, erasure and backup fencing before shipping.

*Status:* partial. Privacy, terms and accessibility starters derive from the actual revision and are clearly labeled for owner review, not legal advice. GA4, Vane, connected embed origins, current form fields, Turnstile and applicable acknowledgment relay are named truthfully. Generation never overwrites an existing page and uses the normal immutable draft and owner publication path. Gap: the acceptance journey naming a real connected CRM still requires FORM-005 and an authorized CRM tenant. FORM-005, FORM-008, CMS-010, FORM-001 and LINK-003 must extend the real collection and connection inventory when they add a door.

*Status:* done. Current first-party HTML page types carry their security policy. Native auth refusals are preserved, and owner-approved embeds widen only their published page’s frame policy after an inert draft, with explicit visitor consent and GPC suppression.

*Status:* done. US English, USD, US phone and address formatting and Sunday-start calendars are the defaults. Owners and admins can change locale, currency, phone and address formats and calendar start through revisioned settings; the saved business zone applies to opening hours and all current workspace and schedule dates, including daylight saving. Editable page details publish formatted opening hours, prices, phone and address with a business-local month calendar. New calendar and CMS doors inherit these published defaults.

*Status:* partial. The current workspace is checked for overflow at 390 wide; the target editor, inbox replies and approvals on a phone are not built.

*Status:* missing. No native app.

*Status:* missing. No automations.

*Status:* done. Approved holiday/promotion windows and recurring stale-page reminders execute through the Worker cron in the business US time zone. Exact revision approval, durable execution history, review actions, replay refusal and daylight-saving behavior are proven; reminders remain in the workspace.

*Status:* missing. No social connections.

*Status:* missing. No alerts.

*Status:* missing. Whole-site generation from verified business facts is not implemented; current owner assistance is scoped by AI-002 and AI-003.

*Status:* done. CMS-011 retains the remaining full catalog and destinations; PAGE-014 retains its remaining catalog and destinations. AI-004 retains bulk work, SEO-010 retains multilingual-site delivery and AGENT-008 retains USD budgets and agent controls.

The ROLE-001 scope clarification now admits writing assistance by native page writers and authors of their own private posts, within those existing content grants. The historical owner-only interim boundary remains in force for AI-003 search review.

Current scope proof: Provider fake: `tests/search.test.mjs` — “native page writers initiate private assistance within their current grant and retain actor-owned decisions” (native grant checks, private decisions, refusal, revocation, stale conflicts and code-authoring boundary); “native authors write and submit only own posts and use assistance without exposing other content” (native own-post foundation, all five writing modes, five image inputs, separate Spanish draft, unchanged source and unrelated content, individual decisions, five durable undo and redo steps, conflicts and combined-grant privacy). `scripts/ai-journey.mjs` — “editorInitiation” (all writing modes, five named images, separate Spanish draft, private decisions, five durable undo and redo steps, audit, publication refusal, revocation, icon tooltips and no overflow at 1440 and 390).

*Status:* done. SEO-005 retains structured-data implementation, AI-004 retains bulk work and AGENT-008 retains USD budgets and agent controls.

*Status:* missing. No collection or bulk AI operations.

*Status:* missing. No agent; the interview, fact store and sourcing do not exist.

*Status:* missing. No fact watching.

*Status:* missing. Enquiries reach the workspace inbox (`INBOX-001`) but nothing checks delivery; no agent.

*Status:* missing. No search data or link checks.

*Status:* missing. Revisions and day counts exist but no conversion data or experiments.

*Status:* missing. Only the reviewed static JSON move-in exists (`MOVEIN-001`).

*Status:* missing. No reply drafting or sending.

*Status:* missing. No agents run inside Pane; outside agents use the command helper (`API-001`).

### docs/CLAIMS.md

# Pane clause claims

Generated from [CONTRACT.md](../CONTRACT.md). These are implementation statuses, subject to exact-commit verification and guarded landing. Provider and field-proof boundaries remain in the source contract. 127 clauses: 51 done, 32 partial, 44 missing.

| Clause | Status | Title |
| --- | --- | --- |
| ACCESS-001 | done | Server-side role authorization |
| ACCESS-002 | done | Canonical-origin mutations |
| PUBLISH-001 | done | Immutable complete revisions |
| PUBLISH-002 | done | Private draft preview |
| PUBLISH-003 | done | Owner-approved atomic publication |
| PUBLISH-004 | done | One-action rollback |
| INBOX-001 | done | Durable, escaped and idempotent contact submissions |
| VISIT-001 | done | Cookie-free aggregate visit counts |
| MOVEIN-001 | done | Reviewed static-site move-in with guarded undo |
| BACKUP-001 | done | Export and restore into an empty installation |
| ERASE-001 | done | Message erasure fenced against old backups |
| HEALTH-001 | done | Deployment health and unknown paths |
| DEPLOY-001 | done | Install on the owner's Cloudflare account |
| RUNSITE-001 | done | Public run site and documentation |
| LOBBY-001 | done | Shared Lobby, workspace and theme |
| PRESENT-001 | done | Labeled previews and unbranded live pages |
| PAGE-001 | done | Unlimited pages, folders and clean URLs |
| PAGE-002 | partial | Visual section and block editor with layout controls |
| PAGE-003 | done | Navigation menus, header and footer |
| PAGE-004 | done | Reusable sections and global components |
| PAGE-005 | done | Device previews and a separate mobile layout |
| PAGE-006 | done | Autosave, undo and safe concurrent editing |
| PAGE-007 | partial | Page status and review requests |
| PAGE-008 | done | Custom code, embeds and CSS |
| PAGE-009 | done | Accessible output by default |
| PAGE-010 | done | Duplicate pages and starter layouts |
| PAGE-011 | done | Password-protected and member-only pages and site |
| PAGE-012 | done | Gallery blocks with grid, slideshow and lightbox |
| PAGE-013 | partial | Promotional pop-up and announcement bar |
| PAGE-014 | partial | Block catalog, text formatting and links |
| PAGE-015 | partial | Trash and single page or post restore |
| PAGE-016 | missing | Paid membership access connection |
| PAGE-017 | done | Third-party tag and pixel marketplace with per-tag consent categories |
| STYLE-001 | partial | Responsive templates for US local businesses |
| STYLE-002 | partial | Site-wide brand styles |
| STYLE-003 | missing | Switch templates without rebuilding content |
| STYLE-004 | done | Logo, favicon and brand kit |
| MEDIA-001 | partial | Media library with alt text and usage |
| MEDIA-002 | done | Responsive image optimization |
| MEDIA-003 | done | Basic image editing |
| MEDIA-004 | partial | Video, map, social embeds and Instagram feed |
| CMS-001 | done | Structured collections with typed fields |
| CMS-002 | done | Collection template pages with item URLs |
| CMS-003 | missing | Collection lists and filters on any page |
| CMS-004 | done | Blog with categories, tags and authors |
| CMS-005 | partial | Scheduled publishing and expiry |
| CMS-006 | partial | RSS and podcast feeds and new-post notifications |
| CMS-007 | missing | Collection CSV import and export |
| CMS-008 | partial | Site search |
| CMS-009 | missing | Events calendar with list and month views |
| CMS-010 | partial | Blog comments and moderation |
| CMS-011 | partial | Post and collection item bodies in the block editor |
| DOMAIN-001 | missing | Connect a custom domain with apex and www |
| DOMAIN-002 | missing | Managed HTTPS and certificate status |
| DOMAIN-003 | missing | DNS status that preserves business email |
| DOMAIN-004 | missing | Domain registration and transfer guidance |
| DOMAIN-005 | missing | Registrar email forwarding carried over |
| HOST-001 | partial | The business site at the domain root, fast |
| HOST-002 | done | The live site survives an admin outage |
| HOST-003 | missing | Updates without plugin maintenance |
| HOST-004 | missing | Transparent running cost in USD |
| HOST-005 | missing | Install from the browser with no terminal |
| SEO-001 | partial | Page titles and meta descriptions |
| SEO-002 | done | Redirect manager and slug-change redirects |
| SEO-003 | partial | Automatic sitemap and robots.txt |
| SEO-004 | partial | Canonical URLs and indexing controls |
| SEO-005 | missing | Structured data for local businesses |
| SEO-006 | missing | Social preview cards |
| SEO-007 | missing | Google Search Console and Bing Webmaster Tools |
| SEO-008 | missing | Google Business Profile consistency |
| SEO-009 | done | Per-page search checks |
| SEO-010 | missing | Multilingual sites with per-language URLs |
| FORM-001 | done | Form builder with multiple forms |
| FORM-002 | done | Spam protection |
| FORM-003 | partial | Enquiry email to named recipients and reply |
| FORM-004 | done | Automatic acknowledgment to the sender |
| FORM-005 | missing | Lead routing to Orbit, HubSpot and signed webhooks |
| FORM-006 | done | Enquiry ownership, status and follow-up |
| FORM-007 | partial | Submission export and Google Sheets |
| FORM-008 | partial | Consent capture for email and SMS |
| LINK-001 | missing | Booking through Dial, Calendly or Acuity |
| LINK-002 | missing | Checkout through Stall, Stripe Payment Links or PayPal |
| LINK-003 | missing | Newsletter signup through Mango or Mailchimp |
| LINK-004 | missing | Zapier, Crank and outgoing webhooks |
| LINK-005 | missing | Connection health panel |
| API-001 | partial | Agent command helper and API |
| STATS-001 | done | Traffic by page, source, device and campaign |
| STATS-002 | done | Conversion goals and click insights |
| STATS-003 | done | Vane and Google Analytics 4 with consent |
| STATS-004 | missing | Monthly owner report |
| STATS-005 | missing | Meta Pixel and Google Ads conversion tracking |
| ROLE-001 | partial | Roles for editors, authors, moderators and reporting |
| ROLE-002 | missing | Review requests and publish delegation |
| ROLE-003 | done | Designer-to-client handover |
| ROLE-004 | partial | Two-step sign-in and passkeys for workspace users |
| AUDIT-001 | done | Activity log of every change |
| IMPORT-001 | partial | WXR publishing platform import |
| IMPORT-002 | missing | XML-export site builder import |
| IMPORT-003 | partial | Crawl-only site builder import |
| IMPORT-004 | partial | Visual and generated site builder import |
| IMPORT-005 | done | Migration report and URL map |
| IMPORT-006 | missing | Verified cutover with the old site kept |
| IMPORT-007 | missing | Enquiry and subscriber history import |
| EXPORT-001 | partial | Open-format site export |
| PRIV-001 | partial | Consent for analytics and third-party embeds |
| PRIV-002 | partial | Person-level privacy requests |
| PRIV-003 | partial | Policy and accessibility statement starters |
| PRIV-004 | done | Security headers on every page |
| LOCALE-001 | done | US defaults |
| MOBILE-001 | partial | Responsive owner workspace on a phone |
| MOBILE-002 | missing | Native iOS and Android owner app |
| AUTO-001 | missing | Form-triggered automations |
| AUTO-002 | done | Scheduled automations |
| AUTO-003 | missing | Share new posts to social accounts |
| AUTO-004 | missing | Site problem alerts |
| AI-001 | missing | Draft a whole site from business facts |
| AI-002 | done | Writing, alt text and translation assist |
| AI-003 | done | Search and content suggestions with approval |
| AI-004 | missing | AI collection and bulk content operations |
| AGENT-001 | missing | Interview the owner and build from verified facts |
| AGENT-002 | missing | Keep business facts current across the site |
| AGENT-003 | missing | Prove every enquiry reaches a person |
| AGENT-004 | missing | Recover lost search traffic and broken paths |
| AGENT-005 | missing | Measure changes against real leads and bookings |
| AGENT-006 | missing | Move a business off its old platform |
| AGENT-007 | missing | Follow up unanswered enquiries under an approved policy |
| AGENT-008 | missing | Agent controls, budgets and audit |

## 28 October 2026 — Site styles judgment carried from main

partial. Native owner settings retain separate built-in and uploaded heading and body fonts, colors, button shape, page spacing and section background in immutable drafts. Font files are self-hosted with swap display and follow preview, publication and rollback. Gap: Adobe Fonts project connection and the uploaded and Adobe heading and body pairing with live rendering require an owner-authorized test web project ID or grant.

## 28 October 2026 — Scheduling judgment carried from main

CMS-005 judged from the code and journeys on candidate branch `cloud/sx-pane-x-cms-005` (28 October 2026), including retained execution history after an independent replacement. The landing handoff identifies the exact candidate commit and its Verify; other clause judgments remain unchanged.

done. Pages, posts, collection items and announcement sections publish and expire in the chosen business-local time zone. Exact owner approval binds an immutable source; later private drafts stay private and separately approved newer versions survive old expiries. Sites shows actual execution, flags overdue unapproved changes and records sanitized refusals without starving unrelated schedules. Native owner authority, revoked-source refusal, session revocation, replay fencing and private-history visibility are exercised through the scheduling journeys.

`src/pane/page-schedules.ts` and `src/pane/item-schedules.ts` retain approved immutable sources, refuse revoked publication sources, isolate due failures and preserve later drafts. The existing post and announcement journeys remain in Verify alongside the expanded native scheduling journey.

Generated from [CONTRACT.md](CONTRACT.md) by the seed contract-docs command. Edit the contract source, then regenerate. 127 clauses: 52 done, 31 partial, 44 missing.

Generated from [CONTRACT.md](../CONTRACT.md). These are implementation statuses, subject to exact-commit verification and guarded landing. Provider and field-proof boundaries remain in the source contract. 127 clauses: 52 done, 31 partial, 44 missing.

| CMS-005 | done | Scheduled publishing and expiry |

## 28 October 2026 — Comment transfer judgment carried from main

*Status:* partial. Native blog and post comment settings, approval by default, one-level threads, escaped public text, private email, bulk moderation, explicit author-attributed replies, bounded cookie-free likes and scheduled email digests now use the existing native authority, form-protection and person-custody doors. SendGrid-edge fakes prove email acceptance and failed delivery retention; the existing Turnstile fixture proves fail-closed application behavior, not live provider acceptance. Gap: Native push notification proof requires MOBILE-002 device and signing authority. Live Turnstile acceptance is not proved by the existing provider fixture. The owner-only WXR comment carrier preserves imported author, UTC date, approval state and one-level threading when explicitly mapped to an existing native post, with private staging, explicit owner release and fresh native sign-in for private export. Whole-site WXR and Squarespace import journeys and automatic native post mapping remain with IMPORT-001 and IMPORT-002; the remaining open-format export stays with EXPORT-001. The supplied ct note approves the owner-only default with riders but omits their exact wording; retain the conservative owner-only floor without claiming final policy approval or DONE.
