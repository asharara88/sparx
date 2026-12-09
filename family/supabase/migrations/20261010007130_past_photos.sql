-- Past photos (Mido, 9 December 2026: "upload from photos on the phone ... to backlog").
--
-- A parent picks photos from the phone's library; each is dated by its own time (read on the
-- phone, confirmed by the parent) and kept as a photo OF THE CHILD, not as a log entry. So a
-- year of old photos adds no "Days of care", opens no cheer, and is never offered as
-- something to log: nothing that counts the log sees them. The day's list shows them at
-- their time (care_entries_list's "moments"), with no call of its own.
--
-- 1. child_photo_add: the one way such a photo arrives. Parents only. The file must be in the
--    home's own log-photo folder (the same queue sends it, lib/photo-queue.ts). Asking twice
--    with the same file adds it once.
-- 2. care_entries_list also carries the child's photos taken inside the asked window.
-- 3. A parent's "download all" and "delete all" take them too.
--
-- No new table and no new policy: the row is read, added and removed under the policies
-- attachments already has, and a removed row's files are erased as any photo's (7100, 7120).

create index if not exists attachments_moments_idx on public.attachments (entity_id, taken_at)
  where entity_table = 'care_subjects' and deleted_at is null;

-- ---------------------------------------------------------------------------
-- A past photo of the child
-- ---------------------------------------------------------------------------
create or replace function public.child_photo_add(
  p_subject_id uuid, p_path text, p_thumb_path text default null, p_taken_at timestamptz default null
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_home uuid := private.current_household_id();
  v_me uuid := public.current_member_id();
  v_module text;
  v_id uuid;
  v_prefix text;
begin
  if v_home is null or v_me is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  -- Row security answers for the child: one in another home is not here.
  v_module := private.subject_module(p_subject_id);
  if v_module is null or not exists (select 1 from public.care_subjects s where s.id = p_subject_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'That child is not here.');
  end if;
  if not private.is_admin() or private.read_only_preview()
     or not (public.has_permission('photos', 'add') and public.has_permission(v_module, 'add')) then
    perform private.audit_write(v_module, 'add', false, 'attachments', p_subject_id::text);
    return private.denied('Only a parent can add past photos.');
  end if;
  if p_taken_at is null then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'When was the photo taken?');
  end if;
  v_prefix := 'home-' || v_home::text || '/entries/';
  if p_path is null or left(p_path, length(v_prefix)) <> v_prefix or position('..' in p_path) > 0 or p_path = p_thumb_path
     or (p_thumb_path is not null and (left(p_thumb_path, length(v_prefix)) <> v_prefix or position('..' in p_thumb_path) > 0)) then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That photo is not in this home''s folder.');
  end if;
  -- Two tabs sending the same waiting photo at once: the second waits here, then finds the first's row.
  perform pg_advisory_xact_lock(hashtextextended('entry_photo:' || p_path, 0));
  select id into v_id from public.attachments
   where path = p_path and entity_table = 'care_subjects' and entity_id = p_subject_id and deleted_at is null;
  if v_id is not null then return jsonb_build_object('ok', true, 'id', v_id, 'again', true); end if;
  -- A file some other row already uses is not this photo's to take.
  if exists (select 1 from public.attachments a where a.deleted_at is null and (a.path in (p_path, p_thumb_path) or a.thumb_path in (p_path, p_thumb_path))) then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That photo is already in the app.');
  end if;
  insert into public.attachments (module_id, entity_table, entity_id, path, thumb_path, taken_at, created_by)
  values (v_module, 'care_subjects', p_subject_id, p_path, p_thumb_path, least(p_taken_at, now()), v_me)
  returning id into v_id;
  perform private.audit_write(v_module, 'add', true, 'attachments', v_id::text, jsonb_build_object('on', 'care_subjects', 'id', p_subject_id));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke execute on function public.child_photo_add(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.child_photo_add(uuid, text, text, timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The day's list: the child's photos taken in the window, beside the entries
-- ---------------------------------------------------------------------------
-- As in 7120, with one more key, "moments", only when the window holds any.
create or replace function public.care_entries_list(p_subject_id uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_moments jsonb;
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'view', 'care_entries', p_subject_id::text,
                       jsonb_build_object('from', p_from, 'to', p_to)) then
    return private.denied('You are not allowed to see this log.');
  end if;
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'path', a.path, 'thumb', a.thumb_path, 'taken_at', a.taken_at,
                                                        'by', a.created_by, 'by_name', m.display_name)) order by a.taken_at desc, a.id)
    into v_moments
    from public.attachments a
    left join public.members m on m.id = a.created_by
   where a.entity_table = 'care_subjects' and a.entity_id = p_subject_id and a.deleted_at is null
     and a.taken_at >= p_from and a.taken_at < p_to;
  return jsonb_strip_nulls(jsonb_build_object('ok', true, 'moments', v_moments, 'entries', coalesce((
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
      and e.occurred_at >= p_from and e.occurred_at < p_to), '[]'::jsonb)));
end $$;

-- ---------------------------------------------------------------------------
-- A parent's download and delete-all take the child's photos too
-- ---------------------------------------------------------------------------
create or replace function public.photos_all() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  if not private.is_admin() then return private.denied('Only a parent can download the home''s photos.'); end if;
  return jsonb_build_object('ok', true, 'photos', coalesce((
    select jsonb_agg(p.j order by p.at, p.added, p.id)
      from (
        select a.id, e.occurred_at as at, a.created_at as added,
               jsonb_build_object('id', a.id, 'path', a.path, 'added_at', a.created_at, 'occurred_at', e.occurred_at,
                                  'type', split_part(e.type_id, '.', 2), 'child', s.name, 'by_name', m.display_name) as j
          from public.attachments a
          join public.care_entries e on e.id = a.entity_id
          left join public.care_subjects s on s.id = e.subject_id
          left join public.members m on m.id = a.created_by
         where a.entity_table = 'care_entries' and a.deleted_at is null
        union all
        select a.id, coalesce(a.taken_at, a.created_at), a.created_at,
               jsonb_build_object('id', a.id, 'path', a.path, 'added_at', a.created_at, 'occurred_at', coalesce(a.taken_at, a.created_at),
                                  'type', 'photo', 'child', s.name, 'by_name', m.display_name)
          from public.attachments a
          join public.care_subjects s on s.id = a.entity_id
          left join public.members m on m.id = a.created_by
         where a.entity_table = 'care_subjects' and a.deleted_at is null
      ) p), '[]'::jsonb));
end $$;
revoke execute on function public.photos_all() from public, anon;
grant execute on function public.photos_all() to authenticated, service_role;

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
   where household_id = v_home and entity_table in ('care_entries', 'care_subjects') and deleted_at is null;
  get diagnostics v_n = row_count;
  if coalesce(p_withdraw, false) then delete from public.photo_consents where household_id = v_home; end if;
  perform private.audit_write('photos', 'delete', true, 'attachments', v_home::text,
    jsonb_build_object('all', true, 'photos_removed', v_n, 'consent', case when coalesce(p_withdraw, false) then 'withdrawn' else 'kept' end));
  return jsonb_build_object('ok', true, 'removed', v_n);
end $$;
alter function public.photos_delete_all(boolean) owner to app_rls;
revoke execute on function public.photos_delete_all(boolean) from public, anon;
