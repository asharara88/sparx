-- ============================================================================
-- One feed (9 December 2026, Mido). A feed logged within 30 minutes of another is the same
-- feed: the left side and then the right, a breastfeed and its top-up bottle, a bottle
-- given in two goes. Every count of feeds goes by this. The entries stay as they were
-- saved, and what went in (millilitres, minutes at the breast, sides) is still summed over
-- all of them.
--
-- The rule, the same as lib/feeds.ts in the app:
--   - a feed entry that starts no more than 30 minutes after the end of an earlier one
--     joins it, and so do the ones after it, each measured from the latest end so far;
--   - an entry's end is when its timer was stopped; with no end (a bottle, a feed still
--     running), or with an end the limit guessed (payload auto_end, migration 5500), it is
--     its start;
--   - a feed belongs to the day, and is the kind (breast or bottle), of its first entry.
--
-- Three functions count feeds, and each is written again here with only that changed:
--   home_summary      today_counts, for the feed kind (migration 6800's otherwise)
--   care_daily_stats  breast_count, bottle_count, night_feeds (migration 0600's otherwise),
--                     and one new number, breast_entries: every breastfeed entry, so a
--                     day with any breastfeeding can still be told from a bottle-only day
--   effort_sums       feeds (migration 7090's otherwise). A member's total may be lower
--                     than before; the round numbers she was already told stay told
--                     (effort_marks only moves up).
-- Nothing is stored and no entry is touched: taking this back is the three functions as
-- they were.
-- ============================================================================

-- 1. The rule's two figures.
create or replace function private.same_feed_min() returns integer
language sql immutable as $$ select 30 $$;

create or replace function private.feed_end(p_payload jsonb, p_occurred_at timestamptz, p_ended_at timestamptz) returns timestamptz
language sql immutable as $$
  select case when p_ended_at is null or p_payload->>'auto_end' = 'true' then p_occurred_at
              else greatest(p_ended_at, p_occurred_at) end
$$;
revoke execute on function private.same_feed_min() from public, anon;
revoke execute on function private.feed_end(jsonb, timestamptz, timestamptz) from public, anon;
grant execute on function private.same_feed_min() to authenticated, service_role, app_rls;
grant execute on function private.feed_end(jsonb, timestamptz, timestamptz) to authenticated, service_role, app_rls;

-- 2. home_summary: as in migration 6800, counting today's feeds by the rule
create or replace function public.home_summary(p_subject_id uuid default null) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_subject uuid := coalesce(p_subject_id, private.default_subject('child'));
  v_module  text := private.subject_module(v_subject);
  v_tz      text := coalesce((select timezone from public.household limit 1), 'UTC');
  v_today   date := (now() at time zone v_tz)::date;
  v_usual   numeric;
  v_feed_every integer;
  v_toddler boolean;
  v_day     jsonb;
  v_feed_clock boolean;
  v_potty   boolean;
begin
  if v_module is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'Nobody to show yet.');
  end if;
  if not private.authz(v_module, 'view', 'care_entries', v_subject::text) then
    return private.denied('You are not allowed to see this log.');
  end if;
  -- A timer past its limit (a feed an hour, a sleep a day) is closed now, by whoever may
  -- log for the child, so Home never shows it as running (migration 5500).
  if not private.read_only_preview() and private.authz(v_module, 'add', 'care_entries', v_subject::text) then
    perform private.timers_close_overdue(v_subject);
  end if;
  v_usual := private.usual_bottle_ml(v_subject);
  v_feed_every := private.feed_every_min((select birth_date from public.care_subjects where id = v_subject));
  v_toddler := private.is_toddler((select birth_date from public.care_subjects where id = v_subject));
  -- The family's day (migration 6800). With none, both are false and everything below is as it was.
  v_day := (select private.subject_day(s.settings, s.birth_date) from public.care_subjects s where s.id = v_subject);
  v_feed_clock := coalesce(v_day->>'milk' = 'clock', false);
  v_potty := coalesce(private.day_band((select birth_date from public.care_subjects where id = v_subject)) >= 18
                      and v_day->>'diapers' in ('both', 'potty'), false);
  return jsonb_build_object(
    'ok', true, 'today', v_today, 'timezone', v_tz,
    'subject', (select to_jsonb(s) from public.care_subjects s where s.id = v_subject),
    'custody', (select jsonb_build_object('member_id', c.member_id, 'name', m.display_name, 'since', c.since)
                from public.care_custody c left join public.members m on m.id = c.member_id
                where c.subject_id = v_subject order by c.since desc limit 1),
    'types', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sort), '[]'::jsonb)
              from public.care_entry_types t where t.module_id = v_module and t.is_active
                -- a kind that needs the day to turn it on is left out until it has (migration 6800)
                and (coalesce(t.settings->>'needs', '') = '' or (t.settings->>'needs' = 'potty' and v_potty))),
    'ongoing', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', e.id, 'type_id', e.type_id, 'occurred_at', e.occurred_at, 'payload', e.payload,
                  'by', m.display_name) order by e.occurred_at), '[]'::jsonb)
                from public.care_entries e
                join public.care_entry_types t on t.id = e.type_id
                left join public.members m on m.id = coalesce(e.attributed_to, e.logged_by)
                where e.subject_id = v_subject and e.deleted_at is null and t.has_end and e.ended_at is null
                  -- a timer past its kind's limit was left on; it is not "running" (migration 5500)
                  and e.occurred_at > now() - private.timer_limit(t.key)
                  and (t.settings->'end_if' is null
                       or not exists (select 1 from jsonb_each_text(t.settings->'end_if') k where e.payload->>k.key is distinct from k.value))),
    'last', (select coalesce(jsonb_object_agg(l.type_id, l.row), '{}'::jsonb) from (
               select distinct on (e.type_id) e.type_id,
                 jsonb_build_object('id', e.id, 'occurred_at', e.occurred_at, 'ended_at', e.ended_at,
                   'payload', e.payload, 'note', e.note, 'by', m.display_name,
                   'fullness', case when t.key = 'feed' then private.feed_fullness(e.payload, e.occurred_at, e.ended_at, v_usual) end,
                   -- a toddler's milk, diapers and sleep have no clock (migration 6500), but for the
                   -- milk of a family whose day keeps it on one (migration 6800)
                   'next_due', case when t.due_after_min is not null
                                         and not (v_toddler and (t.id in ('lana.diaper', 'lana.sleep') or (t.id = 'lana.feed' and not v_feed_clock)))
                                    then coalesce(e.ended_at, e.occurred_at)
                                         + make_interval(mins => case when t.key = 'feed'
                                             then greatest(60, round(greatest(t.due_after_min, v_feed_every) * (0.5 + 0.5 * private.feed_fullness(e.payload, e.occurred_at, e.ended_at, v_usual))))::int
                                             else t.due_after_min end) end) as row
               from public.care_entries e
               join public.care_entry_types t on t.id = e.type_id
               left join public.members m on m.id = coalesce(e.attributed_to, e.logged_by)
               where e.subject_id = v_subject and e.deleted_at is null
               order by e.type_id, e.occurred_at desc) l),
    'today_counts', (select coalesce(jsonb_object_agg(c.type_id, c.n), '{}'::jsonb) from (
                       -- a feed within 30 minutes of the one before is the same feed (migration 7110);
                       -- yesterday is read too, so a feed begun before midnight is not counted again
                       select f.type_id, count(*) as n from (
                         select e.type_id, e.occurred_at,
                                t.key = 'feed' and coalesce(e.occurred_at <= max(private.feed_end(e.payload, e.occurred_at, e.ended_at))
                                  over (partition by e.type_id order by e.occurred_at, e.id rows between unbounded preceding and 1 preceding)
                                  + make_interval(mins => private.same_feed_min()), false) as joined
                           from public.care_entries e
                           join public.care_entry_types t on t.id = e.type_id
                          where e.subject_id = v_subject and e.deleted_at is null
                            and e.occurred_at >= ((v_today - 1)::timestamp at time zone v_tz)
                            and e.occurred_at < ((v_today + 1)::timestamp at time zone v_tz)) f
                       where (f.occurred_at at time zone v_tz)::date = v_today and not f.joined
                       group by f.type_id) c),
    'today_entries', (select coalesce(jsonb_agg(jsonb_build_object(
                        'id', e.id, 'type_id', e.type_id, 'type_label', t.label, 'icon', t.icon,
                        'occurred_at', e.occurred_at, 'ended_at', e.ended_at, 'payload', e.payload, 'note', e.note,
                        'by', coalesce(ab.display_name, lb.display_name)) order by e.occurred_at desc), '[]'::jsonb)
                      from public.care_entries e
                      join public.care_entry_types t on t.id = e.type_id
                      left join public.members lb on lb.id = e.logged_by
                      left join public.members ab on ab.id = e.attributed_to
                      where e.subject_id = v_subject and e.deleted_at is null
                        and (e.occurred_at at time zone v_tz)::date = v_today)
  );
end $$;

-- 3. care_daily_stats: as in migration 0600, counting feeds by the rule
create or replace function public.care_daily_stats(p_subject_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_tz     text;
  v_nf     time;
  v_nt     time;
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'view', 'care_stats', p_subject_id::text,
                       jsonb_build_object('from', p_from, 'to', p_to)) then
    return private.denied('You are not allowed to see this log.');
  end if;
  if p_to - p_from > 400 then return jsonb_build_object('ok', false, 'error', 'range'); end if;
  select h.timezone, coalesce((s.settings->>'night_from')::time, time '19:00'), coalesce((s.settings->>'night_to')::time, time '07:00')
    into v_tz, v_nf, v_nt
    from public.care_subjects s cross join public.household h where s.id = p_subject_id;

  return jsonb_build_object('ok', true, 'timezone', v_tz, 'night_from', v_nf, 'night_to', v_nt, 'days', coalesce((
    with days as (
      select d::date as day,
             (d::date::timestamp) at time zone v_tz as day_start,
             ((d::date + 1)::timestamp) at time zone v_tz as day_end,
             (d::date + v_nf)::timestamp at time zone v_tz as night_start,
             ((d::date + 1) + v_nt)::timestamp at time zone v_tz as night_end
        from generate_series(p_from, p_to, interval '1 day') d
    ),
    e as (
      select e.type_id, e.occurred_at, coalesce(e.ended_at, e.occurred_at) as ended_at, e.payload,
             -- a feed within 30 minutes of the one before is the same feed (migration 7110); the
             -- day before p_from is read below, so the first day's feeds have what came before them
             e.type_id = 'lana.feed' and coalesce(e.occurred_at <= max(private.feed_end(e.payload, e.occurred_at, e.ended_at))
               filter (where e.type_id = 'lana.feed')
               over (order by e.occurred_at, e.id rows between unbounded preceding and 1 preceding)
               + make_interval(mins => private.same_feed_min()), false) as joined
        from public.care_entries e
       where e.subject_id = p_subject_id and e.deleted_at is null
         and e.occurred_at >= ((p_from - 1)::timestamp at time zone v_tz)
         and e.occurred_at <  ((p_to + 2)::timestamp at time zone v_tz)
    ),
    x as (
      -- each entry meets at most two days: the day it is in, and the night that spills into the next morning
      select d.day, e.type_id, e.payload, e.occurred_at, e.ended_at, e.joined,
             (e.occurred_at >= d.day_start and e.occurred_at < d.day_end) as in_day,
             (e.occurred_at >= d.night_start and e.occurred_at < d.night_end) as in_night,
             case when e.ended_at > d.day_start and e.occurred_at < d.day_end
                  then extract(epoch from (least(e.ended_at, d.day_end) - greatest(e.occurred_at, d.day_start))) / 60 else 0 end as day_min,
             case when e.ended_at > d.night_start and e.occurred_at < d.night_end
                  then extract(epoch from (least(e.ended_at, d.night_end) - greatest(e.occurred_at, d.night_start))) / 60 else 0 end as night_min,
             ((e.occurred_at at time zone v_tz)::time >= v_nt and (e.occurred_at at time zone v_tz)::time < v_nf) as starts_in_daytime
        from days d
        left join e on e.ended_at > d.day_start and e.occurred_at < d.night_end
    )
    select jsonb_agg(to_jsonb(q) order by q.day) from (
      select x.day,
             count(*) filter (where x.in_day and x.type_id = 'lana.feed' and not x.joined and x.payload->>'method' = 'Breast') as breast_count,
             -- every breastfeed entry, joined or not: a day of bottles each followed by the breast is not a bottle-only day
             count(*) filter (where x.in_day and x.type_id = 'lana.feed' and x.payload->>'method' = 'Breast') as breast_entries,
             coalesce(sum(extract(epoch from (x.ended_at - x.occurred_at)) / 60) filter (where x.in_day and x.type_id = 'lana.feed' and x.payload->>'method' = 'Breast'), 0)::int as breast_min,
             count(*) filter (where x.in_day and x.type_id = 'lana.feed' and x.payload->>'side' = 'Left') as left_count,
             count(*) filter (where x.in_day and x.type_id = 'lana.feed' and x.payload->>'side' = 'Right') as right_count,
             count(*) filter (where x.in_day and x.type_id = 'lana.feed' and not x.joined and x.payload->>'method' = 'Bottle') as bottle_count,
             coalesce(sum((x.payload->>'amount_ml')::numeric) filter (where x.in_day and x.type_id = 'lana.feed' and x.payload->>'method' = 'Bottle'), 0)::int as bottle_ml,
             coalesce(sum((x.payload->>'amount_ml')::numeric) filter (where x.in_day and x.type_id = 'lana.pump'), 0)::int as pump_ml,
             coalesce(sum(x.day_min) filter (where x.type_id = 'lana.sleep'), 0)::int as sleep_min,
             count(*) filter (where x.in_day and x.type_id = 'lana.sleep' and x.starts_in_daytime) as nap_count,
             coalesce(sum(x.night_min) filter (where x.type_id = 'lana.sleep'), 0)::int as night_sleep_min,
             coalesce(max(x.night_min) filter (where x.type_id = 'lana.sleep'), 0)::int as longest_stretch_min,
             count(*) filter (where x.in_night and x.type_id = 'lana.wake') as night_wakes,
             count(*) filter (where x.in_night and x.type_id = 'lana.feed' and not x.joined) as night_feeds,
             count(*) filter (where x.in_day and x.type_id = 'lana.diaper' and x.payload->>'kind' in ('Wet', 'Both')) as diapers_wet,
             count(*) filter (where x.in_day and x.type_id = 'lana.diaper' and x.payload->>'kind' in ('Dirty', 'Both')) as diapers_dirty,
             count(*) filter (where x.in_day and x.type_id = 'lana.diaper') as diapers,
             max((x.payload->>'weight_kg')::numeric) filter (where x.in_day and x.type_id = 'lana.growth') as weight_kg,
             max((x.payload->>'length_cm')::numeric) filter (where x.in_day and x.type_id = 'lana.growth') as length_cm,
             max((x.payload->>'head_cm')::numeric) filter (where x.in_day and x.type_id = 'lana.growth') as head_cm,
             coalesce(jsonb_agg(x.payload->>'what') filter (where x.in_day and x.type_id = 'lana.milestone'), '[]'::jsonb) as milestones
        from x group by x.day) q), '[]'::jsonb));
end $$;

-- 4. effort_sums: as in migration 7090, counting feeds by the rule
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
  with e0 as (
    select x.id, x.type_id, x.payload, x.occurred_at, x.ended_at,
           case when x.type_id = v_module || '.pump' or (x.type_id = v_module || '.feed' and x.payload->>'method' = 'Breast')
                then coalesce(x.logged_by, x.attributed_to)
                else coalesce(x.attributed_to, x.logged_by) end as who,
           (x.occurred_at at time zone v_tz)::date as d
      from public.care_entries x
     where x.subject_id = p_subject_id and x.deleted_at is null and x.occurred_at <= now()
       and (v_birth is null or (x.occurred_at at time zone v_tz)::date >= v_birth)
  ), e as (
    -- A feed within 30 minutes of the one before is the same feed (migration 7110): among
    -- all the child's feeds for the home's total, among her own for hers (the left side and
    -- then the right are one feed she gave; her breastfeed and his top-up are one each).
    select e0.*,
           e0.type_id = v_module || '.feed' and coalesce(e0.occurred_at <= max(private.feed_end(e0.payload, e0.occurred_at, e0.ended_at))
             over (partition by e0.type_id order by e0.occurred_at, e0.id rows between unbounded preceding and 1 preceding)
             + make_interval(mins => private.same_feed_min()), false) as joined_all,
           e0.type_id = v_module || '.feed' and coalesce(e0.occurred_at <= max(private.feed_end(e0.payload, e0.occurred_at, e0.ended_at))
             over (partition by e0.type_id, e0.who order by e0.occurred_at, e0.id rows between unbounded preceding and 1 preceding)
             + make_interval(mins => private.same_feed_min()), false) as joined_mine
      from e0
  ), s as (
    select g.mine,
           jsonb_build_object(
             'days', count(distinct e.d),
             'first_day', min(e.d),
             'feeds', count(*) filter (where e.type_id = v_module || '.feed' and not (case when g.mine then e.joined_mine else e.joined_all end)),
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
