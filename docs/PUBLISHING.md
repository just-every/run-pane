# Preview, publish and restore

Each revision contains your complete site. Preparing a revision
leaves the live site as it is. Publishing makes the selected revision live.

By default the owner decides each publication. To let an agent publish
public page copy, open **Sites → Agent publishing**. Choose review of every
revision or autonomous publication and separately allow rollback if needed.
Grant public forms, media, upkeep and new pages separately as needed. Inbox permissions
require a separate token. Use **Stop agents** to pause all bearer access and cancel pending reviews
while retaining the live site. See [delegation and recovery](AGENT.md).

## Make a change

1. Choose **Pages** in your workspace, then the page's brick along the bottom
   (on Home, **Site name and description** opens those two fields too).
2. In **Edit this page**, change the **Page title** or **Text**. A blank line
   starts a new paragraph. Valid changes save automatically as an unpublished
   draft; wait for **Draft saved. Not published.** before closing the tab.
   The other four pages stay as they are. **Undo** and **Redo** step through
   edits made while this page is open.
3. Choose **Prepare draft revision** to refresh the page summary. The phone marks each changed paragraph,
   the brick says **Changed**, and **Not live yet** says what publishing changes.
4. Follow **Preview this page** or **Preview draft**. Use the preview navigation
   to read every page.
5. Return to the workspace. The owner chooses **Approve & publish** on the
   draft they have reviewed.

The preview banner identifies the revision as **Draft preview**. It is a saved
snapshot; editing again creates another revision. Make sure the revision you
approve is the one you reviewed. Preview routes require an owner or admin
session. A preview does not accept contact messages or count visits.

If another editor saves first, your fields stay available and Pane shows the
newer page below them. Compare both versions and edit your fields before choosing
**Save merged draft**. It keeps the newer draft and adds only what you changed in
this tab. **Download my copy** keeps your current fields in a JSON
file; **Use latest draft** explicitly discards your unsaved fields and reloads
the newer draft. If someone saves again during comparison, Pane asks you to
compare again. None of these draft actions publishes the site.

After publishing, choose **Open live site** to check the result. The public
website at `/site` now serves that revision.

## If a save is refused or not confirmed

The page bar and the line beside the fields give the same result.

- **Draft not saved.** Pane refused the change and gives the reason. Your words
  are still in the tab. Correct the field and wait for **Draft saved. Not
  published.** before you leave.
- **Save not confirmed.** The reply was lost, so the change may or may not be in
  the draft. Pane stops saving by itself and keeps your words. Leave the tab
  open and choose **Download my copy**. Then choose **Check latest draft**, which
  only reads. Compare the saved version with your fields. **Save merged draft**
  adds only your changes to it. **Use latest draft** discards what is in the tab.
- **Conflict.** A newer draft was saved first and yours has not replaced it.
  Compare both, edit your fields, then make the same choice.

Before a merge, Pane lists what this tab will add. If you and someone else changed
the same thing, it also shows the saved value that yours would replace. A menu, the
redirect list, the goals, the links of a page, and each block or image count as one
thing. Read the saved value and add the parts you want to keep to your own field
first. **Undo** after a merge goes back to the other person's words, not past them,
however many steps you go back.

If someone deleted the page you are editing, restore it in **Page trash** in another
tab, then choose **Check latest draft**. If you delete a page and the
draft is newer than your tab, Pane shows the saved text of that page before you
choose. It stays in **Page trash**.

The editors for posts and collection items work the same way.

**Start your site** compares and merges the same way while it stays open. If someone
deleted a page you changed there, or now arranges its text on the canvas, Pane keeps
your words in the tab and names the ways on. It never saves them to the wrong page.

After a save that also changes something else, such as a new page address in the
menu, the open tab takes over the saved result. You can go on typing.

## Restore one deleted draft page

1. Within 30 days, open **Pages → Pages and folders → Page trash**. You can
   also use **Show deleted pages → Review and restore**. Check the title,
   original address, folder and deletion time. **Read the text saved at
   deletion** shows what **Restore draft** will bring back. For different
   wording, choose **View history**, then **Read version** beside the copy
   you want. Check the text above the list before using **Restore this version**.
2. Keep the original address if it is free. If a colleague has reused it,
   enter an unused address such as `workshops/folding` after `/site/`.
   The folder stays the same. Check each menu or dropdown in the review.
   If another link there has the same label, compare its address with the
   one you entered. “Already here” means Pane will keep that link or button
   in place without adding another copy. You can choose **Leave out of menus**
   to mark the page **Hidden from menus** and keep it available by address.
   **Reset choices** clears your changes before you restore.
3. Check **Links in draft pages**. A link made with the page picker follows
   the restored page to `/site/workshops/folding`. A typed address such as
   `/site/classes` still opens whatever page now uses that address. Only
   change a link if you want a different destination.
4. Restore once, then go **Back to Pages** and open a fresh **Preview draft**.
   Try the menu and each link from its source page. If two links have the same
   name, open both and check where each one goes. To change a destination,
   open that page's **Search box and links** or its **Visual canvas**.

If a colleague saves first, **Page not restored** means your attempt saved
nothing and published nothing. Their changes are safe. **Preview current
draft** opens the newer draft in a separate tab. Return to the review to
check the text you chose, the address and each menu destination. Pane keeps
a free address in the field. If another page now holds it, enter a different
one. Choose the menu placement again when offered. Only **Restore draft**
or **Restore this version** saves the page. You can leave without saving.

If the page is already back, open the current page and check it before
choosing a version in **History**. If the copy is unavailable, check **Page
trash** for the latest deletion. Do not resend the old form. HTTP clients
still receive a 409 conflict and must read the current draft before deciding.

If you picked the wrong text, use **History** beside the restored page in
**Pages and folders**. You can recover another version there while keeping its
current address and menus.

## Reuse words or restore a whole post or collection item

Open **Post history** or **Item history** in the editor. Choose **Browse
saved versions**, then **Read version**. Compare **Current draft** with the
saved version. A picture can change even when its description stays the same.
Check the pictures, address and text, including the public byline, excerpt,
categories and tags on a post. On an item, the saved values replace the current
ones. A missing value clears that field. Field labels and the collection
template stay current. If a field was renamed, the saved version shows
both names, for example **Cover photo (now Main picture)**.

- **Keep the latest edits.** Copy the words you want. Choose **Open current
  post (new tab)** or **Open current item (new tab)**. Paste the words into
  **Edit post body** and wait for **Draft saved**, or edit the item field and
  choose **Save item draft**. For a formatted description, use its formatting
  editor. Opening the current draft saves nothing.
- **Bring back the whole version.** Check what the comparison leaves out.
  For example, the cards show prepared pictures. A restore also replaces
  saved originals, crops and other sizes. Formatting, gallery and background
  settings, links and imported HTML can change too. Choose **Restore this
  version** only if you want all those changes.

Reopen the draft to check it. To go back, choose the version you replaced
in the same history. A restored post needs a fresh **Submit for review**.
The live website changes only when the owner publishes.

## Recover a post or collection item after a newer save

**Post not restored** or **Collection item not restored** means your attempt
saved and published nothing. Leave the old form alone.

- If the post or item is already in the draft, check the latest comparison.
  You can open the current editor and copy just the words you need.
  **Review this version in History** returns to the exact copy you chose.
- If it is still in the trash, check **Text saved at deletion** or **Version
  you chose in History**, including pictures and other details. Choose
  **Restore draft** or **Restore this version** to save a draft. Another
  save will ask you to check again.
- If the copy is unavailable, open **Posts → Post trash** or choose the
  collection in **Collections → Item trash** and check the latest deletion.

HTTP clients still receive a 409 conflict and must read the current draft
before deciding.

## Publish a page at a set time

To publish one changed page without the rest of the draft, open it under **Pages**
and choose **Send page for review**. After that **Approve this page** publishes this
page alone, at once. For a later time the owner approves it under
**Page publication schedule** in the page editor. Until then its **Cancel page
schedule** button takes the date back. At that time Pane publishes the approved
version, but a page that was closed or thrown away in the meantime stays that
way. The date ends without publishing when the page is in the trash, or has got
a password or a rule for members that the approved version lacks. It also ends when
the page is published on its own first. Review the page and approve a
new date if you still want one. A post or item in the trash is not published at its
date either.

An end date takes a page or collection item off the live website only. Your draft keeps
it, so **the next publication of the whole website brings it back**. To keep it
away, put it in the trash before you publish.

## Show a notice for some days

A line such as “We are closed from 26 to 29 March” can stand at the top of every page and leave again by itself.
Open **Pages → Schedules**, fill in **Holiday banner** with its start and its end, and choose
**Prepare draft revision**. The owner then chooses **Approve & publish**. The times are in the **Business time zone**
shown there. **Promotion banner** is a second line of the same kind. Neither changes a page, so every date
an agent planned stays. To take a notice back, empty its text and publish again.

**Approve & publish** publishes everything in the draft with it. So a page that you changed and gave a
[day of its own](#publish-a-page-at-a-set-time) goes public at once, and one that its end date took off the website
comes back. Sites lists what the draft changes, and names a page that still waits for its day. Publish the notice before you change such a page, or after its day.

## Restore an earlier version

Open **History**. Each row identifies the business, revision, preparation time
and the operator who prepared it. **Live** marks the current website.

Preview the earlier revision, then have the owner choose **Restore live** beside
it. That complete snapshot becomes the live site in one action. Restoring does
not erase later revisions or change your inquiries. Only a revision that was
live before can be restored; the newest draft, if it was never published,
offers **Approve & publish** in its row instead, recorded as a publication.

To give up a draft instead, the owner opens **Throw this draft away** under
**Draft** in Sites. The live website is then the draft again. Private posts and
times already agreed to stay, and posts deleted since the last publication come back. The old draft stays in the history, where you can
preview it.

The workspace lists the most recent 50 revisions. Saved revisions remain in
the database; the current history display is limited to those 50 rows.

## Who can do what

| Role | Access |
| --- | --- |
| Owner | Prepare and preview drafts, import, publish, restore live and erase messages |
| Admin | Prepare and preview drafts, import and read the workspace |
| Member | Read the workspace |

Use the installed app's operator settings to invite people. Local
`rer dev --as admin` and `rer dev --as member` let you inspect these roles on
your computer; they do not grant access on a hosted installation.

## Publication record

**Approvals** shows each publication or restoration, its exact revision, the
operator and the time. Agent decisions show either the reviewing owner or
the page writer an autonomous agent acted for. Pane records restorations as
`rollback` and publications as `publish`.

For a first site from an export, see [Move in a site](MOVE-IN.md).
