-- ============================================================================
-- For you (4 December 2026). A member keeps a short list of small things that are for
-- herself ("A walk", "A rest", or her own words) and ticks one on a day she does it
-- (DESIGN.md, "For you"; More, You).
--
-- It is hers alone, and it holds today only:
--   - one table, no grants to anyone who signs in, reached through the four functions
--     below. None takes a member id, so nobody can read or change another member's list:
--     not the other parent, and not an admin viewing the app as her (every function answers
--     nothing, or refuses, in "view as").
--   - a tick is the home's date on the item's own row. The next time she opens the list on
--     a later day, or ticks anything, earlier dates are wiped. There is no history to read,
--     so there is no streak, no "3 of 5" and no "not done yesterday" to be shown, ever.
--   - no audit line: every admin reads the audit log, and this is not theirs to read.
--
-- Nothing on Home asks about it or reminds her of it: a reminder would be a target.
-- ============================================================================

create table if not exists public.self_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.household (id) on delete cascade,
  member_id uuid not null,
  label text not null check (char_length(label) between 1 and 40),
  sort integer not null default 0,
  done_on date,    -- the home's date she ticked it on; wiped once that day is over
  created_at timestamptz not null default now(),
  -- A list cannot belong to a member of another home, whoever writes it (as migration 4000, part 5).
  constraint self_items_member_home_fkey foreign key (household_id, member_id) references public.members (household_id, id) on delete cascade
);
-- The same thing twice on one list is one thing.
create unique index if not exists self_items_once on public.self_items (member_id, lower(label));
create index if not exists self_items_household_idx on public.self_items (household_id);

alter table public.self_items enable row level security;
revoke all on public.self_items from anon, authenticated;
drop policy if exists self_items_app on public.self_items;
create policy self_items_app on public.self_items for all to app_rls using (true) with check (true);
drop policy if exists self_items_home on public.self_items;
create policy self_items_home on public.self_items as restrictive for all to authenticated, app_rls
  using (household_id = private.current_household_id()) with check (household_id = private.current_household_id());
grant select, insert, update, delete on public.self_items to app_rls;

-- A member's list as her screen draws it, after wiping any tick from an earlier day.
create or replace function private.self_list(p_member uuid, p_home uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_today date;
begin
  select (now() at time zone coalesce(h.timezone, 'UTC'))::date into v_today from public.household h where h.id = p_home;
  update public.self_items set done_on = null
   where member_id = p_member and household_id = p_home and done_on is not null and done_on <> v_today;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', i.id, 'label', i.label, 'done', i.done_on is not null) order by i.sort, i.created_at, i.id)
      from public.self_items i
     where i.member_id = p_member and i.household_id = p_home), '[]'::jsonb);
end $$;
alter function private.self_list(uuid, uuid) owner to app_rls;
revoke execute on function private.self_list(uuid, uuid) from public, anon, authenticated;
grant execute on function private.self_list(uuid, uuid) to app_rls;

-- Her list. While an admin views the app as her, no list at all (items is null): it is not
-- an empty list, so the screen does not say she has none.
create or replace function public.me_self() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return jsonb_build_object('ok', true, 'items', null); end if;
  return jsonb_build_object('ok', true, 'items', private.self_list(v_me, v_home));
end $$;
alter function public.me_self() owner to app_rls;
revoke execute on function public.me_self() from public, anon;
grant execute on function public.me_self() to authenticated, service_role;

-- Add one thing: up to 40 characters, up to five things.
create or replace function public.me_self_add(p_label text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
  -- Runs of spaces become one space, the no-break spaces included.
  v_label text := btrim(regexp_replace(coalesce(p_label, ''), '[\s\u00A0\u2007\u202F]+', ' ', 'g'));
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  -- It needs something she can see: a line of nothing but spaces and zero-width marks is no
  -- words. (Those marks are left alone inside words: some emoji and some scripts need them.)
  if char_length(v_label) > 40 or v_label !~ '[^\s\u00A0\u2007\u202F\u200B-\u200D\u2060\uFEFF]' then
    return jsonb_build_object('ok', false, 'error', 'bad_label', 'message', 'A few words, up to 40 letters.');
  end if;
  -- One add at a time for a member, so two taps at once cannot make a sixth.
  perform pg_advisory_xact_lock(hashtextextended('self_items:' || v_me::text, 0));
  if not exists (select 1 from public.self_items i where i.member_id = v_me and i.household_id = v_home and lower(i.label) = lower(v_label)) then
    if (select count(*) from public.self_items i where i.member_id = v_me and i.household_id = v_home) >= 5 then
      return jsonb_build_object('ok', false, 'error', 'full', 'message', 'Five is the most. Remove one to add another.');
    end if;
    insert into public.self_items (household_id, member_id, label, sort)
    values (v_home, v_me, v_label,
      coalesce((select max(i.sort) from public.self_items i where i.member_id = v_me and i.household_id = v_home), 0) + 1);
  end if;
  return jsonb_build_object('ok', true, 'items', private.self_list(v_me, v_home));
end $$;
alter function public.me_self_add(text) owner to app_rls;
revoke execute on function public.me_self_add(text) from public, anon;
grant execute on function public.me_self_add(text) to authenticated, service_role;

-- Take one thing off the list. Its tick goes with it; nothing else is kept.
create or replace function public.me_self_remove(p_item uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  delete from public.self_items where id = p_item and member_id = v_me and household_id = v_home;
  return jsonb_build_object('ok', true, 'items', private.self_list(v_me, v_home));
end $$;
alter function public.me_self_remove(uuid) owner to app_rls;
revoke execute on function public.me_self_remove(uuid) from public, anon;
grant execute on function public.me_self_remove(uuid) to authenticated, service_role;

-- Tick one for today, or take the tick back. A thing that is not on her list (she removed it
-- on another phone, or it never was hers: the answer is the same for both) is refused with
-- her list as it is now, so the screen that still showed it can put itself right.
create or replace function public.me_self_tick(p_item uuid, p_done boolean) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_me uuid := public.current_member_id();
  v_home uuid := private.current_household_id();
  v_today date;
begin
  if v_me is null or v_home is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  select (now() at time zone coalesce(h.timezone, 'UTC'))::date into v_today from public.household h where h.id = v_home;
  update public.self_items set done_on = case when coalesce(p_done, false) then v_today end
   where id = p_item and member_id = v_me and household_id = v_home;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'gone', 'message', 'That is no longer on your list.', 'items', private.self_list(v_me, v_home));
  end if;
  return jsonb_build_object('ok', true, 'items', private.self_list(v_me, v_home));
end $$;
alter function public.me_self_tick(uuid, boolean) owner to app_rls;
revoke execute on function public.me_self_tick(uuid, boolean) from public, anon;
grant execute on function public.me_self_tick(uuid, boolean) to authenticated, service_role;
