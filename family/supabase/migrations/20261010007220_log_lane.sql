-- The log lane: a separate daily allowance for log lines.
--
-- With ASSISTANT_ROUTING on, a log line typed to the helper in any language ("baby drink
-- 120ml milk", "tulog na si baby") goes to the light tier (lib/assistant/model-route.ts).
-- A carer logging all day by typing must not use up the home's questions, so those calls
-- are booked in their own lane: agent_calls.lane = 'log'. Everything else (lane null) is
-- booked and counted exactly as before, against assistant_daily_home (40) and
-- assistant_daily_member (20). The log lane counts against the home's assistant_daily_log
-- in household.settings: 30 by default (JSON null, or a value that is not a whole number:
-- no limit; the platform home: none unless set), with no per-member limit. The live audit
-- behind 30: one home, 23 active days, 56 log-shaped lines, median 1 a day, 90th
-- percentile 6, most 12; 30 is 2.5 times the busiest day. The deployment-wide cap the
-- server passes in (p_total) still counts every call, both lanes.
--
-- With routing off the server never asks for the log lane, so nothing changes.

alter table public.agent_calls add column if not exists lane text;
alter table public.agent_calls drop constraint if exists agent_calls_lane_check;
alter table public.agent_calls add constraint agent_calls_lane_check check (lane is null or lane = 'log');

drop function if exists public.assistant_reserve(integer);

-- Books one model call for the caller in the lane asked for (null: the usual one; 'log': a
-- log line) if the day's limits allow it, and says what the counts were before booking.
-- Same lock as before, for every home and both lanes: check-and-book is one step.
create or replace function public.assistant_reserve(p_total integer default null, p_lane text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
  v_tz text;
  v_settings jsonb;
  v_start timestamptz;
  v_platform boolean;
  v_home_n integer;
  v_me_n integer;
  v_log_n integer;
  v_total_n integer;
  v_home_limit integer;
  v_me_limit integer;
  v_log_limit integer;
  v_ok boolean;
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if p_lane is not null and p_lane <> 'log' then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That is not a lane the helper books in.');
  end if;
  perform pg_advisory_xact_lock(hashtext('assistant_reserve'));
  select coalesce(timezone, 'UTC'), coalesce(settings, '{}'::jsonb) into v_tz, v_settings from public.household where id = v_home;
  v_start := ((now() at time zone v_tz)::date)::timestamp at time zone v_tz;
  v_platform := v_home = private.platform_home();
  -- A set value wins (a number, or JSON null for no limit); otherwise 40, 20 and 30, none for the platform home.
  v_home_limit := case when v_settings ? 'assistant_daily_home'
                       then case when v_settings->>'assistant_daily_home' ~ '^\d+$' then (v_settings->>'assistant_daily_home')::integer end
                       when v_platform then null else 40 end;
  v_me_limit := case when v_settings ? 'assistant_daily_member'
                     then case when v_settings->>'assistant_daily_member' ~ '^\d+$' then (v_settings->>'assistant_daily_member')::integer end
                     when v_platform then null else 20 end;
  v_log_limit := case when v_settings ? 'assistant_daily_log'
                      then case when v_settings->>'assistant_daily_log' ~ '^\d+$' then (v_settings->>'assistant_daily_log')::integer end
                      when v_platform then null else 30 end;
  select count(*) filter (where lane is null),
         count(*) filter (where lane is null and member_id = v_me),
         count(*) filter (where lane = 'log')
    into v_home_n, v_me_n, v_log_n
    from public.agent_calls where household_id = v_home and at >= v_start;
  v_total_n := private.agent_calls_total_today();
  v_ok := (p_total is null or p_total < 0 or v_total_n < p_total)
      and case when p_lane = 'log'
               then (v_log_limit is null or v_log_n < v_log_limit)
               else (v_home_limit is null or v_home_n < v_home_limit) and (v_me_limit is null or v_me_n < v_me_limit) end;
  if v_ok then
    insert into public.agent_calls (household_id, member_id, lane) values (v_home, v_me, p_lane);
  end if;
  return jsonb_build_object(
    'ok', true,
    'reserved', v_ok,
    'lane', p_lane,
    'platform', v_platform,
    'home_calls', v_home_n,
    'member_calls', v_me_n,
    'home_limit', v_home_limit,
    'member_limit', v_me_limit,
    'log_calls', v_log_n,
    'log_limit', v_log_limit,
    'total_calls', v_total_n);
end $$;
alter function public.assistant_reserve(integer, text) owner to app_rls;
revoke execute on function public.assistant_reserve(integer, text) from public, anon;
grant execute on function public.assistant_reserve(integer, text) to authenticated, service_role;
