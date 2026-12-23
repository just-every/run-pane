# Move from Squarespace

**Not tried with a real Squarespace website or export.** This was built and tested on invented files of the
same kind. Names of menus, columns and blocks are partly assumed, so compare every count below with the old website.

For the agent of a company whose website, blog and forms are on Squarespace. The owner
downloads files, looks, publishes and changes the domain. The agent does the rest.
Squarespace stays as it is until the last section, so nothing here is hard to take back.

`pane_import` stands for `node scripts/pane.mjs` with `--origin` and `--token-file`. The
owner makes that token under **Sites → Agent publishing → Delegate moving in**. An agent
that your Business connected uses `pane.imports.plan`, `pane.imports.apply`,
`pane.imports.files` and `pane.imports.place_files` with the same files, as
[Work with your agent](AGENT.md#move-a-website-through-the-business) shows.

## Ask the owner once

Send all of this in one message.

1. **The website.** Settings → Import & export content → Export → WordPress. One XML file with
   the pages, the posts of **one** blog with their comments, and the addresses of pictures.
   With several blogs, choose the largest and tell the agent which.
2. **Every form's messages.** Each form keeps its own: the form's storage → Export submissions, one CSV
   for each form. Forms that nobody uses any more may have messages too.
   Ask which time zone the website is set to, because the dates in the file do not say.
   [Bring past form answers](MOVE-IN.md#bring-past-form-answers) says how the files are read, also those of another form service.
3. **The URL mappings.** Copy the whole text of the URL mappings panel into a file.
4. **The mailing list.** Export the list. The zip has separate files for subscribed, unsubscribed
   and cleaned addresses. Keep all three.
5. **The built-in address**, such as `https://heron-tulip-k8fz.squarespace.com`. It
   goes on showing the old website after the domain has moved, for as long as the plan is paid.
6. **Every DNS record of the domain**, and where the domain, the mailboxes and the newsletter are paid.
   Those are subscriptions of their own.
7. **Drafts, scheduled posts and messages that still wait for an answer.** No export has them or
   says which they are.

Squarespace's menus change. Its help pages name them under "Export your site content",
"Form and newsletter storage", "URL mappings" and "Export a mailing list".
Agree a day after which nobody writes on the old website.

## Check and import

```sh
pane_import import-plan --input EXPORT.xml --redirects MAPPINGS.txt \
  --submissions Contact.csv --submissions "Private sessions.csv" --time-zone America/Los_Angeles \
  --files-at https://heron-tulip-k8fz.squarespace.com --save plan.json
pane_import import-apply … the same … --fingerprint HASH --save applied.json
```

`--save` keeps the whole report and prints what comes, what stays behind and why. The result is a
private draft, and past messages arrive closed. Nobody is written to. The owner looks at the draft
and publishes it at the `workers.dev` address, where customers do not look yet.

| On Squarespace | Here |
| --- | --- |
| Pages of text | Pages with their headings, lists and links. Home answers at `/` |
| Posts of the exported blog | Posts with their date, author, categories and tags |
| Old page and post addresses, blog lists, categories, tags and the RSS address | Lead to the right page once the domain is here |
| URL mappings | Redirects. A pattern with `[name]` becomes a row for each post it reaches, with the date in its address and without. A row to another website is listed for the owner |
| Form messages in CSV files | Closed inquiries at the time they were sent, one for each row |
| Pictures and PDFs | [Brought afterwards](#bring-pictures-and-pdfs), each to its place |
| Comments | Listed. The owner brings them in [post by post](MOVE-IN.md#wxr-comment-carrier) from the same XML file, by the old address of the post |
| Calendar and events, store, portfolio, album and cover pages, other blogs | **Not in the export.** [Fill them in](#fill-the-gaps-before-you-apply) from the published pages |
| Forms, accordions, videos, buttons and other special blocks | **Not in the export.** The report names pages with few words. Compare each page with the published one, and [fill in the words](#fill-the-gaps-before-you-apply) |
| Menu, footer, search titles and descriptions, colours, fonts and custom CSS | **Not in the export.** [Fill in](#fill-the-gaps-before-you-apply) the menu and descriptions, and set the rest here |
| Mailing list | Stays in its files. Pane sends no newsletters |
| Visitor statistics | Stay on Squarespace. Save a report for your records |

Compare the count of pages with `/sitemap.xml` on the old website. The report cannot count what the file leaves out.

### Fill the gaps before you apply

Each later change to an imported page sends the whole page again. So put what is missing into a **copy** of the XML file and of the
mappings, and check that copy. Keep the owner's files unchanged. The import reads:

- **A missing page, such as a timetable:** one more `<item>` of the type `page` with its own `wp:post_id`, `<link>`,
  `wp:post_name` and HTML in `content:encoded`. Write the usual week and all coming dates on it.
- **Old event addresses:** they are in `/sitemap.xml`. Add one line for each to the mappings: `/timetable/full-moon -> /timetable 301`.
- **Answers in accordions, words in other blocks:** into the HTML of their page. A video or an embed becomes a link.
- **The menu:** one `<item>` for each entry, in this form. `Main menu` is the menu at the top, and a second one with the name
  `Footer` stands at the bottom. `_menu_item_url` is the old address, on the old website or another one.

  ```xml
  <item><title>Journal</title><wp:post_id>9001</wp:post_id><wp:post_type>nav_menu_item</wp:post_type>
  <wp:status>publish</wp:status><wp:menu_order>1</wp:menu_order>
  <category domain="nav_menu" nicename="main-menu"><![CDATA[Main menu]]></category>
  <wp:postmeta><wp:meta_key>_menu_item_type</wp:meta_key><wp:meta_value>custom</wp:meta_value></wp:postmeta>
  <wp:postmeta><wp:meta_key>_menu_item_url</wp:meta_key><wp:meta_value>/journal</wp:meta_value></wp:postmeta></item>
  ```

- **A search description:** a `wp:postmeta` of the page's item with the key `_yoast_wpseo_metadesc`.

Say in your report which words you copied from the published website and which are yours.

## Finish the website

With the import published at the `workers.dev` address, do the rest with
[the page and form tools](AGENT.md):

- **Classes with places:** to sell or keep a list of places, use [places on a class](PLACES.md).
- **Forms:** make each form with the same questions, of type `message` where people write more than a line, and place it on its page.
  The key `name`, or `first_name` and `last_name`, says who wrote. If visitors used to get a
  confirmation by email, the owner switches on **Acknowledgment email** in that page's settings.
- **Who hears of each message:** nobody gets an email until the owner chooses, for each form, up to five people under
  **Inquiries → [Email when a form arrives](INBOX-AND-VISITS.md#email-when-a-form-arrives)**. Do that before the domain moves.
- **Mappings to another website:** the owner opens **Pages**, then **Redirects** below any page's text, and adds
  them to the redirect map. Give the exact rows.
- **Time zone:** the owner chooses it in the same place under **Schedules**. Dates otherwise show New York time.
- **Comments:** once they are [in and released](MOVE-IN.md#wxr-comment-carrier), visitors see them only after the owner
  switches on **Posts → Settings → Comment settings → Enable comments**.

## Bring pictures and PDFs

Do this after the owner has looked at the draft, because an import with files in it can no longer be undone.

1. `pane_import import-files` lists every picture and PDF by its old address, with the pages it belongs to
   and `roomBytes`. One site has 1.75 MB for its text, pictures and PDFs together.
2. Download each one from its old address and make it smaller. Divide the room by the number of pictures. Give
   the gallery and people's portraits more than the pictures in old posts. A small PNG, 160 pixels wide,
   with one WebP rendition is best: visitors get the WebP. At 20 kB each, 40 pictures of up to 1000 pixels fit beside 45 pages and posts.
3. Look at pictures without a description and write one in `alt`.
4. `pane_import import-place-files --input FILES.json` puts them in their places in a private draft. The owner publishes it.

Keep all originals in a folder. A PDF's old address, and every mapping that led to it, lead to the copy here.
What does not fit keeps its gap, and its old address leads to the built-in address while that answers.

## Move the domain

The mail of the domain must go on working, so records come first and nameservers last.

1. At the new DNS provider, such as Cloudflare, add the domain and copy **every** record, above all `MX` and the `TXT` and `CNAME`
   records for SPF, DKIM and DMARC. Compare them one by one with the list from Squarespace. Records in
   Squarespace's panel stop working when the domain uses other nameservers.
   Email forwarding that Squarespace does for the domain stops too: set it up again first.
2. If the domain is registered at Squarespace and DNSSEC is on, switch it off there and wait a day.
3. Change the nameservers. That can take up to 48 hours. Website and mail go on as before, because the records are the same.
   Send a message to a mailbox of the domain and answer it.
   An agent that works through your Business loses its connection when `PUBLIC_ORIGIN` changes in the next step, and in this
   version connecting again does not bring it back. Finish what it has to do first. For the late messages below,
   give an agent a move-in token under **Sites → Agent publishing**.
4. Continue at step 4 of [Move the domain](MOVE-IN.md#move-the-domain): the widget's host names, `PUBLIC_ORIGIN`, then the
   records for the website. The way back is there too.
5. Open old addresses on the real domain: the home page, a post, a category, the feed, a printed short address, a PDF.
   Send a test message through each form.

## The first week

People still reach the old website for a day or two, and somebody will write there out of habit.

- **Late messages:** export each form again and send the CSV files alone, without `--input`, with the same options as before. Only new messages are added:

  ```sh
  pane_import import-plan --submissions Contact.csv --time-zone America/Los_Angeles --save late.json
  ```

- **A late post, page or event:** write it here. Do not import the whole XML file again: an import is a whole website, and
  publishing it would take away the pictures, forms and pages made since. The plan lists those under `replaces`. A post
  written here is dated the day it goes public, so write the day it is from into its text. The owner forwards its old
  address under **Pages**, in **Redirects** of any page.
- **People who unsubscribed late:** export the mailing list again before the next newsletter.

## When Squarespace can go

Check all of these before the owner cancels, and say which part each one frees.

- The domain has answered from here for a week, and a last export of every form adds nothing new.
- `import-files` shows no picture or PDF missing that the owner wants. The built-in address ends with the plan.
- The mailing list, with everyone who unsubscribed, is in the tool that sends the next newsletter, or Email Campaigns stays.
- Comments, drafts, statistics and products are dealt with, and the owner has the original files in a safe place.

Then the **website plan** can go. The **domain**, **Google Workspace mailboxes** and **Email Campaigns** are separate:
cancelling the website does not end them, and cancelling the domain or the mailboxes would stop the mail. Transfer or keep those on purpose.

## To leave again

[Take your website with you](MOVE-IN.md#take-your-website-with-you) lists the files that Pane gives. The XML file is in the
format that Squarespace's own WordPress import reads. Going back within the first weeks is quicker: point the domain at the
Squarespace plan while it is still paid, and copy over what was written since.
