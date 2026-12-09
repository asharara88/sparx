-- A password step on the join page, and a start code for new homes (December 2026).
--
-- Two ways in were left after migration 7097.
-- 1. Pre-registration. With "Confirm email" off, a stranger can sign up first with the e-mail
--    of someone a family invites, and choose a password. When she later signs in another way
--    (Google, an e-mail link, a reset link) she lands on that same account, and his password
--    still works on it: he signs in as her, in her home. The cure is a rule, checked where a
--    person gets into a home: the request must show she knows the account's password, or the
--    account must have none.
-- 2. Anyone with an account could start homes: four accounts took the day's 10 starts. A new
--    home now needs a start code, made by an admin of the first home (Members, Home settings,
--    Start codes), good once, for seven days. The code is never stored, only its sha256. The
--    limits of 7097 (3 kept, 3 a day per account, 10 a day for all) stay as a backstop.
--
-- The rule, private.password_proven(): signed in, and either
--   - the token's amr holds the method "password" (this session was opened by typing the
--     account's password: a password sign-in, or a sign-up that returned a session; the auth
--     server writes amr from the session on every token, refreshes included), or
--   - the account has no password at all (Google, e-mail link, a placeholder made by the setup
--     script) and no other session is signed in to it: nobody can open a password session on
--     it, and nobody else (an anonymous sign-in that took her address, a linked sign-in) is in it.
--     The join page and the start form sign other sessions out before they ask.
-- The join page asks for a password when the rule fails, saves it (which signs every other
-- session out), and signs in with it: the stranger's password is gone and so are his sessions.
-- An access token already issued to him keeps working until it expires (an hour by default);
-- his refresh tokens are dead. Reads with it are not stopped here; the calls that hand out a
-- lasting place (an invite link, joining, starting a home, a start code, a phone's notifications)
-- check that the token's session still exists (private.session_alive), so he cannot turn that
-- hour into a seat.
--
-- Where the rule is checked: member_invite_accept, after every refusal that names the link
-- (a used or old link says so first); and household_create, for every caller but an active admin
-- of the first home (a home she starts is the other door into a home of her own, whether or not
-- she is in some other home already).
--
-- Order inside household_create: signed in, not a preview; the inputs; the start code, unless
-- exempt (none -> need_code; wrong, used, cancelled or older than a week -> bad_code, one
-- message); the password rule, unless a first-home admin; the three limits; then the home is made
-- and the code is marked used. A refusal before that writes nothing: no start is counted and the
-- code stays good. Exempt from the code: an active admin of the first home (a code they pass is
-- not spent), a deployment with nobody in it yet (its first account takes the seeded home), and
-- private.platform.start_code_needed set false by the database owner (no API role can).
--
-- The live home is untouched: its members are in it already (accept answers "already" before the
-- check), its placeholders have no password, and nobody there starts a home with these changes
-- unless they choose to (its admins need no code).

-- ---------------------------------------------------------------------------
-- The operator's switch, and the codes
-- ---------------------------------------------------------------------------
alter table private.platform add column if not exists start_code_needed boolean not null default true;

create table if not exists private.start_codes (
  id           uuid primary key default gen_random_uuid(),
  code_hash    bytea not null unique,                 -- sha256 of the tidied code; the code itself is never stored
  note         text check (note is null or char_length(note) <= 60),
  made_by      uuid references public.members (id) on delete set null,
  made_at      timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  cancelled_at timestamptz,
  used_at      timestamptz,
  used_by      uuid,                                  -- the account that started a home with it
  household_id uuid                                   -- the home it started; no reference, kept when the home goes
);
-- Hashes only. app_rls owns the three screen functions below, so it reads and writes the table;
-- nobody else may.
revoke all on table private.start_codes from public, anon, authenticated, service_role, app_rls;
grant select, insert, update on table private.start_codes to app_rls;

-- ---------------------------------------------------------------------------
-- The rule
-- ---------------------------------------------------------------------------
-- p_other_sessions_ok: only member_invite_peek passes true. It says whether the page shows the
-- password boxes; the page itself signs other sessions out before it joins (so a Google-only
-- person on two devices still joins in one tap), and accept then checks the strict rule.
create or replace function private.password_proven(p_other_sessions_ok boolean default false) returns boolean
language plpgsql stable security invoker set search_path = public as $$
declare v_amr jsonb := auth.jwt()->'amr';
begin
  if auth.uid() is null then return false; end if;
  -- amr is a list: of {"method": "password", "timestamp": ...} from the auth server, or of plain
  -- strings in tokens made another way. Either form counts.
  if jsonb_typeof(v_amr) = 'array' and exists (
       select 1 from jsonb_array_elements(v_amr) e
        where (jsonb_typeof(e) = 'string' and e #>> '{}' = 'password')
           or (jsonb_typeof(e) = 'object' and e->>'method' = 'password')) then
    return true;
  end if;
  -- No password on the account: nobody can sign in to it with one.
  if not coalesce((select coalesce(encrypted_password, '') = '' from auth.users where id = auth.uid()), false) then
    return false;
  end if;
  if p_other_sessions_ok then return true; end if;
  -- ... and nobody else is signed in to it. An account with no password can still be held by a
  -- stranger: an anonymous sign-in that then took her e-mail, or a sign-in he linked to it. His
  -- session is another session of this account. As session_alive does, a database where
  -- auth.sessions is missing or unreadable lets this through.
  begin
    return not exists (select 1 from auth.sessions s
                        where s.user_id = auth.uid() and s.id::text is distinct from auth.jwt()->>'session_id');
  exception when undefined_table or insufficient_privilege then
    return true;
  end;
end $$;
revoke execute on function private.password_proven(boolean) from public, anon, authenticated, service_role, app_rls;

-- The session this token was issued for still exists. Saving a password deletes every other
-- session, but a token already issued keeps working until it expires; the calls that hand out a
-- lasting place refuse it. A token with no session_id (made another way, as the tests do) and a
-- database with no auth.sessions, or none this owner may read, count as alive: this narrows a
-- window, it is not the lock (the password rule is).
create or replace function private.session_alive() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_sid text := auth.jwt()->>'session_id';
begin
  if v_sid is null or v_sid !~ '^[0-9a-fA-F-]{36}$' then return true; end if;
  return exists (select 1 from auth.sessions where id = v_sid::uuid);
exception when undefined_table or insufficient_privilege then
  return true;
end $$;
revoke execute on function private.session_alive() from public, anon, authenticated, service_role;
grant execute on function private.session_alive() to app_rls;

-- The open code with this text, locked until the transaction ends; null when there is none.
create or replace function private.start_code_open(p_code text) returns uuid
language plpgsql volatile security invoker set search_path = public as $$
declare v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); v_id uuid;
begin
  if char_length(v_code) <> 12 then return null; end if;
  select id into v_id from private.start_codes
   where code_hash = sha256(convert_to(v_code, 'UTF8'))
     and used_at is null and cancelled_at is null and expires_at > now()
   for update;
  return v_id;
end $$;
revoke execute on function private.start_code_open(text) from public, anon, authenticated, service_role, app_rls;

-- ---------------------------------------------------------------------------
-- Joining: the invite page says whether the password step is needed, and accept checks it
-- ---------------------------------------------------------------------------
create or replace function public.member_invite_peek(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_inv private.member_invites; v_member public.members; v_state text;
begin
  select * into v_inv from private.member_invites where token = p_token;
  if v_inv.token is null then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'That link is not one we sent.'); end if;
  select * into v_member from public.members where id = v_inv.member_id;
  v_state := case
    when v_member.id is null or not v_member.is_active then 'gone'
    when auth.uid() is not null and v_member.user_id = auth.uid() then 'joined'
    when v_inv.used_at is not null and v_inv.used_by is distinct from auth.uid() then 'used'
    when v_inv.expires_at < now() then 'expired'
    else 'open' end;
  return jsonb_build_object(
    'ok', true, 'state', v_state,
    'household_id', v_inv.household_id,
    'home', (select name from public.household where id = v_inv.household_id),
    'display_name', v_member.display_name,
    'role', (select label from public.roles where id = v_member.role_id),
    'invited_by', (select display_name from public.members where id = v_inv.created_by),
    'expires_at', v_inv.expires_at,
    -- Signed in, and accept would stop at the password rule: an open link, a place no account
    -- has signed in to, a caller not in that home yet, and a password this session did not prove.
    -- Other sessions of an account with no password do not show the boxes: the page signs them
    -- out before it joins.
    'need_password', auth.uid() is not null and v_state = 'open'
      and not exists (select 1 from public.members x where x.household_id = v_inv.household_id and x.user_id = auth.uid())
      and not (v_member.user_id is not null and private.user_signed_in(v_member.user_id))
      and not private.password_proven(true));
end $$;
revoke execute on function public.member_invite_peek(uuid) from public;
grant execute on function public.member_invite_peek(uuid) to anon, authenticated, service_role, app_rls;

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
  if not private.session_alive() then
    return jsonb_build_object('ok', false, 'error', 'session_ended', 'message', 'You were signed out. Sign in again, then open the link again.');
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
  -- Migration 7101: a password on this account that this session did not prove is not hers to
  -- trust (someone may have registered her address first). The page asks her to choose one.
  if not private.password_proven() then
    return jsonb_build_object('ok', false, 'error', 'password_first',
      'message', 'Choose your password on this page first. If you see no password boxes, reload the page.');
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
revoke execute on function public.member_invite_accept(uuid) from public, anon;
grant execute on function public.member_invite_accept(uuid) to authenticated, service_role, app_rls;

-- Making a link (migration 5300, unchanged but for the session check): a token whose session was
-- signed out (her password saved on the join page) cannot make a link for its holder to use.
create or replace function public.member_invite_create(p_member_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_member public.members; v_token uuid; v_expires timestamptz;
begin
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not private.session_alive() then
    return jsonb_build_object('ok', false, 'error', 'session_ended', 'message', 'You were signed out. Sign in again.');
  end if;
  if not public.has_permission('members', 'edit') then
    perform private.audit_write('members', 'edit', false, 'members', p_member_id::text, jsonb_build_object('invite', true));
    return private.denied();
  end if;
  select * into v_member from public.members where id = p_member_id and household_id = private.current_household_id();
  if v_member.id is null then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'No such member in this home.'); end if;
  if not v_member.is_active then return jsonb_build_object('ok', false, 'error', 'inactive', 'message', 'Make them active first.'); end if;
  -- One open link per member: the same link sent twice is the same link.
  select token, expires_at into v_token, v_expires from private.member_invites
   where member_id = p_member_id and used_at is null and expires_at > now() + interval '1 day'
   order by created_at desc limit 1;
  if v_token is null then
    insert into private.member_invites (member_id, household_id, created_by)
    values (p_member_id, v_member.household_id, public.current_member_id())
    returning token, expires_at into v_token, v_expires;
  end if;
  perform private.audit_write('members', 'edit', true, 'members', p_member_id::text, jsonb_build_object('invite', true));
  return jsonb_build_object('ok', true, 'token', v_token, 'expires_at', v_expires, 'display_name', v_member.display_name,
                            'signed_in', v_member.user_id is not null and private.user_signed_in(v_member.user_id));
end $$;
revoke execute on function public.member_invite_create(uuid) from public, anon;
grant execute on function public.member_invite_create(uuid) to authenticated, service_role;

-- A phone's notifications (migration 3600, unchanged but for the session check): a subscription
-- outlives the token that made it, so a signed-out session's token cannot add one and keep
-- hearing the home's news after its hour is up.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := public.current_member_id(); v_id uuid;
begin
  if v_me is null then return private.denied(); end if;
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not private.session_alive() then
    return jsonb_build_object('ok', false, 'error', 'session_ended', 'message', 'You were signed out. Sign in again.');
  end if;
  if coalesce(p_endpoint, '') = '' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then return jsonb_build_object('ok', false, 'error', 'bad_subscription'); end if;
  insert into public.push_subscriptions (member_id, endpoint, p256dh, auth, user_agent)
  values (v_me, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 200))
  on conflict (endpoint) do update set member_id = v_me, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, is_active = true, failed_at = null
  returning id into v_id;
  perform private.audit_write('members', 'edit', true, 'push_subscriptions', v_id::text, jsonb_build_object('member', v_me));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.push_subscribe(text, text, text, text) owner to app_rls;
revoke execute on function public.push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Starting a home: a start code, and the password rule for someone in no home
-- ---------------------------------------------------------------------------
-- One function, a seventh argument with a default: calls by position with 3 to 6 arguments, and
-- calls by name without p_code, resolve as before. The six-argument one goes: kept beside it,
-- short calls would be ambiguous, and it would be a way to start a home with no code.
drop function if exists public.household_create(text, text, text, date, text, text);
create or replace function public.household_create(p_name text, p_timezone text, p_child_name text, p_child_birth_date date default null, p_child_sex text default null, p_display_name text default null, p_code text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_tz text := coalesce(nullif(btrim(p_timezone), ''), 'Asia/Dubai');
  v_home uuid;
  v_member uuid;
  v_child uuid;
  v_code uuid;
  v_max constant integer := 3;
  v_mine_day_max constant integer := 3;
  v_day_max constant integer := 10;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'error', 'not_signed_in', 'message', 'Sign in first.'); end if;
  if private.preview_member_id() is not null then
    return jsonb_build_object('ok', false, 'error', 'preview', 'message', 'Not while viewing the app as someone else.');
  end if;
  if not private.session_alive() then
    return jsonb_build_object('ok', false, 'error', 'session_ended', 'message', 'You were signed out. Sign in again.');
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
  -- The start code (migration 7101), unless the caller needs none.
  if coalesce((select start_code_needed from private.platform where one), true)
     and exists (select 1 from public.members)
     and not exists (select 1 from public.members m
                      where m.household_id = private.platform_home() and m.user_id = v_uid and m.is_active and m.role_id = 'admin') then
    if nullif(btrim(coalesce(p_code, '')), '') is null then
      return jsonb_build_object('ok', false, 'error', 'need_code',
        'message', 'Starting a home needs a start code. Ask the family who told you about elnunu for one.');
    end if;
    v_code := private.start_code_open(p_code);
    if v_code is null then
      return jsonb_build_object('ok', false, 'error', 'bad_code',
        'message', 'That start code did not work. It may be mistyped, used, or older than a week. Ask for a new one.');
    end if;
  end if;
  -- The account's password must be hers, as on the join page: for everyone but an active admin of
  -- the first home. Being in some home already is no proof: a stranger who registered her address
  -- can have put the account in a home of his own first.
  if not exists (select 1 from public.members m
                  where m.household_id = private.platform_home() and m.user_id = v_uid and m.is_active and m.role_id = 'admin')
     and not private.password_proven() then
    return jsonb_build_object('ok', false, 'error', 'password_first', 'message', 'Choose your password first, then your home is made.');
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
  if v_code is not null then
    update private.start_codes set used_at = now(), used_by = v_uid, household_id = v_home where id = v_code;
  end if;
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
revoke execute on function public.household_create(text, text, text, date, text, text, text) from public, anon;
grant execute on function public.household_create(text, text, text, date, text, text, text) to authenticated, service_role, app_rls;

-- ---------------------------------------------------------------------------
-- The Start codes screen: an admin of the first home makes, lists and cancels codes
-- ---------------------------------------------------------------------------
create or replace function public.start_code_create(p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_abc constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  -- 32 signs, none that reads as another
  v_bytes bytea;
  v_code text;
  v_id uuid;
  v_expires timestamptz;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not private.session_alive() then
    return jsonb_build_object('ok', false, 'error', 'session_ended', 'message', 'You were signed out. Sign in again.');
  end if;
  if not (private.is_admin() and private.current_household_id() = private.platform_home()) then
    perform private.audit_write('members', 'add', false, 'start_codes', null);
    return private.denied('Only an admin of the first home makes start codes.');
  end if;
  if char_length(v_note) > 60 then v_note := left(v_note, 60); end if;
  if (select count(*) from private.start_codes where used_at is null and cancelled_at is null and expires_at > now()) >= 10 then
    return jsonb_build_object('ok', false, 'error', 'too_many_open', 'message', '10 codes are waiting to be used. Cancel one first.');
  end if;
  for attempt in 1..5 loop
    -- 12 signs of 32: 60 bits. 256 is a multiple of 32, so each byte gives each sign the same chance.
    v_bytes := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
    v_code := '';
    for i in 0..11 loop
      v_code := v_code || substr(v_abc, get_byte(v_bytes, i) % 32 + 1, 1);
    end loop;
    begin
      insert into private.start_codes (code_hash, note, made_by)
      values (sha256(convert_to(v_code, 'UTF8')), v_note, public.current_member_id())
      returning id, expires_at into v_id, v_expires;
      exit;
    exception when unique_violation then
      v_id := null;
    end;
  end loop;
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'try_again', 'message', 'Could not make a code. Try again.'); end if;
  perform private.audit_write('members', 'add', true, 'start_codes', v_id::text);
  return jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires,
    'code', substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4));
end $$;
alter function public.start_code_create(text) owner to app_rls;
revoke execute on function public.start_code_create(text) from public, anon;
grant execute on function public.start_code_create(text) to authenticated, service_role;

create or replace function public.start_code_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if private.preview_member_id() is not null then return private.denied('Not while viewing the app as someone else.'); end if;
  if not (private.is_admin() and private.current_household_id() = private.platform_home()) then
    return private.denied('Only an admin of the first home sees start codes.');
  end if;
  return jsonb_build_object('ok', true, 'codes', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'note', c.note, 'made_by', m.display_name, 'made_at', c.made_at,
                                        'expires_at', c.expires_at, 'used_at', c.used_at, 'state', c.state)
                     order by c.state <> 'open', case when c.state = 'open' then c.expires_at end, c.made_at desc)
      from (select s.*,
                   case when s.used_at is not null then 'used'
                        when s.cancelled_at is not null then 'cancelled'
                        when s.expires_at <= now() then 'expired'
                        else 'open' end as state
              from private.start_codes s
             order by (s.used_at is null and s.cancelled_at is null and s.expires_at > now()) desc,
                      case when s.used_at is null and s.cancelled_at is null and s.expires_at > now() then s.expires_at end,
                      s.made_at desc
             limit 8) c
      left join public.members m on m.id = c.made_by), '[]'::jsonb));
end $$;
alter function public.start_code_list() owner to app_rls;
revoke execute on function public.start_code_list() from public, anon;
grant execute on function public.start_code_list() to authenticated, service_role;

create or replace function public.start_code_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if private.read_only_preview() then return private.denied('Read only while viewing as someone else.'); end if;
  if not (private.is_admin() and private.current_household_id() = private.platform_home()) then
    perform private.audit_write('members', 'edit', false, 'start_codes', p_id::text);
    return private.denied('Only an admin of the first home cancels start codes.');
  end if;
  update private.start_codes set cancelled_at = now()
   where id = p_id and used_at is null and cancelled_at is null and expires_at > now()
  returning id into v_id;
  if v_id is null then return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'That code is used or gone already.'); end if;
  perform private.audit_write('members', 'edit', true, 'start_codes', v_id::text, jsonb_build_object('cancelled', true));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
alter function public.start_code_cancel(uuid) owner to app_rls;
revoke execute on function public.start_code_cancel(uuid) from public, anon;
grant execute on function public.start_code_cancel(uuid) to authenticated, service_role;
