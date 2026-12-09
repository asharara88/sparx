-- Two homes with more than one child (migration 7099), for the walk, screenshots and local play.
-- Each is made the way a family would make it: the parent starts the home through
-- household_create, adds the second child through subject_add, invites the other adult (who
-- joins through the link), and every entry goes through the app's own functions, signed in.
--
--   The twins' home: Maya (girl) and Adam (boy), born the same day about five months ago.
--     Sam, a parent; Rima, a family carer. Maya is asleep (a sleep timer running), Adam is awake.
--     Sam has Maya, Rima has Adam. The same vaccine visit is due for both (same birth date).
--     Adam alone has a medicine, with one dose given.
--   The siblings' home: Lila (girl, three years) and Zayd (boy, four months).
--     Rania, a parent; Huda, a family carer on the simple screen. Lila's day is saved (no
--     stored milk) and today's meals are planned for her; Zayd's milk is in the fridge, which
--     only 7099's milk_add allows (Lila, the first child, stores none).
--
-- Accounts, for the shot_as cookie:
--   00000000-0000-4000-8000-000000007100  Sam, the twins' parent
--   00000000-0000-4000-8000-000000007101  Rima, the twins' family carer
--   00000000-0000-4000-8000-000000007200  Rania, the siblings' parent
--   00000000-0000-4000-8000-000000007201  Huda, the siblings' carer on the simple screen
--
-- Load it after the migrations, 01_test_household.sql and demo_data.sql (and the toddler seeds,
-- if wanted): a home made before the test household exists would become the first home.
--   psql -d family_shots -v ON_ERROR_STOP=1 -f supabase/tests/kids_homes.sql
-- -v tz=<zone> puts both homes in that zone (Asia/Dubai if not given). Each home starts with
-- the parent's account, so 7097's limit on home starts counts two; both rows are aged 25 hours at
-- the end, so the seed leaves the day's count as it found it. Running it twice does nothing the
-- second time. CI loads it with the other seeds, so a migration that breaks it fails there.
\set ON_ERROR_STOP on
\set QUIET on
\if :{?tz}
\else
\set tz 'Asia/Dubai'
\endif
\o /dev/null
select set_config('seed.tz', :'tz', false);
-- These parents start their homes as sign-up does, without a start code (migration 7101): the
-- switch is turned off for this file and put back as it was at its end.
select set_config('seed.code_needed', (select start_code_needed::text from private.platform), false);
update private.platform set start_code_needed = false;

-- Who a request comes from is kept for its transaction (the member is cached in it), so each
-- call below is one statement, signed in as one account, as a request from that person's phone is.
create or replace function pg_temp.signed_in(p_account uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_account, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.ok(p_what text, r jsonb) returns jsonb language plpgsql as $$
begin
  if not coalesce((r->>'ok')::boolean, false) then raise exception '%: %', p_what, r; end if;
  return r;
end $$;

-- The active child of this account's home with this name.
create or replace function pg_temp.kid(p_account uuid, p_name text) returns uuid language sql as $$
  select s.id from public.care_subjects s join public.members m on m.household_id = s.household_id
   where m.user_id = p_account and s.is_active and s.kind = 'child' and s.name = p_name
$$;

create or replace function pg_temp.member(p_account uuid) returns uuid language sql as $$
  select id from public.members where user_id = p_account
$$;

-- One call of the app's, as this account; refused answers stop the seed.
create or replace function pg_temp.call(p_account uuid, p_what text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.signed_in(p_account);
  execute p_sql into r;
  execute 'reset role';
  return pg_temp.ok(p_what, r);
end $$;

-- A parent starts a home with its first child.
create or replace function pg_temp.start_home(p_account uuid, p_email text, p_home text, p_child text, p_days int, p_sex text, p_parent text)
returns void language plpgsql as $$
declare tz text := current_setting('seed.tz');
begin
  insert into auth.users (id, email) values (p_account, p_email) on conflict do nothing;
  perform pg_temp.signed_in(p_account);
  perform pg_temp.ok(p_home, public.household_create(p_home, tz, p_child, (now() at time zone tz)::date - p_days, p_sex, p_parent));
  execute 'reset role';
end $$;

-- The parent adds a child.
create or replace function pg_temp.add_child(p_account uuid, p_child text, p_days int, p_sex text) returns void language plpgsql as $$
declare tz text := current_setting('seed.tz');
begin
  perform pg_temp.signed_in(p_account);
  perform pg_temp.ok('add ' || p_child, public.subject_add(p_child, (now() at time zone tz)::date - p_days, p_sex));
  execute 'reset role';
end $$;

-- The links made below, from the parent's call to the new account's.
create temp table if not exists kid_links (account uuid primary key, token uuid not null);

-- A parent adds a member of the home and makes their link; the new account opens it, and turns
-- the simple screen on where asked.
create or replace function pg_temp.invite(p_parent uuid, p_account uuid, p_name text, p_relationship text) returns void language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.signed_in(p_parent);
  r := pg_temp.ok('add ' || p_name, public.member_save(null, p_name, null, 'family_carer', null, p_relationship, true));
  r := pg_temp.ok('link for ' || p_name, public.member_invite_create((r->>'id')::uuid));
  execute 'reset role';
  insert into kid_links (account, token) values (p_account, (r->>'token')::uuid);
end $$;
create or replace function pg_temp.accept(p_account uuid, p_email text, p_name text, p_simple boolean default false) returns void language plpgsql as $$
declare v_token uuid := (select token from kid_links where account = p_account);
begin
  insert into auth.users (id, email) values (p_account, p_email) on conflict do nothing;
  perform pg_temp.signed_in(p_account);
  perform pg_temp.ok(p_name || ' joins', public.member_invite_accept(v_token));
  if p_simple then perform pg_temp.ok(p_name || ' simple screen', public.me_prefs_save(null, true, null, false)); end if;
  execute 'reset role';
end $$;

-- An entry for a child, by this account: from p_from ago, ended p_to ago (null: still running,
-- or a plain entry with no end).
create or replace function pg_temp.log(p_account uuid, p_child text, p_type text, p_from interval, p_to interval, p_payload jsonb)
returns void language plpgsql as $$
begin
  perform pg_temp.signed_in(p_account);
  perform pg_temp.ok(p_child || ' ' || p_type,
    public.care_entry_log(pg_temp.kid(p_account, p_child), p_type, now() - p_from, now() - p_to, p_payload));
  execute 'reset role';
end $$;

-- ---------------------------------------------------------------------------
-- The twins' home
-- ---------------------------------------------------------------------------
select exists (select 1 from public.members where user_id = '00000000-0000-4000-8000-000000007100') as twins_there \gset
\if :twins_there
\o
\echo 'The twins'' home: already there, left alone'
\o /dev/null
\else
select pg_temp.start_home('00000000-0000-4000-8000-000000007100', 'twins@test.local', 'The twins'' home', 'Maya', 150, 'Girl', 'Sam');
select pg_temp.add_child('00000000-0000-4000-8000-000000007100', 'Adam', 150, 'Boy');
select pg_temp.invite('00000000-0000-4000-8000-000000007100', '00000000-0000-4000-8000-000000007101', 'Rima', 'Aunt');
select pg_temp.accept('00000000-0000-4000-8000-000000007101', 'twinscarer@test.local', 'Rima');
-- The last day, each twin its own: bottles, diapers and naps at different times.
select pg_temp.log('00000000-0000-4000-8000-000000007100', 'Maya', 'lana.feed',   '6 hours',             '5 hours 45 minutes', '{"method":"Bottle","milk":"Formula","amount_ml":150}');
select pg_temp.log('00000000-0000-4000-8000-000000007100', 'Maya', 'lana.sleep',  '5 hours 30 minutes',  '4 hours 15 minutes', '{"place":"Cot"}');
select pg_temp.log('00000000-0000-4000-8000-000000007100', 'Maya', 'lana.diaper', '4 hours',             null,                 '{"kind":"Wet"}');
select pg_temp.log('00000000-0000-4000-8000-000000007100', 'Maya', 'lana.feed',   '2 hours 30 minutes',  '2 hours 15 minutes', '{"method":"Bottle","milk":"Formula","amount_ml":160}');
select pg_temp.log('00000000-0000-4000-8000-000000007100', 'Maya', 'lana.diaper', '2 hours 10 minutes',  null,                 '{"kind":"Dirty"}');
select pg_temp.log('00000000-0000-4000-8000-000000007101', 'Adam', 'lana.feed',   '5 hours',             '4 hours 45 minutes', '{"method":"Bottle","milk":"Formula","amount_ml":140}');
select pg_temp.log('00000000-0000-4000-8000-000000007101', 'Adam', 'lana.diaper', '4 hours 40 minutes',  null,                 '{"kind":"Wet"}');
select pg_temp.log('00000000-0000-4000-8000-000000007101', 'Adam', 'lana.sleep',  '3 hours 30 minutes',  '1 hour 50 minutes',  '{"place":"Cot"}');
select pg_temp.log('00000000-0000-4000-8000-000000007101', 'Adam', 'lana.feed',   '1 hour 30 minutes',   '1 hour 15 minutes',  '{"method":"Bottle","milk":"Formula","amount_ml":150}');
select pg_temp.log('00000000-0000-4000-8000-000000007101', 'Adam', 'lana.diaper', '1 hour',              null,                 '{"kind":"Wet"}');
-- Maya is asleep now; Adam is awake.
select pg_temp.log('00000000-0000-4000-8000-000000007100', 'Maya', 'lana.sleep',  '40 minutes',          null,                 '{"place":"Cot"}');
-- Sam has Maya; Rima has Adam.
\set sam  '''00000000-0000-4000-8000-000000007100'''
\set rima '''00000000-0000-4000-8000-000000007101'''
select pg_temp.call(:sam, 'Sam has Maya', format('select public.custody_set(%L, %L)', pg_temp.kid(:sam, 'Maya'), pg_temp.member(:sam)));
select pg_temp.call(:rima, 'Rima has Adam', format('select public.custody_set(%L, %L)', pg_temp.kid(:rima, 'Adam'), pg_temp.member(:rima)));
-- A medicine for Adam alone, with one dose given three hours ago.
select pg_temp.call(:sam, 'medicine', format('select public.medicine_save(null, %L, %L, 6, %L, %L)',
  pg_temp.kid(:sam, 'Adam'), 'Paracetamol', '2.5 ml', 'For the fever after his vaccines'))->>'id' as adam_medicine \gset
select pg_temp.call(:sam, 'dose', format('select public.medicine_give(%L, %L, %L)', :'adam_medicine', '2.5 ml', now() - interval '3 hours'));
\o
\echo 'The twins'' home: Maya and Adam, Sam and Rima'
\o /dev/null
\endif

-- ---------------------------------------------------------------------------
-- The siblings' home
-- ---------------------------------------------------------------------------
select exists (select 1 from public.members where user_id = '00000000-0000-4000-8000-000000007200') as siblings_there \gset
\if :siblings_there
\o
\echo 'The siblings'' home: already there, left alone'
\o /dev/null
\else
select pg_temp.start_home('00000000-0000-4000-8000-000000007200', 'siblings@test.local', 'The siblings'' home', 'Lila', 1100, 'Girl', 'Rania');
-- Lila's day: milk as a drink, no nap, no diapers, no stored milk. Saved before the baby comes.
\set rania '''00000000-0000-4000-8000-000000007200'''
select pg_temp.call(:rania, 'Lila''s day', format('select public.subject_day_save(%L, %L)', pg_temp.kid(:rania, 'Lila'),
  '{"milk": "drink", "naps": 0, "diapers": "off", "stores_milk": false}'));
-- Today's meals, planned for Lila.
select pg_temp.call(:rania, 'Lila''s plan', format('select public.subject_meal_plan_save(%L, %L)', pg_temp.kid(:rania, 'Lila'),
  jsonb_build_object(to_char((now() at time zone current_setting('seed.tz'))::date, 'YYYY-MM-DD'), '[
    {"food": "Toast and egg", "which": "Breakfast"},
    {"food": "Rice and chicken", "which": "Lunch"},
    {"food": "Soup and bread", "which": "Dinner"}]'::jsonb)));
select pg_temp.add_child('00000000-0000-4000-8000-000000007200', 'Zayd', 120, 'Boy');
select pg_temp.invite('00000000-0000-4000-8000-000000007200', '00000000-0000-4000-8000-000000007201', 'Huda', 'Grandmother');
select pg_temp.accept('00000000-0000-4000-8000-000000007201', 'siblingssimple@test.local', 'Huda', true);
-- Zayd's milk in the fridge: Lila's day stores none, Zayd's does.
select pg_temp.call(:rania, 'Zayd''s milk', format('select public.milk_add(120, %L, %L, %L)', 'fridge', now() - interval '2 hours', 'For Zayd'));
select pg_temp.log('00000000-0000-4000-8000-000000007200', 'Lila', 'lana.meal',   '5 hours',             null,                 '{"food":"toast and egg","amount":"A full bowl","new_food":"No","allergen":"None"}');
select pg_temp.log('00000000-0000-4000-8000-000000007200', 'Zayd', 'lana.feed',   '4 hours',             '3 hours 45 minutes', '{"method":"Bottle","milk":"Breast milk","amount_ml":120}');
select pg_temp.log('00000000-0000-4000-8000-000000007200', 'Zayd', 'lana.diaper', '3 hours 40 minutes',  null,                 '{"kind":"Wet"}');
select pg_temp.log('00000000-0000-4000-8000-000000007201', 'Zayd', 'lana.sleep',  '3 hours',             '1 hour 30 minutes',  '{"place":"Cot"}');
select pg_temp.log('00000000-0000-4000-8000-000000007201', 'Zayd', 'lana.feed',   '1 hour',              '45 minutes',         '{"method":"Bottle","milk":"Breast milk","amount_ml":130}');
\o
\echo 'The siblings'' home: Lila and Zayd, Rania and Huda'
\o /dev/null
\endif

-- The two home starts leave the day's count as it was (7097 allows 10 a day).
update private.home_starts set made_at = made_at - interval '25 hours'
 where user_id in ('00000000-0000-4000-8000-000000007100', '00000000-0000-4000-8000-000000007200')
   and made_at > now() - interval '24 hours';
update private.platform set start_code_needed = current_setting('seed.code_needed')::boolean;
\o
