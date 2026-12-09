-- The vaccine card, part 1: the database (December 2026). No screen, route or model call uses it yet.
--
-- A parent photographs one page of a child's vaccine card; the server reads it once and keeps the
-- reading as a proposal (vaccine_card_reads). A person checks it and saves only the lines they
-- tick, as ordinary rows in the vaccine book. The photo itself is never stored.
--
--   1. vaccine_card_reads: one row per page read, bound to one child of one home. Members with
--      edit on that child's log (parents and family carers: those who can undo a dose) may read
--      their home's rows; nobody signed in writes them except through the functions below.
--   2. vaccinations.card_read_id: which reading a dose came from. No screen shows it yet.
--   3. The functions, each taking the child (or the reading, which names its child) and finding
--      the child's module, so a second child of the home works the same way:
--        vaccine_card_read_start    refuses a second read of the same child while one runs, and a
--                                   ninth started read in a day in the home (failed ones count);
--        vaccine_card_read_finish   the reader's own row only, once: the lines, or "failed";
--        vaccine_card_read_get      the reading with the child's book as it is now;
--        vaccine_card_reads_open    the child's newest reading still to check, or none;
--        vaccine_card_confirm       saves the ticked lines, all or none; never changes a date
--                                   already in the book; only the child's active schedule lines;
--        vaccine_card_read_discard  closes a reading; one that saved nothing keeps no text.
--
-- Not touched: vaccines_list, vaccine_record, vaccine_unrecord, care_due_list, the schedule, the
-- photo buckets and their policies. Written so that running it twice changes nothing the second time.
-- Signed-in members only: execute is taken from public and anon on every function here.

-- ---------------------------------------------------------------------------
-- 1. The readings
-- ---------------------------------------------------------------------------
create table if not exists public.vaccine_card_reads (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default private.home_for_new_rows() references public.household (id) on delete cascade,
  subject_id   uuid not null,
  created_by   uuid references public.members (id) on delete set null,
  created_at   timestamptz not null default now(),
  status       text not null default 'reading' check (status in ('reading', 'open', 'failed', 'closed')),
  -- The proposal: one object per card row (lib/vaccines/card-match.ts, ProposalLine). No names,
  -- file numbers or birth date are asked for.
  lines        jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 60),
  -- Per line index ("0", "1"...): saved, already, skipped or not_listed.
  outcomes     jsonb not null default '{}'::jsonb check (jsonb_typeof(outcomes) = 'object'),
  closed_at    timestamptz
);
-- The child belongs to the reading's home, whoever writes the row.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'vaccine_card_reads_subject_home_fkey') then
    alter table public.vaccine_card_reads add constraint vaccine_card_reads_subject_home_fkey
      foreign key (household_id, subject_id) references public.care_subjects (household_id, id) on delete cascade;
  end if;
end $$;
create index if not exists vaccine_card_reads_household_idx on public.vaccine_card_reads (household_id, created_at);
create index if not exists vaccine_card_reads_subject_idx on public.vaccine_card_reads (subject_id, created_at desc);
-- One read at a time per child, whatever races.
create unique index if not exists vaccine_card_reads_one_reading on public.vaccine_card_reads (subject_id) where status = 'reading';

alter table public.vaccine_card_reads enable row level security;
revoke all on public.vaccine_card_reads from public, anon, authenticated;
grant select on public.vaccine_card_reads to authenticated;
grant select, insert, update, delete on public.vaccine_card_reads to service_role, app_rls;
-- Home-scoped like every other home table: the restrictive policy, and all power within the home for app_rls.
drop policy if exists vaccine_card_reads_home on public.vaccine_card_reads;
create policy vaccine_card_reads_home on public.vaccine_card_reads as restrictive for all to authenticated, app_rls
  using (household_id = private.current_household_id()) with check (household_id = private.current_household_id());
drop policy if exists vaccine_card_reads_app on public.vaccine_card_reads;
create policy vaccine_card_reads_app on public.vaccine_card_reads for all to app_rls using (true) with check (true);
-- A member sees a reading only with edit on that child's log.
drop policy if exists vaccine_card_reads_read on public.vaccine_card_reads;
create policy vaccine_card_reads_read on public.vaccine_card_reads for select to authenticated
  using (public.has_permission(private.subject_module(subject_id), 'edit'));

-- ---------------------------------------------------------------------------
-- 2. Which reading a dose came from
-- ---------------------------------------------------------------------------
alter table public.vaccinations add column if not exists card_read_id uuid references public.vaccine_card_reads (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 3. The functions
-- ---------------------------------------------------------------------------
-- Start a read of one child's card page. Runs before the helper turn is booked, so a refusal here
-- books nothing. Every started read counts against the home's 8 a day, failed or not.
create or replace function public.vaccine_card_read_start(p_subject_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_home uuid := private.current_household_id();
  v_tz text;
  v_n integer;
  v_id uuid;
  s public.care_subjects;
begin
  if v_module is null or v_home is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'edit', 'vaccine_card_reads', p_subject_id::text) or private.read_only_preview() then
    return private.denied('Only parents and family carers can read a card into the book.');
  end if;
  select * into s from public.care_subjects where id = p_subject_id;
  if s.kind <> 'child' then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  -- One start at a time per home, so the count and the busy check below hold under a double tap.
  perform pg_advisory_xact_lock(hashtextextended('vaccine_card_reads:' || v_home::text, 0));
  -- A read left running past the route's time limit failed: it still counts, and no longer blocks.
  update public.vaccine_card_reads set status = 'failed', closed_at = now()
   where subject_id = p_subject_id and status = 'reading' and created_at < now() - interval '3 minutes';
  if exists (select 1 from public.vaccine_card_reads where subject_id = p_subject_id and status = 'reading') then
    return jsonb_build_object('ok', false, 'error', 'busy', 'message', 'This card is already being read. Wait a moment.');
  end if;
  v_tz := coalesce((select timezone from public.household where id = v_home), 'UTC');
  select count(*) into v_n from public.vaccine_card_reads
   where household_id = v_home and created_at >= ((now() at time zone v_tz)::date)::timestamp at time zone v_tz;
  if v_n >= 8 then
    return jsonb_build_object('ok', false, 'error', 'card_limit', 'message', 'This home has read 8 card pages today. It starts again at midnight.');
  end if;
  insert into public.vaccine_card_reads (household_id, subject_id, created_by, status)
  values (v_home, p_subject_id, public.current_member_id(), 'reading')
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'name', s.name, 'birth_date', s.birth_date);
end $$;
alter function public.vaccine_card_read_start(uuid) owner to app_rls;
revoke execute on function public.vaccine_card_read_start(uuid) from public, anon;
grant execute on function public.vaccine_card_read_start(uuid) to authenticated, service_role;

-- The lines a proposal may hold: an array of at most 60 flat objects with known keys, every text
-- at most 200 characters, every list at most 22 short words. Null when they are fine, else why not.
create or replace function private.vaccine_card_lines_problem(p_lines jsonb) returns text
language plpgsql immutable set search_path = public as $$
declare v_line jsonb; v_key text; v_val jsonb; v_item jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then return 'not a list'; end if;
  if jsonb_array_length(p_lines) > 60 then return 'more than 60 lines'; end if;
  if octet_length(p_lines::text) > 100000 then return 'too long'; end if;
  for v_line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v_line) <> 'object' then return 'a line is not an object'; end if;
    for v_key, v_val in select key, value from jsonb_each(v_line) loop
      if v_key not in ('as_written', 'kind', 'dose', 'date_as_written', 'given_on', 'schedule_id', 'options', 'flags',
                       'state', 'place', 'batch', 'book_date') then
        return 'unknown field ' || left(v_key, 40);
      end if;
      case jsonb_typeof(v_val)
        when 'string' then
          if char_length(v_val #>> '{}') > 200 then return v_key || ' is over 200 characters'; end if;
        when 'number', 'boolean', 'null' then null;
        when 'array' then
          if jsonb_array_length(v_val) > 22 then return v_key || ' has too many items'; end if;
          for v_item in select value from jsonb_array_elements(v_val) loop
            if jsonb_typeof(v_item) <> 'string' or char_length(v_item #>> '{}') > 40 then return v_key || ' holds something other than short words'; end if;
          end loop;
        else return v_key || ' is not plain';
      end case;
    end loop;
  end loop;
  return null;
end $$;
-- Only the functions above call it, as app_rls.
revoke execute on function private.vaccine_card_lines_problem(jsonb) from public, anon, authenticated;
grant execute on function private.vaccine_card_lines_problem(jsonb) to service_role, app_rls;

-- The read's result, by the member who started it and only while it runs: the proposal lines
-- (the reading is then open to check), or failed. Once only.
create or replace function public.vaccine_card_read_finish(p_id uuid, p_lines jsonb, p_failed boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.vaccine_card_reads; v_module text; v_problem text;
begin
  select * into r from public.vaccine_card_reads where id = p_id for update;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_module := private.subject_module(r.subject_id);
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if r.created_by is distinct from public.current_member_id() or not public.has_permission(v_module, 'edit') or private.read_only_preview() then
    perform private.audit_write(v_module, 'edit', false, 'vaccine_card_reads', p_id::text);
    return private.denied('Only the person who started this reading can finish it.');
  end if;
  if r.status <> 'reading' then
    return jsonb_build_object('ok', false, 'error', 'not_reading', 'message', 'This reading is already finished.');
  end if;
  if coalesce(p_failed, false) then
    update public.vaccine_card_reads set status = 'failed', closed_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'id', p_id, 'status', 'failed');
  end if;
  v_problem := private.vaccine_card_lines_problem(p_lines);
  if v_problem is not null then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'The reading could not be kept: ' || v_problem || '.');
  end if;
  if jsonb_array_length(p_lines) = 0 then
    update public.vaccine_card_reads set status = 'failed', closed_at = now() where id = p_id;
    return jsonb_build_object('ok', true, 'id', p_id, 'status', 'failed');
  end if;
  update public.vaccine_card_reads set lines = p_lines, status = 'open' where id = p_id;
  return jsonb_build_object('ok', true, 'id', p_id, 'status', 'open', 'lines', jsonb_array_length(p_lines));
end $$;
alter function public.vaccine_card_read_finish(uuid, jsonb, boolean) owner to app_rls;
revoke execute on function public.vaccine_card_read_finish(uuid, jsonb, boolean) from public, anon;
grant execute on function public.vaccine_card_read_finish(uuid, jsonb, boolean) to authenticated, service_role;

-- One reading, with the child's book as it is now, so the check is rebuilt against today's book.
create or replace function public.vaccine_card_read_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.vaccine_card_reads; v_module text; s public.care_subjects;
begin
  select * into r from public.vaccine_card_reads where id = p_id;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_module := private.subject_module(r.subject_id);
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.has_permission(v_module, 'edit') then
    perform private.audit_write(v_module, 'edit', false, 'vaccine_card_reads', p_id::text);
    return private.denied('Only parents and family carers can check a card.');
  end if;
  select * into s from public.care_subjects where id = r.subject_id;
  return jsonb_build_object('ok', true,
    'read', jsonb_build_object('id', r.id, 'subject_id', r.subject_id, 'status', r.status, 'lines', r.lines, 'outcomes', r.outcomes,
                               'created_at', r.created_at, 'closed_at', r.closed_at,
                               'by_name', (select display_name from public.members where id = r.created_by)),
    'child', jsonb_build_object('id', s.id, 'name', s.name, 'birth_date', s.birth_date),
    'book', coalesce((public.vaccines_list(r.subject_id))->'items', '[]'::jsonb));
end $$;
alter function public.vaccine_card_read_get(uuid) owner to app_rls;
revoke execute on function public.vaccine_card_read_get(uuid) from public, anon;
grant execute on function public.vaccine_card_read_get(uuid) to authenticated, service_role;

-- The child's newest reading still to check, or null: the book's header shows "Finish checking the card".
create or replace function public.vaccine_card_reads_open(p_subject_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_module text := private.subject_module(p_subject_id);
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.has_permission(v_module, 'edit') then
    perform private.audit_write(v_module, 'edit', false, 'vaccine_card_reads', p_subject_id::text);
    return private.denied('Only parents and family carers can check a card.');
  end if;
  return jsonb_build_object('ok', true, 'id', (
    select id from public.vaccine_card_reads where subject_id = p_subject_id and status = 'open'
     order by created_at desc, id limit 1));
end $$;
alter function public.vaccine_card_reads_open(uuid) owner to app_rls;
revoke execute on function public.vaccine_card_reads_open(uuid) from public, anon;
grant execute on function public.vaccine_card_reads_open(uuid) to authenticated, service_role;

-- Save the lines a person ticked, all or none. Each p_lines item is either
--   {idx, schedule_id, given_on, place, batch}   a dose to save, or
--   {idx, outcome: "skipped" | "not_listed"}      a line decided without saving anything.
-- The child is the reading's, never a parameter. A dose already in the book on the same date is
-- counted "already" and left as it is; on another date the whole call is refused. The reading
-- closes when every line is decided.
create or replace function public.vaccine_card_confirm(p_id uuid, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.vaccine_card_reads;
  s public.care_subjects;
  v_module text;
  v_line jsonb;
  v_idx integer;
  v_sched text;
  v_date date;
  v_given date;
  v_name text;
  v_outcomes jsonb;
  v_seen_idx integer[] := '{}';
  v_seen_sched text[] := '{}';
  v_saved integer := 0;
  v_already integer := 0;
  v_marked integer := 0;
  v_closed boolean;
begin
  select * into r from public.vaccine_card_reads where id = p_id for update;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_module := private.subject_module(r.subject_id);
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'edit', 'vaccine_card_reads', p_id::text) or private.read_only_preview() then
    return private.denied('Only parents and family carers can save doses from a card.');
  end if;
  if r.status <> 'open' then
    return jsonb_build_object('ok', false, 'error', 'not_open', 'message', 'This reading is not open to save from.');
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 60 then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Tick at least one line.');
  end if;
  select * into s from public.care_subjects where id = r.subject_id;
  v_outcomes := r.outcomes;

  -- Every line is checked before anything is written.
  for v_line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v_line) <> 'object' or coalesce(v_line->>'idx', '') !~ '^[0-9]{1,2}$' then
      return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'A line is not one of this reading''s.');
    end if;
    v_idx := (v_line->>'idx')::integer;
    if v_idx >= jsonb_array_length(r.lines) then
      return jsonb_build_object('ok', false, 'error', 'bad_line', 'message', 'A line is not one of this reading''s.');
    end if;
    if v_idx = any (v_seen_idx) then
      return jsonb_build_object('ok', false, 'error', 'duplicate', 'message', 'A line was sent twice.');
    end if;
    if v_outcomes ? v_idx::text then
      return jsonb_build_object('ok', false, 'error', 'bad_line', 'message', 'A line was already done.');
    end if;
    v_seen_idx := v_seen_idx || v_idx;
    if v_line ? 'outcome' then
      if v_line ? 'schedule_id' or coalesce(v_line->>'outcome', '') not in ('skipped', 'not_listed') then
        return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'A line is neither a dose nor skipped.');
      end if;
      continue;
    end if;
    v_sched := v_line->>'schedule_id';
    select vaccine || ', dose ' || dose into v_name from public.vaccine_schedule
     where id = v_sched and is_active and kind = coalesce(s.kind, 'child');
    if v_name is null then
      return jsonb_build_object('ok', false, 'error', 'bad_schedule', 'message', 'That vaccine is not on the schedule.');
    end if;
    if v_sched = any (v_seen_sched) then
      return jsonb_build_object('ok', false, 'error', 'duplicate', 'message', 'Two lines are for ' || v_name || '. Keep one.');
    end if;
    v_seen_sched := v_seen_sched || v_sched;
    begin
      v_date := case when coalesce(v_line->>'given_on', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (v_line->>'given_on')::date end;
    exception when others then
      v_date := null;
    end;
    -- The same sentences as vaccine_record.
    if v_date is null or v_date > current_date + 1 then
      return jsonb_build_object('ok', false, 'error', 'bad_date', 'message', 'The date must be today or earlier.', 'schedule_id', v_sched);
    end if;
    if s.birth_date is not null and v_date < s.birth_date then
      return jsonb_build_object('ok', false, 'error', 'bad_date', 'message', 'That is before ' || s.name || ' was born.', 'schedule_id', v_sched);
    end if;
    if char_length(coalesce(v_line->>'place', '')) > 200 or char_length(coalesce(v_line->>'batch', '')) > 200 then
      return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'The place or batch is too long.', 'schedule_id', v_sched);
    end if;
    select given_on into v_given from public.vaccinations where subject_id = r.subject_id and schedule_id = v_sched and deleted_at is null;
    if v_given is not null and v_given <> v_date then
      return jsonb_build_object('ok', false, 'error', 'conflict', 'schedule_id', v_sched, 'book_date', v_given,
        'message', v_name || ' is in the book on ' || to_char(v_given, 'FMDD Mon YYYY') || '. To use the card''s date, undo it in the book first.');
    end if;
  end loop;

  -- Then written, in one block: a dose saved by someone else a moment ago undoes the lot.
  begin
    for v_line in select value from jsonb_array_elements(p_lines) loop
      v_idx := (v_line->>'idx')::integer;
      if v_line ? 'outcome' then
        v_outcomes := v_outcomes || jsonb_build_object(v_idx::text, v_line->>'outcome');
        v_marked := v_marked + 1;
        continue;
      end if;
      v_sched := v_line->>'schedule_id';
      v_date := (v_line->>'given_on')::date;
      -- Read again here: a dose saved through vaccine_record since the check above is seen now. On
      -- another date it undoes the lot (the handler below), never counts as already there.
      v_given := null;
      select given_on into v_given from public.vaccinations where subject_id = r.subject_id and schedule_id = v_sched and deleted_at is null;
      if v_given is not null and v_given <> v_date then
        raise exception 'card_conflict' using errcode = 'unique_violation';
      elsif v_given is not null then
        v_outcomes := v_outcomes || jsonb_build_object(v_idx::text, 'already');
        v_already := v_already + 1;
      else
        insert into public.vaccinations (subject_id, schedule_id, given_on, place, batch, recorded_by, card_read_id)
        values (r.subject_id, v_sched, v_date, nullif(btrim(v_line->>'place'), ''), nullif(btrim(v_line->>'batch'), ''),
                public.current_member_id(), r.id);
        v_outcomes := v_outcomes || jsonb_build_object(v_idx::text, 'saved');
        v_saved := v_saved + 1;
      end if;
    end loop;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'message', 'A dose was saved in the book a moment ago. Open the book and check, then try again.');
  end;
  v_closed := (select count(*) from jsonb_object_keys(v_outcomes)) >= jsonb_array_length(r.lines);
  update public.vaccine_card_reads
     set outcomes = v_outcomes,
         status = case when v_closed then 'closed' else status end,
         closed_at = case when v_closed then now() else closed_at end
   where id = r.id;
  return jsonb_build_object('ok', true, 'saved', v_saved, 'already', v_already, 'marked', v_marked, 'closed', v_closed);
end $$;
alter function public.vaccine_card_confirm(uuid, jsonb) owner to app_rls;
revoke execute on function public.vaccine_card_confirm(uuid, jsonb) from public, anon;
grant execute on function public.vaccine_card_confirm(uuid, jsonb) to authenticated, service_role;

-- Close a reading ("Wrong child", or done with it). It stays as a row, so it still counts against
-- the day's 8. One that saved nothing keeps no text; one that saved doses keeps its lines, which
-- those doses point at, and the lines that were not in the book's list.
create or replace function public.vaccine_card_read_discard(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.vaccine_card_reads; v_module text; v_saved boolean;
begin
  select * into r from public.vaccine_card_reads where id = p_id for update;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  v_module := private.subject_module(r.subject_id);
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'edit', 'vaccine_card_reads', p_id::text) or private.read_only_preview() then
    return private.denied('Only parents and family carers can put a card reading away.');
  end if;
  v_saved := exists (select 1 from jsonb_each_text(r.outcomes) where value = 'saved');
  update public.vaccine_card_reads
     set status = 'closed', closed_at = coalesce(closed_at, now()),
         lines = case when v_saved then lines else '[]'::jsonb end,
         outcomes = case when v_saved then outcomes else '{}'::jsonb end
   where id = p_id;
  return jsonb_build_object('ok', true, 'kept', v_saved);
end $$;
alter function public.vaccine_card_read_discard(uuid) owner to app_rls;
revoke execute on function public.vaccine_card_read_discard(uuid) from public, anon;
grant execute on function public.vaccine_card_read_discard(uuid) to authenticated, service_role;
