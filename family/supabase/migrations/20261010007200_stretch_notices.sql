-- What to Expect: a parent's own off switch (10 December).
--
-- The spec's open item: a parent who does not want to hear about tough stretches turns them
-- off for herself. One column on her member row, on by default, so nothing changes for anyone
-- until she says so. Off: no heads-up push from the morning job, and no stretch notice on her
-- Home (the heads-up, started, ended and the shorter-nights line). The calendar itself, Week by
-- week and the monthly story stay: those she opens herself. me() carries the column with the
-- rest of her row (to_jsonb), so Home and the job read it without a call of their own.
alter table public.members add column if not exists stretch_notices boolean not null default true;

-- Her own switch, as large text: no member id, so nobody turns it off for someone else, and
-- not while viewing as her.
create or replace function public.me_stretch_notices_set(p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid := public.current_member_id();
begin
  if v_id is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if p_on is null then return jsonb_build_object('ok', false, 'error', 'bad_value', 'message', 'Say on or off.'); end if;
  update public.members set stretch_notices = p_on, updated_at = now() where id = v_id;
  return jsonb_build_object('ok', true, 'stretch_notices', p_on);
end $$;
alter function public.me_stretch_notices_set(boolean) owner to app_rls;
revoke execute on function public.me_stretch_notices_set(boolean) from public, anon;
grant execute on function public.me_stretch_notices_set(boolean) to authenticated, service_role;
