-- A week of meals, planned (2 December 2026). Mido, 1 December 2026: "Refine and polish the meal
-- section for a personalized nutrition guide and feature to plan including preparation and
-- recipes." This is the database side of the plan, and the whole of it: where a week of a child's
-- meals is kept, and the one function that changes it. The screens are "This week's plan"
-- (/baby/meals/plan) and the "Planned today" block on Meals; lib/food/plan.ts reads what is stored
-- here. Nothing in this file is health text: a plan is the family's own words.
--
--   1. Where it is kept: care_subjects.settings, beside night_from, night_to and the family's
--      day (migration 6800), as
--        "meal_plan": {"v": 1, "days": {"2026-12-04": [{"food": "Carrot mash"}]}, "saved_at", "saved_by"}
--      a map from the home's calendar day, as text, to that day's meals in order. A meal is
--        food      what is planned, 1 to 80 characters
--        recipe    optional: the id of a recipe the food came from (lib/food/recipes.ts, a later
--                  step). Only its shape is checked here; the app decides what an id means.
--        allergen  optional: one of the answers of the "Allergen in it" question on the home's
--                  Meal entry, as that entry stores it. Never "None": the key is left out.
--        which     optional: Breakfast, Lunch or Dinner, for a child whose day has those words.
--      No new table, no policy and no row is changed here. The plan is on the child's own row
--      because that row already reaches every screen that needs it (home_summary sends it
--      whole, so Meals pays no extra call), is in the nightly backup, and is held by the guard
--      of migration 6600: only an admin of the home changes settings. "Who changes a child's
--      day: parents" (docs/AGES.md). A carer who cooks something else logs what was eaten.
--   2. public.subject_meal_plan_save(child, days): an admin of the home on screen names the days
--      to change, each with its meals; null or an empty list clears a day. It runs as the
--      caller, so row security and the guard hold it too. What it keeps to:
--        - Only the named days change. Two parents on two phones do not wipe each other's day,
--          and the row is locked while it is read, so of two saves the second sees the first.
--        - A day is today or one of the next 13, on the home's calendar. A stored day that is
--          now in the past is dropped by the next save: the plan does not grow for ever.
--        - Every meal is built again from its checked parts; nothing is stored as it was sent,
--          and a key that is not one of the four is refused, not dropped in silence.
--        - It asks for no birth date and no age: a baby has a plan (the family's day opens at
--          12 months; this does not).
--        - Every other key of settings is kept, so the plan and the day never overwrite each other.
--      "Logged" is not stored: the screens read it from the log, so the plan and the log cannot
--      disagree. coach_plans is not read or written (one active coach plan a child: a week of
--      meals kept there would end a sleep plan, and be ended by one).
-- Signed-in members only: execute is taken from public and anon (functions are public by default).
-- (7075, between 7050 and the 7100 that docs/ages-step2/README.md keeps for step 2.)

-- ---------------------------------------------------------------------------
-- Saving days of the plan
-- ---------------------------------------------------------------------------
-- p_days is an object: "YYYY-MM-DD" to a list of meals, or to null or [] to clear that day.
--   errors: not_found | preview | not_allowed | bad_input
create or replace function public.subject_meal_plan_save(p_subject_id uuid, p_days jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_module    text := private.subject_module(p_subject_id);
  v_tz        text := coalesce((select h.timezone from public.household h where h.id = private.current_household_id()), 'UTC');
  -- the home's calendar day, and the 14 days a plan may name, as the text that is stored and compared
  v_today     date := (now() at time zone v_tz)::date;
  v_from      text := to_char(v_today, 'YYYY-MM-DD');
  v_window    text[] := array(select to_char(v_today + i, 'YYYY-MM-DD') from generate_series(0, 13) i);
  v_old       public.care_subjects;
  v_allergens text[];
  v_days      jsonb;
  v_meals     jsonb;
  v_food      text;
  v_named     jsonb := '{}'::jsonb;
  v_new       jsonb;
  d           record;
  m           jsonb;
  v_bad       constant jsonb := jsonb_build_object('ok', false, 'error', 'bad_input',
    'message', 'The plan takes today and the next 13 days, up to 4 meals a day, each a food of 1 to 80 characters.');
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if private.read_only_preview() then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  if not public.has_permission(v_module, 'edit') then
    perform private.audit_write(v_module, 'edit', false, 'care_subjects', p_subject_id::text, jsonb_build_object('meal_plan', true));
    return private.denied();
  end if;
  -- Locked while it is read, with the lock the update takes anyway: "for update" would make every
  -- new log entry for the child wait for a save (migration 6600).
  select * into v_old from public.care_subjects where id = p_subject_id for no key update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.is_admin() then
    perform private.audit_write(v_module, 'edit', false, 'care_subjects', p_subject_id::text, jsonb_build_object('meal_plan', true));
    return private.denied('Ask ' || private.admin_names() || ' to change the plan.');
  end if;

  -- 1 to 14 days. Each test below stands alone: none leans on the one before it having passed
  -- inside the same expression, so nothing that was sent can raise in place of being refused.
  if not coalesce(jsonb_typeof(p_days) = 'object', false) then return v_bad; end if;
  if (select count(*) from jsonb_object_keys(p_days)) not between 1 and 14 then return v_bad; end if;

  -- The allergens a meal may carry are the Meal entry's own answers for this home (migration
  -- 5800), read here and not written out again, so the plan can never hold a word the log's
  -- sheet does not offer. "None" is not one of them: a meal with no allergen leaves the key out.
  -- With the Meal entry switched off there are none.
  v_allergens := array(
    select o.value
      from public.care_entry_types t
     cross join lateral jsonb_array_elements(case when jsonb_typeof(t.fields) = 'array' then t.fields else '[]'::jsonb end) f
     cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f.value->'options') = 'array' then f.value->'options' else '[]'::jsonb end) o
     where t.id = v_module || '.meal' and t.is_active and f.value->>'key' = 'allergen' and o.value <> 'None');

  -- What is stored, from today on. A day behind the home's calendar is left out here, and so is
  -- anything that is not a day (only a hand-written update stores that). Compared as text, never cast.
  v_days := coalesce((
    select jsonb_object_agg(o.key, o.value)
      from jsonb_each(case when jsonb_typeof(v_old.settings->'meal_plan'->'days') = 'object' then v_old.settings->'meal_plan'->'days' else '{}'::jsonb end) o
     where o.key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and o.key collate "C" >= v_from), '{}'::jsonb);

  for d in select o.key, o.value from jsonb_each(p_days) o loop
    -- One of the 14 days, by its text: a key that is no date, yesterday and today + 14 are all
    -- simply not on the list, and nothing is cast.
    if not d.key = any(v_window) then return v_bad; end if;
    if jsonb_typeof(d.value) = 'null' then
      v_days := v_days - d.key;
      v_named := v_named || jsonb_build_object(d.key, 0);
      continue;
    end if;
    if jsonb_typeof(d.value) <> 'array' then return v_bad; end if;
    if jsonb_array_length(d.value) > 4 then return v_bad; end if;
    v_meals := '[]'::jsonb;
    for m in select e.value from jsonb_array_elements(d.value) e loop
      if jsonb_typeof(m) <> 'object' then return v_bad; end if;
      if exists (select 1 from jsonb_object_keys(m) k where k not in ('food', 'recipe', 'allergen', 'which')) then return v_bad; end if;
      v_food := btrim(m->>'food', E' \t\n\r');
      if jsonb_typeof(m->'food') is distinct from 'string' or v_food is null or char_length(v_food) not between 1 and 80 then return v_bad; end if;
      if m ? 'recipe' and not coalesce(jsonb_typeof(m->'recipe') = 'string' and m->>'recipe' ~ '^[a-z][a-z0-9-]{1,39}$', false) then return v_bad; end if;
      if m ? 'allergen' and not coalesce(jsonb_typeof(m->'allergen') = 'string' and m->>'allergen' = any(v_allergens), false) then return v_bad; end if;
      if m ? 'which' and not coalesce(jsonb_typeof(m->'which') = 'string' and m->>'which' in ('Breakfast', 'Lunch', 'Dinner'), false) then return v_bad; end if;
      v_meals := v_meals || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'food', v_food, 'recipe', m->>'recipe', 'allergen', m->>'allergen', 'which', m->>'which')));
    end loop;
    -- An empty list clears the day, as null does.
    if jsonb_array_length(v_meals) = 0 then
      v_days := v_days - d.key;
    else
      v_days := v_days || jsonb_build_object(d.key, v_meals);
    end if;
    v_named := v_named || jsonb_build_object(d.key, jsonb_array_length(v_meals));
  end loop;

  update public.care_subjects
     set settings = case when jsonb_typeof(settings) = 'object' then settings else '{}'::jsonb end
                    || jsonb_build_object('meal_plan', jsonb_build_object(
                         'v', 1, 'days', v_days, 'saved_at', now(), 'saved_by', public.current_member_id())),
         updated_at = now()
   where id = p_subject_id
  returning settings into v_new;
  if not found then return private.denied(); end if;
  -- The audit row names the days and how many meals each was given (0: cleared), not the foods.
  perform private.audit_write(v_module, 'edit', true, 'care_subjects', p_subject_id::text, jsonb_build_object('meal_plan', v_named));
  return jsonb_build_object('ok', true, 'meal_plan', v_new->'meal_plan');
end $$;
revoke execute on function public.subject_meal_plan_save(uuid, jsonb) from public, anon;
grant execute on function public.subject_meal_plan_save(uuid, jsonb) to authenticated, service_role;
