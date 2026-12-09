-- A home may have more than one child: twins, or a baby and an older sibling (December 2026).
-- This migration makes the database ready for the second child. No screen calls any of it yet,
-- and a home with one child gets the same answer from every function it calls today.
--
--   1. One order for "the first child": sort, then the day the row was made, then its id.
--      private.default_subject and private.subject_names (what me() lists) both use it. They
--      disagreed before: default_subject went by sort and created_at, subject_names by sort and
--      name, so with two children at one sort Home could answer for one and me() name the other.
--   2. Children are added, put away and brought back by a parent, through functions:
--      subject_add, subject_archive, subject_restore, subjects_archived. At most 4 at a time,
--      no two with one name. A put-away child keeps the whole log and its place in the order,
--      and no entry is written for it, not even in the instant it is put away (child_active).
--   3. children_now: one row per child (last feed, asleep since, who has the child), read only.
--   4. care_entry_move: an entry logged for the wrong child goes to the right one, with a row
--      in the audit log naming both. By whoever may edit the log, or by whoever logged it (and
--      may add) in its first 10 minutes. Never a medicine dose: it is tied to that child's
--      medicine. The carer on record is worked out again for the child it lands on.
--   5. The table paths around those functions are closed for signed-in users, parents too: a
--      child row is not added or removed by table, its id, home, order, active mark and first
--      day are not changed, and no row with a subject_id is moved to another child. (An admin
--      could delete a child and the whole log with one call, or change sort and so make the
--      other twin the one every call without an id answers for; a carer could move an entry
--      to the other twin with no trace.)
--   6. Two active children of a home cannot share a name (an index, so two renames cannot race).
--   7. milk_add refuses only when no child of the home stores milk. It read the first child's
--      day alone, which would lock a baby's bottles behind an older sibling's "no milk stored".
--
-- Not touched: me, household_create, audit_write, household_delete, home_summary,
-- subject_day_save, subject_profile_save, the briefs, the effort and achievement functions.
-- Written so that running it twice changes nothing the second time.
-- Signed-in members only: execute is taken from public and anon on every function made here,
-- and on private.subject_names, which public could run before.

-- ---------------------------------------------------------------------------
-- 1. One order
-- ---------------------------------------------------------------------------
-- As in migration 3900, with the id as the last word.
create or replace function private.default_subject(p_kind text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.care_subjects
   where kind = p_kind and is_active and household_id = private.current_household_id()
   order by sort, created_at, id limit 1
$$;

-- As in migration 6800, word for word, but for the order: it was "s.sort, s.name".
create or replace function private.subject_names() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'module_id', s.module_id, 'kind', s.kind, 'name', s.name,
           'birth_date', s.birth_date, 'names', coalesce(s.profile->'names', '{}'::jsonb),
           'sex', s.profile->>'sex',
           'night_from', coalesce(nullif(s.settings->>'night_from', ''), '19:00'),
           'night_to', coalesce(nullif(s.settings->>'night_to', ''), '07:00'),
           -- the name and the night hours are every member's; the day is the log's business
           'day', case when public.has_permission(s.module_id, 'view') then private.subject_day(s.settings, s.birth_date) end) order by s.sort, s.created_at, s.id), '[]'::jsonb)
    from public.care_subjects s
   where s.is_active and s.household_id = private.current_household_id()
$$;
alter function private.default_subject(text) owner to app_rls;
alter function private.subject_names() owner to app_rls;
-- me() runs as the caller and lists the children through subject_names, so the signed-in role
-- keeps it; public (and so anon) had it since migration 3500 and loses it here.
revoke execute on function private.subject_names() from public, anon;
grant execute on function private.subject_names() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. No two active children of a home with one name
-- ---------------------------------------------------------------------------
-- Before the functions, which lean on it. It binds every role, the server's key too.
create unique index if not exists care_subjects_name_one
  on public.care_subjects (household_id, lower(btrim(name))) where is_active;

-- ---------------------------------------------------------------------------
-- 2. Adding a child, putting one away, bringing one back
-- ---------------------------------------------------------------------------
-- A timer of the child's that is running: no end yet, and a kind that is timed (a bottle with
-- no end time is a plain entry, a breastfeed is a timer: the type's end_if rule, as home_summary
-- reads it). One left on past its limit counts too, until someone ends it.
create or replace function private.child_timer_open(p_subject uuid, p_type text default null) returns boolean
language sql stable security invoker set search_path = public as $$
  select exists (
    select 1 from public.care_entries e
      join public.care_entry_types t on t.id = e.type_id
     where e.subject_id = p_subject and e.deleted_at is null and e.ended_at is null and t.has_end
       and (p_type is null or e.type_id = p_type)
       and (t.settings->'end_if' is null
            or not exists (select 1 from jsonb_each_text(t.settings->'end_if') k where e.payload->>k.key is distinct from k.value)))
$$;
revoke execute on function private.child_timer_open(uuid, text) from public, anon;
grant execute on function private.child_timer_open(uuid, text) to authenticated, service_role, app_rls;

--   errors: not_allowed | bad_input | too_many | same_name
create or replace function public.subject_add(p_name text, p_birth_date date, p_sex text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_home  uuid := private.current_household_id();
  v_name  text := btrim(coalesce(p_name, ''));
  v_sex   text := nullif(btrim(coalesce(p_sex, '')), '');
  v_tz    text;
  v_first public.care_subjects;
  v_facts jsonb;
  v_sort  integer;
  v_id    uuid;
  v_max constant integer := 4;
begin
  if v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not private.is_admin() then
    perform private.audit_write('lana', 'add', false, 'care_subjects', null, jsonb_build_object('child_add', true));
    return private.denied('Ask ' || private.admin_names() || ' to add a child.');
  end if;
  if v_name = '' then return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'What is the child called?'); end if;
  if char_length(v_name) > 80 then return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That name is too long: 80 letters at most.'); end if;
  select coalesce(h.timezone, 'UTC') into v_tz from public.household h where h.id = v_home;
  if p_birth_date is null or not isfinite(p_birth_date) then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'When was ' || v_name || ' born?');
  end if;
  if p_birth_date > (now() at time zone v_tz)::date then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'The birth date cannot be in the future.');
  end if;
  if v_sex is not null and v_sex not in ('Girl', 'Boy') then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Girl or Boy, or leave it out.');
  end if;
  -- One lock per home for adding, putting away and bringing back: the count and the names are read under it.
  perform pg_advisory_xact_lock(hashtext('children:' || v_home::text));
  if (select count(*) from public.care_subjects where household_id = v_home and kind = 'child' and is_active) >= v_max then
    return jsonb_build_object('ok', false, 'error', 'too_many', 'message', 'A home can have up to 4 children.');
  end if;
  if exists (select 1 from public.care_subjects where household_id = v_home and is_active and lower(btrim(name)) = lower(v_name)) then
    return jsonb_build_object('ok', false, 'error', 'same_name',
      'message', 'There is already a child called ' || v_name || ' here. Give this one another name, so nobody logs for the wrong child.');
  end if;
  -- After every child the home has had, put-away ones included: today's first child stays first.
  select coalesce(max(sort), 0) + 10 into v_sort from public.care_subjects where household_id = v_home and kind = 'child';
  -- What is true of the home, not of one child, is copied once from the first child's card: the
  -- emergency number, the parents' phones, the hospital and the doctor. The blood group, the
  -- allergies, the file number, the insurance and the medical notes are each child's own.
  select * into v_first from public.care_subjects
   where household_id = v_home and kind = 'child' and is_active order by sort, created_at, id limit 1;
  select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) into v_facts
    from jsonb_each(case when jsonb_typeof(v_first.profile) = 'object' then v_first.profile else '{}'::jsonb end) k
   where k.key in ('emergency_ambulance', 'emergency_mama_phone', 'emergency_papa_phone', 'emergency_hospital', 'emergency_hospital_map')
      or k.key like 'doctor\_%';
  if not (v_facts ? 'emergency_ambulance') then
    v_facts := v_facts || jsonb_strip_nulls(jsonb_build_object('emergency_ambulance', private.ambulance_for_timezone(v_tz)));
  end if;
  -- A rename is not under the lock: one that lands between the check above and this insert is
  -- refused by the index, and said the same way.
  begin
    insert into public.care_subjects (household_id, module_id, kind, name, birth_date, profile, sort)
    values (v_home, 'lana', 'child', v_name, p_birth_date,
            v_facts || jsonb_strip_nulls(jsonb_build_object('sex', v_sex)) || jsonb_build_object('names', '{}'::jsonb), v_sort)
    returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'same_name',
      'message', 'There is already a child called ' || v_name || ' here. Give this one another name, so nobody logs for the wrong child.');
  end;
  perform private.audit_write('lana', 'add', true, 'care_subjects', v_id::text, jsonb_build_object('child_add', true, 'name', v_name));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.subject_add(text, date, text) owner to app_rls;
revoke execute on function public.subject_add(text, date, text) from public, anon;
grant execute on function public.subject_add(text, date, text) to authenticated;

--   errors: not_allowed | not_found | bad_name | last_child | timer_running
create or replace function public.subject_archive(p_subject_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_home uuid := private.current_household_id();
  v_row  public.care_subjects;
begin
  if v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not private.is_admin() then
    perform private.audit_write('lana', 'edit', false, 'care_subjects', p_subject_id::text, jsonb_build_object('child_put_away', true));
    return private.denied('Ask ' || private.admin_names() || ' to do that.');
  end if;
  -- One lock per home for adding, putting away and bringing back: the count and the names are read under it.
  perform pg_advisory_xact_lock(hashtext('children:' || v_home::text));
  select * into v_row from public.care_subjects
   where id = p_subject_id and household_id = v_home and kind = 'child' and is_active for no key update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such child in this home.'); end if;
  if lower(btrim(coalesce(p_name, ''))) <> lower(btrim(v_row.name)) then
    return jsonb_build_object('ok', false, 'error', 'bad_name', 'message', 'Type the child''s name exactly as it is.');
  end if;
  if (select count(*) from public.care_subjects where household_id = v_home and kind = 'child' and is_active) <= 1 then
    return jsonb_build_object('ok', false, 'error', 'last_child', 'message', 'A home keeps at least one child.');
  end if;
  if private.child_timer_open(v_row.id) then
    return jsonb_build_object('ok', false, 'error', 'timer_running', 'message', v_row.name || ' has a timer running. End it first.');
  end if;
  update public.care_subjects set is_active = false, updated_at = now() where id = v_row.id;
  perform private.audit_write('lana', 'edit', true, 'care_subjects', v_row.id::text, jsonb_build_object('child_put_away', true, 'name', v_row.name));
  return jsonb_build_object('ok', true, 'id', v_row.id, 'name', v_row.name);
end $$;
alter function public.subject_archive(uuid, text) owner to app_rls;
revoke execute on function public.subject_archive(uuid, text) from public, anon;
grant execute on function public.subject_archive(uuid, text) to authenticated;

--   errors: not_allowed | not_found | too_many | same_name
create or replace function public.subject_restore(p_subject_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_home uuid := private.current_household_id();
  v_row  public.care_subjects;
  v_same text;
  v_max constant integer := 4;
begin
  if v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not private.is_admin() then
    perform private.audit_write('lana', 'edit', false, 'care_subjects', p_subject_id::text, jsonb_build_object('child_brought_back', true));
    return private.denied('Ask ' || private.admin_names() || ' to do that.');
  end if;
  -- One lock per home for adding, putting away and bringing back: the count and the names are read under it.
  perform pg_advisory_xact_lock(hashtext('children:' || v_home::text));
  select * into v_row from public.care_subjects
   where id = p_subject_id and household_id = v_home and kind = 'child' and not is_active for no key update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such child in this home.'); end if;
  if (select count(*) from public.care_subjects where household_id = v_home and kind = 'child' and is_active) >= v_max then
    return jsonb_build_object('ok', false, 'error', 'too_many', 'message', 'A home can have up to 4 children.');
  end if;
  -- A put-away child cannot be renamed (the save takes active children only), so the message
  -- names the active child to rename.
  select btrim(name) into v_same from public.care_subjects
   where household_id = v_home and is_active and lower(btrim(name)) = lower(btrim(v_row.name)) limit 1;
  if v_same is not null then
    return jsonb_build_object('ok', false, 'error', 'same_name',
      'message', 'Rename the other child called ' || v_same || ' first, then bring ' || btrim(v_row.name) || ' back.');
  end if;
  -- The day the row was made and its place in the order stay as they were.
  -- A rename (subject_profile_save takes no lock here) can take the name in the same instant.
  begin
    update public.care_subjects set is_active = true, updated_at = now() where id = v_row.id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'same_name',
      'message', 'Another child here was just given the name ' || btrim(v_row.name) || '. Rename that child first, then bring ' || btrim(v_row.name) || ' back.');
  end;
  perform private.audit_write('lana', 'edit', true, 'care_subjects', v_row.id::text, jsonb_build_object('child_brought_back', true, 'name', v_row.name));
  return jsonb_build_object('ok', true, 'id', v_row.id, 'name', v_row.name);
end $$;
alter function public.subject_restore(uuid) owner to app_rls;
revoke execute on function public.subject_restore(uuid) from public, anon;
grant execute on function public.subject_restore(uuid) to authenticated;

-- The put-away children of the home, for its parents. Read only.
create or replace function public.subjects_archived() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_home uuid := private.current_household_id();
begin
  if v_home is null or not private.is_admin() then return private.denied(); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'birth_date', s.birth_date) order by s.sort, s.created_at, s.id)
      from public.care_subjects s
     where s.household_id = v_home and s.kind = 'child' and not s.is_active), '[]'::jsonb));
end $$;
alter function public.subjects_archived() owner to app_rls;
revoke execute on function public.subjects_archived() from public, anon;
grant execute on function public.subjects_archived() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Every child at a glance
-- ---------------------------------------------------------------------------
-- For whoever may view the log: one row per active child, in the one order. Stable: it closes
-- no timer and writes no row (not an audit row either). A sleep left on past its limit is not
-- "asleep", as on Home (migration 5500); who has the child is read as home_summary reads it.
create or replace function public.children_now() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_home uuid := private.current_household_id();
begin
  if v_home is null or not public.has_permission('lana', 'view') then
    return private.denied('You are not allowed to see this log.');
  end if;
  return jsonb_build_object('ok', true, 'children', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'name', s.name,
             'last_feed_at', (select max(e.occurred_at) from public.care_entries e
                               where e.subject_id = s.id and e.type_id = s.module_id || '.feed' and e.deleted_at is null and e.occurred_at <= now()),
             'asleep_since', (select max(e.occurred_at) from public.care_entries e
                               where e.subject_id = s.id and e.type_id = s.module_id || '.sleep' and e.deleted_at is null and e.ended_at is null
                                 and e.occurred_at <= now() and e.occurred_at > now() - private.timer_limit('sleep')),
             'custody', (select jsonb_build_object('member_id', c.member_id, 'name', m.display_name, 'since', c.since)
                           from public.care_custody c left join public.members m on m.id = c.member_id
                          where c.subject_id = s.id order by c.since desc limit 1)
           ) order by s.sort, s.created_at, s.id)
      from public.care_subjects s
     where s.household_id = v_home and s.kind = 'child' and s.is_active and public.has_permission(s.module_id, 'view')), '[]'::jsonb));
end $$;
alter function public.children_now() owner to app_rls;
revoke execute on function public.children_now() from public, anon;
grant execute on function public.children_now() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Logged for the wrong child
-- ---------------------------------------------------------------------------
--   errors: not_allowed | not_found | changed | medicine_dose | timer_running
create or replace function public.care_entry_move(p_entry_id uuid, p_subject_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_home   uuid := private.current_household_id();
  v_me     uuid := public.current_member_id();
  e        public.care_entries;
  v_to     public.care_subjects;
  v_from   text;
  v_holder uuid;
  v_timer  boolean;
  v_key    text;
  v_pre    public.care_entries;
begin
  if v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  -- care_entry_log's timer lock for both children (the one the entry leaves and the one it lands
  -- on), taken before the entry's row and in one order, as care_entry_log takes it before closing
  -- an overdue timer's row: no deadlock with a start in the same instant, nor with a move the
  -- other way round. A start for the child it leaves waits, then finds no timer and starts its own.
  select * into v_pre from public.care_entries where id = p_entry_id and household_id = v_home and deleted_at is null;
  if found then
    foreach v_key in array (select array_agg(k order by k) from unnest(array[v_pre.subject_id::text, p_subject_id::text]) k) loop
      perform pg_advisory_xact_lock(hashtext(v_key || ':' || v_pre.type_id));
    end loop;
  end if;
  select * into e from public.care_entries where id = p_entry_id and household_id = v_home and deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if e.subject_id is distinct from v_pre.subject_id then
    return jsonb_build_object('ok', false, 'error', 'changed', 'message', 'This entry was just changed. Look again and try once more.');
  end if;
  -- Whoever may change the log (care_entry_update's own test). And whoever logged the entry and
  -- may add to the log, for its first 10 minutes: a sitter can log but not edit, and a tap on
  -- the wrong twin is hers to put right while she still knows which one it was.
  if not public.has_permission(e.module_id, 'edit')
     and not (e.logged_by = v_me and e.created_at > now() - interval '10 minutes' and public.has_permission(e.module_id, 'add')) then
    perform private.audit_write(e.module_id, 'edit', false, 'care_entries', p_entry_id::text, jsonb_build_object('move_to', p_subject_id));
    return private.denied(case when public.has_permission(e.module_id, 'add')
      then 'You can move an entry you logged yourself, for 10 minutes. Ask ' || private.admin_names() || ' to move this one.'
      else 'You are not allowed to change this entry.' end);
  end if;
  select * into v_to from public.care_subjects
   where id = p_subject_id and household_id = v_home and kind = 'child' and is_active and module_id = e.module_id
     for share;
  -- "for share" waits for a put-away in flight (it holds "for no key update" on the row) and
  -- makes one wait for this: no entry lands on a child as he is put away.
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such child in this home.'); end if;
  if e.subject_id = v_to.id then return jsonb_build_object('ok', true, 'id', e.id, 'unchanged', true); end if;
  -- A dose carries the id of that child's medicine, and the gap to the next dose is counted by
  -- it: moved, it would free one child's next dose and guard the other's by a name at best.
  if e.type_id = e.module_id || '.medication' then
    return jsonb_build_object('ok', false, 'error', 'medicine_dose',
      'message', 'A medicine dose cannot be moved. Delete it and give it again for ' || v_to.name || '.');
  end if;
  -- A timer still running lands only where none of its kind runs. The lock is care_entry_log's,
  -- so a timer started for that child in the same instant is seen.
  v_timer := e.ended_at is null and exists (
    select 1 from public.care_entry_types t where t.id = e.type_id and t.has_end
       and (t.settings->'end_if' is null
            or not exists (select 1 from jsonb_each_text(t.settings->'end_if') k where e.payload->>k.key is distinct from k.value)));
  if v_timer then
    -- Both timer locks are held already (above).
    if private.child_timer_open(v_to.id, e.type_id) then
      return jsonb_build_object('ok', false, 'error', 'timer_running',
        'message', v_to.name || ' already has this timer running. End one of the two first.');
    end if;
  end if;
  select name into v_from from public.care_subjects where id = e.subject_id;
  -- The carer on record, by care_entry_log's rule, for the child it lands on: whoever had that
  -- child when the entry was logged (custody counts for 12 hours), else whoever logged it.
  select c.member_id into v_holder from public.care_custody c
   where c.subject_id = v_to.id and c.since <= e.created_at and c.since > e.created_at - interval '12 hours'
   order by c.since desc limit 1;
  update public.care_entries set subject_id = v_to.id, attributed_to = coalesce(v_holder, logged_by) where id = e.id;
  perform private.audit_write(e.module_id, 'edit', true, 'care_entries', e.id::text,
    jsonb_build_object('moved', true, 'from', v_from, 'to', v_to.name, 'from_id', e.subject_id, 'to_id', v_to.id, 'type', e.type_id));
  return jsonb_build_object('ok', true, 'id', e.id, 'from', v_from, 'to', v_to.name);
end $$;
alter function public.care_entry_move(uuid, uuid) owner to app_rls;
revoke execute on function public.care_entry_move(uuid, uuid) from public, anon;
grant execute on function public.care_entry_move(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The table paths
-- ---------------------------------------------------------------------------
-- The guard on the child's row, as in migration 6600, with two rules that hold parents too.
-- Database roles (a migration, the server's own key, a definer function) are not held.
create or replace function private.care_subjects_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    -- For everyone who signs in: a child is added, put away and brought back by the functions
    -- above, never by a row written or removed (removing it takes the whole log with it).
    if tg_op <> 'UPDATE' then
      raise exception 'A child is added or put away in the app, by a parent.' using errcode = '42501';
    end if;
    -- And what says which child comes first, and whose it is, is not rewritten by anyone.
    if new.id is distinct from old.id
       or new.is_active is distinct from old.is_active
       or new.sort is distinct from old.sort
       or new.household_id is distinct from old.household_id
       or new.module_id is distinct from old.module_id
       or new.kind is distinct from old.kind
       or new.created_at is distinct from old.created_at then
      raise exception 'This part of the child''s record is not changed by hand.' using errcode = '42501';
    end if;
    if not private.is_admin() then
      if new.name is distinct from old.name
         or new.birth_date is distinct from old.birth_date
         or (new.profile->'sex') is distinct from (old.profile->'sex')
         or (new.profile->'names') is distinct from (old.profile->'names') then
        raise exception 'Only an admin can change the name, the birth date or girl or boy.' using errcode = '42501';
      end if;
      -- Every other column, compared whole. A stored generated column added to this table later
      -- must join the list below: a before trigger sees it as null in the new row.
      if jsonb_typeof(new.profile) is distinct from 'object'
         or (to_jsonb(new) - array['name', 'birth_date', 'profile', 'updated_at'])
         is distinct from (to_jsonb(old) - array['name', 'birth_date', 'profile', 'updated_at']) then
        raise exception 'Only an admin can change this part of the child''s record.' using errcode = '42501';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke execute on function private.care_subjects_guard() from public, anon;

-- A row that belongs to a child stays with that child, for everyone who signs in. Old against
-- new, so every other update passes. care_entry_move is the one way round it, and it is a
-- definer function: it says who, and leaves a row in the audit log.
create or replace function private.keep_child() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and new.subject_id is distinct from old.subject_id then
    raise exception 'A row stays with its child.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function private.keep_child() from public, anon;

-- An entry is written only for a child who is not put away, read under "for share": a put-away
-- in flight ("for no key update" on the row) makes the write wait and then refuses it, and a
-- write in flight makes the put-away wait, which then sees its timer. care_entry_log and
-- care_entry_move already answer not_found for a put-away child; this closes the instant
-- between their check and their write. Only for a write within the caller's own home (the
-- server's key and the scheduled jobs act in no home, and the restrictive home policy hides
-- every child from app_rls there). With one child, who is never put away, nothing changes but
-- that a log waits for a save of the child's row in flight.
create or replace function private.child_active() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.subject_id is not null and new.household_id = private.current_household_id() then
    perform 1 from public.care_subjects where id = new.subject_id and is_active for share;
    if not found then
      raise exception 'That child is put away.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
alter function private.child_active() owner to app_rls;
revoke execute on function private.child_active() from public, anon;
drop trigger if exists child_active on public.care_entries;
create trigger child_active before insert or update of subject_id on public.care_entries
  for each row execute function private.child_active();

-- On the log, the vaccine book and the medicines whatever their grants say, and on every other
-- table with a subject_id that the signed-in role may update (care_custody today; on a project
-- whose default grants are wider, the rest too).
do $$
declare t record;
begin
  for t in
    select c.oid::regclass as tbl, c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'subject_id' and not a.attisdropped
     where n.nspname = 'public' and c.relkind = 'r'
       and (c.relname in ('care_entries', 'vaccinations', 'medicines') or has_table_privilege('authenticated', c.oid, 'update'))
  loop
    execute format('drop trigger if exists keep_child on %s', t.tbl);
    execute format('create trigger keep_child before update on %s for each row execute function private.keep_child()', t.tbl);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 7. The stash's one door, in a home with more than one child
-- ---------------------------------------------------------------------------
-- As in migration 6800, but the day read is every child's: a bottle is refused only when the
-- home has a child and no child's day stores milk. With one child that is the answer as before,
-- in the same words (with several, the first child's name is the one said). The lock is the
-- same, on each child's row: a day being saved waits for this, and this for it.
create or replace function public.milk_add(p_amount_ml integer, p_location text default 'fridge', p_pumped_at timestamptz default now(), p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id    uuid;
  v_child public.care_subjects;
  v_first public.care_subjects;
  v_some  boolean := false;
  v_whose text;
begin
  if not private.authz('lana', 'add', 'milk_bottles') then return private.denied(); end if;
  if p_location not in ('fridge', 'freezer') then return jsonb_build_object('ok', false, 'error', 'bad_location'); end if;
  -- Read under a lock that waits for a save of the day in flight, and makes one wait for this:
  -- subject_day_save holds "for no key update" on the child's row from before it looks at the
  -- stash, and "for share" is the lock that conflicts with it. So of a bottle put away and "no
  -- stored milk" saved in the same instant, the second always sees the first and one of them is
  -- refused. Logging for the child does not wait on it: the log's own "for share" (child_active
  -- above) and its foreign key's "for key share" go along with this one.
  perform 1 from public.care_subjects
    where kind = 'child' and is_active and household_id = private.current_household_id()
    order by sort, created_at, id
      for share;
  for v_child in
    select * from public.care_subjects
     where kind = 'child' and is_active and household_id = private.current_household_id()
     order by sort, created_at, id
  loop
    if v_first.id is null then v_first := v_child; end if;
    if (private.subject_day(v_child.settings, v_child.birth_date)->'stores_milk') is distinct from 'false'::jsonb then v_some := true; end if;
  end loop;
  if v_first.id is not null and not v_some then
    v_whose := v_first.name || case when v_first.name ~* 's$' then '''' else '''s' end;
    return jsonb_build_object('ok', false, 'error', 'no_stored_milk',
      'message', v_whose || ' day says no milk is stored. A parent turns it on in ' || v_whose || ' day.');
  end if;
  insert into public.milk_bottles (amount_ml, pumped_at, location, note, created_by)
  values (p_amount_ml, coalesce(p_pumped_at, now()), p_location, nullif(btrim(p_note), ''), public.current_member_id())
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.milk_add(integer, text, timestamptz, text) owner to app_rls;
revoke execute on function public.milk_add(integer, text, timestamptz, text) from public, anon;
grant execute on function public.milk_add(integer, text, timestamptz, text) to authenticated, service_role;
