-- The full case for "Lana's foods" (/baby/meals/foods), for one audit only. demo_data.sql alone is
-- the lightest that screen gets: five foods, one allergen, one reaction. This file adds five weeks
-- of older meals to Lana's log so the screen can be measured full: 20 different foods, all nine
-- allergens of the Meal entry, and two reactions (the demo's rash after egg, and vomiting after
-- peanut butter here). Egg is logged twice more, before its rash, so one allergen reads "3 times".
-- The days are packed to fill the screen. It is a measuring case, not a picture of how a family
-- feeds a baby, and no screenshot for a landing page or a walk is taken with it loaded.
--
-- Every meal here is more than a week old (8 to 40 days back, at 12:55 in Dubai), so Home, Meals
-- and this week's plan read as they do on the demo home alone; only Foods, which reads her whole
-- log, changes.
--
-- Load it by hand, on a copy of a screenshot database, after the migrations, 01_test_household.sql
-- and demo_data.sql (it needs the demo's own five foods and its reaction to reach the totals, and
-- it stops if they are not there). From family/, with no server connected to family_shots while
-- it is copied (Postgres copies only a database nobody is using):
--   export PGPASSWORD=postgres
--   createdb -h localhost -U postgres -T family_shots family_foods
--   psql -h localhost -U postgres -d family_foods -v ON_ERROR_STOP=1 -f supabase/tests/meals_full.sql
-- Then open /baby/meals/foods on that copy (FAMILY_LOCAL_DB=family_foods). Running it twice does
-- nothing the second time. CI does not load it and scripts/walk/db.sh does not either.
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
select set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.members where id = '00000000-0000-4000-8000-000000000002'), 'role', 'authenticated')::text, false);
set role authenticated;
-- As Dana, through care_entry_log, saved as the meal sheet saves them: all five answers, in the
-- Meal entry's own words (migration 5800).
do $$
declare
  lana constant uuid := '00000000-0000-4000-8000-00000000a001';
  n timestamptz := now();
  m record; r jsonb; made int := 0;
begin
  if public.current_member_id() is null then
    raise exception 'meals_full.sql: Dana has no account in this database. Load demo_data.sql first.';
  end if;
  if exists (select 1 from public.care_entries e where e.subject_id = lana and e.type_id = 'lana.meal' and e.deleted_at is null and e.payload->>'food' = 'Prawns') then
    raise notice 'meals_full.sql: already loaded, left alone';
    return;
  end if;
  for m in
    select * from (values
      -- days ago, food, how much, first time, allergen in it, any reaction
      (40, 'Pumpkin',       'A taste',      'Yes', 'None',      'None'),
      (39, 'Pumpkin',       'A few spoons', 'No',  'None',      'None'),
      (38, 'Pear',          'A taste',      'Yes', 'None',      'None'),
      (37, 'Pear',          'A few spoons', 'No',  'None',      'None'),
      (36, 'Broccoli',      'A taste',      'Yes', 'None',      'None'),
      (35, 'Apple',         'A few spoons', 'Yes', 'None',      'None'),
      (34, 'Peas',          'A few spoons', 'Yes', 'None',      'None'),
      (33, 'Pumpkin',       'Half a bowl',  'No',  'None',      'None'),
      (32, 'Egg',           'A taste',      'Yes', 'Egg',       'None'),
      (31, 'Chicken',       'A few spoons', 'Yes', 'None',      'None'),
      (30, 'Rice',          'A few spoons', 'Yes', 'None',      'None'),
      (29, 'Egg',           'A few spoons', 'No',  'Egg',       'None'),
      (28, 'Yoghurt',       'A taste',      'Yes', 'Milk',      'None'),
      (27, 'Yoghurt',       'A few spoons', 'No',  'Milk',      'None'),
      (26, 'Peanut butter', 'A taste',      'Yes', 'Peanut',    'None'),
      (25, 'Apple',         'Half a bowl',  'No',  'None',      'None'),
      (24, 'Peanut butter', 'A few spoons', 'No',  'Peanut',    'Vomiting'),
      (23, 'Rice',          'Half a bowl',  'No',  'None',      'None'),
      (22, 'Toast fingers', 'A few spoons', 'Yes', 'Wheat',     'None'),
      (21, 'Toast fingers', 'A few spoons', 'No',  'Wheat',     'None'),
      (20, 'Salmon',        'A taste',      'Yes', 'Fish',      'None'),
      (19, 'Chicken',       'Half a bowl',  'No',  'None',      'None'),
      (18, 'Hummus',        'A taste',      'Yes', 'Sesame',    'None'),
      (17, 'Salmon',        'A few spoons', 'No',  'Fish',      'None'),
      (16, 'Almond butter', 'A taste',      'Yes', 'Tree nuts', 'None'),
      (15, 'Broccoli',      'A few spoons', 'No',  'None',      'None'),
      (14, 'Tofu',          'A taste',      'Yes', 'Soy',       'None'),
      (13, 'Yoghurt',       'Half a bowl',  'No',  'Milk',      'None'),
      (12, 'Prawns',        'A taste',      'Yes', 'Shellfish', 'None'),
      (11, 'Pear',          'Half a bowl',  'No',  'None',      'None'),
      (10, 'Tofu',          'A few spoons', 'No',  'Soy',       'None'),
      (9,  'Peas',          'A full bowl',  'No',  'None',      'None'),
      (8,  'Hummus',        'A few spoons', 'No',  'Sesame',    'None')
    ) as t(d, food, amount, new_food, allergen, reaction)
  loop
    r := public.care_entry_log(lana, 'lana.meal', (((n at time zone 'Asia/Dubai')::date - m.d) + time '12:55') at time zone 'Asia/Dubai', null,
      jsonb_build_object('food', m.food, 'amount', m.amount, 'new_food', m.new_food, 'allergen', m.allergen, 'reaction', m.reaction));
    if not coalesce((r->>'ok')::boolean, false) then raise exception 'meals_full.sql: % on day -% was not logged: %', m.food, m.d, r; end if;
    made := made + 1;
  end loop;
  raise notice 'meals_full.sql: % meals logged', made;
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- The totals the audit is for, counted as the screen counts them: a food by its words in lower
-- case, an allergen that is not "None", a reaction that is not "None". Anything else means the
-- demo home under it has changed, and the file says so rather than leave a case that is not full.
do $$
declare
  lana constant uuid := '00000000-0000-4000-8000-00000000a001';
  n record;
begin
  select count(*) as meals,
         count(distinct lower(btrim(payload->>'food'))) as foods,
         count(distinct payload->>'allergen') filter (where payload->>'allergen' <> 'None') as allergens,
         count(*) filter (where payload->>'reaction' <> 'None') as reactions
    into n
    from public.care_entries where subject_id = lana and type_id = 'lana.meal' and deleted_at is null;
  if n.foods <> 20 or n.allergens <> 9 or n.reactions <> 2 then
    raise exception 'meals_full.sql: Lana''s log should hold 20 foods, 9 allergens and 2 reactions, and holds %. Load it once, on top of demo_data.sql.', row_to_json(n);
  end if;
end $$;
\o
\echo 'Full meal log loaded: 20 foods, 9 allergens, 2 reactions.'
