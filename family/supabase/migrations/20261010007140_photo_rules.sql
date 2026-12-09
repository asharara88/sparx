-- Photos, step 3 (9 December 2026): who sees what.
--
-- A parent decides, per person, whether they see every photo or only the days they logged,
-- and whether the app offers them "Save". The defaults by role:
--   parents (admin)               every photo, may save; a parent's rules cannot be narrowed
--   relatives (family_carer)      every photo, may save
--   the helper (home_carer)       the days she logged, no save
--   the babysitter (sitter)       the days she logged, no save
-- "The days she logged": her own photos, and the photos of a home calendar day on which she
-- logged an entry or was named as the one who did it. This rules the log's photos and the
-- child's past photos (migration 7135); other attachments (a note's, a profile's) are as before.
--
-- Enforced where the data is: a restrictive policy on attachments hides a photo row, and the
-- storage policy reads a file under a home's entries folder only through a row the caller may
-- see, so no link can be signed for a hidden photo. Someone taken out of the home (inactive)
-- sees no photo from that moment: the rule needs an active member.
-- "Save" is what the app offers. A phone can still keep what is on its screen; the rule that
-- holds is who sees what.

-- ---------------------------------------------------------------------------
-- 1. Each person's rules (null: the role's default)
-- ---------------------------------------------------------------------------
alter table public.members
  add column if not exists photo_view text check (photo_view in ('all', 'own_days')),
  add column if not exists photo_save boolean;
comment on column public.members.photo_view is 'Which photos this person sees: all, or own_days (the days they logged). Null: the role''s default (helper and babysitter own_days, everyone else all). A parent always sees all.';
comment on column public.members.photo_save is 'Whether the app offers this person Save on a photo. Null: the role''s default (parents and relatives yes, helper and babysitter no). A parent always may.';

-- Only a parent changes them, whatever else the caller may edit on a member.
-- Runs as the caller (not definer): current_user is then the role making the change, so a
-- signed-in member's own update is checked, and the parent's RPC below (app_rls) passes.
create or replace function private.member_photo_rules_guard() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if (new.photo_view is distinct from old.photo_view or new.photo_save is distinct from old.photo_save)
     and current_user = 'authenticated' and not private.is_admin() then
    raise exception 'Only a parent sets who sees the photos.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function private.member_photo_rules_guard() from public, anon;
drop trigger if exists members_photo_rules_guard on public.members;
create trigger members_photo_rules_guard before update of photo_view, photo_save on public.members
  for each row execute function private.member_photo_rules_guard();

-- ---------------------------------------------------------------------------
-- 2. The rule
-- ---------------------------------------------------------------------------
-- The caller's view: 'all' or 'own_days'; null for nobody (signed out, not active, no member).
create or replace function private.photo_scope() returns text
language sql stable security definer set search_path = public as $$
  select case
           when m.role_id = 'admin' then 'all'
           else coalesce(m.photo_view, case when m.role_id in ('home_carer', 'sitter') then 'own_days' else 'all' end)
         end
    from public.members m
   where m.id = public.current_member_id() and m.is_active
$$;
alter function private.photo_scope() owner to app_rls;
revoke execute on function private.photo_scope() from public, anon;
grant execute on function private.photo_scope() to authenticated, service_role, app_rls;

-- May the caller see this photo row? Only the log's photos and the child's are ruled.
-- own_days: her own, or one whose day (the entry's, or the photo's own time for a child's
-- photo) is a home calendar day on which she logged an entry or was named on one.
create or replace function private.photo_visible(p_table text, p_entity_id uuid, p_created_by uuid, p_taken_at timestamptz) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_scope text;
  v_me uuid;
  v_home uuid;
  v_tz text;
  v_at timestamptz;
begin
  if p_table not in ('care_entries', 'care_subjects') then return true; end if;
  v_scope := private.photo_scope();
  if v_scope is null then return false; end if;
  if v_scope = 'all' then return true; end if;
  v_me := public.current_member_id();
  if p_created_by = v_me then return true; end if;
  v_home := private.current_household_id();
  select timezone into v_tz from public.household where id = v_home;
  if p_table = 'care_entries' then
    select occurred_at into v_at from public.care_entries where id = p_entity_id and household_id = v_home;
  else
    v_at := p_taken_at;
  end if;
  if v_at is null or v_tz is null then return false; end if;
  return exists (
    select 1 from public.care_entries mine
     where mine.household_id = v_home and mine.deleted_at is null
       and (mine.logged_by = v_me or mine.attributed_to = v_me)
       and mine.occurred_at >= (date_trunc('day', v_at at time zone v_tz) at time zone v_tz)
       and mine.occurred_at < ((date_trunc('day', v_at at time zone v_tz) + interval '1 day') at time zone v_tz));
end $$;
alter function private.photo_visible(text, uuid, uuid, timestamptz) owner to app_rls;
revoke execute on function private.photo_visible(text, uuid, uuid, timestamptz) from public, anon;
grant execute on function private.photo_visible(text, uuid, uuid, timestamptz) to authenticated, service_role, app_rls;

-- The rows: a restrictive policy, on top of what reading attachments already needs.
drop policy if exists attachments_photo_rules on public.attachments;
create policy attachments_photo_rules on public.attachments as restrictive for select to authenticated
  using (private.photo_visible(entity_table, entity_id, created_by, taken_at));

-- The files: one under an entries folder (a log photo, a child's photo, their small pictures;
-- the old folder without a home in front too) is read only through the rows the caller may see.
-- Every live row that names the file must be one the caller may see, not just one of them:
-- else a second row of her own pointing at a hidden photo's file (attachment_add takes any
-- path in the home) would make that file "hers".
create or replace function private.photo_file_visible(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
           select 1 from public.attachments a
            where (a.path = p_name or a.thumb_path = p_name) and a.deleted_at is null
              and a.household_id = private.current_household_id())
     and not exists (
           select 1 from public.attachments a
            where (a.path = p_name or a.thumb_path = p_name) and a.deleted_at is null
              and a.household_id = private.current_household_id()
              and not private.photo_visible(a.entity_table, a.entity_id, a.created_by, a.taken_at))
$$;
alter function private.photo_file_visible(text) owner to app_rls;
revoke execute on function private.photo_file_visible(text) from public, anon;
grant execute on function private.photo_file_visible(text) to authenticated, service_role, app_rls;

drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.has_permission('photos', 'view') and private.photo_in_my_home(name)
         and (name !~ '^(home-[^/]+/)?entries/' or private.photo_file_visible(name)));

-- ---------------------------------------------------------------------------
-- 3. A parent sets one person's rules
-- ---------------------------------------------------------------------------
-- p_view: 'all', 'own_days', or null for the role's default; p_save the same with true/false.
create or replace function public.member_photo_rules_save(p_member_id uuid, p_view text, p_save boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_home uuid := private.current_household_id(); v_role text;
begin
  if v_home is null or public.current_member_id() is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  if not private.is_admin() or private.read_only_preview() then
    perform private.audit_write('photos', 'edit', false, 'members', p_member_id::text);
    return private.denied('Only a parent sets who sees the photos.');
  end if;
  if p_view is not null and p_view not in ('all', 'own_days') then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Choose every photo, or the days they logged.');
  end if;
  select role_id into v_role from public.members where id = p_member_id and household_id = v_home;
  if v_role is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'That person is not in this home.');
  end if;
  if v_role = 'admin' then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'A parent always sees and saves every photo.');
  end if;
  update public.members set photo_view = p_view, photo_save = p_save where id = p_member_id and household_id = v_home;
  perform private.audit_write('photos', 'edit', true, 'members', p_member_id::text, jsonb_build_object('photo_view', p_view, 'photo_save', p_save));
  return jsonb_build_object('ok', true);
end $$;
alter function public.member_photo_rules_save(uuid, text, boolean) owner to app_rls;
revoke execute on function public.member_photo_rules_save(uuid, text, boolean) from public, anon;
grant execute on function public.member_photo_rules_save(uuid, text, boolean) to authenticated, service_role;
