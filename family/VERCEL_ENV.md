# Environment variables on Vercel (project `sparx-tsom`, root directory `family`)

Every variable the app reads, what stops working without it, and where the value
comes from. Set each one for **Production** and **Preview** unless noted. Mark the
ones flagged *Sensitive* as Sensitive in Vercel so they can never be read back.
Values for the generated ones are in the setup note sent in chat; secrets are never
committed here.

Check what is set: Vercel → Project → Settings → Environment Variables, or
`vercel env ls --environment production` with the CLI.

## 1. Must have (the app does not work without these)

| Variable | Sensitive | Where to get it | Without it |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | no | `https://qjqekazawirrpwnwgbhd.supabase.co` | Nothing loads; the site shows "not configured". |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | no | Supabase → project `home` → Settings → API → publishable key (`sb_publishable_…`). `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is accepted as an alias. | Same as above. |

## 2. Needed for the assistant (Ask, morning brief, receipts, cart report, weekly plan)

Pick **one** of the three ways.

**A. An API key** (simplest)

| Variable | Sensitive | Where to get it | Without it |
|---|---|---|---|
| `ANTHROPIC_API_KEY` (or `ANTHROPIC_API_SECRET_KEY`, either name works) | yes | console.anthropic.com → API keys. Create it **inside a workspace**, not at organisation level. | Ask and the brief say "not set up"; everything else works. |
| `ELEVENLABS_API_KEY` | no | elevenlabs.io → Profile → API keys. Optional `ELEVENLABS_VOICE_ID` (default "Matilda") and `ELEVENLABS_MODEL` (default `eleven_multilingual_v2`; `eleven_flash_v2_5` costs half). | Listen and read-aloud use the phone's own voice (its warmest female one). |
| `ANTHROPIC_WORKSPACE_ID` | no | Only if the key is organisation-level and the API answers "not scoped to a workspace": console → Settings → Workspaces. | That 400 error on the brief card. |

**B. No key, Workload Identity Federation**

| Variable | Sensitive | Where to get it |
|---|---|---|
| `ANTHROPIC_FEDERATION_RULE_ID` | no | Claude Console → federation rule for this project (`fdrl_…`). Issuer `https://oidc.vercel.com/ahmedmsharara-4731s-projects`, subject `owner:ahmedmsharara-4731s-projects:project:sparx-tsom:environment:production`. |
| `ANTHROPIC_ORGANIZATION_ID` | no | Console → Settings → Organization (uuid). |
| `ANTHROPIC_SERVICE_ACCOUNT_ID` | no | Console → service account in the workspace (`svac_…`). |
| `ANTHROPIC_WORKSPACE_ID` | no | Only if the rule spans several workspaces. |

Also switch on *Secure backend access with OIDC federation* in the Vercel project
(Settings → Security). Vercel then provides `VERCEL_OIDC_TOKEN` on its own; the app
hands it to the SDK as `ANTHROPIC_IDENTITY_TOKEN`. Leave the key variables unset.

**C. Through Vercel AI Gateway** (built, off until the key is set)

| Variable | Sensitive | Where to get it | To undo |
|---|---|---|---|
| `AI_GATEWAY_API_KEY` | yes | Vercel dashboard → AI Gateway → API Keys → Create key. | Delete it and redeploy: calls go straight to Anthropic again with A or B. |

Set, every model call (helper, briefs, story, milk photo, vaccine card, meal plan, memory
suggestions) goes to `https://ai-gateway.vercel.sh` with the same Anthropic SDK and requests;
A and B are not read (keep them for the undo). The code (`lib/server/anthropic.ts`) adds the
gateway's `anthropic/` prefix to the model ids, so `ASSISTANT_MODEL` and the tier settings keep
their plain ids. Anthropic's server-side model fallback is dropped on the gateway (it has no
such feature; it fails over between providers itself). The audit rows then name the model as
`anthropic/claude-…`. Who pays: the gateway's own credits, unless the Anthropic key is added
under AI Gateway → Bring Your Own Key in the Vercel dashboard, which bills Anthropic as now.

**Optional tuning**

| Variable | Default | Notes |
|---|---|---|
| `ASSISTANT_MODEL` | `claude-opus-5-5` | Any current Claude model id. |
| `ASSISTANT_EFFORT` | `medium` | `low`, `medium` or `high`. |

**Model routing (built, off)**

The helper can send lighter requests to a cheaper model (`lib/assistant/model-route.ts`; the
README's helper section says how it decides). Nothing below is set today, and with nothing
set every request goes to `ASSISTANT_MODEL`, as before.

| Variable | Default | What it does | To undo |
|---|---|---|---|
| `ASSISTANT_ROUTING` | unset (off) | `1` switches routing on. Any other value, or none, is off: every request is top tier and goes to `ASSISTANT_MODEL`, and the three settings below are not read. | Delete it (or set it to `0`) and redeploy. |
| `ASSISTANT_MODEL_LIGHT` | `ASSISTANT_MODEL` | The model for the light tier: a milk photo, a short single question about today's log, and a log line typed in any language ("baby drink 120ml milk", "tulog na si baby"). Log lines are booked in their own daily lane, 30 a home by default (`assistant_daily_log`; README, *Spending limit*). | Delete it: the tier goes back to `ASSISTANT_MODEL`. |
| `ASSISTANT_MODEL_STANDARD` | `ASSISTANT_MODEL` | The model for the standard tier: the morning brief, the evening digest, the story, the week note, the week plan, and a how-to question on one topic. | Delete it. |
| `ASSISTANT_MODEL_TOP` | `ASSISTANT_MODEL` | The model for the top tier: anything about illness or crying, any red-flag word, every question not in English, and everything no lighter rule fits. | Delete it. |

Order to switch on, when the time comes: set one tier's model, then `ASSISTANT_ROUTING=1`,
redeploy, and read `docs/queries/assistant_usage.sql` in the Supabase SQL editor a day later.
Before that, the same query already shows (columns `rules_say_light`, `rules_say_standard`) how
many of each day's calls the rules would have moved, and `npm run eval:assistant -- --model <id>`
marks a candidate model on the eval set (`-- --group log_line --model claude-haiku-5-5` marks it
on the log lines alone). With routing on, log lines use the log lane's own limit
(`assistant_daily_log` in `household.settings`, 30 by default), not the home's 40 questions. A variable changed in Vercel takes effect on the
next deploy.

## 3. Needed for push notifications and the daily cron

| Variable | Sensitive | Where to get it | Without it |
|---|---|---|---|
| `VAPID_PUBLIC_KEY` | no | Generated once with `npx web-push generate-vapid-keys`. Already generated; see the setup note. | Me → Notifications cannot subscribe. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | no | Same value as `VAPID_PUBLIC_KEY` (the browser needs it). | Same. |
| `VAPID_PRIVATE_KEY` | **yes** | From the same generation. | Pushes fail to send. |
| `VAPID_SUBJECT` | no | `mailto:` + your e-mail, or `https://elnunu.com`. | Push services reject the sender. |
| `SUPABASE_SERVICE_ROLE_KEY` | **yes** | Supabase → Settings → API → `service_role` secret. | The cron cannot read subscriptions or write notifications. |
| `SUPABASE_JWT_SECRET` | **yes** | Supabase → Settings → API → JWT Settings → JWT Secret. | The cron cannot act as each member, so no brief, no reminders, no weekly plan. |
| `CRON_SECRET` | **yes** | Any long random string. Already generated; see the setup note. Vercel sends it as `Authorization: Bearer` on cron calls. | The cron route refuses every call. |

`vercel.json` schedules `/api/cron/daily` at 06:55 Dubai. The Hobby plan allows one
daily cron; on Pro add `{ "path": "/api/cron/often", "schedule": "*/15 * * * *" }`
for bottle reminders between the daily runs.

## 4. Optional

| Variable | Notes |
|---|---|
| `PLAN_EVERY_DAY=1` | Draft the weekly plan every day instead of Sundays, while trying it out. |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google's own sign-in button on the login and invite screens: the OAuth client id (public by design; README, *Google sign-in*). Without it the button still works through Supabase's redirect, but Google's screen then says "Sign in to qjqekazawirrpwnwgbhd.supabase.co" instead of elnunu.com. |
| `NEXT_PUBLIC_APPLE_SIGNIN=1` | "Continue with Apple" on the login and invite screens. Set it only once the Apple provider is on in Supabase (README, *Apple sign-in*); unset, no Apple button shows anywhere. Build-time: redeploy after changing it. The Supabase secret behind it lasts six months at most: renew it there (`scripts/apple-secret.mjs`). |
| `PHOTO_CONSENT=1` | **Leave unset until Mido approves the wording** (`lib/photo-consent.ts`, a draft). Set to `1`: a home's first photo on the log waits for a parent to read and accept the consent screen; who, when and which wording are stored. Homes that already have photos are asked at their next one and keep what they have. To undo: delete the variable and redeploy; nothing is deleted and answers already given stay stored. Needs `SUPABASE_SERVICE_ROLE_KEY` only for erasing removed photos' files at once (without it the daily cron does it). |
| `FOOD_WATCH` | The new-food watch: a 3-day checklist after each new food a baby under one eats, on Meals and Home (`lib/food/watch.ts`, migration `…7210`). Unset: off. `1`: on. **Stays off until P30 to P34 of `docs/HEALTH_CLAIMS.md` are read**; needs `MEAL_IDEAS` as well, and shows only where `MEAL_IDEAS` shows the guide (with `parents`, to that home's carers too). Off, no screen reads anything more. To undo: delete it and redeploy; signs already saved stay on their meals as reactions. No model call. |
| `VACCINE_CARD` | Reading a photo of the vaccine card into the book (`/baby/vaccines/card`). Unset: the first home only (Mido's). `all`: every home; set it only after Mido says so. `off`: no home. Each page read is one model call inside the helper's daily limits, and at most 8 a home a day (README, *Spending limit*). |
| `VACCINE_CARD_MODEL` | The model that reads a card page. Unset: the app's main model (`ASSISTANT_MODEL`, or the top tier when routing is on). |
| `STRETCH_HEADS_UP` | What to Expect, step 1: a push to parents with the morning job, and a notice on Home, four days before a tough stretch of the weeks calendar begins (`lib/stretch-heads-up.ts`). Step 2 under the same switch: Home notices on the first day of a stretch and the day after its last, and the firsts and photos of a past stretch on Week by week. Step 3, the notice when the log shows three or more shorter nights inside a tough sleep stretch, has its own switch below, `STRETCH_REASSURE`. Step 4 needs no switch of its own: for a baby born before 37 weeks every one of these counts from the due date. Step 5 too: the monthly story's "The month ahead", and a story for each child, not only the first. A parent can turn the stretch notices off for herself under Me, Notifications. Unset or `off`: no home. `platform`: the first home only (Mido's). `all`: every home; set it only after Mido says so. No model call. |
| `STRETCH_REASSURE` | What to Expect, step 3, on its own switch (10 December, Mido's ask): Home's "3 shorter nights · Fits this stretch" notice and the card on Week by week, shown when the log holds three or more shorter nights in a row inside a tough sleep stretch (`lib/stretch-reassure.ts`). It decides from the log, so it waits for the pilot's real logs before every home gets it. Shown only where `STRETCH_HEADS_UP` is on too. Unset or `off`: no home. `platform`: the first home only (Mido's). `all`: every home where the stretch notices are on; set it only after Mido says so. No model call. |

## 5. Never set on Vercel

| Variable | Why |
|---|---|
| `FAMILY_LOCAL_DB` | Screenshot mode: points the app at a local Postgres through psql. Local only. |
| `MEMBER_EMAILS` | Only for `npm run seed:accounts` from your machine. |
| `TRACE` | Local debug logging. |
| `ANTHROPIC_IDENTITY_TOKEN`, `ANTHROPIC_IDENTITY_TOKEN_FILE`, `VERCEL_OIDC_TOKEN` | Set by the code or by Vercel at runtime, never by hand. |

## 6. How to confirm each one from the phone

- Supabase pair: the login page loads and sign-in works.
- Assistant: Home → the brief card shows a brief, not "not set up"; Chat → Ask answers.
- Push: Me → Notifications → the toggle turns on and a test notification arrives.
- Cron: Vercel → Project → Cron Jobs shows the 06:55 run succeeded; the brief card is fresh the next morning.
- Service role and JWT secret: the cron run logs no "not configured" line.

## 7. After changing variables

Vercel only reads variables at deploy time. After adding or changing any, open the
latest Production deployment and choose **Redeploy**.
