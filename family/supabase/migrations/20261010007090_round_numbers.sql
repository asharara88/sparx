-- ============================================================================
-- Round numbers (4 December 2026; rewards, step 4). When one of a member's own totals
-- passes a round number (100 feeds, 50 hours at the breast, 25 litres pumped), she is told
-- once, on Home, in the slim line over the tab bar: "1,000 feeds". A surprise, not a
-- target: nothing is ever shown ahead of it (no "7 more to go", no list of what comes
-- next), and a total only ever grows, so there is nothing here that can fall
-- (DESIGN.md, "Round numbers").
--
-- The totals are the ones "Since {Name} was born" shows as hers: this migration moves that
-- sum into one function (private.effort_sums) that both read, so the moment and the screen
-- can never disagree. effort_totals() answers exactly as it did.
--
-- What is stored is hers alone: two tables with no grants, reached only through
-- achievements_check() (which Home already calls: no new call) and effort_mark_seen().
-- Neither answers anything while an admin views the app as her.
-- ============================================================================

-- 1. The sums, for the home and for one member, in one pass over the child's entries. The
--    rule for whose an entry is, and every figure, is migration 7050's, moved here unchanged.
--    Invoker: as effort_totals it reads what the caller may read; inside achievements_check
--    it reads as app_rls, within the caller's home.
create or replace function private.effort_sums(p_subject_id uuid, p_member uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_tz text;
  v_birth date;
  v_all jsonb;
  v_mine jsonb;
begin
  select coalesce(h.timezone, 'UTC') into v_tz from public.household h where h.id = private.current_household_id();
  select s.birth_date into v_birth from public.care_subjects s where s.id = p_subject_id;

  -- A breastfeed counts for as long as it ran, at most 90 minutes (a timer left running is
  -- not an evening at the breast). An amount that is not a plain number counts as nothing:
  -- stored text is never cast on trust. A breastfeed and a pump belong to whoever saved
  -- them; everything else to whoever had the child (the name the entry's own sheet shows).
  with e as (
    select x.type_id, x.payload, x.occurred_at, x.ended_at,
           case when x.type_id = v_module || '.pump' or (x.type_id = v_module || '.feed' and x.payload->>'method' = 'Breast')
                then coalesce(x.logged_by, x.attributed_to)
                else coalesce(x.attributed_to, x.logged_by) end as who,
           (x.occurred_at at time zone v_tz)::date as d
      from public.care_entries x
     where x.subject_id = p_subject_id and x.deleted_at is null and x.occurred_at <= now()
       and (v_birth is null or (x.occurred_at at time zone v_tz)::date >= v_birth)
  ), s as (
    select g.mine,
           jsonb_build_object(
             'days', count(distinct e.d),
             'first_day', min(e.d),
             'feeds', count(*) filter (where e.type_id = v_module || '.feed'),
             'breast_min', coalesce(round(sum(least(extract(epoch from (e.ended_at - e.occurred_at)) / 60, 90))
               filter (where e.type_id = v_module || '.feed' and e.payload->>'method' = 'Breast' and e.ended_at is not null)), 0),
             'pumps', count(*) filter (where e.type_id = v_module || '.pump'),
             'pump_ml', coalesce(round(sum(case when e.payload->>'amount_ml' ~ '^\d{1,5}(\.\d+)?$' then (e.payload->>'amount_ml')::numeric else 0 end)
               filter (where e.type_id = v_module || '.pump')), 0),
             'diapers', count(*) filter (where e.type_id = v_module || '.diaper'),
             'sleeps', count(*) filter (where e.type_id = v_module || '.sleep'),
             'meals', count(*) filter (where e.type_id = v_module || '.meal')) as j
      from e
      cross join (values (false), (true)) as g(mine)
     where not g.mine or e.who = p_member
     group by g.mine
  )
  select (select j from s where not mine), (select j from s where mine) into v_all, v_mine;
  return jsonb_build_object('all', coalesce(v_all, private.effort_none()), 'mine', coalesce(v_mine, private.effort_none()));
end $$;
revoke execute on function private.effort_sums(uuid, uuid) from public, anon;
grant execute on function private.effort_sums(uuid, uuid) to authenticated, service_role, app_rls;

-- effort_totals(), as migration 7050 wrote it, reading the sums from the function above.
-- The same refusals, the same four keys, the same null for "mine" in "view as".
create or replace function public.effort_totals(p_subject_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_me uuid := public.current_member_id();
  v_sums jsonb;
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if v_me is null or not public.has_permission(v_module, 'view') then return private.denied(); end if;
  v_sums := private.effort_sums(p_subject_id, v_me);
  return jsonb_build_object(
    'ok', true,
    'birth_date', (select s.birth_date from public.care_subjects s where s.id = p_subject_id),
    'all', v_sums->'all',
    'mine', case when private.read_only_preview() then null else v_sums->'mine' end);
end $$;
revoke execute on function public.effort_totals(uuid) from public, anon;
grant execute on function public.effort_totals(uuid) to authenticated, service_role;

-- 2. The round numbers. A count is a count; hours are whole hours at the breast, litres whole
--    litres pumped. Close together early on, when a week is long, and far apart later.
create or replace function private.effort_steps() returns table (kind text, need integer)
language sql immutable as $$
  values ('feeds', 100), ('feeds', 250), ('feeds', 500), ('feeds', 1000), ('feeds', 2500), ('feeds', 5000), ('feeds', 10000),
         ('diapers', 100), ('diapers', 250), ('diapers', 500), ('diapers', 1000), ('diapers', 2500), ('diapers', 5000), ('diapers', 10000),
         ('sleeps', 100), ('sleeps', 250), ('sleeps', 500), ('sleeps', 1000), ('sleeps', 2500), ('sleeps', 5000),
         ('meals', 100), ('meals', 250), ('meals', 500), ('meals', 1000), ('meals', 2500), ('meals', 5000),
         ('breast_h', 10), ('breast_h', 25), ('breast_h', 50), ('breast_h', 100), ('breast_h', 250), ('breast_h', 500), ('breast_h', 1000),
         ('pump_l', 10), ('pump_l', 25), ('pump_l', 50), ('pump_l', 100), ('pump_l', 250), ('pump_l', 500)
$$;
revoke execute on function private.effort_steps() from public, anon, authenticated;
grant execute on function private.effort_steps() to app_rls;

-- 3. What is kept. One row per member, child and kind: the highest round number passed, and
--    whether she has seen it. A value only moves up, so a deleted entry takes nothing back.
create table if not exists public.effort_marks (
  member_id uuid not null,
  subject_id uuid not null,
  household_id uuid not null references public.household (id) on delete cascade,
  kind text not null check (kind in ('feeds', 'diapers', 'sleeps', 'meals', 'breast_h', 'pump_l')),
  value integer not null check (value > 0),
  reached_at timestamptz not null default now(),
  seen_at timestamptz,
  primary key (member_id, subject_id, kind),
  constraint effort_marks_member_home_fkey foreign key (household_id, member_id) references public.members (household_id, id) on delete cascade,
  constraint effort_marks_subject_home_fkey foreign key (household_id, subject_id) references public.care_subjects (household_id, id) on delete cascade
);
create index if not exists effort_marks_household_idx on public.effort_marks (household_id);

-- When a member's totals were last looked at (once a day is plenty), and the day she last
-- opened a moment (one a day at most). In a table of its own, never on her member row, which
-- others may read.
create table if not exists public.effort_checks (
  member_id uuid not null,
  subject_id uuid not null,
  household_id uuid not null references public.household (id) on delete cascade,
  checked_on date not null,
  shown_on date,
  primary key (member_id, subject_id),
  constraint effort_checks_member_home_fkey foreign key (household_id, member_id) references public.members (household_id, id) on delete cascade,
  constraint effort_checks_subject_home_fkey foreign key (household_id, subject_id) references public.care_subjects (household_id, id) on delete cascade
);
create index if not exists effort_checks_household_idx on public.effort_checks (household_id);

do $$
declare
  t text;
begin
  foreach t in array array['effort_marks', 'effort_checks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_app', t);
    execute format('create policy %I on public.%I for all to app_rls using (true) with check (true)', t || '_app', t);
    execute format('drop policy if exists %I on public.%I', t || '_home', t);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated, app_rls using (household_id = private.current_household_id()) with check (household_id = private.current_household_id())',
      t || '_home', t);
    execute format('grant select, insert, update, delete on public.%I to app_rls', t);
  end loop;
end $$;

-- 4. The moment that is due, if any: {kind, value, subject_id}, or null.
--
--    Once a day per member the totals are read and each kind's highest passed number is
--    kept. Someone whose log already holds 1,240 feeds on the first look is not walked
--    through 100, 250, 500 and 1,000: everything already passed is recorded as seen, but
--    for one, the opening moment (what only she can do first: hours at the breast, litres,
--    then the rest). The breast and the pump are counted only for a member the home marks
--    as breastfeeding: a father who saved her pump from his phone is not told he pumped.
--    The mark is read again when a moment is handed out, so one noted on a day the mark was
--    on a member by mistake is not handed to them once it is off. (If that day was their
--    very first look, the opening moment was spent on it and they get none: a surprise
--    missing, never a wrong one.)
--
--    One is handed out at a time, between 08:00 and 20:00 at home, and none on a day she
--    has already opened one: a moment is worth something because it is rare.
create or replace function private.effort_mark_due(p_member uuid, p_home uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_subject uuid := private.default_subject('child');
  v_order constant text[] := array['breast_h', 'pump_l', 'feeds', 'diapers', 'sleeps', 'meals'];
  v_tz text;
  v_now timestamp;
  v_today date;
  v_checked date;
  v_shown date;
  v_first boolean;
  v_mine jsonb;
  v_breast boolean;
begin
  if v_subject is null then return null; end if;
  select coalesce(m.breastfeeds, false) into v_breast from public.members m where m.id = p_member;
  select coalesce(h.timezone, 'UTC') into v_tz from public.household h where h.id = p_home;
  v_now := now() at time zone v_tz;
  v_today := v_now::date;
  select c.checked_on into v_checked from public.effort_checks c where c.member_id = p_member and c.subject_id = v_subject;
  if not found or v_checked is distinct from v_today then
    -- One look at a time for a member: two phones opening Home together do the work once.
    perform pg_advisory_xact_lock(hashtextextended('effort_marks:' || p_member::text, 0));
    select c.checked_on into v_checked from public.effort_checks c where c.member_id = p_member and c.subject_id = v_subject;
    v_first := not found;
    if v_first or v_checked is distinct from v_today then
      v_mine := private.effort_sums(v_subject, p_member)->'mine';
      insert into public.effort_marks (member_id, subject_id, household_id, kind, value, seen_at)
      select p_member, v_subject, p_home, h.kind, h.value, case when v_first then now() end
        from (
          select s.kind, max(s.need) as value
            from private.effort_steps() s
           where s.need <= case s.kind
                   when 'feeds' then (v_mine->>'feeds')::numeric
                   when 'diapers' then (v_mine->>'diapers')::numeric
                   when 'sleeps' then (v_mine->>'sleeps')::numeric
                   when 'meals' then (v_mine->>'meals')::numeric
                   when 'breast_h' then case when v_breast then floor((v_mine->>'breast_min')::numeric / 60) end
                   when 'pump_l' then case when v_breast then floor((v_mine->>'pump_ml')::numeric / 1000) end
                 end
           group by s.kind) h
      on conflict (member_id, subject_id, kind) do update
        set value = excluded.value, reached_at = now(), seen_at = null
        where public.effort_marks.value < excluded.value;
      if v_first then
        update public.effort_marks m set seen_at = null
         where m.member_id = p_member and m.subject_id = v_subject
           and m.kind = (select x.kind from public.effort_marks x
                          where x.member_id = p_member and x.subject_id = v_subject
                          order by array_position(v_order, x.kind) limit 1);
      end if;
      insert into public.effort_checks (member_id, subject_id, household_id, checked_on)
      values (p_member, v_subject, p_home, v_today)
      on conflict (member_id, subject_id) do update set checked_on = excluded.checked_on;
    end if;
  end if;

  select c.shown_on into v_shown from public.effort_checks c where c.member_id = p_member and c.subject_id = v_subject;
  if v_shown is not distinct from v_today or extract(hour from v_now) < 8 or extract(hour from v_now) >= 20 then return null; end if;
  return (
    select jsonb_build_object('kind', m.kind, 'value', m.value, 'subject_id', m.subject_id)
      from public.effort_marks m
     where m.member_id = p_member and m.subject_id = v_subject and m.seen_at is null
       and (m.kind not in ('breast_h', 'pump_l') or coalesce(v_breast, false))
     order by array_position(v_order, m.kind) limit 1);
end $$;
alter function private.effort_mark_due(uuid, uuid) owner to app_rls;
revoke execute on function private.effort_mark_due(uuid, uuid) from public, anon, authenticated;
grant execute on function private.effort_mark_due(uuid, uuid) to app_rls;

-- She opened it. Only her own, and not while an admin views as her: that would take her
-- moment from her. The day is noted, so the next one waits for another day. It names the
-- number her card showed: a Home left open on one phone cannot mark a newer number, noted
-- since on another, that she has not been shown.
create or replace function public.effort_mark_seen(p_kind text, p_value integer) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
  v_subject uuid := private.default_subject('child');
  v_n integer;
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  update public.effort_marks set seen_at = now()
   where member_id = v_me and household_id = v_home and subject_id = v_subject and kind = p_kind and value = p_value and seen_at is null;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    update public.effort_checks c
       set shown_on = (select (now() at time zone coalesce(h.timezone, 'UTC'))::date from public.household h where h.id = v_home)
     where c.member_id = v_me and c.subject_id = v_subject;
  end if;
  return jsonb_build_object('ok', true, 'seen', v_n);
end $$;
alter function public.effort_mark_seen(text, integer) owner to app_rls;
revoke execute on function public.effort_mark_seen(text, integer) from public, anon;
grant execute on function public.effort_mark_seen(text, integer) to authenticated, service_role;

-- 5. achievements_check(), as migration 7000 wrote it, with one more key in what it returns:
--      mark   the round number that is due, or null. Never in "view as".
create or replace function public.achievements_check() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
  v_n jsonb;
  v_pumpers uuid[];
  v_new jsonb;
  v_cheers jsonb := '[]'::jsonb;
  v_nights jsonb := '[]'::jsonb;
  v_share boolean;
  v_mark jsonb;
  v_tz text;
  v_today date;
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if not public.has_permission('lana', 'view') then return jsonb_build_object('ok', true, 'new', '[]'::jsonb); end if;
  v_n := private.achievement_numbers(v_home);
  select coalesce(array_agg(id), '{}') into v_pumpers
    from public.members where household_id = v_home and breastfeeds and coalesce(is_active, true);
  if cardinality(v_pumpers) = 0 then v_pumpers := array[null::uuid]; end if;

  if not private.read_only_preview() then
  insert into public.achievements (household_id, member_id, badge, tier, detail)
  select v_home, p.m, t.badge, t.tier, jsonb_build_object('need', t.need)
    from private.achievement_tiers() t
    cross join unnest(v_pumpers) as p(m)
   where (t.badge = 'pump_goal' and (v_n->>'best_run')::integer >= t.need)
      or (t.badge = 'pump_beat' and (v_n->>'beat_days')::integer >= t.need)
  on conflict do nothing;

  insert into public.achievements (household_id, member_id, badge, tier, detail)
  select v_home, null, t.badge, t.tier, jsonb_build_object('need', t.need)
    from private.achievement_tiers() t
   where t.badge = 'stash' and (v_n->>'freezer_ml')::integer >= t.need
  on conflict do nothing;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'badge', a.badge, 'tier', a.tier, 'need', a.detail->'need',
           'mine', a.member_id is not distinct from v_me, 'earned_at', a.earned_at) order by a.tier desc, a.earned_at desc), '[]'::jsonb)
    into v_new
    from public.achievements a
   where a.household_id = v_home
     and (a.member_id = v_me or a.member_id is null)
     and not (v_me = any (a.seen_by));

  if not private.read_only_preview() then
    select coalesce(jsonb_agg(x.j order by x.sent_at, x.id), '[]'::jsonb) into v_cheers
      from (
        select c.sent_at, c.id,
               jsonb_build_object('id', c.id, 'from_name', f.display_name, 'about', c.about, 'ref_day', c.ref_day, 'words', c.words,
                 'sent_at', c.sent_at, 'badge', a.badge, 'tier', a.tier, 'type_label', t.label, 'occurred_at', e.occurred_at) as j
          from public.cheers c
          join public.members f on f.id = c.from_member
          left join public.achievements a on c.about = 'medal' and a.id = c.ref_id
          left join public.care_entries e on c.about = 'log' and e.id = c.ref_id
          left join public.care_entry_types t on t.id = e.type_id
         where c.household_id = v_home and c.to_member = v_me and c.seen_at is null
         order by c.sent_at, c.id
         limit 5) x;
    if exists (select 1 from public.members m where m.id = v_me and m.role_id = 'admin') then
      select timezone into v_tz from public.household where id = v_home;
      v_today := (now() at time zone v_tz)::date;
      select coalesce(jsonb_agg(jsonb_build_object('member_id', m.id,
               'cheered', exists (select 1 from public.cheers c
                                   where c.from_member = v_me and c.to_member = m.id and c.about = 'night' and c.ref_day = v_today - 1))
               order by m.created_at, m.id), '[]'::jsonb)
        into v_nights
        from public.members m
       where m.household_id = v_home and m.id <> v_me and coalesce(m.is_active, true) and m.role_id = 'admin'
         and private.night_share_of(m.id) is true;
    end if;
    if exists (select 1 from public.members m where m.id = v_me and m.role_id = 'admin') then
      v_share := private.night_share_settle(v_me);
    else
      -- Sharing is between parents: a yes she gave as one does not wait for her to be one again.
      delete from public.night_shares where member_id = v_me and share;
    end if;
    v_mark := private.effort_mark_due(v_me, v_home);
  end if;
  return jsonb_build_object('ok', true, 'new', v_new, 'numbers', v_n, 'cheers', v_cheers, 'nights', v_nights, 'night_share', v_share, 'mark', v_mark);
end $$;
alter function public.achievements_check() owner to app_rls;
revoke execute on function public.achievements_check() from public, anon;
grant execute on function public.achievements_check() to authenticated, service_role;
