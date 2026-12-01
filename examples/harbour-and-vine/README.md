# Harbour & Vine

Harbour & Vine is a fictional Melbourne wine bar and bottle shop with 18 staff
across Fitzroy and Northcote. Its first site gives guests the two venues'
opening hours and a way to ask about group bookings or bottle collection.

- The public site uses the Harbour & Vine name, a wine-coloured accent
  (`#702d46`) and Australian English copy.
- The **Venue enquiry** form asks for a **Preferred venue**. It offers
  Fitzroy, Northcote and Either venue. The answer appears next to its label
  in the inbox and under `field:venue` in the submissions CSV.
- Enquiries are due after two weekdays in `Australia/Melbourne`, giving the
  venue leads time to check rosters and availability. A Friday evening
  enquiry is due Tuesday evening. The form confirmation sets that expectation.

Follow [Adapt Pane for a business](../../docs/ADAPT-PANE.md) and paste all of
[`site.json`](site.json) into **Moves** on a fresh local review installation.
After local publication, open `/site/contact`. For an end-to-end check without
Turnstile credentials, run the offline Worker test in the guide. It submits
a Northcote enquiry, finds it by that answer and checks its CSV and deadline.
