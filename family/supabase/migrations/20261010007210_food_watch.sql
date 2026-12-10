-- The new-food watch (10 December 2026): a short checklist for 3 days after each new food.
--
-- Nothing new is stored but one key on the child's row and what a sign writes on its meal:
--
--   care_subjects.settings.food_watch = {"v": 1, "since": <first tick ever>,
--     "active": {"<meal id>": {"ticks": [<at>, ...], "signs": [{"at", "saved", "by", "short", "value", "line"}, ...]}},
--     "watched": ["zucchini", ...]}
--   care_entries (the watch's first meal), on a sign: payload.reaction (from None only),
--     payload.reaction_seen = {"at": <when it was seen>, "signs": n} ({"signs": n} alone on a meal
--     that already had a reaction), and the note gains "Seen Wed 02:00 by Luda: rash.".
--
-- The start of a watch is never stored: the app works it out from her log (lib/food/watch.ts).
-- Only tick times are kept; which check a tick covers is worked out there too.
--
--   public.subject_food_watch_mark(child, meal, what, value, note, keys, at): the one writer.
--     what: 'nothing' (a tick), 'sign' (a reaction seen), 'unsign' (Undo, 5 minutes, the signer
--     only), 'watched' (a parent marks the food watched, after day 3).
--     errors: not_found | preview | not_allowed | bad_input | too_early | too_old | changed | not_ready | full
--   A definer owned by app_rls: a carer may not update the child's row (care_subjects_guard, 7099)
--   and a sitter may not update a meal; app_rls's policies keep it inside the caller's home. It
--   needs no other home and no auth.users, and names no auth schema.
--   private.food_watch_seen_at(payload): reaction_seen.at as a time, else null (never raises).
--   private.food_watch_keep_sign(): a guard on meal edits. A stale edit (a form opened before the
--     sign) may not erase it: a signed-in save whose reaction_seen differs from the row's is
--     refused with "This meal changed since it was opened. Open it again." (40001). An edit to
--     None drops reaction_seen. Not a definer: it reads no table. Its trigger fires only on a meal
--     that holds a sign.
--
-- Every other key of the child's settings is kept (meal_plan, day, night_from...), as
-- subject_meal_plan_save (7170) keeps this one. No table, no policy.

-- A meal's reaction time: reaction_seen.at when it reads as a time, else null (a bad value never raises).
create or replace function private.food_watch_seen_at(p_payload jsonb) returns timestamptz
language plpgsql stable set search_path = public as $$
begin
  if jsonb_typeof(p_payload) <> 'object' or jsonb_typeof(p_payload->'reaction_seen') <> 'object'
     or jsonb_typeof(p_payload->'reaction_seen'->'at') <> 'string' then
    return null;
  end if;
  return (p_payload->'reaction_seen'->>'at')::timestamptz;
exception when others then
  return null;
end $$;
alter function private.food_watch_seen_at(jsonb) owner to app_rls;
revoke execute on function private.food_watch_seen_at(jsonb) from public, anon, authenticated;
grant execute on function private.food_watch_seen_at(jsonb) to app_rls;

-- p_what: 'nothing' | 'sign' | 'unsign' | 'watched'
--   errors: not_found | preview | not_allowed | bad_input | too_early | too_old | changed | not_ready | full
--
-- In order:
--  1. The child: another home's, none, or one put away is not_found (private.subject_module).
--  2. "View as": preview.  3. The child's add, else an audit row and not_allowed.
--  4. What was sent: a sign's value is one of the home's Meal reaction options but None, its note
--     the row's short words (1 to 40 of a-z, space, hyphen); 'watched' takes 1 to 4 keys.
--  5. The meal: this child's, a Meal, not deleted, else not_found. From its time (t0) and the
--     home's zone: day 1, the end of day 3, d3's check (18:00 on day 3), the window's end (wEnd,
--     d3's check + 24 hours) and the end of day 7.
--  6. 'watched' needs a parent, else not_allowed naming them.  7. The child's row is locked.
--  8. 'nothing': from t0 + 2 hours to wEnd. 'sign': its moment (p_at, else now; a phone a
--     minute ahead is read as now) from t0 to wEnd, and before the end of day 7; the reaction is
--     set from None only, and the note gains the line while it stays within 1000 characters
--     (lib/offline.ts NOTE_MAX). 'unsign': the caller's last sign, saved at most 5 minutes ago,
--     while the meal still holds what it saved. 'watched': after day 3 and before the end of day
--     7, with a tick at or after d3's check, no reaction in the window, and none on a meal whose
--     food holds a key.
--  9. Pruned: an entry whose meal is gone, not this child's Meal, or past its day 7; at most 20
--     entries and 500 watched keys (full past that); 16 ticks and 8 signs an entry, oldest out.
-- 10. An audit row, ok or not.  11. {ok: true} (noted: true for a sign on a meal that had a reaction).
create or replace function public.subject_food_watch_mark(
  p_subject_id uuid, p_meal_id uuid, p_what text,
  p_value text default null, p_note text default null, p_keys text[] default null,
  p_at timestamptz default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_module   text := private.subject_module(p_subject_id);
  v_tz       text;
  v_me       uuid := public.current_member_id();
  v_name     text;
  v_meal     public.care_entries;
  v_row      public.care_subjects;
  v_t0       timestamptz;
  v_d1       date;
  v_end3     timestamptz;
  v_d3       timestamptz;
  v_wend     timestamptz;
  v_end7     timestamptz;
  v_now      timestamptz := now();
  v_at       timestamptz;
  v_watch    jsonb;
  v_active   jsonb;
  v_entry    jsonb;
  v_signs    jsonb;
  v_last     jsonb;
  v_watched  jsonb;
  v_payload  jsonb;
  v_seen     jsonb;
  v_note     text;
  v_line     text;
  v_value    text;
  v_noted    boolean := false;
  v_in_note  boolean := true;
  v_options  text[];
  v_keys     text[] := '{}';
  v_key      text;
  v_fw       text[];
  v_n        int;
  e          record;
  v_bad      constant jsonb := jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That cannot be saved.');
  v_detail   jsonb := jsonb_build_object('food_watch', p_what, 'meal', p_meal_id);
begin
  -- 1 to 3: who asks, for which child.
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if private.read_only_preview() then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  if not public.has_permission(v_module, 'add') then
    perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
    return private.denied();
  end if;

  -- 4. What was sent.
  if p_what is null or p_what not in ('nothing', 'sign', 'unsign', 'watched') or p_meal_id is null then return v_bad; end if;
  if p_what = 'sign' then
    v_options := array(
      select o.value
        from public.care_entry_types t
       cross join lateral jsonb_array_elements(case when jsonb_typeof(t.fields) = 'array' then t.fields else '[]'::jsonb end) f
       cross join lateral jsonb_array_elements_text(case when jsonb_typeof(f.value->'options') = 'array' then f.value->'options' else '[]'::jsonb end) o
       where t.id = v_module || '.meal' and t.is_active and f.value->>'key' = 'reaction' and o.value <> 'None');
    if p_value is null or not p_value = any(v_options) then return v_bad; end if;
    if p_note is null or char_length(p_note) not between 1 and 40 or p_note !~ '^[a-z][a-z -]*$' then return v_bad; end if;
  end if;
  if p_what = 'watched' then
    if p_keys is null or coalesce(array_length(p_keys, 1), 0) not between 1 and 4 then return v_bad; end if;
    foreach v_key in array p_keys loop
      v_key := lower(regexp_replace(btrim(normalize(coalesce(v_key, ''), NFC)), '\s+', ' ', 'g'));
      if char_length(v_key) not between 1 and 80 then return v_bad; end if;
      v_keys := v_keys || v_key;
    end loop;
  end if;

  -- 5. The meal, and its watch's times in the home's zone.
  select * into v_meal from public.care_entries
   where id = p_meal_id and subject_id = p_subject_id and type_id = v_module || '.meal' and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_tz := coalesce((select h.timezone from public.household h where h.id = private.current_household_id()), 'UTC');
  v_t0 := v_meal.occurred_at;
  v_d1 := (v_t0 at time zone v_tz)::date;
  v_end3 := ((v_d1 + 3)::timestamp at time zone v_tz);
  v_d3 := (((v_d1 + 2) + time '18:00') at time zone v_tz);
  v_wend := v_d3 + interval '24 hours';
  v_end7 := ((v_d1 + 7)::timestamp at time zone v_tz);

  -- A key's words must each be a whole word of the meal's food, give or take an ending
  -- (lib/food/log.ts likeWord: s, es, y, ies): "pea" is not a word of "peanut butter".
  if p_what = 'watched' then
    v_fw := regexp_split_to_array(private.food_key(v_meal.payload->>'food'), '[[:space:][:punct:]]+');
    foreach v_key in array v_keys loop
      if exists (
        select 1 from unnest(regexp_split_to_array(v_key, ' ')) k
         where not exists (
           select 1 from unnest(v_fw) f
            where f <> '' and (f = k or f in (k || 's', k || 'es', k || 'y') or k in (f || 's', f || 'es', f || 'y')
                  or (k like '%y' and f = left(k, -1) || 'ies') or (f like '%y' and k = left(f, -1) || 'ies')))) then
        return v_bad;
      end if;
    end loop;
  end if;

  -- 6. A parent marks a food watched.
  if p_what = 'watched' and not private.is_admin() then
    perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
    return private.denied('Ask ' || private.admin_names() || ' to mark it.');
  end if;

  -- 7. The child's row, locked with the lock the update takes anyway: a new log entry does not wait (7170).
  select * into v_row from public.care_subjects where id = p_subject_id for no key update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_watch := case when jsonb_typeof(v_row.settings) = 'object' and jsonb_typeof(v_row.settings->'food_watch') = 'object'
                  then v_row.settings->'food_watch' else '{}'::jsonb end;
  v_active := case when jsonb_typeof(v_watch->'active') = 'object' then v_watch->'active' else '{}'::jsonb end;
  v_watched := case when jsonb_typeof(v_watch->'watched') = 'array' then v_watch->'watched' else '[]'::jsonb end;
  v_entry := case when jsonb_typeof(v_active->(p_meal_id::text)) = 'object' then v_active->(p_meal_id::text) else '{}'::jsonb end;
  v_entry := jsonb_build_object(
    'ticks', case when jsonb_typeof(v_entry->'ticks') = 'array' then v_entry->'ticks' else '[]'::jsonb end,
    'signs', case when jsonb_typeof(v_entry->'signs') = 'array' then v_entry->'signs' else '[]'::jsonb end);

  -- 8. What was asked.
  if p_what = 'nothing' then
    if v_now < v_t0 + interval '2 hours' then
      perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'too_early', 'message', 'Nothing to check yet.');
    end if;
    if v_now >= v_wend then
      perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'too_old', 'message', 'This watch is over.');
    end if;
    v_entry := jsonb_set(v_entry, '{ticks}', (v_entry->'ticks') || jsonb_build_array(v_now));
    if jsonb_typeof(v_watch->'since') is distinct from 'string' then
      v_watch := v_watch || jsonb_build_object('since', v_now);
    end if;

  elsif p_what = 'sign' then
    v_at := coalesce(p_at, v_now);
    v_detail := jsonb_build_object('food_watch', p_what, 'reaction', p_value, 'at', v_at);
    -- A phone's clock ahead is read as now (the app sends no time for a live tap; a sign kept on the
    -- phone carries the moment it was tapped, by the phone's clock). A clock a few minutes behind,
    -- for a sign tapped soon after the meal, is read as the meal's own time.
    if v_at > v_now then v_at := v_now; end if;
    if v_at < v_t0 and v_at >= v_t0 - interval '10 minutes' then v_at := v_t0; end if;
    if v_at < v_t0 then
      perform private.audit_write(v_module, 'add', false, 'care_entries', p_meal_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'too_early', 'message', 'That is before the meal.');
    end if;
    if v_at >= v_wend or v_now >= v_end7 then
      perform private.audit_write(v_module, 'add', false, 'care_entries', p_meal_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'too_old', 'message', 'This watch is over. Add it on the meal.');
    end if;
    select * into v_meal from public.care_entries where id = p_meal_id for update;
    v_name := coalesce((select m.display_name from public.members m where m.id = v_me), 'someone');
    v_line := 'Seen ' || to_char(v_at at time zone v_tz, 'Dy HH24:MI') || ' by ' || v_name || ': ' || p_note || '.';
    v_payload := case when jsonb_typeof(v_meal.payload) = 'object' then v_meal.payload else '{}'::jsonb end;
    if coalesce(v_payload->>'reaction', 'None') = 'None' then
      v_payload := v_payload || jsonb_build_object('reaction', p_value, 'reaction_seen', jsonb_build_object('at', v_at, 'signs', 1));
      v_value := p_value;
    else
      v_noted := true;
      v_seen := case when jsonb_typeof(v_payload->'reaction_seen') = 'object' then v_payload->'reaction_seen' else '{}'::jsonb end;
      v_n := case when jsonb_typeof(v_seen->'signs') = 'number' then (v_seen->>'signs')::numeric::int else 0 end;
      v_payload := v_payload || jsonb_build_object('reaction_seen', v_seen || jsonb_build_object('signs', v_n + 1));
      v_value := null;
    end if;
    -- The line goes into the note only while it stays within the app's 1000 characters.
    v_note := case when coalesce(v_meal.note, '') = '' then v_line else v_meal.note || ' · ' || v_line end;
    if char_length(v_note) > 1000 then
      v_note := v_meal.note;
      v_in_note := false;
    end if;
    update public.care_entries set payload = v_payload, note = v_note where id = p_meal_id;
    v_entry := jsonb_set(v_entry, '{signs}', (v_entry->'signs') || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'at', v_at, 'saved', v_now, 'by', v_me, 'short', p_note, 'value', v_value, 'line', v_line,
      'noted_in_note', case when v_in_note then null else false end)) || case when v_value is null then jsonb_build_object('value', null) else '{}'::jsonb end));

  elsif p_what = 'unsign' then
    v_signs := v_entry->'signs';
    v_last := v_signs->-1;
    if v_last is null or v_last->>'by' is distinct from v_me::text
       or (v_last->>'saved')::timestamptz < v_now - interval '5 minutes' then
      perform private.audit_write(v_module, 'add', false, 'care_entries', p_meal_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'changed', 'message', 'It cannot be undone now. Edit the meal.');
    end if;
    v_detail := jsonb_build_object('food_watch', p_what, 'reaction', v_last->>'value', 'at', v_last->>'at');
    select * into v_meal from public.care_entries where id = p_meal_id for update;
    v_payload := case when jsonb_typeof(v_meal.payload) = 'object' then v_meal.payload else '{}'::jsonb end;
    v_seen := case when jsonb_typeof(v_payload->'reaction_seen') = 'object' then v_payload->'reaction_seen' else '{}'::jsonb end;
    if jsonb_typeof(v_last->'value') = 'string' then
      if v_payload->>'reaction' is distinct from v_last->>'value'
         or private.food_watch_seen_at(v_payload) is distinct from (v_last->>'at')::timestamptz then
        perform private.audit_write(v_module, 'add', false, 'care_entries', p_meal_id::text, v_detail);
        return jsonb_build_object('ok', false, 'error', 'changed', 'message', 'This meal changed since. Edit the meal.');
      end if;
      v_payload := (v_payload - 'reaction_seen') || jsonb_build_object('reaction', 'None');
    else
      v_n := case when jsonb_typeof(v_seen->'signs') = 'number' then (v_seen->>'signs')::numeric::int else 0 end;
      if v_n <= 1 and not v_seen ? 'at' then v_payload := v_payload - 'reaction_seen';
      else v_payload := v_payload || jsonb_build_object('reaction_seen', v_seen || jsonb_build_object('signs', greatest(v_n - 1, 0)));
      end if;
    end if;
    v_note := v_meal.note;
    if coalesce(v_last->>'noted_in_note', 'true') <> 'false' then
      v_line := v_last->>'line';
      if v_note is null or right(v_note, char_length(v_line)) <> v_line then
        perform private.audit_write(v_module, 'add', false, 'care_entries', p_meal_id::text, v_detail);
        return jsonb_build_object('ok', false, 'error', 'changed', 'message', 'This meal changed since. Edit the meal.');
      end if;
      v_note := left(v_note, char_length(v_note) - char_length(v_line));
      if right(v_note, 3) = ' · ' then v_note := left(v_note, char_length(v_note) - 3); end if;
      if v_note = '' then v_note := null; end if;
    end if;
    update public.care_entries set payload = v_payload, note = v_note where id = p_meal_id;
    v_entry := jsonb_set(v_entry, '{signs}', v_signs - (jsonb_array_length(v_signs) - 1));

  else -- 'watched'
    if v_now < v_end3 or not exists (select 1 from jsonb_array_elements_text(v_entry->'ticks') t where t.value::timestamptz >= v_d3)
       or exists (
         select 1 from public.care_entries r
          where r.subject_id = p_subject_id and r.type_id = v_module || '.meal' and r.deleted_at is null
            and coalesce(r.payload->>'reaction', 'None') <> 'None'
            and (coalesce(private.food_watch_seen_at(r.payload), r.occurred_at) between v_t0 and v_now
                 or exists (
                   select 1 from unnest(v_keys) key
                    where not exists (
                      select 1 from unnest(regexp_split_to_array(key, ' ')) k
                       where not exists (
                         select 1 from unnest(regexp_split_to_array(private.food_key(r.payload->>'food'), '[[:space:][:punct:]]+')) f
                          where f <> '' and (f = k or f in (k || 's', k || 'es', k || 'y') or k in (f || 's', f || 'es', f || 'y')
                                or (k like '%y' and f = left(k, -1) || 'ies') or (f like '%y' and k = left(f, -1) || 'ies'))))))) then
      if v_now >= v_end7 then
        perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
        return jsonb_build_object('ok', false, 'error', 'too_old', 'message', 'This watch is over.');
      end if;
      perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'not_ready', 'message', 'Not yet: the checks are not all done.');
    end if;
    if v_now >= v_end7 then
      perform private.audit_write(v_module, 'add', false, 'care_subjects', p_subject_id::text, v_detail);
      return jsonb_build_object('ok', false, 'error', 'too_old', 'message', 'This watch is over.');
    end if;
    foreach v_key in array v_keys loop
      if not v_watched ? v_key then v_watched := v_watched || to_jsonb(v_key); end if;
    end loop;
  end if;

  -- 9. Pruned on every write: nothing limits settings.
  if p_what in ('nothing', 'sign', 'unsign') then
    v_entry := jsonb_build_object(
      'ticks', coalesce((select jsonb_agg(t.value order by t.n) from jsonb_array_elements(v_entry->'ticks') with ordinality t(value, n)
                          where t.n > jsonb_array_length(v_entry->'ticks') - 16), '[]'::jsonb),
      'signs', coalesce((select jsonb_agg(s.value order by s.n) from jsonb_array_elements(v_entry->'signs') with ordinality s(value, n)
                          where s.n > jsonb_array_length(v_entry->'signs') - 8), '[]'::jsonb));
    v_active := v_active || jsonb_build_object(p_meal_id::text, v_entry);
  end if;
  for e in select o.key from jsonb_each(v_active) o loop
    if e.key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (
         select 1 from public.care_entries m
          where m.id = e.key::uuid and m.subject_id = p_subject_id and m.type_id = v_module || '.meal' and m.deleted_at is null
            and v_now < ((((m.occurred_at at time zone v_tz)::date) + 7)::timestamp at time zone v_tz)) then
      v_active := v_active - e.key;
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(v_active)) > 20 or jsonb_array_length(v_watched) > 500 then
    return jsonb_build_object('ok', false, 'error', 'full', 'message', 'Too much is stored. Mark the watched foods first.');
  end if;
  v_watch := jsonb_build_object('v', 1, 'since', v_watch->'since', 'active', v_active, 'watched', v_watched);
  v_watch := case when jsonb_typeof(v_watch->'since') = 'string' then v_watch else v_watch - 'since' || jsonb_build_object('since', null) end;

  update public.care_subjects
     set settings = case when jsonb_typeof(settings) = 'object' then settings else '{}'::jsonb end || jsonb_build_object('food_watch', v_watch)
   where id = p_subject_id;

  -- 10, 11.
  if p_what in ('sign', 'unsign') then
    perform private.audit_write(v_module, 'add', true, 'care_entries', p_meal_id::text, v_detail);
  else
    perform private.audit_write(v_module, 'add', true, 'care_subjects', p_subject_id::text, v_detail);
  end if;
  return case when v_noted then jsonb_build_object('ok', true, 'noted', true) else jsonb_build_object('ok', true) end;
end $$;
alter function public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz) owner to app_rls;
revoke execute on function public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz) from public, anon;
grant execute on function public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz) to authenticated, service_role;

-- The guard: a stale edit may not erase a sign (rule 20a of the watch). Not a definer; it reads no table.
create or replace function private.food_watch_keep_sign() returns trigger
language plpgsql set search_path = public as $$
begin
  -- The watch's own function (owned by app_rls), a merge or a restore pass: let through.
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if (new.payload -> 'reaction_seen') is distinct from (old.payload -> 'reaction_seen') then
    raise exception 'This meal changed since it was opened. Open it again.' using errcode = '40001';
  end if;
  -- An edit to None ends the sign's time with it.
  if coalesce(new.payload ->> 'reaction', 'None') = 'None' then
    new.payload := new.payload - 'reaction_seen';
  end if;
  return new;
end $$;
alter function private.food_watch_keep_sign() owner to app_rls;
revoke execute on function private.food_watch_keep_sign() from public, anon, authenticated;

drop trigger if exists care_entries_food_watch_keep_sign on public.care_entries;
create trigger care_entries_food_watch_keep_sign before update of payload, note on public.care_entries
  for each row when (old.payload ? 'reaction_seen') execute function private.food_watch_keep_sign();
