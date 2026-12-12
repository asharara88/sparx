-- Photo moments, phase 2: the child's photos in one place (Mido's brief of 7 December 2026).
--
-- 1. public.photo_hearts: a parent's heart on a photo, one per photo for the home (the brief:
--    "a heart tap by a parent"; the shortlist phase 3's collages draw from). Read by anyone in
--    the home; written only through photo_heart_set. A photo's removal does not delete its heart
--    (the row is only marked removed): the gallery reads live photos only, so it is never shown.
-- 2. public.photo_heart_set(photo, on): a parent's tap. Refused for anyone else, in view-as, and
--    for a photo the caller cannot see (another home's, removed, or not a photo of a child).
--    Owned by app_rls: it needs no other home and no auth.users.
-- 3. public.photos_gallery(child): every photo of one child the caller may see, newest first,
--    with what the gallery sorts by: when (the entry's time; a past photo's own time), the
--    entry's kind and its words, whether it is a first (a Firsts entry), the heart, who added it.
--    Security invoker: the photo rules of 7140 (attachments_photo_rules) decide what is listed,
--    exactly as on the day's list. At most 2000 photos; "more" says when there were others.
--
-- No change to any existing table, policy or function.

create table if not exists public.photo_hearts (
  attachment_id uuid primary key references public.attachments (id) on delete cascade,
  household_id  uuid not null default private.home_for_new_rows() references public.household (id) on delete cascade,
  hearted_by    uuid references public.members (id) on delete set null,
  hearted_at    timestamptz not null default now()
);
create index if not exists photo_hearts_home_idx on public.photo_hearts (household_id);
alter table public.photo_hearts enable row level security;
revoke all on public.photo_hearts from public, anon, authenticated;
grant select on public.photo_hearts to authenticated;
grant select, insert, update, delete on public.photo_hearts to service_role, app_rls;
drop policy if exists photo_hearts_read on public.photo_hearts;
create policy photo_hearts_read on public.photo_hearts for select to authenticated
  using (household_id = private.current_household_id());
drop policy if exists photo_hearts_app on public.photo_hearts;
create policy photo_hearts_app on public.photo_hearts for all to app_rls
  using (household_id = private.current_household_id()) with check (household_id = private.current_household_id());

-- errors: not_allowed (signed out, not a parent, view-as) | bad_input | not_found
create or replace function public.photo_heart_set(p_id uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_home uuid := private.current_household_id();
  v_me uuid := public.current_member_id();
  v_a public.attachments;
begin
  if v_home is null or v_me is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  if not private.is_admin() or private.read_only_preview() then
    perform private.audit_write('photos', 'edit', false, 'photo_hearts', p_id::text);
    return private.denied('Only a parent hearts a photo.');
  end if;
  if p_id is null or p_on is null then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Choose a photo.');
  end if;
  select * into v_a from public.attachments
   where id = p_id and household_id = v_home and deleted_at is null
     and entity_table in ('care_entries', 'care_subjects');
  if v_a.id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'That photo is no longer here.');
  end if;
  if p_on then
    insert into public.photo_hearts (attachment_id, household_id, hearted_by)
    values (p_id, v_home, v_me)
    on conflict (attachment_id) do nothing;
  else
    delete from public.photo_hearts where attachment_id = p_id and household_id = v_home;
  end if;
  perform private.audit_write('photos', 'edit', true, 'photo_hearts', p_id::text, jsonb_build_object('heart', p_on));
  return jsonb_build_object('ok', true, 'heart', p_on);
end $$;
alter function public.photo_heart_set(uuid, boolean) owner to app_rls;
revoke execute on function public.photo_heart_set(uuid, boolean) from public, anon;
grant execute on function public.photo_heart_set(uuid, boolean) to authenticated, service_role;

create or replace function public.photos_gallery(p_subject_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_rows jsonb;
  v_n integer;
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.has_permission(v_module, 'view') or not public.has_permission('photos', 'view') then
    return private.denied('You are not allowed to see these photos.');
  end if;
  with p as (
    select a.id, a.path, a.thumb_path, e.occurred_at as at, e.type_id, e.id as entry_id, a.created_by,
           case when e.type_id like '%.milestone' then nullif(btrim(e.payload->>'what'), '') end as what
      from public.attachments a
      join public.care_entries e on e.id = a.entity_id and e.subject_id = p_subject_id and e.deleted_at is null
     where a.entity_table = 'care_entries' and a.deleted_at is null
    union all
    select a.id, a.path, a.thumb_path, coalesce(a.taken_at, a.created_at), null, null, a.created_by, null
      from public.attachments a
     where a.entity_table = 'care_subjects' and a.entity_id = p_subject_id and a.deleted_at is null
  ), counted as (
    select count(*) as n from p
  ), top as (
    select * from p order by at desc, id limit 2000
  )
  select (select n from counted),
         jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', t.id, 'path', t.path, 'thumb', t.thumb_path, 'at', t.at,
           'type', t.type_id, 'label', ty.label, 'entry', t.entry_id, 'what', t.what,
           'first', case when t.type_id like '%.milestone' then true end,
           'heart', case when h.attachment_id is not null then true end,
           'by_name', m.display_name)) order by t.at desc, t.id)
    into v_n, v_rows
    from top t
    left join public.care_entry_types ty on ty.id = t.type_id
    left join public.photo_hearts h on h.attachment_id = t.id
    left join public.members m on m.id = t.created_by;
  return jsonb_build_object('ok', true, 'photos', coalesce(v_rows, '[]'::jsonb), 'more', coalesce(v_n, 0) > 2000);
end $$;
revoke execute on function public.photos_gallery(uuid) from public, anon;
grant execute on function public.photos_gallery(uuid) to authenticated, service_role;
