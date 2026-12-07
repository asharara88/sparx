# Step 2 of the plan by age: the spec and what was built

Step 2 of `docs/AGES.md` ("The family's day") is built in two pull requests. The first half
(the day itself, migration 6800) is merged: asharara88/sparx#158. The second half (PR B) is not
built yet: Potty, Cup and Cow's milk, which meal and how much was eaten, the vaccine question,
and Story from the month a family joined.

- `SPEC.md`: the reviewed spec for both halves, as it stood when the first half was built (v2:
  v1 plus the 44 review findings that survived a second reading). Sections 1 to 4 and readers 1 to
  21 are the first half; PR B is sections 5, 6 and 7, the B parts of 8, 9 and 10, readers 22 to 28
  in section 2's table, the "Diapers or potty" row of the day screen (section 3) and the Potty
  choice in Backfill (reader 8).
- `BUILT.md`: what the first half actually built where it differs from the spec. The code wins.

## Read these first (27 November 2026)

- **Migration number.** The spec names PR B's migration 6900; #168 took that number
  (`kinder_runs`), and #169 took 7000 (`cheers_and_nights`). PR B's is
  `20261010007100_new_entries.sql`; 7050 (`effort_totals`, a read-only function) sits before it.
- **The suite and Home moved again in #169.** `rls_test.sql` gained a block "Cheers and shared
  nights" after the medals' checks; it sets the home carer's permissions itself and puts them
  back, so it does not lean on the state `BUILT.md` warns about. Home's notice slot gained two
  candidates for parents (the other parent's night, after "entries to check"; her own
  question, last but the pumping nudge): `DESIGN.md`, "Cheers and shared nights". A member
  row's account link can no longer be changed by a signed-in role (`members_keep_account`).
- **The Milk tab is the Feeding tab** (30 November): Milk | Meals, and a home whose day says
  no milk is stored has it too, opening on Meals (`feedingTab` in `lib/day.ts`; `DESIGN.md`,
  "Feeding"). Where the spec says the Milk tab leaves, read: Feeding opens on Meals.
- **The Meals work took migration 7075 and touches `MealForm`** (3 December: her foods, the
  week's plan and Log it; `DESIGN.md`, "Feeding"). Its migration is
  `20261010007075_meal_plan.sql` (`subject_meal_plan_save`, one function, no table), so 7100 is
  still PR B's; so it is after `20261010007095_meal_plan_read.sql` (6 December: the plan's
  save refuses a day changed since it was read). It edits `MealForm` in `LanaNow.tsx` in one place only: the food chips over the
  box, and the rule that the box takes focus by itself only when there are no chips. Its spec
  (section 1, "When a meal has no food"; it stayed in the building session's scratch folder)
  expects these four fallbacks, so either order of landing works; whoever lands second adds
  the four cases to `lib/food/plan.test.ts`:
  1. A meal row's first line is the food, else the meal word, else "Meal".
  2. A planned meal reads "logged" when a meal that day has the same food, or has no food and the same meal word.
  3. A chip fills the allergen only where the allergen is on screen; behind a closed row it fills the food alone.
  4. `which` is asked of the types `typesForDay` returns, never of the stored type row.

  The first two are built. The last two hold today only because the allergen is always on the
  form and Meals hands `LanaNow` the home's stored types: PR B changes both, and keeps them
  true (the chip fills the food alone while the allergen's row is closed; Meals and the plan
  hand `LanaNow` the list `typesForDay` returns).
- **The screens moved on.** The spec was written against main 201d654. #159 to #168 redrew Home
  (the strip holds three counts, a More sheet), Feeds and Sleep (one day at a time), Week, Trends
  and the child's page, set new budgets in `DESIGN.md` and added the weekly speed check. The
  spec's line numbers and some screen details are out of date: for anything a person sees,
  `DESIGN.md` as it is now wins.
- **Live, read 26 November (select only).** Migrations to 6900 applied; no `lana.potty` row (13
  `lana.*` types, none with `settings.needs`); Lana's settings hold only `night_from` and
  `night_to`. Before PR B is marked ready, read again that no `lana.potty` row exists; if one has
  appeared, stop and ask Mido (spec, section 10).
- **Pinned, never edited:** `lib/fixtures/golden-baby.json`, `lib/golden-baby.test.ts`,
  `lib/fixtures/golden-calls.ts`, `lib/toddler.test.ts`, `lib/toddler-days.test.ts`,
  `lib/assistant/toddler-helper.test.ts`. New helper cases go in `lib/assistant/day-helper.test.ts`.
- **Tools the first half left in the repo:** `scripts/walk/` (the side-by-side walk the spec
  calls "the walk scripts"; `DAYS=1` loads `supabase/tests/toddler_days.sql`) and
  `scripts/day-scenario.mjs` (the pattern for a tap scenario).
- The spec's section 12 points to a `review.md` with each finding's evidence; it stayed in the
  building session's scratch folder and is not kept.
- Still open with Mido: who reads new health text (a paediatrician) before it ships.
