-- Before other families sign up: five holes a read-only check found (December 2026).
--
-- 1. The first home is stored, not worked out. platform_home() was "the oldest home by
--    created_at", and any admin could update their own household row, created_at included:
--    one PATCH made a new family "the first home", free to edit roles, permissions, entry
--    types and the helper's skills for every home. The id is kept in private.platform now,
--    set here to the home platform_home() names today, and signed-in users no longer write
--    household directly: every write goes through a function (household_save runs as
--    app_rls now, as the other definer editors do).
-- 2. Accepting an invite never deletes an account that is in any other home. It deleted the
--    replaced account whenever that account had never signed in, so a stranger could list a
--    placeholder's e-mail in their own home, accept their own invite and delete the
--    placeholder of another family; then sign up with that address and take her place.
-- 3. Invite links are the only way into a home. The sign-up trigger, link_current_user()
--    and member_save() linked an account to any row listing its e-mail; with Supabase's
--    "Confirm email" off, whoever signed up first with an address an admin typed became
--    that member, admin included. Accounts already linked stay as they are. A signed-in
--    user may no longer set a member row's account by a direct write either.
-- 4. One account starts at most 3 homes. Counted: the homes this account made with
--    household_create (Start a new home) that still exist. Homes it joined by invite do not
--    count, and deleting one of its homes frees its place. And the whole deployment starts at
--    most 10 homes in any 24 hours, counted in a log a deleted home does not leave: free
--    accounts, or one account deleting and remaking, could otherwise fill it with empty homes
--    (each with its own daily helper allowance, each one more for the nightly backup to do).
--    Of the day's 10 one account takes at most 3, by the same log: starting a home and
--    deleting it ten times, one account took every place and no family could start a home,
--    day after day. So a place freed by deleting a home can be used at once, unless the
--    account started 3 homes in the last 24 hours; then a day after the first of those.
-- 5. Signed out (anon) is nobody, and so is an account in no home: a call writes no audit
--    row (while there was one home, a refused call's row landed in that home's log). Of the
--    definer functions anon may run only member_invite_peek (the invite page). Every other
--    one is taken from anon and public, and kept for the signed-in role and the server where
--    they had it; a new function is no longer granted to anon by name, so its own
--    "revoke execute ... from public" is enough to close it to the signed out (it still
--    needs that line).

-- ---------------------------------------------------------------------------
-- 1. The first home
-- ---------------------------------------------------------------------------
create table if not exists private.platform (
  one boolean primary key default true check (one),
  -- No cascade: the first home cannot be deleted while it is the first home.
  household_id uuid not null references public.household (id),
  set_at timestamptz not null default now()
);
revoke all on table private.platform from public, anon, authenticated, service_role, app_rls;
insert into private.platform (household_id)
select id from public.household order by created_at, id limit 1
on conflict (one) do nothing;

create or replace function private.platform_home() returns uuid
language sql stable security definer set search_path = public as $$
  select household_id from private.platform where one
$$;

-- The server's way to the same id (the nightly backup files photos from before many homes
-- under it; the assistant eval runs only as its members). Not for signed-in users or anon.
create or replace function public.platform_home_id() returns uuid
language sql stable security invoker set search_path = public as $$
  select private.platform_home()
$$;
revoke execute on function public.platform_home_id() from public, anon, authenticated;
grant execute on function public.platform_home_id() to service_role;

-- Signed-in users read their home; they change it only through household_save,
-- household_create and household_delete.
revoke insert, update, delete, truncate on table public.household from authenticated;
revoke all on table public.household from anon;
drop policy if exists household_edit on public.household;
alter function public.household_save(text, text, integer) security definer;
alter function public.household_save(text, text, integer, integer) security definer;
alter function public.household_save(text, text, integer) owner to app_rls;
alter function public.household_save(text, text, integer, integer) owner to app_rls;

-- ---------------------------------------------------------------------------
-- 2 and 3. Joining a home: by invite link only, and never at another home's cost
-- ---------------------------------------------------------------------------
-- The trigger stays on auth.users (dropping it needs the auth schema's owner); it does nothing now.
create or replace function private.handle_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- A new account joins a home only by an invite link (member_invite_accept), or by starting one.
  return new;
end $$;

create or replace function public.link_current_user() returns uuid
language plpgsql security definer set search_path = public as $$
begin
  -- Kept for its callers (me(), household_create): no e-mail links an account to a member row any more.
  if auth.uid() is null then return null; end if;
  return public.current_member_id();
end $$;

-- The e-mail on a member row is a note now: saving it links no account. A new row takes the
-- one given; an edit leaves the stored one as it is (p_email is not read then). The Members
-- form shows no e-mail field and sends back the address it loaded: written on an edit, a save
-- from a page left open would put an old address over the one an accepted invite just stored.
create or replace function public.member_save(p_id uuid, p_display_name text, p_email text, p_role_id text, p_birth_date date default null, p_relationship text default null, p_is_active boolean default true)
returns jsonb
language plpgsql set search_path = public as $$
declare
  v_action text := case when p_id is null then 'add' else 'edit' end;
  v_email  text := nullif(lower(btrim(p_email)), '');
  v_id     uuid := p_id;
begin
  if not public.has_permission('members', v_action) then
    perform private.audit_write('members', v_action, false, 'members', p_id::text);
    return private.denied();
  end if;
  if v_action = 'edit' and p_id = public.current_member_id() and not p_is_active then
    return jsonb_build_object('ok', false, 'error', 'self_deactivate', 'message', 'You cannot deactivate yourself.');
  end if;
  if v_action = 'add' then
    insert into public.members (display_name, email, role_id, birth_date, relationship, is_active)
    values (btrim(p_display_name), v_email, p_role_id, p_birth_date, nullif(btrim(p_relationship), ''), coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.members
       set display_name = btrim(p_display_name), role_id = p_role_id,
           birth_date = p_birth_date, relationship = nullif(btrim(p_relationship), ''), is_active = coalesce(p_is_active, true)
     where id = p_id;
  end if;
  perform private.audit_write('members', v_action, true, 'members', v_id::text, jsonb_build_object('role', p_role_id));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- A member row gets its account from an invite link (or from starting the home), never from a
-- signed-in user's direct write: not on a new row, not on a row with none yet.
create or replace function private.members_keep_account() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and new.user_id is not null then
      raise exception 'A member joins with an invite link.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
      raise exception 'A member''s account cannot be changed.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists members_keep_account on public.members;
create trigger members_keep_account before insert or update of user_id on public.members
  for each row execute function private.members_keep_account();

create or replace function public.member_invite_accept(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_inv private.member_invites;
  v_member public.members;
  v_email text;
  v_old uuid;
  v_other uuid;
  v_other_active boolean;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'not_signed_in', 'message', 'Sign in first.'); end if;
  if private.preview_member_id() is not null then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  select * into v_inv from private.member_invites where token = p_token for update;
  if v_inv.token is null then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'That link is not one we sent.'); end if;
  select * into v_member from public.members where id = v_inv.member_id for update;
  if v_member.id is null or not v_member.is_active then
    return jsonb_build_object('ok', false, 'error', 'gone', 'message', 'That place in the home is no longer there. Ask for a new link.');
  end if;
  -- Already that member (the link tapped twice): nothing to link, just land there.
  if v_member.user_id = v_uid then
    insert into private.account_home (user_id, member_id) values (v_uid, v_member.id)
    on conflict (user_id) do update set member_id = excluded.member_id, updated_at = now();
    perform set_config('fam.m.member', v_member.id::text, true);
    return jsonb_build_object('ok', true, 'already', true, 'household_id', v_inv.household_id, 'member_id', v_member.id, 'display_name', v_member.display_name);
  end if;
  if v_inv.used_at is not null then
    return jsonb_build_object('ok', false, 'error', 'used', 'message', 'That link has been used by someone else. Ask for a new one.');
  end if;
  if v_inv.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'expired', 'message', 'That link is older than a week. Ask for a new one.');
  end if;
  -- The row belongs to an account that has signed in: the link cannot take it over.
  if v_member.user_id is not null and private.user_signed_in(v_member.user_id) then
    return jsonb_build_object('ok', false, 'error', 'taken', 'message', 'Someone has already signed in as ' || v_member.display_name || '. Ask the admin to add you as yourself.');
  end if;
  -- One row per person per home: an account already in that home as someone else stays that
  -- someone, and one taken out of it (an inactive row) comes back only by being made active.
  select id, is_active into v_other, v_other_active from public.members where household_id = v_inv.household_id and user_id = v_uid;
  if v_other is not null and v_other_active then
    return jsonb_build_object('ok', false, 'error', 'already_member', 'message', 'You are already in this home.', 'household_id', v_inv.household_id, 'member_id', v_other);
  elsif v_other is not null then
    return jsonb_build_object('ok', false, 'error', 'inactive_member', 'message', 'You were in this home before. Ask the admin to make you active again instead.');
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;
  v_old := v_member.user_id;
  update public.members
     set user_id = v_uid,
         -- The row shows the e-mail they really sign in with, unless another row of the home has it.
         email = case when v_email is not null
                        and not exists (select 1 from public.members x where x.household_id = v_inv.household_id and x.email = v_email and x.id <> v_member.id)
                      then v_email else email end,
         updated_at = now()
   where id = v_member.id;
  -- A placeholder account that never signed in, and is no member of anything else (in this home
  -- or any other, active or not), is of no use to anyone now. Any other account is left alone.
  if v_old is not null and not private.user_signed_in(v_old)
     and not exists (select 1 from public.members x where x.user_id = v_old) then
    delete from auth.users where id = v_old and last_sign_in_at is null;
  end if;
  update private.member_invites set used_at = now(), used_by = v_uid where token = p_token;
  insert into private.account_home (user_id, member_id) values (v_uid, v_member.id)
  on conflict (user_id) do update set member_id = excluded.member_id, updated_at = now();
  perform set_config('fam.m.member', v_member.id::text, true);
  insert into public.audit_log (household_id, actor_user_id, actor_member, actor_role, module_id, action, allowed, target_table, target_id, detail)
  values (v_inv.household_id, v_uid, v_member.id, v_member.role_id, 'members', 'edit', true, 'members', v_member.id::text,
          jsonb_build_object('invite_accepted', true, 'replaced_account', v_old is not null));
  return jsonb_build_object('ok', true, 'household_id', v_inv.household_id, 'member_id', v_member.id, 'display_name', v_member.display_name);
end $$;

-- The answer to an account in no home names the way in that works.
create or replace function public.me() returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_member public.members;
  v_preview boolean := coalesce(auth.jwt()->>'preview_member', '') <> '';
begin
  if auth.uid() is null and not v_preview then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in', 'message', 'Sign in first.');
  end if;
  if not v_preview then perform public.link_current_user(); end if;
  select * into v_member from public.members where id = public.current_member_id() and is_active;
  if v_member.id is null then
    -- The device named a home this account is not in (removed from it, or it was deleted) while it is in others.
    if not v_preview and private.header_home() is not null and jsonb_array_length(public.my_homes()) > 0 then
      return jsonb_build_object('ok', false, 'error', 'not_in_home',
        'message', 'This device was showing a home you are no longer in. Pick one of your homes to carry on.',
        'homes', public.my_homes());
    end if;
    return jsonb_build_object('ok', false, 'error', 'no_member',
      'message', 'You are not in a home yet. Start your home, or ask the admin of your family''s home for an invite link.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'preview', v_preview,
    'platform', v_member.household_id = private.platform_home(),
    'homes', jsonb_array_length(public.my_homes()),
    'member', to_jsonb(v_member),
    'role', (select to_jsonb(r) from public.roles r where r.id = v_member.role_id),
    'permissions', (
      select coalesce(jsonb_object_agg(s.module_id, s.acts), '{}'::jsonb)
      from (select module_id, jsonb_object_agg(action, allowed) as acts
            from public.permissions where role_id = v_member.role_id group by module_id) s),
    'presence', (select to_jsonb(p) from public.current_presence(v_member.id) p where p.id is not null),
    'work_days', (select coalesce(jsonb_agg(weekday order by weekday), '[]'::jsonb) from public.work_schedules where member_id = v_member.id),
    'household', (select to_jsonb(h) from public.household h where h.id = v_member.household_id),
    'subjects', private.subject_names()
  );
end $$;

-- ---------------------------------------------------------------------------
-- 4. At most 3 homes started by one account (and 3 in a day), and 10 a day by everyone
-- ---------------------------------------------------------------------------
create table if not exists private.home_makers (
  household_id uuid primary key references public.household (id) on delete cascade,
  user_id uuid not null,
  made_at timestamptz not null default now()
);
create index if not exists home_makers_user_idx on private.home_makers (user_id);
revoke all on table private.home_makers from public, anon, authenticated, service_role, app_rls;
-- Homes made before this migration, from household_create's own audit row (written by the
-- function, as the member it made, in the home it made).
insert into private.home_makers (household_id, user_id, made_at)
select distinct on (h.id) h.id, a.actor_user_id, a.at
  from public.audit_log a
  join public.household h on h.id::text = a.target_id and a.household_id = h.id
  join public.members m on m.id = a.actor_member and m.user_id = a.actor_user_id and m.household_id = h.id
 where a.module_id = 'members' and a.action = 'add' and a.allowed and a.target_table = 'household'
   and a.detail->>'created' = 'true'
 order by h.id, a.at
on conflict (household_id) do nothing;

-- Every home started, kept when the home is deleted (no reference to it): what the day's
-- limits count (everyone's 10, one account's 3), so deleting a home and making it again
-- does not free a place.
create table if not exists private.home_starts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  made_at timestamptz not null default now()
);
create index if not exists home_starts_made_idx on private.home_starts (made_at);
revoke all on table private.home_starts from public, anon, authenticated, service_role, app_rls;
insert into private.home_starts (user_id, made_at)
select user_id, made_at from private.home_makers
 where not exists (select 1 from private.home_starts);

create or replace function public.household_create(p_name text, p_timezone text, p_child_name text, p_child_birth_date date default null, p_child_sex text default null, p_display_name text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_tz text := coalesce(nullif(btrim(p_timezone), ''), 'Asia/Dubai');
  v_home uuid;
  v_member uuid;
  v_child uuid;
  v_max constant integer := 3;
  v_mine_day_max constant integer := 3;
  v_day_max constant integer := 10;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'not_signed_in', 'message', 'Sign in first.'); end if;
  if private.preview_member_id() is not null then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  perform pg_advisory_xact_lock(hashtext('household_create'));
  perform public.link_current_user();
  if nullif(btrim(p_name), '') is null then return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Give the home a name.'); end if;
  if nullif(btrim(p_child_name), '') is null then return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'What is the baby called?'); end if;
  if not exists (select 1 from pg_timezone_names where name = v_tz) then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'That timezone is not one I know.');
  end if;
  if p_child_sex is not null and p_child_sex not in ('Girl', 'Boy') then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Girl or Boy, or leave it out.');
  end if;
  -- The homes this account started that still exist (migration 7097).
  if (select count(*) from private.home_makers where user_id = v_uid) >= v_max then
    return jsonb_build_object('ok', false, 'error', 'too_many_homes',
      'message', 'One account can start up to 3 homes, and you have started 3. To start another, delete one in Members, Home settings.');
  end if;
  -- The homes this account started in the last 24 hours, deleted ones included: starting and
  -- deleting, one account cannot take more than 3 of the day's places from everyone else.
  if (select count(*) from private.home_starts where user_id = v_uid and made_at > now() - interval '24 hours') >= v_mine_day_max then
    return jsonb_build_object('ok', false, 'error', 'too_many_yours_today',
      'message', 'One account can start 3 homes in a day, and you have started 3 today (a home you deleted still counts). Try again tomorrow.');
  end if;
  -- The homes everyone started in the last 24 hours, deleted ones included (the same for every account).
  if (select count(*) from private.home_starts where made_at > now() - interval '24 hours') >= v_day_max then
    return jsonb_build_object('ok', false, 'error', 'too_many_today',
      'message', 'Only 10 new homes can be started in a day, and today''s 10 are taken. Try again tomorrow.');
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;

  -- Only a deployment with nobody in it yet hands over its seeded home, and only a home with
  -- nothing in it: no child, no log (migration 6700).
  select h.id into v_home from public.household h
   where not exists (select 1 from public.members)
     and not exists (select 1 from public.care_subjects s where s.household_id = h.id)
     and not exists (select 1 from public.care_entries e where e.household_id = h.id)
   order by h.created_at limit 1;
  if v_home is not null then
    update public.household set name = btrim(p_name), timezone = v_tz, updated_at = now() where id = v_home;
  else
    insert into public.household (name, timezone) values (btrim(p_name), v_tz) returning id into v_home;
  end if;
  insert into private.home_makers (household_id, user_id) values (v_home, v_uid)
  on conflict (household_id) do update set user_id = excluded.user_id, made_at = now();
  insert into private.home_starts (user_id) values (v_uid);
  perform private.seed_home(v_home);
  insert into public.members (household_id, user_id, email, display_name, role_id, relationship)
  values (v_home, v_uid, v_email, coalesce(nullif(btrim(p_display_name), ''), initcap(split_part(coalesce(v_email, 'me'), '@', 1))), 'admin', 'Parent')
  returning id into v_member;
  insert into public.presence (household_id, member_id, state_id, starts_on) values (v_home, v_member, 'lives_here', current_date);
  insert into public.care_subjects (household_id, module_id, kind, name, birth_date, profile, sort)
  values (v_home, 'lana', 'child', btrim(p_child_name), p_child_birth_date,
          jsonb_strip_nulls(jsonb_build_object('sex', p_child_sex, 'names', '{}'::jsonb, 'emergency_ambulance', private.ambulance_for_timezone(v_tz))), 10)
  returning id into v_child;
  insert into private.account_home (user_id, member_id) values (v_uid, v_member)
  on conflict (user_id) do update set member_id = excluded.member_id, updated_at = now();
  perform set_config('fam.m.member', v_member::text, true);
  perform private.audit_write('members', 'add', true, 'household', v_home::text, jsonb_build_object('created', true));
  return jsonb_build_object('ok', true, 'household_id', v_home, 'member_id', v_member, 'subject_id', v_child);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Signed out is nobody
-- ---------------------------------------------------------------------------
create or replace function private.audit_write(p_module text, p_action text, p_allowed boolean, p_target_table text default null, p_target_id text default null, p_detail jsonb default null, p_source text default 'rpc')
returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Nobody in a home and no preview: a signed-out call, or an account that is in no home (its
  -- row would land in the only home's log while there is one home). It leaves nothing in any log.
  if public.current_member_id() is null and private.preview_member_id() is null then return; end if;
  insert into public.audit_log
    (actor_user_id, actor_member, actor_role, module_id, action, allowed, source, target_table, target_id, detail)
  values
    (auth.uid(), public.current_member_id(), private.current_role_id(),
     p_module, p_action, p_allowed, p_source, p_target_table, p_target_id,
     case when private.preview_member_id() is not null
          then coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('preview_by', auth.jwt()->>'preview_by')
          else p_detail end);
end $$;

-- The row household_delete writes itself, once the home is gone, named no home and so took the
-- column's default: the only home, when the deletion left just one. An account that started a
-- home and deleted it left a row, with the name it chose, in that other home's log. The row
-- names no home now: it is kept, and shows in nobody's log. Nothing else in the function changes.
create or replace function public.household_delete(p_household_id uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_home public.household; v_me uuid; v_members integer; v_entries integer;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'not_signed_in', 'message', 'Sign in first.'); end if;
  if private.preview_member_id() is not null then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  select * into v_home from public.household where id = p_household_id;
  if v_home.id is null then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such home.'); end if;
  select id into v_me from public.members
   where household_id = p_household_id and user_id = auth.uid() and is_active and role_id = 'admin';
  if v_me is null then
    perform private.audit_write('members', 'delete', false, 'household', p_household_id::text, jsonb_build_object('delete_home', true));
    return private.denied('Only an admin of that home can delete it.');
  end if;
  if lower(btrim(coalesce(p_name, ''))) <> lower(btrim(v_home.name)) then
    return jsonb_build_object('ok', false, 'error', 'bad_name', 'message', 'Type the home''s name exactly as it is to delete it.');
  end if;
  if p_household_id = private.platform_home() then
    return jsonb_build_object('ok', false, 'error', 'platform',
      'message', 'This is the first home on elnunu; it holds what every home shares and cannot be deleted from the app.');
  end if;
  select count(*) into v_members from public.members where household_id = p_household_id;
  select count(*) into v_entries from public.care_entries where household_id = p_household_id;
  delete from public.household where id = p_household_id;
  -- The record of it names no home: the home is gone, and the column's default would file it
  -- in the only home left when there is just one.
  insert into public.audit_log (household_id, actor_user_id, actor_member, actor_role, module_id, action, allowed, target_table, target_id, detail)
  values (null, auth.uid(), v_me, 'admin', 'members', 'delete', true, 'household', p_household_id::text,
          jsonb_build_object('name', v_home.name, 'members', v_members, 'entries', v_entries));
  -- The files in the buckets are the server's to remove; this row is its work order, retried until done.
  insert into public.home_cleanups (household_id, name, requested_by)
  values (p_household_id, v_home.name, auth.uid())
  on conflict (household_id) do update set requested_at = now(), done_at = null, attempts = 0, last_error = null;
  perform set_config('fam.m.member', '', true);
  return jsonb_build_object('ok', true, 'name', v_home.name, 'members', v_members, 'entries', v_entries);
end $$;

-- Nothing calls it since linking by e-mail went (member_save was its one caller).
drop function if exists private.auth_user_id_by_email(text);

-- Every definer function in public that anon may run, but the invite page's: taken from anon
-- and public, and given back to the signed-in role, the server and app_rls where they had it.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig,
           has_function_privilege('authenticated', p.oid, 'execute') as signed_in,
           has_function_privilege('service_role', p.oid, 'execute') as server,
           has_function_privilege('app_rls', p.oid, 'execute') as app
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.proname <> 'member_invite_peek'
       and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.signed_in then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.server then execute format('grant execute on function %s to service_role', f.sig); end if;
    if f.app then execute format('grant execute on function %s to app_rls', f.sig); end if;
  end loop;
end $$;

-- And a function a later migration makes in public is not handed to anon: Supabase's default
-- for what postgres makes there gave anon EXECUTE on each one, so "revoke ... from public"
-- alone left it open to the signed-out. (PUBLIC's own built-in grant stays: a new function
-- still needs its "revoke execute ... from public".)
alter default privileges for role postgres in schema public revoke execute on functions from anon;
