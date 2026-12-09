-- Photos, step 1: privacy (Mido, 9 December 2026), before other families add photos.
--
-- 1. A removed photo's file is erased. Until now attachment_remove marked the row and left
--    the file in the bucket for good. A trigger now lists the file (photo_removals) when a
--    photo row is marked removed, and when the entry it hangs on is deleted; the server
--    erases listed files at once and the daily job retries. Rows already marked removed are
--    listed here, once.
-- 2. A parent can list every photo on the log (the server zips them for download) and can
--    remove them all in one action.
-- 3. Consent, per home: which parent accepted the photo wording, when, and which wording.
--    Withdrawing it removes every photo on the log. The app asks for it only while its
--    switch is on (PHOTO_CONSENT on the server); the database only keeps the answer.
--
-- "On the log" is photos on entries (the day's log, Firsts, the story). A profile picture
-- and the family chat's photos are not part of it.
-- Signed-in members only: execute is taken from public and anon on every function here.

-- ---------------------------------------------------------------------------
-- Files waiting to be erased (the server's list; nobody signed in reads it)
-- ---------------------------------------------------------------------------
create table if not exists public.photo_removals (
  id           bigint generated always as identity primary key,
  household_id uuid,
  path         text not null,
  requested_at timestamptz not null default now(),
  done_at      timestamptz,
  attempts     integer not null default 0,
  last_error   text
);
create index if not exists photo_removals_pending_idx on public.photo_removals (requested_at) where done_at is null;
alter table public.photo_removals enable row level security;
revoke all on public.photo_removals from public, anon, authenticated;
grant select, insert, update, delete on public.photo_removals to service_role;
grant insert on public.photo_removals to app_rls;
drop policy if exists photo_removals_app on public.photo_removals;
create policy photo_removals_app on public.photo_removals for insert to app_rls with check (true);

-- May a removed photo row's file be erased? A row's path is whatever its member sent
-- (attachment_add keeps it as given), so the row alone proves nothing about the file. Only:
-- a file in the row's own home folder (home-<id>/...), in one of the two folders log photos
-- are uploaded to (never members/ or chat/), that nothing else still points at: no other
-- photo row that is not removed, no child's or member's picture, no chat message. So a
-- member cannot have someone's picture, a chat photo or another entry's photo erased by
-- attaching its path to an entry of their own and removing that.
create or replace function private.photo_file_free(p_home uuid, p_path text, p_row uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_home is not null and position('..' in p_path) = 0
     and (p_path like 'home-' || p_home::text || '/entries/%' or p_path like 'home-' || p_home::text || '/subjects/%')
     and not exists (select 1 from public.attachments a where a.path = p_path and a.deleted_at is null and a.id is distinct from p_row)
     and not exists (select 1 from public.care_subjects s where s.profile->>'photo_path' = p_path)
     and not exists (select 1 from public.members m where m.photo_path = p_path)
     and not exists (select 1 from public.family_messages f where f.photo_path = p_path);
$$;
alter function private.photo_file_free(uuid, text, uuid) owner to app_rls;
revoke execute on function private.photo_file_free(uuid, text, uuid) from public, anon;

-- A photo row marked removed: its file joins the list, when the file is free to erase.
create or replace function private.photo_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null
     and private.photo_file_free(new.household_id, new.path, new.id)
     and not exists (select 1 from public.photo_removals r where r.path = new.path and r.done_at is null) then
    insert into public.photo_removals (household_id, path) values (new.household_id, new.path);
  end if;
  return new;
end $$;
alter function private.photo_removed() owner to app_rls;
revoke execute on function private.photo_removed() from public, anon;
drop trigger if exists attachments_removed on public.attachments;
create trigger attachments_removed after update of deleted_at on public.attachments
  for each row execute function private.photo_removed();

-- An entry deleted: its photos go with it.
create or replace function private.entry_photos_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.attachments set deleted_at = now()
     where entity_table = 'care_entries' and entity_id = new.id and deleted_at is null;
  end if;
  return new;
end $$;
alter function private.entry_photos_removed() owner to app_rls;
revoke execute on function private.entry_photos_removed() from public, anon;
drop trigger if exists care_entries_photos_removed on public.care_entries;
create trigger care_entries_photos_removed after update of deleted_at on public.care_entries
  for each row execute function private.entry_photos_removed();

-- Photos removed before today, whose files were left behind: listed once. (Photos of entries
-- deleted before today are marked and listed by the second statement.)
insert into public.photo_removals (household_id, path)
select a.household_id, a.path from public.attachments a
 where a.deleted_at is not null and private.photo_file_free(a.household_id, a.path, a.id)
   and not exists (select 1 from public.photo_removals r where r.path = a.path);
update public.attachments a set deleted_at = now()
 where a.entity_table = 'care_entries' and a.deleted_at is null
   and exists (select 1 from public.care_entries e where e.id = a.entity_id and e.deleted_at is not null);

-- ---------------------------------------------------------------------------
-- Consent, per home
-- ---------------------------------------------------------------------------
create table if not exists public.photo_consents (
  household_id uuid primary key default private.home_for_new_rows() references public.household (id) on delete cascade,
  accepted_by  uuid references public.members (id) on delete set null,
  accepted_at  timestamptz not null default now(),
  -- The wording accepted (lib/photo-consent.ts, CONSENT_VERSION): a later wording asks again.
  version      integer not null
);
alter table public.photo_consents enable row level security;
revoke all on public.photo_consents from public, anon, authenticated;
grant select on public.photo_consents to authenticated;
grant select, insert, update, delete on public.photo_consents to service_role, app_rls;
drop policy if exists photo_consents_read on public.photo_consents;
create policy photo_consents_read on public.photo_consents for select to authenticated
  using (household_id = private.current_household_id());
drop policy if exists photo_consents_app on public.photo_consents;
create policy photo_consents_app on public.photo_consents for all to app_rls
  using (household_id = private.current_household_id()) with check (household_id = private.current_household_id());

-- The home's answer, for the screen that asks: null until a parent accepts.
create or replace function public.photo_consent() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('ok', true, 'consent', (
    select jsonb_build_object('accepted_at', c.accepted_at, 'version', c.version,
                              'by_name', (select display_name from public.members where id = c.accepted_by))
      from public.photo_consents c where c.household_id = private.current_household_id()))
$$;
revoke execute on function public.photo_consent() from public, anon;
grant execute on function public.photo_consent() to authenticated, service_role;

create or replace function public.photo_consent_accept(p_version integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_home uuid := private.current_household_id();
begin
  if v_home is null or public.current_member_id() is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  if not private.is_admin() or private.read_only_preview() then
    perform private.audit_write('photos', 'edit', false, 'photo_consents', v_home::text);
    return private.denied('Only a parent can agree to photos for the home.');
  end if;
  if p_version is null or p_version < 1 then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Which wording was accepted is missing.');
  end if;
  insert into public.photo_consents (household_id, accepted_by, accepted_at, version)
  values (v_home, public.current_member_id(), now(), p_version)
  on conflict (household_id) do update set accepted_by = excluded.accepted_by, accepted_at = excluded.accepted_at, version = excluded.version;
  perform private.audit_write('photos', 'edit', true, 'photo_consents', v_home::text, jsonb_build_object('consent', 'accepted', 'version', p_version));
  return jsonb_build_object('ok', true);
end $$;
alter function public.photo_consent_accept(integer) owner to app_rls;
revoke execute on function public.photo_consent_accept(integer) from public, anon;
grant execute on function public.photo_consent_accept(integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- A parent: every photo on the log, listed (for the download) or removed
-- ---------------------------------------------------------------------------
create or replace function public.photos_all() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  if not private.is_admin() then return private.denied('Only a parent can download the home''s photos.'); end if;
  return jsonb_build_object('ok', true, 'photos', coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'path', a.path, 'added_at', a.created_at, 'occurred_at', e.occurred_at,
                                        'type', split_part(e.type_id, '.', 2), 'child', s.name, 'by_name', m.display_name)
                     order by e.occurred_at, a.created_at, a.id)
      from public.attachments a
      join public.care_entries e on e.id = a.entity_id
      left join public.care_subjects s on s.id = e.subject_id
      left join public.members m on m.id = a.created_by
     where a.entity_table = 'care_entries' and a.deleted_at is null), '[]'::jsonb));
end $$;
revoke execute on function public.photos_all() from public, anon;
grant execute on function public.photos_all() to authenticated, service_role;

-- Remove them all (the files are listed by the trigger). p_withdraw: the consent goes too,
-- so the home is asked again before its next photo.
create or replace function public.photos_delete_all(p_withdraw boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_home uuid := private.current_household_id(); v_n integer;
begin
  if v_home is null or public.current_member_id() is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  if not private.is_admin() or private.read_only_preview() then
    perform private.audit_write('photos', 'delete', false, 'attachments', v_home::text);
    return private.denied('Only a parent can delete the home''s photos.');
  end if;
  update public.attachments set deleted_at = now()
   where household_id = v_home and entity_table = 'care_entries' and deleted_at is null;
  get diagnostics v_n = row_count;
  if coalesce(p_withdraw, false) then delete from public.photo_consents where household_id = v_home; end if;
  perform private.audit_write('photos', 'delete', true, 'attachments', v_home::text,
    jsonb_build_object('all', true, 'photos_removed', v_n, 'consent', case when coalesce(p_withdraw, false) then 'withdrawn' else 'kept' end));
  return jsonb_build_object('ok', true, 'removed', v_n);
end $$;
alter function public.photos_delete_all(boolean) owner to app_rls;
revoke execute on function public.photos_delete_all(boolean) from public, anon;
grant execute on function public.photos_delete_all(boolean) to authenticated, service_role;
