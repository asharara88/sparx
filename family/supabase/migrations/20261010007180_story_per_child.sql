-- What to Expect, step 5 (spec of 9 December 2026): the monthly outlook, one story per child.
--
-- The monthly story was written for the first child only, kept once per member, day and kind.
-- Twins share a month birthday, so a second child's story would replace the first. A brief now
-- names the child it is about: subject_id, null for the morning brief, evening digest and weekly
-- note (about the home), the child for a story. One row per member, day, kind and child.
--
-- assistant_brief_save and assistant_brief_get take the child as an optional last argument;
-- without it they read and write exactly what they did. A child must be in the caller's home.

alter table public.assistant_briefs add column if not exists subject_id uuid references public.care_subjects (id) on delete cascade;
alter table public.assistant_briefs drop constraint if exists assistant_briefs_subject_id_home_fkey;
alter table public.assistant_briefs add constraint assistant_briefs_subject_id_home_fkey
  foreign key (household_id, subject_id) references public.care_subjects (household_id, id);
alter table public.assistant_briefs drop constraint if exists assistant_briefs_member_id_day_kind_key;
alter table public.assistant_briefs drop constraint if exists assistant_briefs_one;
alter table public.assistant_briefs add constraint assistant_briefs_one unique nulls not distinct (member_id, day, kind, subject_id);

-- The stories already kept were the first child's (the one order: sort, created_at, id), so
-- they stay hers and are not written again.
update public.assistant_briefs b
   set subject_id = (select s.id from public.care_subjects s
                      where s.household_id = b.household_id and s.kind = 'child' and s.is_active and s.birth_date is not null
                      order by s.sort, s.created_at, s.id limit 1)
 where b.kind = 'story' and b.subject_id is null;

drop function if exists public.assistant_brief_save(date, text, text, text, jsonb, jsonb);
drop function if exists public.assistant_brief_get(date, text);

create or replace function public.assistant_brief_save(p_day date, p_kind text, p_content text, p_model text default null, p_usage jsonb default null, p_refs jsonb default null, p_subject_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_member uuid := public.current_member_id(); v_id uuid;
begin
  if not public.has_permission('assistant', 'view') then return private.denied('The assistant is not switched on for your role.'); end if;
  if p_kind not in ('morning', 'evening', 'week', 'story') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
  if p_subject_id is not null and not exists (
    select 1 from public.care_subjects where id = p_subject_id and household_id = private.current_household_id()
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such child in this home.');
  end if;
  insert into public.assistant_briefs (member_id, day, kind, content, model, usage, refs, subject_id)
  values (v_member, p_day, p_kind, p_content, p_model, p_usage, p_refs, p_subject_id)
  on conflict (member_id, day, kind, subject_id) do update set content = excluded.content, model = excluded.model, usage = excluded.usage, refs = excluded.refs, created_at = now()
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.assistant_brief_save(date, text, text, text, jsonb, jsonb, uuid) owner to app_rls;
revoke execute on function public.assistant_brief_save(date, text, text, text, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.assistant_brief_save(date, text, text, text, jsonb, jsonb, uuid) to authenticated, service_role;

create or replace function public.assistant_brief_get(p_day date, p_kind text, p_subject_id uuid default null) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_row public.assistant_briefs;
begin
  if not public.has_permission('assistant', 'view') then return private.denied('The assistant is not switched on for your role.'); end if;
  select * into v_row from public.assistant_briefs
   where member_id = public.current_member_id() and day = p_day and kind = p_kind and subject_id is not distinct from p_subject_id;
  if v_row.id is null then return jsonb_build_object('ok', true, 'brief', null); end if;
  return jsonb_build_object('ok', true, 'brief', jsonb_build_object(
    'id', v_row.id, 'day', v_row.day, 'kind', v_row.kind, 'content', v_row.content,
    'created_at', v_row.created_at, 'model', v_row.model, 'refs', coalesce(v_row.refs, '{}'::jsonb)));
end $$;
revoke execute on function public.assistant_brief_get(date, text, uuid) from public, anon;
grant execute on function public.assistant_brief_get(date, text, uuid) to authenticated, service_role;
