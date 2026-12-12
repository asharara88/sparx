# Handover: elnunu

Written 21 October 2026. Everything a new person (or a new session) needs to pick
this up. Read `../README.md` for setup steps and `BRAND.md` for the look; this file
is the state of play and the things only someone with the accounts can do. An agent
session reads the repo root's `CLAUDE.md` first: the working rules (branches, reviews
and their cost, checks before a push, database conventions) and the live facts.

## What it is

A private app for a household's day: the baby's log (feeds, sleep, diapers,
growth, medicine), who is home, the helper, the milk stash, and a Claude-powered
assistant that answers questions and proposes entries. In the first household five
people use it: two parents, two grandmothers and the home carer. It is a Next.js 16
PWA on Vercel with a Supabase Postgres behind it. It is not a product with sign-up or
marketing; it is one deployment per family. Since migration 3500 the code knows no
family: a household (its name, members, the child) is written to its own
Supabase project by `scripts/setup-household.mjs` from a `household.json`, and every
screen takes the names from the data. A second family gets its own Supabase project
and Vercel project from the same repo (README, "A copy for another family").

## Where everything lives

| Thing | Where |
|---|---|
| Code | `asharara88/sparx`, folder `family` |
| Hosting | Vercel project `sparx-tsom`, team `ahmedmsharara-4731s-projects`, root directory `family` |
| Address | `https://elnunu.com` (attached in Vercel; `sparx-tsom.vercel.app` still works) |
| Database | Supabase project `home`, ref `qjqekazawirrpwnwgbhd` |
| Migrations | `supabase/migrations`, 68 files, applied in filename order |
| Brand page | https://claude.ai/artifact/9nf3jNvH7sNWoF34YTPZcA |

## How changes reach production

1. Branch from `main`, change files under `family`, open a pull request.
2. Vercel builds a preview; the `family` GitHub check runs the typecheck, the unit tests
   and the whole migrations folder plus the database checks against a fresh Postgres.
3. Merge to `main`. Vercel deploys production.
4. On that same push the **Supabase GitHub integration** applies any new file in
   `supabase/migrations` to the live database. The check is called
   *Supabase Preview*. Watch it: a green merge with a failed Supabase check means
   the code shipped and the schema did not.

The repo root has a `supabase` symlink pointing at `family/supabase`. The
integration only reads the root path, and this is what makes it find the right
migrations. Do not replace that symlink with a directory.

## Database shape, in one paragraph

One deployment holds many homes (migration 3900, `docs/MULTI_HOME.md`): `household`
has a uuid id and many rows, every home-scoped table carries `household_id` with a
restrictive row-security policy on top of its permission policies, and the helpers
definer functions trust (`private.subject_module`, `entry_module`, `default_subject`,
`admin_names`, `subject_names`) answer only for the caller's home. Every definer
function belongs to `app_rls`, a role row security applies to, so a function cannot
reach another home by accident (4000); backups, push notifications and the photos
bucket are per home, and the roles, matrix, entry types and helper skills every home
shares change only from the first home (4100). One account can be in several homes,
one member row in each; every request names the home its screen shows (the
`elnunu_home` cookie, sent as the `x-home` header by the browser client, the app's own
API calls and the server client) and the database refuses a named home the account is
not in, with the account's chosen home (`home_switch`; the switcher on the Me screen)
as what a request naming no home starts from (4300, 4500, 4700);
`household_create` makes a home, from the "Create your home" screen or "Create
another home"; an admin deletes a home by typing its name, and the file cleanup is
a retried job (`home_cleanups`, the daily cron).
Permissions are data, not code. `members` have a `role`, roles have rows in
`permissions` (module, action), and every policy calls `has_permission`. To give
someone access to something, insert a permission row; no deploy needed. Writes go
through security-definer RPCs (`care_entry_log`, `activity_tick`,
`assistant_brief_save` and so on) so the client never writes tables directly. The
baby's log is `care_entries`, keyed by `client_id` so a retry or an import can
never double-insert. `household.hidden_modules` switches whole sections off; it
is empty now that every removed area has left the database.

## State as of this handover

Done and live:

- All features through the Sprouty set (next nap, leaps, WHO growth curves, mood,
  activities, the monthly story), retrospective logging, entry checks, the
  assistant with skills and memory, push notifications, the daily cron.
- The helper's memory, second pass (2 November, migration `…5600`): memories about the
  home, the child or a person, with expiry and editing; suggestions the helper draws from
  a saved chat (on by default since 2 November; `ASSISTANT_REMEMBER=0` switches it off;
  one Haiku call per chat read); the situation block grew (awake since, last diaper, last night, the usual day,
  who is in the house); earlier turns carry each card's outcome and a long chat's cut
  part comes as a digest. README, "Memory" and "Context", has the detail.
- Age stages (7 November, migration `…5800`): the app grows with the child. A Meal entry,
  Home's fourth row from 24 weeks, a food card on the dashboard, nap counts against what is
  usual, feed gaps and warnings by age, pumping that fades two weeks after it stops. Lana
  reaches 24 weeks on 20 November and 6 months on 5 December. README, "Age stages".
- Sleep and Feeds sections (7 November): `/baby/sleep` and `/baby/feed` gather all of each
  (now, today, last night, every entry of the week to fix, the week against her age); every
  lilac or pink card leads there. Times can be typed anywhere ("2130"), and sleep is lilac,
  feeds pink, everywhere.
- Home is the dashboard (7 November, Mido's ask; the dashboard was 3 and 4 November). The
  first screen: state card, a strip of the day's four numbers (woke, naps against usual,
  feeds, diapers), one alert (the guide's top tip among the candidates) and the log rows.
  Below the rows: sleep today, feeds today, food once she eats, pumping while it goes on.
  `/baby/dashboard` sends to `/#today`; Milk's Pumping row goes there too.
- Branding as elnunu: the teddy bear logo, cocoa and ivory across the app and the landing page since 8 December (`docs/BRAND.md`), self-hosted fonts, icons and manifest.
- The full Lovable history, 5 June to 20 October, imported as real entries
  (migration `…3200` at the time; the data is in the project and its nightly
  backups, the file is now a stub). The family's earlier playground app can be closed.
- Shopping switched off for the household (migration `…3300`), and on 22 October
  its code (the list, the staff's running-low requests, receipts, the cart
  hand-off, the assistant's shopping tools) taken out of the app. The carer's
  `/send` screen is now "Today": clock-in and the day's events. Later that day
  the tables and functions were dropped too (migration 4600, rows archived).
- Fanta the cat, the house (tickets, appliances, contractors) and the Home Assistant
  hub are **deleted from the app**. The app is baby care only. The house's and the
  hub's tables are dropped (4600) and so are the cat's subject, entry types, entries
  and the routines feature only it used (4800); every row is archived.
- elnunu.com attached. CI runs the database checks on every pull request.
- Timers go through the offline queue; one open timer per type; custody expires
  after 12 hours (migration `…3400`).
- Any household: the first family's rows were taken out of the migrations (members,
  the child, the doctor, the history, the shopping list, routines) and the
  schema seeds only shared data. The live project still holds all of it, because
  those migrations had already run there. Editing applied migrations is otherwise
  never done; this was the one deliberate exception, to get personal data out of
  the repo. Git history still contains the old files: if the repo is ever shared
  with another family, rewrite history or start a fresh repo.
- Many homes in one deployment, phases 1 to 5 (migrations 3900 to 4300,
  `docs/MULTI_HOME.md`): scoping, the create-home screen, the definer audit,
  per-home backups, pushes and photos, one account in several homes, deleting a
  home. The live project holds the first family as its one home, the platform
  home.
- The setup script checks the whole file before writing anything, matches members
  by id, then e-mail, then name, and never relinks an account by accident
  (`lib/setup/plan.mjs`, unit-tested; `household.example.json` documents the keys).
- A timer ends once under a row lock; End on the phone stops the model on the
  server; the helper's spoken readback is in the member's language with the day;
  the wake-up eval checks the record.
- Google sign-in: "Continue with Google" on the login and invite screens
  (`components/GoogleButton.tsx`, through `/auth/callback` like an e-mail link, so invites
  apply). Works once the Google provider is on in Supabase (README,
  "Auth settings"); until then the button says so. Not to be switched on before
  "Confirm email" is on (Open, below).
- Sign in with a text and passkeys (12 December; Mido turned both on in Supabase, Twilio for
  the texts). "Continue with your phone" (`components/PhoneSignIn.tsx`, `lib/phone.ts`: a number
  without a country is a UAE one) makes accounts with no e-mail: "Signed in as" shows the number
  (`accountLabel`), the password step signs in with the phone (`lib/password-step.ts`). Passkeys:
  added and removed under More → Sign-in (`components/PasskeyCard.tsx`), offered on the login
  screen in the e-mail box's autofill and by a link (`lib/passkey.ts`). The cost guards for texts
  (Twilio geo permissions, Supabase's SMS rate limit) are in the README, "Sign in with a text".
- Dependencies: a weekly audit workflow at the repo root checks this app and opens
  an issue when something is found; what was upgraded and when is in
  `docs/SECURITY_UPDATES.md` (repo root).
- Rewards (26 November). Step 1 (`…6900`): every save gives a soft buzz and a tick, and a
  pumping run forgives one day off a week; the app never says a run was lost. Step 2
  (`…7000`): a cheer from one member to another (`cheers`, `cheer_send`, `cheers_seen`),
  shown once on Home on the medal's slim line, and a night a parent may choose to share
  (`night_shares`, `me_night_share_set`): the other parent's Home says "… was up twice in
  the night" until noon, with one tap to take the child and one to cheer. Off until she says
  yes on her own phone; both admins start unasked. Her answer is hers alone to set and to
  read (its own table, no direct access, no audit line), and a yes holds only for the parents
  her screen named when she gave it. The same migration stops a signed-in role from
  re-pointing a member row's account (`members_keep_account`): until then an admin could
  have signed in as any member of the home. Nothing was added to Home's
  database calls: both ride in `achievements_check()`. The rule and its hours are constants
  in `lib/nights.ts`; the whole of it is in DESIGN.md, "Cheers and shared nights". Effort,
  counted (28 November, `…7050`): "Since {Name} was born" under Achievements, plain totals of
  the care that was saved, the viewer's own and the home's and never another member's
  (`effort_totals`, `lib/effort.ts`), with a line on Home for three days at each monthly
  birthday. A breastfeed and a pump count for whoever saved them, everything else for whoever
  had the child (`attributed_to`, which `care_entry_log` sets from the "with ..." switch).
  For you (4 December, `…7080`): More → You → "For you", a member's own list of up to five
  small things, ticked on the days she does them (`self_items`, `me_self`, `me_self_add`,
  `me_self_remove`, `me_self_tick`; `components/ForYou.tsx`). Hers alone (no member id in
  any function, no table access, no list at all in "view as", no audit line) and today only:
  an earlier day's tick is wiped the next time she opens it, so there is no history to count.
  The screen reads the list again on arriving and when the app comes back to the front, and
  sends her taps one at a time, so it cannot show an old copy. Nothing on Home asks about it
  or reminds her. Round numbers (4 December, `…7090`): when one
  of a member's own totals passes a round number she is told once on Home's slim line ("1,000
  feeds"), after cheers and before medals (`effort_marks`, `effort_checks`,
  `effort_mark_seen`; the key `mark` in `achievements_check()`, so Home makes no new call).
  The totals are read once a day through `private.effort_sums`, which `effort_totals` now
  reads too. One moment a day, in the daytime; nothing is ever shown ahead of it. Both are in
  DESIGN.md ("For you", "Round numbers"). Left out after review, on purpose: "an hour for
  herself" (the app does not know who is free to take the child: presence is a label for the
  day, and the "with ..." switch would move 12 hours of care to someone who was never asked)
  and a weekly recap (a week's count falls in a hard week, and she would see it fall; every
  number the app shows as a reward only ever grows).
- Before other families join (December, `…7097`): the first home is stored
  (`private.platform`), not "the oldest by created_at", and signed-in users no longer write
  `household` directly (`household_save` runs as `app_rls`); an invite never deletes an
  account that signed in or is in any home; an e-mail on a member row links no account
  (the auth trigger does nothing, `link_current_user` only reads), and editing a member
  leaves the stored e-mail as it is; one account keeps at most 3 homes it started
  (`private.home_makers`) and starts at most 3 in any 24 hours, and everyone together starts
  at most 10 in any 24 hours (both day limits count `private.home_starts`, which a deleted
  home does not leave); signed out, only `member_invite_peek` runs, and neither the signed
  out nor an account in no home writes an audit row; a new function is no longer granted to
  anon by name, so its own "revoke execute ... from public" is now enough to close it to the
  signed out; it still needs that line. The helper's handover examples use the home's own
  names, the assistant eval runs only as members of the first home, and the daily cron runs
  the backup first and the pushes last (backup, file cleanups, timers, pushes). The backup
  stops starting new homes after 150 seconds and says how many were left
  (`lib/backup/budget.ts`), so many homes cannot stop the other jobs. It does the first home
  first, then one new home never backed up, then the homes that have a backup, longest ago
  first (so they take turns when not all fit in a night), then the other new homes (only one
  goes in front, so new homes cannot keep the others out); last come the homes with no
  finished backup that are more than two days old (tried, and did not finish). Each home lists its own
  photos in its own turn (its `home-<id>/` folder; the first home also what lies outside
  any `home-*` folder), so one home's folders cost only that home's turn, and the photo
  count in the report is the sum over the homes backed up. A home other than the first
  may use at most 45 seconds: past that it has failed and the next one starts (the first home
  is the operator's own and is never capped). A home whose
  backup fails or runs out of time does not stop the others (the job still shows as failed,
  with its error; a time-out's line names the home). With one home, as on live, there is no
  cap and nothing changes. On live, once the migration is
  applied, expect: `private.platform` 1 row ("Our home"); `private.home_makers` 0 rows and
  `private.home_starts` 0 rows (live's home was made by the setup script, not by Start a
  new home); `member_invite_peek` the only definer function anon may run; the policy
  `household_edit` gone.
- Feeding (30 November): the fourth tab is "Feeding" (it was "Milk"). Two screens that are
  one place: Milk (`/baby/milk`, unchanged) and Meals (`/baby/meals`, new: her meals a day at
  a time, a Log a meal button), with a Milk | Meals switch once the child eats. A home whose
  day says no milk is stored has the tab too, opening on Meals (`feedingTab` in `lib/day.ts`).
  Since 3 December: "{Name}'s foods" (her log, as facts) and "This week's plan" (by a parent, by
  hand, on the child's row: `subject_meal_plan_save`, `…7075`), with Log it on Meals.
  Since 6 December (`…7095`) a save says the days it read and the database refuses one that
  changed since, with the row locked, so two parents never save over each other unseen; the
  phone still reads the plan first, and both say "That day changed. Pick again."
  Since 4 December, **built and switched off**: the food guide by her age and her log, 23 meal
  ideas with how each is made, "Fill the week" (meals proposed for the empty rows, by rules, looked
  at before they are saved) and "To buy this week". No database change. It shows only when
  `MEAL_IDEAS` is set on Vercel (`parents`: a home's parents; `all`: everyone who sees the plan),
  from 24 weeks to 12 months. Since 7 December it is more careful behind the same switch, and
  nowhere less (`lib/food/names.ts`): only an allergen picked when a meal is logged counts as
  tried, and a food's name can only hold something back; a reaction counts against every meal that
  had not settled when it came; the three days between first tastes hold wherever the app proposes
  or offers one, under 12 months as the guide (the day's sheet and "Plan it" ask the page again as
  they open for a first taste, so her log is as it is now); a food the guide's "Not yet" list
  rules out is not brought back; a reaction the app cannot place holds every allergen; a planned
  meal a reaction rules out says "Rash on record"; and the guide and every idea say "Not yet read
  by a paediatrician." Every line of it is health text in `docs/HEALTH_CLAIMS.md` (34 rows since the new-food watch), which
  is the paper for the reader: the rules in plain sentences, 37 questions for the reader, and each
  row beside the pages another reading opened on 2 December (their addresses and its words, or
  "not opened"). The rows themselves were checked through a search, not against an opened page. On
  9 December Mido said the review of the 24 rows then on main is done; the rules, the questions
  and rows P25 to P29 came after it and **have not been read**, so the switch stays off until they
  are. Under `parents` a carer does not see a meal planned from an idea (question 22 there).
  Since 10 December (Meals PR 3, behind the same switch, migration `…7170`: the save takes the day the answer was built on and refuses it after the home's midnight): **Change the
  week**, a parent asks the helper in a few words to change the plan. One model call a tap
  (`/api/meals/plan/ask`, `lib/food/ask-run.ts`), booked like a question, no retry; the model
  answers only with numbers from a list the server made (`lib/food/ask.ts`), the server checks the
  week against Fill's own limits (`weekBreaks` in `lib/food/guide.ts`, shared with Fill) and shows
  the changed days; nothing is saved until the parent takes them, with Undo for 30 seconds. The
  round helper button leaves the plan while the button is there. Row P29 of the register.
  Open for Mido (decisions, none blocks the code): the round button leaving this screen; P29
  unread like P25 to P28; the "No fish" example against P7's once a week (question 27); the
  helper stricter than Fill (question 26: no button with a card allergy or an unplaceable
  reaction; a food moved only after a clean meal); the routing tier (`meal_plan`, standard when
  `ASSISTANT_ROUTING=1`); a paid trial of about ten taps before it goes live (it spends, so it
  waits for a yes); a daily ceiling for Our home. Tested: `lib/food/ask-run.test.ts` runs the route's own code
  against a stand-in model (one call, booked first, no retry), and `SCENARIO_IDEAS=ask
  scripts/idea-scenario.mjs` taps it through on a production build against a stand-in on
  127.0.0.1. Not yet run: the speed check.
  Since 10 December, **built and switched off on its own switch**: the **new-food watch**
  (`FOOD_WATCH=1`, and it needs `MEAL_IDEAS` as well; migration `…7210`; `lib/food/watch.ts`).
  After each food new to a baby under one, a short checklist for 3 days on Meals (a row in place
  of "New this week", and its sheet) and Home (three Now lines): a parent or a carer ticks
  "Nothing seen" at each check (2 hours after, 18:00 that day, 18:00 on days 2 and 3) or taps the
  sign seen, which is saved as the meal's reaction, timed when it was seen, with a line in its
  note (`subject_food_watch_mark`; a trigger keeps that record on an edit that keeps the
  reaction). A parent marks the food watched once the 3 days are clean ("It is not an allergy
  test."). With it on, the plan holds the next new food back (one every 3 days; "Reaction
  logged: ask the doctor." for 3 days after a sign) and Fill and Change the week follow.
  Carers see it, on purpose (rule 10 of the register): they are often the ones with her.
  Choices taken: the 6 December spec's defaults (3 days, the check times, the stricter line after
  an early sign). Rows P30 to P34 of the register, unread; questions 28 to 37 for the reader.
  Known gap: a check due for a child not on screen shows on Home only when the switch is turned
  to that child (question 32). A sign saved with no signal is kept on the phone and sent later.
- Past photos (9 December, `…7135`; first merged as a second 7130, which live skipped, so renumbered): a parent adds photos from the phone's library under the
  Log menu, "From earlier", "Photos from your phone" (`components/PastPhotos.tsx`, up to 20 at
  a time). Each goes on the day it was taken (the file's own time, else one the parent sets).
  They are child photos (`attachments` on `care_subjects`, `child_photo_add`), not log entries,
  so no count, cheer or "Days of care" sees them. They ride on `care_entries_list` as
  `moments` (no new call) and show as one row per burst in the day's list
  (`lib/moments.ts`, `components/MomentSheet.tsx`). Step 3 rules who sees them.
- What to Expect, step 1 (9 December): the heads-up. Four days before a tough stretch of the
  weeks calendar (`lib/leaps.ts`, eleven of them after the first week) a parent gets one push
  with the morning job (`lib/push/cron.ts` 2d, key `stretch:<child>:<week>`, once) and Home
  shows the same stretch until it begins (`app/(app)/page.tsx`, behind the day's asks, ahead of
  the offers). The calendar's words as written; the one new line is `TIMING_VARIES`. Off unless
  `STRETCH_HEADS_UP` is set (`platform`, then `all`; `VERCEL_ENV.md`). Not yet: a parent's own
  off switch (built 10 December, migration 7200; see below), a home's own morning time (the job runs
  at 02:55 UTC for every home), the push for a second child (the job reads the first, as the
  story does; Home follows the chosen child), and early babies (step 4 of the spec).
- What to Expect, step 2 (9 December): started and ended. On a stretch's first day Home shows
  "Week 16 began today · usually 5 weeks" (and, for the three stretches with a likely first,
  sitting, crawling, first steps and words, a line to catch it with a photo); on the day after
  its last, "Behind you now". Every stretch, tough or quiet, but the first week. Home only,
  never a push; both read only the age Home already has. The Week tab's helper fold shows the
  stretch that ended this week beside the Sunday note, and a stretch behind her on Week by week
  gains "In those weeks": the firsts logged then, with their photos, and up to six other
  photos (one `care_entries_list` read, on that card only). Same switch, parents only on Home
  (`lib/stretch-heads-up.ts`: `stretchStarted`, `stretchEnded`, `stretchEndedThisWeek`,
  `catchLine`). New words: the two notice lines and `catchLine`, none of them health text.
- What to Expect, step 3 (10 December): reassurance, earned by the log. Inside a tough stretch
  whose own words are about sleep (weeks 13, 16, 31, 37, 49, 57 and 92), three or more nights in
  a row up to this morning, each fully logged (a sleep starting 18:00 to 06:00, all ended, the
  last after 04:00) and each under the low end of the usual night for her age (`lib/norms.ts`):
  Home shows "3 shorter nights · Fits this stretch", opening her stretch's card, where a card
  says "Three shorter nights in a row. That fits this stretch. It usually passes." (the spec's
  own words) with "When to call" under it. Fine nights, a gap in the log, or the same nights
  outside such a stretch say nothing. Hidden while the guide's red or yellow tip is on: urgent
  stays apart from usual. Home reads nothing new (its week); the card reads the last week once,
  only on her own sleep stretch. Its own switch since 10 December, `STRETCH_REASSURE`, on top of
  `STRETCH_HEADS_UP` (`lib/stretch-reassure.ts`, `reassureOn`), so it can wait for the pilot's real
  logs while the rest of What to Expect goes on. Not yet: feeds (a
  growth spurt's cluster feeding), and a run that ended before this morning.
- What to Expect, step 4 (10 December): a baby born early. "Born at" on the child's card
  (`profile.gestation`, free text: "34 weeks", "34+2", "34w 2d") under 37 weeks moves the weeks
  calendar to the due date (40 weeks): six weeks early, every heads-up, started and ended notice,
  the reassurance's stretch and usual night, and Week by week's week ("Week 10 from her due
  date") come six weeks later. Before the due date she is in no stretch. Term, empty or words
  it cannot read keep the birth date. `lib/leaps.ts` `calendarFrom`; vaccines, the guide, the
  day's plan and the helper still go by the birth date (the spec leaves the helper alone).
- What to Expect, step 5 (10 December, `…7180`): the monthly outlook, one story per child. On a
  month birthday the story's last part becomes "The month ahead": the stretch she is in and every
  one starting within 31 days (her calendar age, so an early baby's too), tied to her own last
  four weeks of sleep, naps, night wakes and feeds against the usual range for her age where the
  log shows something (`lib/stretch-outlook.ts`). Fewer than 10 logged days: the general version.
  No new health text: the calendar's words and `lib/norms.ts` only. Stories are now kept per
  child (`assistant_briefs.subject_id`, one per member, day, kind and child; old stories belong to
  the first child); the story page takes `?child=`, and the morning job writes and pushes the
  story for every child on its month birthday (key `story:<child>:<month>`). Same switch: off,
  the story is the old one and only the first child has one. No new screen, notification kind
  or database call on an everyday screen; one model call per child per month.
- What to Expect, her own off switch (10 December, `…7200`): `members.stretch_notices`, on by
  default. A parent turns it off under Me, Notifications, "Tough stretches" (shown only to a
  parent, not in "view as", and only where `STRETCH_HEADS_UP` is on). Off: no heads-up push from
  the morning job and no stretch notice on her Home (heads-up, started, ended, shorter nights).
  Week by week, its cards and the monthly story stay: she opens those herself. Her own switch:
  `me_stretch_notices_set(p_on)` takes no member id and refuses "view as". me() carries it, so no
  new call (`lib/stretch-heads-up.ts` `noticesWanted`).
- Photo moments, phase 2 (12 December, `…7240`; Mido's brief of 7 December): the gallery.
  About her → Growing → **Photos** (`/baby/photos`, shown to whoever may view photos). Months
  (her month of life, Story's count, with its dates; calendar months with no birth date), Kinds
  (Firsts first, then each kind by how many photos, then "Other photos": past photos kept on the
  child), Hearts. A month or a kind opens a grid of its photos; a photo opens large in a sheet
  with what, when, her age and who added it, Save where the photo rules allow it, and "Entry".
  A parent's heart (`photo_heart_set`, parents only, not in view-as; `photo_hearts`, one per
  photo for the home) is the shortlist phase 3's collages will draw from. One call lists the
  child's photos (`photos_gallery`, security invoker, so the 7140 rules decide what is listed;
  at most 2000, newest first) and one storage request signs the small pictures on screen.
  Not built: phase 3 (collages), the "moment" entry from a photo taken with no entry open, the
  nanny's "same day" limit on deleting her own photos. Found on 12 December: since 7230 a nanny
  is a family carer, whose photo default is every photo with Save; the brief's default for a
  nanny is the days she logged without Save. On live Lilly has no rules of her own, so she sees
  every photo; a parent sets hers under Members (Mido's call).
- Photos, step 3 (9 December, `…7140`): who sees what. A parent sets, per person, on their page
  under "Photos": every photo, or the days they logged (their own photos and those of any home
  calendar day on which they logged or were named on an entry), and whether the app offers
  Save. Defaults by role (`lib/photo-rules.ts`, `private.photo_scope()`): parents and relatives
  every photo and Save; the helper and the babysitter their days and no Save. A parent's rules
  cannot be narrowed. Enforced in the database: a restrictive select policy on `attachments`
  (`private.photo_visible`) rules the log's and the child's photos, and `photos_read` on storage
  reads a file under an entries folder only through a row the caller may see, so no link is
  signed for a hidden photo. Someone taken out of the home sees none from that moment. Only a
  parent changes the rules (`member_photo_rules_save`; a trigger refuses a direct update).
  Save is only what the app offers: a phone can still keep what is on its screen.
- Photos, step 2 (9 December, `…7120`): capture. One small camera icon (`components/PhotoButton.tsx`)
  in the quick sheets Home's rows open and in the entry form, with "Library" beside it; never
  on Home's first screen, never a step. A library photo offers its own time (read from the file
  on the phone, `exifTakenAt` in `lib/jpeg.ts`) and the member taps Use or No. The entry is
  saved first; the photo is redrawn, kept in IndexedDB (`lib/photo-queue.ts`; the entry queue's
  localStorage cannot hold pictures) and sent by the same `OfflineFlusher`, entries first.
  `entry_photo_add` names the entry by id or by the client id it was saved with, answers
  "not_yet" until a queued entry has arrived, and adds the same file once however often it is
  asked. A 320 px small picture goes up with each photo; `care_entries_list` carries each
  entry's photos, and the day's list signs its small pictures in one storage request, only
  when the day has any. A photo waits a week at most, then is let go and said. Known limits:
  a photo taken in one home is sent only while the phone shows that home; files of a refused
  photo are named to `entry_photo_discard` and erased by the daily job (best effort); photos from before this step have no small picture and
  show the photo itself in lists.
- Photos, step 1 (9 December, `…7100`): privacy, before other families add photos. Every
  photo is redrawn on the phone before upload, whatever its size (`lib/photos.ts`), so the file
  kept holds the picture and not where or on which phone it was taken; `lib/jpeg.ts` checks the
  result and its unit test uses a file with a GPS block. A photo the phone cannot draw is
  refused, not sent as it is. This cannot be checked on the server: a client that skipped the
  app could still upload a raw file. Removing a photo, or deleting its entry, lists its file
  in `photo_removals`; the file is erased at once after a removal from the Photos card or the
  Photos page, and the daily cron's cleanups job erases whatever is listed (an entry's deletion
  waits for it) and reports failures. A parent has Members, Photos: how many photos are on the
  log, download them all as a zip (300 to a file, read as the parent, not with the server's
  key), delete them all. "On the log" is photos on entries: the day, Firsts, the story. Profile
  pictures and chat photos are not part of it. **Built and switched off:** the consent screen
  (`PHOTO_CONSENT=1` on Vercel). Its wording in `lib/photo-consent.ts` was revised and approved
  by Mido on 12 December (who sees which photos, storage in Mumbai, the vaccine card exception);
  it still does not say how long the provider's own backups keep an erased file, because that is
  not known. A lawyer's read is still open. The database stores the answer and does not itself refuse a
  photo without one: the app asks. Not built yet: thumbnails, the library, background upload
  (step 2), who sees which photos (step 3).
- The vaccine card (December; part 1 `…7111`, part 2 the screens): a parent or family carer
  photographs one page of a child's card from the vaccine book ("Read the card"), one model call
  reads it (`lib/vaccines/card-read.ts`, behind `app/api/vaccines/card`; no retry, no fallback),
  the photo is dropped, and the reading waits as a proposal (`vaccine_card_reads`) that a person
  checks one visit at a time and saves only what they tick, as ordinary doses. **Behind
  `VACCINE_CARD`**: unset means Mido's home only, `all` every home (his call, a Vercel setting),
  `off` none. `VACCINE_CARD_MODEL` changes the model. Each page is one helper turn inside the
  daily limits, plus a brake of 8 started readings a home a day. Lines that are not among the
  book's 22 are kept as text with the reading, not saved. Next, with Mido's yes: he reads one
  or two pages of Lana's card on live, and the audit rows (kind `vaccine_card`) give the true
  tokens; the proposal row shows the misreads. Not checked yet: the provider's data-retention
  setting for the key, before other families use it. DESIGN.md, "The vaccine card".
- The coach plan (27 November): a plan the helper offers and the family starts is a row of
  the child's Today tab ("Coach plan · day 3 of 7"), no longer inside Week's "Coming up".
- Speed (25 November): a second weekly workflow (`speed-check.yml`, Mondays) serves a
  production build with the demo home and runs `scripts/speed-check.mjs`. It reads twelve
  everyday screens and four taps against budgets written in that file: database calls and
  JavaScript per screen (exact figures, so creep shows), time to paint, time blocked, layout
  shift and time to answer a tap (on a page with the processor slowed four times). One issue
  opens when something is over and closes itself on the next clean run; every run's table is
  in the run's summary. On the day it was added: Home made 9 database calls and the Week tab
  10, every screen loaded 816 to 893 kB of JavaScript, painted inside 1.1 s and answered a tap
  inside 0.2 s. It does not see the live site: real phones on real networks would need
  Vercel's Speed Insights, which the app does not include.
- Joining by invite link (migration 5300, `docs/MULTI_HOME.md` → Joining): *Send an
  invite link* under a name on the Members screen; `/join/<token>` shows the home and
  the name, signs the person in with any e-mail, and makes their account that member
  (replacing a placeholder account that never signed in). The Members screen says who
  has signed in. The no-home screen asks for a link first; a new home is a second tap.
  Placeholder accounts for members are no longer needed: add the name, send the link.
- Night: the whole app goes very dark during the child's night (`NightScreen`, the
  window from `me.subjects[].night_from/night_to`, migration 5000; per phone switch on
  the Me screen), and the "Feed" home-screen shortcut opens `/baby/quick/feed`: the two
  boobs, one tap to start a side, the other to switch, the lit one to finish.
- Honest for a toddler, step 1 of the ages plan (17 November, migration `…6500`;
  `docs/AGES.md` has the plan, the decisions and the steps still to come). From 12 months
  (day 366; a child with no birth date counts as a baby) the app says nothing false: the
  guide is silent, milk, diapers and sleep have no due time (in `home_summary`,
  `care_due_list`, Home, the helper and the briefs), nothing reads zero for a kind the
  family does not log (Home's strip, the Feeds card, the week's averages, the snapshot),
  the nap card and the nap push follow the child's own week and stop for a child who has
  stopped napping, entry checks allow a 13 h night and a 350 ml bottle, stored-milk lines
  show only where milk is kept, "When to call the doctor" only takes baby lines away, and
  vaccine doses whose window closed before the family joined are "not recorded", never
  overdue. Some changes reach every age: the child's sex in every sentence (she, he,
  they), the age in calendar months and years, WHO curves for girls only and to 2 years,
  name, birth date and sex editable on Doctor, the mood label "Mood", and "she fell down"
  no longer saved as a sleep. The rule that holds it together: **under 12 months nothing
  changes**. `lib/golden-baby.test.ts` checks that against main's results stored in
  `lib/fixtures/golden-baby.json`; that file is never regenerated, and a stored value
  changes only by hand, for an exception the step names. Four toddler homes (12, 18, 24
  and 36 months) for screenshot mode are in `supabase/tests/toddler_homes.sql`.
- Who the child is belongs to the admins, in the database too (21 November, migration
  `…6600`). Until then only the screen held it. `private.is_admin()` answers for the home
  on screen; a guard on `care_subjects` lets a signed-in member who is not an admin change
  the health card (`profile`) and nothing else on the row: not the name, the birth date,
  girl or boy, the name in other languages, the day the row was made, its order or whether
  it is active, and no adding or removing a child. `subject_profile_save` refuses a new
  name or birth date from anyone else, saying who to ask, and keeps the stored girl or boy
  when an old page sends another (the answer and the audit row say what was kept). The
  database's own roles (a migration, the setup script's service key, deleting a home) are
  not held. CI also makes a production build now.
- The answer follows the member (21 November, migration `…6700`). `has_permission` keeps its
  answer for the transaction; it kept it under the question, not under who asked, so several
  calls in one transaction (never the app's own requests, which are one call each) could
  carry an admin's "yes" from a home just made back to the caller's real home. The kept
  answer now counts only for the member and the question it was worked out for. And
  `household_create` takes over a home only on a deployment with nobody in it yet, and only
  a home with nothing in it (no child, no log): an emptied home is no longer handed, child
  and log, to the next person who makes one. It stays, in the nightly backup, until the
  setup script names it by id or it is removed in SQL.
- The child's day (23 November, migration `…6800`; `docs/AGES.md`, step 2, first half). From
  12 months a parent says what age and the log cannot: milk on a clock, as a drink or not
  logged; naps; diapers; bedtime and morning; whether milk is stored. It lives in
  `care_subjects.settings` (`day`, `day_asked`, with the home's date each was given on), is
  saved by `subject_day_save` (an admin of the home on screen, a child of 12 months or
  more) and read through one rule on each side: `private.subject_day` in SQL and `readDay`
  in `lib/day.ts`, which test the same things. `lib/day.ts` `dayPlan` then answers for every
  screen: Home's rows, the strip, the child's tiles, the tab bar, the + menu, the fridge
  notices, the helper and the nap push. With no saved day each of them does exactly what it
  did before, so a baby's home and a toddler's home that has not saved a day are unchanged;
  an answer counts only if the child, by the birth date stored now, was already 12 months
  on the day it was given. `home_summary` leaves out an entry type whose `settings.needs` the
  day has not turned on (none exists yet; Potty will be the first). `milk_add`, the one way
  a bottle enters the stash, refuses while the day says no milk is stored, so a screen opened
  before a parent answered cannot leave stock the tab bar no longer leads to. The helper keeps two
  type lists: `types` for new entries, `allTypes` for labels and edits of saved ones.
  `scripts/walk/` holds the side-by-side walk that shows a change leaves Lana's home alone,
  `scripts/day-scenario.mjs` signs a 13-month-old up and reads Home after each save, and
  `supabase/tests/toddler_days.sql` gives the four toddler test homes a saved day. CI loads
  the three seed files after the suite.
- The Calendar, one tap from Home (December; Mido: "Colander is too complicated to find and
  meals this weeks plan in sync"). Home's header has a round Calendar button left of the red
  Emergency button, for anyone who may see the calendar, never on the simple screen; Calendar
  is the first row of More's Family list. Each of the next seven days on the Calendar shows its
  planned meals as one row, last in the day, linking "This week's plan"; meals are changed only
  there. The rule that keeps them in sync: one store (the plan on the child's row, written only
  by `subject_meal_plan_save`), read on every Calendar load with `home_summary` (its one new
  call, for the full-screen family only; it read 5 of its 6 before, so no headroom is left)
  through `calendarMeals` in `lib/food/plan.ts`, the plan screen's own days, rows, order and
  words; only words reach the phone, and no migration was needed. Meal rows show only where the plan opens (`mealsPlace` in
  `lib/server/meals.ts`, the rule `mealsGate` redirects by). "This week's plan" is said once,
  on the first meal row. Opening the Calendar now runs `home_summary` as Home does: for anyone
  who may log it closes overdue timers and writes Home's three audit rows ("opened Lana's log",
  "added to Lana's log" twice) where it wrote one; the service worker's install fetches
  /calendar too. Meals PR 2 made the Calendar read a meal planned from an idea by the plan screen's own rule
  for the same person (`ideaRowsFor` in `lib/server/meals.ts`: the switch and who is looking),
  and `scripts/idea-scenario.mjs` reads the Calendar after Fill the week, as a carer, and with
  the switch off. The helper knows the meals since 12 December (Mido's
  ask): its calendar tool adds each child's planned meals for the days of the range inside the
  plan's week, by the same `plannedForCalendar` (now in `lib/food/calendar-meals.ts`, no server
  imports), one `home_summary` a child it may view, none on the simple screen. Open, Mido's to
  decide: two "plans" sit on one screen over the same days: the helper's
  weekly draft, "Next week's plan (...)" under the days, covers tomorrow to a week today, and
  the meal rows' "This week's plan" covers today to six days on, so six days are in both. One
  way out: the draft's title drops "plan", or the meal row's grey line says "Meal plan".

Open:

- **Cron runs once a day.** Vercel's free plan allows one daily schedule. The
  "often" cron (nap reminders through the day) exists in the code and needs Pro,
  plus a schedule for `/api/cron/often` in `vercel.json`. The daily route runs
  its four jobs apart (pushes, the backup, the file cleanups, the timers left on;
  migrations 5100 and 5200): each checks its own keys and catches its own failure,
  and the Audit screen in the platform home shows each job's last run (`job_runs`;
  the reports name members and homes across the deployment, so no other home reads
  them). A job whose work partly failed (a push for one member, a cleanup still
  pending) counts as failed with its report kept, and a failed job makes the route
  answer 500, which Vercel's cron log shows. A timer nobody ended (a
  breastfeed, a sleep) is closed at a cap after 12 hours with a note on the entry;
  the home screen never shows one older than a day as running, and a new start
  closes one left on since yesterday instead of handing it back.
- **The assistant eval has never been run** against the deployed app. It costs
  real model calls: `EVAL_URL=… npm run eval:assistant` with `CRON_SECRET` set.
- **Confirm e-mail: still worth turning ON; it no longer guards a home on its own.** "Confirm
  email" was OFF in Supabase Auth on 6 November, so anyone can register an address that is not
  theirs, with a password, and the account is confirmed at once. When the real owner later signs
  in with Google, an e-mail link or a reset link, Supabase puts her on that same account and the
  stranger's password still works on it. Since migration `…7101` (the password step) that is not
  a way into a home:
  - Joining. The invite page asks for a password when the account has one that this visit did
    not prove: she came by Google, an e-mail link or a reset link (the token's `amr` has no
    `password`), and the account has a password. Saving her choice replaces his and signs every
    other session out; the page then signs in with it and joins. `member_invite_accept` refuses
    (`password_first`) until the session is a password sign-in, or the account has no password at
    all (Google only, e-mail link only, the setup script's placeholders: nobody can sign in to
    those with a password, so they are not asked) and no other session signed in to it. A used,
    old or gone link says so first. When accept answers `password_first` with no boxes shown,
    the page signs other sessions out and asks once more (a Google-only person on two phones
    still joins in one tap; a stranger's anonymous session on her address is signed out).
  - Starting a home. `household_create` checks the same rule for everyone but an active admin of
    the first home (being in some home already is no proof: a stranger can put her account in a
    home of his first), and the start form shows the same two boxes.
  - Already in the home: the join page asks nothing (`need_password` is set only when accept
    would stop at the rule), so an admin checking a link she made is not made to change hers.
  - "Forgot password" from the join page comes back to the join page with `?reset=1`
    (`afterRecovery` in `lib/join.ts`, and `HashSession`), and there the two boxes show whatever
    the link's state (open, or already joined): she sets the password she asked for. A PKCE
    `?code=` reset link carries no type; it lands on the join page without `?reset=1`, as before.
  - With "Confirm email" ON, a new person who taps Create account on an invite comes back from
    the confirmation mail on an e-mail-link session, and the step asks for a password once more.
    Typing the same one counts as saved (`same_password`).
  - Still open. An access token already issued to a stranger keeps working until it expires (an
    hour by default); his refresh tokens are dead once she chooses her password. The calls that
    hand out a lasting place (an invite link, joining, starting a home, a start code, a phone's
    notifications through `push_subscribe`) refuse a
    token whose session is gone (`private.session_alive()`, reading `auth.sessions`); reads and
    everyday writes do not (that needs a check in `current_member_id()`, which every request
    runs: not done, to leave the live home untouched). Checked on live on 10 December:
    `private.session_alive()` is owned by postgres, which can read `auth.sessions` (14 rows
    then). That tokens carry `session_id` is not visible from the database; a token without one
    is let through. After a join that needed the step, an admin glances at the Audit
    screen for that first hour. Read in the auth server's source at the commit Supabase ran on 4 December
    (`same_password`, `weak_password`, `reauthentication_needed`, `current_password_required`,
    the `amr` claim), not tested on the live project.
  - Settings the step relies on: no CAPTCHA on sign-in, a minimum password length of 8 or less,
    and "Secure password change" (reauthentication) and "Require current password" off; with
    either on, the page tells her to sign out and in again, or to use Forgot password.
  - Keep OFF in Supabase Auth: "Allow anonymous sign-ins", "Manual linking" and the Phone
    provider (each lets a stranger keep a session on her account that her password does not
    replace), and best also multi-factor (TOTP) enrolment: the app has no screen for it, and a
    factor a stranger set up stops her saving a password (`insufficient_aal`; the page says a
    second sign-in step she did not set up is on the account). Cure: delete that auth user in
    Supabase, then send a new link. Mido checks these once.
  - The order is unchanged and still Mido's: custom SMTP (Supabase's built-in sender is for
    testing, a few mails an hour), then "Confirm email" ON, then the Google provider. On 7
    December the live project had one Google identity, so the provider has been on: check it.
- **Other families.** Starting a home needs a start code (migration `…7101`). An admin of the
  first home makes one under Members, Home settings, Start codes, and sends its link
  (`/start/XXXX-XXXX-XXXX`) by hand; it works once, for seven days, and up to 10 can wait at
  once. Only its sha256 is stored; the screen shows it once. A wrong, used, cancelled or old code
  gets one plain message and is not counted against the day. The first home's admins need no
  code. The limits of `…7097` stay behind it: an account keeps at most 3 homes it started and
  starts at most 3 in a day, everyone together 10 a day. Who used the day's places:
  `select user_id, count(*) from private.home_starts where made_at > now() - interval '24 hours' group by 1;`
  To free them:
  `delete from private.home_starts where user_id = '<that id>' and made_at > now() - interval '24 hours';`
  and ban the account in Supabase Auth. To open sign-ups to anyone again (the database owner
  only; no API role can): `update private.platform set start_code_needed = false;`. The helper
  is capped per home and per member each day (README, "Spending limit"), and with
  `ASSISTANT_ROUTING=1` log lines typed in any language go to the light tier and are capped
  apart, 30 a home a day (`assistant_daily_log`, migration `…7220`; 2.5 times the busiest day
  in the live audit, to be read again after a week of a carer using it; a line counts as a log
  only with a log sign and only when every word in it is a log word (`lib/assistant/log-words.ts`,
  an allowlist: the review of PR 226 found a worry-word blocklist missed hundreds of worries in six
  languages), so a worry with no question mark stays at the top tier; a log line written in a
  word the list lacks only costs a dearer model; the Tagalog, Swahili and Amharic red-flag and log words in
  `lib/assistant/model-route.ts` and `log-words.ts` wait for a native speaker's check, Mido's step); the child's emergency
  number is the family's own (new homes get it from the time zone where certain, else they type
  it). Still shared by every home and editable only from the first: roles and permissions, entry
  types, the UAE vaccine schedule and the helper's skills.
- **More than one child** (December, migration `…7099`; `docs/DESIGN.md`, "More than one
  child"). A home holds up to 4 children. Only parents add one (Members, "Add a child",
  `/members/children`: name, birth date, girl or boy), put one away after typing its name (only
  with two or more; never the last; not while its timer runs) and bring one back. Nothing is
  deleted: a put-away child keeps its whole log and its place in the order, and is listed under
  "Put away:". The database holds every rule (`subject_add`, `subject_archive`,
  `subject_restore`, `subjects_archived`) and says each refusal in words the screen shows as
  they are; the table paths are closed, for admins too. The one order is `sort, created_at, id`,
  read by the app only through `me().subjects`; the first child stays first. With one child no
  screen, call or word changes but the parents' row on Members. With two or more the child's
  name at the top switches, the phone remembers per home, and the story, the pushes, the night
  and the round-number marks stay with the first child. What is left for later: root `LATER.md`.
- **A home too big to back up (narrowed).** `care_entries.note` had no length limit, so one
  account could make its own home slow or too large for the nightly backup (a probe stored
  2 MB notes as an ordinary new account). Since migration 7150 (9 December) the database refuses a
  new entry with a note past 1200 characters or a payload past 8 KB, whoever writes it, and a
  signed-in person's edit that makes them longer than that (a trigger, so the system's own
  additions to an entry, such as the timer cap's line, never fail),
  and the app stops a note at 1000 (`NOTE_MAX` in `lib/offline.ts`: the inputs stop there;
  dictation and the helper are cut before sending). Since migration 7160 (10 December) the other
  free text is held too: calendar titles and notes, the notes board, the home's notes, routines,
  memories, vaccine and medicine fields, bag labels, photo captions, text read from a photo
  (50,000, cut on the phone first) and saved chats (512 KB), each far above anything on live.
  What else holds: that home may use at most
  45 seconds of the night, fails alone and, once two days old with no finished backup,
  goes last (`lib/backup/budget.ts`). The cap cannot stop work in the middle of one large
  table (it is checked between tables), and a home that is last can be left every night
  when the homes before it fill the 150 seconds. A backup that is stopped or fails leaves
  the files it had written in a partial folder (`home-<id>/run-<stamp>/`, no manifest, no
  row in `backups`); since 10 December the home's next finished backup removes such a folder
  once it is 6 hours old (`partialRuns` in `lib/backup/budget.ts`; the margin keeps a "Back up
  now" still under way).
- **View-as** is read only everywhere since migration `…3600` (the own-row RPCs
  carry `private.read_only_preview()`), a preview token the database stops
  accepting ends the preview instead of looking like a sign-out, and the
  sign-out and view-as form posts refuse cross-site requests. The database still
  honours a `preview_mode: 'full'` claim in `has_permission` that nothing mints;
  harmless, and a candidate for removal.
- The retired tables are gone (migration 4600): the shopping set, the house
  (tickets, assets, contractors) and the hub, with their functions, modules and
  permission rows. Every row they held is kept as JSON in `public.retired_rows`
  (service role only), as are the pet's rows and the routines (4800); drop that
  table once nobody wants the history at all. A care subject is a child now
  (`care_subjects.kind`).

## Access, and what is currently broken

This matters more than it looks, because it decides what an assistant session can
do on its own.

| Route | State |
|---|---|
| GitHub | Works. Branches, pull requests, merges, check statuses. |
| Supabase GitHub integration | Works. This is how migrations reach the live database. |
| Supabase connector (direct SQL) | Read-only checks of the live schema and data when it works. It failed on 5 and 6 December (HTTP 404, then a sign-in that a running session does not pick up): reconnect it, then start a new session. Migrations still travel through the GitHub integration, never by hand. |
| Vercel connector | Lists the team's projects, deployments, logs and the names of environment variables. Changing an environment variable is still done by a person in the dashboard. |
| Browser control | Not available. Sessions run in a cloud container with no connection to anyone's browser. |

If a connector stops working: claude.ai, Settings, Connectors, reconnect Supabase
choosing the organisation that owns `home`, and reconnect Vercel granting the team.

The Supabase integration also failed for several days with "organization members
have reached their maximum limits for the number of active free projects". Two
migrations sat merged but unapplied until a project slot was freed. If that message
returns, pause or delete an unrelated free project; the pending migrations then
apply on the next push to `main`.

## Running it locally

```bash
cd family
cp .env.example .env.local      # fill the two NEXT_PUBLIC_SUPABASE_* values
npm install
npm run dev                     # http://localhost:3000
```

Checks before any push:

```bash
npm test                        # unit tests, no network
npx tsc --noEmit
npx next build
```

Database tests need Postgres 16 running locally:

```bash
service postgresql start
su postgres -c "cd $PWD && ./supabase/tests/run-local.sh"
```

They build a scratch database called `family_test`, apply every migration, load the
test household (`supabase/tests/01_test_household.sql`: Mido, Dana, Wafa, Luda, Lilly
and Lana with fixed ids, the household every check acts as), then assert the
permission rules by acting as each member. The same run is the `family` CI job.

Note for migration authors: bulk data does not belong in a migration. A household's
own data goes through `setup-household.mjs`; the test household lives in `tests/`.

## Conventions worth keeping

- No names of family members or the child in code or in migrations. Members and
  care subjects are rows written by `setup-household.mjs`; screens take names from
  `me.subjects` through `lib/names.ts` (`childName`, `possessive`, `childPronouns`),
  and the simple screen's strings take `{child}` from `t(lang, key, vars)` with
  gendered Arabic and Russian variants. The internal module id `lana` (the child)
  and the entry-type ids `lana.feed` and so on are keys, not names; they stay.
- Every schema change is a new migration file. Never edit an applied one.
- Feeds are counted by one rule, never by counting entries: entries within 30 minutes of
  each other are one feed (`lib/feeds.ts` `feedStarts`; in SQL `private.feed_end` and
  `private.same_feed_min`, migration 7110). A new count of feeds uses it.
- New writes get an RPC with a permission check, not a table policy alone.
- Pure logic goes in `lib/` with a `.test.ts` beside it and no `@/` imports, so the
  node test runner can execute it directly.
- Text in the app follows `BRAND.md`: plain, warm, short, no exclamation marks.

## If you are an assistant session picking this up

Work in `family`. Open a draft pull request, wait for the Vercel status and the
`family` check on the head commit, then merge and confirm the *Supabase Preview*
check on the merge commit. The owner's standing instruction is to merge without
asking once both are green, and not to paste preview links into replies.
