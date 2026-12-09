-- Photos, step 2: capture everywhere (Mido's brief of 9 December 2026, PR 2 of 3).
--
-- 1. A photo row can carry a small picture for lists (thumb_path) and when the photo was
--    taken (taken_at: a library photo's own time, kept beside the entry's).
-- 2. entry_photo_add: the one way a log photo arrives from now on. The entry is named by its
--    id, or by the client id it was saved with, so a photo taken with no signal can wait on
--    the phone for an entry that is itself still waiting ("not_yet" until it has arrived).
--    Asking twice with the same file adds it once: the phone may retry freely. The files
--    must be in the home's own entries folder.
-- 3. The files to erase: a removed row's small picture goes with its photo.
-- 4. entry_photo_discard: files that went up and no row took are listed for erasing.
-- 5. care_entries_list carries each entry's photos, so the day's list shows them without a
--    call of its own.
--
-- No new table and no new policy: a photo row is read, added and removed under the policies
-- attachments already has. Signed-in members only.

alter table public.attachments
  add column if not exists thumb_path text,
  add column if not exists taken_at   timestamptz;
create index if not exists attachments_path_idx on public.attachments (path);
create index if not exists attachments_thumb_idx on public.attachments (thumb_path) where thumb_path is not null;

-- ---------------------------------------------------------------------------
-- A photo on a log entry
-- ---------------------------------------------------------------------------
create or replace function public.entry_photo_add(
  p_entry_id uuid, p_client_id uuid, p_path text, p_thumb_path text default null,
  p_taken_at timestamptz default null, p_ocr_text text default null
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_home uuid := private.current_household_id();
  v_me uuid := public.current_member_id();
  v_entry public.care_entries;
  v_id uuid;
  v_prefix text;
begin
  if v_home is null or v_me is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  if p_entry_id is null and p_client_id is null then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Which entry is the photo for?');
  end if;
  -- Row security answers for the entry: one in another home, or one this member may not see, is not here.
  select * into v_entry from public.care_entries
   where deleted_at is null and ((p_entry_id is not null and id = p_entry_id) or (p_entry_id is null and client_id = p_client_id));
  if v_entry.id is null then
    -- Named by its client id and not here: it may still be on its way from the same phone.
    return jsonb_build_object('ok', false, 'error', case when p_entry_id is null then 'not_yet' else 'not_found' end, 'message', 'That entry is not here.');
  end if;
  if not (public.has_permission('photos', 'add') and public.has_permission(v_entry.module_id, 'add')) then
    perform private.audit_write(v_entry.module_id, 'add', false, 'attachments', v_entry.id::text);
    return private.denied('You are not allowed to add photos here.');
  end if;
  v_prefix := 'home-' || v_home::text || '/entries/';
  if p_path is null or left(p_path, length(v_prefix)) <> v_prefix or position('..' in p_path) > 0 or p_path = p_thumb_path
     or (p_thumb_path is not null and (left(p_thumb_path, length(v_prefix)) <> v_prefix or position('..' in p_thumb_path) > 0)) then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That photo is not in this home''s folder.');
  end if;
  -- Two tabs sending the same waiting photo at once: the second waits here, then finds the first's row.
  perform pg_advisory_xact_lock(hashtextextended('entry_photo:' || p_path, 0));
  -- The same file on the same entry: already added (a retry from the phone).
  select id into v_id from public.attachments where path = p_path and entity_table = 'care_entries' and entity_id = v_entry.id and deleted_at is null;
  if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'entry_id', v_entry.id, 'again', true); end if;
  -- A file some other row, picture or message already uses is not this entry's to take.
  if exists (select 1 from public.attachments a where a.deleted_at is null and (a.path in (p_path, p_thumb_path) or a.thumb_path in (p_path, p_thumb_path))) then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That photo is already on another entry.');
  end if;
  if (select count(*) from public.attachments where entity_table = 'care_entries' and entity_id = v_entry.id and deleted_at is null) >= 6 then
    return jsonb_build_object('ok', false, 'error', 'too_many', 'message', 'An entry holds up to 6 photos.');
  end if;
  insert into public.attachments (module_id, entity_table, entity_id, path, thumb_path, taken_at, ocr_text, created_by)
  values (v_entry.module_id, 'care_entries', v_entry.id, p_path, p_thumb_path,
          least(p_taken_at, now()), nullif(btrim(p_ocr_text), ''), v_me)
  returning id into v_id;
  perform private.audit_write(v_entry.module_id, 'add', true, 'attachments', v_id::text, jsonb_build_object('on', 'care_entries', 'id', v_entry.id));
  return jsonb_build_object('ok', true, 'id', v_id, 'entry_id', v_entry.id);
end $$;
revoke execute on function public.entry_photo_add(uuid, uuid, text, text, timestamptz, text) from public, anon;
grant execute on function public.entry_photo_add(uuid, uuid, text, text, timestamptz, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The files to erase: the small picture too
-- ---------------------------------------------------------------------------
-- As in 7100, with one more place a file may still be in use: another row's small picture.
create or replace function private.photo_file_free(p_home uuid, p_path text, p_row uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_home is not null and p_path is not null and position('..' in p_path) = 0
     and (p_path like 'home-' || p_home::text || '/entries/%' or p_path like 'home-' || p_home::text || '/subjects/%')
     and not exists (select 1 from public.attachments a where (a.path = p_path or a.thumb_path = p_path) and a.deleted_at is null and a.id is distinct from p_row)
     and not exists (select 1 from public.care_subjects s where s.profile->>'photo_path' = p_path)
     and not exists (select 1 from public.members m where m.photo_path = p_path)
     and not exists (select 1 from public.family_messages f where f.photo_path = p_path);
$$;
alter function private.photo_file_free(uuid, text, uuid) owner to app_rls;
revoke execute on function private.photo_file_free(uuid, text, uuid) from public, anon;

-- The functions below ask whether a file is already listed, so their owner must be able to
-- read the list (7100 let it add only, and a list it cannot read looks empty).
grant select on public.photo_removals to app_rls;
drop policy if exists photo_removals_app_read on public.photo_removals;
create policy photo_removals_app_read on public.photo_removals for select to app_rls using (true);

create or replace function private.photo_removed() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_path text;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    foreach v_path in array array[new.path, new.thumb_path] loop
      if v_path is not null and private.photo_file_free(new.household_id, v_path, new.id)
         and not exists (select 1 from public.photo_removals r where r.path = v_path and r.done_at is null) then
        insert into public.photo_removals (household_id, path) values (new.household_id, v_path);
      end if;
    end loop;
  end if;
  return new;
end $$;
alter function private.photo_removed() owner to app_rls;
revoke execute on function private.photo_removed() from public, anon;

-- A photo the phone sent whose row was then refused (its entry was removed meanwhile, the entry
-- is full, the phone gave up after a week): the files are up and nothing holds them. The phone
-- cannot take a file down itself (storage lets no member delete), so it names them here and the
-- daily job erases them, as it does a removed row's. Only files in this home's own log-photo
-- folder that nothing uses are listed.
create or replace function public.entry_photo_discard(p_path text, p_thumb_path text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_home uuid := private.current_household_id();
  v_path text;
  v_n int := 0;
begin
  if v_home is null or public.current_member_id() is null or not public.has_permission('photos', 'add') then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'You are not allowed to do that.');
  end if;
  foreach v_path in array array[p_path, p_thumb_path] loop
    if v_path is not null and v_path like 'home-' || v_home::text || '/entries/%'
       and private.photo_file_free(v_home, v_path, null)
       and not exists (select 1 from public.photo_removals r where r.path = v_path and r.done_at is null) then
      insert into public.photo_removals (household_id, path) values (v_home, v_path);
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'listed', v_n);
end $$;
alter function public.entry_photo_discard(text, text) owner to app_rls;
revoke execute on function public.entry_photo_discard(text, text) from public, anon;
grant execute on function public.entry_photo_discard(text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The day's list carries its photos
-- ---------------------------------------------------------------------------
-- As in step 1 of the care log, with one more key per entry: "photos", present only on an
-- entry that has any ([{id, path, thumb}], oldest first). Read as the caller, so a photo row
-- the caller may not see is not there.
create or replace function public.care_entries_list(p_subject_id uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'view', 'care_entries', p_subject_id::text,
                       jsonb_build_object('from', p_from, 'to', p_to)) then
    return private.denied('You are not allowed to see this log.');
  end if;
  return jsonb_build_object('ok', true, 'entries', coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('photos', (
        select jsonb_agg(jsonb_build_object('id', a.id, 'path', a.path, 'thumb', a.thumb_path) order by a.created_at, a.id)
          from public.attachments a
         where a.entity_table = 'care_entries' and a.entity_id = e.id and a.deleted_at is null))) || jsonb_build_object(
      'id', e.id, 'type_id', e.type_id, 'type_label', t.label, 'icon', t.icon,
      'occurred_at', e.occurred_at, 'ended_at', e.ended_at, 'payload', e.payload, 'note', e.note,
      'logged_by', e.logged_by, 'logged_by_name', lb.display_name,
      'attributed_to', e.attributed_to, 'attributed_name', ab.display_name) order by e.occurred_at desc)
    from public.care_entries e
    join public.care_entry_types t on t.id = e.type_id
    left join public.members lb on lb.id = e.logged_by
    left join public.members ab on ab.id = e.attributed_to
    where e.subject_id = p_subject_id and e.deleted_at is null
      and e.occurred_at >= p_from and e.occurred_at < p_to), '[]'::jsonb));
end $$;
