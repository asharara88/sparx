-- The plan's save refuses a day that changed since the phone read it (6 December 2026). Mido, 6
-- December: "Make subject_meal_plan_save refuse a day that changed since the phone read it: the
-- phone sends the days it read, the database compares them and refuses on a difference."
--
-- Since #178 a phone reads the plan again just before a save (lib/meal-plan-now.ts) and sends
-- nothing when a day it is about to save changed since the page drew it. What that left is the
-- moment between the reading and the save: two calls, one after the other, and the other parent's
-- save can land between them. Only the database can close it, and this does:
--
--   public.subject_meal_plan_save(child, days, read): the function of migration 7075, with a third
--   argument, `read`. It is the days the phone read, each day as the reading held it, untouched
--   (null for a day that held nothing): an object from "YYYY-MM-DD" to that day's stored value.
--   With the child's row locked (the lock 7075 already takes, before anything is compared), each
--   day of `read` is compared with what the row holds for it now. If one differs, nothing is
--   stored and the answer is
--       {"ok": false, "error": "changed", "message": "That day changed. Pick again.",
--        "days": {"YYYY-MM-DD": what the day holds now, or null}}
--   naming only the days that differ, so the phone shows them at once. Every day the call saves
--   must be one of the days read: a day saved unread is refused as bad input. A day read and not
--   saved is compared all the same ("Use these" reads the whole week, since its meals were chosen
--   around the days on either side). Holding nothing is one thing however it is held: no key, a
--   null and an empty list are the same day. A stored day is compared as it is stored, never
--   rebuilt, so the phone sends back exactly what it read; the answer's days are the same.
--
--   Without `read` (left out, or null) the save is made as before, unchecked. That is a phone
--   still running the app from before this change, or a call by hand; the app sends it from this
--   change on. It is not a lock against a member: an admin may store any day anyway. It keeps two
--   parents from saving over each other without seeing it.
--
-- Everything else is 7075's, word for word: who may save, which 14 days, the meals' four keys,
-- the audit row. The checks of the meals run first, so a bad day is refused as bad input whether
-- or not it also changed. A refusal for a change writes nothing, and no audit row: nothing was
-- tried that the member may not do. The function is dropped and made again with the new
-- argument, rather than given a second form beside the first: a call with two arguments would
-- then match both, and PostgREST would refuse it. The third argument has a default, so a call
-- with two arguments reaches the new function (demo_data.sql's, and a phone from before).
-- Signed-in members only: execute is taken from public and anon (functions are public by default).
-- (7095: after 7090, and 7100 is still the one docs/ages-step2/README.md keeps for its step 2.)

drop function public.subject_meal_plan_save(uuid, jsonb);

-- p_days is an object: "YYYY-MM-DD" to a list of meals, or to null or [] to clear that day.
-- p_read is an object: "YYYY-MM-DD" to the day as the phone read it (null: nothing planned).
--   errors: not_found | preview | not_allowed | bad_input | changed
create function public.subject_meal_plan_save(p_subject_id uuid, p_days jsonb, p_read jsonb default null) returns jsonb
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
revoke execute on function public.subject_meal_plan_save(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.subject_meal_plan_save(uuid, jsonb, jsonb) to authenticated, service_role;
