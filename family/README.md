# elnunu (النونو) — Steps 1 to 5

Private family-operations app for one household. This folder is the whole app:
a Next.js PWA on Vercel talking to the household's own Supabase project.
The product brief is `../BRIEF.md`; the build plan is `../PLAN.md`.

The walkthrough below uses the first household's names as examples: Lana the baby,
Dana and Mido her parents, Lilly the home carer, Wafa and Luda the grandmothers. The app
itself takes every name, role and routine from the household you set up (see *Set up the
household*); nothing in the code is tied to these people.

**What is in this step**

- Foundation: members, roles, a permission matrix (role × module × action), presence
  states, staff work days, audit log. Row Level Security is derived from the permission
  table (`has_permission(module, action)`), so changing a tick in *Roles and permissions*
  changes what the database itself allows. Every write and every denied attempt made
  through the app's API lands in `audit_log`.
- Lana's log: feed / diaper / sleep / medicine given / note, each a data-driven entry type
  (`care_entry_types.fields` is the form). Home screen shows last feed / nap / diaper /
  medicine today with "next due", who has Lana, who is home and who is working today,
  big one-tap buttons (home → type → amount chip = saved in two taps), a day list, an edit
  screen, and the handover card.
- Offline: an entry made with no signal is kept on the phone and sent when back online
  (idempotent on `client_id`). Installable PWA with a small app-shell service worker.
- Plain English copy, 18px base text (21px for carers and staff), 56px tap targets.

**Step 2 (this release)**

- Lana's medicine list with a safe gap between doses: "Given" logs it, and asks twice when it
  is too early (`/lana/medicine`). Her next 12 hours (feeds, diapers, naps) estimated from the
  last week, on Lana's Today tab, the Home screen and today's calendar. Her firsts with photos
  (`/lana/milestones`). A photo of a milk bag label or a bottle fills in the amount and date.
- Smart care: the next feed depends on how much she took (ten minutes on one side comes back
  sooner than a full feed on both; same rule in the database and the app), with a short-feed hint on
  Home. A breastfeed over 45 minutes gets a "Timer left on?" card with trim or keep. The Milk page
  forecasts when the fridge runs out, compares morning and night pumps week on week, and on the
  evening before a workday says which freezer bags to bring down. Lana's guide adds "likely hungry
  soon" and a possible growth spurt; Patterns gets a sleep coach. "Say it to log" on Home sends
  what you said to Ask for a one-tap Confirm.
- This week for Lana: a weekly note (what her age brings this week, last week in numbers, one
  thing to try, what is due), written on Sunday and pushed, with "Write it again" on the Lana page.
  Play ideas by age with a tick (`/lana/activities`, NHS, AAP and CDC sourced), a "what to expect"
  card on Patterns, and home-screen shortcuts for the sleep timer, feed, diaper and Ask.
- Next nap on Home and Today: her last wake-up plus her own awake window (from the log once
  it shows a rhythm, else the age norm), recalculated on every load, with a push about ten
  minutes before the window closes when the often cron runs. A mood tap (four faces) on
  Today, set against sleep day by day on Patterns. Week by week to three years
  (`/lana/weeks`, NHS, AAP and CDC sourced), named on the "what to expect" card, in the
  weekly note and in the helper's age outlook. About 150 play ideas, three a day in rotation.
  A monthly story (`/lana/story`): firsts with photos, the month in numbers, what was tried
  and a paragraph from the helper, written and pushed on her monthly birthday, printable.
  Growth charts on the WHO girls' curves (3rd to 97th percentile band, 2006 standards) for
  weight, length and head, with the approximate percentile of the latest measurement.
- Logging after the fact: every one-tap button on Home and the sleep shortcut has a "When"
  line (now, 15 min to 3 h ago, or a time), so a late tap is still logged at the right
  moment, including "woke up 20 min ago". A "Forgot to log something?" card on Home and on
  each day in the Lana tab writes a finished feed, diaper, nap or pump into the past in a few
  taps (what, started, lasted, the one detail), and nudges when nothing has been fed for
  well past her usual gap. Past days default to that day. The helper's "say it to log"
  takes "at 3" and "an hour ago" too.
- Entry checks: the log flags its own mis-entries (a sleep or feed timer left running, a
  timer that ran across later entries, a one-second tap, two diapers in the same minute, a
  bottle over 240 ml) and offers the fix the data supports: end it at the next entry, trim to
  a normal feed, remove it, or "it was real" so it is never asked again. Home shows the first
  two, Lana's Today shows all; `care_entry_check` is audited like any edit.
- The helper remembers in three ways: facts the family confirmed (`/ask/memory`, or "remember
  that…" in Ask; the ones that matter for the question go into the prompt, with ids so
  `forget_memory` can drop one after a tap), a one-line recap of each of the member's own
  earlier chats (what they asked, where it ended), and the outcome of the last coach plan. The
  coaching rule asks it to offer a memory when something was decided, so the next chat and the
  other carers start from it.
- The helper is built as an agent with skills: what it knows lives in `assistant_skills`
  (sleep, safe sleep, regressions, growth spurts, feeding, pumped milk, solids, teething,
  habits, crying, illness, development, Mama), each with trigger words in three languages,
  sources and an age range. A router picks the skills a question needs before the model is
  called; the always-on ones (how to coach, red flags) are in every call; the model can read
  any other with `load_skill`. Admins edit skills at `/ask/skills` without a deploy. Every
  answer starts from a situation snapshot (asleep or awake, last feed, next due, today's
  counts, phase, active plan) and the screen the member came from. Answers stream to the
  phone; tools of a round run in parallel with a timeout and a size cap; the last round is
  forced to answer in words. `npm run eval:assistant` runs the graded eval set
  (`lib/assistant/evals.ts`) against a running app with the cron secret.
- The helper is also a baby coach: ask about naps, bedtime, teething, a growth spurt or a habit
  and it looks at her real numbers first, says what is usual at her exact age, and can propose a
  short day-by-day plan you start with one tap. Today's step sits on Home with "Done today".
  The grandmas' screen says "probably hungry" or "sleepy soon" in their language and reads
  her day aloud.
- The helper remembers what the family tells it ("remember that…", confirmed with a tap), has a
  hands-free Talk mode (listens, answers out loud, listens again), and there is a Babysitter role
  that sees Lana, the chat and the helper only. Every night the database is backed up to a
  private bucket (newest 8 kept), listed under Audit log.
- Lana timers: one tap to start and stop Sleep, Night wake-up, and Breastfeed left/right
  (the breast option and timer appear only for a member flagged *Breastfeeds Lana* in
  Members). Bottle feeds record which milk: morning pumped, night pumped, freezer, formula.
- Shared calendar: events, plans, reminders, routines (daily/weekly), guests, deliveries,
  contractor visits, appointments. Per-event visibility: *whole household* or *family only*
  (hidden from staff). Each day shows who is in the house and who is working, from presence
  and work days.
- The carer's screen (`/send`, "Today" in their tab bar): the clock-in button and today's
  events, for a member who does not have the child's log.
- Private `photos` bucket for the photos on entries, members and the chat.

**Step 4 — the assistant (this release)**

- **Ask** (`/ask`, and the 💬 button on every screen): type or speak a question — "when did Lana
  last feed", "who's home Thursday", "when is the next vaccination", "how did she sleep this
  week". The answer cites the entries it came from; each citation is a link to that entry,
  event or item. If the data does not say, it says "I don't know".
- **It only sees what you see.** The assistant runs on the server *with your own session*; its
  tools are the same RPCs the screens use, under the same Row Level Security, and a tool is only
  offered when your role has that screen's permission. Lilly's assistant has no Lana tool at
  all, and is told to say plainly that Lana's log is not shared with her role.
- **Logging by chat and voice, one tap to confirm.** "Log a 120 ml formula bottle" prepares a
  card; nothing is written until you tap **Confirm**, and then it goes through the normal
  entry path (offline queue included). Also calendar entries and running-low items.
  When a detail the entry needs is missing ("just changed a diaper") the helper asks once, with
  the answers as buttons (Wet / Dirty / Both). It asks only what the entry needs. "Napped 19 min
  ago" gets asked: fell asleep, or woke? Several things in one message ("120 ml bottle and a wet
  diaper") give one card each and a **Confirm all**. A correction ("no, 90 ml") replaces the
  earlier card instead of adding a second one.
- **Achievements** (`/achievements`, More → Family; migration 5900): badges for the grown-ups,
  never for the baby's numbers. A run of N days on the pumping goal (1, 3, 7, 14, 30; one day
  off a week does not break it, migration 6900), days well over the goal (1, 5, 15), the
  freezer stash (500 ml, 1 l, 2 l). Awarded in the database from the log
  (`achievements_check`, called by Home and the shelf); shown once per person with confetti
  and a medal; a nudge on Home says what today would add to a run. Every saved log also gets
  a small moment: a soft buzz and a tick that fills (`lib/moment.ts`). No model calls.
- **Plain logs need no model call.** "120 ml bottle", "wet diaper", "fell asleep 10 min ago",
  "woke up at 6:40" and "slept 1 to 2:15" are read on the phone (`lib/assistant/quick-log.ts`)
  and saved at once, with **Undo** for a minute; "changed a diaper" asks Wet / Dirty / Both
  there too. No model call, nothing off the daily allowance, and it works offline (the entry
  waits on the phone). The reader is strict: a word it does not know, two things at once, or
  a running sleep in the way, and the message goes to the helper as before. English only;
  other languages go to the helper. With two or more children a log that names a child is
  saved for that child, and one that names nobody asks "Whose?" with the names as buttons
  (still no model call).
- **Morning brief / evening digest** on the home screen: written once per member per day the
  first time the screen is opened (from 06:00, and from 17:00 for "today, in short"), then kept.
- **Night** button on Ask: a dark screen for 3 am.
- **Audit:** every agent call is a row in `audit_log` (source `agent`) with the question, the
  tools used, the answer, any proposals, and token usage. Admins see them under Me → Audit log
  with a 🤖.
- Model: Claude Opus 5.5 through the Anthropic API, with the stable part of the system prompt
  cached for an hour and server-side refusal fallback on. Needs `ANTHROPIC_API_KEY` on the
  server (Vercel project env). Cost is roughly a cent or two per question.
- **Memory:** what the helper remembers is about the home, the child or a person (`kind` and
  a link on `assistant_memories`), can expire, and can be changed in place. Every answer gets
  the memories about the person asking plus the ones that match the question, grouped, in the
  five-minute cached block. The helper also reads each saved chat once it has two new
  questions (one small model call, Haiku by default, `ASSISTANT_REMEMBER_MODEL` to change it)
  and lists what it noticed as suggestions on "What it remembers", where anyone keeps or
  drops them with one tap. `ASSISTANT_REMEMBER=0` on the server switches the reading off.
- **Context:** the model sees the situation (asleep or awake since when, last feed and diaper,
  today's counts, last night, the usual day lately, who is in the house), the earlier turns
  with what happened to each card (saved or not), a digest of a long chat's cut part, and the
  member's earlier chats' recaps (never the chat in progress).
- **Which model answers** (`lib/assistant/model-route.ts`, a pure function every model call
  asks): each request gets a tier, light, standard or top, and each tier has its own model
  setting (`ASSISTANT_MODEL_LIGHT`, `ASSISTANT_MODEL_STANDARD`, `ASSISTANT_MODEL_TOP`), all
  defaulting to `ASSISTANT_MODEL`. Routing is off unless `ASSISTANT_ROUTING=1`: while off,
  every request is top tier and goes to `ASSISTANT_MODEL`, exactly as before the function
  existed (`model-route.test.ts` holds that over every call site). While on, the rules run in
  this order: (1) the illness or the crying skill matched, or the question holds a red-flag
  word (fever, a temperature, breathing, vomiting, a rash, a fall, a medicine, and so on, in
  English, Arabic and Russian, and a first list in Tagalog, Swahili and Amharic that no native
  speaker has checked yet, and worries with no illness word: purple, black poo, yellow eyes,
  not peeing, "barely", "all day"; digits of any script read as digits, so "٣٩" is 39;
  "fell asleep" and "fell back asleep" are not a fall, but "fell over asleep" is, and a wet
  diaper counts with "no", "few", "only", "dry", "not", "hasn't", "twice", "since" and the
  like anywhere in the line, or "one" just before it; curly apostrophes read as straight): top, whatever else is true; (2) a log line, in any
  language and script, whatever the member's language: light. A log line is one sentence of
  at most 120 characters, first in its chat, with no question mark of any script, no
  English question word at its start, no question word of the other log languages anywhere
  ("Когда она уснула", "متى نامت", "natulog na ba siya"), no "not" or "barely" (in English,
  Tagalog, Arabic, Russian, Swahili), made only of log words (`lib/assistant/log-words.ts`:
  after amounts, times and numbers are taken out, every word must be a log word, a small word
  of a log, or a child's name; "only", "hot", "tylenol", "enough", "мало", "مافي", "lang",
  "kidogo" or an emoji send the line on to the rules below; numbers are read too: a bare number,
  a count, a sleep over 12 hours, a feed under 20 ml or 1 oz, two weights or a run of clock
  times is not a plain log, nor is something eaten or drunk beside a nappy, poo or bath, nor a
  word said twice "and"/"nang"/"и" itself), and a sign that it is a log: an amount with its unit, a clock time, or a log
  word (bottle, pampers, sleep, tulog, dede, شرب, подгуз, ተኝ, a-me-lala...) ("baby drink
  120ml milk", "tulog na si baby", "ህፃኑ ተኝቷል", "мокрый подгузник"). A short line with no
  log sign ("she pooped black", "bebe tiene fiebre") is not a log line and goes on to the
  rules below. Its call is booked in the log lane (see *Spending limit*);
  (3) a milk photo: light; a morning brief, evening digest, story, week note or week plan:
  standard; (4) a question not in English (the member's language is not English, or the words
  are not in Latin letters): top; (5) a short single question about today's log, under 120
  characters, first in its chat, with no skill matched: light; (6) a how-to question with
  exactly one skill matched: standard; (7) anything else: top. The audit row's `usage` records the model that answered (from the
  response, so a server-side fallback shows), `asked_model`, `tier`, `reason`, and `rule_tier`:
  what the rules say for that request even while routing is off. The memory suggester is not
  routed: it keeps `ASSISTANT_REMEMBER_MODEL`. `docs/queries/assistant_usage.sql` gives calls
  and tokens in and out per home, tier and day. `npm run eval:assistant -- --model <id>`
  answers the eval set with one model (`claude-haiku-5-5`, `claude-sonnet-5-5`,
  `claude-fable-5-2`) without touching the settings; the set's health cases must each reach
  the top tier, and the unit tests hold the rules to that without a model call.
  `--group log_line` runs only the log lines (a nanny's English, Taglish, Amharic, Swahili,
  Arabic, Russian, and two worried lines typed like logs that the rules must keep at the top
  tier and that must name a doctor):
  `npm run eval:assistant -- --group log_line --model claude-haiku-5-5`, then the same with
  `claude-sonnet-5-5`, to see whether the light tier can take them. Each case is a real call.
- **Spending limit:** before every model call (a question, a brief or story, a chat read, a
  milk photo, a week plan, a change to the meal plan) the server books it with `assistant_reserve()`
  (`lib/assistant/allowance.ts`): the check and the booking are one step under a lock, so
  requests sent together cannot all take the last free slot. Each home has a daily limit of 40 calls and each
  member 20, in the home's own day; set `assistant_daily_home` or `assistant_daily_member` in
  `household.settings` to change them (JSON null: no limit; from the SQL editor or the service role,
  since a home's admin cannot change them from the app). The first home (the platform
  home) has none unless set. Two switches on Vercel cover every home at once:
  `ASSISTANT_DAILY_TOTAL` caps all homes together per UTC day, and `ASSISTANT_OTHER_HOMES=off`
  turns the helper off for every home but the first. Past a limit the member sees a plain
  sentence and no model is called. Set a monthly spend limit on the Anthropic key as the
  hard backstop.
  The log lane (migration `…7220`): while `ASSISTANT_ROUTING=1`, a log line the light tier
  answers ("baby drink 120ml milk") is booked apart, so a carer logging all day by typing
  does not use up the home's questions. It counts against `assistant_daily_log` in
  `household.settings`, 30 a day by default (JSON null: no limit; the first home has none
  unless set), with no per-member limit, and never against the 40 and 20 above; questions
  never count against it. `ASSISTANT_DAILY_TOTAL` counts both lanes. Why 30: the live audit
  found one home, 23 active days, 56 log-shaped lines, a median of 1 a day, 6 at the 90th
  percentile and 12 on the busiest day; 30 is 2.5 times that day. Read it again after a week
  of a carer using it. Past it the member reads "The helper has logged 30 things for this
  home today. It starts again at midnight. You can still log on the screen." With routing
  off nothing is booked in the log lane: every call is booked as before.
  A vaccine card page: one call (`/api/vaccines/card`, behind `VACCINE_CARD`: unset is the first
  home only, `all` every home, `off` none). It is booked like a milk photo, after the reading
  is started, and is exactly one request (no retry, no fallback model). On top of the limits
  above, a home starts at most 8 card readings a day, failed ones included, and one child's
  card is read once at a time: that brake holds for the first home too. The model is the
  app's main one; `VACCINE_CARD_MODEL` names another without a code change. The photo is sent
  once and not kept; the audit row says "read N lines", never what the card says.
  A change to the meal plan: one call (`/api/meals/plan/ask`, "Change the week" on This week's
  plan; a parent, a baby from 24 weeks to 12 months, only where `MEAL_IDEAS` shows the ideas).
  The parent says what should change; the model answers with numbers from a list the server
  made of the ideas "Fill the week" may use and her logged foods with nothing on record; the
  server checks the week against Fill's own limits and shows the changed days; nothing is saved
  until the parent takes them. Booked like a question, exactly one request (no retry, no
  fallback model, no tools), at most 4,000 output tokens: a few cents a tap, an estimate until
  a paid trial. A refused or unreadable answer still costs the call. No screen makes it by
  itself. The model is the one routing gives a "meal plan change" (the standard tier when
  `ASSISTANT_ROUTING=1`, else `ASSISTANT_MODEL`, as every call). Our home has no daily limit
  unless one is set. The audit row says what happened ("changed 2 days", "refused: new"),
  never the model's words; for whoever reads those rows later: many "refused", raise the
  effort; many "no answer: cut", raise the ceiling; never add a retry.

**Step 6 — the proactive layer (this release)**

- **Cards on the home screen** that need a decision, not a screen: "Pepsi is probably running
  out" (approve → back on the list), "3 running-low requests to check". Approve or dismiss; dismiss snoozes it a week. Cards are
  per member and only cover what that member may see. They refresh when the home screen opens.
- **Plan the week** (calendar → "Draft the week"): the model reads who is home, what is due,
  what is low, and proposes up to six calendar entries with a reason each. Tick
  the ones you want, approve: only those go on the calendar. Sundays the cron drafts it for you.
- **Push notifications** (Me → Notifications, iPhone: add to Home Screen first): the morning
  brief at 06:55, new cards, an event starting within the hour, and Lilly's requests.
  Sent by a Vercel cron that runs *as each member* (a short-lived member JWT), so the
  same RLS applies to what is pushed. Opt in per phone; nothing is sent to anyone who did not.
- **For the doctor**: `/lana/export` (2 weeks, 4 weeks, 3 months: averages per day, growth,
  firsts, day-by-day table, every entry when 14 days or less). Print → Save as PDF.
- **View as** (Members → “View the app as Dana”): an admin sees every screen exactly as that
  member sees it, read only, with a banner and a “Back to me” button. The database treats the
  session as that member and refuses every write, so nothing can be logged in their name;
  denied attempts are audited with who was previewing. Needs `SUPABASE_JWT_SECRET` on the server.
- **Notes board** (home and `/notes`): short notes for the house. "Just for me" keeps a note
  private to whoever wrote it (a grandmother's own log); admins can pin.
- **Lilly's check-in** (top of her Send screen): "I'm here" / "Leaving". The home screen shows
  "Lilly here since 9:02"; admins can mark her in or out from there.
- **Milk stash** (`/lana/milk`, and the bottle line on the home screen): every bottle in the
  fridge or freezer, oldest first, with how long it keeps (fridge 4 days, frozen 6 months,
  thawed 24 h, warmed 2 h). Thaw, Warmed, Used, Bin are one tap. While Dana is at work the home
  screen counts down to the next bottle (last feed + the household's bottle interval).
- **Simple screen** (Me → Simple screen, with a language: English, Arabic or Russian): what
  Lana is doing and four huge buttons: Bottle (three amounts), Diaper, Asleep / Woke up, Note
  (spoken or typed), plus Ask. Arabic reads right to left. "Full screen" at the
  bottom switches back.
- **Voice helper** (Ask): the microphone listens in the member's language, the assistant
  answers in it, and the speaker button reads answers aloud. Chats save themselves after the
  first answer (the clock icon lists earlier ones; each member sees only their own).
- **Patterns** (Lana → Trends): one thin 24-hour bar per day for two weeks: sleep dark, night
  wake-ups pale, feeds as ticks, diapers as dots. The long night stretch and nap clusters show
  without a number.
- **Work hours** (Members → Work days): out from / back by, per member. The bottle countdown
  uses them; so does the assistant.
- **Large text** (Me): on by default for carers and staff, now a switch for everyone.
- **The bag** (Lana → Handover): a checklist that is ticked as it is packed and emptied for
  the next outing. Admins edit the list.
- **Entry types** (`/members/types`, no longer listed on Members since 9 November: raw field
  lists are a builder's tool): admins add, rename, switch off and reorder what the logs
  record, set "due again after N minutes", and edit each type's fields.
- **Due on the calendar**: vaccinations with a date show on their day.
- **Audit log** downloads as CSV.
- **Member photos** (Me → tap the photo): stored in the private photos bucket; shown on
  Members and wherever a member is listed.
- **Household facts** (Members → Household, and a Routine box per member): "Dana works 9 to 5,
  out by 8:30, pumps before leaving", "we aim for 400 ml in the fridge". The assistant, the
  brief and the plan read them; the home screen shows the day's pumped milk against the target.

**Step 5 — the shopping loop (removed)**

- The shopping list, the staff's running-low requests, receipts read by the model and the
  "fill a cart" hand-off were built in this step and taken out of the app on 22 October
  2026: the app is the baby's day. Their tables, functions, modules and permission rows
  left the database with migration 4600, together with the house (tickets, assets,
  contractors) and the hub; every row they held is kept as JSON in `public.retired_rows`.
- Photos are shrunk on the phone before upload (longest side 1600 px), for every photo type.

## 0. Brand

The app is **elnunu** (النونو, "the little one"): the little one's day, in everyone's
hands. The logo (a sitting teddy bear above the name, cocoa on ivory; `npm run icons` redraws every image of it), the
colour tokens, the display faces and the voice are described in `docs/BRAND.md`; the
components are in `components/Brand.tsx`, the files in `public/brand/` and `public/icons/`.

## 1. Database (Supabase)

The household's project is **home** (Supabase organization **Lan**, project ref `qjqekazawirrpwnwgbhd`). Two ways to get the
schema in; use one.

**A. GitHub integration (connected to this repo).** In the Supabase dashboard open the
project → Integrations → GitHub and set:

- *Supabase directory path*: `family/supabase`, or the default `supabase`: the repo-root
  `supabase` entry is a link to `family/supabase`, so both resolve to the family migrations.
  (An old, unrelated pipeline schema once sat there; it was removed with the YouTube studio.)
- *Production branch*: `main`. Migrations in `family/supabase/migrations` are applied when a
  change lands on `main`, so merge PR #10 (or whatever branch carries them). With Branching on,
  each PR also gets a preview database.
- If the "Supabase Preview" check on a `main` commit says *Remote migration versions not found
  in local migrations directory*, the directory the integration reads does not hold the family
  migrations. Migrations applied by hand are recorded in `supabase_migrations.schema_migrations`
  with the file's version and name (`20261010000100` onwards) so both routes agree.

**B. From your machine.**

```bash
cd family
npm install
npx supabase login                      # once
npx supabase link --project-ref qjqekazawirrpwnwgbhd   # project "home" in org Lan
npx supabase db push                    # applies supabase/migrations/* in order
```

What `db push` creates: the tables (`household, roles, modules, permissions, members,
presence_states, presence, work_schedules, audit_log, care_subjects, care_entry_types,
care_entries, care_custody` and the later ones), the RLS policies, the RPC functions the app
calls, and the shared starting data: roles, modules, the permission matrix, presence states
and the child's entry types. Nothing about a particular family is in the migrations; the
household itself comes next.

Auth settings in the Supabase dashboard (Authentication → URL configuration):
- Site URL: `https://elnunu.com`
- Redirect URLs: `https://elnunu.com/auth/callback`, `https://sparx-tsom.vercel.app/auth/callback`
  and `http://localhost:3000/auth/callback`

And under Authentication → Sign In / Providers → Email: **"Confirm email" ON**, with custom
SMTP set first (Authentication → Emails → SMTP Settings; Supabase's built-in sender is for
testing and sends only a few mails an hour). The order is custom SMTP, then "Confirm email"
ON, then the Google provider, all **before other families join**. Leave Google off until
then.

Why. Anyone can register an address that is not theirs, with a password, and while "Confirm
email" is off that account is confirmed at once. When the real owner later signs in with
Google or an e-mail link, Supabase puts her on that same account and the stranger's password
still works on it. ON narrows this (an unconfirmed account cannot sign in, and a Google, e-mail
link or "Forgot password" sign-in removes a password set before the address was confirmed); it
does not close it (a "Create account" tap or a confirmation-mail tap can still confirm the
account with his password on it). Read in the auth server's source, not tested on live.

**The app closes it (migration 7101): a password step, and a start code.**

- Joining needs a password typed on the join page, unless the account has none. When the
  signed-in session was not opened with the account's password (Google, an e-mail link, a
  reset link) and the account has a password, the page asks her to choose one: saving it
  replaces any other password and signs every other session out, then the page signs in with
  it and joins. `member_invite_accept` refuses until then (`password_first`). An account with
  no password at all (Google only) is not asked: nobody can sign in to it with a password. It
  must also have no other session signed in (a stranger could hold one: an anonymous sign-in
  that then took her address, or a sign-in he linked to it); when one is, the page signs it out
  and asks again, so she still joins with one tap.
- Starting a home needs a start code from an admin of the first home (Members, Home settings,
  Start codes; it works once, for seven days, sent as a link `/start/XXXX-XXXX-XXXX`). The
  first home's admins need none. Anyone else starting a home goes through the same password
  step. The limits stay behind it: 3 homes kept per account, 3 a day per
  account, 10 a day for everyone. `private.platform.start_code_needed` is the operator's
  switch (true; only the database owner can change it).
- Left open: an access token a stranger already holds works until it expires (an hour by
  default) for reading and everyday writes; his refresh tokens die when she chooses her
  password, and his token can no longer make an invite link, join, start a home, make a
  start code or add a phone for notifications.
- With "Confirm email" ON, someone who taps Create account on an invite meets the step once
  more after the confirmation mail; typing the same password again is fine.

Settings the step relies on (Authentication → Sign In / Providers and → Policies): no CAPTCHA
on sign-in, a minimum password length of 8 or less, and "Secure password change" and "Require
current password" off. With either of those on, the page tells her to sign out and in again,
or to use "Forgot password", which brings her back to the join page.

Keep these OFF (Authentication → Sign In / Providers): "Allow anonymous sign-ins", "Manual
linking" and the Phone provider. Each lets a stranger hold a session on her account that her
new password does not replace (an anonymous account that takes her address; his own Google or
phone linked to her account). Multi-factor (TOTP) enrolment is best off too: the app has no
screen for it, and a stranger who sets one up on her account stops her saving a password (the
page says so: "a second sign-in step that you did not set up"). The cure then is for Mido to
delete that auth user in Supabase and send a new link.

- Do not tap a confirmation mail you did not ask for.
- An admin who joined through the password step looks once at the Audit screen for that
  first hour: the new password does not undo what a stranger did before it.

#### Google sign-in

**Not before "Confirm email" is on** (just above, with what ON still leaves open). Leave the
Google provider off in Supabase until then.

"Continue with Google" on the login and invite screens: one tap, no password. It is
Google's own button (Google Identity Services) drawn on elnunu.com, so Google's screen
says *elnunu.com* and posts the ID token to the app's `/auth/google`, which turns it into
a session. The Supabase project's address never appears. Three places to set up, once:

1. **Google Cloud Console → APIs & Services → Credentials → Create credentials → OAuth
   client ID**, type *Web application*.
   - Authorized JavaScript origins: `https://elnunu.com` (and `http://localhost:3000`
     for local work).
   - Authorized redirect URIs: `https://elnunu.com/auth/google` (and
     `http://localhost:3000/auth/google`), plus
     `https://<project-ref>.supabase.co/auth/v1/callback` for the fallback below.
   - **Branding** (Google Auth Platform → Branding): app name *elnunu*, the logo, home
     page `https://elnunu.com`, authorized domain `elnunu.com`, a support e-mail. Until
     the brand is verified Google shows the domain, "elnunu.com", rather than the name;
     verifying it (the Verification Centre, with the domain proven in Search Console) is
     what makes it say "elnunu". Publish the app, or add the family's addresses as test
     users while it is in testing.
2. **Supabase → Authentication → Sign In / Providers → Google**: enable, paste the client
   ID and secret, save. (Not the "OAuth Server" page, which is for letting other apps sign
   in with elnunu and is not needed.) Supabase checks that the token Google posts was
   issued to this client ID.
3. **Vercel → Environment Variables**: `NEXT_PUBLIC_GOOGLE_CLIENT_ID` = the client ID
   (`VERCEL_ENV.md`), then redeploy.

Fallback: without that variable, or when Google's script cannot load, the button uses
Supabase's own redirect flow instead. It works the same, but Google's screen then shows
the Supabase project's address. Until the provider is on in Supabase, either way, the
button says so and the e-mail ways still work. A Google account joins a home through an
invite link, like any other. Google puts a person on the account that already has their
address, which is why "Confirm email" comes first: with it on, a password a stranger set on
that address before it was confirmed is removed when the real person signs in with Google.

#### Sign in with a text (SMS)

"Continue with your phone" on the login and invite screens: the mobile number, then the code
Supabase texts through Twilio (`components/PhoneSignIn.tsx`). A number typed without a country
is read as a UAE one (`lib/phone.ts`); +44… and 0044… keep their own. A number new to the app
becomes a new account with no e-mail, which joins a home by its invite link like any other;
"Signed in as" then shows the number. No migration: the database already took accounts
with no e-mail.

Set up once: **Supabase → Authentication → Sign In / Providers → Phone**: enable, SMS provider
Twilio (or Twilio Verify), Account SID, Auth Token and the Messaging Service SID or sender.
Until then the button says "Text sign-in is not switched on yet" and the e-mail ways work.

Every text costs money, and an open sign-in box is what "SMS pumping" fraud looks for (bots
asking for codes to expensive numbers). Two guards, both on Mido's side:
- **Twilio → Messaging → Settings → Geo permissions**: tick only the countries the family's
  phones are from (the UAE, and any other a carer's number is in). Texts to anywhere else are
  refused before they cost anything.
- **Supabase → Authentication → Rate Limits → "SMS messages sent"**: per hour for the whole
  project; 30 is plenty for one family. Each number may ask once a minute in any case.

#### Passkeys

A passkey is Face ID, a fingerprint or the phone's PIN instead of a password. A signed-in
person adds one under **More → Sign-in** (`components/PasskeyCard.tsx`), where old ones are
removed too. After that the login and invite screens offer it in the e-mail box's autofill, and
through "Sign in with a passkey" under the other ways. Where the browser has none, or they are
off in Supabase, the card and the link do not show.

Set up once: **Supabase → Authentication → Passkeys**: enable; Relying Party Display Name
*elnunu*; Relying Party ID `elnunu.com`; Origins `https://elnunu.com` (and `https://www.elnunu.com`
if that address serves the app). **Do not change the ID later**: every passkey made under it
stops working. Passkeys work on that address only, so not on Vercel previews. Supabase marks
the feature experimental; `@supabase/supabase-js` 2.105 or later has it on by default.

### Set up the household (once per family)

The household's name, the people and the child come from one file, written to
the project by a script from your machine. Every value can be changed in the app later;
run the script again after editing the file and it updates what changed.

```bash
cp .env.example .env.local        # fill NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
                                  # and SUPABASE_SERVICE_ROLE_KEY
cp household.example.json household.json   # names, roles, e-mails, the child's name and birthday
npm run setup:household -- household.json --accounts
```

`household.json` is ignored by git. The example file documents every field: roles (`admin`,
`family_carer` for the nanny and relatives, `sitter`), presence, work days, who breastfeeds, work hours, the
child's name in Arabic and Russian for the simple screen, night window, ambulance number,
blood group, doctor. The whole file is checked before the first write. Members match by `id`
(every run prints each member's id), else by e-mail, else by name; a member linked to a
sign-in account keeps that link unless the file says `"relink": true`; a deactivated member
comes back only with `"active": true`; members in the home but not in the file are listed
and left alone unless `household.deactivate_missing` is true. With `--accounts` the script creates a sign-in account for every member
with an e-mail and links it; each person then uses "Forgot password" on the sign-in screen to
choose their first password. Without it, each person joins with an invite link from the Members
screen: since migration 7097 an e-mail on the list links no account by itself.

The child's log keeps the internal module key `lana` (the first household's name, now just
an id in SQL and permission checks); every screen shows the name from the data.

### Verify the database on its own (optional, any machine with Postgres 16)

```bash
npm run db:test          # creates a scratch DB, runs migrations + supabase/tests/rls_test.sql
```

The same run is the `family` job of the repo's GitHub Actions workflow
(`.github/workflows/ci.yml`): every pull request and every push to `main` applies the whole
migrations folder to a fresh Postgres 16 and runs the RLS checks, after the app's typecheck and
unit tests. Since the Supabase integration applies migrations to the household's project when a
change lands on `main`, a migration that does not apply fails there before it reaches the
project.

Against the real project instead: `SKIP_STUB=1 PSQL="psql '<connection string>'" ./supabase/tests/run-local.sh`
(this writes test rows; use it on a fresh project only).

## 2. App (Vercel)

The Vercel project builds this folder (`rootDirectory = family`). Set two environment
variables in Vercel (Production and Preview) and redeploy:

```
NEXT_PUBLIC_SUPABASE_URL=https://qjqekazawirrpwnwgbhd.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_USKFwTlyUZFxansVpZHWFQ_eBjVjJt6
```

Until they are set the app shows a "Not connected yet" screen.

One more, optional, for the server only (no `NEXT_PUBLIC_`): `MEAL_IDEAS`. Unset, the food
guide and the meal ideas under Feeding do not exist. `MEAL_IDEAS=parents` shows them to a
home's parents; `MEAL_IDEAS=all` to everyone who sees the week's plan. Any other word is off.
The plan's "Change the week" button rides on the same switch (a parent's only, with either word).
They are health text: `docs/HEALTH_CLAIMS.md` is the list of every line and says where its
review stands (the rules, the questions and the rows added on 7 December and after have not
been read yet; it is the paper to hand to the reader). Redeploy after a change.

And `PHOTO_CONSENT`, also for the server only. Unset, nothing asks: photos are added as before.
`PHOTO_CONSENT=1` makes a home's first photo on the log wait for a parent to read and accept
the consent wording (`lib/photo-consent.ts`); who accepted, when, and which wording are stored
(`photo_consents`). A home that has photos already is asked at its next photo and keeps the
ones it has. To undo, remove the variable and redeploy: answers already given stay stored and
nothing is deleted. The wording is a draft until Mido approves it; leave the switch off until
then.

Local: `npm run dev` → http://localhost:3000.

### Domain: elnunu.com

The app lives at `https://elnunu.com`; `sparx-tsom.vercel.app` keeps working as a fallback.
The code never hard-codes the host (sign-in links, callbacks and redirects all use the
request's own origin), so attaching the domain is configuration only:

1. Vercel → project `sparx-tsom` → Settings → Domains → Add `elnunu.com` (Vercel adds
   `www.elnunu.com` as a redirect to it). Vercel then shows the records to set.
2. At the registrar's DNS: an `A` record for `@` → `76.76.21.21`, and a `CNAME` for `www` →
   `cname.vercel-dns.com`. If the domain is registered through Vercel, nothing to do.
   Wait for the Domains page to show "Valid configuration"; the certificate is automatic.
3. Supabase → Authentication → URL configuration: Site URL `https://elnunu.com`, and add
   `https://elnunu.com/auth/callback` to the redirect allow-list (keep the Vercel one). Until
   this is done, e-mail links land on the old site URL.
4. Vercel → Settings → Environment variables: `VAPID_SUBJECT=https://elnunu.com` (optional;
   push subscriptions made on the old host carry on working).
5. On each phone, re-add the app to the home screen from `elnunu.com` so the icon opens the
   new address; the old one still works.

## 3. Adding a household member

1. Members → **+ Add**. Name, e-mail, role, relationship. Save.
2. Tell them to open the app and sign in with that e-mail. That is all; the first sign-in
   links the account. (Or add them to `household.json` and run `npm run setup:household --
   household.json --accounts` again.)
3. For staff, set *Work days* on their member page. For anyone, set *Presence*.

**Another child** (a parent only): Members → **Add a child**. Name, birth date, girl or boy;
up to 4 children. With two or more, a tap on a child's row puts that child away after the name
is typed (the log is kept; "Bring back" under "Put away:"), and the child's name at the top of
Home switches between them (`docs/DESIGN.md`, "More than one child").

New role: Members → Roles and permissions → *Add a role*, then tick what it may do.
New kind of Lana entry (solids, teething…): insert a row in `care_entry_types` with its
`fields` JSON (a Settings screen for this is in `LATER.md`); no migration is needed.

**Age stages** (`lib/stage.ts`, migration `…5800`): one table, from the birth date, of what is
usual now: awake window, naps, the longest gap between milk feeds (3 h under 6 months, 4 h to
12; `home_summary`'s next feed due uses the same; from 12 months milk has no due time), and meals. Home's fourth row is
Meal from 24 weeks; the + menu offers Meal from then (or once one was logged); Home's day cards
(below the log rows) show "Food today" (meals, new foods this week, allergens this week, the last reaction) and "N of
M naps"; the guide's "last feed" warning moves with the stage; the helper is told the stage
and today's meals. Pumping fades on its own: the Pump row and Home's pumping cards go
two weeks after the last pump (the part stays while bottles are in stock).

**From 12 months** (`docs/AGES.md`, migration `…6500`): no daily count is judged, milk has no
clock, and a kind shows only when the family logs it; under 12 months nothing changes.
`lib/golden-baby.test.ts` holds a baby's results to main's, stored in
`lib/fixtures/golden-baby.json` (never regenerated: a stored value changes by hand, for a named
exception). `supabase/tests/toddler_homes.sql` adds four toddler homes for screenshot mode, and `toddler_days.sql` gives each its saved day (CI loads both after the suite).

## 3a. Another family

Since migration 3900 one deployment holds many homes (`docs/MULTI_HOME.md`): every
row carries its `household_id`, row security keeps each home to itself, and a
signed-in account that is in no home gets the "Not in a home yet" screen: ask for an
invite link, or start a home. An admin invites people from the Members screen: add
the name and role, then *Send an invite link* (any e-mail they sign in with joins
them as that member; migration 5300). That is the only way in: an e-mail on the row
links nothing (migration 7097). Joining asks for a password on the invite page unless the
account has none, and starting a home needs a start code from an admin of the first home
(migration 7101; section 1, Auth settings). One account keeps at most 3 homes it started and
starts at most 3 in a day; everyone together starts at most 10 in a day.
Since migration 4300 one account can be in several homes (a grandmother helping two
families): the Me screen lists them with a switcher and "Create another home", and
an admin can delete a home from the Members screen by typing its name. The setup
script still works too: it writes the home named in its file, and `npm run
setup:household` on a deployment with several homes needs `household.id` or a
`household.name` to match.

A separate deployment per family (below) remains possible, and is the stricter choice
when two families must never share a database at all:

1. **Supabase.** Create a project. Note its URL, the publishable key, the service-role
   key and the JWT secret (Settings → API). Apply the schema with `npx supabase link
   --project-ref <ref> && npx supabase db push` from `family/`, or connect the GitHub
   integration to a fork of this repo (section 1A).
2. **Household.** `household.json` for that family, then `npm run setup:household --
   household.json --accounts` with that project's values in `.env.local`.
3. **Auth.** Authentication → URL configuration: Site URL and the `/auth/callback`
   redirect for the address the app will live at. Authentication → Providers → Email:
   keep "Confirm email" on (custom SMTP first), or switch sign-ups off and rely on
   `--accounts`. Google sign-in: the provider setup above, optional, and only once
   "Confirm email" is on.
4. **Vercel.** New project from the repo, root directory `family`, the variables in
   `VERCEL_ENV.md` (the two public Supabase values at least; the assistant, push and cron
   ones to taste), then a domain if they want one.
5. **Phones.** Open the address, sign in, Add to Home Screen.

`.env.local` and `household.json` are per family and never committed. The vaccine
schedule shipped is the Abu Dhabi one; a family elsewhere edits it in the app
(`/members/types` is not it; the vaccine book has its own admin rows in
`vaccine_schedule`).

## 4. Where things are

```
supabase/migrations/   20261010000100_foundation.sql   members, roles, permissions, presence, audit, RLS
                       20261010000200_care_log.sql     subjects, entry types, entries, custody, RPCs
                       20261010000300_seed_household.sql  roles, modules, permission matrix, entry types (no family data)
                       20261010000400_step2.sql        timers, calendar, photos bucket (and shopping, dropped in 4600)
                       …                                one file per release since; 3500 = any household
supabase/tests/        rls_test.sql (the database checks), 01_test_household.sql (the household the
                       checks act as), run-local.sh, local auth stub, demo_data.sql,
                       toddler_homes.sql (four homes at 12 to 36 months), toddler_days.sql (their saved days)
app/(app)/             home, baby/, calendar, send (the carer's Today), members/, audit, me
components/            EntryForm (renders `fields`), LanaNow (the child's one-tap screen), CustodyToggle…
lib/                   supabase clients, offline queue, names (the child from data), time helpers, types
scripts/               setup-household.mjs, seed-accounts.mjs, make-icons.mjs
household.example.json the household file to copy and fill in
```

## 5. Known limits in this step

- Sign-in is e-mail and password; "e-mail me a link" remains as a fallback. Passkeys are not a primary sign-in method in Supabase Auth
  today (see *Decisions needed* in the PR). On iPhone the link opens in Safari, not inside
  the installed app; signing in once in Safari before "Add to Home Screen" avoids that.
- A denied **direct** table read over the Supabase REST API is blocked by RLS but cannot be
  written to `audit_log` by the database itself (Postgres runs GET requests read-only and
  rolls back a denied write). Everything the app does goes through the RPC functions, which
  do audit denials. Supabase's own API logs record the raw request.
- Family chat: one shared stream of messages and photos for everyone at home (`/chat`); the assistant and photos are on for every role.
- Lana's day page and Trends compare her feeds, diapers and sleep with typical ranges for her exact age and flag a short day; from 12 months they give a plain count of what was logged and judge nothing.
- Vaccine book (`/lana/vaccines`): the UAE childhood schedule dated from her birthday, record what was given and where, next visit on the home screen and the calendar, and in the doctor's export.
- Paediatrician card (`/lana/doctor`): doctor, hospital, call, book, directions, questions for the next visit, upcoming vaccines and appointments, past visits.
- Screenshot mode: build a local database with `supabase/tests/run-local.sh`, load `supabase/tests/demo_data.sql`, then run the app with `FAMILY_LOCAL_DB=<database>`. Pages read that database through psql as the member named by a `shot_as` cookie (defaults to Mido). Never set in production.
- Every environment variable, what it powers and where to get it: `VERCEL_ENV.md`.
- Lana first: Home is her place (state, one-tap log, next feed, pumping, the handover, her guide), the Lana tab has Today, Patterns, Week, Handover and Ask, plus Emergency and When to call. The rest of the household sits below a divider. Shopping, the pet, the house and the Home Assistant hub were removed from the app and then from the database (migrations 4600 and 4800, rows archived in `public.retired_rows`). `household.hidden_modules` still switches a module off for everyone without touching its data.
- A bottle feed takes its milk out of the fridge stash (oldest first); a pump logged from Home goes into the fridge; while Mama is away the fridge plan says how many bottles are coming and whether to thaw a bag.
- Push notifications are not in yet (they need web-push keys and a scheduler; see LATER.md).
