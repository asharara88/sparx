# elnunu design bible

Read this before changing anything a person sees. It was written on 29 October 2026, after
everyone who tried the app said the same thing as Dana: too many things happening, too many
numbers, too many cards on one screen. The cause was not only how much was on each screen
but its shape: the app was built like a web page and squeezed onto a phone. Every rule below
exists to stop that coming back. `BRAND.md` covers the name, mark, colours and voice; this
file covers what goes on a screen, how it is laid out, and how much of it there is.

The agreed layout, drawn at phone size, is the mockup at
https://claude.ai/artifact/MQAgj2evxRmakpFRnud8MA (Home, logging a feed, the child's day,
Milk, More, with today's Home beside it). When this file and the mockup disagree, ask Mido.

## Who it is for

A parent at 3 am with the baby in one arm. A grandmother reading at 19 px. A helper who
reads English as a second language. Since 17 November 2026, also the family of a toddler of
one to three, who may log a nap, meals and bedtime and no milk or diapers at all: from 12
months the app never holds a day against a baby's numbers, and never shows a kind the family
does not log (`docs/AGES.md`). Each of them opens the app for one reason, taps once or
twice, and puts the phone down. Design for that person, holding a phone in one hand, not for
someone exploring the app on a desk.

## Built for a phone

### The shape of every screen

From top to bottom, always in this order:

1. **The title**, on one line, with the whole width to itself (a back arrow before it on a
   screen you drilled into). A button never sits beside the title and squeezes it.
2. **The content**, one column, the full width of the phone less a 20 px margin each side.
3. **The main action**, if the screen has one, as one wide button at the bottom, just above
   the tab bar, where the thumb already is ("Put a bottle away", "+ Log", "Save").
4. **The tab bar**: Home, the child, a round ＋ (log), Feeding, More. Feeding is the milk and
   the meals (30 November; the tab was "Milk", and was gone where no milk is stored). It opens
   on Milk, or on Meals where the child's day says no milk is stored (`feedingTab` in
   `lib/day.ts`), and both screens light it. Nothing else is fixed to the
   screen but **the helper's star** (Mido, 12 November; 12 December: "the star on Home too, the
   star opens the entire chat"): a round cocoa orb with the sparkles, above the tab bar on the
   right, on every screen but the helper's own and Home, where it would float on the log rows'
   round buttons: there it is the first of the header's round buttons, before Calendar and
   Emergency (a screen that carries its own way to the helper, `data-own-helper`, still has
   none). A tap opens Ask, the
   whole chat as it was in this tab, with the screen it came from (`?from=`), whose own
   questions come first. It steps aside while a sheet is open or the keyboard is up, and moves
   up clear of a screen's bottom button and then of any words or taps under it, when a clear
   spot is within 160 px (12 November: it sat on Milk's "Put a bottle away" and Members' invite
   buttons; on a form, the note field and Save); in a
   dense list it stays put (`components/HelperFab.tsx`, `lib/fab-place.ts`).
   **Ask** (`/ask`, 12 December: "more dynamic and engaging, worth paying money for") wears the
   same orb: beside its title, large in the welcome (a greeting by name and one line), and small
   beside each answer, where it glows while the helper works. The suggested questions are one
   card of rows, each with a small picture of what it is about. Answers and questions arrive
   with a short rise, the helper's thinking is three dots and what it is doing ("Reading the
   log…"), and the box is Tell me's shapes in one rounded bar above the tab bar. All motion is
   CSS and stops for someone who asked for less.

The thumb reaches the bottom half of the phone easily and the top corners hardly at all.
What people tap often lives low; what they tap rarely (or must not tap by accident, like
Emergency) lives high.

**Home's first screen holds what is needed now, without scrolling**: her state, the day in
up to four numbers, one alert and the log rows at the thumb. The day's picture (what the dashboard
held until 7 November) sits below the log card, for whoever scrolls. Every other screen should
fit in two; a reference page that is longer is split into rows that open their own screen.

### The patterns we use

| Pattern | Use it for | Instead of |
|---|---|---|
| **List rows** (`.row` in a white group) | Entries, bottles, people, measures, settings, any set of like things | A card per item; a table; a grid of tiles |
| **Sheet** (slides up from the bottom) | Logging, editing, choosing; anything with options and a Save. A tap refused in a sheet says why inside it, under what was tapped: the sheet covers the screen's own notice | A new page; a form in the middle of a screen |
| **Segmented control** | Two or three views of the same thing (Breast / Bottle, Today / Week) | Tabs that scroll sideways; a row of chips |
| **One bottom button** | The screen's main action | Buttons scattered through the page |
| **Stat strip** | Two to four numbers in one white bar, each a value over one word; one number alone is not a strip | A grid of number cards |
| **Log row** (Huckleberry's) | The few things logged all day: icon, name, how long ago, and a round start/stop/+ button on the right | A grid of tiles; a button per option |
| **Timer sheet** | Starting something now or saying it already happened: a big round *now* button, then "or it already happened" and clock times | A form with a time field first |

A list row's first line says what and when ("13:08 · Bottle 60 ml"), its second line, muted,
says the detail; the number sits on the right. Tapping a row opens it or opens a sheet of
its actions; a row carries a button only as Home's log rows do (one round start or stop).

### What a phone screen never has

- **A table.** Four columns do not fit a phone: headers break ("THE / BABY"), labels wrap.
  Turn each row into a list row: the name and its range on the left, the value on the right.
- **Anything wider than the phone**, and no strip that scrolls sideways. If it does not fit,
  it goes in a list.
- **A card inside a card**, or a card inside a fold. One box deep, never two.
- **A label that breaks onto two lines**: chips, pills, tabs, buttons and headers stay on one
  line. If the words do not fit, use fewer words.
- **Text under 13 px**, and **tap targets under 44 px** tall.
- **A legend or footnote you must read to understand what is above it.** Say the answer in
  the title ("Sleeping more at night this week"); sources go in one short line or behind
  "Where these come from".

The worked example: "Today against her age" was a table inside a white card inside a lilac
fold: MEASURE / THE BABY / TYPICAL headers, a "so far" pill wrapping on every row, "5.7 h",
and a four-line footnote. As a phone screen it is one list: "Feeds · Usually 6 to 8" on the
left, "1" on the right, a red "short" pill only when a finished day fell short, one line of
sources at the bottom.

## The rules

1. **One screen, one question.** Home answers *what does she need now, and what do I tap?*
   The child's page answers *how is her day going?* Milk answers *what is in the fridge?*
   If a block does not help answer its screen's question, it belongs on another screen.
2. **Now beats later; later goes one tap away.** Home shows what matters in the next hour.
   Patterns, history, advice, settings and anything weekly live one tap deeper.
3. **One alert at a time.** Show the single most important thing; the rest wait behind
   "2 more ›". Order: safety (call the doctor, medicine due) > due now (feed, nap) > a
   check (an entry that looks wrong) > a tip.
4. **One number per card or row.** One headline number with its unit and one word under it
   ("150 ml / 2 bottles"). No second row of figures, no computed metric nobody acts on
   ("1099 min past the window" helped no one).
5. **Fewer words than you think.** A card's text is at most 12 words. Explanations go
   behind "Why?" or onto the detail screen, never under the headline.
6. **Never show a wrong or stale fact.** If the log has a gap (nothing for 12 hours), say
   nothing rather than "awake 122 h". An open timer older than a day is not "running".
7. **Colour says what, not how much.** Each feature has its tint (feed pink, sleep lilac,
   diaper sky, medicine butter, milk mint, pumping peach, food yellow…). Every card, row
   and notice about sleep is lilac and every one about feeds is pink, wherever it sits
   (Mido, 7 November): Sleep today, sleep tips, the sleep bar and the pattern's sleep bands;
   Feeds today, "feed due", feed tips and the pattern's feed ticks. A card about several
   things (Coming up) takes none of theirs. The freezer is sky beside the mint fridge, so the
   two read apart at a glance (the one exception: Milk and the freezer stash). Amber means *needs a look*,
   red means *act now*; neither is decoration. The tints were warmed on 9 December 2026 to sit with the
   logo's colours (BRAND.md, Colour): where this file says lilac, pink, sky, mint, periwinkle or
   lavender it means today's dusk mauve, terracotta rose, sea-glass, sage, dusty blue and mauve. Green is not used to mean "fine": fine is
   the absence of colour. Grey (muted words, a plain pill) means *nothing to do now*: the
   vaccine book's doses from before the family joined, "not recorded" (17 November).
8. **Big targets, few of them.** Every tap target is at least 44 px tall. A card has at
   most two buttons; a third action goes in a sheet or on the detail screen. Destroying
   something is a word ("Bin", "Delete"), never a lone ×, and never the first button.
9. **The same thing looks the same everywhere.** A feed is pink with the bottle icon on
   Home, on the child's page, in the day list and in a push. Reuse the parts below; do not
   invent a new card for one screen.
10. **Plain words, the family's words.** "Diaper", "Pumped today 08:00", "3 days left".
    No jargon, no percentages, no "entries", no exclamation marks (see `BRAND.md`, Voice; a
    badge's title is the one exception).
    Diaper, never nappy (Mido, 13 November), on every screen and in the helper's answers;
    the helper still understands nappy.

9. **A tap answers at once.** The screen changes the instant a tap is made (the row's
   button, the card, "40 min ago" becomes "just now") and the server catches up behind
   it; a refused tap puts the screen back and says why. Nothing on screen waits for a
   round trip: a tap that waits for the server feels like a tap that did nothing.
   Three taps wait, on purpose, and say so while they do: Fill's **Use these**, the helper's
   **Use these days**, and the new-food watch's sign ("Saving…"). Each saves something a
   person must see saved: a week shown saved and not saved is a week lost, and a sign shown
   saved and not saved is a reaction lost. A sign that cannot reach the server is kept on the
   phone and says so ("The new-food watch", below).
   The same for a tab: the loading skeleton shows the moment it is tapped (`PageSwap`), and
   no link prefetches: each prefetch was a whole server render with its own sign-in checks,
   six of them on every open of Home and thirteen on More, for a skeleton the phone can show
   by itself. Measured 1 November 2026 with the server 600 ms away: tap to skeleton 90 ms;
   server requests on opening Home 6 → 1, More 13 → 1, Week 6 → 2.

## Budgets and phone checks

Measured by `scripts/ui-audit.mjs` at 390 × 844 (an iPhone), as an admin with a normal
day logged. It opens every fold before checking, and saves light and night screenshots.
Every digit group counts as a number ("1 h 5 min" is two); Home's 15 is what the agreed
mockup uses, mostly the tiles' "40 min ago".

| Screen | Top-level blocks | Numbers on screen | Words | Screens tall |
|---|---|---|---|---|
| Home, first screen (`.screen-fill`) | 6 | 15 | 80 | 1 (no scroll) |
| Home, the day's cards below (`#today`) | 8 | 12 | 150 | 2.5 |
| Every other screen | 8 | 12 | 150 | 2.5 |
| The child's day (`/baby/day`) | 5 | 4 | 100 | 1.5 |

A group that is one thing to a person but is built of several counts as one block when its
wrapper is marked `data-block`: the simple Home's four big tiles (bottle, diaper, sleep,
note) are its log, as Home's log card is, and the screen read 8 blocks against a budget of 6
until they were marked (25 November; it reads 5, with Ask outside the mark as a block of its
own, and nothing on that screen changed). Meals' "Planned today" and its food are one too
(6 December: they were one block with their buttons until the buttons went to the bar).
Mark sparingly, and say here what was marked.

The phone checks must all read zero: *wide* (anything past the screen's edge), *sideways*
(a strip that scrolls sideways), *tables*, *wrapped labels* (a chip, pill, tab, button or
header of up to 24 characters breaking onto two lines), *card in card*, *small taps* (under
44 px), *tiny text* (under 13 px). A screen over budget or failing a check does not merge
until it is fixed or the exception is argued for in the PR.

How the audit reads three things (25 November; each was a screen flagged for what a person
does not see):

- **A closed menu is the one option it shows.** Create another home read 468 words: 419 of
  them were time zones in a menu nobody had opened. It reads 50.
- **A tick box or a radio is as tall as the label it sits in**, which is what the finger meets.
  The label must still be 44 px (`min-h-[44px]`): on Display and Entry types it was 24.
- **The wordmark is a picture of letters** (`.wordmark`, `.wordmark-ar`): nothing inside it is
  counted as tiny text. Since 8 December both names are drawings and hold no text at all.
  Nothing else is let off: a chart's labels still count.

`AUDIT_CUT=1` also lists the one-line labels that end in "…". It is not a check (a list row's
detail is cut on purpose); it is the list to compare before and after a change to margins or
type, at 320, 360, 375 and 390 px.

Where things stood on 29 October 2026, before the phone passes (every screen was swept):

| Screen | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| Home | 10 | 28 | 224 | 2.4 | sideways, wrapped labels, card in card, small taps, tiny text |
| The child's page, Today | 16 | 3 | 124 | 2.2 | a table, wrapped labels, card in card |
| The child's page, Patterns | 9 | 66 | 358 | 3.1 | 31 elements wider than the phone, a table |
| Trends | 3 | 236 | 621 | 5.6 | 31 wider than the phone, 2 tables, "1.4285714285714286 wet diapers" |
| Milk | 4 | 41 | 247 | 2.8 | small taps |
| When to call | 8 | 32 | 576 | 3.7 | 10 cards in cards |
| Weeks, Activities | | | 744–1277 | 4.9–5.6 | |
| Calendar, Notes, Chat, More, settings screens | 2–5 | 0–5 | 24–121 | 1–1.7 | mostly fine |

After phone pass 3 (the child's page, Milk, More; same demo day). Numbers run over only on
screens that are lists: each row carries its time or amount, and a list of rows is the
pattern this bible asks for, so that overrun is the accepted exception.

| Screen | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| The child's page, Today | 8 | 25 | 146 | 1.6 | none |
| The child's page, Week | 8 | 23 | 95 | 1.4 | none |
| The child's page, About her | 6 | 1 | 39 | 1.7 | none |
| Milk | 8 | 23 | 93 | 1.5 | none |
| More | 7 | 1 | 48 | 1.5 | the photo link, the email line (as before) |

More's header, 12 November (Mido: "the profile pic and the text near it are working against
ux"): the photo spilled past the left edge and a loose "Change photo" link pushed the name
aside. Now the photo with a camera badge, as on the child's page, then the name and role;
rows in medium weight with 32 px discs. As Dana: taps 18 → 17, words 50 → 47, 1.7 → 1.6
screens; phone checks: wide and the small photo link gone, the email line as before.

Home, re-measured on 29 October 2026 (pass 3 never did), at 390 × 844 as Dana on a normal
day with one Now notice, before and after the backlogging pass:

| Home | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| Awake | 6 → 6 | 16 → 14 | 62 → 58 | 1 → 1 | none |
| Asleep | 6 → 6 | 12 → 13 | 44 → 53 | 1 → 1 | none |
| Feed timer running | 6 → 6 | 10 → 12 | 46 → 51 | 1 → 1 | none |
| Simple mode | 5 → 5 | 5 → 6 | 33 → 35 | 1 → 1 | none (unchanged; the clock moved) |

After the Huckleberry pass (30 October 2026; the same four states, the log 40 minutes old).
The Today row went (the rows carry how long ago), the tiles became rows, the nap notice went
into the card at the top:

| Home | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| Awake | 6 → 5 | 14 → 14 | 58 → 57 | 1 → 1 | none |
| Asleep | 6 → 5 | 13 → 10 | 53 → 44 | 1 → 1 | none |
| Feed timer running | 6 → 5 | 12 → 9 | 51 → 43 | 1 → 1 | none |
| Simple mode | 5 → 5 | 6 → 5 | 35 → 33 | 1 → 1 | none |

The other screens it touched, on the demo day: the child's page Today 8 → 7 blocks, 25 → 22
numbers, 1.6 → 1.3 screens (a list: the accepted exception); Week 8 → 8 blocks, 23 → 11
numbers, 95 → 69 words (the columns replace the bars and their figures); More and Milk as
before, More one row longer (Chat).

Awake was one number over: the Asleep tile repeated "awake 2 h 6 min" from the big line.
Asleep and a running feed went up a little because they now show the last diaper and sleep
too (the four tiles while she sleeps; "Woke 14:29 · diaper 1 h 38 min ago" during a feed),
and the feed card's own "Feeding, left · 9 min" header went.

Home, 24 November 2026 ("Same screen, calmer": the first of three screens redrawn with the
feel of Huckleberry and Sprouty in mind, the brand and these rules kept). The strip and the
notice had been added since the table above, and the first screen had drifted to 20 numbers.
Measured as an admin on a normal afternoon (four feeds, three naps, one notice with two more
waiting), before → after; a family carer with large text reads the same counts:

| Home, first screen | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| Awake | 6 → 6 | 20 → 14 | 69 → 64 | 0.9 → 0.9 | none |
| Asleep | 6 → 6 | 17 → 11 | 56 → 56 | 0.8 → 0.8 | none |
| Feed timer running | 6 → 6 | 15 → 10 | 55 → 55 | 0.8 → 0.8 | none |
| The day's cards below (awake) | 5 → 5 | 12 → 12 | 63 → 59 | 0.7 → 0.7 | none |

What left the first screen: her age under the name (it is on her own screen), "06:10 woke"
and "of 3–4" from the strip (when she woke moved to the Sleep today card below), "Last sleep
15 min" on the Sleep row (the row now says what its button does), and the "+2" that led to
the child's screen. Below, "Usual at this age" left the Feeds today card (the Feeds section
says it). Nothing was added that is not one of these moved or reworded. The counts move by
one with the clock: "52 min ago" is one number and "1 h 1 min ago" two; both sides of the
table were read with the diaper an hour old.

## What lives where

Three levels, no more.

| Level | Screen | Holds |
|---|---|---|
| **Now** | Home | Her state (the next-nap window while awake, the running time while asleep or feeding); the one thing that matters now; the four log rows. |
| **Today** | The child's page | Today / Week / About her. Today: the totals strip and every entry as a list, "+ Log" at the bottom for anything less common than the four. |
| **Deeper** | Feeding, More | Feeding: Milk (the fridge and freezer as two cards that open to their bottles) and, once she eats, Meals a day at a time. More: one grouped list: Family (calendar, chat, members and who's here, notes, audit log), The helper (ask, what it remembers: suggestions to keep or drop first, then one line to teach it, then the list; what it can do), You (For you: her own few things, ticked for today; then settings). Health and growth live under About her on the child's page. |

The bottom bar has Home, the child, a round **＋** in the middle, Feeding and More (Huckleberry's
centre button). The first tab's icon is the logo's bear (9 December; it took the house
icon's place, so the brand is on every screen and none grew; BRAND.md, "Where it shows"). ＋ opens the child's log sheet (every kind of entry, *From earlier*) from any
screen: in place on Home and the child's page, so it never moves the person; from anywhere else
on the child's page, and closing the sheet goes back (13 November, `lib/log-bus.ts`). Its rows
use Home's line icons and names. Chat lives in More. Calendar is first in More and is the round button beside Emergency on Home. Simple mode has no Feeding. Home does not repeat the
bottom bar as a grid of tiles.

### Home

1. **Header**: the child's initial, name and who has her; on the right, the round
   *Calendar* button and the round *Emergency* button (phone, red), Emergency last. The
   microphone moved down into *Tell me* (item 5). Her age left Home on 24 November: it is on
   her own screen.
2. **Her state**, one card in big type. Awake: the **next-nap window** (Huckleberry's
   SweetSpot): "Next nap" or "Bedtime", how long she has been awake, the window as
   "11:20 – 11:50" (the forecast ± 15 minutes, on five-minute marks), a bar filling towards
   it, and one line: "In 25 min. Start winding down.", "Now.", or "Past the window by 20 min".
   "Start winding down" is said only in the last half hour before the window (6 December,
   `WIND_DOWN_MIN`): an hour ahead it read as an order given too soon, so the line is plain
   "In 56 min." until then.
   Over an hour past it a nap was most likely not logged, so the card says when she last
   woke instead. Asleep: "Asleep 42 min, since 13:10". Feeding: "Feeding 9 min, since
   14:16". A running timer has a dot beside its word and, at the foot of the card, "All
   sleep ›" or "All feeds ›": the whole card opens that section, and now says so. With no
   sleep in 12 hours, plain "Awake for", or nothing (rule 6).
   From 12 months the window follows the child's own week (`napPattern` in
   `lib/child-insights.ts`, 17 November): one nap a day gives one window, then **Bedtime**
   once today's naps are done, whatever the hour. A child who has stopped napping gets no
   window at all, only "Awake for 5 h 20 min, since 07:00", held for 16 hours instead of 12
   (a child with no nap is up 12 to 13 hours); never "Past the window". More than an hour past
   a bedtime window it is the plain "Awake for", never "if she napped since".
3. **Today strip**: up to three counts in one white bar, one number over one word (3 naps ›
   · 4 feeds › · 3 diapers). "naps ›" opens the Sleep section and "feeds ›" the Feeds section:
   they are links and are drawn as links (cocoa, with the arrow); diapers is plain. Until 24
   November the bar scrolled to the day's cards and the way to the two sections was below the
   first screen. The last of each is on the rows, so the strip gives the day's totals instead.
   When she woke is on the Sleep today card below; what is usual at her age ("of 3–4") is on
   the Sleep section. From 12 months it holds only what the family logs (17 November,
   `stripCells` in `lib/logged.ts`): feeds and diapers only when that kind was logged in the
   last 7 days (today and the 6 days before); naps while a nap is expected or one was had
   today. `stripCells` still counts "woke" towards its rule (fewer than two cells, no strip);
   the strip draws the others, three at most.
   Once a parent has saved the child's day (`dayPlan().cells` in `lib/day.ts`), an answer turns
   a kind on and its count still needs that kind logged in the last 7 days, so saving the
   suggested day never brings a zero back. Milk as a drink has no count; meals or the potty
   may take a place (plain, not links); and the naps are held against the family's own answer
   ("1 of 2" over "naps ›"): what a family said itself stays, what is only usual at an age
   went to the Sleep section.
4. **Now**: one notice on one slim line (48 px, words cut with … rather than wrapping), the top
   of the order in rule 3, or nothing. Beside it, **More** opens every notice that applies in a
   sheet over Home (`NowMore`, 24 November; "+2" was a link to the child's screen, which did
   not show the two things it counted); never a link on a line of its own.
   The guide's most pressing tip is a candidate: a red one right after an overdue vaccine, a
   yellow one after "feed due". The nap is no longer a notice: the card says it. "Feed due
   now" and the feed-gap tip ("Last feed 4 h ago") say one fact: whichever leads is shown and
   counted, and the other is neither, so **More** never lists it twice (6 December).
   From 12 months there is no "feed due" and no guide tip (the guide is silent: no usual
   number of feeds or diapers to hold the day against). A toddler's slot keeps rule 3's order
   without them: an overdue vaccine first, then the plan or the handover, entries to check and
   a vaccine that is due; the thaw reminder and "Fridge is low" only where milk is kept. A dose
   from before the home began (the vaccine book's grey "not recorded") is never a notice.
   Two candidates come from "Cheers and shared nights" (below), both for a parent only: the
   other parent's night ("Sara was up twice in the night", lilac, a moon), from the night's end
   until noon, after entries to check and ahead of whatever can wait all day; and her own
   question ("Tell Omar how your nights go?"), asked until answered, last but the pumping nudge.
   The day's line ("Lana is one. Look at her day", or "Set up Noor's day" for a family that
   joined later; `dayOffer` in `lib/day.ts`) is one more candidate, for a parent only, plain
   with no tint. For its first 7 days it sits after entries to check and before a vaccine that
   is due: the 12-month visit is due the same weeks, and behind it the line would never be
   seen. From day 8 it sits behind the due vaccine, so a vaccine never waits behind a settings
   line for more than a week; after 30 days it is gone for that age. An overdue vaccine is
   always ahead of it. Saving the day, or "Keep it as it is", clears it for both parents.
   The new-food watch (below, behind `FOOD_WATCH`) adds three candidates in rule 3's order: a
   sign seen in a watch ("Rash seen after zucchini", amber) right after the overdue vaccine;
   a watch running ("Zucchini: check her" when a check is open, else "Zucchini · watching")
   before a vaccine that is due; and, for a parent, a watch ready to mark, last but the
   pumping nudge. Home's line is shorter than Meals' row (48 px, one line), so whether a check
   is due is carried by colour, the amber dot (rule 7: *needs a look*), not by more words.
5. **Log**, one white card at the thumb (Mido, 9 November: the helper is becoming the main
   way to log). On top, four **rows** (Feed, Sleep, Diaper, and a fourth that grows with
   the child: Meal once she eats, from 24 weeks; before that Pump while the parent who pumps
   still does (a pump in the last two weeks), else Medicine; `lib/stage.ts` decides). Each
   row: the tinted icon, the name, one line under it ("40 min ago · 90 ml"), and the round
   button on the right; a running timer tints its row and puts a dot before its line. A
   running feed's line is "Feeding, left": the card above has the running time (6 December;
   it read "Feeding, left · 12 min", the third place the feed was said). The
   button's look says what a tap does (24 November: one solid ▶ used to start sleep at once
   and open a sheet for a feed): **solid cocoa ▶** starts the Sleep timer at once, the **dark
   ■** stops a running timer at once, a **soft ＋** opens the row's sheet (Feed, Diaper, the
   fourth row). The Sleep row's line says so in words, "Asleep? Tap to start" and "Awake? Tap
   to stop"; someone who may not log reads "Last sleep 15 min" or "since 13:10" there
   instead. Tapping the row opens its sheet. Rows, not a grid of four tiles: the tiles (9 to
   12 November) cut every line to "2 h 41 min ago · 13…" and read as clutter (Mido, 12
   November: "too messy and text heavy"). Under the rows, a hairline, then **Tell me**: a box and a
   microphone. Typing or saying "120 ml bottle", "wet diaper", "fell asleep 10 min ago" or
   "woke up" saves it at once on the phone, with Undo (`lib/assistant/quick-log.ts`, no model
   call, works offline); "changed a diaper" asks Wet / Dirty / Both as buttons; anything else
   goes to the helper. It all opens in a sheet over Home, never a new screen; *Open the full
   chat* goes to Ask. At night while she sleeps, *Up for the day* is in the sleep sheet.
   **From 12 months Home never rearranges itself**: the alarms stop by age (17 November), but
   the rows stay as above until a parent saves the child's day. Then (`homeRows` in
   `lib/day.ts`, 23 November) the four are Meal, Sleep, Diaper and Milk: the Feed row is named
   "Milk" where milk is a drink with meals, and stays "Feed" where the family keeps the clock.
   A row the family does not use (diapers or milk "Not logged") gives its slot to Medicine,
   then Note (only where the Note type is on), as rows that open their screens. A row is
   swapped, never added: four rows, or three in a home that logs neither and has no Note.
6. **Below the log card** (`#today`, Mido, 7 November: Home and the dashboard are one): Sleep
   today (the bar from midnight and one short line, "up at 06:10", which left the strip on 24
   November), Feeds today (when the next is due and what went in; what is usual at her age is
   on the Feeds section), Food today once she eats, and pumping for the member who breastfeeds
   and admins while it goes on.
   **Each fact keeps one place** (Mido's pick, 6 December, "Say it once"): while the state
   card speaks of sleep (asleep, the window, awake since), Sleep today has no headline: the
   card says the same time ("Nap since 13:26" under "Asleep 12 min, since 13:26"); while a
   feed runs, or the card has nothing to say, the headline stays. The phone keeps the two in
   step: a feed started with no signal turns the card and brings the headline back at once
   (`lib/home-card.ts`). Its line no longer counts the naps ("3 naps": the strip does). Feeds
   today is drawn only while it says what nothing above does: "Next feed about 16:20", or a
   day with no clock ("180 ml in 1 bottle", "None today": a toddler's, or a baby's whose Feed
   reminder is switched off); while a feed runs or is due, or none was ever logged, it leaves (the state card,
   the due line, the Feed row and the strip say it), and stays whole on Feeds. Food today is
   the short form: the count and a reaction ("1 meal", "Rash after egg, Friday"); what is
   usual, the week's new foods and its allergens are on Meals, whose card keeps them. This
   bends two earlier calls on purpose: Home's half of "Home and the dashboard are one" loses
   Feeds today while a feed is due or running, and Home's Food card is no longer Meals' card
   without its title.
   From 12 months Feeds today shows only when a milk feed was logged in the last 7 days
   (`feedCard` in `lib/logged.ts`), and says no time and no usual number: "Feeding now"; fed
   today, the day's sum ("180 ml in 1 bottle", "2 breastfeeds") over "Last at 18:40."; none
   today, "None today" over "Last: yesterday 18:40.". Never "yet", "due" or "usual". Food
   today is the count alone ("4 meals"): a snack logged as a meal is not a fourth of three.

**Timer sheets.** Feed: *When*, then Breast / Bottle as a segmented control (it opens on the
method of the last feed). Breast: Left and Right as two big buttons, the running side marked,
and Done. Bottle: which milk and the amounts as chips, the usual one marked. Sleep: a big
round *Asleep now* (or *Woke up now*, *Back to sleep*) button, then "or it already happened"
with the clock times already open; picking one asks *Still asleep* or when she woke, as
clock times ("13:45 · 45 min"). A feed timer runs an hour at most and a sleep a day: past that it was
left on, so it stops by itself at the usual length (a feed 20 min, a sleep 12 h), says so in
its note, and *To check* shows it. Home never shows a timer past its limit as running.

**Edit an entry** (the child's page): tapping an entry opens a sheet, not a page: when it
started (typed, on the entry's day; *Yesterday* moves it back), when it ended as clock-time
chips or typed (an end before the start is the next day's), its choices and amounts
as chips, Save, and *Delete this sleep* (a second tap confirms). *All details ›* opens the
full form for a note or a photo.

**Fix it from Home** (Mido, 7 November: a bottle logged twice, a sleep ended at the wrong
time). Every tap that logs something says so with **Undo** beside it for half a minute; Undo
deletes what that tap logged, once the server has it (a tap kept on the phone with no signal
has none: it is fixed from Recent once it lands). The Feed
and Sleep sheets end with **Recent feeds / Recent sleeps**: the last four, each one tap from
the same edit sheet, so a wrong time or a double is fixed without leaving Home. The checks'
buttons say what they do ("Delete this one", "Both were real"), and after a decision the card
says how to change it later.

### Logging what already happened

Dana's second ask. The yardstick is Huckleberry's "Set time" and BabyLog's two or three taps:

- **When** is one line on every log sheet: "When: now · earlier?". Earlier opens clock times
  on a ten-minute grid for the last two hours (13:50, 13:40, …) and a box to **type the time**
  (Mido, 7 November): "2130", "21:30", "930", "9pm", read back as "= yesterday 21:30". It is
  the most recent such time; *Yesterday* moves it a day back; a time after now is refused in
  words. Clock times, never only "80 min ago". Picking a chip folds the line. A sleep from
  earlier takes its end the same way: the length chips, or "or woke at" typed.
- **The time carries over for a minute.** After an entry from earlier, the next sheet opened
  within a minute starts on that time (a bottle and a diaper from the same moment). A round
  ▶ or ■ never uses it, so a direct tap is never quietly backdated.
- **No keyboard on Home's sheets.** Every amount is a chip; the last bottle's amount is marked
  as the usual one (and added as a chip if it is not one).
- **A sleep from earlier** is the Sleep row → a time → "Still asleep" or when she woke (20 min to 2 h after).
  One landing on a sleep already logged says so in the sheet ("On top of a sleep from 13:00
  to 13:45") with *Change it* and *Log anyway*, never a silent stack.
- **Anything else from earlier** (a breastfeed with its length, a pump, a past day) is the
  ＋ → *From earlier*. It stays off Home: Home's four rows already take
  their own entries from earlier, and another row would break Home's one screen.
- Measured (`scripts/backlog-scenario.mjs`): at 14:00, a 90 ml bottle at 12:40 is 4 taps from
  Home (Feed ▶, When, 12:40, 90 ml) and a 13:00–13:45 nap is 3 (the Sleep row, 13:00, 13:45).
- **A tap answers at once** (rule 9), measured by the same script with the server 600 ms
  away (`SCENARIO_LAG=600`: a phone in Dubai and a cold server): from tapping *Asleep now*
  to the Sleep row offering *Woke up* was 1.86 s and is 61 ms; *Woke up* back to *Asleep
  now* was 1.83 s and is 43 ms. The rows are never locked while a request is out, so a
  correcting tap right after a wrong one works. Home's four states measured the same
  before and after (31 October 2026).

Off Home: the "Say it / Emergency / Vaccines" chips (the first two move into the header, a
vaccine that is due becomes a Now item); the right-now carousel; the milk card (a Now item
only when the fridge will not cover today); the guide's warnings (one Now item at most, the
rest on the child's page); Pumping (Milk); Day so far (the Today row); the eight shortcut
tiles (the bottom bar and More); the helper's arrived/left buttons (Who's home); the Today
row (the log rows say how long ago); the nap notice (the card at the top).

### The child's page

The photo, name and age (tap the photo to change it), then a segmented control: Today /
Week / About her.

- **Today**: the pager Feeds and Sleep use ("Today" over "Wed 25 Nov", two arrows, a swipe).
  It says "Today" under the Today tab: the tab is the tab's name and stays lit on any day, the
  pager says which day, and a weekday there means a day past. Here the pager has no first
  day: the arrow back always works, as the old one did. Then the totals strip, *To check* as a yellow fold
  when it has something (the one bar on the tab that asks for action, so it keeps its
  colour), then what there is to read as rows of one white list (the guide; the coach plan
  while one runs; *Suggested*), the day's entries as a timeline list (time,
  icon, what and how long, who; a tap opens its edit sheet), and **Add to this day** as the
  bottom button on a past day (today, the bar's ＋ does it). The log sheet: how she is right
  now (one tap), every kind of entry as a row, and *From earlier* for something missed.
  With a saved day the totals are the day's (`dayPlan().tiles`): up to four of sleep,
  breastfeeds and bottles (on a clock) or one milk tile (a drink: the day's ml, else how many),
  diapers and meals, each only when logged in the last 7 days; the log sheet leaves out Pump
  where no milk is stored, and *From earlier* leaves out what the family does not log.
- **Week**: the last seven days as **24-hour columns** (Huckleberry's schedule view):
  midnight at the top, sleep as lilac blocks, feeds as ticks, a line for now, today outlined.
  The title is the answer ("Longest sleep 6 h 40 min, up from 5 h") and sits in the chart's
  card. A whole day's column is
  the tap target and opens that day (feed ticks and short naps are far under 44 px, so they
  are not taps of their own). Mood, when it was tapped, is a card under the columns. Then one
  white list whose rows open in place: against her age (a day's average over the days
  logged, each kind over the days it was logged: `dayAverages` in `lib/norms.ts`), coming up,
  sleep rhythm, day by day, the helper. From 12 months a kind
  shows in "against her age" and "day by day" only when it was logged that week, and with
  nothing to list the fold is not drawn. "Coming up" lists no feed, diaper, nap or wake (milk
  has no clock), so from 12 months it is not drawn, unless the family keeps the feed clock:
  then it holds the feeds only.
- **About her**: three groups of rows: Health (doctor,
  when to call, vaccines, medicine, emergency, for the doctor), Growing (what this age brings,
  a row that opens where it stands; growth and trends,
  firsts, week by week, play, story), Care (handover, ask about her). The name, the birth date
  and girl or boy are changed on Doctor, in the health card's edit form, by an admin; a new
  birth date asks once before saving, since everything that goes by age changes with it.
  For a parent of a child of 12 months or more, Care begins with "{Name}'s day", with the
  plain pill "look" while Home offers it.

**The coach plan** (27 November). A plan the helper offers and the family starts with one tap
(a few days, one small step a day) is a row of the Today tab's white list, after the guide:
"Coach plan" with "day 3 of 7" as its hint, "day 3 of 7 · done" once today is marked. Opened,
it holds the goal, today's step, *Done today*, *Ask the coach* and *Stop*. It is closed like
the rows around it (open by default it added 48 words and 0.4 of a screen to a tab already at
its budget). It is shown on today only, and nowhere else: until 27 November it sat in
Week's closed "Coming up" row and the helper said "Today's step is on Home", where no plan had
shown since October, so a plan Mido started could not be found. The helper now says "Today's
step is on Lana's page" and links there. A row, not a card: the Today tab is at its block
budget, and the plan left Week for it. On Week the plan card had sat inside the list's card,
which failed the "card in card" check whenever a plan ran.


"Quieter lists", 25 November 2026 (Mido's pick of three options; "To check" kept yellow at
his word). Every tab was over on blocks: a stack of tinted bars is a block each. What opens
in place is now a row of one white list (`Fold flat`): the row keeps its tinted disc, its
words, its hint and what it opens, and loses the bar. Red is the one colour that still
crosses a row (the guide when it says to call the doctor, which also opens by itself). As
an admin at 390 px, before → after; a family carer in large text reads the same counts and
2.2, 1.5 and 1.4 screens:

| The child's page | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| Today | 9 → 8 | 41 | 149 → 150 | 2.0 | none |
| Week | 10 → 4 | 10 | 65 | 1.5 → 1.4 | none |
| About her | 9 → 8 | 1 | 39 | 1.4 → 1.3 | none |

Today stays over on numbers (a list of entries, the accepted exception), and it sits at the
word budget: each entry of the day is a row of about five words, so the count read in the
afternoon (150, with 11 entries) is passed by the evening. What left: the old
arrow-and-date pager, the five fold bars on Week, the yellow or lilac bar of the guide and the
blue one of Suggested, and "What this age brings" as a block of its own.

### The child's day (`/baby/day`)

What a parent says about a child of 12 months or more that age and the log cannot
(`docs/AGES.md`, step 2). One screen, built as the log form is: the title alone ("Lana's
day"), one white card with a row per question, Save as the bottom button. No helper button.

- **Milk**: A drink · On a clock · Not logged. **Naps a day**: Two · One · None.
  **Diapers**: Diapers · Not logged. **Bedtime** and **Morning** as two time boxes.
  **Stored milk**: Yes · No; with bottles in stock it is not asked, and the row says
  "Stored milk: 4 bottles in Milk." and opens Milk.
- Under a chosen answer, one muted line only where the answer changes a screen ("Milk is
  logged. Nothing is due.", "No milk row on Home.", "No nap window and no nap reminder.",
  "Feeding shows meals only. No Pump in the + menu.", "Sleep between these is the night, on
  past days too.").
- The answers come filled in (`suggestDay`): a saved day as it is; else from the last week
  where three or more of its days have entries; else by age. Milk is never pre-set to "On a
  clock", and bedtime is never guessed from the log (a guessed time saved unseen would
  re-split past days). One line under the title only when the answers are a suggestion.
- Beside Save, a plain word: "Later" once after sign-up, "Keep it as it is" from Home's line.
  A refusal shows the database's own words in the card.
- A parent's screen: anyone else, and a baby's family, are sent to About her, and the
  database refuses them too (`subject_day_save`). Budget: 5 blocks, 4 numbers, 100 words, 1.5
  screens (`scripts/ui-audit.mjs` holds it; measured 3 blocks, 1 number, 47 to 59 words, 1.1).

### The vaccine book (`/baby/vaccines`)

One card per visit. A visit takes the first state that fits: every dose given, *given*; any
dose overdue, *overdue* (red); any due, *due*; the rest from before the family joined, with
or without some recorded, *earlier*; then *unknown* and *upcoming*. A dose whose window closed
before the child's row was made (migration 6500, 17 November) is earlier: never due, never
overdue, never a Now notice, a push or a line in the helper's due list. Earlier visits sit last,
in one closed fold, "From before {Name} was on elnunu", hint "3 visits", with one line inside:
"Not recorded here. Tap Given for any {Name} had." Each card has the plain pill "not recorded"
and no sentence; its all-given button is a plain button, and the date box starts empty, never
on the scheduled date. Earlier visits are never "now", and the next upcoming visit ignores
them. The doctor's printout says "not recorded" for such a dose, never "due {date}". Grey
here means nothing to do now (rule 7).

### The vaccine card (`/baby/vaccines/card`, December)

Mido, 9 December: "take photos of the vaccine card and save the data in the app". A parent or
a family carer (whoever can undo a dose) photographs one page of one child's card; one model
call reads it; the photo is not kept; the person checks the reading and saves only what they
tick, as ordinary doses in the book. Behind `VACCINE_CARD` on the server: unset, Mido's home
only (the platform home, `me.platform`); `all`, every home; `off`, none
(`lib/vaccines/card-switch.ts`). Where it is off, the book is exactly as before: no button and
no extra call.

- **The book** gains one plain button in the header's action place, "Read the card", or
  "Finish checking the card" while a reading waits to be checked (one more call on this one
  screen, `vaccine_card_reads_open`, and only where the switch is on). Nothing else on the book
  changes, the footer ("The clinic's card wins.") included.
- **The photo**: "Take a photo of one page. Flat, in good light, the whole page." The bottom
  button is "Take photo"; plain "Choose a photo" sits in the card. Nothing is sent until "Read
  this page" (plain "Retake" in the card). One grey line says what it costs: "Reading a
  page uses 1 of today's helper turns. The photo is sent to be read and is not kept." Offline:
  "No connection. The photo is still here." and the button says "Try again".
- **More than one child and none in the link**: "Whose card is this?" and one button per child,
  none chosen. The reading is bound to that child; saving takes the child from the reading.
- **The check, one visit a step** ("4 months · 1 of 2"), in one card: the phone's copy of the
  photo as a strip at the top (a tap enlarges it; gone on reload), then one row per dose: the
  book's name and dose, under it small "Card: Hexyon · 12/03/26" (the card's own words, drawn
  as plain text), a "Given" date box and "Change" (which vaccine, where, batch). Nothing is
  ticked at the start and there is no tick-all. An amber "check the date" pill, with at most
  one reason ("day and month could be swapped", "hard to read"), can be ticked only once its
  date box was opened; an empty box ("Not a date the app can use. Type it in.") only once a
  date is typed; "Which dose?" only once one is picked. A dose already in the book is grey:
  "Already in the book", or "In the book: 6 Aug 2026. Card: 9 Aug 2026." and "To use the card's
  date, undo it in the book first." The bottom button is "Save ticked" ("Next" when nothing in
  the visit can be ticked); plain "Skip this visit" ends the card. Lines not among the book's
  are the last step, "Not in the book's list": "These are kept with this reading. They were
  not saved as doses." Done: "Saved 7 doses to Lana's book. 2 lines are not in the book's
  list." and "Open the book".
- **A line decided from the card stays decided.** A dose saved from it and then undone in the
  book shows grey, "Saved from this card, then undone in the book." and "Add it in the book by
  hand."; the database refuses it too (`vaccine_card_confirm`). A line left open because the
  book had another date can be saved once that date is undone.
- **The wrong child**: when the card's printed birth date differs, an amber notice comes first,
  "The card says born 3 May 2025. Lana: 5 Jun 2026. Is this Lana's card?", with "Wrong child, go
  back" (the reading is put away) and "Yes, it is Lana's". Nothing saves until it is answered.
  The card's birth date is never stored; the question is remembered on that phone only.
- **Not allowed** (a sitter or the home carer with a direct link): "Only parents and family
  carers can read a card into the book." and "Back to the book".
- **No health text.** Every sentence is about the reading, never about timing or what a vaccine
  does (`docs/HEALTH_CLAIMS.md`, "The vaccine card").

Measured 9 December in screenshot mode, Lana's demo home, as Mido, 390 px (and 320 px):

| Screen | Blocks | Numbers | Words | Screens tall | Phone checks |
|---|---|---|---|---|---|
| `/baby/vaccines`, switch off (as on main) | 6 | 20 | 90 | 1.4 | none failing |
| `/baby/vaccines`, switch on, a reading open | 6 | 20 | 94 | 1.4 (1.6) | none failing |
| The photo step | 3 | 1 | 41 | 1 | none failing |
| The check, a 2-months visit all in the book | 3 | 20 | 70 | 1 | none failing |
| The check, a 4-months visit of three doses | 3 | 13 | 74 | 1.1 (1.4) | none failing |

The book was already over on numbers (a list of visits, the accepted exception); the button adds
four words and no number. **The check is over on numbers, and that is argued:** every number on
it is a date the card says, beside the date the app read, and reading the two side by side is
the guard against a misread; a four-dose visit reads about 24. If the exception is refused, the
fallback is one dose a step ("Dose 3 of 9"): the same taps, fewer numbers. The family carer reads
the same; the home carer and an account in no home are refused, as on main.

Handover is its own screen (`/baby/handover`); old links to the Patterns, Handover and Ask
tabs go to Week, that screen and Ask.

### Feeding (`/baby/milk`, `/baby/meals`)

Mido, 30 November: "change milk to feeding and add meals there plus the milk as is inside".
He had started Lana's first foods and her meals had no place of their own: a row on Home, a
card below it, rows in the day's list. The fourth tab is now **Feeding**: two screens that
are one place, as Feeds and Sleep are.

- **Milk | Meals**, a segmented control of two links under the title (`FeedingSwitch`). It is
  drawn only where both halves have a place: Milk where milk is stored (`milkTab`), Meals once
  the child eats (`eatsNow` in `lib/food-day.ts`: the home has the Meal type, and she is of
  the age to eat or a meal was already logged). A baby who does not eat yet has the Milk
  screen as it always was, with no switch. A child whose day says no milk is stored has Meals
  alone: the tab opens on it, and the Milk screen, still there for a bag left in the stash,
  draws no switch either.
- **Milk** is the screen below, unchanged. Each half keeps its own title ("Milk", "Meals"),
  as Feeds and Sleep do; the tab's word is the place, the title is the half.
- **Meals** has the Feeds section's frame, top to bottom: the switch; on today, what is
  planned (the next bullet); the day pager (today and the six days before, a swipe);
  today's card (how many meals, with what is usual at her age under 12 months; the week's new
  foods; "Allergens this week: egg", since seven days are all the card reads; the last
  reaction, "Rash after egg, Monday", or "today"), which is Home's Food card without its
  title, since the pager says "Today"; that day's meals, each led by its food ("Avocado" over
  "A few spoons · first time · Dana"; with no food the meal word, else "Meal"), a reaction as
  an amber pill on the right, where it is never cut, and a tap opens one to fix or delete;
  and last **the doors**, one white list: "{Name}'s foods" and "This week's plan", with how
  much of the week is planned as its hint ("4 of 7 days"); on today, under the doors, the bar
  that logs, held above the tab bar (the next bullet). The doors took the place of **The
  week** fold (3 December): the pager already gives each day, and what was eaten is on her
  foods, for good. The food-first row is Meals' alone (`mealFirst` on `EntryList`): the
  child's Today tab draws its day with the same list and keeps "Meal" over the detail. A day
  before today is for reading and fixing: no plan, no bar, and no card (the card's lists are the
  week's as it stands now, not that day's), only its meals, or "None logged that day."
- **The planned meal** (Mido, 1 December: "refine and polish the meal section ... and feature
  to plan"; its buttons went to the bar on 6 December with Feeds' and Sleep's, "Meals:
  follows"). At the top, the small label "Planned today" over the first meal planned for
  today that is not logged yet, in plain words ("Carrot"; from 12 months "Dinner · Pasta and
  meatballs"), one block to the audit (marked `data-block`); held above the tab bar, the last
  thing on the page, two buttons, **Log it** and **Something else**. The bar is the last thing
  whatever is planned, so "Carrot saved." and its Undo stay put when the words at the top
  change under them. The food is words, not a row that opens: two buttons at most (rule 8),
  and the plan is one door down. Log it saves in one tap only a food already logged under this
  name with no reaction on record, written as it was last logged: not a first time, no reaction, no
  amount (`prefill` in `lib/food/plan.ts`). Anything else opens Home's meal sheet with the
  food filled in, and the person saves what they see: nothing is saved that nobody saw. A
  food with a reaction on record wears the amber pill "Rash on record" beside its name, for
  good: a later meal with no reaction does not bring the one tap back. Something else opens
  the sheet empty. With nothing planned, or all of it logged, the words leave and the bar is
  the one button it was, **Log a meal**; someone who may not add reads the planned words
  alone, with no bar and no pill (her log is read only for someone who may log). The buttons
  are `LanaNow`'s (`section="meal"`, `planned`), so the save, Undo and the no-signal queue
  are Home's own.
  The meal sheet opened on Meals has up to six chips of the week's foods over the box (a
  repeat needs no keyboard, and the box takes focus by itself only when there are none);
  Home's Meal sheet is the same form without them.
  On both, from the second letter typed, up to three foods logged before that match it show
  as chips under the box ("zucc": "Zucchini"), so a food is saved under the name it already
  has. Her foods are read once, on the first letter (`meal_foods`), never when the sheet opens.
  Under "How much", "How it went" (Ate it, Ate some, Refused; migration 7145) is one row of
  three chips, none picked by default; "Any reaction" and "Tummy after" (Tummy fine, Gas,
  Tummy ache, Constipation, Loose stool) share the last row as two menus. The sheet grew by
  that one row (672 to 724 px at 390, 720 to 777 at 320).
- **{Name}'s foods** (`/baby/meals/foods`) is what her log holds, as facts: the word is
  always "logged", never "tried" or "had", and no line says what to do about a food.
  Reactions, only if there are any: each a row ("Rash after egg" over "Mon 30 Nov") that
  opens its meal, and under them the row to Emergency, as About her has it. Allergens, only
  what was logged: the name, an amber pill with the reaction if one followed, and the count
  on the right ("3 times", "once"); **four rows**, the rest behind a closed row, "All 9
  allergens". Foods, newest first: a plain pill "a taste" when that was the last amount, the
  count on the right; **five rows**, then "All 20 foods". **One number a row**, the count; a
  row opens where it stands to its last day ("last Mon 30 Nov"), one open at a time. For a
  parent, an opened food also has "Same as another food…": pick one, and one button ("Call it
  Zucchini", "Call all 3 Zucchini") gives every meal of this food that name
  (`meal_food_merge`; a parent only, nothing else of a meal changes); the last line then adds
  "open it to say which food it is". A food whose newest meal she refused wears the pill
  "refused" in place of "a taste"; opened, the row says how often ("refused twice") and her
  tummy after it ("tummy: gas twice") before the last day. A refusal and a tummy answer are
  facts, never a hold (HEALTH_CLAIMS.md, rules 1 and 2). The doctor's printout has a "Meals"
  part: only the meals in the range she refused or that have a reaction or a tummy answer, one
  line each ("Tue 8 Dec 07:40 · Banana · refused"). The
  last line, muted, says what a log cannot know: "From what was logged. A food typed another
  way counts as another." (past the newest 1,000 meals it starts "From the last 1,000
  meals."). Nothing logged: "No meals logged yet." and, for someone who may add, a plain
  button to Meals.
- **This week's plan** (`/baby/meals/plan`) is seven days, today first: today in its own card in
  the food tint (its food a size up), then the six to come in one white list (Mido, 9 December:
  "a better way to present the meal plan"). Over them one muted line says how much is planned
  ("4 of 7 days planned", or "Nothing planned yet.") beside seven small bars, today's ringed. An
  empty row reads "＋ Add a meal" in the accent for a parent, the row being the button that
  does it, and "Nothing planned" for anyone else. The plan is set by a parent, by hand, from a food she has logged or one typed. Rows a day follow her
  age (one to start, two from 7 months, three from 10, and from 12 months Breakfast, Lunch
  and Dinner; `planRows`): with one, the row leads with the day; with more, the day is a
  small label over its rows, as Calendar's are.
  A row wears one pill at most: grey "logged" (read from that day's meals each time, never
  stored), amber "Rash on record", or "New", which says *not logged under this name* and no
  more: a food typed another way is new to the log, not to her. **Today's meal that waits is
  drawn as Home's log row**: the bowl's disc, the food with "Today" (or the meal word) under
  it, and one round ＋ that logs it by Log it's own rules, for anyone who may add: solid
  where one tap saves, soft where it opens the sheet. It is the one row here that carries a
  button, as a log row may. The row itself opens the day's sheet, for a parent only: up to
  eight chips of the foods she has logged (never one with a reaction on record, since a tap
  on a chip saves and closes), a box to type one, "Add another meal" (three a day under 12
  months, four after) and the word "Clear". The row changes at once; a refusal puts it back
  and says why in the database's words. A save sends the whole day, built from the day as the
  screen shows it, so it reads the plan again first (the child's row, one light select from
  the phone): if the other parent changed that day since the page drew it, nothing is sent,
  the row shows her meals at once and the screen says "That day changed. Pick again."; if the
  reading fails or has not answered in 10 seconds, nothing is sent and it says "Could not save
  the plan. Try again." (6 December.) The save then says what it read, and the database
  compares that with the day as stored, the row locked (`subject_meal_plan_save`, migration
  7095): a save of hers that lands between the reading and the save is refused the same way,
  in the same words, and the row shows her meals. Anyone else reads the same rows and "A parent sets
  the plan." (`subject_meal_plan_save` refuses them too); a carer who may add logs from
  today's ＋, and someone who may only view has no button at all. The plan is kept on the
  child's row and comes with `home_summary`: no call of its own.
- **The food guide and the ideas** (4 December; Mido, 1 December: "... a personalized
  nutrition guide and feature to plan including preparation and recipes"). **Off unless the
  server says so.** Every line of it is health text that no paediatrician has read yet
  (`docs/HEALTH_CLAIMS.md` lists each one with its source), so it sits behind one switch,
  `MEAL_IDEAS` on the server: unset shows it to nobody, `parents` to a home's parents, `all` to
  everyone who sees the plan (`seesIdeas` in `lib/food/guide.ts`). It runs from 24 weeks to 12
  months and not after: a toddler's food needs its own reading. With the switch off nothing in
  this bullet exists and the plan is the screen above. It is still switched off (7 December):
  the register goes to a paediatrician first, with its rules in plain sentences, its questions
  for the reader, and each row beside the pages that were opened.
  - **The plan, for a parent.** Under the week: one plain button, **Fill the week**, only
    while a row is empty; then the doors, one white list as on Meals: "Food guide" (its hint is
    her age, "Around 6 months") and "To buy this week" ("5 things"); and, while the switch says
    `parents`, one muted line: "Only parents see a meal planned from an idea, for now." The
    day's sheet gains a second group of chips, **Ideas**: four plain ones that are not in her
    log, then at most two that hold a first allergen (egg, then peanut), and none of those
    while a reaction or an allergy is on record. A first allergen is offered only on a day
    three days or more from every other first taste, logged or planned (`gapDays`); on a day
    too close its chip is not there. While such a chip is on offer the page is read again as
    the sheet opens (her log may hold a first taste from another phone): the chips are drawn
    at once, in their places, and that chip cannot be tapped until the reading lands; a chip the
    new reading no longer offers stays in place, dimmed, so nothing arrives or moves under a
    finger. A tap plans it and closes, as a food chip
    does. Under Save, the link "All ideas"; on a day planned from an idea, "How to make it".
    Her own foods' chips leave out a food a reaction on record points at, a food with an
    allergen while a reaction cannot be placed, and a food the "Not yet" list rules out under
    12 months (honey, whole nuts, milk as a drink: `notYet` in `lib/food/names.ts`), and Log
    it opens the sheet for each; and, under 12 months too, a food whose name may hold an
    allergen that is not in her log, a first taste the three days could not hold (`noChip`; it
    can still be typed; from 12 months, where the guide and its three days end, that chip is
    back: a toddler's "Toast" always saved with "None").
    A meal planned before a
    reaction that now rules it out wears the amber "Rash on record" where "New" stood (the
    reaction's own word, for everyone who sees the row), is never one tap, and is left off the
    list to buy. The mark is a fact of her log, so it reads a name narrowly (`ruledOut`): that
    very food, however it is written ("PB"); a whole word shared with the reaction's food, give
    or take its ending ("Carrots", "Apple sauce"); an allergen the meal carries or names; its
    idea. The hold reads a name wide (`pointsAt`): "Pear" after a rash on "Peanut butter" has
    no chip and no one tap, wears no mark and stays on the list. An idea is held whenever its
    own row would wear the mark or its name is near the reaction's food (`held`): "Sweet potato
    mash" after a rash on "Mashed potato" is not a chip, not listed in the guide, has no "Plan
    it" and is not filled. A meal that is only held (a first taste while a reaction is on
    record, or any meal with an allergen while one cannot be placed) keeps its row and its
    place on the list: only its one tap goes.
  - **Fill the week** opens a sheet: a meal for each empty row (the day, the food, a "New"
    pill where it is not in her log), the line "Only the empty rows are filled. Change any of
    them after.", and one button, **Use these**. The week is read again first ("Reading the
    week."), since the other parent may have planned a day meanwhile and whole days are sent;
    and **Use these** reads it again before it saves: if any of the seven days changed since
    (the meals were chosen around the days on either side), nothing is saved and the screen
    says "The week changed. Look again." The save says the week it read, and the database
    refuses it the same way when a day changed in the moment between (migration 7095).
    Nothing is saved before the tap on Use these: nothing is saved that nobody saw. The rules
    are few and are the app's own (`fillWeek`; rows P19 and P23 of the register): one new food
    a day at most and not two days running, counting what a parent planned by hand on either
    side; a new allergen only as the day's first meal, three days from any other, once three
    foods are in her log, with a food she already eats, and never while a reaction or an
    allergy is on record; an allergen that is in with no reaction once a week; the rest are
    foods she has logged, spread so that none comes twice a day, and never one whose name is
    near a food a reaction is on record after ("Scrambled egg" after a rash logged with
    "Eggs"). A reaction points at more than the allergen its meal was logged with: at what
    the same food was logged with on another day, and at what the food's name tells (a rash
    after "Omelette fingers" logged with "None" points at egg); what it points at is held,
    is not kept in, and is not saved by Log it in one tap. A food's name is read wider, and
    only ever to hold back (7 December; `lib/food/names.ts`, rows P25 to P27): "Labneh",
    "Salmon" or "Hummus" saved with "None" name an allergen, so after a reaction that points
    at it they are held, and before one they count as a first taste for the three days;
    "Egg yolk" or "Oat milk" saved with the allergen do not count it as tried; a reaction
    counts against every meal that had not settled when it was logged (egg at 08:00, a rash
    logged alone at 10:30; a meal settles when its day is over and it is 12 hours old); a
    food the "Not yet" list rules out is never proposed; and a reaction that cannot be placed
    (no food, or a food the app cannot read) holds every allergen. The guide's card states only what
    is on record: an allergen that is only pointed at is in no line. A row nothing fits stays
    empty. Nothing is proposed when her log could not be
    read whole. A refusal is brought into view, wherever the tap was.
  - **Change the week** (Meals PR 3), a quiet button beside Fill the week, in the same block,
    for a parent whose home has the switch on, the helper on and a model set up, and not while
    viewing as someone else. The round helper button leaves this screen while it is there (one
    helper per screen: `body:has([data-own-helper])` in `globals.css`), so nothing is added that
    floats. A tap opens a sheet (its body loads on that first tap, so the plan's JavaScript does
    not grow) with one question, "What should change?": two example chips ("No fish", only while
    a day it may change holds fish, and "No new foods") that put their sentence in the box, a
    box of 120 characters, "Today stays as it is.", and **Ask the helper**. The answer is one
    view, "Changed days": the wish, each changed day as it would be (a "New" pill as on the
    plan) with its "Was" line, one line when not all of the wish could be met, the line "From
    {Name}'s own foods and the meal ideas." with the reader's line (P28), "Nothing is saved
    yet.", then **Use these days** or **Keep mine**. Use these days reads the week again as
    Fill's Use these does ("The week changed. Look again."), saves, and leaves one status line,
    "Week changed.", with **Undo** for 30 seconds. When the helper cannot or may not help, one
    sentence in the sheet says so and the wish stays: "The helper cannot change this plan.
    Change it by hand.", "The helper could not answer this time. Your plan is as it was.",
    "The helper's answer did not fit the plan's rules, so it is not shown. Your plan is as it
    was.", "Nothing to change for that. Your plan is as it was.", "No connection.", "A new day has started. Ask
    again." The helper picks only from a numbered list the server makes and never sees her
    name, her birth date, the card, a reaction or a date; the server checks its answer against
    Fill's own limits (`checkAnswer` in `lib/food/ask.ts`; row P29). One model call a tap,
    inside the helper's daily limit (README, "Spending limit").
  - **Food guide** (`/baby/meals/guide`). The question: what does she eat at this age? Her
    age's card (how many meals, what texture: three to five lines); **Allergens**, read from
    her log (a reaction on record; logged with none; logged too lately to say, until a meal
    with it has settled; not logged yet) and how a new one goes in, or, while a reaction or
    an allergy is on record, one amber line to ask the doctor first (a card that says "None"
    or "None known" names no allergy; while a reaction cannot be placed the line says instead
    that nothing with an allergen is offered (a meal already planned keeps its row, so it does
    not say "planned"), and no allergen is listed as logged with none); **Ideas** for her age, five rows and then "All 14 ideas", each with one pill at
    most (the allergen it holds, else "logged"), an idea that is held not listed at all; a
    closed fold, **Not yet** (honey, whole nuts, salt and the rest); and the source in one
    muted line, which says that no paediatrician has read it yet.
  - **An idea** (`/baby/meals/guide/{id}`): its name, the allergen as an amber pill, "You
    need", "How" (two to four short steps), one line under them (the texture for her age,
    "Serve lukewarm." for a cooked one, and always "Stay with the baby for the whole meal.";
    under it, small and muted in the same block, "Not yet read by a paediatrician."),
    and for a parent one button, **Plan it**, which asks "Which day?" with the plan's seven
    days (a day that holds it says "planned", a full one "full"; for a first taste of an
    allergen a day within three days of another first taste says "too soon", and one muted
    line under the days says why; for a first taste the page is read again as the sheet opens,
    so the days follow her log as it is now, and no day can be tapped until it lands; there,
    if the week read again differs at all from the one
    the page read, nothing is saved and the page is read again, and the save says all seven
    days as it read them, so the database refuses it too if any of them changed in the moment
    between). A tap on a day reads the
    plan again from the phone before it saves (her row, one light select), so the idea goes
    after what that day holds now (the other parent may have planned it since the page
    opened); the day tapped reads "Checking…", then "Saving…". If the day has taken the idea
    or filled up, nothing is saved, the sheet says "That day changed. Pick again." and lists
    the days as just read (the save says the day it read, so the database refuses it too
    when she planned that day in the moment between: migration 7095); if the plan cannot be
    read within 10 seconds, it says "Could not save the plan. Try again." Closing the sheet, or leaving the page, before the reading
    answers saves nothing. An idea with a new allergen
    says how a first time goes above the button. A held idea says "Not offered: a reaction or
    an allergy is on record. Ask the doctor first." and has no button; nor has one that would
    bring a first allergen with another food that is new too ("The other food in it is not in
    the log yet. ..."), nor any idea while her log cannot be read.
  - **To buy this week** (`/baby/meals/plan/buy`): what the seven days need, each thing once,
    with the first day it is needed on the right, and one button, "Copy the list", to send to
    whoever shops. Nothing is ticked and nothing is stored: the list is the plan, read again.
    A meal a reaction on record rules out is left off it.
  - **Anyone the switch leaves out** (a carer while it says `parents`) reads "Nothing planned"
    on a row that was planned from an idea (and the Calendar leaves that meal out, by the same
    rule: `ideaRowsFor`), has no button, no doors and no idea's name, and
    the three addresses take them to Meals. On Meals, **Log it** for an idea not in her log
    opens the sheet with the food and "First time" filled in, never one tap. From her first
    birthday the guide, the ideas and the doors are gone for everyone, and a meal planned from
    an idea before it still reads for those the switch includes, as a plain food.
  - **A rule bent, and named.** Nothing left the plan to make room. It stood at 2 of its 8
    blocks, and it grows (to 5) only for a parent in a home where the switch is on.
    Change the week (10 December) adds no block while Fill the week shows: it shares Fill's.
    On a week Fill has nothing to offer (every row planned, or nothing fits an empty row: the
    usual week to re-arrange) it is a block of its own, one more, still within the 8. The round
    helper button leaves the screen in its place; it was never counted (it floats outside the
    page), so the taps grow by one either way.
- The address `/baby/meals` goes to Milk for a child who does not eat yet, in a home with
  the Meal type switched off, and for a baby under the age to eat whose only meal was deleted.
  Only where Milk has no half either (no milk stored and the Meal type off) Meals is drawn
  all the same, with nothing to log: the tab opens there, and a closed Milk screen would be a
  dead end. The two screens behind the doors go by the same gate, kept once (`mealsGate` in
  `lib/server/meals.ts`); in that last home they go to Meals.
- Messages that send someone to the stash still say "Milk" ("add the bottle on Milk"): it
  is that screen's name, under Feeding.

The tab keeps the milk's drop (the meal's bowl where it opens on Meals); the word is always
Feeding. Three things carry nearly the same word, and each is its own: the **Feeding** tab is
the milk kept and the meals eaten; the **Feeds** section (every breastfeed and bottle, beside
Sleep) stays where it was, reached from Home; and "Feeding" on Home's state card is a feed
running now, which opens Feeds. Meals is reached from the tab; Home's Food today card does
not open it.

As an admin at 390 px, two meals today and three earlier in the week (blocks · numbers ·
words · screens): Meals 7 · 5 · 52 · 1; Milk 6 · 6 · 26 · 1 → 7 · 6 · 28 · 1 (the switch).
Phone checks pass at 390 and 320 px; "Feeding" fits the bar's fifth at 320 px. Meals makes 3
database calls (the speed check holds it to 4).

The plan and her foods, 3 December, on the demo home as it is seeded since (eight meals in six
days, four days planned), as an admin at 390 px with Carrot planned and one meal today: Meals
7 · 5 · 43 · 1 → 7 · 6 · 50 · 1. What left: The week. What came: the doors, and the planned
words inside the button's block. A family carer in large text reads the same counts and 1.1
screens (1.2 at 320 px); the parent of a child of 24 months, Dinner waiting, 7 · 8 · 64 · 1.2.
Her foods 8 · 3 · 41 · 1 (4 · 5 · 39 · 1 for the child of 24 months), and 8 · 10 · 64 · 1.4
with a full log (nine allergens, 20 foods, two reactions: `supabase/tests/meals_full.sql`,
loaded for that audit only). It is a list at its block budget (a label and its list count as
two), and where every row that shows was logged twice or more it would read 13 numbers, one
over: rows that each carry their one count, the accepted exception. The plan 2 · 0 · 22 · 1;
with her age set to 7 months (two rows a day) 2 · 0 · 37 · 1.4, to 10 months (three)
2 · 0 · 51 · 1.8; and 2 · 0 · 79 · 1.9 for the toddler's three rows a day. Phone checks read
zero on all three at 390 and 320 px. Meals makes 3 database calls, and a fourth, her whole
meal log, only while a planned meal waits for someone who may log it; her foods and the plan
make 3. A child past 1,000 meals costs each one more (her reactions, read apart so that an old
one is never lost). The speed check holds Meals and the plan to 4 each (on the demo home: Meals
4, the plan 3 and 863 kB of JavaScript), and `scripts/meal-scenario.mjs` taps the loop through
on a production build.

The food guide and the ideas, 4 December, on the same demo home (Lana at 26 weeks, an egg rash
on record, four days planned), as an admin at 390 px with `MEAL_IDEAS=parents`: the plan
2 · 0 · 22 · 1 → 5 · 2 · 47 · 1 (the button, the doors, the line); at 7 months 5 · 3 · 63 · 1.7,
at 10 months 5 · 3 · 77 · 2.1. The guide 7 · 3 · 125 · 1.5 (7 · 4 · 110 · 1.4 at 7 and at 10
months); an idea 7 · 4 · 55 · 1 (a held one 8 · 2 · 64 · 1; the longest, at 10 months,
7 · 2 · 84 · 1.1); the list to buy 3 · 0 · 16 · 1. Meals is unchanged, 7 · 6 · 50 · 1. A family
carer's plan, with the switch on, 3 · 0 · 27 · 1, as it was. With the switch off every count is
the one above this paragraph. Phone checks read zero on all of them at 390 and 320 px. The plan
makes 3 database calls, switch on or off, and loads 867 kB of JavaScript (it was 863); the guide
and an idea make 3, the list to buy 2. `scripts/idea-scenario.mjs` taps it through on a production
build, with the switch on (34 checks) and off (11).

The safety fixes, 7 December (rows P25 to P28 of the register), change words, not blocks. The
guide's last line lost "It is general, and" and gained "Not yet read by a paediatrician.", and
its credit was cut from "From NHS guidance on first foods." to "NHS first foods guidance.", so
the line is as long as it was (15 words): with an allergen in her log and no reaction the guide
sits at its 150 words on main, and the reader's line alone had put it at 152. No bend is named
for the guide. While a reaction cannot be placed its amber line is 9 words longer. An idea
gained the same six words inside the block that says how it is served, and nothing left it:
every other line there is the recipe or a safety line. **A rule bent, and named**, as above;
the longest idea is 129 of its 150 words (it was 123). "Plan it" gains "too soon" on a day and
one line under the days, in a sheet. The list to buy reads her log to leave out what a reaction
rules out: 3 database calls where it made 2 (it is not one of the speed check's screens).
With the switch off every screen is as it was. `scripts/idea-scenario.mjs` holds each fix where
a screen shows it (parts 8b, 9b and 9c): 66 checks with the switch on, 13 off (two of the 66
are main's, for migration 7095).

Measured on 7 December, main's build beside this one, on the same demo home as an admin at
390 px with `MEAL_IDEAS=parents`: the guide 7 · 3 · 125 · 1.5 → 7 · 3 · 127 · 1.5; an idea
7 · 4 · 55 · 1 → 7 · 4 · 61 · 1; a held one 8 · 2 · 64 · 1 → 8 · 2 · 70 · 1. The same on both
builds: the plan 5 · 2 · 47 · 1 (5 · 1 · 47 · 1 on an empty week, 4 · 2 · 48 · 1 after Fill the
week), the list to buy 3 · 0 · 16 · 1 (3 · 0 · 21 · 1 after Fill), Meals 8 · 7 · 50 · 1, and a
family carer's plan 3 · 0 · 27 · 1. With the egg rash taken off and a rash logged alone, which
cannot be placed (the week as Fill left it): the guide 7 · 3 · 121 · 1.5 → 7 · 3 · 134 · 1.5;
the plan 4 · 2 · 48 · 1 → 4 · 2 · 51 · 1 ("Rash on record" on the food she ate before it); the
list to buy 3 · 0 · 21 · 1 → 3 · 0 · 19 · 1 (that food is off it). The longest idea is White
fish and potato mash at 10 months: 8 · 3 · 112 · 1.2 → 8 · 3 · 118 · 1.2 with the egg rash on
record, 8 · 3 · 123 · 1.2 → 8 · 3 · 129 · 1.2 with nothing on record. Phone checks read zero on
all of them at 390 px, and at 320 px on the guide, three ideas, the plan, the list and Meals.
Not from these fixes, and still open: an allergen idea she has not had yet, with nothing on
record (the first-time line and "Plan it" both show), counts 9 blocks where the budget is 8,
on main's build as on this one (Hard-boiled egg 9 · 2 · 69 · 1 → 9 · 2 · 75 · 1). The guide, an
idea and the plan make 3 database calls on both builds; the list to buy 2 → 3. The speed check,
switch off, reads every screen inside its budget, with the figures of main's build: Meals
4 calls and 861 kB, the plan 3 and 871 kB. The review's fixes of the same day were measured
again by the check that followed, and every figure above came out the same. That check also
read a state this paragraph had not: with an allergen in her log and no reaction (the demo egg
meal with its rash taken off) the guide is 7 · 3 · 150 · 1.6 on main and was 7 · 3 · 152 · 1.6
here, two words over. The last round, the same day, took those two words out of the guide's
credit and "planned or" out of the amber line, and its check measured it all again, beside
main as it stood that evening: the guide reads 125 where this paragraph says 127 and 150 where
the check read 152, as on main both times, and 130 where it says 134 while a reaction cannot
be placed; the plan loads 872 kB on both builds where it says 871; every other figure came out
the same. Still over on both builds, and not from these fixes: the guide with one allergen in
and another first taste that morning (155 words). The same round made the mark narrower than
the hold (above): a row marked in the states measured here is still marked, and one marked
only for the first letters of its name ("Pear" after "Peanut butter") now reads as on main,
three words fewer.
Measured again on 9 December beside main at d7da027, after the day's sheet was made to draw
its chips at once: every figure above the same (the guide 125, an idea 55 → 61, a held one
64 → 70, the plan 47, the list to buy 16, Meals 50; the speed check, switch off, Meals 4 calls
and 864 kB, the plan 3 and 875 kB on both builds). On the day's sheet a first-taste chip is
dimmed in its place until the page is read again, and in 240 frames after a tap nothing
arrived, left or moved.

Change the week, measured 10 December in screenshot mode (dev server, switch on, Dana on the
demo home, the same database with and without a model set up). The demo week, where Fill the
week shows: blocks 8 → 8, taps 12 → 13, words 55 → 58, 1 screen. A copy with every row of the
week planned from her own foods, where Fill has nothing to offer: blocks 7 → 8, taps 26 → 27,
words 60 → 63, 1.8 screens. Every figure within budget; the phone checks pass on both. The page
makes no new database call (the button reads what the plan already read), and the sheet's body
loads only on the first tap, so the plan's JavaScript should stay inside its 910 kB; the speed
check against a production build is still to be run, and its figures go here.

### The new-food watch (`FOOD_WATCH`, December)

Mido, 10 December: "go with the new-food watch". After each new food a baby under one eats, a
short checklist for 3 days that a parent or a carer ticks: nothing seen, or the sign seen. Every
line of it is health text (`docs/HEALTH_CLAIMS.md`, P30 to P34) and none is read yet, so it has
its own switch, `FOOD_WATCH` (`1` on, anything else off), and shows only where `MEAL_IDEAS`
shows the guide too. Off, nothing below exists and no screen reads one more row.

- **Meals**: on today, the watch's row takes the place of the card's "New this week" line:
  "Zucchini · watching", with the amber dot while a check is open ("check now"). One row, one
  number at most (the day of the watch). A tap opens **the watch's sheet**: the ambulance line
  first, above everything; the two headings ("In the first 2 hours", "Later, and over the next
  days") with their signs as rows to tap; "Another sign"; and a foot pinned to the bottom with
  one button: **Nothing seen** while a check is open, **Mark as watched** for a parent once the
  3 days are over and clean. A sign waits for the server ("Saving…", rule 9), then shows what
  to do and **Undo** for 30 seconds. "Meals shows no advice sentence" holds, except the watch
  sheet, which ends with the reader line ("Not yet read by a paediatrician."), for carers too.
- **Home**: three Now candidates (Home, item 4). Each opens Meals with that watch's sheet.
- **The plan**: with the watch on, "New" on a row means the row's food has a part not in her
  log; the parent's foot line under the week names the next new food's day ("Next new food:
  Saturday. One new food at a time."), or "Reaction logged: ask the doctor." for 3 days after a
  reaction seen in a watch; a day's sheet that would hold two new foods starts with "Two foods
  at once: if there is a reaction, you will not know which." Fill the week places at most one
  new food every 3 days.
- **Her foods**: a food watched and clean wears the grey pill "watched 3 days".
- Carers see the watch, its sheet and its Home lines (they are the ones with her); only a
  parent marks a food watched.
- A sign saved with no signal is kept on the phone (`lib/food/watch-pending.ts`) and sent when
  the sheet, Meals or Home opens again; the sheet says "Not saved yet. It is kept on this phone
  and sent when you are online."

Measured 10 December on production builds, screenshot mode, Lana's demo home as the admin, both
switches on (blocks · taps · numbers · words · screens, main → watch): Home's first screen
6 · 18 · 11 · 57 · 0.8, unchanged (the watch's "Avocado · check due" waits behind More, under
the day's diaper tip, rule 3); Meals 8 · 8 · 7 · 50 · 1 → 8 · 9 · 9 · 52 · 1.1 (the row and its
day count); the plan 8 · 13 · 4 · 58 · 1 → 8 · 13 · 4 · 63 · 1.1 (the line heads Fill's block,
so no block is added); her foods 8 · 9 · 3 · 49 · 1, unchanged. The phone checks pass at 390 and
320 px. Speed check: database calls Home 9, Meals 4, the plan 3, as on main; JavaScript Home
954 → 955 kB, Meals 901 → 909 kB (of 910: the sheet), the plan 911 → 912 kB.

### Milk

Fridge and Freezer are one card each, closed, saying how many and how much ("2 bottles ·
270 ml"); tapping one opens its bottles in place (Mido, 9 November: a long list of bottle
cards was a mess to the eye). What is past its time is a third card, open by itself. Each
bottle is a row ("90 ml · use first", "Pumped today 08:00", "3 days left" on the right; a
pill only when under a day or past); tapping a bottle opens a sheet with Warmed (or Thaw), Used and
Bin. "Put a bottle away" is the bottom button and opens a sheet: fridge or freezer, the
usual amounts, another amount, a photo of the label, and one line on how long milk keeps.
A bottle given takes its milk out of the stash, however it was logged (Home's sheet, the
helper, Tell me; `lib/milk-take.ts`, Mido, 10 November): "Freezer" milk takes the oldest bag
out of the freezer, a pumped milk comes out of the fridge, formula or no milk named takes
nothing. Such a bottle has no Undo (deleting it would not put the milk back); it is fixed
from its entry. The plan for the day shows only on a day someone is away; how long the fridge will last
is a fold. Pumping is a bar like Fridge and Freezer (`FoldLink`: "Pumping · 250 / 400 ml ›") that
opens Home's day cards; the forecast bar gives its answer in the hint ("Fridge lasts · till Sat").
From 12 months, in a home with no bottle in stock and no pump in 14 days, neither the fold nor
the bar shows, and a toddler's Milk screen never says supply is lower than last week.
Where the child's day says no milk is stored, Feeding opens on Meals and has no switch to
Milk; on this screen "Put a bottle away" gives way
to one line that leads a parent to the day and tells anyone else whom to ask; a bag already in
the stash can still be used or binned. Nothing new goes into the stash while the answer is No.

### The day's cards (Home, below the log card; `/baby/dashboard` goes there)

The dashboard Mido asked for (3 and 4 November) is Home's lower half since 7 November:
Sleep today, Feeds today, Food today, then pumping: the goal card (pumped since last
evening, the bar to the goal, how many pumps), the bottles at home as two tiles (fridge,
freezer: bottles and ml), and "A usual day" (the average of the last seven days' pumping
days, one small bar per day with today beside them, one line on how today compares). The
pumping part shows to the member who breastfeeds and to admins, and fades two weeks after
the last pump unless bottles are in stock. A baby's home that never pumped still sees it (a
new parent may start). From 12 months it needs a pump in the last two weeks or bottles in
stock; without either there is no pumping part, no bottle tiles and no "Fridge is low".

### The Sleep and Feeds sections (`/baby/sleep`, `/baby/feed`)

Mido, 7 November: tapping any sleep card lands in one place that gathers all sleep, and the
same for feeds. Reached from Home's strip ("naps ›", "feeds ›"), its state card (feeding:
Feeds; otherwise Sleep), "All sleep ›" and "All feeds ›" under Sleep today and Feeds today,
"Feed due" and the guide's sleep or feed tip.

**Both are one day at a time** (24 November, "The day, swiped": the second and third screens
redrawn with Huckleberry and Sprouty in mind), in one frame, so the two work as one place.
Since 6 December ("Log at the thumb", below) the screen reads the day from the top, as a day
before today does, and the logging is held at the bottom. Feeds, top to bottom:

1. **Feeds | Sleep**, a segmented control of two links: one tap across to the other section,
   on the day this one shows.
2. **The day pager**: "Today" over "Tue 24 Nov" between two arrows. A swipe across the screen
   does what the arrows do. Today and the six days before; `?day=2026-11-23` names a day
   (`lib/day-nav.ts`), anything else is today.
3. **The day's card**: on today the next feed ("Next feed about 16:25", exactly as before); on
   an earlier day the count ("7 feeds"). Then the **day bar** from midnight to midnight, the
   feeds as strong pink marks over the sleep drawn faint, so "fed after the nap" can be seen;
   then what went in ("250 ml in 2 bottles · 2 breastfeeds"). The count leads that line only
   on a day of both kinds ("4 feeds · 250 ml in 2 bottles · 2 breastfeeds"): "3 feeds · 3
   breastfeeds" said one number twice. While a feed runs the bar below says so, and the card's
   head does not say "Feeding now" again (someone who may not log, with no bar, still reads it).
4. **That day's feeds**, nothing else; tapping one opens the edit sheet. A feed still running
   says "now" on the right.
5. **The week** against what is usual at her age, folded.
6. **Now**, on today only, held just above the tab bar (`.bottom-action`): Breast | Bottle
   side by side for the parent who breastfeeds (one word each: "Log a bottle" broke in two at
   320 px), Log a bottle alone for everyone else. Both open Home's feed sheet over this
   screen, already on the right half; nobody leaves the section to log. While a feed runs the
   pair is the feed and **Done**: "• Left · 12 min", which opens the sheet (to switch sides),
   and a dark ■ Done ("Done feeding" broke in two at 320 px with large text). A feed the list
   does not show, begun before midnight or still waiting for a signal on this phone, reads
   "Left · since 23:50" instead. "Saved" and its Undo show just above the pair. It is
   `LanaNow` with `section="feed"`, so the taps, Undo and Recent are Home's own.

What left the screen: the six folds of "Earlier this week" (each earlier day is a swipe away,
as a whole screen), the "Last night" card (one line on the day's card), "Usual at this age"
on the card (the week's fold says it), the "Today, 4 feeds" heading (the pager names the day,
the card counts it), and the trips to the two logging pages. A day before today has no
buttons: it is for reading and fixing.

A list page: its numbers are the entries'. As an admin on a normal afternoon, before → after:
10 → 7 blocks, 26 → 19 numbers, 106 → 81 words, 1.6 → 1.2 screens, 50 → 11 things to tap;
while a feed runs 10 → 7, 26 → 21, 110 → 89, 1.6 → 1.4, 51 → 12; a family carer with large
text 9 → 7, 26 → 19, 105 → 80, 1.7 → 1.3. Phone checks pass. The bend, named: a swipe between
days is a sideways gesture. Nothing on the screen is wider than the phone and nothing scrolls
sideways, so the audit's check reads zero, and the arrows do the same job; while the section
is open the browser's own sideways "back" is switched off (`DaySwipe`), or Chrome would leave
the app on the first swipe.

From 12 months the Feeds section's fold has no "usually" hint.

**Sleep** has the same frame: Feeds | Sleep, the day pager, the day's card, that day's
sleeps, the week folded, and now held above the tab bar (on today only). What is its own:

- **One timer, two places to start it.** The bar is a pair: **Asleep now** ("Back to sleep"
  after a night wake) | **Earlier**; while she sleeps, **Woke up now** | **Earlier**. Now is
  one tap, as on Home's Sleep row. Earlier opens Home's own Sleep sheet without its big round
  button: the clock times already open, as on Home, and the box to type one, "Up for the day"
  at night while she sleeps, "Still asleep" or when she woke, the warning
  when it lands on one already logged, Undo. It is all `LanaNow` with `section="sleep"`: the
  188 px round button is Home's Sleep sheet's alone. (24 November to 6 December the section
  drew that whole sheet on the screen; before that it had a second timer, `QuickSleep`, with
  other words.) Each pair in the bar sits side by side where both fit on one line and one over
  the other where they do not (320 px in large text), as Meals' pair: a label never runs under
  its neighbour and the screen never scrolls sideways.
- **The day's card** is `SleepDay` without its title row: what she is doing or, on an earlier
  day, when she got up, and while she sleeps the running time on the same head ("Nap since
  13:26 · 1 h 4 min": the bar holds Woke up now, not the clock); the bar with the day's feeds
  as thin pink marks; and one line of figures, the naps and the night that ended that morning
  ("3 naps · last night 9 h 50 min"; on an earlier day "the night before"). What is usual is on
  the week's fold, when she got up ends the bar's night, and the longest stretch is on Trends.

What left the screen: the six folds of "Earlier this week", the "Last night" card (one line),
the "Sleep today" label with "awake 17 min" beside it (the pager names the day, the headline
says "Up from a nap at 14:12"), "since 14:04" on the button (said once, on the card), and the
"Today, 4 sleeps" heading. As an admin on a normal afternoon, before → after: 10 → 7 blocks,
30 → 26 numbers, 107 → 85 words, 1.9 → 1.4 screens, 44 → 14 things to tap; asleep 10 → 7,
32 → 26, 113 → 85, 1.9 → 1.4, 45 → 14; a family carer with large text 10 → 7, 30 → 26,
107 → 85, 2.0 → 1.5. Phone checks pass. The same bend as Feeds: the swipe.

**Log at the thumb** (Mido's pick from the design pass, 6 December: Feeds C and Sleep C with
A's trims, and Meals follows). The logging of all three moved from under the switch to the
bar above the tab bar, and the screens read the day from the top. What left: Breast | Bottle
and the pink running card at the top of Feeds (the bar holds both; "since" is on the list's
first row), the 188 px round button, "or it already happened" and the chips on Sleep (in
Home's sheet, which Earlier opens), "asleep 37 min" under the button (on the card's head), and
A's figures: "3 feeds" before "3 breastfeeds", the night's feeds, "of 2–3" naps, "up at" and
"longest". The rules it bends, named: Sleep's "One timer" on the screen (24 November), the
frame's order (Now second, under the switch), and the one bottom button (a pair). What it
costs: the round button leaves the screen; a sleep from earlier takes one tap more (Earlier,
a time, when she woke); on a short day the helper's button rests on the end of the week
fold's hint, since the bar takes its old place. As Dana, before → after (blocks, numbers,
words, screens): Feeds, Lana asleep 7, 13 → 11, 57 → 50, 1.1 → 1.0; a feed running 7, 15 →
12, 68 → 56, 1.3 → 1.1; awake 7, 15 → 13, 65 → 58, 1.2 → 1.1. Sleep, asleep 7, 29 → 21,
98 → 76, 1.6 → 1.2; awake 7, 28 → 21, 88 → 74, 1.5 → 1.2, and 15 → 12 things to tap. Meals
7 → 8 blocks (the planned words and the bar are two places now), 7 numbers, 50 words. Luda
reads the same. Phone checks pass at 390 and 320 px.

### Week by week (`/baby/weeks`)

One stretch is one card (24 November, "Cards you swipe": the fourth screen redrawn, with
Sprouty's cards in mind, in the frame Feeds and Sleep got). The words are the twenty stretches
of `lib/leaps.ts`, written per stretch (2 to 26 weeks long), not per week. Top to bottom:

1. **The pager**: "Now" over "Weeks 21 to 25" between two arrows; a swipe does what the arrows
   do. It opens on the stretch she is in; the one after reads "Next", the rest "Later" or
   "Earlier". `?stretch=26` (a stretch's first week) names one (`stretchNav`), anything else
   in the address is the one it opens on. With no birth date it opens on the first stretch
   and past three years on the last, and the pager shows the weeks alone.
2. **The card**, in the guide's lilac: "Week 24" and "week 4 of 5" over a bar that shows how
   far through the stretch she is (her own stretch only); the title; "often a harder
   stretch" where it is; **What it brings**; **Try**; the source. A stretch still to come says
   how far off it is ("starts in 2 weeks", "in about 6 months", "in about 2 and a half years":
   to the half year, since the last stretch begins at two and a half).
3. **Where it is**: a line of twenty marks from birth to three years. The stretches behind
   her are filled, hers is dark, and a ring marks the one the card shows. Past three years
   all twenty are filled and none is hers; with no birth date none is filled.
4. **All the stretches**, one fold: the twenty by name with their weeks, hers marked "now";
   tapping one opens its card.

With What to Expect on (`STRETCH_HEADS_UP`, 9 December), a stretch behind her adds one card
under its own: **In those weeks**, the firsts logged then (a row each, with the photo when
there is one) and up to six of the family's other photos from those weeks. Nothing logged
then, no card. Home's notices lead here: "Behind you now" the day after a stretch's last, and
"Week 16 began today" on its first.
On her own stretch, when it is about sleep and the log shows three or more shorter nights in a
row, a lilac card under the stretch's says so in the spec's words ("That fits this stretch. It
usually passes.") with one row to "When to call". Home's slim notice ("3 shorter nights",
"Fits this stretch") opens it; neither shows beside the guide's red or yellow tip. Both have their
own switch, `STRETCH_REASSURE`, on top of `STRETCH_HEADS_UP`.

What left the screen: "Mia is in week 24" under the title (the card says it), the Coming up
list, and the "Later" and "Earlier weeks" folds, which held titles only: until now four
stretches could be read (hers and the next three) and sixteen could not. As an admin with a
five-month-old, before → after: 7 → 6 blocks, 6 → 10 numbers, 135 → 112 words, 1.3 → 1.1
screens; a family carer with large text 1.5 → 1.3 screens. Phone checks pass. The bend is the
one Feeds and Sleep made: the swipe.

### Photos (`/baby/photos`, About her → Growing, 12 December)

The brief's phase 2 ("A parent finds every swim or month 4 without scrolling the log"). The
screen answers one question: where is that photo? Under the title, a segmented control:
**Months**, **Kinds**, **Hearts**.

- **Months** and **Kinds** are one white list. A row: the newest photo's small picture, the
  group's name ("Month 4", "Firsts", "Bath"), the month's dates muted under it, how many photos
  on the right. A tap opens the group: its title, its dates, then its photos three to a row.
- **Hearts** is the grid of a parent's hearted photos, newest first.
- A photo opens in a sheet: the photo at its own shape, one muted line (when, her age, who
  added it), then the row of taps: newer, older, the heart (a parent), Save (whoever the photo
  rules let save), Entry (a photo on an entry).

The grid is the one place in the app that is a grid of tiles: a photo is read as a picture, not
as words, and a list row per photo would show a picture too small to tell one bath from another.
It is three squares to a row, never wider than the phone, no strip that scrolls sideways. The
heart is the accent colour, not red: red means act now (rule 7). Months is over on numbers
(16 against 12 with four months: two dates and a count a row), the accepted exception for a
list. As an admin at 390 px: Months 3 blocks, 16 numbers, 36 words, 1 screen; Kinds 3, 6, 17,
1; Hearts 3, 0, 4, 1; a month opened 2, 3, 7, 1. Phone checks pass. About her gained the row:
8 blocks, 40 words, 1.4 screens.

### Adding a member (`/members/new`, 12 December)

A family carer is a nanny or a relative, and the two start with different photo rules, so
adding one asks "Nanny or relative?" as a two-part switch under Role. It shows only when adding
with that role, nothing is picked until the parent picks, and Save asks for it. The line under
it says what the choice means for the photos and that it can be changed later. Nothing left
the screen: the question is only there for the one case that needs it. Measured as admin at
390 px, at load (the question hidden): 3 blocks, 1 card, 2 taps, 33 words, 1.1 screens, before
and after; with it open the form grows by one row and one line, phone checks pass.

### Trends (`/baby/trends`, About her → Growing)

How has she been doing, for us and for the doctor? One chart a screen (Mido's pick of three
options, 25 November: "Charts you swipe"). The long page it replaces held the same charts
under one another and was the screen furthest over every budget.

- **The pager** names the chart and its place ("Sleep" over "3 of 11"); its arrows and a
  swipe go to the one before and after. The screen opens on the first, the 14-day picture;
  `?chart=sleep` names another, and anything else in the address is the first.
- **The charts**, in the order the long page had them, each only when this child has it:
  Patterns, Against her age, Sleep, Longest stretch, Feeds, Bottles, Diapers, Weight,
  Length, Head, Firsts. A baby's kind is listed when it was logged at any time in the year
  read, so the list does not change with the range; a range with none of it says so in one
  line. From 12 months a kind is listed only while the range has it (what the family stopped
  logging is left out, not said), except the chart the address names: the range switch
  never pulls a chart out from under the person.
- **The range** (2 weeks, 6 weeks, Since birth) is one segmented switch over the five
  charts it drives, and is not drawn on the others. It changes at once and is written into
  the address (`?range=6w`), so the next chart, a reload and the way back from "For the
  doctor" all find the range last picked.
- **One fold**, "All the charts", lists them by name with "here" on the one showing; a row
  opens its chart and the fold shuts.
- **Back** leaves Trends in one tap however many charts were paged through: a step replaces
  the address instead of adding to the history. The same now holds on every pager (days on
  Feeds, Sleep and the child's Today tab, stretches on Week by week), where Back used to
  undo one step a tap.
- The wet-diaper warning in "Against her age" is a line of its card, not a box in it. A
  child with no birth date gets the plain weight line, with its axis words in the page at
  13 px as on every other chart (they were 9 and 10 px in the drawing).
- "For the doctor" stays the header's button on every chart.

As an admin at 390 px, the long page → one chart of the new one:

| Trends | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| Before, one page | 16 | 139 | 457 | 5.1 | card in card |
| Sleep (a bar chart) | 5 | 15 | 46 | 1.0 | none |
| Patterns | 4 | 22 | 71 | 1.1 | none |
| Against her age | 4 | 23 | 125 | 1.3 | none |
| Weight (the chart and six rows) | 5 | 33 | 111 | 1.3 | none |

Every chart passes the phone checks at 390 and 320 px, as an admin, in large text and in
the toddler homes; none is over on blocks, words or screens. Numbers stay over on most: a
chart's own numbers are its axis and its dates, and Against her age and Weight are lists of
figures. That is the same exception a list of entries has. What a chart says besides was
trimmed: the fold carries no count, because the pager says it. What left: seeing two charts
at once. Rules named as bent: "nothing scrolls sideways" (the swipe, with the arrows as the
way around it).

### Sleep today (Home's day cards and the child's Today tab)

First among Home's day cards and under the Today tab's day strip, a `SleepDay` card: "Woke up at 07:10 · awake 2 h 15 min" (after a nap,
"Up from a nap at 14:10"; asleep, "Nap since 13:00 · 45 min"), the day's sleep path as one bar
from midnight to midnight with the night she woke from, each nap and a mark at now, then
"up at 07:10 · 2 naps, 1 h 30 min · night 11 h 40 min". Home's state card says "up since
07:10" beside the next-nap window and "since 07:10" under "Awake for", so the morning wake
Dana taps is read back on both screens (Mido, 4 November). On Home the card has no headline
while the state card above speaks of sleep, and its line is "up at 07:10" alone (6 December):
06:10 is still read back, once.

### Achievements (`/achievements`, More → Family)

Badges for what the grown-ups do, never for the baby's own numbers (Mido, 9 November: "mainly
designed to motivate Dana and the rest, not Lana"; how much she drinks or sleeps is hers to set).
A run of N days on the pumping goal (first, bronze 3, silver 7, gold 14, diamond 30), days well
over the goal (110% or more: 1, 5, 15), and the freezer stash (500 ml, 1 l, 2 l, the family's).
The database awards them from the log (migration 5900); the client never writes one.

Rewards lift, they do not add guilt (Mido, 26 November). Three rules follow, for every reward
the app gives:

- **A run forgives one day off a week** (migration 6900). A bad night, a low day or a day out
  is stepped over: it adds nothing to the count and does not end it. A second day off in the
  same week does end it. The shelf says so in one line under the track.
- **The app never says a run was lost.** A run that ended is simply not spoken of, and the
  medals already won stay. Home's nudge names what today would add ("makes it 5 days on
  goal"), never what a short day would cost (it read "keeps your 4-day run" until then).
- **The small moment on every save.** A medal is rare; a save is many times a day. Every log
  that is saved, sent or kept on the phone, gives a soft buzz (`lib/moment.ts`, called where
  every save passes, `lib/offline.ts`) and a tick that fills beside the words that say what
  was saved (`SavedTick`: Home, Feeds, Sleep, the two quick screens, the simple screen).
  About a third of a second, nothing to dismiss, nothing in the way at 3 am, and never beside
  an error. No buzz and a still tick for someone who asked for less motion. The web cannot
  buzz an iPhone: there the tick is the whole moment.

- **The moment**: it never stands between a parent and the log (12 November: at 3 am the
  medal covered Home before a feed could be tapped). Home opens as usual with one slim line
  over the tab bar, "You won Bronze ›", and × for not now; left alone it slips away after 12
  seconds, and either way it comes back on the next open until seen (until 26 November the ×
  marked it seen for good, against its own label). Tapping it plays the moment: the screen dims,
  confetti bursts, the medal spins in, the phone buzzes; the title says the tier ("Silver!"),
  one line says what it took, "and 3 more on your shelf" counts the rest. Lovely closes it;
  See the shelf opens the shelf. Once per person per badge, on every phone. No motion for
  someone who asked for less.
- **Home** gains no block. While a pumping run is going and today is short of the goal, the
  pumping parent's one notice slot may say "190 ml more today makes it 5 days on goal", last in
  rule 3's order, so anything that matters more wins.
- **The shelf**: one card per kind, every medal in a row (won in its metal, the rest a grey
  outline to aim for), what the next needs with a bar, and the latest won.

### Cheers and shared nights (26 November)

Rewards, step 2. A medal is the app speaking; a cheer is a person. And the heaviest thing a
mother carries is the night, which nobody sees. So: one member can send another a short line
about something they did, and a parent who chooses to can let the other parent see, the next
morning, how her night went, with one tap to take the child and one to send a cheer.

**A cheer** (migration 7000: `cheers`, `cheer_send`, `cheers_seen`; `lib/cheers.ts`)

- From anyone who can see the child's log, to anyone else in the home who can. About one of
  four things, each of which must be real and theirs: an entry they saved, a medal that is
  theirs, their night (see below), or a day they saved something on (the database takes it;
  its door comes with the weekly recap).
- **Sending** (`CheerSheet`): "A cheer for Sara", one muted line saying what for, then three
  set lines, one tap each: "Thank you", "Proud of you", "You are doing so much". Or the
  sender's own words, 80 characters. Then a tick and "Sent to Sara." The words thank and
  notice; none measures, compares or asks for more (a unit test holds them to it).
- One cheer from a person about a thing: again says "You cheered this already." A dozen a
  day from one person is the most ("That is plenty for today. They all arrived."): a cheer
  is worth something because it is not a stream.
- **The doors**, each a few words on a line that already names what was done: the night sheet;
  the shelf's "Latest: Bronze · Sara · 24 Nov · Cheer ›", when the medal is someone else's;
  the entry sheet's "Logged by Sara" with "Cheer" at its right, when that is not me.
- **Receiving**: the medal's slim line over the tab bar, on Home: "Omar sent you a cheer ›".
  Cheers come before medals, oldest first, and there is never more than one line. Tapping it
  shows the words on the medal's card, with a heart where the medal would be (the medal
  itself for a medal cheer), who sent it, what for, and "and 2 more". No confetti: it is a
  person speaking, not a prize. "Lovely" brings the next, and only "Lovely" closes it: a
  tap beside the card does nothing, and the card holds for a moment after it opens, because
  there is no list to find the words in again. Opening is reading, so it is marked seen, on
  every phone; × is "not now" and marks nothing, so a cheer is never lost unread. Only the two of them ever read it: the table has no direct read for anyone, and an
  admin viewing as her is not handed it.
- Someone on the simple screen cannot be cheered yet: that screen has no place for the line
  and one spare database call, and the sender is told so in plain words.

**A night that may be shared** (`night_shares`, `me_night_share_set`, `me_night_share`; `lib/nights.ts`)

- **Off until she says yes.** Nothing is worked out for anyone before that. She is asked on
  her own Home, in the Now slot (`NightAsk`), until she answers: "Tell Omar how your nights go?", only
  where there is another parent to tell, in the daytime, and only once a real night of hers
  would give a line. The sheet shows her the very words he would read, made from that night,
  and says what it is: a guess from what she saved, seen by him and nobody else, until noon,
  after a night with two wakings or more. It also says what the switch does not hide: the
  log still shows who saved each entry, as it always has. "Yes, tell Omar" or "No thanks";
  either ends the asking, closing the sheet does not.
- **Hers to change**: More, Display, "Tell Omar about my nights". Nobody can turn it on or off
  for her, and not while viewing as her.
- **Hers to read.** Her answer is not on her member row, which every admin may edit and
  every carer may read: it is in a table no signed-in role can touch, behind functions that
  answer only her. A no is told to no one, and neither answer leaves a line in the audit log,
  which every admin reads. (The first draft kept it on the member row; a review caught that
  the other parent could have switched it on himself.)
- **A yes is to the names she saw.** The parents her screen named go with her yes, and only
  they are told. When another parent joins the home her yes waits, for everyone; the next
  time she opens her Home or her Display that waiting yes is ended for good, so it cannot
  come back by itself if the newcomer leaves, and she is asked again with both names. A yes
  she gave as a parent also ends if she stops being one. A no stays a no.
- **"Her" has to mean her.** An admin could once re-point a member row's account with one
  direct write and then sign in as that member. A member row now keeps the account it is
  linked to (`members_keep_account`), which protects her answer, her cheers and everything
  else that is hers alone.
- **The rule**, each figure a constant at the top of `lib/nights.ts`: the night runs from
  23:00 to 06:00 at home (or to the child's morning when that is earlier); only what she
  saved herself counts, never what was saved in her name; a timed entry (a breastfeed) is
  time awake from start to end, at most 90 minutes, and a sleep or a timer the app closed
  is one moment; saves within 30 minutes are one time up; what is saved in the first hour,
  before midnight, is the end of the evening and not a time up (a last feed at 23:05 and the
  child's sleep at 23:40 are bedtime); under two times up, nothing is said at all.
- **The morning line** (`NightNotice`): on the other parent's Home, from the night's end
  until noon: "Sara was up twice in the night" (twice has no digit; from three, one number,
  as rule 4 asks). It is a Now-slot candidate, after entries to check and ahead of what can
  wait all day, because it ends at noon. Only parents see it, never in "view as", never on
  the simple screen, and she is never shown it about herself.
- **The sheet behind it**: "Up 3 times." and "Longest quiet stretch: about 2 h." (rounded
  down to the half hour: an estimate should not look exact), then "Sara chose to share this.
  It is a guess from what was saved." Two things to do: **I have Mia now** (the header's
  "with ..." switch, in one tap) and **Send a cheer**. Taking the child keeps the sheet open
  so a cheer can follow, and only then is "Rest, I have the morning" offered, because only
  then is it true. Once he has cheered that night or taken the child, the line has done its
  work and is gone.
- It never judges: no "only", no "bad night", no comparison with other nights or other
  people. She sees her own night's two lines only inside the question, each time she is
  asked, so that she knows exactly what she is saying yes to; nowhere else is a number about
  her night ever shown to her.

**What it costs the screens.** Home gains no block and no database call: the cheers and who
shares ride in `achievements_check()`, which Home already calls, as does her own answer,
and the night is read from the week of entries Home already holds. Measured as an admin at
390 px on a morning with a broken night, before → after:

| Screen | Blocks | Numbers | Words | Screens tall |
|---|---|---|---|---|
| Home, first screen, his (the line waiting behind More) | 6 → 6 | 14 → 14 | 65 → 65 | 0.9 → 0.9 |
| Home, first screen, hers (the question waiting behind More) | 6 → 6 | 14 → 14 | 65 → 65 | 0.9 → 0.9 |
| Display, hers | 2 → 2 | 2 → 2 | 58 → 75 | 1 → 1 |
| Achievements, his | 4 → 4 | 10 → 10 | 95 → 98 | 1.2 → 1.2 |

In the demo home three notices outrank the line, so it waits behind More and the first screen
reads the same. When it wins the slot it takes the place of the notice that would have
shown: eight words and at most one number on the one line. Phone checks pass on all four.
Display makes one more call for a parent (her own answer and the other parent's name); it is
not an everyday screen.

**Left out on purpose**: a push (the line is there when he opens the app, and a buzz at 6 am
is nobody's gift); a list of past cheers (the moment is the point); the simple screen;
any promise about tonight.

### Effort, counted (`/achievements/effort`, 28 November)

A medal is rare and a cheer needs someone to send it. This is what the log itself can say,
any day, to whoever did the work: how much was given. "Since Mia was born", reached from the
first line of Achievements and from Home at each monthly birthday.

- **What it shows**: one white list, one number a row (rule 4): Feeds, Hours at the breast,
  Litres pumped, Diapers, Times settled to sleep, Meals, and on the home's list Days of care.
  A kind with nothing saved is left out, never a zero: a home that does not pump is not told
  "0 litres". Days are the home's row only: every other row is an open count, and days have a
  ceiling (the child's age), so "9" on one person's list would read as a score.
- **Whose**: a two-way switch, **You** and **Everyone**. A person sees their own sums and the
  whole home's, and never another member's: the database function answers those two and no
  more (`effort_totals`, migration 7050), so no screen can set one person's numbers beside
  another's. Rewards lift; they do not compare. It opens on the viewer's own list; someone
  with nothing saved under their name gets the home's list and no switch, because a whole
  empty list is a zero too. In "view as" the function answers the home's sums alone.
- **Nothing to reach.** No target, no bar, no "this month against last", no streak. The
  numbers only ever grow. Under the list, one line: "Counted from what was saved, since
  6 July 2026. What was not saved was still done." Each list is dated from its own first day.
- **Whose an entry is.** The app saves every entry with who saved it and who had the child
  then (the "with ..." switch of the last 12 hours). A nappy, a bottle, a sleep or a meal
  counts for whoever had the child, the name the entry's own sheet shows. A breastfeed and a
  pump are the one kind of care nobody can do for someone else, so they count for whoever
  saved them: a mother who pumps at work while the sitter has the child keeps her litres, and
  a father is never shown hours at the breast. A breastfeed counts for as long as it ran, at
  most 90 minutes. (The first draft credited everything to whoever had the child; a review
  caught it before it was pushed further.)
- **On Home**: for three days from each monthly birthday, one line in the Now slot, "5 months
  with Mia, counted", last but her own question and the pumping nudge, so anything that asks
  for something comes first. It needs no database call: the birth date and today. No push.
  A sitter's standing line ("The handover") is now counted like any other notice, so what
  waits behind it has a More to be found under.
- Measured as an admin at 390 px: the new screen 4 blocks, 7 numbers, 49 words, 1 screen.
  Achievements gains its first line: blocks 4 → 5, numbers 9 → 9, words 88 → 92, screens
  1.1 → 1.2. Home's first screen is unchanged in the demo home (the line waits behind More).
  Phone checks pass on all three.
- **Left out on purpose**: the other parent's sums (her effort is hers to show; a cheer is how
  he answers it), nights (a count of broken nights is not a gift), and anything by month.

### For you (`/me/you`, 4 December)

The rest of the app is about the child. This one screen is about the person holding the
phone: a few small things that are hers ("A walk", "A rest", or her own words), a tick each
on a day she does one. First row of More's You list. It answers one question: *what is for me
today?*

- **What it shows**: her list, up to five rows, each one tap target: a round tick and her
  words. A tap ticks it at once, with the soft buzz of a save (rule 9); another tap takes it
  back. Under the list, a fold, **Change the list**: each thing with the word "Remove"
  (rule 8), the suggestions not yet on it as chips, and a box for her own words (40
  letters). With no list yet the screen is the chips and the box, and one sentence: "Pick up
  to five, or write your own." On the visit she starts her list the fold stays open, so the
  first pick does not close the picker on the second.
- **Today only.** A tick is today's date on the row; the next time she opens the screen on
  a later day the earlier dates are wiped from the database, not just hidden. So there is no
  history, and none of what history makes possible: no streak, no "3 of 5", no dots for the
  week, no "not done yesterday". Nothing is struck through and nothing is counted, on this
  screen or any other. The last line says so: "Only you see this in the app. Each day starts
  clear, and the app keeps no history." ("In the app", because whoever owns the database
  could open the table there; "no history", not "no ticks", because the last tick's date
  stays on its row until she next opens the list. The app cannot promise more than it does.)
- **The screen follows the server.** Taps go out one at a time, in the order she made them,
  and every answer is her whole list. The list is read again on arriving and whenever the app
  comes back to the front: a swipe back draws a screen from the phone's memory, and one left
  open overnight still shows yesterday. A thing removed on another phone leaves this one
  with "That is no longer on your list." A tick that could not be saved goes back to what
  the server last said (not to "the opposite"), with one red line, and the list is asked
  for again: if the tick was saved after all, the line goes. The one-at-a-time line is one
  for the tab, not one per visit: if she leaves with a tick still on its way and comes
  straight back, the new screen's read waits behind that tick and shows it.
- **Focus follows her, never leads.** After a suggestion is added the next one takes the
  focus, and Enter in the box leaves her in the box, but only when the focus was lost with
  what she used. If she has moved on while the answer was on its way (typing her own words,
  ticking a row) she is left there; a tap on "Add" does not put her back in the box (on a
  phone that would bring the keyboard up over her list); at five, "Five is the most."
  takes it.
- **Hers alone.** One table with no grants; four functions that take no member id
  (`me_self`, `me_self_add`, `me_self_remove`, `me_self_tick`, migration 7080). The other
  parent cannot read or tick it, the audit log has no line of it, and an admin viewing the
  app as her is handed no list at all: the row is not in More, and the screen says "This is
  Sara's own list" rather than showing an empty one, which would be a statement about her.
- **Nothing on Home.** No line that asks whether she wants it and none that reminds her of
  it: an invitation in the Now slot is a nudge, and a daily reminder is a target. The row in
  More is the whole invitation. Anyone in the home may keep a list, whatever their role.
- **The suggestions** are plain names of things (`SUGGESTIONS` in `lib/for-you.ts`): no
  amount, no time, no "proper" or "enough", and no way it has to be done to count. "Ten
  minutes for me" and "A meal sitting down" were cut for that: a measure in a suggestion is
  a goal she can miss.
- Measured at 390 px: the new screen with a list 4 blocks, 0 numbers, 45 words, 1 screen;
  empty 3 blocks, 0 numbers, 56 words, 1 screen. More gains a row: blocks 8 → 8, taps
  17 → 18, words 45 → 47, screens 1.5 → 1.5. Phone checks pass; at 320 px a long line of her
  own words takes two lines, on purpose (her words are never cut).
- **Left out on purpose**: "an hour for herself" (an offer of the nap window when someone
  else is home). The app does not know who is free: presence is a label for the whole day,
  a carer's work hours mean "on duty" and a parent's mean "away", and the one tap it would
  have offered, the "with ..." switch, moves the next 12 hours of care to a person who was
  never asked. It needs a way for the other person to say "I am here and can take her"
  first.

### The Calendar, one tap from Home (December)

Mido, 4 December: "Colander is too complicated to find and meals this weeks plan in sync"; and
6 December: "This weeks plan isn't synced". He chose on 5 December: a button on Home, the week's
meals on the Calendar read from the plan and changed only there, and the simple screen as it is.

- **What moved**: Calendar is the first row of More's Family list (it was the fourth). The
  row itself is the same.
- **What came, on Home**: a round Calendar button in the header, left of the red Emergency
  button and 12 px from it: the calendar on its tint, 44 px, for anyone who may see the
  calendar. Its spoken name is "Calendar"; it has no words. It sits high because it is a rare
  tap (the thumb rule above); Emergency stays last and red, and a tap that misses lands on the
  Emergency screen, which dials nothing by itself. Not on the simple screen (its Home is its
  own) and not for staff (Calendar is their tab). Home to Calendar: 2 taps → 1. Beside two
  round buttons the name column is 106 px at 320 px wide (101 in large text; it was 160), so
  "who has her ▾" gives way with "…" and keeps its ▾, only where the words do not fit
  (`CustodyToggle`, inline only). The label is as wide as the column: as wide as its own words,
  it cut them at every width (the first build read "with D… ▾" with room to spare). The name
  shares the column: at 320 px a name with wide letters of six letters or more may be cut
  ("Mohammed"; "Hamdan" in large text), at 360 px only "Mohammed" in large text, at 390 px
  none of the names tried. Every child in a home today fits. If a longer name comes, step the
  name down a size under 360 px rather than move a button.
- **What came, on the Calendar**: each of the next seven days (today and the six after) with a
  planned meal has one row, last in its day: the bowl on the food tint, one line per meal in the
  plan's words ("Carrot"; from 12 months "Lunch · Chicken and rice"), never cut, and the
  arrow. The first meal row also says "This week's plan" in grey, once: under every day, a
  toddler's week of three meals a day read 163 words. Every row opens the plan and carries no
  button: meals are changed only there. A day with only meals is shown; "Nothing planned." is
  for a day with nothing at all. Calendar to the plan: 2 or 3 taps → 1.
- **In sync, by one rule**: one store. The plan stays on the child's row
  (`subject_meal_plan_save` alone writes it); the Calendar keeps no copy, and
  `calendar_events` never holds a meal. The Calendar reads the plan on every load (with
  `home_summary`, the plan screen's own read) through `calendarMeals` in `lib/food/plan.ts`:
  the plan screen's today, its seven days, its rows a day (`planRows`), its order (`planWeek`)
  and its words (`plannedWords`). Unit tests pin `calendarMeals` to those same functions, and
  fail if the Calendar reads a recipe's row by another rule than the plan page does
  (`lib/food/plan.test.ts`, "the Calendar, 10" and "11"); the tap scenario compares the two
  screens day by day, both ways. Meal rows show only where the plan opens for the same person:
  the child's log, not the simple screen, and Meals open in that home (`mealsPlace` in
  `lib/server/meals.ts`, the rule `mealsGate` redirects by). Only the words reach the phone. A
  save on another phone shows on the Calendar's next load, not live; offline, it shows the
  meals as last loaded. Opening the Calendar runs `home_summary` as opening Home does: for
  anyone who may log, it closes overdue timers and writes Home's three audit rows (the log
  opened, and "added" twice: the summary's own check and the timer close), where it wrote one
  before.
- **What left**: "· Event" under an event of the kind Event (it said nothing; the other kinds
  keep their word). Nothing on Home's measured counts: the button has no words, and it is one
  tap target more in the header.
- **Measured** (6 December, both builds side by side; blocks · numbers · words · screens, at
  390 and 320 px, Home also at 360): Home's first screen is the same on both, 6 · 12 · 59 · 0.8
  for a parent, 6 · 12 · 59 · 0.9 for a carer in large text, 5 · 11 · 57 · 0.9 at 24 months:
  one tap target more and no word. The custody label is cut nowhere at 390 or 360 px; at 320
  px only where it does not fit ("with Dana" in large text, 1 px short; "who has Maya?"). More
  is unchanged (8 · 1 · 47 · 1.5; the carer 8 · 1 · 40 · 1.4) in its new order. The Calendar
  in the demo home goes from 4 · 10 · 47 · 1 to 4 · 11 · 56 · 1.3 (the carer in large text
  1.4): four meal rows and one more day label. At 24 months it goes from 4 · 2 · 16 · 1 to
  4 · 2 · 33 · 1 (today's three meals); with all seven days planned at three meals, 4 · 7 ·
  145 · 1.8 at 390 px (2.2 in large text; 2.4 at 320 px, 2.7 at 320 px in large text). With
  four meals every day, the most a plan holds, it reads 159 words and 2 screens at 390 px,
  over 150: the plan screen itself reads 125 words and 2.5 screens for that week. That is the
  list exception, as for numbers: each line is one planned meal in the family's own words.
  Speed check: the Calendar's database calls 5 → 6 of 6 (`home_summary`, for the full-screen
  family only), its JavaScript 827 → 828 kB of 870; Home (9 of 10), More (4 of 5) and the plan
  (3 of 4) unchanged.

### Round numbers (4 December)

A medal is for pumping and a cheer needs a sender. This is the log itself noticing: one of
her own totals has passed a round number. "1,000 feeds", on the slim line over the tab bar,
once.

- **What she sees**: the slim line, a star and the words; behind it a card: "Since Mia was
  born", the number and its name in the words of the effort screen ("50 hours at the
  breast", "25 litres pumped", "500 diapers"), "Counted from what was saved under your
  name.", and one button, "Lovely". Confetti, as a medal has; none for someone who asked for
  less motion. Opening it is seeing it; the × is "not now" and marks nothing. Once open, the
  card stays until "Lovely" whatever Home is drawn with behind it (a save going out, a badge
  that save wins, a cheer arriving): it is already marked seen, and it comes once. The lines
  keep their place behind it, so a cheer read earlier in the visit is not offered again when
  it closes. The line's
  words are the whole announcement, so they are never cut: on a narrow phone the longer ones
  ("10 hours at the breast" at 320 px) take a second line inside the same line's height.
- **A surprise, not a target.** Nothing is ever shown ahead of it: no "7 more to 1,000", no
  list of what comes next, no shelf of numbers reached. A number she can see coming is a
  goal; one that arrives is a gift.
- **Only numbers that cannot fall.** A total since the birth only grows, and a number once
  reached is kept even if entries are deleted later. That is why there is no weekly recap:
  a week's count goes down in a hard week, and she would be the one to see it.
- **Whose**: her own totals, exactly as "Since {Name} was born" counts them under You (one
  function, `private.effort_sums`, feeds both, so the two can never disagree). Hours at the
  breast and litres pumped are counted only for a member the home marks as breastfeeding: a
  father who saved her pump from his phone is not told he pumped ten litres. The mark is
  read again when a moment is handed out, so one noted while the mark was on him by mistake
  is not shown once it is off.
- **How often**: the totals are read once a day per member, inside `achievements_check()`,
  which Home already calls (no new database call). One moment a day at most, between 08:00
  and 20:00 at home, after any cheer and before a medal. The first time a member is looked
  at, everything her log has already passed is recorded as seen, but for one, the opening
  moment (hours at the breast first, then litres, feeds, diapers, sleeps, meals): someone
  with 1,240 feeds is not walked through 100, 250, 500 and 1,000.
- **The numbers** (`private.effort_steps()`, migration 7090): 100, 250, 500, 1,000, 2,500,
  5,000 and 10,000 for feeds and diapers; to 5,000 for sleeps and meals; 10, 25, 50, 100,
  250, 500 and 1,000 hours; 10 to 500 litres. Close together early, when a week is long.
- **Hers alone**: two tables with no grants (`effort_marks`, `effort_checks`); nothing is
  handed out, and nothing can be marked seen, while an admin views the app as her. Seeing
  one names its number (`effort_mark_seen(kind, value)`), so a Home left open on one phone
  cannot mark a newer number she has not been shown.
- Home's first screen is unchanged: the line is outside the page's flow, the same one line
  a cheer or a medal uses, never two.

### The small screens brought inside the budget (25 November)

Seven screens were over a budget or failed a phone check after the three redrawn ones; each
was mended to the rules above, with nothing new on any of them. As an admin at 390 px,
before → after:

| Screen | Blocks | Numbers | Words | Screens tall | Phone checks failing |
|---|---|---|---|---|---|
| More (`/me`) | 9 → 8 | 1 | 45 | 1.5 | tiny text → none |
| Display (`/me/display`) | 2 | 2 | 58 | 1 | small taps → none |
| Entry types (`/members/types`) | 3 | 3 | 152 → 105 | 2.5 → 1.6 | small taps → none |
| Create another home (`/me/homes/new`) | 3 | 0 | 468 → 50 | 1.2 | none (the count was wrong, not the screen) |
| Calendar (`/calendar`) | 13 → 4 | 16 | 68 | 1.1 → 1.2 | none |
| Play (`/baby/activities`) | 4 | 4 | 406 → 126 | 2.8 → 2.1 | none |
| Helper skills (`/ask/skills`) | 4 → 3 | 17 → 0 | 324 → 67 | 2.3 → 1.6 | none |

- **More**: Sign out is the last row of "You", with its icon, not a button of its own under
  the list.
- **Entry types**: the list comes first. "New entry type" is a fold under it; Edit on a row
  opens that type's form at the top. The open form for a type nobody asked to make was a
  third of the screen.
- **Calendar**: the fortnight is one white list. A day is a small label inside it over its
  rows, with a hairline between days. Something due (a vaccine, a medicine) is a row with
  its tinted disc and "Due" or "Overdue" under its name, not a yellow box between the
  cards. Numbers stay over (a list: each row carries its time). The next seven days' planned
  meals are one row a day, last in the day: the bowl and the meals in the plan's words ("This
  week's plan" under the first only), and a tap opens it. They are read from the plan on every load; the Calendar
  holds no copy (December, "The Calendar, one tap from Home").
- **Play**: the screen is every idea for the age, so a row is the idea's name with its tick;
  a tap opens how to do it, why it helps and the source. (The three-a-day card on the
  child's page left on 29 October; the code that drew it left now.)
- **Helper skills**: a row is the topic's name (and "always on"). When it is used, the ages,
  the version and who saved it are in the form the row opens. The guidance on what a skill
  may hold sits beside the field it is about.

### More than one child (December)

A home with one child sees none of this: every control, word, prop, cookie and call below sits
behind two or more children (`manyChildren(me)`, `lib/names.ts`), and `lib/no-first-child.test.ts`
fails a screen that takes the first child by position.

- **One child on screen at a time.** The phone keeps the child it shows in the `elnunu_child`
  cookie (`lib/child-cookie.ts`); `meOnce` adds `me.shown`, and every screen reads the day
  through `homeSummary()` (`lib/server/child.ts`) for that child. A stale or another home's id
  shows the first child.
- **The switch is the title.** On Home, the child's page and the quick feed and sleep screens,
  the child's name in the heading opens a short list of the other children, each a button (a
  POST to `/api/child/switch`, never a link). On Home each row carries one state line ("fed 3 h
  ago · asleep 40 min"). Nothing else on the screen grows.
- **A screen that changed child elsewhere** (another tab, another phone in the same session)
  reloads once when it comes back to the front, unless a sheet or a half-filled form is open; then
  one line says "This screen is Maya's." with "Show Adam" (`components/ChildBind.tsx`).
- **Names where a slip is possible.** Sheet titles read "Feed · Maya", save buttons "Save for
  Maya", messages "Maya: feed saved.", the medicine button "Given to Maya". A queued entry keeps
  the child's name for the waiting and failure lines; it is never sent.
- **The wrong child, fixed in one tap.** After a quick save, "It was Adam" moves the entry
  (`care_entry_move`); an entry's edit screen has "Move to Adam".
- **Home's one alert covers every child**, name first ("Adam: a vaccine is due"); twins due the
  same visit share one line ("Maya and Adam: vaccines due"). It sits in the queue where the
  child's own would: overdue first, due after.
- **The hand-over**: after "I have Maya", "Adam too ›" (also on the night notice).
- **Typed logs** (`lib/assistant/quick-who.ts`): a name saves for that child; no name asks
  "Whose?" with the names as buttons, and nothing is saved until the tap; two names, sleep for the
  child not on screen, or a mixed-age home's other child go to the helper.
- **Stays with the first child in this version**: the story, the pushes, the night ask and the
  morning line, effort and round numbers.
- **Adding a child** (parents only; `/members/children`, `components/ChildrenForm.tsx`). The
  one new thing a one-child home shows: an "Add a child" row on Members for parents, first in
  the settings list, beside "Add someone". Carers see no row and are sent away from the address.
  The screen: the children in order, each "Girl · 6 months"; with two or more each row is a tap
  ("Put away" on the right) that opens one red-edged card, "Put Adam away", where the button
  waits until the name is typed (any case); the add form (name, born, girl or boy) under it, gone
  at four children with one line saying why; and "Put away:" rows, each "Bring back". Every
  refusal is one plain sentence, the database's own words (`lib/children-form.ts`). After each
  change the page is drawn again, so the switch appears on Home or goes.

  Measured 9 December, production build in screenshot mode, Lana's demo home, as Mido and Dana:

  | Screen | Blocks | Taps | Numbers | Words | Screens tall | Phone checks |
  |---|---|---|---|---|---|---|
  | `/members`, main | 4 | 10 | 1 | 55 | 1 | none failing |
  | `/members`, with the row | 4 | 11 | 1 | 58 | 1 | none failing (390 and 320 px) |
  | `/members/children`, one child | 3 | 4 | 1 | 17 | 1 | none failing (390 and 320 px) |
  | `/members/children`, four children | 3 | 5 | 5 | 37 | 1 | none failing (390 and 320 px) |

### The landing page (`/welcome`)

What someone who is not in a home sees at elnunu.com (signed out, `/` goes there; deeper links
still go to sign-in). Since 7 December (Mido: "forget the design rules, they're limiting") it is
exempt from this document and from the app's tokens: it has its own look in
`app/welcome/welcome.css` (since 8 December the colours of the logo: cocoa, ivory and caramel; its
own dark variant), scoped under `.welcome` so none of it reaches the app. Only the mark and the
name are shared. Hero with three phones, a strip of facts, the features as a grid of cards (the
four small ones swipe sideways on a phone), how it works with the three roles (each card with
one of the app's line icons: heart, people, clock), what it keeps as
the baby grows, privacy, and a closing band. Two buttons only, the same two everywhere: "Start
your family's home" and "Sign in". Motion is CSS only and off under reduced motion;
`components/Reveal` fades a block in as it scrolls into view.

The phone pictures are real screens taken in screenshot mode on a made-up family (Mia, Sara,
Omar), never the live family. Retake them when a screen they show changes: rename the demo
family in a copy of the database, shift the demo day so it ends mid-afternoon, and match the
server and browser clocks (`scripts/fake-clock.cjs`, Playwright's `clock.install`). The
hero's background is drawn in CSS with the bear large and faint behind the phones; the page
has no generated pictures. The page still adds no health text (`docs/HEALTH_CLAIMS.md`).

## The parts to build with

Use these; extend one before adding a new one, and add any new one here.

| Part | Class or component | Use it for | Rules |
|---|---|---|---|
| Page header | `PageHeader` | The top of every screen | Title alone on its line; subtitle and any action on the line under it. The back arrow goes back to the screen the person came from in the app (`BackLink`, `lib/nav-history.ts`); `back` is only where it goes when the screen was opened from outside (a push, a link, a reload). A title says what the row that opened it says ("Doctor", "Vaccines"). |
| List row | `.row` in a white `ul` | Any set of like things | First line what and when, second line muted detail, number on the right. |
| Sheet | `Sheet` (`.sheet`) | Logging, editing, choosing | Opens from a tile, a row or the bottom button; Escape or a tap outside closes it; Save at the bottom says what is missing. |
| Bottom button | `.bottom-action` around a `.btn-lg`, or a pair of them | The screen's one main action; on Feeds, Sleep and Meals the logging (6 December): Breast \| Bottle, the running feed \| Done, Asleep now \| Earlier, Log it \| Something else | Last thing on the page; held just above the tab bar while the page scrolls; on a short screen it rests at the bottom by the thumb, not mid-screen (13 November: Milk, the nanny's Today). "Saved" and Undo show just above it; its sheets open over the screen. |
| Log row | `.log-row` in `LanaNow` | The four things logged most; on This week's plan, today's meal that waits | Icon, name, how long ago and one detail; a round `.round-go` on the right, sized in rem so large text grows it; the row opens its sheet. Solid ▶ and the dark ■ (`.round-go-stop`) act at once; a soft ＋ (`.round-go-open`) opens the sheet. On the plan a solid ＋ saves the planned meal in one tap. Tint = the feature. |
| Big timer | `.big-timer` | Start or end something now, in a timer sheet | One per sheet, 188 px round, tinted; clock times for "it already happened" under a `.divider-label`. There is one Sleep timer (`LanaNow`'s), in Home's Sleep sheet; the Sleep section starts and stops it from its bar, and its Earlier opens the sheet without the round button. |
| Segmented control | `.segmented` | Two ways of the same entry (Breast / Bottle); two sections that are one place (`SectionSwitch`: Feeds / Sleep; `FeedingSwitch`: Milk / Meals) | Two or three words; the chosen one raised. Made of links when it changes the page. |
| Pager | `Pager` (`DayPager` for days), `DaySwipe`, `lib/day-nav.ts`, `stretchNav` in `lib/leaps.ts` | One of a row of screens: the day a section shows, the stretch Week by week shows, the day on the child's Today tab, the chart Trends shows | A name over a smaller line between two arrows; a swipe does the same; the arrow at either end is faint and does nothing (the child's Today tab has no first day). Which one is in the address (`?day=`, `?stretch=`, `?d=`, `?chart=`); the one the screen opens on has none. A step replaces the address, so the header's Back leaves the screen in one tap. |
| Day bar | `DayBar` (draws with `SleepBar`) | One day from midnight to midnight on a section | Sleep and feeds on one bar; `lead` says which the screen is about and draws the other faint. No numbers on it: the times are in the list. Not on Home. |
| Stop button | `.btn-stop` | Ending a timer from a wide button | The dark square's colours, the same on every screen; start wears the feature's own colour. |
| Nap window | `HomeState`, `napWindow()` | The next nap while she is awake | A clock-time window, a bar, one line. Only on Home. From 12 months only while a nap is expected (`topCard`). |
| Week columns | `WeekColumns` | The shape of a week | Seven columns, midnight at the top; a column is one tap target. |
| Log form | `EntryForm` (`/baby/log/…`, `/baby/entry/…`) | Anything less common than Home's rows, and editing in full | One card, a row per question, the When line first; two or three answers as a segmented control, a question with one possible answer not asked; photo and note in a second card; Save as the bottom button; Delete a word that asks twice. No helper button on it. The child's day (`/baby/day`, `DayForm`) is built the same way. |
| Edit sheet | `EntrySheet` from `EntryList` | Changing or deleting an entry | Time picker, end chips, field chips, Save, Delete with a second tap. |
| Stat strip | `TodayStrip` (Home), `DayStrip` tiles (the child's page) | A day's sums | Four at most, a dash for none. Home's: naps, feeds and diapers as plain counts, the first two linking to their sections; from 12 months only the kinds the family logs. |
| Sleep today | `SleepDay` | The day's sleep on the child's Today tab | Headline: what she is doing and since when (woke at 07:10, awake 2 h; nap since 13:00). One bar from midnight: the night she woke from, each nap, where now is. One line of sums. The naps' times stay in the list. |
| Notice | `.notice`, `.notice-warn` | The one Now item | One sentence and at most one button. One on screen; the rest wait behind **More** (`NowMore`), a sheet that lists them. |
| Fold | `Fold` | Something useful but not now, on a deeper screen | Closed by default. Never on Home. Whatever is inside sits flat: no card in it. The title keeps its words and the grey hint is cut first. `flat` makes folds the rows of one white list (the child's page, 25 November): the row wears its colour on its disc, not as a bar, and only red still crosses the row. A row among links that opens where it stands is `details.row-fold` (About her, "What this age brings"). |
| Chip | `.chip` | A choice among a few | 44 px tall, one line, a word or two. |
| When | `WhenChips` | The time of anything logged | One line until tapped; clock times on a ten-minute grid, then the picker. On a screen (`short`): one row of the three latest times and "Other". |
| Pill | `.pill` | A state beside a headline | "use first", "short", "expired". One line. Not for numbers that are fine. |
| Cheer sheet | `CheerSheet`, opened by `CheerButton` or the night sheet | Sending a cheer | Three set lines, one tap each, or 80 characters of the sender's own. A door is a few words on a line that already names what was done, 44 px tall, never a block of its own. |
| Slim line over the tab bar | `Celebration` (`.celebrate-peek`) | Something given to this person: a cheer, a round number, a medal | One line whatever waits: cheers, then a round number, then medals; × is "not now" and marks nothing; it steps aside for a sheet or the keyboard. Outside the page's flow, so it is not a block. |
| Tick | `.tick` | Marking a thing done (Activities, the bag list, For you) | 44 px round; an empty ring until done, then a filled disc with a tick. On For you the whole row is the tap target and the ring is drawn inside it (`data-on`). |

## Colour, type and space

- **Tokens only.** Every colour comes from `app/globals.css` (light, dark and night all
  carry the same names). No hex values in components.
- **Text on a tint uses that tint's `-fg`.** Check every new surface in the night theme:
  pale text on a pale chip (a yellow banner, a green pill) disappears there. Contrast at
  least 4.5 : 1 in all three themes.
- **Three text sizes per card**: the headline (1.25 rem bold), the body (1 rem), the small
  muted line (0.85 rem). Screen titles use the display font; nothing else does. A card's
  headline is `.card-head`, one class, so no card sets a size of its own (the day cards and
  the fridge tiles carried 1.5 rem until 25 November, the pumping goal and "A usual day"
  1.875 rem).
- **Space, not boxes.** 20 px side margins, 16 px between blocks, a hairline between rows.
  The margins are one rule on `main`, and were 16 px until 25 November. Eight pixels less
  for every screen: at 390 px nothing changed in the phone checks, at 320 px five short
  labels broke in two and were mended where they stood (Feeds' two buttons say "Breast" and
  "Bottle"; a medicine's Given button sits under its name; "All 3 given" in the vaccine
  book; "Who's home Thursday?" among the helper's suggestions). After a change to margins or
  type, sweep at 320 px as well: `AUDIT_W=320 node scripts/ui-audit.mjs`.
  The audit counts labels that break in two, not lines cut with "…", and the margins cut a
  letter off a few of those at 360 and 375 px in large text ("Tell me what happene…"). So the
  bars that hold one line gave the 8 px back inside: a log row's left padding and its gap, the
  Tell me box, a fold's bar, and the gap in an entry's and a member's row. The four things
  fixed over the page (the "heard" toast, the badge line, the helper's button, Home's "who
  has her" menu) write the margin again, as 20 px: change them with it.
- **Large text** (More → Display, on by default for everyone but admins) makes
  the root 19 px instead of 17, so every rem grows, sheets included. Until 13 November it only
  reached the shell's own text and left titles, folds, buttons and sheets at normal size.
- **Every rule in `app/globals.css` sits in a layer**: element defaults in `@layer base`, part
  and feature classes in `@layer components`. A rule outside the layers beats every Tailwind
  utility on the element whatever its specificity, so `p-0`, `text-sm`, `min-h-[60px]` or
  `ring-2` written on a card or a button silently did nothing: More's photo, the bottle amounts,
  the "When" line and two dozen list cards broke that way until 13 November. Only the print rules,
  the iPhone no-zoom rule and the screen states (a sheet open, the keyboard up: they must beat
  the utilities on what they move) stay outside, on purpose.

## Numbers, times and dates

- Durations: "45 min", "1 h 20 min", "3 days left". How long ago, from six hours on, in whole
  hours ("15 h ago"), so a row's detail after it still fits at 320 px. Never "5.7 h", and never more than 120
  minutes written as minutes (`fmtDuration` in `lib/time.ts`).
- Counts are whole numbers; a per-day average keeps one decimal at most ("1.4 a day").
  Never print a raw computed number.
- **One feed** (9 December, Mido): a feed logged within 30 minutes of another is the same
  feed: the left side and then the right, a breastfeed and its top-up, a bottle given in two
  goes. Every count of feeds goes by it (Home's strip, the day's cards, the week, Trends, the
  story, the export, the handover, the guide's "feeds since 07:30 yesterday", the helper, the effort
  totals). The 30 minutes run from the end of the one before (a bottle, a feed still running
  and a timer the app stopped end where they start); a feed belongs to the day, and is the
  kind, of its first entry. The entries stay as saved, each in the day's list and each a tick
  on the bars, and millilitres, minutes and sides are summed over all of them: a top-up
  reads "60 ml by bottle · 1 breastfeed". The rule is `lib/feeds.ts` in the app and migration
  7110 in the database, and the two must say the same. When the next feed is due still goes
  by the last entry alone.
- Times: 24-hour, the household's time zone. Today and yesterday by name ("today 08:00",
  "yesterday 23:10"); older as "Sat 19 Sept".
- Nothing logged: a dash ("—"), not "0 min" and not a sentence. From 12 months a kind the
  family does not log at all (milk, diapers) is left out, not shown as a dash or a zero.
- No charts on Home. Elsewhere a chart answers one question, has a title that states the
  answer, and labels itself in words, not a colour legend.

## Before a change to a screen merges

1. Run the screen in screenshot mode (root `CLAUDE.md`, "The app") and
   `node scripts/ui-audit.mjs <route>`; the PR body gives the before and after numbers and
   the phone checks.
2. Look at the light and night screenshots at phone size. Hold the phone in one hand: can
   the thumb reach what is tapped most? Read every word out loud as the grandmother would;
   cut what she would not need.
3. Check the screen as an admin, a carer and a brand-new family with nothing logged
   (empty states say one plain sentence and offer the first tap).
4. Say in the PR which block was removed or folded for each one added. A screen does not
   grow without something leaving it.
