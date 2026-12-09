# Many homes in one deployment

Until migration 3900 a deployment served one family: one `household` row, one
member list, one Supabase project per family. From 3900 one deployment holds
many homes. A person signs up, creates a home or is invited into one, and sees
nothing of any other.

## The model

- **A home is a row in `household`** (uuid id). Everything a family writes
  carries `household_id`: members, the child, entries, milk, medicines, calendar,
  notes, chat, the helper's chats and memories, audit rows, push
  subscriptions. (The shopping and house tables left with migration 4600.)
- **One account, several homes** (since migration 4300). A member row is one
  person in one home; an account holds one in each home that listed its e-mail,
  and `(household_id, user_id)` and `(household_id, email)` are what is unique.
  Every request from the app names the home its screen shows: an `x-home`
  header the browser client and the app's own API calls (`apiFetch`) carry
  from the page's bound home, and the server client sends from that header,
  else from the cookie the app keeps per device (`lib/home-cookie.ts`). A
  named home the account is not in is refused (migration 4700): nothing runs
  as it, and `me()` says `not_in_home` with the homes to pick from, which the
  layout offers. Only a request naming no home starts from the account's
  chosen row (`private.account_home`, set by `home_switch`), else the oldest.
  So a switch on one phone never moves another phone's next write, a tab
  bound to one home never writes into the home another tab moved the cookie
  to, and a phone still showing a home the account was removed from writes
  nowhere. `my_homes()` lists the homes and `me().homes` counts them. A
  grandmother helping two families signs in once and switches on her Me
  screen. The offline queue stamps every kept entry with its home and replays
  it there: that one request names that home instead.
- **Who you are decides which home you see.** `private.current_household_id()`
  is the home of the signed-in member (or of the previewed member in "view as").
  Every home-scoped table has one extra *restrictive* row-security policy,
  `household_id = private.current_household_id()`, on top of its existing
  permission policies. Restrictive policies AND with the others, so nothing
  that was forbidden is now allowed, and nothing from another home is visible.
- **Definer functions see one home too.** Supabase's `postgres` role bypasses
  row security, so a function marked `security definer` owned by it would not
  get the policy. Since migration 4000 every definer function in `public`
  belongs to `app_rls`, a role row security applies to: inside them the home
  policy filters every read and write, and a permissive policy for `app_rls`
  gives them, within that home, all the power they had. Seven stay with
  `postgres` because they must see across homes: `current_member_id`,
  `has_permission`, `link_current_user`, `household_create`, `my_homes`,
  `home_switch`, `household_delete`. The helpers in
  `private` (`subject_module`, `entry_module`, `default_subject`,
  `admin_names`, `subject_names`) also answer only for the caller's home.
  **A new definer function must be given to `app_rls`** (`alter function …
  owner to app_rls`); the database suite fails if one is left with `postgres`.
  Composite foreign keys (`household_id, member_id` and `household_id,
  subject_id`) mean a row cannot point at a member or child of another home
  whoever writes it.
- **Shared definitions stay shared**: roles, the permission matrix, modules,
  entry types, presence states, the vaccine schedule, activities and the
  helper's skills are one set for the deployment. Since migration 4100
  only the first home's admins change them (`private.platform_home()`, which
  reads the id stored in `private.platform` since migration 7097: no home can
  make itself the first one; `me().platform` says whether you are there), and the editors say so to
  everyone else. Per-home copies are a later step, if a family ever needs
  its own matrix.
- **New rows know their home.** `household_id` defaults to the caller's home.
  While a deployment has exactly one home, a script writing with the service
  role (which has no member) lands there too; with two or more homes a script
  must say which, and `setup-household.mjs` does.

## Joining

- **Create a home:** a signed-in account calls
  `household_create(name, timezone, child name, birth date, sex, your name)`.
  It becomes the home's first admin, the child is made, and the account runs
  as that home from then on. An account in no home gets the screen on sign-in;
  a member makes another home from "Create another home" on the Me screen. If
  the e-mail is already on some home's list, the first sign-in lands there
  first; making a home of their own is the deliberate step after.
- **Be invited, by link** (migration 5300): an admin adds a name and role on
  the Members screen, then taps *Send an invite link* under the name; the
  phone's share sheet (or the clipboard) carries `/join/<token>`. Whoever opens
  it sees the home, the name and who sent it (`member_invite_peek`, signed in
  or not), signs in with any e-mail (the device keeps the token in a cookie for
  an hour, so an e-mail link comes back to the join screen through
  `/auth/callback`), and one tap makes the account that member
  (`member_invite_accept`): the row takes the account and its real e-mail, a
  placeholder account that never signed in is deleted, and the account runs as
  that home from then on. A link is good for seven days and one account; it
  never takes over a row whose account has signed in, and an account already
  in that home stays who it is there. The Members screen shows who has signed
  in (`members_accounts`).
- **No joining by e-mail** (since migration 7097). An e-mail on a member row
  links no account: with "Confirm email" off, whoever signed up first with an
  address an admin typed used to become that member. Accounts linked before
  stay linked. The setup script links the accounts it makes itself, with the
  service role, and a signed-in user cannot set a row's account by a direct
  write. An account in no home gets a screen that says to ask for an invite
  link; starting a new home is a second, deliberate tap. One account keeps at
  most 3 homes it started (the homes it made that still exist; joined ones do
  not count) and starts at most 3 in any 24 hours; everyone together starts at
  most 10 in any 24 hours. For both day limits deleted homes count, so deleting
  and remaking frees no place that day. An account in no home leaves no row in
  any home's audit log.
- **"Confirm email" must be ON** in Supabase Auth (after custom SMTP) before
  the Google provider is switched on and before other families join; leave
  Google off until then. It narrows a hole and does not close it. Joining is by
  invite link only, but a stranger can register a person's address first, with
  a password. While it is off, that account is confirmed at once: when the
  person signs in with Google or an e-mail link, Supabase puts them on that same
  account and the stranger's password still works, so the stranger is them in
  their home. With it on, the stranger's account stays unconfirmed, an
  unconfirmed account cannot sign in, and Google, an e-mail link and "Forgot
  password" each remove a password set before the address was confirmed. What
  is left: the person taps "Create account" with her own password on an address
  a stranger registered first (Supabase keeps the first password, and her tap on
  the confirmation mail confirms the account with it), or taps a confirmation
  mail she did not ask for. Until the join page closes that, each invited person
  sets their password once more under More → Password after joining, and taps
  no confirmation mail they did not ask for. If it answers that the new password
  must be different from the old one, the password on the account is already
  theirs and there is nothing more to do (not tested on the live project). An
  admin who joined this way also looks once at Members and the Audit screen for
  a person or an invite link they did not make. README, "Auth settings", has it in
  full, with what was read in the auth server's source and not tested.
- **Leave or delete:** an admin deactivates a member on their page, as before.
  An admin deletes the whole home from the Members screen by typing its name
  (`household_delete`): every row the home owns goes with it by cascade, the
  audit row outlives it, and the home's folder in the photos and backups
  buckets is a work order in `home_cleanups`: the deletion route removes it
  at once when it can, the daily cron retries what is still pending, and the
  screen says whether the files are gone or still being removed. The first
  home on the deployment cannot be deleted from the app: it holds what every
  home shares.

## Phases

1. **Schema and scoping** (migration 3900, this PR): the model above, `me()`
   by home, `household_create`, the test suite with a second home and
   cross-home checks, the setup script explicit about the home.
2. **The screens:** "Create your home" for an account that is in no home;
   login copy; README and handover for self-serve.
3. **The audit** (migration 4000): every definer function owned by `app_rls`;
   each id-taking RPC called from a second home with the first home's ids in
   the suite, all refused; composite home foreign keys. Still open: backups
   and the push cron per home (both use the service role across homes today);
   shared definitions per home or locked.
4. **Running it** (migration 4100): backups per home (`home-<id>/run-<stamp>`
   in the bucket, listed and downloadable by that home's admins only); push
   notifications stamped with the member's home; the four shared-definition
   editors locked to the first home; the photos bucket per home (uploads go
   under `home-<id>/…` and the bucket policies check the folder; photos from
   before many homes are the first home's). The timezone and currency lookups
   written as `from household limit 1` are safe since phase 3: inside an
   `app_rls` function row security leaves exactly the caller's home.
5. **One account, several homes** (migration 4300): the uniqueness of a member
   moves from the account to the home; the account's chosen home
   (`home_switch`, the switcher on the Me screen); "Create another home";
   deleting a home by name (`household_delete`, with the bucket folders
   removed by `app/api/home/delete`); the sign-in screen greets the home this
   device last signed in to. Then (migration 4500) the home on screen binds
   each request, the offline queue replays into the home an entry was made
   in, and a deletion's file cleanup is a retried job with an honest status.
6. **Later:** a home's own subdomain; per-home copies of the shared
   definitions, if a family ever needs its own matrix.

## What does not change

Your family's deployment keeps working as it is: the one existing home gets
an id, every row is stamped with it, and nothing moves. The old
`household.json` setup still works against a deployment with one home.
