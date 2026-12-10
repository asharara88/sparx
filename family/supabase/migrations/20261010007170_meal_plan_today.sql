-- "Change the week" saves only on the day it was asked (Meals PR 3, 10 December 2026).
--
-- The helper never changes today: an answer made on day D changes D+1 and after. The phone checks
-- the home's day on "Use these days" and again after it reads the plan, but the save is one more
-- call, and the phone's clock may lag the server's. A tap at 23:59:59 could land after the home's
-- midnight, when D+1 is today, and subject_meal_plan_save (migration 7095) takes today: the
-- helper's meals would replace today's rows. Only the database knows the home's day as the save is
-- made, so it checks:
--
--   public.subject_meal_plan_save(child, days, read, today): 7095's function with a fourth
--   argument, `today`, the home's date ("YYYY-MM-DD") the save was built on. When it is given and
--   is not the home's date by the database's clock, nothing is stored and the answer is
--       {"ok": false, "error": "new_day", "message": "A new day has started. Ask again."}
--   Text that is not a date is refused as bad input. Left out (or null), the save is 7095's, word
--   for word: "This week's plan", Fill the week and an idea's page do not send it.
--
-- Checked after who may save and before the days, with the child's row locked, so a save that
-- lands after midnight is refused whatever it holds; nothing is written and no audit row (nothing
-- was tried that the member may not do). The function is dropped and made again with the new
-- argument, as 7095 did, so there is one form and a call with two or three arguments reaches it.
-- Signed-in members only: execute is taken from public and anon (functions are public by default).

drop function public.subject_meal_plan_save(uuid, jsonb, jsonb);

-- p_days is an object: "YYYY-MM-DD" to a list of meals, or to null or [] to clear that day.
-- p_read is an object: "YYYY-MM-DD" to the day as the phone read it (null: nothing planned).
-- p_today is the home's date the save was built on; a save made on another day is refused.
--   errors: not_found | preview | not_allowed | bad_input | changed | new_day
create function public.subject_meal_plan_save(p_subject_id uuid, p_days jsonb, p_read jsonb default null, p_today text default null) returns jsonb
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
  v_stored    jsonb;
  v_days      jsonb;
  v_meals     jsonb;
  v_food      text;
  v_named     jsonb := '{}'::jsonb;
  v_changed   jsonb := '{}'::jsonb;
  v_was       jsonb;
  v_is        jsonb;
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
  -- new log entry for the child wait for a save (migration 6600). Two saves of the plan still
  -- queue on it, so the second compares what it read with what the first stored.
  select * into v_old from public.care_subjects where id = p_subject_id for no key update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.is_admin() then
    perform private.audit_write(v_module, 'edit', false, 'care_subjects', p_subject_id::text, jsonb_build_object('meal_plan', true));
    return private.denied('Ask ' || private.admin_names() || ' to change the plan.');
  end if;
  -- The day it was built on, by its text, against the home's day as the row is locked: never cast.
  -- Read from the clock now, not now(): that is when the call began, and a save that waited on the
  -- lock past midnight would still see yesterday.
  if p_today is not null then
    if p_today !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return v_bad; end if;
    if p_today <> v_from or p_today <> to_char((clock_timestamp() at time zone v_tz)::date, 'YYYY-MM-DD') then
      return jsonb_build_object('ok', false, 'error', 'new_day', 'message', 'A new day has started. Ask again.');
    end if;
  end if;

  -- 1 to 14 days. Each test below stands alone: none leans on the one before it having passed
  -- inside the same expression, so nothing that was sent can raise in place of being refused.
  if not coalesce(jsonb_typeof(p_days) = 'object', false) then return v_bad; end if;
  if (select count(*) from jsonb_object_keys(p_days)) not between 1 and 14 then return v_bad; end if;
  -- What was read: absent (or a JSON null) is a save from before this change; else an object of
  -- 1 to 14 days, each one of them a date's text, naming every day the call saves.
  if p_read is not null and jsonb_typeof(p_read) <> 'null' then
    if jsonb_typeof(p_read) <> 'object' then return v_bad; end if;
    if (select count(*) from jsonb_object_keys(p_read)) not between 1 and 14 then return v_bad; end if;
    if exists (select 1 from jsonb_object_keys(p_read) k where k !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then return v_bad; end if;
    if exists (select 1 from jsonb_object_keys(p_days) k where not p_read ? k) then return v_bad; end if;
  end if;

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

  -- The days as stored, every key as it is: what a reading is compared with.
  v_stored := case when jsonb_typeof(v_old.settings) = 'object' and jsonb_typeof(v_old.settings->'meal_plan') = 'object'
                    and jsonb_typeof(v_old.settings->'meal_plan'->'days') = 'object'
                   then v_old.settings->'meal_plan'->'days' else '{}'::jsonb end;
  -- What is stored, from today on. A day behind the home's calendar is left out here, and so is
  -- anything that is not a day (only a hand-written update stores that). Compared as text, never cast.
  v_days := coalesce((
    select jsonb_object_agg(o.key, o.value)
      from jsonb_each(v_stored) o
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

  -- Each day read, against the day as the locked row holds it. Nothing planned is one thing: no
  -- key, a null, an empty list. Anything else is compared as it is stored.
  if p_read is not null and jsonb_typeof(p_read) = 'object' then
    for d in select o.key, o.value from jsonb_each(p_read) o loop
      v_was := case when jsonb_typeof(d.value) = 'null' or d.value = '[]'::jsonb then null else d.value end;
      v_is := case when v_stored->d.key is null or jsonb_typeof(v_stored->d.key) = 'null' or v_stored->d.key = '[]'::jsonb then null else v_stored->d.key end;
      if v_was is distinct from v_is then
        v_changed := v_changed || jsonb_build_object(d.key, coalesce(v_is, 'null'::jsonb));
      end if;
    end loop;
    if v_changed <> '{}'::jsonb then
      return jsonb_build_object('ok', false, 'error', 'changed', 'message', 'That day changed. Pick again.', 'days', v_changed);
    end if;
  end if;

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
revoke execute on function public.subject_meal_plan_save(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.subject_meal_plan_save(uuid, jsonb, jsonb, text) to authenticated, service_role;
