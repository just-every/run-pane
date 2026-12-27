# Places on classes, workshops and events

Offer a class, workshop or event on a page of your website. Visitors take a place
and pay on your own payment page. Pane keeps the list: who has a place, who waits,
what each person still owes and who came. Your agent reads and keeps the same list
through [your Business](AGENT.md#connect-pane-to-your-business).

Pane never sees a card and moves no money. It writes to nobody about a place by itself.
Your agent can [write to the people on a list](#write-to-the-people-on-a-list) from Pane,
or you send the message from your own mail tool.

## Offer an event

Open **Places** and choose **New event**, or let your agent call
`pane.places.save_event`. Give it:

- **Page.** The website page it stands on, or `COLLECTION/ITEM` for a collection item.
- **Dates.** Start and end in local time, with the time zone. One place is for all
  sessions of the event. Make a second event for a second group.
- **Places**, and until when they can be taken. Without a closing time, that is the start.
- **Payments.** One line per payment, or none when it is free. Each has an amount, a due
  time and, if you like, your payment link.
- **What happens when a payment is late**, for each payment. **keep** keeps the place.
  **release** gives it to somebody else. **ask** keeps it and tells you.
- **How long an offer stands** for people on the waiting list, 48 hours unless you change it.
- **Who sees the joining link**: everybody with a place, or each person
  [after their first payment](#the-joining-link).

The event shows at once when its page is live, and takes nobody while its page is not
on the website. A new price or time to pay counts for people who take a place from
then on. Everybody else keeps what they agreed to. The currency cannot change once
somebody has a payment, and a person moves only to an event in the same currency.

## What a visitor sees

The page shows the dates, the price and whether places are free. The visitor gives a
name and email address, answers your own questions, and gets a private page with
their place, their payments and a button for each payment that has a payment link. Without one,
the page says to ask you how to pay. They can cancel there too.

When every place is taken, the page offers a waiting list. If two people press the
button for the last place, one gets it. The other keeps their answers and can join the list.

A place that comes free is offered to the next person in line. They accept it on their
private page. If they do not in time, it goes to the next. **Pane does not tell them by itself**:
the event shows “Is offered a place” until your agent has written to that person, or you
send them their page.

The hours of an offer start when that person hears of it: when Pane's mail about it goes out,
or when they first open their private page. An offer never gets shorter by this, and never lasts
past the start of the event. While nobody has told them, it runs out after the same hours counted from
when the place came free, so no place is held for good unheard. The event then keeps showing that person, because nobody told
them. Pane cannot see mail you send by hand, so there the hours start when they open the page.
A program that opens links in their mail counts as opening it.

## When a payment counts

A payment is **not confirmed** until there is evidence:

- **Stripe says so.** The owner opens **Places → Payments** and pastes the signing
  secret of a Stripe webhook. In Stripe, send `checkout.session.completed`,
  `checkout.session.async_payment_succeeded` and `charge.refunded` to
  `https://YOUR-SITE/api/places/stripe`. Pane checks the signature of each event.
- **Somebody records it**, with the reference from the bank or provider.

A person who says they paid, or who comes back from the payment page, is not evidence.
The same event or reference counts once. Test payments never count.

Pane adds a random reference to Stripe payment links, so an event finds its person.
For another provider, put `{reference}` in the address where it takes one. Otherwise record the
payment by hand. For a Stripe payment made without that reference, record the
payment intent id, `pi_…`, which is the one Stripe's refunds name.

**Tell Pane which Stripe link belongs to a payment.** Stripe names a link by an id that starts with
`plink_`. You find it in the address of that link's page in your Stripe dashboard. Put it behind the payment
link: `https://buy.stripe.com/abc#plink_123`. Customers do not see it. Changing the
event this way also covers people who already have a place and pay through the same link.

- **With the id on record,** a payment counts by itself only when it came through that link.
- **Without it,** a payment counts by itself only when its amount and currency are what this
  payment still owes. A second payment of the full amount is kept too, and Pane asks you to look at it.

Any other payment with this person's reference is not counted. The event shows it
under what needs you, with the link it came through and the one on record. Look at both in Stripe. If the
money was for this place, record it with its `pi_` id. Until you decide, Pane does not
release the place for being late. If the money was for something else, give the payment a new due
time, which counts as your decision, or release the place. If it is less than what is owed and you
release places for late payments, set a new due time or waive the payment first, and then record it.
A link that adds tax, tips or a discount changes the amount, so give those links their id.

Nobody agrees to a price they were not shown: when it changes while somebody has the page
open, they see the new one before they take or accept the place. While an event is cancelled,
no place is released. If you open it again, payments that fell due meanwhile get new time.
To move somebody whose payment is overdue, give the new time to pay with the move.

A payment can arrive after the place was given away. Pane keeps it, leaves the
place alone, and lists it for you: refund it, or give a place back if one is free.
Make refunds at your payment provider. Stripe reports them, or you record them.

## The joining link

Set it on the event, not on the page. Only people with a place see it, each on their
private page. When you change it, their pages show the new one at once. Then
tell them: nobody hears of it by itself. An agent can [do both with one yes](#write-to-the-people-on-a-list).

The event decides who sees it: **everybody with a place**, which is the default, or each person
**after their first payment**. The choice holds on the private page, in messages from Pane and in the list for another
mail tool. Somebody who does not have the link yet reads when it will show, and you
and your agent read who that is and why.

| First payment | Joining link, when it waits for the first payment |
| --- | --- |
| Confirmed in full | Shown |
| Only a part is confirmed | Not yet |
| Waived | Shown: you asked for no more |
| Refunded in full | Hidden again |
| Refunded in part | Shown |
| None: the person agreed to no payment | Shown |

Whoever has seen the link still has it. After a cancellation, a refund or a mistake, set a new one if that matters.
Everybody on the event uses the same link, and their page asks them not to pass it on.

## Correct an email address

Use **Correct the address** beside the person, or `pane.places.change` with `correct_email`. The
place, the payments and the history stay. Pane refuses an address that is on the list of this event already.
The private page gets a new address, because the old one may be in a stranger's mail, and the old one opens
nothing any more. The answer names the mails that Pane sent to the wrong address. It cannot know about mail
you sent by hand. A joining link that went there still works, so set a new one if that matters.
Then write to the person again: nobody hears of the correction by itself. Pane does not
keep the wrong address on the list.

## Write to the people on a list

An agent with the permission `pane:places.message` writes one message to everybody on one
event who **has a place**, still **owes**, is **late** with a payment, **waits**, or was **offered** a place.
It also writes to people who lost theirs: who **cancelled**, was **released**, or let an offer **lapse**.
This is for messages about that place: the joining link, a new time, a class called off,
a payment still open, a refund on its way. It is not for newsletters. Nobody on this list asked for those.

An agent without that permission reads under `mail` that it can ask for it. Only the owner gives it, in your
Business where the agent was connected. No update gives it to an agent that is connected already.

1. `pane.places.prepare_message` takes the event, the group, a subject and a text. It sends
   nothing. It returns exactly who would get the mail and what the first of them would see.
2. `pane.places.send_message` sends it, once to each person. If your company's policy
   asks for approval, you see every name and address and the whole text, and one yes covers them.
3. `pane.places.messages` shows what became of each mail. The owner sees the same under
   **Messages** on the event's screen.

Each person gets their own mail with their own private page. Pane adds the joining link for
people with a place, what is still open for people who owe, and the time limit of an offer.
To put these inside the text, write `{joiningLink}`, `{payments}`, `{offerUntil}` and `{page}`.
`{name}` is the person's name. Pane refuses the joining link in a text for anybody without a
place, and refuses a text that holds one person's private page.

**A new joining link goes with its message.** Give it to `pane.places.prepare_message` as
`setJoiningLink`. Nothing is set yet. `pane.places.send_message` then sets the link first and sends the
message. Where a person approves, they see the new link, the old one, the text and the people, and one yes
covers all of it. Without the yes nobody sees the new link and no mail leaves. If the link cannot be set,
nobody is written to. Everybody with a place sees the new link on their page, also somebody who gets no mail,
under the rule above. This needs `pane:places.write` beside `pane:places.message`.
`pane.places.set_link` still changes the link alone and writes to nobody.

**People who lost their place** can be written to for 30 days after it ended, and longer while money that
Pane counts as theirs is not refunded in full, or for 30 days after a refund. Only their latest entry counts, and
nobody who is on the list again is in the group. An erased person never is. `leftOut` names the others.
These people never get the joining link.

**People who told your company to stop writing** still get what they need to know about a place they hold.
Pane keeps [each stop](AGENT.md#people-who-said-stop), whichever tool heard it. When Pane sends through your
Business, it also asks there before it writes.

| Group | Somebody who said stop |
| --- | --- |
| `place`, `owing`, `late` | Gets the mail. It is about a place this person holds, or money they owe for it. |
| `waiting`, `offered`, `cancelled`, `released`, `lapsed` | Does not get it. `saidStop` in the prepared message names them, with when and where they said it. Whoever says it later, also after your yes, shows as `not tried` with that reason. A mail shows as `refused` where your Business heard of the stop only while it was leaving. |

So a message to the first three groups carries no offer and no news, not even one line. The same holds when
you choose people one by one: what counts is the state each person is in when their mail goes out. When your
Business says that the person opted out, the result says so. When it refuses a mail without a reason, the result
says that the person may have opted out, or that the address may be wrong. Do not send them the same from another mail tool. Phone them, for example
about an offered place, which otherwise runs out.

**People whose answer got lost** may have one already. When an answer to an inquiry from the same email address
got lost, nobody knows whether it arrived, so for an agent Pane holds back the message to this person, in every group.
`earlierAnswerUnknown` in the prepared message names them. The others get theirs. The message goes to the held person
too when a person says yes to a request that shows the lost answer, in a line that starts with “Before this one”. A
request from before the answer got lost does not show it, so its yes does not count for them. The same words are
never sent again by an agent, also with a yes. Settle it under **Inquiries**, as
[When nobody knows whether a mail left](AGENT.md#what-people-do) says: **Closed** settles nothing. Then
send the same message again: it goes on with the people not tried. This also holds back an urgent message, such as a
class called off, so phone them or say yes to the request that shows it. A message that you send yourself, signed in
to Pane, is not held back. The rule runs in one direction. An event message with an unknown outcome
does not hold back an answer to an inquiry.

**Your Business adds the footer** to each mail that goes through it: the company, its postal address and an
unsubscribe link. Pane adds none of its own, so write none in the text.

**When the list changes** between writing and sending, Pane checks each person again right
before their mail. Who left the group gets nothing, and the answer names them. Who joined
is named too, also when you chose the people one by one, and gets nothing until you write to them. When the title, the dates, the joining link or
the cancellation changed, nobody is written to and the message is prepared again.

**The result for each person** is one of four:

| Result | Meaning |
| --- | --- |
| `accepted` | The mail service took it. That proves neither that it was sent nor that anybody read it. |
| `refused` | The mail service did not take it. The reason says when an opt-out is the cause, or may be. |
| `unknown` | The answer got lost. Nobody knows whether it went out. Pane never sends it again by itself. Ask this person before you write the same to them again. |
| `not tried` | Nothing left for this person, with the reason. |

**Accepted is not yet sent.** Before each attempt your Business checks its mail switch, Stop and opt-outs again,
so it can still refuse a mail that it accepted. Pane cannot read that outcome. Each accepted or unknown mail
through your Business therefore has a `messageKey`. Your agent looks up the email address and that key in your Business under
`outside/status`, as the [mail relay page](https://app.runeditrun.com/agents/mail-relay.md) describes, before it
tells anybody that the mail was sent. Mail from before Pane gave each one a key is not found there.

One lost answer does not stop the others. When two rounds in a row, up to ten mails, bring no
accepted mail, Pane stops and leaves the rest untried. Sending the same message again goes on with the people not
tried, and nobody gets it twice. A message goes to at most 500 people.

This needs mail on your installation. `mail` in `pane.places.events` says so before anybody
writes a text. Without it, use `pane.places.recipients` or the CSV file with your own mail tool.
Answers go to the address your installation sends from.

## For agents

| To do this | Call |
| --- | --- |
| See every event, its numbers and what needs attention | `pane.places.events` |
| Offer or change an event | `pane.places.save_event` |
| Read who has a place, waits, owes or came | `pane.places.list` |
| Write a message to a group and see who would get it | `pane.places.prepare_message` |
| Send it, once to each person | `pane.places.send_message` |
| Read what became of each mail | `pane.places.messages` |
| Get the people for one message as CSV, for another mail tool | `pane.places.recipients` |
| Cancel, release, restore, move, give time, waive or correct an email address | `pane.places.change` |
| Add somebody who asked by phone | `pane.places.add` |
| Record a payment, a refund or a wrong record | `pane.places.record_payment` |
| Change the joining link and tell everybody, with one approval | `pane.places.prepare_message` with `setJoiningLink`, then `pane.places.send_message` |
| Change or remove the joining link and write to nobody | `pane.places.set_link` |
| Record who came | `pane.places.attendance` |
| Export the whole list as CSV | `pane.places.export` |

Read `attention` first. Each entry names the person, what happened and what to do next.
When a change frees a place, its answer has `justOffered`: who was offered one and until when.
Pane has told them nothing. Write to them with `who` `offered`, or the offer runs out unheard.
Offers can also start without you, when somebody cancels on their page or does not pay in
time. `attention` lists those.
Unknown attendance stays `unknown`, and an unproven payment stays `not confirmed`.
Never record a payment because somebody says they paid.

With another mail tool, read `pane.places.recipients` right before you send, because the list changes. `saidStop`
names who told your company to stop, without an address: write to none of them. `earlierAnswerUnknown` names
who may have an answer to an inquiry already. They are on the list, but Pane cannot hold back another tool: leave
them out until a person has settled it. Each
`privatePage` belongs to one person: put it only in the message to them.

Saving an event counts as sending to the public and changing a live service. With a price it is also a
commitment. When the agent acts for anyone but the owner, the owner approves it.
A request to change an event shows only what differs, old beside new, and what follows for people on the list.
Sending a message counts as sending outside the company to people you know, and as using
personal data, for as many people as it goes to. With a new joining link it also counts as changing a live service.
Whoever the agent acts for needs the inbox role to change events or their lists.
A request that waits is carried out only if what it showed still holds at the yes.

## Undo, export and erasure

- **Close** or **cancel** an event to stop new places. The list stays.
- Give a cancelled or released place back with **restore** while one is free.
- Take back a payment recorded by mistake with `withdrawn`. Stripe's own events stay.
- **Download the list (CSV)** has every person, state, amount and answer.
- Erasing a person under **Inquiries → Person privacy request** removes their name,
  address, answers and private page, and frees their place. The amounts stay, without the person, so the totals
  remain right. Refund first: the references go too, and Stripe's later refund then finds no payment.
  Results of messages stay without the person. A text that held their full name or address, or went
  only to them, is erased. A text that uses just a first name stays, so write `{name}` instead.
- Other services keep their copies, such as your mail service. The answer lists them, and Pane has asked none of
  them to erase anything. That is still for you to do.
- Erasing needs a sign-in from the last ten minutes. Pane says so, and you sign in again and repeat it.
- A mail that left cannot be taken back. A message that was only prepared stays unsent.
- A backup keeps messages and results. A restored message is never sent again, because it may
  have gone out after the backup was made: its open mails show as `unknown`.

## Limits

- A person on a list has one name and one email address. When somebody else pays, they are not on the list.
- What Pane adds to a message is in English. People write messages with their agent: the screen only shows them.
- No calendar view, repeating events, calendar files or waiting list across events.
- A refund that Stripe reports before its payment is kept for a week, without a name, and
  counts when Stripe reports the payment or somebody records it with its `pi_` id. If that
  payment never comes, record both by hand.
- The form never says that an email address is on the list already. While places or the waiting
  list are open, it does refuse that address, so somebody who tries one can still guess.
- Private pages are in English. Dates and amounts follow the site's language.
- Taking a place needs the database. If it is down, the website stays up and says that
  places cannot be shown.
