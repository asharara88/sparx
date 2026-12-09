-- Food names (Mido, 9 December 2026: "Both, food names first"). On the live app her foods held
-- "Carrot", "Carrot and zucchini", "Zucchini day 2" and "Zucchini", each logged once: a food typed
-- another way counts as another. Two functions, both run as the caller, so row security on
-- care_entries decides what they read and change, exactly as for a meal saved by hand.
--
--   public.meal_foods(child): the foods her meals were logged with, one row per food as
--   lib/food/log.ts `foodKey` sees it (case and spaces aside), the newest spelling, how often
--   and when last; newest first, at most 300. The meal sheet reads it once, the first time
--   someone types a food, to offer "Zucchini" for "zucc" before it saves as a new name. Never
--   read when a screen opens: no screen gains a call.
--
--   public.meal_food_merge(child, from, to): a parent says "Zucchini day 2" is the same as
--   "Zucchini". Every meal of hers logged as `from` (by its key) is given the food `to`, and
--   nothing else of the meal changes. A parent only (an admin of the home): it changes many
--   meals at once, which a carer's edit of one meal never does. `to` is 1 to 80 characters,
--   as the meal box allows, and is not `from` itself. One audit row says what was merged and
--   how many meals. Read only while viewing the app as someone else.
--
-- Signed-in members only: execute is taken from public and anon (functions are public by default).

create or replace function private.food_key(p_food text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(normalize(coalesce(p_food, ''), NFC)), '\s+', ' ', 'g'))
$$;
revoke execute on function private.food_key(text) from public, anon;
grant execute on function private.food_key(text) to authenticated, service_role, app_rls;

-- [{ "food": "Zucchini", "times": 3, "last": "2026-12-09T..." }, ...]; null where she has no Meal type or cannot be seen.
create or replace function public.meal_foods(p_subject_id uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('food', f.food, 'times', f.times, 'last', f.last) order by f.last desc), '[]'::jsonb)
    from (
      select (array_agg(regexp_replace(btrim(e.payload->>'food'), '\s+', ' ', 'g') order by e.occurred_at desc))[1] as food,
             count(*)::int as times, max(e.occurred_at) as last
        from public.care_entries e
       where e.subject_id = p_subject_id and e.type_id = 'lana.meal' and e.deleted_at is null
         and private.food_key(e.payload->>'food') <> ''
       group by private.food_key(e.payload->>'food')
       order by max(e.occurred_at) desc
       limit 300
    ) f
$$;
revoke execute on function public.meal_foods(uuid) from public, anon;
grant execute on function public.meal_foods(uuid) to authenticated, service_role;

--   errors: not_found | preview | not_allowed | bad_input | nothing
create or replace function public.meal_food_merge(p_subject_id uuid, p_from text, p_to text) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_from   text := private.food_key(p_from);
  v_to     text := regexp_replace(btrim(normalize(coalesce(p_to, ''), NFC)), '\s+', ' ', 'g');
  v_count  integer;
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such child in this home.'); end if;
  if private.read_only_preview() then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  if not (private.is_admin() and public.has_permission(v_module, 'edit')) then
    perform private.audit_write(v_module, 'edit', false, 'care_subjects', p_subject_id::text, jsonb_build_object('food_merge', true));
    return private.denied('Only a parent can do that.');
  end if;
  if v_from = '' or v_to = '' or char_length(v_to) > 80 or private.food_key(v_to) = v_from then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Pick another food to call it.');
  end if;
  with m as (
    update public.care_entries e set payload = e.payload || jsonb_build_object('food', v_to)
     where e.subject_id = p_subject_id and e.type_id = 'lana.meal' and e.deleted_at is null
       and private.food_key(e.payload->>'food') = v_from
    returning 1)
  select count(*) into v_count from m;
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'nothing', 'message', 'No meal of hers is logged with that food.');
  end if;
  perform private.audit_write(v_module, 'edit', true, 'care_subjects', p_subject_id::text,
    jsonb_build_object('food_merge', true, 'from', btrim(p_from), 'to', v_to, 'meals', v_count));
  return jsonb_build_object('ok', true, 'meals', v_count, 'food', v_to);
end $$;
revoke execute on function public.meal_food_merge(uuid, text, text) from public, anon;
grant execute on function public.meal_food_merge(uuid, text, text) to authenticated, service_role;
