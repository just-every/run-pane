# Adapt Pane for a business

Start with a local review installation from the checkout using
[the README](../README.md#run-pane-on-your-computer). Open the private review
link and complete **Finish setup**. Use the owner account for site-wide styles
and form settings. Review the draft before the owner approves publication.

## Find the site settings

| Change | In the workspace | In a native JSON snapshot |
| --- | --- | --- |
| Business name and public copy | **Pages** → home page → **Site name and description**. Edit each page title and text in its page editor. | `name`, `description`, `pages[].title`, `pages[].body` |
| Public accent colour | **Pages** → **Settings** → **Site styles** | `styles.primary`, a six-digit hex colour |
| Language and formats | **Pages** → **Language and formats**. Use `en-AU` and `AUD` for Australian English and Australian dollars. | `locale` |
| Reusable enquiry form | **Sites** → **Form settings**. Save the form, then open its destination page and select it under **Form placement**. | `forms[]` and the matching `pages[].formId` |
| New enquiry reply deadline | **Pages** → home page → **Site name and description** → **Reply window (business days)**. Pick the business time zone under **Schedules**. | `responseDays` from 1 to 10 and `automations.timeZone`, an IANA time zone. Use `banners: []` if there are no scheduled banners. |

The site name and styles control the public website. The installer settings
and `src/branding.json` control the Pane workspace and setup screens. Dates
in the reply window count Monday to Friday in the site's schedule time zone.
The new window applies to enquiries received after publication.

Use a `choice` field for a fixed list such as venue, service or department.
Give the field a stable key, readable label, options, and a required flag.
Keep the key when you rename a label, because exports use the key as the column
name. The saved submission retains the label and answer the visitor saw.
The built-in reusable `phone` field validates US numbers. For a non-US
example, ask for an email address or use a text field if you need a phone number.

## Try a complete example

[Harbour & Vine](../examples/harbour-and-vine/README.md) provides one native
site snapshot with the settings above. Put each new business example under
`examples/<business-slug>/`. Start from that snapshot or edit the site in the
workspace. With an existing business site, edit its current draft to keep its
content. **Moves** treats the supplied JSON as the complete incoming site.

On a fresh local review installation, open **Moves** and paste the entire JSON
into **Source JSON**. Choose **Check import**, review the pages, forms and any
unmapped fields in the migration report, then choose
**Approve import**. In **Pages**, open **Preview draft** and review the
pages and form. Only after review, choose **Approve & publish** on the local
installation to inspect the published result at `/site`. An agent with an
authorised session can also [prepare the snapshot](AGENT.md) through the
authenticated helper.

## Verify the changes

1. Confirm the name, colour and page copy at `/site`. Check that the draft
   form was disabled and the published form has the new field.
2. Submit a test enquiry through a published form with
   [Turnstile configured](../RUN-LOCALLY.md#contact-form-verification).
   A default local launch can preview the form, but a live submission needs
   verification. The offline Worker test below supplies a test-only
   verifier without provider credentials or outbound mail.
3. Open **Inquiries**, check that the answer is visible, then search for the
   answer. Under **Download submissions**, select the form, download the CSV
   and check its `field:<key>` column. Confirm the new follow-up deadline on
   the enquiry. The CSV uses the selected form and date range independently
   of the inbox search.

From the checkout root, stop local dev and run the example against the built
Worker and a fresh local D1 test database:

```sh
rer dev --stop
rer build
node --test --test-name-pattern='Harbour & Vine' tests/pane.test.mjs
rer verify
```
