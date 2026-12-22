-- When somebody with a place gets the joining link: at once, or after their first payment.
ALTER TABLE pane_events ADD COLUMN link_when TEXT NOT NULL DEFAULT 'place' CHECK(link_when IN ('place','first_payment'));

-- When the person first heard of their offer: a mail about it was accepted, or they opened their page.
-- NULL means that nobody knows of it. 0 stays on an offer that ran out like that.
ALTER TABLE pane_places ADD COLUMN offer_told INTEGER;

-- This mail was for an address that was corrected afterwards. The old address itself is not kept.
ALTER TABLE pane_place_mail ADD COLUMN earlier_address INTEGER NOT NULL DEFAULT 0 CHECK(earlier_address IN (0,1));
