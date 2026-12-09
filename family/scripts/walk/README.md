# The side-by-side walk

Opens every route on an old build and a new one, as each person of Lana's demo home and of the four
toddler homes, and compares what each page says. It is how a change is shown to leave a baby's home
alone (see `docs/AGES.md`, "Each step is ... checked the same way").

    scripts/walk/run.sh <label> <old family dir> <new family dir> [who ...]

- The old side is usually a second checkout of `main` (`git worktree add /tmp/base origin/main`,
  then `npm ci` in its `family/`). Each side's database is built from its own checkout's migrations
  and seeds, at the same moment, so the clocks match.
- People: `mido dana wafa lilly` (Lana's home; Wafa is on the simple screen), `noor12 adam18 maya24
  yusuf36` (the parents of `supabase/tests/toddler_homes.sql`), `nohome`. With `DAYS=1` the toddler
  homes also get their saved day (`toddler_days.sql`) and `noorcarer`, `noorsimple` join the list.
- `LANA_DAYS=365` sets Lana's age (on the home's date); `LANA_DAYS=none` takes her birth date away.
  `WALK_ROUTES=/,/baby` limits the routes. `FORCE=1` rebuilds the two apps.
- `WALK_DB_OLD`, `WALK_DB_NEW` (default `tod_before`, `tod_after`), `WALK_PORT_OLD`, `WALK_PORT_NEW`
  (default 3100, 3200) rename the databases and move the ports, so two walks can run side by side;
  give each its own `WALK_OUT` too.
- A checkout that has `supabase/tests/kids_homes.sql` (migration 7099) also gets the twins' and the
  siblings' homes. Nobody in the list above is in them, so the walk of the one-child homes reads
  the same with them or without. `KIDS=1` walks them too: `sam`, `rima` (the twins' home), `rania`,
  `huda` (the siblings'), each also as `<who>+2` with the second child shown (the `elnunu_child`
  cookie, taken from the new build's switch on Home). `judge.py` then fails a child's own page
  (`/baby/...`) on the new side that names another child of the home, or uses the other sex's
  pronouns for the child on screen. The old side has no switch, so its pages are the first child's.
- `SEED_FROM=new` is for a change to the seeds themselves that the old side cannot load: since 3
  December `demo_data.sql` saves Lana's meal plan through `subject_meal_plan_save`, which a
  checkout without migration 7075 does not have. One database is then built from the new side's
  migrations and seeds and copied whole (`db.sh <dir> tod_after tod_before`), and the old build is
  served on the copy. Both builds read the very same homes, so every difference is the code's. Use
  it only where the old build can live with the new migrations (they add; they do not change what
  an old screen reads). Without it each side builds its own, as above.
- What is captured, per person and side, under `$WALK_OUT/runs/<label>/` (default
  `/tmp/elnunu-walk`): each route's visible text, each of Home's row sheets opened by a tap, the +
  sheet, and the tab bar on Home, the child's page, Milk and Meals.
- `judge.py` prints: for each toddler home, each false alarm found on the old side and whether it
  is gone; for Lana's home, every page that differs (lines that differ only by a "minutes ago"
  count are set aside and counted); any page that failed. `JUDGE_DIFF_ALL=1` diffs the toddler
  homes too. `JUDGE_EXTRA='label=regex;label=regex'` adds alarms.

Needs a local Postgres 16 (`pg_ctlcluster 16 main start`; in a fresh container also
`su postgres -c "psql -c \"alter user postgres password 'postgres'\""`) and Playwright (preinstalled
in cloud sessions). `main` against `main` gives no difference; a full run takes about nine minutes.
