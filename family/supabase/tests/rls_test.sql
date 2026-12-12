-- ============================================================================
-- Step 1 verification, as SQL. Runs after the migrations against a database
-- that has an auth.users table and auth.uid() (Supabase, or the local stub).
-- Every "assert" raises on failure, so psql -v ON_ERROR_STOP=1 fails loudly.
-- ============================================================================
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

-- Give the five members an auth account each, linked to their rows as scripts/setup-household.mjs
-- links them (an e-mail alone links nothing since migration 7097).
update public.members set email = 'dana@test.local'  where id = '00000000-0000-4000-8000-000000000002' and email is null;
update public.members set email = 'wafa@test.local'  where id = '00000000-0000-4000-8000-000000000003' and email is null;
update public.members set email = 'luda@test.local'  where id = '00000000-0000-4000-8000-000000000004' and email is null;
update public.members set email = 'lilly@test.local' where id = '00000000-0000-4000-8000-000000000005' and email is null;
insert into auth.users (id, email)
select m.id, m.email from public.members m where m.email is not null and m.user_id is null
on conflict (email) do nothing;
update public.members m set user_id = m.id
 where m.email is not null and m.user_id is null and exists (select 1 from auth.users u where u.id = m.id);

-- helper: act as a member (session-level, like a request with their JWT)
create or replace function pg_temp.act_as(p_member uuid) returns void language plpgsql as $$
declare v_user uuid;
begin
  select user_id into v_user from public.members where id = p_member;
  if v_user is null then raise exception 'member % has no auth user (not linked)', p_member; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated')::text, false);
end $$;
create or replace function pg_temp.assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'ASSERT FAILED: %', p_msg; end if;
  raise notice 'ok  - %', p_msg;
end $$;
-- True when the statement raises (a policy refusal, a constraint): for checks that a write is refused.
create or replace function pg_temp.fails(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end $$;

select pg_temp.assert((select count(*) from public.members where user_id is not null) = 5, 'all five members linked to their auth users');
-- Migration 7101: a new home needs a start code, as migrated. The checks written before it start
-- homes the way they did, so the code is switched off here; the start-code section near the end
-- switches it on, and off again when it is done (so a section added after it runs as these do).
select pg_temp.assert((select start_code_needed from private.platform), 'starting a home needs a start code, as migrated (7101)');
update private.platform set start_code_needed = false;

\set mido  '''00000000-0000-4000-8000-000000000001'''
\set dana  '''00000000-0000-4000-8000-000000000002'''
\set wafa  '''00000000-0000-4000-8000-000000000003'''
\set luda  '''00000000-0000-4000-8000-000000000004'''
\set lilly '''00000000-0000-4000-8000-000000000005'''
\set lana  '''00000000-0000-4000-8000-00000000a001'''

-- The checks below are written for a child of about five months (a 3 h feed gap, play ideas for her
-- age and for the next band, the 4-month vaccines behind her). The test child has a fixed birth date,
-- 5 June 2026, so the suite used to depend on today's date: it would fail from 5 December 2026, when
-- the gap becomes 4 h, and again when the play ideas run out. Pin her age instead. Checks that need
-- another age set it themselves and put it back (see "the feed gap grows with age"). Her row is dated
-- the day before her birth, so she was in the home from birth: vaccines from before a family joined
-- are left out (migration 6500), and the checks below are about a family that was there throughout.
update public.care_subjects set birth_date = current_date - 160, created_at = now() - interval '161 days' where id = :lana;

-- ---------------------------------------------------------------- as Mido (admin)
-- On a Supabase project app_rls cannot use the auth schema (migration 4000's grant was a no-op
-- there: postgres holds USAGE on auth without the grant option). The local superuser did apply it,
-- which hid six failing functions until migration 4900. Take it away here so the suite runs under
-- the live condition.
revoke usage on schema auth from app_rls;

-- And the shared preview check works from an app_rls function even before anything has cached
-- the caller's identity (the cache is cleared first, then the check runs as app_rls).
select set_config('fam.m.preview', '', true);
set role app_rls;
select pg_temp.assert(private.read_only_preview() = false, 'read_only_preview() runs as app_rls with the auth schema out of reach');
reset role;

select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->>'ok' = 'true' and (public.me())#>>'{role,id}' = 'admin', 'Mido signs in as admin');
select pg_temp.assert((public.me()->'subjects'->0->>'night_from') ~ '^\d\d:\d\d' and (public.me()->'subjects'->0->>'night_to') ~ '^\d\d:\d\d', 'me() carries the child''s night window (migration 5000)');
select pg_temp.assert((public.custody_set(:lana, :dana))->>'ok' = 'true', 'Mido sets who has Lana (Dana)');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '2 hours', null, '{"method":"Bottle","amount_ml":120}', null, 'aaaaaaaa-0000-4000-8000-000000000001'))->>'ok' = 'true', 'Mido logs a feed');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '2 hours', null, '{"method":"Bottle","amount_ml":120}', null, 'aaaaaaaa-0000-4000-8000-000000000001'))->>'duplicate' = 'true', 'same client_id twice is idempotent (offline queue)');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now() - interval '90 minutes', now() - interval '30 minutes', '{"place":"Cot"}', null, null))->>'ok' = 'true', 'Mido logs a nap with an end time');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.medication', now() - interval '1 hour', null, '{"name":"Vitamin D drops","dose":"1 drop"}', null, null))->>'ok' = 'true', 'Mido logs medicine given');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.nope', now(), null, '{}', null, null))->>'error' = 'bad_type', 'an entry type that does not exist is rejected');
-- The latest feed, not today's list: logged two hours ago, it falls on yesterday between midnight and 2 am in Dubai.
select pg_temp.assert((public.home_summary())#>>'{last,lana.feed,by}' = 'Dana', 'entries attribute to whoever has Lana (Dana), not the logger');
select pg_temp.assert((public.home_summary())#>>'{last,lana.feed,next_due}' is not null, 'home summary computes next feed due');
select pg_temp.assert((public.home_summary())#>>'{custody,name}' = 'Dana', 'home summary shows who has Lana');
select pg_temp.assert(jsonb_array_length((public.household_today())->'members') = 5, 'admin sees all five members in household_today');
select pg_temp.assert((public.household_today())->'members' @> '[{"name":"Lilly","work_days":[0,2,3,5,6]}]', 'Lilly works Sun/Tue/Wed/Fri/Sat from data');
-- Change Lilly's working days from the UI path (no code change)
select pg_temp.assert((public.work_days_set(:lilly, array[1,2,3,4,5]::smallint[]))->>'ok' = 'true', 'Mido changes Lilly''s work days');
select pg_temp.assert((public.household_today())->'members' @> '[{"name":"Lilly","work_days":[1,2,3,4,5]}]', 'new work days visible immediately');
select pg_temp.assert((public.work_days_set(:lilly, array[0,2,3,5,6]::smallint[]))->>'ok' = 'true', 'and back again');
select pg_temp.assert((public.permission_set('admin', 'members', 'edit', false))->>'error' = 'lockout', 'an admin cannot lock their own role out of Members');
select pg_temp.assert((public.member_save(null, 'Test Helper', 'helper@test.local', 'home_carer', null, 'Temp', true))->>'ok' = 'true', 'Mido adds a member from the UI path');
select pg_temp.assert((public.audit_recent(50))->>'ok' = 'true', 'Mido can read the audit log');
select pg_temp.assert((public.job_runs_list())->>'ok' = 'true' and jsonb_array_length((public.job_runs_list())->'runs') = 0, 'and the nightly jobs'' record, empty before the first run');
select pg_temp.assert(pg_temp.fails('select * from public.job_runs'), 'the record itself is the server''s, not a member''s');
reset role;

-- ---------------------------------------------------------------- as Lilly (home carer)
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.me())#>>'{role,id}' = 'home_carer', 'Lilly signs in as home carer');
select pg_temp.assert((select count(*) from public.care_entries) = 0, 'Lilly: direct table read of Lana''s log returns no rows (RLS)');
select pg_temp.assert((select count(*) from public.care_entry_types where module_id = 'lana') = 0, 'Lilly: cannot even list Lana''s entry types');
select pg_temp.assert((public.home_summary())->>'error' = 'not_allowed', 'Lilly: home_summary is denied');
select pg_temp.assert((public.care_entries_list(:lana, now() - interval '1 day', now()))->>'error' = 'not_allowed', 'Lilly: care_entries_list is denied');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now(), null, '{}', null, null))->>'error' = 'not_allowed', 'Lilly: logging a feed is denied');
do $$ begin
  insert into public.care_entries (subject_id, module_id, type_id, logged_by)
  values ('00000000-0000-4000-8000-00000000a001', 'lana', 'lana.feed', '00000000-0000-4000-8000-000000000005');
  raise exception 'ASSERT FAILED: Lilly could insert into care_entries directly';
exception when insufficient_privilege then
  raise notice 'ok  - Lilly: direct insert into care_entries is blocked by RLS';
end $$;
select pg_temp.assert((select count(*) from public.members) = 1 and (select display_name from public.members) = 'Lilly', 'Lilly sees only herself in members');
select pg_temp.assert((public.audit_recent(10))->>'error' = 'not_allowed', 'Lilly cannot read the audit log');
select pg_temp.assert((public.job_runs_list())->>'error' = 'not_allowed', 'nor the nightly jobs'' record');
select pg_temp.assert((public.work_days_set(:lilly, array[1]::smallint[]))->>'error' = 'not_allowed', 'Lilly cannot change her own work days');
select pg_temp.assert((public.presence_set(:lilly, 'visiting_today', null, null, null))->>'ok' = 'true', 'Lilly can set her own presence');
select pg_temp.assert((public.presence_set(:mido, 'away', null, null, null))->>'error' = 'not_allowed', 'Lilly cannot set Mido''s presence');
select pg_temp.assert(public.has_permission('notes', 'add') and not public.has_permission('calendar', 'add'), 'Lilly: notes yes, calendar events no');
reset role;

-- ---------------------------------------------------------------- as Wafa (family carer)
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.me())#>>'{role,id}' = 'family_carer', 'Wafa signs in as family carer');
select pg_temp.assert((public.home_summary())->>'ok' = 'true', 'Wafa can see Lana''s home summary');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.diaper', now(), null, '{"kind":"Wet"}', null, null))->>'ok' = 'true', 'Wafa logs a diaper');
select pg_temp.assert(not public.has_permission('audit', 'view'), 'Wafa: audit log denied');
select pg_temp.assert(not public.has_permission('members', 'edit'), 'Wafa: cannot manage members');
select pg_temp.assert((public.work_days_set(:lilly, array[1]::smallint[]))->>'error' = 'not_allowed', 'Wafa cannot change work days');
select pg_temp.assert((public.custody_set(:lana, :wafa))->>'ok' = 'true', 'Wafa takes Lana (who-has-Lana toggle)');
select pg_temp.assert((public.home_summary())#>>'{custody,name}' = 'Wafa', 'custody now Wafa');
select pg_temp.assert((select count(*) from public.members) >= 5, 'Wafa sees the member directory (names for attribution)');
reset role;

-- ---------------------------------------------------------------- live permission change
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.permission_set('home_carer', 'lana', 'view', true))->>'ok' = 'true', 'Mido grants home_carer view on Lana (data change only)');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.home_summary())->>'ok' = 'true', 'Lilly can now see the summary — RLS follows the permission table live');
select pg_temp.assert((select count(*) from public.care_entries) > 0, 'Lilly: direct table read now returns rows');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.permission_set('home_carer', 'lana', 'view', false))->>'ok' = 'true', 'Mido revokes it again');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((select count(*) from public.care_entries) = 0, 'Lilly: denied again');
reset role;

-- ---------------------------------------------------------------- audit log shows the attempts
select pg_temp.assert(
  (select count(*) from public.audit_log a join public.members m on m.id = a.actor_member
    where m.display_name = 'Lilly' and a.module_id = 'lana' and a.allowed = false) >= 3,
  'audit log holds Lilly''s denied Lana attempts (summary, list, log)');
select pg_temp.assert(
  (select count(*) from public.audit_log a join public.members m on m.id = a.actor_member
    where m.display_name = 'Wafa' and a.module_id = 'members' and a.action = 'edit' and a.allowed = false) >= 1,
  'audit log holds Wafa''s denied members change');
select pg_temp.assert(
  (select count(*) from public.audit_log where module_id = 'lana' and action = 'add' and allowed) >= 4,
  'audit log holds the allowed writes with target ids');
select pg_temp.assert(
  (select count(*) from public.audit_log where target_table = 'permissions') = 2,
  'audit log holds the permission changes');


-- ================================================================ Step 2
-- ---------------------------------------------------------------- timers + milk source (Dana breastfeeds)
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.me())#>>'{member,breastfeeds}' = 'true', 'Dana is flagged as breastfeeding (data, not code)');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '20 minutes', null, '{"method":"Breast","side":"Left"}', null, null))->>'ok' = 'true', 'Dana starts a breastfeed timer (open entry)');
select pg_temp.assert(jsonb_array_length((public.home_summary())->'ongoing') >= 1, 'home summary lists the running timer');
select pg_temp.assert((public.care_entry_end((select (e->>'id')::uuid from jsonb_array_elements((public.home_summary())->'ongoing') e where e->>'type_id' = 'lana.feed' limit 1), now()))->>'ok' = 'true', 'Dana stops the timer');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now(), null, '{"method":"Bottle","milk":"Night pumped","amount_ml":90}', null, null))->>'ok' = 'true', 'a bottle feed carries the milk source');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.wake', now() - interval '10 minutes', null, '{}', null, null))->>'ok' = 'true', 'night wake-up timer starts');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.me())#>>'{member,breastfeeds}' = 'false', 'Wafa does not breastfeed: no breast option for her');
select pg_temp.assert((public.care_entry_end((select (e->>'id')::uuid from jsonb_array_elements((public.home_summary())->'ongoing') e where e->>'type_id' = 'lana.wake' limit 1), now()))->>'ok' = 'true', 'Wafa (editor) can end the wake-up timer Dana started');
reset role;

-- ---------------------------------------------------------------- calendar
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.calendar_save(null, 'Guests for dinner', 'guest', current_date + interval '2 days' + interval '19 hours', null, false, 'household', null, 'Four people', 'none', null))->>'ok' = 'true', 'Mido adds a guest day');
select pg_temp.assert((public.calendar_save(null, 'AC repair', 'contractor', current_date + interval '2 days' + interval '10 hours', null, false, 'household', null, null, 'none', null))->>'error' = 'guest_day', 'a contractor cannot be booked on a guest day');
select pg_temp.assert((public.calendar_save(null, 'AC repair', 'contractor', current_date + interval '3 days' + interval '10 hours', null, false, 'household', null, null, 'none', null))->>'ok' = 'true', 'contractor booked on another day');
select pg_temp.assert((public.calendar_save(null, 'Date night', 'plan', current_date + interval '4 days' + interval '20 hours', null, false, 'family', null, null, 'none', null))->>'ok' = 'true', 'Mido adds a family-only plan');
select pg_temp.assert((public.calendar_save(null, 'Bath time', 'routine', current_date + interval '18 hours', null, false, 'household', null, null, 'daily', (current_date + 30)))->>'ok' = 'true', 'a daily routine');
select pg_temp.assert(jsonb_array_length((public.calendar_list(current_date, current_date + 7))->'events') = 11, 'Mido sees 3 one-offs + 8 routine days in the next week');
select pg_temp.assert(((public.calendar_list(current_date, current_date))->'days'->0->>'date') = current_date::text, 'calendar days carry a plain date, not a timestamp');
select pg_temp.assert(((public.calendar_list(current_date, current_date))->'days'->0->'working') @> '["Lilly"]'::jsonb = (extract(dow from current_date)::int in (0,2,3,5,6)), 'calendar days show who works, from the schedule');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.calendar_list(current_date, current_date + 7))->'events') e where e->>'visibility' = 'family') = 0, 'Lilly never sees family-only events');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.calendar_list(current_date, current_date + 7))->'events') e where e->>'kind' in ('guest','contractor')) = 2, 'Lilly sees the guest day and the contractor visit');
select pg_temp.assert((public.calendar_save(null, 'x', 'event', now(), null, false, 'household', null, null, 'none', null))->>'error' = 'not_allowed', 'Lilly cannot add events');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.calendar_save(null, 'Luda visits', 'event', current_date + interval '1 day' + interval '12 hours', null, false, 'household', :luda, null, 'none', null))->>'ok' = 'true', 'Wafa adds an event');
select pg_temp.assert((public.calendar_remove((select (e->>'id')::uuid from jsonb_array_elements((public.calendar_list(current_date, current_date + 7))->'events') e where e->>'title' = 'Guests for dinner'))) ->>'error' = 'not_allowed', 'Wafa cannot remove Mido''s event');
reset role;

select pg_temp.assert(
  (select count(*) from public.audit_log where module_id = 'calendar' and not allowed) >= 2,
  'Step 2 denials are in the audit log');


-- ===========================================================================
-- Step 3: attachments
-- ===========================================================================
select pg_temp.act_as(:luda);
set role authenticated;
select pg_temp.assert((public.attachment_add('lana', 'care_entries', (select id from public.care_entries where type_id = 'lana.sleep' order by created_at limit 1), 'entries/x.jpg', null, null))->>'ok' = 'true', 'Luda (family carer) attaches a photo to a nap');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.attachment_add('lana', 'care_entries', (select id from public.care_entries where type_id = 'lana.sleep' order by created_at limit 1), 'entries/y.jpg', null, null))->>'ok' = 'false', 'Lilly (no view of the child yet) cannot');
reset role;


-- ============================================================================
-- Step 4: the assistant — audit of every agent call, private briefs
-- ============================================================================
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.me())#>>'{permissions,assistant,view}' = 'true', 'Wafa has the assistant');
select pg_temp.assert((public.me())#>>'{permissions,assistant,add}' = 'true', 'Wafa may ask it to log for her');
select pg_temp.assert((public.assistant_audit('ask', 'When did Lana last feed?', 'At 14:10 [entry:x]', '[{"name":"care_now","ok":true}]'::jsonb, '[]'::jsonb, '{"input_tokens":1200}'::jsonb, true))->>'ok' = 'true', 'Wafa''s question is audited');
select pg_temp.assert((public.assistant_brief_save(current_date, 'morning', 'Lana slept 6 h.', 'test-model', null))->>'ok' = 'true', 'Wafa''s morning brief is saved');
select pg_temp.assert((public.assistant_brief_save(current_date, 'morning', 'Lana slept 6 h 10 min.', 'test-model', null, '{"abc":{"href":"/entry/abc","label":"Sleep 19:40"}}'::jsonb))->>'ok' = 'true', 'saving again replaces it');
select pg_temp.assert((public.assistant_brief_get(current_date, 'morning'))#>>'{brief,content}' = 'Lana slept 6 h 10 min.', 'and she reads it back');
select pg_temp.assert((public.assistant_brief_get(current_date, 'morning'))#>>'{brief,refs,abc,label}' = 'Sleep 19:40', 'with the links its citations need');
select pg_temp.assert((select count(*) from (select 1 from public.assistant_briefs limit 1) x) = 1 and not exists (select 1 from information_schema.role_table_grants where table_name = 'assistant_briefs' and grantee = 'authenticated' and privilege_type = 'INSERT'), 'briefs are read-only from the client; writes go through the RPC');
select pg_temp.assert((public.assistant_brief_get(current_date, 'evening'))->'brief' = 'null'::jsonb, 'no evening digest yet');
select pg_temp.assert((public.assistant_brief_save(current_date, 'lunch', 'x', null, null))->>'error' = 'bad_kind', 'only the known kinds');
select pg_temp.assert((select count(*) from public.assistant_briefs) = 1, 'Wafa sees only her own brief rows');
reset role;

select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.me())#>>'{permissions,lana,view}' = 'false', 'Lilly cannot see Lana''s log (so her assistant gets no Lana tool)');
select pg_temp.assert((public.assistant_audit('ask', 'When did Lana last feed?', 'I cannot see Lana''s log.', '[]'::jsonb, '[]'::jsonb, null, true))->>'ok' = 'true', 'Lilly''s refused question is still audited');
select pg_temp.assert((select count(*) from public.assistant_briefs) = 0, 'Lilly cannot read Wafa''s brief');
select pg_temp.assert((public.assistant_brief_get(current_date, 'morning'))->'brief' = 'null'::jsonb, 'Lilly has no brief of her own yet');
reset role;

select pg_temp.assert(
  (select count(*) from public.audit_log where source = 'agent' and module_id = 'assistant' and action = 'ask') = 2,
  'two agent calls in the audit log, source agent');
select pg_temp.assert(
  (select detail->>'question' from public.audit_log where source = 'agent' and actor_member = :wafa order by at desc limit 1) = 'When did Lana last feed?',
  'the audit row keeps the question');
select pg_temp.assert(
  (select detail->'tools'->0->>'name' from public.audit_log where source = 'agent' and actor_member = :wafa order by at desc limit 1) = 'care_now',
  'and the tools it used');

-- Switch the assistant off for the home carer: the audit row records the denial.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.permission_set('home_carer', 'assistant', 'view', false))->>'ok' = 'true', 'Mido switches the assistant off for staff');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.assistant_audit('ask', 'hello', null, '[]'::jsonb, '[]'::jsonb, null, true))->>'error' = 'not_allowed', 'Lilly''s assistant is now refused');
select pg_temp.assert((public.assistant_brief_save(current_date, 'morning', 'x', null, null))->>'error' = 'not_allowed', 'and cannot save a brief');
reset role;
select pg_temp.assert(
  (select count(*) from public.audit_log where source = 'agent' and actor_member = :lilly and not allowed) >= 1,
  'the refusal is in the audit log');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.permission_set('home_carer', 'assistant', 'view', true))->>'ok' = 'true', 'and back on');
reset role;


-- ============================================================================
-- Step 6: suggestions, push, hub, household facts
-- ============================================================================
select pg_temp.act_as(:mido);
set role authenticated;
-- Shopping left the app (migrations 4400 and 4600): no card of a retired kind is made or left open.
select pg_temp.assert((public.suggestions_refresh())->>'ok' = 'true', 'refresh runs');
select pg_temp.assert(not exists (select 1 from public.suggestions where member_id = :mido and kind in ('reorder', 'request', 'ticket') and status in ('open', 'dismissed')), 'no reorder, request or ticket card is made or left open');
-- A plan draft: dismiss snoozes it, a fresh draft reopens it, approving chosen entries writes the calendar.
select pg_temp.assert((public.suggestion_put('reorder', 'x', 'x', null, null, '{}'))->>'error' = 'bad_kind', 'only plans can be put by the app');
select pg_temp.assert((public.suggestion_put('plan', 'plan:test', 'Plan for the week', 'Two things', '/calendar', jsonb_build_object('type', 'plan', 'entries', jsonb_build_array(
  jsonb_build_object('title', 'Dentist', 'kind', 'appointment', 'date', (current_date + 3)::text, 'time', '10:00', 'note', 'flea drops'),
  jsonb_build_object('title', 'Big shop', 'kind', 'plan', 'date', (current_date + 4)::text, 'time', null, 'note', null)))))->>'ok' = 'true', 'plan put');
select pg_temp.assert((select count(*) from public.suggestions where member_id = :mido and key = 'plan:test' and status = 'open') = 1, 'plan is open');
select pg_temp.assert((public.suggestion_decide((select id from public.suggestions where member_id = :mido and key = 'plan:test'), 'dismiss', 3, null))->>'status' = 'dismissed', 'dismiss a plan');
select pg_temp.assert((select snooze_until from public.suggestions where member_id = :mido and key = 'plan:test') = (now() at time zone (select timezone from public.household limit 1))::date + 3, 'dismissed plans snooze');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.suggestions_list())->'suggestions') x where x->>'key' = 'plan:test') = 0, 'a snoozed plan is not listed');
select pg_temp.assert((public.suggestion_put('plan', 'plan:test', 'Plan for the week', 'Two things', '/calendar', jsonb_build_object('type', 'plan', 'entries', jsonb_build_array(
  jsonb_build_object('title', 'Dentist', 'kind', 'appointment', 'date', (current_date + 3)::text, 'time', '10:00', 'note', 'flea drops'),
  jsonb_build_object('title', 'Big shop', 'kind', 'plan', 'date', (current_date + 4)::text, 'time', null, 'note', null)))))->>'ok' = 'true', 'a new draft reopens it');
select pg_temp.assert((public.suggestion_decide((select id from public.suggestions where member_id = :mido and key = 'plan:test'), 'approve', 7, '{"entries":[0]}'))->>'entries' = '1', 'approving with one entry ticked writes one');
select pg_temp.assert((public.suggestion_decide((select id from public.suggestions where member_id = :mido and key = 'plan:test'), 'approve', 7, null))->>'error' = 'decided', 'cannot decide twice');
select pg_temp.assert(exists (select 1 from public.calendar_events where title = 'Dentist' and kind = 'appointment'), 'the ticked entry is on the calendar');
select pg_temp.assert(not exists (select 1 from public.calendar_events where title = 'Big shop'), 'the unticked one is not');
-- Push: subscribe, status, unsubscribe; notifications are unique per key.
select pg_temp.assert((public.push_subscribe('https://push.example/abc', 'p256', 'auth', 'iPhone'))->>'ok' = 'true', 'subscribe a phone');
select pg_temp.assert((public.push_subscribe('https://push.example/abc', 'p256b', 'authb', 'iPhone'))->>'ok' = 'true' and (select count(*) from public.push_subscriptions where endpoint = 'https://push.example/abc') = 1, 'resubscribing the same endpoint updates it');
select pg_temp.assert((public.push_status())->>'phones' = '1', 'status shows one phone');
select pg_temp.assert((public.push_subscribe('', 'x', 'y', null))->>'error' = 'bad_subscription', 'empty subscription rejected');
select pg_temp.assert((public.push_unsubscribe('https://push.example/abc'))->>'ok' = 'true', 'unsubscribe');
select pg_temp.assert((public.push_status())->>'phones' = '0', 'no phones after unsubscribe');
reset role;
insert into public.notifications (member_id, kind, key, title) values (:mido, 'brief', 'brief:morning:2026-10-12', 'Morning');
select pg_temp.assert((select count(*) from public.notifications where member_id = :mido and key = 'brief:morning:2026-10-12') = 1, 'notification recorded');
do $$ begin
  insert into public.notifications (member_id, kind, key, title) values ('00000000-0000-4000-8000-000000000001', 'brief', 'brief:morning:2026-10-12', 'Morning again');
  raise exception 'duplicate notification was allowed';
exception when unique_violation then null; end $$;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((select count(*) from public.push_subscriptions) = 0 and (select count(*) from public.notifications) = 0, 'Lilly sees no one else''s subscriptions or notifications');
select pg_temp.assert((public.suggestions_refresh())->>'ok' = 'true' and (select count(*) from public.suggestions where member_id = :lilly and kind = 'reorder') = 0, 'Lilly gets no reorder suggestions either');
select pg_temp.assert((select count(*) from public.suggestions where member_id <> :lilly) = 0, 'suggestions are private');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
-- Household facts and routines.
select pg_temp.assert((public.household_save('Our home', 'Aim for 400 ml in the fridge.', 450))->>'ok' = 'true', 'admin saves household facts');
select pg_temp.assert(((public.me())->'household'->>'milk_target_ml')::int = 450 and (public.me())->'household'->>'notes' like 'Aim for%', 'me() carries the facts');
select pg_temp.assert((public.member_save(:dana, 'Dana', null, (select role_id from public.members where id = :dana), null, null, true, 'Works 9 to 5.'))->>'ok' = 'true', 'routine saved through member_save');
select pg_temp.assert((select routine from public.members where id = :dana) = 'Works 9 to 5.', 'routine stored');
select pg_temp.assert((public.member_save(:dana, 'Dana', null, (select role_id from public.members where id = :dana), null, null, true))->>'ok' = 'true', 'the seven-argument save still works');
select pg_temp.assert((select routine from public.members where id = :dana) = 'Works 9 to 5.', 'and keeps the routine');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.household_save('Hacked', null, 0))->>'error' = 'not_allowed', 'Lilly cannot change the household');
reset role;

-- ============================================================================
-- View as: Mido previews Lilly. Identity is Lilly, reads are Lilly's, writes are denied.
-- ============================================================================
create or replace function pg_temp.preview_as(p_admin uuid, p_member uuid) returns void language plpgsql as $$
declare v_user uuid;
begin
  select user_id into v_user from public.members where id = p_admin;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated',
    'preview_member', p_member, 'preview_by', v_user)::text, false);
end $$;
select pg_temp.preview_as(:mido, :lilly);
set role authenticated;
select pg_temp.assert(public.current_member_id() = :lilly, 'in preview the current member is Lilly');
select pg_temp.assert((public.me())->'member'->>'display_name' = 'Lilly' and ((public.me())->>'preview')::boolean, 'me() is Lilly and says preview');
select pg_temp.assert(not public.has_permission('lana', 'view'), 'Lilly cannot see Lana, so neither can the preview');
select pg_temp.assert(public.has_permission('chat', 'view'), 'a view Lilly has is allowed in preview');
select pg_temp.assert(not public.has_permission('notes', 'add'), 'an add Lilly has is still denied in preview');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":60}', null, null))->>'error' = 'not_allowed', 'writes are denied in preview');
select pg_temp.assert((select count(*) from public.members) = 1 and (select display_name from public.members limit 1) = 'Lilly', 'the members directory is Lilly''s view');
reset role;
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :lilly and not allowed and detail->>'preview_by' = (select user_id::text from public.members where id = :mido)), 'the denied write is audited as Lilly with preview_by Mido');
-- A forged preview without preview_by is ignored.
select set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.members where id = :mido), 'role', 'authenticated', 'preview_member', :lilly)::text, false);
set role authenticated;
select pg_temp.assert(public.current_member_id() = :mido, 'preview_member without preview_by is ignored');
reset role;

-- ---------------------------------------------------------------------------
-- Adoptions (migration 1300): prefs, notes, attendance, milk, routines, chats
-- ---------------------------------------------------------------------------
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.me_prefs_save('ar', true, null, false))->>'ok' = 'true', 'Wafa sets Arabic and simple mode');
select pg_temp.assert((select lang = 'ar' and simple_mode from public.members where id = :wafa), 'prefs are stored on her row');
select pg_temp.assert((public.me_prefs_save('xx', null, null, false))->>'error' = 'bad_lang', 'unknown language rejected');
select pg_temp.assert((public.member_photo_save(:mido, 'members/x.jpg'))->>'error' = 'not_allowed', 'Wafa cannot set Mido''s photo');
select pg_temp.assert((public.note_save(null, 'Lana liked the pear today'))->>'ok' = 'true', 'Wafa writes a note');
select pg_temp.assert((public.note_save(null, 'Only for me', true))->>'ok' = 'true', 'Wafa writes a private note');
select pg_temp.assert(jsonb_array_length((public.notes_list())->'notes') >= 2, 'Wafa sees both of her notes');
reset role;
select pg_temp.act_as(:luda);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.notes_list())->'notes') n where n->>'body' = 'Only for me') = 0, 'Luda never sees Wafa''s private note');
select pg_temp.assert((public.note_save((select id from public.notes where body = 'Lana liked the pear today'), 'edited'))->>'error' = 'not_allowed', 'Luda cannot edit Wafa''s note');
select pg_temp.assert((public.note_remove((select id from public.notes where body = 'Lana liked the pear today')))->>'error' = 'not_allowed', 'Luda cannot remove Wafa''s note');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.note_save((select id from public.notes where body = 'Lana liked the pear today'), 'Lana liked the pear', false, true))->>'ok' = 'true', 'an admin edits and pins any note');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.notes_list())->'notes') n where n->>'body' = 'Only for me') = 0, 'even an admin does not see a private note');
reset role;

select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.attendance_toggle())->>'state' = 'in', 'Lilly checks in');
select pg_temp.assert(jsonb_array_length((public.attendance_today())->'open') = 1, 'she shows as here');
select pg_temp.assert((public.attendance_toggle(:mido))->>'error' = 'not_allowed', 'Lilly cannot check Mido in');
select pg_temp.assert((public.milk_list())->>'error' = 'not_allowed', 'Lilly cannot see the milk stash');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.attendance_toggle())->>'state' = 'out', 'Lilly checks out');
reset role;

select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.milk_add(120, 'fridge', now() - interval '5 hours', null))->>'ok' = 'true', 'Dana puts 120 ml in the fridge');
select pg_temp.assert((public.milk_add(150, 'freezer', now() - interval '20 days', null))->>'ok' = 'true', 'and 150 ml in the freezer');
select pg_temp.assert((public.milk_add(90, 'fridge', now() - interval '5 days', null))->>'ok' = 'true', 'an old bottle');
select pg_temp.assert(((public.milk_list())->>'fridge_ml')::int = 120 and ((public.milk_list())->>'freezer_ml')::int = 150, 'totals count only milk still good');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.milk_list())->'bottles') b where (b->>'expired')::boolean) = 1, 'the 5-day-old bottle is flagged expired');
select pg_temp.assert((public.milk_move((select id from public.milk_bottles where amount_ml = 150), 'fridge'))->>'ok' = 'true', 'thaw the frozen one');
select pg_temp.assert((public.milk_move((select id from public.milk_bottles where amount_ml = 150), 'freezer'))->>'error' = 'no_refreeze', 'thawed milk cannot go back');
select pg_temp.assert((public.milk_move((select id from public.milk_bottles where amount_ml = 120), 'used'))->>'ok' = 'true', 'a bottle is used up');
select pg_temp.assert(((public.milk_list())->>'fridge_ml')::int = 150, 'the thawed bottle is now the fridge total');
reset role;

select pg_temp.act_as(:luda);
set role authenticated;
select pg_temp.assert((public.ask_chat_save(null, 'About naps', '[{"role":"user","text":"hi"}]'::jsonb))->>'ok' = 'true', 'Luda saves a chat');
select pg_temp.assert((select count(*) from public.ask_chats) = 1, 'she sees her own chat');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select count(*) from public.ask_chats) = 0, 'Mido does not see Luda''s chat');
select pg_temp.assert((public.household_save(null, null, null, 150))->>'ok' = 'true', 'bottle interval saved');
select pg_temp.assert((select bottle_interval_min from public.household) = 150, 'household carries it');
reset role;

-- Finishing (migration 1400): work hours, large text, bag, entry types
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.work_days_set(:dana, '{1,2,3,4,5}'::smallint[], '08:30'::time, '17:30'::time))->>'ok' = 'true', 'Dana''s work days and hours saved');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.household_today())->'members') m where m->>'name' = 'Dana' and m->>'work_from' = '08:30:00') = 1, 'household_today carries her hours');
select pg_temp.assert((public.entry_type_save(null, 'lana', 'bath', 'Bath', null, null, 90, false, null, '[]'::jsonb, false, true))->>'ok' = 'true', 'an admin adds an entry type');
select pg_temp.assert((select label from public.care_entry_types where id = 'lana.bath') = 'Bath', 'it exists');
select pg_temp.assert((public.entry_type_save('lana.bath', 'lana', 'bath', 'Bath time', null, null, 90, false, null, '[]'::jsonb, false, false))->>'ok' = 'true', 'and switches it off');
select pg_temp.assert((public.entry_type_save(null, 'lana', 'Bad Key', 'x'))->>'error' = 'bad_key', 'bad keys rejected');
select pg_temp.assert((public.entry_type_save('lana.feed', 'lana', 'feed', 'Feed', null, null, 10, false, 180, (select fields from public.care_entry_types where id = 'lana.feed'), true, true))->>'ok' = 'true' and (select color from public.care_entry_types where id = 'lana.feed') = '#2563eb', 'editing a type without a colour keeps its colour');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.me_large_text_set(true))->>'ok' = 'true', 'Wafa turns on large text');
select pg_temp.assert((public.bag_toggle('00000000-0000-4000-8000-00000000d001', true))->>'ok' = 'true', 'Wafa ticks the diapers');
select pg_temp.assert((select checked from public.bag_items where id = '00000000-0000-4000-8000-00000000d001'), 'ticked');
select pg_temp.assert((public.bag_reset())->>'ok' = 'true', 'and resets the bag');
select pg_temp.assert((select count(*) from public.bag_items where checked) = 0, 'everything unticked');
select pg_temp.assert((public.entry_type_save(null, 'lana', 'swim', 'Swim'))->>'error' = 'not_allowed', 'Wafa cannot add entry types');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((select count(*) from public.bag_items) = 0, 'Lilly does not see the bag');
reset role;

-- Perf (migration 1600): cached answers never leak across identities (each statement is its own transaction here)
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert(not public.has_permission('lana', 'view') and public.current_member_id() = :lilly, 'Lilly: no Lana, correct identity');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(public.has_permission('lana', 'view') and public.current_member_id() = :mido, 'Mido right after Lilly: Lana visible, correct identity');
select pg_temp.assert((select count(*) from (select public.has_permission('lana', 'view') from generate_series(1, 2000)) x where has_permission) = 2000, '2000 permission checks in one statement');
reset role;

-- Family chat (migration 1700): everyone posts, deletes their own; admin deletes any; assistant on for all
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.me())#>>'{permissions,chat,view}' = 'true' and (public.me())#>>'{permissions,chat,add}' = 'true', 'Lilly can read and post in the family chat');
select pg_temp.assert((public.me())#>>'{permissions,assistant,view}' = 'true', 'the assistant is on for Lilly again');
select pg_temp.assert((public.me())#>>'{permissions,photos,add}' = 'true', 'and she can add photos');
select pg_temp.assert((public.chat_send('Lana is asleep, going to the shop', null))->>'ok' = 'true', 'Lilly posts a message');
select pg_temp.assert((public.chat_send('', 'chat/0d1f7a1e-6b0e-4e21-9d6a-5a0a2b6c7d8e.jpg'))->>'ok' = 'true', 'and a photo on its own');
select pg_temp.assert((public.chat_send('', null))->>'error' = 'empty', 'but not nothing');
select pg_temp.assert((public.chat_send('x', '../etc/passwd'))->>'error' = 'bad_photo', 'and not a photo outside the chat folder');
select pg_temp.assert(jsonb_array_length((public.chat_list())->'messages') = 2, 'she sees both');
select pg_temp.assert((select bool_and((x->>'mine')::boolean) from jsonb_array_elements((public.chat_list())->'messages') x), 'both are hers');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.chat_send('Thank you Lilly', null))->>'ok' = 'true', 'Wafa replies');
select pg_temp.assert((public.chat_remove((select id from public.family_messages where body like 'Lana is asleep%')))->>'error' = 'not_allowed', 'Wafa cannot delete Lilly''s message');
select pg_temp.assert((public.chat_remove((select id from public.family_messages where body = 'Thank you Lilly')))->>'ok' = 'true', 'but can delete her own');
select pg_temp.assert(jsonb_array_length((public.chat_list())->'messages') = 2, 'two left');
select pg_temp.assert((select author_name from (select x->>'author_name' as author_name from jsonb_array_elements((public.chat_list())->'messages') x limit 1) y) = 'Lilly', 'with the author''s name');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.chat_remove((select id from public.family_messages where body like 'Lana is asleep%')))->>'ok' = 'true', 'Mido can delete anyone''s message');
select pg_temp.assert(jsonb_array_length((public.chat_list())->'messages') = 1, 'one left');
select pg_temp.assert(not exists (select 1 from information_schema.role_table_grants where table_name = 'family_messages' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')), 'chat writes go through the RPCs');
reset role;

-- Vaccines (migration 1800): UAE schedule from the birth date, record and undo, due list and permissions
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.vaccines_list(:lana))->>'ok' = 'true', 'Wafa sees Lana''s vaccine book');
select pg_temp.assert(jsonb_array_length((public.vaccines_list(:lana))->'items') = 22, '22 schedule lines on the NMC card');
select pg_temp.assert((select x->>'due_on' from jsonb_array_elements((public.vaccines_list(:lana))->'items') x where x->>'id' = 'hexa_2') = ((select birth_date from public.care_subjects where id = :lana) + 122)::text, '4-month dose due 122 days after birth');
select pg_temp.assert((select x->>'status' from jsonb_array_elements((public.vaccines_list(:lana))->'items') x where x->>'id' = 'hpv_1') = 'upcoming', 'HPV is years away');
select pg_temp.assert((public.vaccine_record(:lana, 'bcg_1', (select birth_date from public.care_subjects where id = :lana), 'Hospital', null, null))->>'ok' = 'true', 'Wafa records BCG at birth');
select pg_temp.assert((public.vaccine_record(:lana, 'hexa_1', (select birth_date from public.care_subjects where id = :lana) + 60, 'Clinic', 'AB12', null))->>'ok' = 'true', 'and the first 6-in-1');
select pg_temp.assert((public.vaccine_record(:lana, 'hexa_1', (select birth_date from public.care_subjects where id = :lana) + 61, null, null, 'corrected'))->>'ok' = 'true', 'recording again corrects the date');
select pg_temp.assert((select count(*) from public.vaccinations where subject_id = :lana and schedule_id = 'hexa_1' and deleted_at is null) = 1, 'still one live row');
select pg_temp.assert((select x#>>'{given,batch}' from jsonb_array_elements((public.vaccines_list(:lana))->'items') x where x->>'id' = 'hexa_1') = 'AB12', 'batch kept when not resent');
select pg_temp.assert((public.vaccine_record(:lana, 'hexa_1', current_date + 5, null, null, null))->>'error' = 'bad_date', 'not in the future');
select pg_temp.assert((public.vaccine_record(:lana, 'nope', current_date, null, null, null))->>'error' = 'bad_schedule', 'not off the schedule');
select pg_temp.assert((select x->>'status' from jsonb_array_elements((public.vaccines_list(:lana))->'items') x where x->>'id' = 'bcg_1') = 'given', 'BCG shows as given');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine' and x->>'visit' = 'Birth') = 1, 'birth visit still due (hepatitis B not recorded)');
select pg_temp.assert((select x->>'count' from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine' and x->>'visit' = 'Birth') = '1', 'with one dose outstanding');
select pg_temp.assert((public.vaccine_unrecord((select id from public.vaccinations where subject_id = :lana and schedule_id = 'bcg_1' and deleted_at is null)))->>'ok' = 'true', 'Wafa can undo (she edits Lana''s log)');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.vaccines_list(:lana))->>'error' = 'not_allowed', 'Lilly cannot see the vaccine book');
select pg_temp.assert((public.vaccine_record(:lana, 'pcv_1', current_date, null, null, null))->>'error' = 'not_allowed', 'nor record one');
select pg_temp.assert((select count(*) from public.vaccinations) = 0, 'and sees no rows');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine') = 0, 'and no vaccine due items');
reset role;

-- Ongoing honours end_if (migration 2100): a bottle feed without an end time is not "still feeding"
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '20 minutes', null, '{"method":"Bottle","amount_ml":120}'))->>'ok' = 'true', 'Dana logs a bottle with no end time');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.home_summary())->'ongoing') x where x->>'type_id' = 'lana.feed' and x->'payload'->>'method' = 'Bottle'), 'the bottle is not an ongoing feed');
reset role;

-- Milk consume (migration 2200): a bottle feed takes milk out of the fridge, oldest first
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.milk_add(100, 'fridge', now() - interval '30 hours', 'older'))->>'ok' = 'true', 'Dana adds an older 100 ml');
select pg_temp.assert((public.milk_add(150, 'fridge', now() - interval '2 hours', 'newer'))->>'ok' = 'true', 'and a newer 150 ml');
create temp table consumed as select public.milk_consume(120) as r;
select pg_temp.assert((select r->>'short_ml' from consumed) = '0', 'a 120 ml bottle is covered');
select pg_temp.assert((select private.milk_expires_at(b) from public.milk_bottles b where b.id = (select (r->'used'->0->>'id')::uuid from consumed))
                      <= (select min(private.milk_expires_at(b)) from public.milk_bottles b where b.used_at is null and b.deleted_at is null and b.location = 'fridge' and private.milk_expires_at(b) >= now()),
                      'the bottle closest to expiry went first');
select pg_temp.assert((select sum((x->>'ml')::int) from consumed, jsonb_array_elements(r->'used') x) = 120, 'exactly 120 ml came out');
select pg_temp.assert((select count(*) from public.milk_bottles where note = 'newer' and used_at is null) = 1, 'the newest bottle is still open');
select pg_temp.assert((public.milk_consume(500))->>'short_ml' <> '0', 'a huge bottle reports a shortfall');
-- Migration 6000: a freezer bottle comes out of the freezer, oldest bag first; the fridge is left alone.
select pg_temp.assert((public.milk_add(150, 'freezer', now() - interval '20 days', 'old bag'))->>'ok' = 'true', 'Dana freezes an older bag');
select pg_temp.assert((public.milk_add(150, 'freezer', now() - interval '2 days', 'new bag'))->>'ok' = 'true', 'and a newer one');
create temp table fridge_before as select coalesce(sum(amount_ml), 0) as ml from public.milk_bottles where location = 'fridge' and used_at is null and deleted_at is null;
select pg_temp.assert((public.milk_consume(150, null, 'freezer'))->>'location' = 'freezer', 'a 150 ml freezer bottle is taken from the freezer');
select pg_temp.assert((select used_at is not null from public.milk_bottles where note = 'old bag') and (select used_at is null from public.milk_bottles where note = 'new bag'), 'the oldest bag went first');
select pg_temp.assert((select coalesce(sum(amount_ml), 0) from public.milk_bottles where location = 'fridge' and used_at is null and deleted_at is null) = (select ml from fridge_before), 'and the fridge was not touched');
select pg_temp.assert((public.milk_consume(60, null, 'cupboard'))->>'error' = 'bad_location', 'there is no cupboard');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.milk_consume(60))->>'error' = 'not_allowed', 'Lilly cannot take milk out (no Lana access)');
reset role;

-- Parity (migration 2300): medicines with a gap, the helper's memory, the babysitter role, backups
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.medicines_list(:lana))->>'ok' = 'true', 'Dana sees Lana''s medicine list');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.medicines_list(:lana))->'items')) >= 2, 'seeded with vitamin D and paracetamol');
create temp table med as select ((public.medicine_save(null, :lana, 'Test syrup', 6, '2.5 ml', null))->>'id')::uuid as id;
select pg_temp.assert((select id from med) is not null, 'Dana adds a medicine');
select pg_temp.assert((public.medicine_save(null, :lana, '', 6, null, null))->>'error' = 'bad_name', 'a name is required');
select pg_temp.assert((public.medicine_save(null, :lana, 'x', 0, null, null))->>'error' = 'bad_gap', 'a positive gap is required');
select pg_temp.assert((public.medicine_give((select id from med), null, now() - interval '2 hours', null, false))->>'ok' = 'true', 'first dose goes into the log');
select pg_temp.assert((select count(*) from public.care_entries where type_id = 'lana.medication' and payload->>'medicine_id' = (select id::text from med)) = 1, 'as a medication entry with the medicine id');
select pg_temp.assert((public.medicine_give((select id from med), null, now(), null, false))->>'error' = 'too_soon', 'a second dose after 2 h is refused (6 h gap)');
select pg_temp.assert((select x->>'too_soon' from jsonb_array_elements((public.medicines_list(:lana))->'items') x where x->>'name' = 'Test syrup') = 'true', 'the list says too soon');
select pg_temp.assert((public.medicine_give((select id from med), '5 ml', now(), 'doctor said', true))->>'ok' = 'true', 'forced (the doctor said so) is allowed');
select pg_temp.assert((select payload->>'early' from public.care_entries where type_id = 'lana.medication' and payload->>'medicine_id' = (select id::text from med) order by occurred_at desc limit 1) = 'true', 'and marked as early');
select pg_temp.assert((public.medicine_remove((select id from med)))->>'ok' = 'true', 'Dana removes the test medicine');
select pg_temp.assert((public.memory_add('Lana takes a bottle better when it is warm.'))->>'ok' = 'true', 'Dana teaches the helper something');
select pg_temp.assert((public.memory_add('Lana takes a bottle better when it is warm.'))->>'duplicate' = 'true', 'the same fact twice is one memory');
select pg_temp.assert((public.memory_add('x'))->>'error' = 'bad_body', 'a memory needs at least two characters');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.memory_list())->'items')) = 1, 'memory_list shows it');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.medicines_list(:lana))->>'ok' = 'true', 'Wafa sees the medicine list');
select pg_temp.assert((public.medicine_remove((select (x->>'id')::uuid from jsonb_array_elements((public.medicines_list(:lana))->'items') x limit 1)))->>'ok' = 'true', 'Wafa can remove one (she edits Lana''s log)');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.memory_list())->'items')) = 1, 'Wafa sees the shared memory');
select pg_temp.assert((public.memory_remove((select (x->>'id')::uuid from jsonb_array_elements((public.memory_list())->'items') x limit 1)))->>'error' = 'not_found', 'but cannot remove Dana''s memory');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.medicines_list(:lana))->>'error' = 'not_allowed', 'Lilly cannot see medicine');
select pg_temp.assert((public.medicine_give((select id from med), null, now(), null, true))->>'error' = 'not_found', 'nor give a removed one');
select pg_temp.assert((select count(*) from public.backups) = 0, 'Lilly sees no backups');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select count(*) from public.roles where id = 'sitter') = 1, 'the babysitter role exists');
-- Migration 7230: the nanny is a Family carer; Home carer is retired (hidden, kept).
select pg_temp.assert((select label from public.roles where id = 'family_carer') = 'Family carer or nanny', 'the family carer role names the nanny');
select pg_temp.assert((select retired from public.roles where id = 'home_carer') and not (select retired from public.roles where id = 'family_carer') and not (select retired from public.roles where id = 'sitter') and not (select retired from public.roles where id = 'admin'), 'home carer is retired, the other roles are not');
select pg_temp.assert((select count(*) from public.permissions where role_id = 'sitter' and allowed) = 7, 'with Lana view/add, chat view/add, photos view/add, assistant view');
select pg_temp.assert((public.member_save(null, 'Sitter Sam', 'sam@test.local', 'sitter', null, 'Babysitter', true))->>'ok' = 'true', 'Mido adds a babysitter');
select pg_temp.assert((public.memory_remove((select (x->>'id')::uuid from jsonb_array_elements((public.memory_list())->'items') x limit 1)))->>'ok' = 'true', 'an admin can remove any memory');
reset role;
insert into auth.users (id, email) select m.id, m.email from public.members m where m.email = 'sam@test.local' and m.user_id is null on conflict (email) do nothing;
update public.members set user_id = id where email = 'sam@test.local' and user_id is null;
select pg_temp.act_as((select id from public.members where email = 'sam@test.local'));
set role authenticated;
select pg_temp.assert((public.me())#>>'{role,id}' = 'sitter', 'Sam signs in as the babysitter');
select pg_temp.assert((public.home_summary())->>'ok' = 'true', 'Sam sees Lana''s log');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.diaper', now(), null, '{"kind":"Wet"}', null, null))->>'ok' = 'true', 'Sam logs a diaper');
select pg_temp.assert((public.calendar_list(current_date, current_date))->>'error' = 'not_allowed', 'Sam cannot see the calendar');
select pg_temp.assert((public.milk_consume(60))->>'ok' = 'true', 'Sam can give a bottle from the fridge');
reset role;

-- Smart care (migration 2400): the next feed depends on how much she took; a long breastfeed can be trimmed
-- (earlier blocks logged feeds "now"; park them so the feeds below are the latest)
update public.care_entries set deleted_at = now() where type_id = 'lana.feed' and deleted_at is null and occurred_at > now() - interval '2 hours';
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '12 minutes', now() - interval '7 minutes', '{"method":"Breast","side":"Left"}'))->>'ok' = 'true', 'Dana logs 5 min on the left');
select pg_temp.assert(((public.home_summary())#>>'{last,lana.feed,fullness}')::numeric < 0.1, 'a 5-minute feed is nearly empty');
select pg_temp.assert(((public.home_summary())#>>'{last,lana.feed,next_due}')::timestamptz between now() + interval '82 minutes' and now() + interval '84 minutes', 'and the next feed comes 1.5 h after it ended (half the 3 h gap)');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '5 minutes', null, '{"method":"Breast","side":"Both","duration_min":25}'))->>'ok' = 'true', 'then 25 min on both sides');
select pg_temp.assert(((public.home_summary())#>>'{last,lana.feed,fullness}')::numeric = 1, 'a full feed scores 1');
select pg_temp.assert(((public.home_summary())#>>'{last,lana.feed,next_due}')::timestamptz between now() + interval '174 minutes' and now() + interval '176 minutes', 'and the usual 3 h gap applies');
create temp table longfeed as select ((public.care_entry_log(:lana, 'lana.feed', now() - interval '3 hours', now() - interval '18 minutes', '{"method":"Breast","side":"Right"}'))->>'id')::uuid as id;
select pg_temp.assert((select id from longfeed) is not null, 'a 162-minute feed (timer left on)');
select pg_temp.assert((public.care_feed_trim((select id from longfeed), 20, false))->>'raw_minutes' = '162', 'Dana trims it; the raw minutes are kept');
select pg_temp.assert((select payload->>'duration_min' from public.care_entries where id = (select id from longfeed)) = '20', 'the entry now says 20 min');
select pg_temp.assert((select ended_at from public.care_entries where id = (select id from longfeed)) = (select occurred_at + interval '20 minutes' from public.care_entries where id = (select id from longfeed)), 'and ends 20 min after it started');
select pg_temp.assert((public.care_feed_trim((select id from longfeed), 20, true))->>'kept' = 'true', 'marking it real is also allowed');
select pg_temp.assert((public.care_feed_trim((select (x->>'id')::uuid from jsonb_array_elements((public.care_entries_list(:lana, now() - interval '1 day', now()))->'entries') x where x->>'type_id' = 'lana.diaper' limit 1), 20, false))->>'error' = 'not_a_breastfeed', 'only breastfeeds can be trimmed');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.care_feed_trim((select id from longfeed), 20, false))->>'error' = 'not_allowed', 'Lilly cannot trim (no Lana access)');
reset role;

-- Coach plans (migration 2500): propose, start, tick, stop; only through the RPCs
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.coach_plan_active(:lana))->'plan' = 'null'::jsonb, 'no plan yet');
create temp table plan1 as select ((public.coach_plan_start(:lana, 'Earlier, calmer bedtime', '[{"day":1,"step":"Start the wind-down 15 min earlier."},{"day":2,"step":"Same again, dim the lights."},{"step":"Bath, feed, song, bed."}]'))->>'id')::uuid as id;
select pg_temp.assert((select id from plan1) is not null, 'Dana starts a 3-day plan');
select pg_temp.assert((public.coach_plan_active(:lana))#>>'{plan,days}' = '3', 'days are renumbered in order');
select pg_temp.assert((public.coach_plan_active(:lana))#>>'{plan,day}' = '1', 'today is day 1');
select pg_temp.assert((public.coach_plan_active(:lana))#>>'{plan,today_step}' = 'Start the wind-down 15 min earlier.', 'with its step');
select pg_temp.assert((public.coach_plan_checkin((select id from plan1), null, true, 'went well'))->>'ok' = 'true', 'Dana ticks today');
select pg_temp.assert((public.coach_plan_active(:lana))#>>'{plan,done_today}' = 'true', 'done today shows');
select pg_temp.assert((public.coach_plan_checkin((select id from plan1), current_date + 10, true, null))->>'error' = 'bad_day', 'a day outside the plan is refused');
select pg_temp.assert((public.coach_plan_start(:lana, '', '[]'))->>'error' = 'bad_goal', 'a goal is required');
select pg_temp.assert((public.coach_plan_start(:lana, 'Too long', '[{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"},{"step":"x"}]'))->>'error' = 'bad_steps', 'at most 14 days');
select pg_temp.assert((public.coach_plan_start(:lana, 'Drowsy but awake', '[{"step":"Once a day, put her down drowsy."}]'))->>'ok' = 'true', 'a new plan replaces the old one');
reset role;
select pg_temp.assert((select status from public.coach_plans where id = (select id from plan1)) = 'replaced', 'the old plan is marked replaced');
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.coach_plan_stop((select (x#>>'{plan,id}')::uuid from (select public.coach_plan_active(:lana) as x) y)))->>'ok' = 'true', 'Dana stops the plan');
select pg_temp.assert((public.coach_plan_active(:lana))->'plan' = 'null'::jsonb, 'no active plan again');
select pg_temp.assert(jsonb_array_length((public.coach_plan_history(:lana, 8))->'plans') = 2, 'history lists both plans');
select pg_temp.assert((select x->>'done' from jsonb_array_elements((public.coach_plan_history(:lana, 8))->'plans') x where x->>'goal' = 'Earlier, calmer bedtime') = '1', 'with the ticked day');
select pg_temp.assert((select x->'notes'->>0 from jsonb_array_elements((public.coach_plan_history(:lana, 8))->'plans') x where x->>'goal' = 'Earlier, calmer bedtime') = 'went well', 'and the note');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.coach_plan_active(:lana))->>'error' = 'not_allowed', 'Lilly cannot see plans');
select pg_temp.assert((public.coach_plan_start(:lana, 'x', '[{"step":"y"}]'))->>'error' = 'not_allowed', 'nor start one');
select pg_temp.assert((public.coach_plan_history(:lana, 8))->>'error' = 'not_allowed', 'nor see the history');
do $$ begin
  perform count(*) from public.coach_plans;
  raise exception 'ASSERT FAILED: Lilly could read coach_plans directly';
exception when insufficient_privilege then
  raise notice 'ok  - plans are only reachable through the RPCs';
end $$;
reset role;

-- This week (migration 2700): play ideas by age with a tick; the weekly brief kind
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.activities_list(:lana))->>'ok' = 'true', 'Dana sees play ideas');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'band' = 'now') >= 5, 'with a handful for her age now');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'band' = 'coming') >= 5, 'and the next band coming');
select pg_temp.assert((select bool_and(((public.activities_list(:lana))->>'age_days')::int between (x->>'from_days')::int and (x->>'to_days')::int) from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'band' = 'now'), 'the "now" ideas match her age');
create temp table act1 as select x->>'id' as id from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'band' = 'now' limit 1;
select pg_temp.assert((public.activity_tick(:lana, (select id from act1), true, 'she loved it'))->>'ok' = 'true', 'Dana ticks one');
select pg_temp.assert((select x->>'done_by' from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'id' = (select id from act1)) = 'Dana', 'it shows who did it');
select pg_temp.assert((public.activity_tick(:lana, (select id from act1), false, null))->>'ok' = 'true', 'and unticks');
select pg_temp.assert((select x->>'done_on' from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'id' = (select id from act1)) is null, 'cleanly');
select pg_temp.assert((public.activity_tick(:lana, 'nope', true, null))->>'error' = 'not_found', 'unknown ideas are refused');
select pg_temp.assert((public.assistant_brief_save(current_date, 'week', 'This week: a quiet one.'))->>'ok' = 'true', 'a weekly brief can be saved');
select pg_temp.assert((public.assistant_brief_get(current_date, 'week'))#>>'{brief,content}' = 'This week: a quiet one.', 'and read back');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.activities_list(:lana))->>'error' = 'not_allowed', 'Lilly cannot see play ideas');
select pg_temp.assert((public.activity_tick(:lana, (select id from act1), true, null))->>'error' = 'not_allowed', 'nor tick');
reset role;

-- Skills (migration 2800): the helper's knowledge as data; admins edit, everyone it serves reads
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.skill_list(false))->>'ok' = 'true', 'Dana reads the skills');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.skill_list(false))->'items')) >= 14, 'the seed is there');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.skill_list(false))->'items') x where (x->>'always_on')::boolean) = 2, 'two are always on');
select pg_temp.assert((public.skill_save('travel', 'Travel', 'Flights, time zones, the car seat.', array['travel','flight','plane','jet lag'], 'A long enough body about travelling with a baby, in plain words.', 'NHS', false, null, null, 50, true))->>'ok' = 'true', 'Dana adds a skill');
select pg_temp.assert((select x->>'version' from jsonb_array_elements((public.skill_list(false))->'items') x where x->>'id' = 'travel') = '1', 'at version 1');
select pg_temp.assert((public.skill_save('travel', 'Travel', 'Flights, time zones, the car seat.', array['travel','flight'], 'A long enough body about travelling with a baby, in plain words, revised.', 'NHS', false, null, null, 50, false))->>'ok' = 'true', 'and edits it off');
select pg_temp.assert((select x->>'version' from jsonb_array_elements((public.skill_list(true))->'items') x where x->>'id' = 'travel') = '2', 'version bumps');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.skill_list(false))->'items') x where x->>'id' = 'travel'), 'inactive skills are not served');
select pg_temp.assert((public.skill_save('Bad Id', 'x', '', '{}', 'short', '', false, null, null, 100, true))->>'error' = 'bad_id', 'ids are checked');
select pg_temp.assert((public.skill_save('tiny', 'Tiny', '', '{}', 'short', '', false, null, null, 100, true))->>'error' = 'bad_skill', 'bodies must be real');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.skill_list(false))->>'ok' = 'true', 'Wafa reads the skills (the helper runs as her)');
select pg_temp.assert((public.skill_list(true))->>'error' = 'not_allowed', 'but not the inactive ones');
select pg_temp.assert((public.skill_save('sleep', 'Sleep', 'x', '{}', 'A long enough body that Wafa must not be able to write here.', '', false, null, null, 10, true))->>'error' = 'not_allowed', 'and cannot edit');
reset role;
do $$ begin
  begin
    set role authenticated;
    perform * from public.assistant_skills;
    raise exception 'direct read should fail';
  exception when insufficient_privilege then reset role;
  end;
end $$;

-- Entry checks (migration 2900): it was real / end it here / remove it
select pg_temp.act_as(:dana);
set role authenticated;
create temp table chk1 as select ((public.care_entry_log(:lana, 'lana.sleep', now() - interval '14 hours', null, '{}'::jsonb, 'checks test', null))->>'id')::uuid as id;
select pg_temp.assert((public.care_entry_check((select id from chk1), 'end', now() - interval '6 hours'))->>'ok' = 'true', 'Dana ends a sleep timer left on');
select pg_temp.assert((select (payload->>'timer_capped')::boolean and (payload->>'raw_minutes')::int between 835 and 845 and (payload->>'duration_min')::int between 475 and 485 from public.care_entries where id = (select id from chk1)), 'the raw length is kept, the new one recorded');
select pg_temp.assert((public.care_entry_check((select id from chk1), 'end', now() - interval '20 hours'))->>'error' = 'bad_end', 'an end before the start is refused');
select pg_temp.assert((public.care_entry_check((select id from chk1), 'ok', null))->>'kept' = 'true', 'and it can be confirmed real');
select pg_temp.assert((public.care_entry_check((select id from chk1), 'delete', null))->>'deleted' = 'true', 'or removed');
select pg_temp.assert((public.care_entry_check((select id from chk1), 'ok', null))->>'error' = 'not_found', 'gone');
reset role;
update public.care_entries set deleted_at = now() where note = 'checks test';

-- Memory (migration 3000): chat recaps are the member's own; the coaching rule mentions forget_memory
select pg_temp.act_as(:dana);
set role authenticated;
create temp table rc1 as select ((public.ask_chat_save(null, 'Why are her naps so short?', '[{"role":"user","text":"Why are her naps so short?"},{"role":"assistant","text":"One sleep cycle."}]'::jsonb, 'Why are her naps so short? → One sleep cycle; settle at the first stir.'))->>'id')::uuid as id;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.ask_chat_recaps(6))->'items')) = 1, 'Dana sees her recap');
select pg_temp.assert((select x->>'summary' from jsonb_array_elements((public.ask_chat_recaps(6))->'items') x limit 1) like 'Why are her naps%', 'with the line she saved');
select pg_temp.assert((public.ask_chat_save((select id from rc1), 'Why are her naps so short?', '[]'::jsonb, null))->>'ok' = 'true', 'saving without a recap keeps the old one');
select pg_temp.assert((select x->>'summary' from jsonb_array_elements((public.ask_chat_recaps(6))->'items') x limit 1) like 'Why are her naps%', 'still there');
reset role;
select pg_temp.assert((select body like '%forget_memory%' and body like '%EARLIER CHATS%' from public.assistant_skills where id = 'coaching'), 'the coaching rule knows about forgetting and earlier chats');
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.ask_chat_recaps(6))->'items')) = 0, 'Wafa does not see Dana''s chats');
reset role;
update public.ask_chats set deleted_at = now() where id = (select id from rc1);

-- Helper memory, second pass (migration 5600): kinds and links, suggestions, edits, expiry,
-- and the chat in progress left out of its own earlier chats.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.memory_add('Wafa likes a short answer in Arabic.', 'person', :wafa, null, null))->>'ok' = 'true', 'Dana adds a memory about Wafa');
select pg_temp.assert((public.memory_add('Lana settles faster with white noise.', 'child', null, :lana, null))->>'ok' = 'true', 'and one about Lana');
select pg_temp.assert((public.memory_add('A memory about nobody', 'person', null, null, null))->>'error' = 'bad_about', 'a person memory needs the person');
select pg_temp.assert((public.memory_add('A memory about a stranger', 'person', gen_random_uuid(), null, null))->>'error' = 'bad_about', 'and the person must be in this home');
select pg_temp.assert((public.memory_add('A memory with a link it should not have', 'home', :wafa, null, null))->>'error' = 'bad_about', 'a home memory carries no link');
select pg_temp.assert((public.memory_add('Yesterday''s memory', 'home', null, null, now() - interval '1 day'))->>'error' = 'bad_expiry', 'an expiry must be in the future');
select pg_temp.assert((public.memory_add('Bad kind', 'pet', null, null, null))->>'error' = 'bad_kind', 'only home, child and person');
select (public.memory_add('The guests leave on Sunday.', 'home', null, null, now() + interval '2 days'))->>'id' as m_guests \gset
select pg_temp.assert((select x->>'kind' = 'person' and x->'about'->>'name' = 'Wafa' from jsonb_array_elements((public.memory_list())->'items') x where x->>'body' like 'Wafa likes%'), 'memory_list says what each memory is about');
select pg_temp.assert((select x->'subject'->>'name' = 'Lana' from jsonb_array_elements((public.memory_list())->'items') x where x->>'body' like 'Lana settles%'), 'and names the child');
select pg_temp.assert((public.memory_update(:'m_guests', 'The guests leave on Monday.', null))->>'ok' = 'true', 'the author changes a memory in place');
select pg_temp.assert((public.memory_update(:'m_guests', 'Wafa likes a short answer in Arabic.', null))->>'error' = 'duplicate', 'but not into one that exists');
reset role;
update public.assistant_memories set expires_at = now() - interval '1 minute' where id = :'m_guests';
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.memory_list())->'items') x where x->>'body' like 'The guests%') = 0, 'an expired memory is gone from the list');
select pg_temp.assert((public.memory_add('The guests leave on Monday.', 'home', null, null, null))->>'duplicate' is null, 'and the same sentence can be remembered again');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.memory_list())->'items') x where x->>'body' = 'The guests leave on Monday.') = 1, 'as a new live memory');
-- Suggestions: only for one of the member's own chats, never a duplicate, capped.
create temp table rc2 as select ((public.ask_chat_save(null, 'Bedtime', '[{"role":"user","text":"bedtime"},{"role":"assistant","text":"ok"},{"role":"user","text":"more"},{"role":"assistant","text":"ok"}]'::jsonb, 'bedtime → ok'))->>'id')::uuid as id;
select pg_temp.assert((public.memory_suggest((select id from rc2), 2, '[{"body":"Bedtime is 19:00 from Monday.","kind":"home"},{"body":"Wafa likes a short answer in Arabic.","kind":"person","about_member_id":"00000000-0000-4000-8000-000000000003"},{"body":"Lana is teething, says Dana.","kind":"child","subject_id":"00000000-0000-4000-8000-00000000a001"},{"body":"A fourth one that is over the three.","kind":"home"}]'::jsonb))->>'added' = '2', 'two of four are new (one is remembered already, one is past the three)');
select pg_temp.assert((select mined_turns from public.ask_chats where id = (select id from rc2)) = 2, 'the chat remembers how far it was read');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.memory_list())->'items') x where x->>'status' = 'suggested') = 2, 'the suggestions are listed');
select pg_temp.assert((select x->>'status' from jsonb_array_elements((public.memory_list())->'items') x limit 1) = 'suggested', 'suggestions come first');
select pg_temp.assert((public.memory_suggest(gen_random_uuid(), 2, '[{"body":"From a chat that is not mine.","kind":"home"}]'::jsonb))->>'error' = 'not_found', 'only for the member''s own chat');
select pg_temp.assert((public.memory_suggest((select id from rc2), 2, '"nope"'::jsonb))->>'error' = 'bad_items', 'items must be a list');
select (x->>'id') as m_sugg from jsonb_array_elements((public.memory_list())->'items') x where x->>'body' like 'Bedtime is 19:00%' \gset
-- The chat in progress is not one of the earlier chats.
select pg_temp.assert((select count(*) from jsonb_array_elements((public.ask_chat_recaps(6, (select id from rc2)))->'items') x where x->>'id' = (select id::text from rc2)) = 0, 'ask_chat_recaps leaves out the chat in progress');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.ask_chat_recaps(6, null))->'items') x where x->>'id' = (select id::text from rc2)) = 1, 'and lists it when none is excluded');
reset role;
-- Wafa (not an admin, not the author) keeps one suggestion and drops the other; cannot edit Dana's memory.
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.memory_keep(:'m_sugg'))->>'ok' = 'true', 'anyone who sees a suggestion can keep it');
select pg_temp.assert((select x->>'status' = 'kept' and x->>'by' = 'Wafa' from jsonb_array_elements((public.memory_list())->'items') x where x->>'id' = :'m_sugg'), 'it is a memory now, hers');
select pg_temp.assert((public.memory_keep(:'m_sugg'))->>'error' = 'not_found', 'a second keep finds nothing');
select pg_temp.assert((public.memory_add('Lana is teething, says Dana.', 'home', null, null, null))->>'kept_suggestion' = 'true', 'typing a suggested sentence by hand keeps the suggestion');
select pg_temp.assert((public.memory_update((select (x->>'id')::uuid from jsonb_array_elements((public.memory_list())->'items') x where x->>'body' like 'Lana settles%'), 'Changed by Wafa', null))->>'error' = 'not_found', 'but cannot change Dana''s memory');
create temp table rc3 as select ((public.ask_chat_save(null, 'Walks', '[{"role":"user","text":"walks"},{"role":"assistant","text":"ok"},{"role":"user","text":"more"},{"role":"assistant","text":"ok"}]'::jsonb, 'walks → ok'))->>'id')::uuid as id;
select pg_temp.assert((public.memory_suggest((select id from rc3), 2, '[{"body":"Lana naps best in the pram after a walk.","kind":"child","subject_id":"00000000-0000-4000-8000-00000000a001"}]'::jsonb))->>'added' = '1', 'a carer''s own chat can suggest too');
select pg_temp.assert((public.memory_remove((select (x->>'id')::uuid from jsonb_array_elements((public.memory_list())->'items') x where x->>'status' = 'suggested' limit 1)))->>'ok' = 'true', 'and anyone can drop a suggestion');
select pg_temp.assert((public.memory_suggest((select id from rc3), 4, '[{"body":"Lana naps best in the pram after a walk.","kind":"home"}]'::jsonb))->>'added' = '0', 'a dropped suggestion is never suggested again');
select pg_temp.assert((select count(*) from jsonb_array_elements_text((public.memory_list())->'dropped') d where d = 'Lana naps best in the pram after a walk.') = 1, 'and memory_list hands the reader what was dropped');
reset role;
select pg_temp.preview_as(:mido, :wafa);
set role authenticated;
select pg_temp.assert((public.memory_keep(gen_random_uuid()))->>'error' = 'not_allowed', 'nothing is kept in a preview');
select pg_temp.assert((public.memory_update(:'m_sugg', 'x y', null))->>'error' = 'not_allowed', 'nor changed');
select pg_temp.assert((public.memory_suggest((select id from rc2), 9, '[]'::jsonb))->>'error' = 'not_allowed', 'nor suggested');
reset role;
select pg_temp.assert((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('memory_list', 'memory_add', 'memory_update', 'memory_keep', 'memory_remove', 'memory_suggest', 'ask_chat_recaps') and pg_get_userbyid(p.proowner) = 'app_rls') = 9, 'the memory functions run as app_rls');
update public.ask_chats set deleted_at = now() where id in (select id from rc2 union select id from rc3);
update public.assistant_memories set deleted_at = now() where body in ('Lana naps best in the pram after a walk.', 'The guests leave on Monday.', 'Wafa likes a short answer in Arabic.', 'Lana settles faster with white noise.', 'Bedtime is 19:00 from Monday.', 'Lana is teething, says Dana.') or id = :'m_guests';

\o
\echo

-- Sprouty round (migration 3100): mood type, the story kind, what was tried
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((select is_active from public.care_entry_types where id = 'lana.mood'), 'the mood type is on');
select pg_temp.assert((select f->>'label' from public.care_entry_types t, jsonb_array_elements(t.fields) f where t.id = 'lana.mood' and f->>'key' = 'mood') = 'Mood',
  'its question reads Mood, not "How is she" (migration 6500)');
select pg_temp.assert((public.assistant_brief_save(current_date, 'story', 'Month one.', 'test-model', null))->>'ok' = 'true', 'the monthly story is a brief kind');
create temp table act2 as select x->>'id' as id from jsonb_array_elements((public.activities_list(:lana))->'items') x where x->>'band' = 'now' limit 1;
select pg_temp.assert((public.activity_tick(:lana, (select id from act2), true, null))->>'ok' = 'true', 'Dana ticks an idea');
-- To tomorrow by the server's date: the tick is dated by the home's day, which is already
-- tomorrow in Dubai for the four hours before UTC midnight.
select pg_temp.assert((public.activity_done_list(:lana, current_date - 30, current_date + 1))->>'ok' = 'true', 'and lists what was tried');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.activity_done_list(:lana, current_date - 30, current_date + 1))->'items')) >= 1, 'including that one');
select pg_temp.assert((public.activity_tick(:lana, (select id from act2), false, null))->>'ok' = 'true', 'then unticks it');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.activity_done_list(:lana, current_date - 30, current_date))->>'error' = 'not_allowed', 'Lilly cannot list what was tried');
select pg_temp.assert((select count(*) from public.activities where is_active) >= 140, 'the play library has grown');
reset role;

-- Any household (migration 3500): me() names the active subjects for every member
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.me())->'subjects') s where s->>'kind' = 'child' and s->>'name' = 'Lana') = 1, 'Lilly, who cannot see the log, still gets the child''s name from me()');
select pg_temp.assert((select s ? 'profile' from jsonb_array_elements((public.me())->'subjects') s limit 1) = false, 'and no profile with it');
reset role;
insert into public.care_subjects (id, module_id, kind, name, is_active, sort) values ('00000000-0000-4000-8000-00000000a009', 'lana', 'child', 'Archived', false, 1);
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.me())->'subjects') s where s->>'name' = 'Archived') = 0, 'an archived subject is not named');
reset role;
delete from public.care_subjects where id = '00000000-0000-4000-8000-00000000a009';

-- Timers (migration 3400): one open timer per type, end by client_id, custody that expires
select pg_temp.act_as(:dana);
set role authenticated;
create temp table tm1 as select (public.care_entry_log(:lana, 'lana.sleep', now() - interval '20 minutes', null, '{}'::jsonb, 'timers test', 'bbbbbbbb-0000-4000-8000-000000000001')) as r;
select pg_temp.assert((select r->>'ok' = 'true' and r->>'open' is null from tm1), 'Dana starts a sleep timer');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now() - interval '5 minutes', null, '{}'::jsonb, 'timers test', 'bbbbbbbb-0000-4000-8000-000000000002'))->>'open' = 'true', 'a second "fell asleep" (other phone, double tap) hands back the running timer');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now() - interval '5 minutes', null, '{}'::jsonb, 'timers test', 'bbbbbbbb-0000-4000-8000-000000000002'))->>'id' = (select r->>'id' from tm1), 'with the same id');
select pg_temp.assert((select count(*) from public.care_entries where note = 'timers test' and deleted_at is null) = 1, 'and nothing new was written');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now() - interval '3 hours', now() - interval '2 hours', '{}'::jsonb, 'timers test', 'bbbbbbbb-0000-4000-8000-000000000003'))->>'ok' = 'true', 'a finished nap logged after the fact is not blocked by the open timer');
select pg_temp.assert((public.care_entry_end_client('bbbbbbbb-0000-4000-8000-000000000001', now() - interval '25 minutes'))->>'error' = 'bad_time', 'ending by client_id before the start is refused');
select pg_temp.assert((public.care_entry_end_client('bbbbbbbb-0000-4000-8000-000000000001', now()))->>'ok' = 'true', 'the timer ends by the client_id it was started with');
select pg_temp.assert((public.care_entry_end_client('bbbbbbbb-0000-4000-8000-00000000ffff', now()))->>'error' = 'not_found', 'an end for a start that has not arrived says so');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now(), null, '{}'::jsonb, 'timers test', 'bbbbbbbb-0000-4000-8000-000000000004'))->>'open' is null, 'once ended, a new sleep can start');
reset role;
-- custody set 13 hours ago no longer attributes; a fresh one does
select public.custody_set(:lana, :wafa);
update public.care_custody set since = now() - interval '13 hours' where subject_id = :lana;
select pg_temp.act_as(:dana);
set role authenticated;
create temp table cu1 as select ((public.care_entry_log(:lana, 'lana.diaper', now(), null, '{"kind":"Wet"}'::jsonb, 'timers test', null))->>'id')::uuid as id;
select pg_temp.assert((select attributed_to from public.care_entries where id = (select id from cu1)) = :dana, 'a stale "who has her" (13 h old) attributes the entry to the logger');
select pg_temp.assert((public.custody_set(:lana, :wafa))->>'ok' = 'true', 'Dana hands over to Wafa now');
create temp table cu2 as select ((public.care_entry_log(:lana, 'lana.diaper', now(), null, '{"kind":"Wet"}'::jsonb, 'timers test', null))->>'id')::uuid as id;
select pg_temp.assert((select attributed_to from public.care_entries where id = (select id from cu2)) = :wafa, 'and a fresh one attributes to Wafa');
reset role;
update public.care_entries set deleted_at = now() where note = 'timers test';

-- Preview guards (migration 3600): the "own row" RPCs are read only in view-as too
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.push_subscribe('https://push.test/wafa-1', 'k', 'a', 'test'))->>'ok' = 'true', 'Wafa subscribes her phone');
select pg_temp.assert((public.push_unsubscribe('https://push.test/wafa-1'))->>'ok' = 'true', 'and unsubscribes it');
select pg_temp.assert((public.member_photo_save(:wafa, 'members/wafa.jpg'))->>'ok' = 'true', 'Wafa sets her own photo');
reset role;
select pg_temp.preview_as(:dana, :wafa);
set role authenticated;
select pg_temp.assert(public.current_member_id() = :wafa, 'Dana previews Wafa');
select pg_temp.assert((public.push_subscribe('https://push.test/dana-as-wafa', 'k', 'a', 'test'))->>'error' = 'not_allowed', 'in preview a phone cannot be bound to the previewed member');
select pg_temp.assert((public.push_unsubscribe('https://push.test/wafa-1'))->>'error' = 'not_allowed', 'nor unsubscribed');
select pg_temp.assert((public.member_photo_save(:wafa, 'members/x.jpg'))->>'error' = 'not_allowed', 'nor her photo changed');
select pg_temp.assert((public.note_remove(gen_random_uuid()))->>'error' = 'not_allowed', 'nor a note removed');
select pg_temp.assert((public.chat_remove(gen_random_uuid()))->>'error' = 'not_allowed', 'nor a chat message removed');
select pg_temp.assert((public.memory_remove(gen_random_uuid()))->>'error' = 'not_allowed', 'nor a memory removed');
select pg_temp.assert((public.ask_chat_remove(gen_random_uuid()))->>'error' = 'not_allowed', 'nor an earlier chat removed');
select pg_temp.assert((select photo_path from public.members where id = :wafa) = 'members/wafa.jpg', 'Wafa''s photo is as she set it');
reset role;
update public.members set photo_path = null where id = :wafa;
delete from public.push_subscriptions where endpoint like 'https://push.test/%';

-- Signed out (migration 3700): me() with no session is a plain answer, not an error
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
select pg_temp.assert((public.me())->>'error' = 'not_signed_in', 'a call with no session is told to sign in, and touches nothing private');
reset role;

-- A timer ends once (migration 3800): a late end does not overwrite the one already set
select pg_temp.act_as(:dana);
set role authenticated;
create temp table eo1 as select ((public.care_entry_log(:lana, 'lana.sleep', now() - interval '2 hours', null, '{}'::jsonb, 'end once test', 'bbbbbbbb-0000-4000-8000-00000000e001'))->>'id')::uuid as id;
select pg_temp.assert((public.care_entry_end((select id from eo1), now() - interval '30 minutes'))->>'ok' = 'true', 'Dana ends the nap at 30 minutes ago');
select pg_temp.assert((public.care_entry_end((select id from eo1), now() - interval '90 minutes'))->>'error' = 'already_ended', 'an end that arrives later, with an earlier time, is refused');
select pg_temp.assert((select ended_at from public.care_entries where id = (select id from eo1)) > now() - interval '31 minutes', 'and the first end stands');
select pg_temp.assert((public.care_entry_end_client('bbbbbbbb-0000-4000-8000-00000000e001', now()))->>'error' = 'already_ended', 'the same by client_id');
reset role;
update public.care_entries set deleted_at = now() where note = 'end once test';

-- Many homes (migration 3900): a second home sees nothing of the first, and an
-- account with no home can make one. Last, because from here the deployment has
-- two homes and rows written with no member must name theirs.
\set khan_home '''00000000-0000-4000-8000-00000000b000'''
\set haitham  '''00000000-0000-4000-8000-00000000b001'''
\set zayd     '''00000000-0000-4000-8000-00000000b0a1'''
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000b001', 'haitham@test.local') on conflict do nothing;
insert into public.household (id, name, timezone) values (:khan_home, 'The Khans', 'Asia/Dubai');
insert into public.members (id, household_id, user_id, email, display_name, role_id, relationship)
values (:haitham, :khan_home, '00000000-0000-4000-8000-00000000b001', 'haitham@test.local', 'Haitham', 'admin', 'Parent');
insert into public.care_subjects (id, household_id, module_id, kind, name, birth_date, sort) values (:zayd, :khan_home, 'lana', 'child', 'Zayd', current_date - 20, 10);
select id as first_entry from public.care_entries where subject_id = :lana and deleted_at is null order by occurred_at desc limit 1 \gset

select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'The Khans', 'Haitham''s me() is his home');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.me())->'subjects')) = 1 and (public.me())->'subjects'->0->>'name' = 'Zayd', 'and names only his child');
select pg_temp.assert((select count(*) from public.members) = 1, 'he sees one member: himself');
select pg_temp.assert((select count(*) from public.household) = 1, 'and one home');
select pg_temp.assert((select count(*) from public.care_subjects) = 1, 'and one child');
select pg_temp.assert((select count(*) from public.care_entries) = 0, 'and none of Lana''s entries');
select pg_temp.assert((select count(*) from public.calendar_events) = 0, 'nor the calendar');
select pg_temp.assert((select count(*) from public.family_messages) = 0, 'nor the chat');
select pg_temp.assert((public.home_summary(:lana))->>'ok' = 'false', 'home_summary for Lana by her id is refused');
select pg_temp.assert((public.care_entries_list(:lana, now() - interval '7 days', now()))->>'ok' = 'false', 'so is her entry list');
select pg_temp.assert((public.medicines_list(:lana))->>'ok' = 'false', 'and her medicines (a definer function)');
select pg_temp.assert((public.care_entry_end(:'first_entry', now()))->>'error' = 'not_found', 'and ending her entry by id finds nothing');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":100}'::jsonb, 'cross-home test', null))->>'ok' = 'false', 'and logging for her is refused');
create temp table zayd_feed as select ((public.care_entry_log(:zayd, 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":100}'::jsonb, 'khan test', null))->>'id')::uuid as id;
select pg_temp.assert((select household_id from public.care_entries where id = (select id from zayd_feed)) = :khan_home, 'his own entry is stamped with his home without him saying so');
select pg_temp.assert((public.home_summary(:zayd))->>'ok' = 'true', 'and his home summary works');
reset role;

select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((select count(*) from public.care_subjects where name = 'Zayd') = 0, 'Dana does not see Zayd');
select pg_temp.assert((select count(*) from public.members where display_name = 'Haitham') = 0, 'nor Haitham');
select pg_temp.assert((select count(*) from public.care_entries where note = 'khan test') = 0, 'nor his entry');
select pg_temp.assert((public.home_summary(:zayd))->>'ok' = 'false', 'and cannot ask for Zayd by id');
select pg_temp.assert((public.me())->'household'->>'name' <> 'The Khans', 'her me() is still her home');
reset role;

-- An account with no home creates one, becomes its admin, and is still kept out of the others.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000c001', 'newparent@test.local') on conflict do nothing;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'no_member', 'a new account is in no home');
select pg_temp.assert((public.household_create('', 'Asia/Dubai', 'Maya'))->>'error' = 'bad_input', 'a home needs a name');
select pg_temp.assert((public.household_create('Maya''s home', 'Mars/Olympus', 'Maya'))->>'error' = 'bad_input', 'and a real timezone');
create temp table new_home as select public.household_create('Maya''s home', 'Europe/London', 'Maya', current_date - 3, 'Girl', 'Sara') as r;
select pg_temp.assert((select r->>'ok' from new_home) = 'true', 'the home is created');
select pg_temp.assert((public.me())->>'ok' = 'true' and (public.me())->'household'->>'name' = 'Maya''s home' and (public.me())->'household'->>'timezone' = 'Europe/London', 'and me() is that home from now on');
select pg_temp.assert((public.me())->'role'->>'id' = 'admin' and (public.me())->'member'->>'display_name' = 'Sara', 'as its admin, by the name given');
select pg_temp.assert((public.me())->'subjects'->0->>'name' = 'Maya' and (public.me())->'subjects'->0->>'sex' = 'Girl', 'with the baby made');
select pg_temp.assert((select count(*) from public.care_entries) = 0 and (select count(*) from public.members) = 1, 'and sees nothing of the other two homes');
-- Every table, not only the ones above: no row of another home is visible to the new family.
do $$
declare t record; v_n bigint; v_home uuid := ((select r from new_home)->>'household_id')::uuid;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'v')
              and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'household_id' and not a.attisdropped) loop
    begin
      execute format('select count(*) from public.%I where household_id is distinct from %L', t.relname, v_home) into v_n;
    exception when insufficient_privilege then v_n := 0;
    end;
    if v_n > 0 then raise exception 'ASSERT FAILED: the new family sees % row(s) of another home in %', v_n, t.relname; end if;
  end loop;
  raise notice 'ok  - every table with a home: the new family sees only its own rows';
end $$;
-- And every read-only function it may call with no arguments answers about its own home only.
do $$
declare f record; v text;
begin
  for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.pronargs = 0 and p.provolatile in ('s', 'i') and p.prorettype in ('jsonb'::regtype, 'json'::regtype)
              and has_function_privilege('authenticated', p.oid, 'execute') loop
    begin
      execute format('select public.%I()::text', f.proname) into v;
    exception when others then v := null;
    end;
    if v ~ '\m(Lana|Mido|Dana|Wafa|Luda|Lilly|Haitham|Zayd|Our home|The Khans)\M' then
      raise exception 'ASSERT FAILED: %() shows the new family another home: %', f.proname, left(v, 200);
    end if;
  end loop;
  raise notice 'ok  - every read-only function: no name from another home';
end $$;
reset role;

-- Migration 5700: the helper's daily allowance, the child's emergency number, no 998 in the skills.
select pg_temp.assert((select profile->>'emergency_ambulance' from public.care_subjects where household_id = ((select r from new_home)->>'household_id')::uuid) = '999',
  'a home made in London gets 999 as the child''s emergency number');
select pg_temp.assert((select count(*) from public.assistant_skills where body ~ '\m998\M') = 0, 'the shared skills name no country''s number');
select pg_temp.assert(not has_function_privilege('anon', 'public.assistant_reserve(integer, text)', 'execute'), 'anon cannot book a model call');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
do $$ begin
  update public.household set settings = '{"assistant_daily_home": null, "assistant_daily_member": null}' where id = private.current_household_id();
  raise exception 'ASSERT FAILED: a home''s admin cleared the helper''s limits from the client';
exception when insufficient_privilege then raise notice 'ok  - a home''s admin cannot change the limits from the client';
end $$;
select pg_temp.assert(pg_temp.fails($q$update public.household set notes = 'Shoes off at the door.' where id = private.current_household_id()$q$),
  'nor any other column by a direct write: the home changes only through its functions (migration 7097)');
select pg_temp.assert((public.household_save('Maya''s home', 'Shoes off at the door.', null))->>'ok' = 'true', 'the rest of the home''s row is still the admin''s to edit, with household_save');
select pg_temp.assert((select notes from public.household where id = private.current_household_id()) = 'Shoes off at the door.', 'and the note is saved');
reset role;
select pg_temp.assert(pg_get_userbyid((select proowner from pg_proc where proname = 'assistant_reserve')) = 'app_rls', 'the booking runs as app_rls');
select pg_temp.assert(not has_table_privilege('authenticated', 'public.agent_calls', 'select') and not has_table_privilege('authenticated', 'public.agent_calls', 'insert'),
  'the client can neither read nor write the call count directly');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and a->>'platform' = 'false' and (a->>'home_limit')::int = 40 and (a->>'member_limit')::int = 20 and (a->>'home_calls')::int = 0
  from (select public.assistant_reserve() as a) x), 'a new home starts the day with 40 for the home and 20 a member; the first call is booked');
reset role;
update public.household set settings = settings || '{"assistant_daily_home": 2}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and (a->>'home_calls')::int = 1 and (a->>'member_calls')::int = 1 from (select public.assistant_reserve() as a) x), 'the second call is booked');
select pg_temp.assert((select a->>'reserved' = 'false' and (a->>'home_calls')::int = 2 and (a->>'home_limit')::int = 2 from (select public.assistant_reserve() as a) x),
  'the third is refused at the home''s limit of 2, with the counts that say why');
reset role;
select pg_temp.assert((select count(*) from public.agent_calls where household_id = ((select r from new_home)->>'household_id')::uuid) = 2, 'a refused call books nothing');
select pg_temp.assert(not exists (select 1 from pg_constraint where conrelid = 'public.agent_calls'::regclass and contype = 'f'),
  'the bookings outlive a deleted home or member, so the day''s total cannot be reset by deleting one');
update public.household set settings = settings || '{"assistant_daily_home": null, "assistant_daily_member": 2}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'false' and a->'home_limit' = 'null'::jsonb and (a->>'member_limit')::int = 2 from (select public.assistant_reserve() as a) x),
  'null in the settings is no limit for the home; the member''s own limit still holds');
reset role;
update public.household set settings = settings - 'assistant_daily_member' where id = ((select r from new_home)->>'household_id')::uuid;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and a->>'platform' = 'true' and a->'home_limit' = 'null'::jsonb and a->'member_limit' = 'null'::jsonb and (a->>'home_calls')::int = 0
  and (a->>'total_calls')::int >= 2 from (select public.assistant_reserve() as a) x), 'the platform home has no limit by default and counts only its own calls; the total sees every home');
select pg_temp.assert((select a->>'reserved' = 'false' from (select public.assistant_reserve(1) as a) x), 'the deployment-wide cap the server passes in holds for the platform home too');
reset role;

-- Migration 7220: the log lane. Log lines (routing on, the light tier) are booked apart from
-- the usual calls, against assistant_daily_log (30 by default), with no per-member limit.
select pg_temp.assert(to_regprocedure('public.assistant_reserve(integer)') is null
  and (select count(*) from pg_proc where proname = 'assistant_reserve') = 1, 'the one-argument booking is gone: one assistant_reserve, with a lane');
select pg_temp.assert(not has_function_privilege('anon', 'public.assistant_reserve(integer, text)', 'execute')
  and not has_function_privilege('public', 'public.assistant_reserve(integer, text)', 'execute')
  and has_function_privilege('authenticated', 'public.assistant_reserve(integer, text)', 'execute'), 'anon cannot book a log line; a signed-in member can');
select pg_temp.assert(pg_get_userbyid((select proowner from pg_proc where proname = 'assistant_reserve')) = 'app_rls', 'the booking with a lane still runs as app_rls');
-- The new home: its member c001 has spent 2 usual calls today; their own limit becomes 2, the log lane's 2.
update public.household set settings = settings || '{"assistant_daily_member": 2, "assistant_daily_log": 2}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'false' and (a->>'member_calls')::int = 2 and (a->>'log_calls')::int = 0 and a->'lane' = 'null'::jsonb
  from (select public.assistant_reserve() as a) x), 'the usual lane is full for this member');
select pg_temp.assert((select a->>'reserved' = 'true' and a->>'lane' = 'log' and (a->>'log_calls')::int = 0 and (a->>'log_limit')::int = 2 and (a->>'member_calls')::int = 2
  from (select public.assistant_reserve(null, 'log') as a) x), 'a log line is booked in its own lane while the usual one is full');
select pg_temp.assert((select a->>'reserved' = 'true' and (a->>'log_calls')::int = 1 and (a->>'home_calls')::int = 2 from (select public.assistant_reserve(null, 'log') as a) x),
  'the second log line is booked, and the log lane''s calls are not the home''s usual ones');
select pg_temp.assert((select a->>'reserved' = 'false' and (a->>'log_calls')::int = 2 and (a->>'log_limit')::int = 2 from (select public.assistant_reserve(null, 'log') as a) x),
  'the third log line is refused at the log limit, with the counts that say why');
select pg_temp.assert((select a->>'ok' = 'false' and a->>'error' = 'bad_input' from (select public.assistant_reserve(null, 'question') as a) x), 'a lane the database does not know is refused');
select pg_temp.assert((select a->>'ok' = 'false' and a->>'error' = 'bad_input' from (select public.assistant_reserve(null, '') as a) x), 'so is a blank one');
reset role;
select pg_temp.assert((select count(*) filter (where lane = 'log') = 2 and count(*) filter (where lane is null) = 2 from public.agent_calls where household_id = ((select r from new_home)->>'household_id')::uuid),
  'two log lines and two usual calls are booked: refused and bad requests book nothing');
-- Log rows never count against the usual limits: with room for one more of their own, the member gets it.
update public.household set settings = settings || '{"assistant_daily_member": 3}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and (a->>'member_calls')::int = 2 and (a->>'home_calls')::int = 2 and (a->>'log_calls')::int = 2
  from (select public.assistant_reserve() as a) x), 'the usual limits count only usual calls: the two log lines leave the member''s third call free');
select pg_temp.assert((select a->>'reserved' = 'false' and (a->>'log_calls')::int = 2 from (select public.assistant_reserve(null, 'log') as a) x), 'and a usual call does not free the log lane');
reset role;
-- The deployment-wide cap counts both lanes.
select private.agent_calls_total_today() as calls_total \gset
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select (a->>'total_calls')::int = :calls_total and (a->>'total_calls')::int >= (a->>'home_calls')::int + (a->>'log_calls')::int and a->>'reserved' = 'false'
  from (select public.assistant_reserve(:calls_total, null) as a) x), 'the cap the server passes in counts the log lane''s calls too');
reset role;
-- The default is 30; JSON null or a value that is not a whole number is no limit.
update public.household set settings = (settings - 'assistant_daily_log') || '{"assistant_daily_member": 20}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and (a->>'log_limit')::int = 30 from (select public.assistant_reserve(null, 'log') as a) x), 'a home starts with 30 log lines a day');
reset role;
update public.household set settings = settings || '{"assistant_daily_log": null}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and a->'log_limit' = 'null'::jsonb from (select public.assistant_reserve(null, 'log') as a) x), 'JSON null is no log limit');
reset role;
update public.household set settings = settings || '{"assistant_daily_log": "lots"}' where id = ((select r from new_home)->>'household_id')::uuid;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and a->'log_limit' = 'null'::jsonb from (select public.assistant_reserve(null, 'log') as a) x), 'a value that is not a whole number is no log limit either');
reset role;
update public.household set settings = settings - 'assistant_daily_log' where id = ((select r from new_home)->>'household_id')::uuid;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select a->>'reserved' = 'true' and a->>'platform' = 'true' and a->'log_limit' = 'null'::jsonb from (select public.assistant_reserve(null, 'log') as a) x),
  'the platform home has no log limit unless one is set');
reset role;

-- Migration 5800: the meal, and the feed gap by age.
select pg_temp.assert((select is_active and module_id = 'lana' and not has_end from public.care_entry_types where id = 'lana.meal'), 'the meal type is there, shared like every other');
select pg_temp.assert((select array_agg(f->>'key' order by f->>'key') from public.care_entry_types t, jsonb_array_elements(t.fields) f where t.id = 'lana.meal' and (f->>'fresh')::boolean)
  = array['allergen', 'new_food', 'reaction', 'tummy', 'went'], 'a new meal never starts with the last one''s first time, allergen, reaction, how it went or tummy (7145)');
select pg_temp.assert((select array_agg(f->>'key' order by o) from public.care_entry_types t, jsonb_array_elements(t.fields) with ordinality x(f, o) where t.id = 'lana.meal')
    = array['food', 'amount', 'went', 'new_food', 'allergen', 'reaction', 'tummy']
  and (select f->'options' = '["Ate it", "Ate some", "Refused"]'::jsonb and not (f ? 'default') and f->'labels' ? 'ar' and f->'labels' ? 'ru' from public.care_entry_types t, jsonb_array_elements(t.fields) f where t.id = 'lana.meal' and f->>'key' = 'went')
  and (select f->'options' = '["None", "Gas", "Tummy ache", "Constipation", "Loose stool"]'::jsonb and f->>'default' = 'None' and f->'labels' ? 'ar' and f->'labels' ? 'ru' from public.care_entry_types t, jsonb_array_elements(t.fields) f where t.id = 'lana.meal' and f->>'key' = 'tummy'),
  'migration 7145: How it went after How much, with no default, and Tummy after after Any reaction, None by default, both with Arabic and Russian');
-- Migration 7150: a note and a payload have a length limit.
create function pg_temp.entry_refused(p_subject uuid, p_payload jsonb, p_note text) returns boolean language plpgsql as $f$
begin
  perform public.care_entry_log(p_subject, 'lana.diaper', now() - interval '3 minutes', null, p_payload, p_note, null);
  return false;
exception when check_violation then return true;
end $f$;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.diaper', now() - interval '3 minutes', null, '{"kind":"Wet"}', repeat('n', 1000), 'aaaaaaaa-0000-4000-8000-000000007150'))->>'ok' = 'true',
  'migration 7150: a note of 1000 characters, the most the app sends, is kept');
select pg_temp.assert(pg_temp.entry_refused(:lana, '{"kind":"Wet"}', repeat('n', 1201)), 'a note past 1200 characters is refused');
select pg_temp.assert(pg_temp.entry_refused(:lana, jsonb_build_object('kind', 'Wet', 'x', repeat('p', 8200)), null), 'a payload past 8 KB is refused');
reset role;
-- A new entry is held whoever writes it: medicine_give runs as its owner and logs the dose and note it is given.
create function pg_temp.sql_refused(p_sql text) returns boolean language plpgsql as $f$
begin
  execute p_sql;
  return false;
exception when check_violation then return true;
end $f$;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table med7150 as select ((public.medicine_save(null, :lana, 'Limit syrup', 6, '2.5 ml', null))->>'id')::uuid as id;
select pg_temp.assert(pg_temp.sql_refused(format('select public.medicine_give(%L, null, now(), %L, true)', (select id from med7150), repeat('n', 1300)))
  and pg_temp.sql_refused(format('select public.medicine_give(%L, %L, now(), null, true)', (select id from med7150), repeat('d', 9000))),
  'a dose given with a note past 1200 characters, or a dose past 8 KB, is refused though medicine_give runs as its owner');
select pg_temp.assert((public.medicine_remove((select id from med7150)))->>'ok' = 'true', 'the test medicine goes');
reset role;
select pg_temp.assert((select char_length(note) = 1000 from public.care_entries where client_id = 'aaaaaaaa-0000-4000-8000-000000007150'), 'the long note is whole');
-- The system's own additions are never refused: a note past the limit, as the timer cap's line would make it.
update public.care_entries set note = repeat('n', 1200) || ' Timer left on; end set to 12 h.', payload = payload || '{"checked": true}'
  where client_id = 'aaaaaaaa-0000-4000-8000-000000007150';
select pg_temp.assert((select char_length(note) > 1200 from public.care_entries where client_id = 'aaaaaaaa-0000-4000-8000-000000007150'), 'a job may add to a note already at the limit');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select (public.care_entry_update(id, occurred_at, ended_at, payload, note))->>'ok' = 'true' from public.care_entries where client_id = 'aaaaaaaa-0000-4000-8000-000000007150'),
  'and Mido can still save that entry with the note as it is');
create function pg_temp.update_refused(p_client uuid, p_note text) returns boolean language plpgsql as $f$
begin
  perform public.care_entry_update(e.id, e.occurred_at, e.ended_at, e.payload, p_note) from public.care_entries e where e.client_id = p_client;
  return false;
exception when check_violation then return true;
end $f$;
select pg_temp.assert(pg_temp.update_refused('aaaaaaaa-0000-4000-8000-000000007150', repeat('n', 1300)), 'but not make it longer');
reset role;
delete from public.care_entries where client_id = 'aaaaaaaa-0000-4000-8000-000000007150';
-- Migration 7160: the other free text a person types has a length limit too.
select pg_temp.assert((select count(*) from pg_constraint where contype = 'c' and convalidated and conname in (
    'calendar_events_title_length', 'calendar_events_note_length', 'notes_body_length', 'household_notes_length', 'household_name_length',
    'presence_note_length', 'care_custody_note_length', 'milk_bottles_note_length', 'vaccinations_note_length', 'vaccinations_place_length',
    'vaccinations_batch_length', 'medicines_name_length', 'bag_items_label_length', 'attachments_caption_length', 'attachments_ocr_length',
    'assistant_memories_body_length', 'members_routine_length', 'members_display_name_length', 'ask_chats_messages_size')) = 19,
  'migration 7160: all 19 length checks are there and validated');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(pg_temp.sql_refused(format('select public.calendar_save(null, %L, ''guest'', now() + interval ''3 days'', null, false, ''household'', null, null, ''none'', null)', repeat('t', 201)))
  and pg_temp.sql_refused(format('select public.calendar_save(null, ''Dinner'', ''guest'', now() + interval ''3 days'', null, false, ''household'', null, %L, ''none'', null)', repeat('n', 2001))),
  'a calendar title past 200 characters or a note past 2000 is refused');
select pg_temp.assert((public.ask_chat_save(null, 'Long', jsonb_build_array(jsonb_build_object('role', 'user', 'text', repeat('c', 530000))), null))->>'error' = 'bad_messages',
  'a saved chat past 400 KB is refused by ask_chat_save itself, before the 512 KB check');
select pg_temp.assert((public.ask_chat_save(null, 'Long but fine', jsonb_build_array(jsonb_build_object('role', 'user', 'text', repeat('c', 100000))), null))->>'ok' = 'true',
  'a long chat of 100 KB is kept');
reset role;
delete from public.ask_chats where title = 'Long but fine';
select pg_temp.assert(private.feed_every_min(current_date - 100) = 180 and private.feed_every_min(current_date - 250) = 240
  and private.feed_every_min(current_date - 500) = 300 and private.feed_every_min(null) = 180, 'the feed gap grows with age: 3 h, then 4 h, then 5 h');
select pg_temp.assert(not has_function_privilege('anon', 'private.feed_every_min(date)', 'execute'), 'anon cannot call the feed gap');
create temp table lana_birth as select birth_date from public.care_subjects where id = :lana;
update public.care_subjects set birth_date = current_date - 100 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.meal', now() - interval '5 minutes', null, '{"food":"Avocado","amount":"A few spoons","new_food":"Yes","allergen":"None","reaction":"None"}', null, null))->>'ok' = 'true', 'Mido logs a meal');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '1 minute', null, '{"method":"Bottle","amount_ml":120}', null, null))->>'ok' = 'true', 'and a bottle');
create temp table due_young as
  select (s->'last'->'lana.feed'->>'next_due')::timestamptz - (s->'last'->'lana.feed'->>'occurred_at')::timestamptz as gap from (select public.home_summary(:lana) as s) x;
reset role;
update public.care_subjects set birth_date = current_date - 250 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table due_older as
  select (s->'last'->'lana.feed'->>'next_due')::timestamptz - (s->'last'->'lana.feed'->>'occurred_at')::timestamptz as gap from (select public.home_summary(:lana) as s) x;
reset role;
select pg_temp.assert((select abs(extract(epoch from o.gap) / extract(epoch from y.gap) - 240.0 / 180) < 0.02 from due_young y, due_older o),
  'the same bottle puts the next feed a third further off at 8 months than at 3 months');
update public.care_subjects set birth_date = (select birth_date from lana_birth) where id = :lana;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((select count(*) from public.care_entries where type_id = 'lana.meal') = 0, 'another home does not see her meals');
reset role;

-- Migration 7130: food names. Her foods as one row per food whatever the case and spaces, read by
-- the meal sheet as someone types; and a parent's "same as" that gives every meal of one food
-- another food's name. Both run as the caller, so row security holds them; signed-in only.
select pg_temp.assert((select bool_and(not p.prosecdef and p.prosrc !~ 'auth\.' and has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute')) and count(*) = 2
  from pg_proc p where p.oid in ('public.meal_foods(uuid)'::regprocedure, 'public.meal_food_merge(uuid, text, text)'::regprocedure)),
  'meal_foods and meal_food_merge run as the caller, name no auth table, and are the signed-in role''s only');
select pg_temp.assert(private.food_key('  Zucchini   DAY 2 ') = 'zucchini day 2' and private.food_key(null) = '', 'a food''s key is lib/food/log.ts foodKey: case and spaces aside');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.meal', now() - interval '3 hours', null, '{"food":"Zucchini","amount":"A taste","new_food":"Yes","allergen":"None","reaction":"None"}', null, null))->>'ok' = 'true'
  and (public.care_entry_log(:lana, 'lana.meal', now() - interval '2 hours', null, '{"food":" zucchini  ","amount":"A few spoons","new_food":"No","allergen":"None","reaction":"None"}', null, null))->>'ok' = 'true'
  and (public.care_entry_log(:lana, 'lana.meal', now() - interval '1 hour', null, '{"food":"Zucchini day 2","amount":"Half a bowl","new_food":"No","allergen":"None","reaction":"Rash"}', null, null))->>'ok' = 'true',
  'Mido logs zucchini three ways');
select pg_temp.assert(jsonb_array_length(f) = 3 and f->0->>'food' = 'Avocado' and f->1->>'food' = 'Zucchini day 2' and f->2->>'food' = 'zucchini' and (f->2->>'times')::int = 2,
  'meal_foods: three foods, newest first, the two zucchinis as one with the newest spelling')
  from (select public.meal_foods(:lana) as f) x;
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.meal_food_merge(:lana, 'Zucchini day 2', 'Zucchini'))->>'error' = 'not_allowed', 'a carer cannot merge two foods');
reset role;
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((public.meal_food_merge(:lana, 'Zucchini day 2', 'Zucchini'))->>'error' = 'preview', 'nor a parent viewing the app as another parent');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c001","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert(public.meal_foods(:lana) = '[]'::jsonb and (public.meal_food_merge(:lana, 'Zucchini day 2', 'Zucchini'))->>'ok' = 'false',
  'another home reads none of her foods and merges none');
reset role;
select pg_temp.assert((select count(*) from public.care_entries where subject_id = :lana and type_id = 'lana.meal' and payload->>'food' = 'Zucchini day 2') = 1
  and not exists (select 1 from public.audit_log where allowed and detail ? 'food_merge'), 'after those, the meal still says Zucchini day 2 and no merge is on record');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.meal_food_merge(:lana, 'Zucchini day 2', ' ZUCCHINI day 2'))->>'error' = 'bad_input'
  and (public.meal_food_merge(:lana, 'Zucchini day 2', '  '))->>'error' = 'bad_input'
  and (public.meal_food_merge(:lana, '', 'Zucchini'))->>'error' = 'bad_input'
  and (public.meal_food_merge(:lana, 'Zucchini day 2', repeat('z', 81)))->>'error' = 'bad_input'
  and (public.meal_food_merge(:lana, 'Banana', 'Zucchini'))->>'error' = 'nothing',
  'a food is not merged into itself, nor into nothing or 81 characters, and a food never logged is not found');
select pg_temp.assert(r->>'ok' = 'true' and (r->>'meals')::int = 1 and r->>'food' = 'Zucchini', 'Mido says Zucchini day 2 is Zucchini: one meal changes')
  from (select public.meal_food_merge(:lana, ' zucchini DAY 2', 'Zucchini ') as r) x;
select pg_temp.assert(jsonb_array_length(f) = 2 and f->1->>'food' = 'Zucchini' and (f->1->>'times')::int = 3, 'her foods now hold Zucchini three times, and Avocado')
  from (select public.meal_foods(:lana) as f) x;
reset role;
select pg_temp.assert((select payload = '{"food":"Zucchini","amount":"Half a bowl","new_food":"No","allergen":"None","reaction":"Rash"}'::jsonb
    from public.care_entries where subject_id = :lana and type_id = 'lana.meal' and occurred_at < now() - interval '50 minutes' and occurred_at > now() - interval '70 minutes')
  and (select detail->>'from' = 'zucchini DAY 2' and detail->>'to' = 'Zucchini' and (detail->>'meals')::int = 1 from public.audit_log where allowed and detail ? 'food_merge'),
  'only the food changed on that meal (its reaction is kept), and the audit says what was merged');
delete from public.care_entries where subject_id = :lana and type_id = 'lana.meal' and private.food_key(payload->>'food') = 'zucchini';

-- Migration 6500: after the first birthday. A toddler from day 366 on the home's calendar; no clock on
-- a toddler's milk, diapers and sleep; vaccines from before a family joined; the child's name in
-- vaccine_record; the mood label (with the Sprouty checks); safe sleep stops at 12 months.
-- The edge on the home's date, as the feed gap's (migration 6100): at UTC+14 the home's date is ahead
-- of UTC for most of the day, so a check there tells the two apart. Then the same on UTC.
create temp table tz6500 as select h.id, h.timezone from public.household h join public.members m on m.household_id = h.id where m.id = :mido;
create temp table lana6500 as select birth_date, created_at from public.care_subjects where id = :lana;
update public.household set timezone = 'Pacific/Kiritimati' where id = (select id from tz6500);
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(not private.is_toddler((now() at time zone 'Pacific/Kiritimati')::date - 365)
  and private.is_toddler((now() at time zone 'Pacific/Kiritimati')::date - 366), 'a toddler from day 366 on the home''s calendar; day 365 is a baby (home on UTC+14)');
reset role;
update public.household set timezone = 'UTC' where id = (select id from tz6500);
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(not private.is_toddler((now() at time zone 'UTC')::date - 365)
  and private.is_toddler((now() at time zone 'UTC')::date - 366), 'and the same with the home on UTC');
select pg_temp.assert(not private.is_toddler(null), 'with no birth date, never a toddler');
reset role;
update public.household h set timezone = t.timezone from tz6500 t where h.id = t.id;
select pg_temp.assert(not has_function_privilege('anon', 'private.is_toddler(date)', 'execute')
  and has_function_privilege('authenticated', 'private.is_toddler(date)', 'execute') and has_function_privilege('app_rls', 'private.is_toddler(date)', 'execute'),
  'anon cannot call is_toddler; members and app_rls can');

-- One feed, one diaper and one sleep: each has a next due at 300 days and with no birth date, none at
-- 400 days (the key stays, with null); the due list's interval rows go the same way.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '3 minutes', null, '{"method":"Bottle","amount_ml":120}', 'after one test', null))->>'ok' = 'true', 'Mido logs a bottle');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.diaper', now() - interval '2 minutes', null, '{"kind":"Wet"}', 'after one test', null))->>'ok' = 'true', 'a diaper');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now() - interval '40 minutes', now() - interval '4 minutes', '{"place":"Cot"}', 'after one test', null))->>'ok' = 'true', 'and a nap');
reset role;
update public.care_subjects set birth_date = current_date - 300 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table clock300 as select public.home_summary(:lana) as s, public.care_due_list(1) as d;
reset role;
update public.care_subjects set birth_date = null where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table clock_none as select public.home_summary(:lana) as s, public.care_due_list(1) as d;
reset role;
update public.care_subjects set birth_date = current_date - 400 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table clock400 as select public.home_summary(:lana) as s, public.care_due_list(1) as d;
reset role;
update public.care_subjects set birth_date = (select birth_date from lana6500) where id = :lana;
update public.care_entries set deleted_at = now() where note = 'after one test' and deleted_at is null;
select pg_temp.assert((select s#>>'{last,lana.feed,next_due}' is not null and s#>>'{last,lana.diaper,next_due}' is not null and s#>>'{last,lana.sleep,next_due}' is not null from clock300),
  'at 300 days the last feed, diaper and sleep each have a next due');
select pg_temp.assert((select s#>>'{last,lana.feed,next_due}' is not null and s#>>'{last,lana.diaper,next_due}' is not null and s#>>'{last,lana.sleep,next_due}' is not null from clock_none),
  'and with no birth date');
select pg_temp.assert((select s#>>'{last,lana.feed,next_due}' is null and s#>>'{last,lana.diaper,next_due}' is null and s#>>'{last,lana.sleep,next_due}' is null from clock400),
  'at 400 days none has a next due');
select pg_temp.assert((select s->'last'->'lana.feed' ? 'next_due' and s->'last'->'lana.diaper' ? 'next_due' and s->'last'->'lana.sleep' ? 'next_due' from clock400),
  'though the key is still there');
select pg_temp.assert((select (s->'last'->'lana.feed') - 'next_due' from clock400) = (select (s->'last'->'lana.feed') - 'next_due' from clock300),
  'and the rest of the last feed is the same at both ages');
select pg_temp.assert((select count(*) from clock300, jsonb_array_elements(d->'items') x where x->>'kind' = 'interval' and x->>'type_id' in ('lana.feed', 'lana.diaper', 'lana.sleep')) = 3,
  'the due list has a feed, a diaper and a sleep row at 300 days');
select pg_temp.assert((select count(*) from clock_none, jsonb_array_elements(d->'items') x where x->>'kind' = 'interval') = 3, 'and with no birth date');
select pg_temp.assert((select count(*) from clock400, jsonb_array_elements(d->'items') x where x->>'kind' = 'interval') = 0, 'and none at 400 days');

-- Vaccines from before a family joined, on the test child. The shape of the live child: her row made on
-- day 127, after the 2-month window closed and five days after the 4-month date, her 4-month doses not
-- recorded, now 165 days old. Birth and 2 months are earlier, except the dose recorded (it stays given);
-- the 4-month doses stay due, never overdue, and are listed.
update public.care_subjects set birth_date = current_date - 165,
  created_at = ((current_date - 165 + 127)::timestamp + interval '12 hours') at time zone (select timezone from tz6500) where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table book127 as select x from jsonb_array_elements((public.vaccines_list(:lana))->'items') x;
create temp table due127 as select x from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine';
reset role;
select pg_temp.assert((select string_agg(x->>'id' || ' ' || (x->>'status'), ', ' order by (x->>'due_age_days')::int, x->>'id') from book127 where (x->>'due_age_days')::int <= 122)
  = 'bcg_1 earlier, hepb_1 earlier, hexa_1 given, pcv_1 earlier, rota_1 earlier, hexa_2 due, pcv_2 due, rota_2 due',
  'joined on day 127: Birth and 2 months earlier but the dose recorded, 4 months due (its date was before the row, its window open)');
select pg_temp.assert(not exists (select 1 from due127 where x->>'visit' in ('Birth', '2 months')), 'Birth and 2 months are not in the due list');
select pg_temp.assert((select x->>'count' = '3' and x->>'overdue' = 'false' from due127 where x->>'visit' = '4 months'), 'the 4-month visit is, with its three doses, and not overdue at 165 days');
-- A family that was there on the dose's date (row made on day 120): the 4-month doses are overdue as before.
update public.care_subjects set created_at = ((current_date - 165 + 120)::timestamp + interval '12 hours') at time zone (select timezone from tz6500) where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table book120 as select x from jsonb_array_elements((public.vaccines_list(:lana))->'items') x;
create temp table due120 as select x from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine';
reset role;
select pg_temp.assert((select bool_and(x->>'status' = 'overdue') from book120 where x->>'visit' = '4 months'), 'joined on day 120, before the 4-month date: those doses are overdue at 165 days');
select pg_temp.assert((select x->>'count' = '3' and x->>'overdue' = 'true' from due120 where x->>'visit' = '4 months'), 'and listed as overdue');
-- One visit with a 28-day and a 60-day dose (the flu dose, switched on here), the row made between the two
-- closing days (211 and 243): the 60-day dose is still listed, alone, and the visit is not overdue.
update public.vaccine_schedule set is_active = true where id = 'flu_1';
update public.care_subjects set birth_date = current_date - 230,
  created_at = ((current_date - 230 + 220)::timestamp + interval '12 hours') at time zone (select timezone from tz6500) where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table book220 as select x from jsonb_array_elements((public.vaccines_list(:lana))->'items') x;
create temp table due220 as select x from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine';
reset role;
update public.vaccine_schedule set is_active = false where id = 'flu_1';
update public.care_subjects set birth_date = (select birth_date from lana6500), created_at = (select created_at from lana6500) where id = :lana;
select pg_temp.assert((select string_agg(x->>'id' || ' ' || (x->>'status'), ', ' order by x->>'id') from book220 where x->>'visit' = '6 months') = 'bopv_1 earlier, flu_1 due, hexa_3 earlier, pcv_3 earlier',
  'per dose: the 28-day doses of the visit are earlier, the 60-day dose is due');
select pg_temp.assert((select x->>'count' = '1' and x->>'label' = 'Vaccines, 6 months: Flu (seasonal) (1)' and x->>'overdue' = 'false' from due220 where x->>'visit' = '6 months'),
  'and the due list keeps that one dose, not overdue');
select pg_temp.assert((select birth_date = (select birth_date from lana6500) and created_at = (select created_at from lana6500) from public.care_subjects where id = :lana)
  and not (select is_active from public.vaccine_schedule where id = 'flu_1'), 'her age, her row''s date and the schedule are put back');

-- A late joiner: a new account makes a home for a child of 400 days. Birth to 12 months are earlier and
-- out of the due list; the 18-month visit is upcoming. Recording one earlier dose leaves the rest earlier.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000c651', 'late400@test.local') on conflict do nothing;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c651","role":"authenticated"}', false);
set role authenticated;
create temp table late400 as select public.household_create('Late at 400', 'Asia/Dubai', 'Omar', current_date - 400, 'Boy', 'Rami') as r;
select r->>'subject_id' as omar, r->>'household_id' as omar_home from late400 \gset
create temp table book400 as select x from jsonb_array_elements((public.vaccines_list(:'omar'))->'items') x;
create temp table due400 as select x from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine';
reset role;
select pg_temp.assert((select r->>'ok' from late400) = 'true', 'a family joins with a child of 400 days');
select pg_temp.assert((select count(*) = 13 and bool_and(x->>'status' = 'earlier') from book400 where (x->>'due_age_days')::int <= 365),
  'its Birth to 12-month doses (13) are all earlier');
select pg_temp.assert((select count(*) = 3 and bool_and(x->>'status' = 'upcoming') from book400 where x->>'visit' = '18 months'), 'the 18-month visit is upcoming');
select pg_temp.assert(not exists (select 1 from due400 where x->>'visit' in ('Birth', '2 months', '4 months', '6 months', '12 months')), 'none of the earlier visits is in the due list');
select pg_temp.assert((select x->>'overdue' = 'false' from due400 where x->>'visit' = '18 months'), 'the 18-month visit is, looking far enough ahead, and not overdue');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c651","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.vaccine_record(:'omar', 'bcg_1', current_date - 400, 'Hospital', null, null))->>'ok' = 'true', 'the family records BCG, given before they joined');
select pg_temp.assert((public.vaccine_record(:'omar', 'hepb_1', current_date - 401, null, null, null))->>'message' = 'That is before Omar was born.', 'a date before the birth names the child');
create temp table book400b as select x from jsonb_array_elements((public.vaccines_list(:'omar'))->'items') x;
create temp table due400b as select x from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'kind' = 'vaccine';
-- Another home's member is refused as before, both ways.
select pg_temp.assert((public.vaccines_list(:lana))->>'error' = 'not_found' and (public.vaccine_record(:lana, 'pcv_2', current_date, null, null, null))->>'error' = 'not_found',
  'the new family can neither read nor write Lana''s vaccine book');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'subject' <> 'Omar'), 'and its due list has only Omar');
reset role;
select pg_temp.assert((select string_agg(x->>'id' || ' ' || (x->>'status'), ', ' order by x->>'id') from book400b where x->>'visit' = 'Birth') = 'bcg_1 given, hepb_1 earlier',
  'the recorded dose is given and the other stays earlier');
select pg_temp.assert(not exists (select 1 from due400b where x->>'visit' = 'Birth'), 'the Birth visit stays out of the due list');
select pg_temp.assert((select count(*) from public.vaccinations where subject_id = :'omar' and deleted_at is null) = 1, 'one dose was recorded');
select pg_temp.assert(pg_get_userbyid((select proowner from pg_proc where oid = 'public.vaccine_record(uuid, text, date, text, text, text)'::regprocedure)) = 'app_rls',
  'vaccine_record still runs as app_rls');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.vaccines_list(:'omar'))->>'error' = 'not_found' and (public.vaccine_record(:'omar', 'hepb_1', current_date, null, null, null))->>'error' = 'not_found',
  'nor can Mido read or write Omar''s');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.care_due_list(400))->'items') x where x->>'subject' = 'Omar'), 'nor see him in his due list');
reset role;

-- A child of 380 days: the 12-month date was before the family joined, its window still open. Those doses
-- are due and listed, and stay due (never overdue) when her birth date and join date both move back 30 days.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000c652', 'late380@test.local') on conflict do nothing;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c652","role":"authenticated"}', false);
set role authenticated;
create temp table late380 as select public.household_create('Late at 380', 'Asia/Dubai', 'Noor', current_date - 380, 'Girl', 'Huda') as r;
select r->>'subject_id' as noor, r->>'household_id' as noor_home from late380 \gset
create temp table book380 as select x from jsonb_array_elements((public.vaccines_list(:'noor'))->'items') x;
create temp table due380 as select x from jsonb_array_elements((public.care_due_list(30))->'items') x where x->>'kind' = 'vaccine';
reset role;
create temp table noor6500 as select birth_date, created_at from public.care_subjects where id = :'noor';
update public.care_subjects set birth_date = birth_date - 30, created_at = created_at - interval '30 days' where id = :'noor';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c652","role":"authenticated"}', false);
set role authenticated;
create temp table book410 as select x from jsonb_array_elements((public.vaccines_list(:'noor'))->'items') x;
create temp table due410 as select x from jsonb_array_elements((public.care_due_list(30))->'items') x where x->>'kind' = 'vaccine';
reset role;
update public.care_subjects s set birth_date = n.birth_date, created_at = n.created_at from noor6500 n where s.id = :'noor';
select pg_temp.assert((select r->>'ok' from late380) = 'true', 'a family joins with a child of 380 days');
select pg_temp.assert((select count(*) = 2 and bool_and(x->>'status' = 'due') from book380 where x->>'visit' = '12 months'), 'her 12-month doses are due');
select pg_temp.assert((select x->>'count' = '2' and x->>'overdue' = 'false' from due380 where x->>'visit' = '12 months'), 'and listed');
select pg_temp.assert((select count(*) = 2 and bool_and(x->>'status' = 'due') from book410 where x->>'visit' = '12 months'), 'thirty days on, past the window, still due, not overdue');
select pg_temp.assert((select x->>'count' = '2' and x->>'overdue' = 'false' from due410 where x->>'visit' = '12 months'), 'and still listed, not overdue');
select pg_temp.assert((select s.birth_date = n.birth_date and s.created_at = n.created_at from public.care_subjects s, noor6500 n where s.id = :'noor'), 'her dates are put back');

-- The two late homes go, by their admins, through the app's own call.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c651","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.household_delete(:'omar_home', 'Late at 400'))->>'ok' = 'true', 'the 400-day home is deleted');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c652","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.household_delete(:'noor_home', 'Late at 380'))->>'ok' = 'true', 'and the 380-day home');
reset role;

-- The safe sleep skill is for a baby: it stops at 12 months.
select pg_temp.assert((select age_to_days from public.assistant_skills where id = 'safe_sleep') = 365, 'the safe sleep skill stops at 12 months');

-- An e-mail an admin listed is a note, not a way in (migration 7097: with "Confirm email" off,
-- whoever signed up first with the address became that member). The invite link is the way in.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.member_save(null, 'Cousin', 'cousin@test.local', 'family_carer', null, null, true, null))->>'ok' = 'true', 'Mido lists a cousin by e-mail');
reset role;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000c002', 'cousin@test.local') on conflict do nothing;
select pg_temp.assert((select user_id from public.members where email = 'cousin@test.local') is null, 'an account made, confirmed, with the listed e-mail is not linked to the row');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c002","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'no_member' and public.link_current_user() is null, 'nor when it signs in: it is in no home');
select pg_temp.assert((public.me())->>'message' ~ 'invite link' and (public.me())->>'message' !~ 'e-mail', 'and is told to ask for an invite link, not to have its e-mail added');
reset role;
select pg_temp.assert((select user_id from public.members where email = 'cousin@test.local') is null, 'the listed row stays free');
select pg_temp.act_as(:mido);
set role authenticated;
select (public.member_invite_create((select id from public.members where email = 'cousin@test.local')))->>'token' as cousin_token \gset
select pg_temp.assert((public.member_save((select id from public.members where email = 'cousin@test.local'), 'Cousin', 'cousin@test.local', 'family_carer', null, null, true, null))->>'ok' = 'true'
  and (select user_id from public.members where email = 'cousin@test.local') is null, 'saving the row again with that account''s e-mail links nothing either');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c002","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'cousin_token'))->>'ok' = 'true', 'the cousin opens the invite link');
select pg_temp.assert((public.me())->'household'->>'id' <> :khan_home and (public.me())->'member'->>'display_name' = 'Cousin', 'and lands in Mido''s home as the listed member');
reset role;
-- Migration 5700 waited for a confirmed e-mail; since 7097 no e-mail joins, confirmed or not.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.member_save(null, 'Neighbour', 'neighbour@test.local', 'family_carer', null, null, true, null))->>'ok' = 'true', 'Mido lists a neighbour by e-mail');
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-00000000c00a', 'neighbour@test.local', null) on conflict do nothing;
select pg_temp.assert((select user_id from public.members where email = 'neighbour@test.local') is null, 'an unconfirmed account is not linked when it is made');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c00a","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'no_member', 'nor when it signs in');
reset role;
select pg_temp.assert((select user_id from public.members where email = 'neighbour@test.local') is null, 'the listed row stays free');
update auth.users set email_confirmed_at = now() where id = '00000000-0000-4000-8000-00000000c00a';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c00a","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'no_member', 'and once confirmed, its sign-in still joins nothing');
reset role;
select pg_temp.assert((select user_id from public.members where email = 'neighbour@test.local') is null, 'the row is still free for its invite link');
delete from public.members where email = 'neighbour@test.local';
delete from auth.users where id = '00000000-0000-4000-8000-00000000c00a';
update public.care_entries set deleted_at = now() where note in ('khan test', 'cross-home test');

-- Definer functions see one home too (migration 4000): rows made in Mido's home,
-- then every definer function that takes an id, called from the Khans' with those ids.
select pg_temp.act_as(:dana);
set role authenticated;
select (public.note_save(null, 'cross-home note', false, false))->>'id' as x_note \gset
select (public.milk_add(100, 'fridge', now(), 'cross-home bottle'))->>'id' as x_bottle \gset
select (public.medicine_save(null, :lana, 'Cross-home medicine', 6, null, null))->>'id' as x_med \gset
select (public.chat_send('cross-home message', null))->>'id' as x_msg \gset
select (public.memory_add('Cross-home memory: the bottle is warmer on Tuesdays'))->>'id' as x_mem \gset
select (public.coach_plan_start(:lana, 'Cross-home goal', '[{"day":1,"step":"one"},{"day":2,"step":"two"}]'::jsonb))->>'id' as x_plan \gset
select pg_temp.assert((public.bag_toggle('00000000-0000-4000-8000-00000000d001', true))->>'ok' = 'true', 'Dana ticks a bag item');
select pg_temp.assert(:'x_note' is not null and :'x_bottle' is not null and :'x_med' is not null and :'x_msg' is not null and :'x_mem' is not null and :'x_plan' is not null, 'and makes a note, a bottle, a medicine, a message, a memory and a plan');
reset role;

select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.bag_reset())->>'ok' = 'true', 'Haitham resets his own bag');
select pg_temp.assert((select count(*) from jsonb_array_elements((public.memory_list())->'items') i where i->>'body' like 'Cross-home memory%') = 0, 'his memory list has none of hers');
select pg_temp.assert((public.note_remove(:'x_note'))->>'ok' = 'false', 'her note cannot be removed by id');
select pg_temp.assert((public.milk_consume(100, null))->'used' = '[]'::jsonb, 'her fridge is not his to drink from: his is empty');
select pg_temp.assert((public.medicine_remove(:'x_med'))->>'ok' = 'false', 'her medicine cannot be removed by id');
select pg_temp.assert((public.chat_remove(:'x_msg'))->>'ok' = 'false', 'nor her message');
select pg_temp.assert((public.memory_remove(:'x_mem'))->>'ok' = 'false', 'nor her memory');
select pg_temp.assert((public.coach_plan_stop(:'x_plan'))->>'ok' = 'false', 'nor her plan stopped');
select pg_temp.assert((public.member_photo_save(:wafa, 'members/x.jpg'))->>'ok' = 'false', 'nor Wafa''s photo set');
select pg_temp.assert((select (public.current_presence(:wafa)).id) is null, 'nor Wafa''s presence read');
select pg_temp.assert((public.attendance_toggle(:lilly))->>'ok' = 'false', 'nor Lilly clocked in');
select pg_temp.assert((public.care_entry_check(:'first_entry', 'ok', null))->>'ok' = 'false', 'nor Lana''s entry checked');
select pg_temp.assert((public.medicines_list(:lana))->>'ok' = 'false', 'nor her medicines listed');
select pg_temp.assert((public.coach_plan_active(:lana))->>'ok' = 'false' or (public.coach_plan_active(:lana))->'plan' is null, 'nor her plan seen');
reset role;
-- and, seen from above, nothing of hers moved
select pg_temp.assert((select checked from public.bag_items where id = '00000000-0000-4000-8000-00000000d001') = true, 'Dana''s tick is still there after his reset');
select pg_temp.assert((select deleted_at from public.notes where id = :'x_note') is null, 'her note is still there');
select pg_temp.assert((select used_at from public.milk_bottles where id = :'x_bottle') is null, 'her bottle is unused');
select pg_temp.assert((select is_active from public.medicines where id = :'x_med'), 'her medicine is still active');
select pg_temp.assert((select deleted_at from public.family_messages where id = :'x_msg') is null, 'her message is still there');
select pg_temp.assert((select deleted_at from public.assistant_memories where id = :'x_mem') is null, 'her memory is still there');
select pg_temp.assert((select status from public.coach_plans where id = :'x_plan') = 'active', 'her plan is still active');
select pg_temp.assert((select photo_path from public.members where id = :wafa) is null, 'Wafa''s photo is unchanged');
update public.notes set deleted_at = now() where id = :'x_note';
update public.milk_bottles set deleted_at = now() where id = :'x_bottle';
update public.medicines set is_active = false where id = :'x_med';
update public.family_messages set deleted_at = now() where id = :'x_msg';
update public.assistant_memories set deleted_at = now() where id = :'x_mem';
update public.coach_plans set status = 'stopped' where id = :'x_plan';
update public.bag_items set checked = false where id = '00000000-0000-4000-8000-00000000d001';

-- And it stays that way: a future definer function left with postgres would bypass the home policy.
select pg_temp.assert(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and pg_get_userbyid(p.proowner) <> 'app_rls'
      and p.proname not in ('current_member_id', 'has_permission', 'link_current_user', 'household_create', 'my_homes', 'home_switch', 'household_delete',
                            'timers_close_forgotten', 'timers_close_overdue', 'member_invite_create', 'member_invite_peek', 'member_invite_accept', 'members_accounts')) = 0,
  'every definer function in public belongs to app_rls, except the twelve that must see across homes or read the accounts');
select pg_temp.assert(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.prosecdef and pg_get_userbyid(p.proowner) <> 'app_rls'
      and p.proname not in ('current_household_id', 'only_household_id', 'home_for_new_rows', 'platform_home', 'shared_locked', 'photo_in_my_home',
                            'audit_write', 'handle_auth_user_created', 'care_custody_fill_module', 'care_entries_fill_module', 'seed_home',
                            'preview_member_id', 'timers_close_forgotten', 'timers_close_overdue', 'user_signed_in', 'agent_calls_total_today', 'session_alive')) = 0,
  'and so does every data-reading helper in private');
select pg_temp.assert(has_schema_privilege('app_rls', 'public', 'CREATE') and has_schema_privilege('app_rls', 'private', 'CREATE'), 'app_rls may own functions in both schemas (the transfer needs CREATE)');
-- And none of them may reach into the auth schema: the token is read through public.current_member_id()
-- and private.preview_member_id(), which stayed with postgres (migration 4900).
select pg_temp.assert(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc ~ 'auth\.') = 0,
  'no function app_rls owns names the auth schema');
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.chat_send('', 'home-' || :khan_home || '/chat/' || gen_random_uuid() || '.jpg'))->>'ok' = 'true', 'a chat photo under the home folder is accepted');
select pg_temp.assert((public.chat_send('', 'chat/' || gen_random_uuid() || '.jpg'))->>'ok' = 'true', 'and the old shape still is');
select pg_temp.assert((public.chat_send('', 'home-' || :khan_home || '/receipts/x.jpg'))->>'error' = 'bad_photo', 'but not another folder');
reset role;

-- Running many homes (migration 4100): shared definitions change only from the first home; backups per home
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->>'platform' = 'true', 'Mido''s home is the first, the platform home');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.me())->>'platform' = 'false', 'Haitham''s is not');
select pg_temp.assert((public.permission_set('family_carer', 'notes', 'delete', true))->>'error' = 'shared', 'he cannot change the permission matrix every home shares');
select pg_temp.assert((public.role_save('nanny', 'Nanny', null))->>'error' = 'shared', 'nor add a role');
select pg_temp.assert((public.entry_type_save('lana.feed', 'lana', 'feed', 'Feed!', null, null, 10, false, 180, (select fields from public.care_entry_types where id = 'lana.feed'), true, true))->>'error' = 'shared', 'nor edit an entry type');
select pg_temp.assert((public.skill_save('khan_skill', 'Khan skill', 'when', '{}', 'a body of at least twenty characters here', '', false, null, null, 100, true))->>'error' = 'shared', 'nor a helper skill');
reset role;
select pg_temp.assert((select label from public.care_entry_types where id = 'lana.feed') <> 'Feed!' and not exists (select 1 from public.roles where id = 'nanny') and not exists (select 1 from public.assistant_skills where id = 'khan_skill'), 'and nothing shared changed');
-- Nor straight through the tables (PostgREST): the write policies answer to the first home only.
select pg_temp.act_as(:haitham);
set role authenticated;
with u as (update public.permissions set allowed = true where role_id = 'family_carer' and module_id = 'notes' and action = 'delete' returning 1) select count(*) as n_perm from u \gset
select pg_temp.assert(:n_perm = 0, 'Haitham''s direct update of the matrix changes no row');
select pg_temp.assert(pg_temp.fails('insert into public.roles (id, label) values (''nanny'', ''Nanny'')'), 'his direct insert of a role is refused');
with u as (update public.care_entry_types set label = 'Feed!' where id = 'lana.feed' returning 1) select count(*) as n_type from u \gset
select pg_temp.assert(:n_type = 0, 'and so is a direct edit of an entry type');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
with u as (update public.care_entry_types set label = label where id = 'lana.feed' returning 1) select count(*) as n_mine from u \gset
select pg_temp.assert(:n_mine = 1, 'Mido, in the first home, still edits entry types directly');
reset role;
select pg_temp.assert(not exists (select 1 from public.roles where id = 'nanny') and (select label from public.care_entry_types where id = 'lana.feed') <> 'Feed!', 'and the shared tables are as they were');
insert into public.backups (path, household_id, rows) values ('home-khan/run-test', :khan_home, 1), ('home-ours/run-test', (select id from public.household where name = 'Our home'), 1);
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select count(*) from public.backups where path like 'home-khan/%') = 0 and (select count(*) from public.backups where path like 'home-ours/%') = 1, 'Mido lists his home''s backups, not the Khans''');
reset role;
delete from public.backups where path like 'home-%/run-test';

-- Photos per home: the bucket keeps each home to its own folder; what was there before is the first home's
select pg_temp.act_as(:mido);
set role authenticated;
insert into storage.objects (bucket_id, name) values ('photos', 'requests/before-many-homes.jpg');
insert into storage.objects (bucket_id, name) values ('photos', 'home-' || (select id from public.household where name = 'Our home') || '/chat/ours.jpg');
select pg_temp.assert(pg_temp.fails(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'photos', 'home-' || :khan_home || '/chat/sneaked.jpg')), 'Mido cannot upload into the Khans'' folder');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
insert into storage.objects (bucket_id, name) values ('photos', 'home-' || :khan_home || '/chat/zayd.jpg');
select pg_temp.assert(pg_temp.fails(format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'photos', 'requests/no-folder.jpg')), 'Haitham cannot upload outside his folder');
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'photos') = 1 and (select name from storage.objects where bucket_id = 'photos') like 'home-' || :khan_home || '/%', 'and sees only his home''s photo: not the old ones, not ours');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select count(*) from storage.objects where bucket_id = 'photos') = 2 and not exists (select 1 from storage.objects where name like 'home-' || :khan_home || '/%'), 'Mido sees the old photos and his home''s, not the Khans''');
reset role;
delete from storage.objects where bucket_id = 'photos';

-- A timer ends once, locked (migration 4200): the end is written under a row lock, and an
-- "add"-only member ending her own timer really ends it (the invoker update used to no-op).
update public.care_entries set ended_at = now() where type_id = 'lana.sleep' and ended_at is null and deleted_at is null;
insert into public.permissions (role_id, module_id, action, allowed) values ('home_carer', 'lana', 'view', true), ('home_carer', 'lana', 'add', true)
  on conflict (role_id, module_id, action) do update set allowed = true;
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action in ('edit', 'delete');
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert(public.has_permission('lana', 'add') and not public.has_permission('lana', 'edit'), 'Lilly may add to the log but not edit it');
select (public.care_entry_log(:lana, 'lana.sleep', now() - interval '20 minutes', null, '{}', null, null))->>'id' as lilly_sleep \gset
select pg_temp.assert(:'lilly_sleep' is not null, 'she starts a sleep');
select pg_temp.assert((public.care_entry_end(:'lilly_sleep', now()))->>'ok' = 'true', 'and ends it herself');
select pg_temp.assert((public.care_entry_end(:'lilly_sleep', now() - interval '10 minutes'))->>'error' = 'already_ended', 'a second end, with an earlier time, is refused');
reset role;
select pg_temp.assert((select ended_at from public.care_entries where id = :'lilly_sleep') is not null, 'and the row really carries her end (the add-only update used to change nothing)');
select pg_temp.assert((select ended_at from public.care_entries where id = :'lilly_sleep') > now() - interval '5 minutes', 'the first end, not the later one');
select pg_temp.assert(pg_get_userbyid((select proowner from pg_proc where proname = 'care_entry_end')) = 'app_rls', 'care_entry_end runs as app_rls, so its own permission checks decide, not the table policy');

-- One account in several homes (migration 4300): a person listed in two homes has a row in
-- each and runs as the chosen one; switching, making another home, and deleting one.
select email as mido_email from public.members where id = :mido \gset
select id as our_home from public.household where name = 'Our home' \gset
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.member_save(null, 'Mido', :'mido_email', 'family_carer', null, 'Zayd''s uncle', true, null))->>'ok' = 'true', 'Haitham lists Mido''s e-mail in the Khans'' home');
select pg_temp.assert((public.member_save(null, 'Dana', 'dana@test.local', 'family_carer', null, 'Zayd''s aunt', true, null))->>'ok' = 'true', 'and Dana''s');
-- The e-mails link nothing (migration 7097): each gets an invite link.
select (public.member_invite_create((select id from public.members where email = :'mido_email' and household_id = :khan_home)))->>'token' as mido_khan_token \gset
select (public.member_invite_create((select id from public.members where email = 'dana@test.local' and household_id = :khan_home)))->>'token' as dana_khan_token \gset
reset role;
select pg_temp.assert((select count(*) from public.members where email = :'mido_email') = 2, 'Mido has a row in each home');
select pg_temp.assert((select user_id from public.members where email = :'mido_email' and household_id = :khan_home) is null, 'the Khans'' row has no account until its link is opened');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home' and (public.me())->>'homes' = '1', 'Mido still runs as his own home, in one home only');
select pg_temp.assert((public.member_invite_accept(:'mido_khan_token'))->>'ok' = 'true', 'he opens the Khans'' link');
select pg_temp.assert((public.home_switch(:'our_home'))->>'ok' = 'true', 'and goes back to his own home');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home', 'Mido runs as his own home');
select pg_temp.assert(jsonb_array_length(public.my_homes()) = 2 and (public.me())->>'homes' = '2', 'and is told he is in two');
select pg_temp.assert((select count(*) from jsonb_array_elements(public.my_homes()) h where (h->>'current')::boolean and h->>'name' = 'Our home') = 1, 'with the current one marked');
select pg_temp.assert((public.home_switch(gen_random_uuid()))->>'error' = 'not_member', 'a home he is not in cannot be chosen');
select pg_temp.assert((public.home_switch(:khan_home))->>'ok' = 'true', 'he switches to the Khans');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'The Khans' and (public.me())->'role'->>'id' = 'family_carer', 'and from the next request runs as the family carer there');
select pg_temp.assert((public.me())->'subjects'->0->>'name' = 'Zayd' and (select count(*) from public.care_subjects) = 1, 'seeing Zayd and not Lana');
select pg_temp.assert(not public.has_permission('members', 'edit'), 'without his admin powers from home');
select pg_temp.assert((public.home_summary(:lana))->>'ok' = 'false', 'Lana''s summary is refused from there');
select pg_temp.assert((public.home_switch(:'our_home'))->>'ok' = 'true', 'he switches back');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home' and public.has_permission('members', 'edit'), 'and is the admin at home again');
reset role;
-- A scheduled job runs as one row in one home: its client names the row (lib/server/member.ts).
select id as mido_khan from public.members where email = :'mido_email' and household_id = :khan_home \gset
select set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.members where id = :mido), 'role', 'authenticated', 'member_id', :'mido_khan')::text, false);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'The Khans' and (public.me())->'role'->>'id' = 'family_carer', 'a job for Mido''s row in the Khans runs as that row, whatever his chosen home');
reset role;
select set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.members where id = :mido), 'role', 'authenticated', 'member_id', :haitham)::text, false);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home', 'a claim naming someone else''s row is ignored');
reset role;
-- The home on screen binds the request (migration 4500): the x-home header names it, and it counts only for a home the account is in.
select pg_temp.act_as(:mido);
select set_config('request.headers', jsonb_build_object('x-home', :khan_home)::text, false);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'The Khans' and (public.me())->'role'->>'id' = 'family_carer', 'a request from a screen showing the Khans runs as Mido''s row there, whatever his chosen home');
select pg_temp.assert((select count(*) from jsonb_array_elements(public.my_homes()) h where (h->>'current')::boolean and h->>'name' = 'The Khans') = 1, 'and the switcher marks it current');
reset role;
-- A named home the account is not in is a refusal, never a fallback (migration 4700).
select set_config('request.headers', jsonb_build_object('x-home', gen_random_uuid())::text, false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'not_in_home' and jsonb_array_length((public.me())->'homes') = 2, 'a header naming a home he is not in gets not_in_home, with his two homes to pick from');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.diaper', now(), null, '{"kind":"Wet"}', null, null))->>'ok' = 'false', 'and a write under it is refused, not redirected to his chosen home');
select pg_temp.assert((select count(*) from public.members) = 0, 'and he reads nothing');
reset role;
-- Revoked membership: a phone still showing the Khans after Mido is deactivated there.
update public.members set is_active = false where id = :'mido_khan';
select set_config('request.headers', jsonb_build_object('x-home', :khan_home)::text, false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'not_in_home', 'a home he was removed from refuses him the same way');
select pg_temp.assert((public.care_entry_log(:zayd, 'lana.diaper', now(), null, '{"kind":"Wet"}', null, null))->>'ok' = 'false', 'and his write into it is refused');
reset role;
update public.members set is_active = true where id = :'mido_khan';
select set_config('request.headers', '{"x-home":"not-a-uuid"}', false);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home', 'a header that is not an id names no home, so his chosen home applies');
reset role;
select set_config('request.headers', '', false);
-- Listed in a second home, Dana is not in it until she opens its link; then her chosen home is hers to pick.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home' and (public.me())->>'homes' = '1', 'Dana''s listed e-mail in the Khans gives her nothing there');
select pg_temp.assert((public.member_invite_accept(:'dana_khan_token'))->>'ok' = 'true' and (public.home_switch(:'our_home'))->>'ok' = 'true', 'she opens its link, then goes back home');
reset role;
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home' and (public.me())->>'homes' = '2', 'Dana''s row in the Khans carries her account; she stays at home');
reset role;
select pg_temp.assert((select count(*) from public.members where user_id = (select user_id from public.members where id = :dana) and is_active) = 2, 'both her rows carry her account');
-- A member makes another home and runs as it from then on.
select pg_temp.act_as(:haitham);
set role authenticated;
select (public.household_create('The Khans at the beach', 'Asia/Dubai', 'Zayd', current_date - 20, 'Boy', 'Haitham'))->>'household_id' as beach_home \gset
select pg_temp.assert(:'beach_home' is not null, 'Haitham, already in a home, makes another');
reset role;
insert into public.retired_rows (household_id, table_name, row) values (:'beach_home', 'shopping_items', '{"name":"Sunscreen"}');  -- as the server would, for the cascade check below
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'The Khans at the beach' and (public.me())->>'homes' = '2', 'and runs as it from the next request');
select pg_temp.assert((select count(*) from public.members) = 1 and (select count(*) from public.care_entries) = 0, 'a fresh home: himself and nothing else');
select pg_temp.assert((public.home_switch(:khan_home))->>'ok' = 'true', 'he goes back to the first');
reset role;
-- Deleting a home: its admin, by its exact name, never the first home on the deployment.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.household_delete(:khan_home, 'The Khans'))->>'ok' = 'false', 'Mido, a carer in the Khans'' home, cannot delete it');
select pg_temp.assert((public.household_delete(:'our_home', 'Our home'))->>'error' = 'platform', 'nor his own: the first home holds what every home shares');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.household_delete(:'our_home', 'Our home'))->>'ok' = 'false', 'Haitham cannot delete Mido''s home');
select pg_temp.assert((public.household_delete(:'beach_home', 'The Khans'))->>'error' = 'bad_name', 'nor his own without its exact name');
select pg_temp.assert((public.household_delete(:'beach_home', ' the khans at the beach '))->>'ok' = 'true', 'with the name, the beach home goes');
reset role;
select pg_temp.assert(not exists (select 1 from public.household where id = :'beach_home') and not exists (select 1 from public.members where household_id = :'beach_home') and not exists (select 1 from public.care_subjects where household_id = :'beach_home'), 'home, members and child are gone');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'household' and target_id = :'beach_home' and allowed) = 1, 'and the deletion is in the audit log, outliving the home');
select pg_temp.assert(exists (select 1 from public.home_cleanups where household_id = :'beach_home' and done_at is null and attempts = 0), 'and its file cleanup is queued for the server');
select pg_temp.assert(not exists (select 1 from public.retired_rows where household_id = :'beach_home'), 'and its share of the archived rows went with it');
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert(pg_temp.fails('select * from public.home_cleanups'), 'the cleanup queue is the server''s, not a member''s');
-- The rows of the dropped shopping and house tables (migration 4600) were kept, and are the server's too.
select pg_temp.assert(pg_temp.fails('select * from public.retired_rows'), 'the archive of retired rows is not a member''s to read');
reset role;
select pg_temp.assert((select count(*) from public.retired_rows where table_name = 'stores' and household_id = private.platform_home()) >= 1, 'the archive holds what the dropped tables held (the seeded stores, filed under the first home so a backup carries them)');
select pg_temp.assert(not exists (select 1 from pg_tables where schemaname = 'public' and tablename in ('shopping_items', 'tickets', 'hub_entities', 'stores')), 'and the tables themselves are gone');
select pg_temp.assert(not exists (select 1 from public.modules where id in ('shopping', 'maintenance')), 'with their modules');
-- And the pet (migration 4800): its subject and entry types archived and gone, the routines feature with it, every subject a child.
select pg_temp.assert((select count(*) from public.retired_rows where table_name in ('care_subjects', 'care_entry_types')) >= 8, 'the pet''s subject and its seven entry types are archived');
select pg_temp.assert(not exists (select 1 from public.care_subjects where kind <> 'child') and not exists (select 1 from public.modules where id = 'fanta') and not exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'care_routines'), 'and gone, with the module and the routines table');
select pg_temp.assert(pg_temp.fails('insert into public.care_subjects (module_id, kind, name) values (''lana'', ''pet'', ''Rex'')'), 'a care subject can only be a child now');
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'The Khans' and (public.me())->>'homes' = '1', 'Haitham is back to one home');
select pg_temp.assert((public.job_runs_list())->>'error' = 'not_allowed', 'the nightly jobs'' record is the platform home''s; another home does not read it');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home' and (public.me())->>'homes' = '2', 'Mido is at home, still listed in the Khans');
reset role;

-- Timers left on (migration 5200). In this test household only sleep and the night wake-up are
-- timers (the feed type's has_end is off here); live, a breastfeed is one too and gets the 20 min cap.
reset role;
insert into public.care_entries (client_id, subject_id, module_id, type_id, occurred_at, payload, logged_by, household_id) values
  ('cccccccc-0000-4000-8000-000000000001', :lana, 'lana', 'lana.wake', now() - interval '2 days', '{}', :mido, (select household_id from public.care_subjects where id = :lana));
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(
  not exists (select 1 from jsonb_array_elements((public.home_summary())->'ongoing') o
               where o->>'id' = (select id::text from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000001')),
  'a timer left on for more than a day is not running on the home screen');
select pg_temp.assert(pg_temp.fails('select public.timers_close_forgotten()'), 'the nightly timers job is the server''s, not a member''s');
select pg_temp.assert((private.timers_close_forgotten(interval '0', null))->>'error' = 'not_allowed', 'nor can a member reach every home through the helper');
select pg_temp.assert((private.timers_close_forgotten(interval '0', :lana))->>'error' = 'not_allowed', 'nor shorten the day-old rule');
select pg_temp.assert((private.timers_close_forgotten(interval '24 hours', :zayd))->>'error' = 'not_allowed', 'nor reach a child of another home');
reset role;
-- Nor a member who may not log for the child (the carer's role, with logging taken away for the check), nor a view-as preview.
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action = 'add';
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((private.timers_close_forgotten(interval '24 hours', :lana))->>'error' = 'not_allowed', 'nor can a member who may not log for the child');
reset role;
update public.permissions set allowed = true where role_id = 'home_carer' and module_id = 'lana' and action = 'add';
select pg_temp.preview_as(:mido, :lilly);
set role authenticated;
select pg_temp.assert((private.timers_close_forgotten(interval '24 hours', :lana))->>'error' = 'not_allowed', 'nor a view-as preview, which is read only');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
reset role;
-- An earlier check's feed is still open, two hours in; the limits (migration 5500) would close
-- it too, so it is ended by hand first and the count below is the wake-up's alone.
update public.care_entries set ended_at = occurred_at + interval '10 minutes' where client_id = 'aaaaaaaa-0000-4000-8000-000000000001' and ended_at is null;
-- The wake-up above was closed the moment Mido opened Home (migration 5500), so the nightly
-- gets a wake-up of its own, left on for two days with nobody opening Home in between.
insert into public.care_entries (client_id, subject_id, module_id, type_id, occurred_at, payload, logged_by, household_id) values
  ('cccccccc-0000-4000-8000-000000000007', :lana, 'lana', 'lana.wake', now() - interval '2 days', '{}', :mido, (select household_id from public.care_subjects where id = :lana));
-- As the server: its own key, no member behind it (the production cron), so no home in scope.
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
set role service_role;
select pg_temp.assert((public.timers_close_forgotten())->>'closed' = '1', 'the nightly job closes the night wake-up left on for two days, with no member behind it');
reset role;
select pg_temp.assert((select ended_at = occurred_at + interval '1 hour' and note like '%Timer left on; end set to 1 h.%' from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000001'),
  'a wake-up left on ends 1 h after it started, with a note');
-- A new start closes a timer of its type left on since yesterday instead of handing it back.
insert into public.care_entries (client_id, subject_id, module_id, type_id, occurred_at, payload, logged_by, household_id) values
  ('cccccccc-0000-4000-8000-000000000002', :lana, 'lana', 'lana.sleep', now() - interval '30 hours', '{}', :mido, (select household_id from public.care_subjects where id = :lana)),
  ('cccccccc-0000-4000-8000-000000000004', :lana, 'lana', 'lana.wake', now() - interval '30 hours', '{}', :mido, (select household_id from public.care_subjects where id = :lana));
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now(), null, '{}', null, 'cccccccc-0000-4000-8000-000000000003'))->>'ok' = 'true', 'a new sleep can start while one was left on since yesterday');
select pg_temp.assert((select ended_at is null from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000004'), 'only a timer of the same type is closed by the new start; the wake-up left on is not touched');
select pg_temp.assert((select ended_at = occurred_at + interval '12 hours' and note like '%Timer left on; end set to 12 h.%' from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000002'),
  'the sleep left on ends 12 h after it started, with a note, instead of being handed back');
reset role;
update public.care_entries set ended_at = now() where client_id in ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000004');
select pg_temp.assert((select ended_at = occurred_at + interval '1 hour' from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000007'), 'the nightly closed its wake-up at 1 h');

-- Timer limits (migration 5500): a feed runs an hour at most, a sleep a day. Past that it
-- is closed at its usual length the moment someone who may log for the child opens Home.
-- The feed is a timer for these checks, as in a home that breastfeeds (the demo's is).
select has_end as feed_was_timer from public.care_entry_types where id = 'lana.feed' \gset
update public.care_entry_types set has_end = true where id = 'lana.feed';
insert into public.care_entries (client_id, subject_id, module_id, type_id, occurred_at, payload, logged_by, household_id) values
  ('cccccccc-0000-4000-8000-000000000005', :lana, 'lana', 'lana.feed', now() - interval '2 hours', '{"method":"Breast","side":"Left"}', :mido, (select household_id from public.care_subjects where id = :lana)),
  ('cccccccc-0000-4000-8000-000000000006', :lana, 'lana', 'lana.sleep', now() - interval '20 hours', '{}', :mido, (select household_id from public.care_subjects where id = :lana));
select id as feed5 from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000005' \gset
select id as sleep6 from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000006' \gset
-- A member who may only look (the carer, logging taken away for the check) closes nothing.
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action = 'add';
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.home_summary(:lana))->>'ok' = 'true', 'Home still opens for a member who may not log');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.home_summary(:lana))->'ongoing') o where o->>'id' = :'feed5'), 'but a feed past the hour is not shown as running to anyone');
reset role;
update public.permissions set allowed = true where role_id = 'home_carer' and module_id = 'lana' and action = 'add';
select pg_temp.assert((select ended_at is null from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000005'), 'a member who may not log leaves the timer to be closed by one who may');
-- Nor a view-as preview.
select pg_temp.preview_as(:mido, :lilly);
set role authenticated;
select pg_temp.assert((private.timers_close_overdue(:lana))->>'error' = 'not_allowed', 'a view-as preview cannot close timers');
reset role;
-- Mido opens Home: the feed past the hour is closed at 20 min; the sleep at 20 h still runs.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.home_summary(:lana))->'ongoing') o where o->>'id' = :'sleep6'), 'a sleep of 20 hours is still running: the limit is a day');
reset role;
select pg_temp.assert((select ended_at = occurred_at + interval '20 minutes' and note like '%Timer left on; end set to 20 min.%' from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000005'),
  'the feed past the hour was closed at 20 min with a note when Home opened');
-- The real end, stopped on a phone with no signal and synced after the hour, replaces the guess.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_end(:'feed5', now() - interval '85 minutes'))->>'ok' = 'true', 'a real end replaces the end the limit guessed');
select pg_temp.assert((public.care_entry_end(:'feed5', now() - interval '80 minutes'))->>'error' = 'already_ended', 'and a second end is refused as before');
reset role;
select pg_temp.assert((select ended_at - occurred_at between interval '34 minutes' and interval '36 minutes' and (payload ? 'auto_end') = false and coalesce(note, '') not like '%Timer left on%' from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000005'),
  'the feed carries the real end, no guess flag and no note');
-- A hand that corrects a guessed end in the sheet wins over a stop that syncs later.
insert into public.care_entries (client_id, subject_id, module_id, type_id, occurred_at, payload, logged_by, household_id) values
  ('cccccccc-0000-4000-8000-000000000008', :lana, 'lana', 'lana.feed', now() - interval '3 hours', '{"method":"Breast","side":"Right"}', :mido, (select household_id from public.care_subjects where id = :lana));
select id as feed8 from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000008' \gset
select pg_temp.act_as(:mido);
set role authenticated;
select private.timers_close_overdue(:lana, 'lana.feed');
select pg_temp.assert((public.care_entry_update(:'feed8', now() - interval '3 hours', now() - interval '140 minutes', '{"method":"Breast","side":"Right","auto_end":true}'::jsonb, 'Timer left on; end set to 20 min.'))->>'ok' = 'true',
  'the sheet corrects a guessed end, sending the payload and note it was given');
select pg_temp.assert((public.care_entry_end(:'feed8', now() - interval '100 minutes'))->>'error' = 'already_ended', 'a stop syncing after the correction is refused');
reset role;
select pg_temp.assert((select ended_at - occurred_at between interval '39 minutes' and interval '41 minutes' and (payload ? 'auto_end') = false and note is null from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000008'),
  'the corrected end stays, the guess flag and its note are gone');
-- The same through the entry check: keeping or ending a flagged entry clears the flag.
update public.care_entries set ended_at = occurred_at + interval '20 minutes', payload = payload || '{"auto_end": true}', note = 'Timer left on; end set to 20 min.' where id = :'feed8';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_check(:'feed8', 'end', now() - interval '130 minutes'))->>'ok' = 'true', 'the check ends a flagged entry');
select pg_temp.assert((public.care_entry_end(:'feed8', now() - interval '100 minutes'))->>'error' = 'already_ended', 'and a stop syncing after that is refused too');
reset role;
select pg_temp.assert((select (payload ? 'auto_end') = false and note is null and payload->>'checked' = 'true' from public.care_entries where id = :'feed8'), 'the check cleared the flag and the note');
select pg_temp.assert((select ended_at is null from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000006'), 'the sleep of 20 hours was left alone');
-- Past the day, the sleep goes too, at 12 h.
update public.care_entries set occurred_at = now() - interval '25 hours' where client_id = 'cccccccc-0000-4000-8000-000000000006';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.home_summary(:lana))->'ongoing') o where o->>'id' = :'sleep6'), 'past a day the sleep is not running either');
reset role;
select pg_temp.assert((select ended_at = occurred_at + interval '12 hours' and note like '%Timer left on; end set to 12 h.%' from public.care_entries where client_id = 'cccccccc-0000-4000-8000-000000000006'),
  'a sleep past the day was closed at 12 h with a note when Home opened');
update public.care_entry_types set has_end = :'feed_was_timer' where id = 'lana.feed';

-- ============================================================================
-- Joining by invite link (migration 5300): an admin sends a link, whoever opens it
-- becomes that member, whatever e-mail they signed in with.
-- ============================================================================
\set c003 '''00000000-0000-4000-8000-00000000c003'''
\set c004 '''00000000-0000-4000-8000-00000000c004'''
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.member_invite_create(:wafa))->>'error' = 'not_allowed', 'a carer cannot make invite links');
select pg_temp.assert((public.members_accounts())->>'error' = 'not_allowed', 'nor see who has signed in');
reset role;
select pg_temp.preview_as(:mido, :lilly);
set role authenticated;
select pg_temp.assert((public.member_invite_create(:wafa))->>'error' = 'not_allowed', 'nor a view-as preview');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.members_accounts())->'members'->>'00000000-0000-4000-8000-000000000003' = 'never', 'Mido sees that Wafa''s account has never signed in');
select pg_temp.assert((public.member_invite_create(:haitham))->>'error' = 'not_found', 'and cannot make a link for a member of another home');
select (public.member_invite_create(:wafa))->>'token' as inv_wafa \gset
select pg_temp.assert((public.member_invite_create(:wafa))->>'ok' = 'true' and (public.member_invite_create(:wafa))->>'token' = :'inv_wafa', 'Mido makes a link for Wafa, and asking again hands back the same open link');
select pg_temp.assert((public.member_invite_create(:wafa))->>'signed_in' = 'false', 'which says she has not signed in yet');
select (public.me())->'household'->>'name' as home_name \gset
reset role;
-- Whoever opens the link, signed out, sees where it leads.
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.assert((public.member_invite_peek(:'inv_wafa'))->>'state' = 'open' and (public.member_invite_peek(:'inv_wafa'))->>'home' = :'home_name'
  and (public.member_invite_peek(:'inv_wafa'))->>'display_name' = 'Wafa' and (public.member_invite_peek(:'inv_wafa'))->>'invited_by' = 'Mido',
  'signed out, the link shows the home, the name and who sent it');
select pg_temp.assert((public.member_invite_peek(gen_random_uuid()))->>'error' = 'not_found', 'a made-up link shows nothing');
select pg_temp.assert(pg_temp.fails('select public.member_invite_accept(' || quote_literal(:'inv_wafa') || ')'), 'and cannot be accepted without signing in');
select pg_temp.assert(pg_temp.fails('select * from private.member_invites'), 'nor are the links readable');
reset role;
-- Wafa signs in with her real e-mail, one nobody listed: in no home, until the link.
insert into auth.users (id, email, last_sign_in_at) values (:c003, 'wafa.real@test.local', now());
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c003","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'no_member', 'an e-mail nobody listed is in no home');
create temp table joined as select public.member_invite_accept(:'inv_wafa') as r;
select pg_temp.assert((select r->>'ok' from joined) = 'true' and (select r->>'display_name' from joined) = 'Wafa', 'the link makes the account Wafa');
select pg_temp.assert((public.me())->>'ok' = 'true' and (public.me())->'member'->>'display_name' = 'Wafa' and (public.me())->'household'->>'name' = :'home_name', 'and me() is Wafa in the family home from now on');
select pg_temp.assert((select user_id = :c003 and email = 'wafa.real@test.local' from public.members where id = :wafa), 'the row carries her account and the e-mail she really signs in with');
select pg_temp.assert((public.member_invite_peek(:'inv_wafa'))->>'state' = 'joined', 'the link now says she is in');
select pg_temp.assert((public.member_invite_accept(:'inv_wafa'))->>'already' = 'true', 'and tapping it again just lands her there');
reset role;
select pg_temp.assert((select count(*) from auth.users where email = 'wafa@test.local') = 0, 'the placeholder account that never signed in is gone');
-- Nobody else can use it.
insert into auth.users (id, email, last_sign_in_at) values (:c004, 'stranger@test.local', now());
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c004","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'inv_wafa'))->>'state' = 'used', 'to another account the link is used');
select pg_temp.assert((public.member_invite_accept(:'inv_wafa'))->>'error' = 'used', 'and refused');
reset role;
-- A link never takes over an account that has signed in.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.members_accounts())->'members'->>'00000000-0000-4000-8000-000000000003' = 'signed_in', 'Mido now sees Wafa as signed in');
select (public.member_invite_create(:wafa))->>'token' as inv_wafa2 \gset
select pg_temp.assert((public.member_invite_create(:wafa))->>'signed_in' = 'true', 'a new link for her says so');
select (public.member_invite_create(:luda))->>'token' as inv_luda \gset
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c004","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'inv_wafa2'))->>'error' = 'taken', 'a stranger with her new link cannot become her');
reset role;
select pg_temp.assert((select user_id from public.members where id = :wafa) = :c003, 'she is still herself');
-- A week later the link is dead.
update private.member_invites set expires_at = now() - interval '1 hour' where token = :'inv_luda';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c004","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'inv_luda'))->>'state' = 'expired' and (public.member_invite_accept(:'inv_luda'))->>'error' = 'expired', 'an old link is refused');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
select (public.member_invite_create(:luda))->>'token' as inv_luda2 \gset
select pg_temp.assert(:'inv_luda2' <> :'inv_luda', 'asking again after it expired makes a new one');
reset role;
-- Someone already in the home as themselves stays themselves.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'inv_luda2'))->>'error' = 'already_member', 'Dana cannot become Luda: she is already in the home');
reset role;
-- Nor someone taken out of the home: an inactive row is made active again, never doubled.
update public.members set is_active = false where id = :dana;
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'inv_luda2'))->>'error' = 'inactive_member', 'nor can Dana, made inactive, come back as Luda');
reset role;
update public.members set is_active = true where id = :dana;
-- An account from another home joins this one too, and is in two homes.
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'inv_luda2'))->>'ok' = 'true', 'Haitham takes the place made for Luda');
select pg_temp.assert((public.me())->'member'->>'display_name' = 'Luda' and (public.me())->'household'->>'name' = :'home_name' and (public.me())->>'homes' = '2', 'and runs as the family home now, with the Khans in his switcher');
select pg_temp.assert((public.home_switch(:khan_home))->>'ok' = 'true' and (public.me())->'household'->>'name' = 'The Khans', 'and can switch back');
reset role;
select pg_temp.assert((select count(*) from auth.users where email = 'luda@test.local') = 0, 'Luda''s placeholder account is gone too');

-- Badges (migration 5900): won from the log, once, by whoever did it; nobody hands themselves one.
select household_id as fam_home from public.members where id = :dana \gset
insert into public.care_entries (subject_id, module_id, type_id, occurred_at, payload, household_id)
select :lana, 'lana', 'lana.pump', ((now() at time zone h.timezone)::date - d)::timestamp at time zone h.timezone + interval '10 hours',
       jsonb_build_object('amount_ml', ceil(h.milk_target_ml * 1.2)), h.id
  from public.household h, generate_series(1, 3) d
 where h.id = :'fam_home';
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.achievements_check())->'new') x where x->>'badge' = 'pump_goal' and x->>'tier' = '2' and x->>'mine' = 'true'), 'Dana wins three days on her pumping goal');
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.achievements_check())->'new') x where x->>'badge' = 'pump_beat' and x->>'tier' = '1'), 'and beating it by a tenth');
select pg_temp.assert(((public.achievements_list())->'numbers'->>'best_run')::int >= 3, 'the shelf has her best run');
select pg_temp.assert(((public.achievements_seen((select array_agg((x->>'id')::uuid) from jsonb_array_elements((public.achievements_check())->'new') x)))->>'seen')::int >= 2, 'she has seen them');
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'new') = 0, 'so they do not show again');
select pg_temp.assert((select count(*) from public.achievements where badge = 'pump_goal' and tier = 2) = 1, 'checking again wins nothing twice');
select pg_temp.assert(pg_temp.fails($q$insert into public.achievements (household_id, member_id, badge, tier) values (private.current_household_id(), public.current_member_id(), 'pump_goal', 5)$q$), 'nobody writes a badge for themselves');
select pg_temp.assert(pg_temp.fails($q$update public.achievements set tier = 5$q$) or (select count(*) from public.achievements where tier = 5) = 0, 'nor raises one');
reset role;
-- A run forgives one day off a week (migration 6900). On goal 6 and 5 days ago, nothing 4 days
-- ago, then the three days above: one run of five.
insert into public.care_entries (subject_id, module_id, type_id, occurred_at, payload, household_id)
select :lana, 'lana', 'lana.pump', ((now() at time zone h.timezone)::date - d)::timestamp at time zone h.timezone + interval '10 hours',
       jsonb_build_object('amount_ml', h.milk_target_ml), h.id
  from public.household h, unnest(array[5, 6]) d
 where h.id = :'fam_home';
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert(((public.achievements_list())->'numbers'->>'current_run')::int = 5 and ((public.achievements_list())->'numbers'->>'best_run')::int = 5, 'one day off in the week does not break her run: five days on goal, the day off not counted');
reset role;
-- A second day off inside the same week is not stepped over: on goal 9 and 8 days ago makes
-- the day 7 days ago the one forgiven, and the day 4 days ago ends that run.
insert into public.care_entries (subject_id, module_id, type_id, occurred_at, payload, household_id)
select :lana, 'lana', 'lana.pump', ((now() at time zone h.timezone)::date - d)::timestamp at time zone h.timezone + interval '10 hours',
       jsonb_build_object('amount_ml', h.milk_target_ml), h.id
  from public.household h, unnest(array[8, 9]) d
 where h.id = :'fam_home';
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert(((public.achievements_list())->'numbers'->>'current_run')::int = 3 and ((public.achievements_list())->'numbers'->>'best_run')::int = 4, 'a second day off in the same week is not forgiven: the older run ends at four, the newer stands at three');
select pg_temp.assert((select count(*) from public.achievements where badge = 'pump_goal' and tier = 2) = 1, 'and the medal she won is still hers');
reset role;
-- Yesterday missed: the run is still going today, because yesterday can be the day off.
update public.care_entries e set deleted_at = now()
  from public.household h
 where h.id = :'fam_home' and e.household_id = h.id and e.type_id = 'lana.pump'
   and (e.occurred_at at time zone h.timezone)::date = (now() at time zone h.timezone)::date - 1;
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert(((public.achievements_list())->'numbers'->>'current_run')::int = 2, 'a missed yesterday has not ended her run: it stands at two until today is over');
reset role;
-- And the day put back, for the checks below.
update public.care_entries e set deleted_at = null
  from public.household h
 where h.id = :'fam_home' and e.household_id = h.id and e.type_id = 'lana.pump'
   and (e.occurred_at at time zone h.timezone)::date = (now() at time zone h.timezone)::date - 1;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.achievements_check())->'new') x where x->>'badge' like 'pump%'), 'Mido is not handed Dana''s pumping badges');
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.achievements_list())->'earned') x where x->>'badge' = 'pump_goal' and x->>'member_name' = 'Dana'), 'but sees them on the family shelf');
select pg_temp.assert(((public.achievements_seen(array[(select id from public.achievements where badge = 'pump_goal' and tier = 2)]))->>'seen')::int = 0, 'and cannot mark Dana''s as seen');
reset role;
update public.achievements set seen_by = '{}' where badge = 'pump_goal' and tier = 2;
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.achievements_check())->'new') x where x->>'badge' = 'pump_goal' and x->>'tier' = '2'), 'viewing as Dana, Mido sees what she has not seen yet');
select pg_temp.assert((public.achievements_seen(array[(select id from public.achievements where badge = 'pump_goal' and tier = 2)]))->>'ok' = 'false', 'but cannot take her moment by closing it');
reset role;
select pg_temp.assert((select not (:dana = any (seen_by)) from public.achievements where badge = 'pump_goal' and tier = 2), 'so it still waits for Dana');
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.home_switch(:khan_home))->>'ok' = 'true', 'Haitham is back in the Khans'' home');
select pg_temp.assert((select count(*) from public.achievements) = 0, 'where the family''s badges are not his to see');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.achievements_check())->'new') x where x->>'badge' like 'pump%'), 'nor won by his home');
reset role;
set role anon;
select pg_temp.assert(pg_temp.fails('select public.achievements_check()'), 'signed out, no badges');
reset role;

-- Cheers and shared nights (migration 7000). By role: an admin cheers the other admin (the one
-- who pumps); a family carer and a home carer for the refusals; the other home for the walls.
\set an_admin :mido
\set the_pumper :dana
\set a_carer :wafa
\set a_home_carer :lilly
select display_name as admin_name from public.members where id = :an_admin \gset
select timezone as fam_tz from public.household where id = :'fam_home' \gset
with i as (insert into public.care_entries (subject_id, module_id, type_id, occurred_at, payload, household_id, logged_by, note)
           values (:lana, 'lana', 'lana.diaper', now() - interval '3 hours', '{"kind":"Wet"}', :'fam_home', :the_pumper, 'cheer test') returning id)
select id as c_hers from i \gset
with i as (insert into public.care_entries (subject_id, module_id, type_id, occurred_at, payload, household_id, logged_by, note)
           values (:lana, 'lana', 'lana.diaper', now() - interval '4 hours', '{"kind":"Wet"}', :'fam_home', :an_admin, 'cheer test') returning id)
select id as c_his from i \gset
select id as c_medal from public.achievements where badge = 'pump_goal' and tier = 2 and member_id = :the_pumper \gset
-- Earlier checks leave the home carer able to see the child's log; here she is as the seed makes her.
create temp table perm7000 as select role_id, module_id, action, allowed from public.permissions where role_id = 'home_carer' and module_id = 'lana';
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana';
select pg_temp.assert((select count(*) from public.care_entries e where e.deleted_at is null and (e.logged_by = :the_pumper or e.attributed_to = :the_pumper)
  and (e.occurred_at at time zone :'fam_tz')::date = (now() at time zone :'fam_tz')::date - 3) = 0, 'the pumping parent saved nothing three days ago (the check below leans on it)');
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers', null, '  Thank you  '))->>'id' is not null, 'an admin cheers an entry the other parent saved');
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers', null, 'Proud of you'))->>'already' = 'true', 'the same cheer again says it is already sent');
select pg_temp.assert((public.cheer_send(:the_pumper, 'day', null, (now() at time zone :'fam_tz')::date, 'Proud of you'))->>'id' is not null, 'and cheers her day');
select pg_temp.assert((public.cheer_send(:the_pumper, 'medal', :'c_medal', null, 'You are doing so much'))->>'id' is not null, 'and a medal that is hers');
-- The refusals.
select pg_temp.assert((public.cheer_send(:an_admin, 'log', :'c_his', null, 'Thank you'))->>'ok' = 'false', 'nobody cheers themselves');
select pg_temp.assert((public.cheer_send(null, 'log', :'c_hers', null, 'Thank you'))->>'ok' = 'false', 'nor nobody');
select pg_temp.assert((public.cheer_send(:a_home_carer, 'day', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false', 'a member who cannot see the child''s log cannot be cheered: it would never show');
select pg_temp.assert((public.cheer_send(:haitham, 'day', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false', 'nor a member of another home');
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_his', null, 'Thank you'))->>'ok' = 'false', 'an entry she did not save is not hers to be cheered for');
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', gen_random_uuid(), null, 'Thank you'))->>'ok' = 'false', 'nor an entry that does not exist');
select pg_temp.assert((public.cheer_send(:the_pumper, 'medal', gen_random_uuid(), null, 'Thank you'))->>'ok' = 'false', 'nor a medal that does not exist');
select pg_temp.assert((public.cheer_send(:the_pumper, 'medal', :'c_hers', null, 'Thank you'))->>'ok' = 'false', 'an entry is not a medal');
select pg_temp.assert((public.cheer_send(:the_pumper, 'day', null, (now() at time zone :'fam_tz')::date + 1, 'Thank you'))->>'ok' = 'false', 'a day that has not come is refused');
select pg_temp.assert((public.cheer_send(:the_pumper, 'day', null, (now() at time zone :'fam_tz')::date - 7, 'Thank you'))->>'ok' = 'false', 'and a day more than a week back');
select pg_temp.assert((public.cheer_send(:the_pumper, 'day', null, (now() at time zone :'fam_tz')::date - 3, 'Thank you'))->>'ok' = 'false', 'and a day she saved nothing on');
select pg_temp.assert((public.cheer_send(:the_pumper, 'day', :'c_hers', (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false', 'a day cheer names a day, not an entry');
select pg_temp.assert((public.cheer_send(:the_pumper, 'week', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false', 'a kind that does not exist is refused');
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers', null, '   '))->>'error' = 'bad_words', 'a cheer needs words');
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers', null, repeat('a', 81)))->>'error' = 'bad_words', 'and no more than one short line');
select pg_temp.assert((public.cheer_send(:the_pumper, 'night', null, (now() at time zone :'fam_tz')::date - 1, 'Thank you'))->>'ok' = 'false', 'a night she has not said yes to sharing cannot be cheered');
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'and the other admin is told nothing about it');
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'cheers') = 0, 'the sender is not handed the cheers he sent');
select pg_temp.assert(pg_temp.fails('select * from public.cheers') and pg_temp.fails($q$insert into public.cheers (household_id, from_member, to_member, about, ref_day, words) values (private.current_household_id(), public.current_member_id(), '00000000-0000-4000-8000-000000000002', 'day', current_date, 'x')$q$)
  and pg_temp.fails($q$update public.cheers set words = 'x'$q$) and pg_temp.fails('delete from public.cheers'), 'nobody reads or writes the table itself');
reset role;
select pg_temp.assert((select count(*) from public.cheers where from_member = :an_admin and to_member = :the_pumper) = 3 and (select words from public.cheers where about = 'log') = 'Thank you',
  'three cheers stored, once each, the words trimmed');
-- A receiver on the simple screen: there is no place to show it yet, so the sender is told.
update public.members set simple_mode = true where id = :the_pumper;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers', null, 'Thank you'))->>'error' = 'simple_screen', 'a cheer to someone on the simple screen is refused in plain words');
reset role;
update public.members set simple_mode = false where id = :the_pumper;
-- A dozen in a day is plenty.
insert into public.cheers (household_id, from_member, to_member, about, ref_day, words)
select :'fam_home', :an_admin, :a_carer, 'day', date '2000-01-01' + g, 'plenty test' from generate_series(1, 12) g;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers', null, 'Thank you'))->>'already' = 'true', 'past the day''s dozen, one already sent still says so');
select pg_temp.assert((public.cheer_send(:a_carer, 'medal', gen_random_uuid(), null, 'Thank you'))->>'ok' = 'false', 'and one that was never allowed is still refused');
reset role;
with i as (insert into public.care_entries (subject_id, module_id, type_id, occurred_at, payload, household_id, logged_by, note)
           values (:lana, 'lana', 'lana.diaper', now() - interval '5 hours', '{"kind":"Wet"}', :'fam_home', :the_pumper, 'cheer test') returning id)
select id as c_hers2 from i \gset
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.cheer_send(:the_pumper, 'log', :'c_hers2', null, 'Thank you'))->>'error' = 'plenty', 'a thirteenth cheer in a day is refused, kindly');
reset role;
delete from public.cheers where words = 'plenty test';
-- Her switch: hers alone.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check()) ? 'night_share' and (public.achievements_check())->>'night_share' is null and (public.me_night_share())->>'night_share' is null,
  'she has not been asked yet, and her Home and her Display are told so');
select pg_temp.assert(not ((public.me())->'member' ? 'night_share'), 'her row in members carries nothing about it: every admin may edit that row and every carer may read it');
select pg_temp.assert(jsonb_array_length((public.me_night_share())->'parents') = 1 and (public.me_night_share())->'parents'->0->>'name' = :'admin_name' and (public.me_night_share())->'parents'->0->>'id' = :an_admin::text,
  'her Display is told the other parent, by name and id');
select pg_temp.assert((public.me_night_share_set(null))->>'ok' = 'false', 'her switch takes yes or no, not nothing');
select pg_temp.assert((public.me_night_share_set(false))->>'ok' = 'true', 'she says no');
reset role;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.cheer_send(:the_pumper, 'night', null, (now() at time zone :'fam_tz')::date - 1, 'Thank you'))->>'ok' = 'false' and jsonb_array_length((public.achievements_check())->'nights') = 0, 'after a no, still nothing for the other admin');
reset role;
select pg_temp.preview_as(:an_admin, :the_pumper);
set role authenticated;
select pg_temp.assert((public.me_night_share_set(true))->>'ok' = 'false', 'an admin viewing as her cannot say yes for her');
select pg_temp.assert((public.me_night_share())->>'night_share' is null and (public.achievements_check())->>'night_share' is null, 'nor read that she said no');
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'cheers') = 0, 'nor read the cheers that wait for her');
select pg_temp.assert((public.cheers_seen(array[(select gen_random_uuid())]))->>'ok' = 'false' and (public.cheer_send(:a_carer, 'day', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false', 'nor mark them seen, nor send one in her name');
reset role;
select pg_temp.assert((select share from public.night_shares where member_id = :the_pumper) = false and (select count(*) from public.cheers where to_member = :the_pumper and seen_at is not null) = 0, 'her no stands and her cheers still wait');
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.me_night_share_set(true, array[:an_admin::uuid]))->>'night_share' = 'true', 'she says yes to the parent her screen named');
reset role;
select pg_temp.assert((select share and told = array[:an_admin::uuid] from public.night_shares where member_id = :the_pumper) and (select count(*) from public.night_shares) = 1, 'her answer is stored with the parent she said yes to, and nobody else has one');
-- The other parent cannot reach her answer any other way: not by reading it, not by writing it.
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(pg_temp.fails('select * from public.night_shares') and pg_temp.fails($q$update public.night_shares set share = false$q$) and pg_temp.fails('delete from public.night_shares')
  and pg_temp.fails($q$insert into public.night_shares (member_id, household_id, share) values ('00000000-0000-4000-8000-000000000003', private.current_household_id(), true)$q$),
  'an admin can neither read nor write anyone''s answer directly');
select pg_temp.assert(pg_temp.fails('select private.night_share_of(public.current_member_id())'), 'nor ask the helper that reads it');
select pg_temp.assert((public.achievements_check())->>'night_share' is null and (public.me_night_share())->>'night_share' is null, 'his own Home and Display are told only about himself: not asked yet');
reset role;
select pg_temp.act_as(:a_carer);
set role authenticated;
select pg_temp.assert(pg_temp.fails('select * from public.night_shares'), 'a family carer cannot read it either');
reset role;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'night_share' = 'true' and (public.me_night_share())->>'night_share' = 'true', 'her own Home and Display know her yes');
reset role;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'nights' = jsonb_build_array(jsonb_build_object('member_id', :the_pumper::uuid, 'cheered', false)), 'now the other admin is told she shares, and that he has not cheered last night');
select pg_temp.assert((public.cheer_send(:the_pumper, 'night', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false', 'a night cheer is for last night only');
select pg_temp.assert((public.cheer_send(:the_pumper, 'night', :'c_hers', (now() at time zone :'fam_tz')::date - 1, 'Thank you'))->>'ok' = 'false', 'and names a night, not an entry');
select pg_temp.assert((public.cheer_send(:the_pumper, 'night', null, (now() at time zone :'fam_tz')::date - 1, 'Rest, I have the morning'))->>'id' is not null, 'he cheers her night');
select pg_temp.assert((public.achievements_check())->'nights'->0->>'cheered' = 'true', 'and Home knows he has');
reset role;
select pg_temp.act_as(:a_carer);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'a family carer is told nothing about anyone''s night');
select pg_temp.assert((public.cheer_send(:the_pumper, 'night', null, (now() at time zone :'fam_tz')::date - 1, 'Thank you'))->>'ok' = 'false', 'and cannot cheer one');
select pg_temp.assert((public.cheer_send(:the_pumper, 'day', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'id' is not null, 'but can cheer her day');
reset role;
select pg_temp.act_as(:a_home_carer);
set role authenticated;
select pg_temp.assert(not ((public.achievements_check()) ? 'nights') and not ((public.achievements_check()) ? 'cheers') and (public.cheer_send(:the_pumper, 'day', null, (now() at time zone :'fam_tz')::date, 'Thank you'))->>'ok' = 'false',
  'a home carer, who has no child''s log, gets neither key and sends no cheer');
reset role;
-- Receiving: hers alone, oldest first, with what each is about; gone once opened.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'cheers') = 5, 'five cheers wait for her');
select pg_temp.assert((public.achievements_check())->'cheers'->0->>'about' = 'log' and (public.achievements_check())->'cheers'->0->>'from_name' = :'admin_name' and (public.achievements_check())->'cheers'->0->>'words' = 'Thank you'
  and (public.achievements_check())->'cheers'->0->>'type_label' is not null and (public.achievements_check())->'cheers'->0->>'occurred_at' is not null, 'the oldest first: who sent it, the words, and the entry it is about');
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.achievements_check())->'cheers') x where x->>'about' = 'medal' and x->>'badge' = 'pump_goal' and x->>'tier' = '2'), 'the medal cheer says which medal');
select pg_temp.assert(exists (select 1 from jsonb_array_elements((public.achievements_check())->'cheers') x where x->>'about' = 'night' and (x->>'ref_day')::date = (now() at time zone :'fam_tz')::date - 1), 'the night cheer says which night');
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'she is told nothing about her own night');
select (public.achievements_check())->'cheers'->0->>'id' as c_first \gset
reset role;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(((public.cheers_seen(array[:'c_first'::uuid]))->>'seen')::int = 0, 'the sender cannot mark it seen for her');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert(((public.cheers_seen(array[:'c_first'::uuid]))->>'seen')::int = 0 and jsonb_array_length(coalesce((public.achievements_check())->'cheers', '[]'::jsonb)) = 0
  and (public.cheer_send(:the_pumper, 'log', :'c_hers', null, 'Thank you'))->>'ok' = 'false', 'another home sees none of it, marks none of it and cannot cheer into this one');
reset role;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert(((public.cheers_seen(array[:'c_first'::uuid]))->>'seen')::int = 1 and jsonb_array_length((public.achievements_check())->'cheers') = 4, 'she opens the first and four wait');
select pg_temp.assert(((public.cheers_seen(array[:'c_first'::uuid]))->>'seen')::int = 0, 'opening it again marks nothing twice');
select pg_temp.assert(((public.cheers_seen((select array_agg((x->>'id')::uuid) from jsonb_array_elements((public.achievements_check())->'cheers') x)))->>'seen')::int = 4 and jsonb_array_length((public.achievements_check())->'cheers') = 0, 'and once all are opened none comes back');
reset role;
-- Her yes was to the parent named when she gave it. Another parent joins the home: her yes
-- waits, for everyone, until she has been asked again with the new name in front of her.
update public.members set role_id = 'admin' where id = :a_carer;
select pg_temp.act_as(:a_carer);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'a parent who joined after her yes is told nothing');
reset role;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0 and (public.cheer_send(:the_pumper, 'night', null, (now() at time zone :'fam_tz')::date - 1, 'Thank you'))->>'ok' = 'false',
  'and the parent she did say yes to hears nothing either until she has answered again');
reset role;
select pg_temp.assert((select count(*) from public.night_shares where member_id = :the_pumper and share) = 1, 'her stored yes is still there: nobody but her touches it');
-- Her screen was open before the new parent joined: it still names one. A yes from it names
-- one, so it is not a yes to both, and nobody is told.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.me_night_share_set(true, array[:an_admin::uuid]))->>'night_share' is null, 'a yes from a screen that named only the first parent does not reach the second: it waits');
reset role;
select pg_temp.act_as(:a_carer);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'so the new parent is still told nothing');
reset role;
-- She opens her Home: it asks her again, and the waiting yes is ended there and then, so
-- that it cannot come back by itself.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'night_share' is null and jsonb_array_length((public.me_night_share())->'parents') = 2, 'her Home asks her again, and her Display names both');
reset role;
select pg_temp.assert((select count(*) from public.night_shares where member_id = :the_pumper) = 0, 'the waiting yes is gone from the moment her own screen showed it as off');
update public.members set role_id = 'family_carer' where id = :a_carer;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'the new parent leaves again: her old yes does not come back by itself');
reset role;
update public.members set role_id = 'admin' where id = :a_carer;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.me_night_share_set(true, array[:an_admin::uuid, :a_carer::uuid]))->>'night_share' = 'true', 'she says yes to both');
reset role;
select pg_temp.act_as(:a_carer);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'nights'->0->>'member_id' = :the_pumper::text, 'now the new parent is told');
reset role;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'nights'->0->>'cheered' = 'true', 'and the first one again, with the cheer he already sent');
reset role;
-- A parent leaving changes nothing for those who stay.
update public.members set role_id = 'family_carer' where id = :a_carer;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 1, 'one parent fewer: her yes still holds for the one who stays');
reset role;
-- Sharing is between parents: a yes she gave as one ends when she opens Home as a carer.
update public.members set role_id = 'family_carer' where id = :the_pumper;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'night_share' is null, 'no longer a parent: her Home is told nothing about a switch');
reset role;
update public.members set role_id = 'admin' where id = :the_pumper;
select pg_temp.assert((select count(*) from public.night_shares where member_id = :the_pumper) = 0, 'and the yes she gave as a parent is gone');
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'a parent again: nothing is told until she says yes again');
reset role;
-- And a no is a no whoever joins.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.me_night_share_set(false))->>'night_share' = 'false', 'she says no');
reset role;
update public.members set role_id = 'admin' where id = :a_carer;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'night_share' = 'false', 'a no stays a no when a parent joins: she is not asked again');
reset role;
update public.members set role_id = 'family_carer' where id = :a_carer;
-- "Her" must mean her: an admin cannot point her member row at another account and sign in
-- as her. The same write as the database owner goes through, so it is the role that is refused.
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(pg_temp.fails($q$update public.members set user_id = '00000000-0000-4000-8000-00000000c004' where id = '00000000-0000-4000-8000-000000000002'$q$)
  and pg_temp.fails($q$update public.members set user_id = null where id = '00000000-0000-4000-8000-000000000002'$q$),
  'an admin cannot re-point or clear the account a member row is linked to');
select pg_temp.assert(not pg_temp.fails($q$update public.members set relationship = relationship where id = '00000000-0000-4000-8000-000000000002'$q$), 'while the rest of her row is his to edit as before');
reset role;
begin;
update public.members set user_id = '00000000-0000-4000-8000-00000000c004' where id = :the_pumper;
select pg_temp.assert((select user_id = '00000000-0000-4000-8000-00000000c004' from public.members where id = :the_pumper), 'the same write by the database owner goes through: only the signed-in role is refused');
rollback;
select pg_temp.assert((select user_id from public.members where id = :the_pumper) = '00000000-0000-4000-8000-000000000002', 'and her row still carries her own account');
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.achievements_check())->'nights') = 0, 'and the other admin is told nothing from then on');
reset role;
set role anon;
select pg_temp.assert(pg_temp.fails($q$select public.cheer_send('00000000-0000-4000-8000-000000000002', 'day', null, current_date, 'x')$q$) and pg_temp.fails('select public.cheers_seen(array[gen_random_uuid()])')
  and pg_temp.fails('select public.me_night_share_set(true)') and pg_temp.fails('select public.me_night_share()'), 'signed out: no cheers, no switch');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where detail::text like '%night%' or target_table = 'night_shares') = 0, 'her answer leaves no line in the audit log, which every admin can read');
-- Put back: the entries made for these checks, her switch, and the cheers.
update public.care_entries set deleted_at = now() where note = 'cheer test';
delete from public.night_shares;
delete from public.cheers;
update public.permissions p set allowed = f.allowed from perm7000 f where p.role_id = f.role_id and p.module_id = f.module_id and p.action = f.action;

-- Migration 6100: the feed gap counts her age on the home's calendar, not the server's (UTC).
-- At UTC+14 the home's date is ahead of UTC for most of the day, so a check on the home's
-- date tells the two apart: 183 days at home is past 6 months (4 h), 182 is not (3 h).
create temp table mido_tz as select h.id, h.timezone from public.household h join public.members m on m.household_id = h.id where m.id = :mido;
update public.household set timezone = 'Pacific/Kiritimati' where id = (select id from mido_tz);
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(private.feed_every_min((now() at time zone 'Pacific/Kiritimati')::date - 183) = 240
  and private.feed_every_min((now() at time zone 'Pacific/Kiritimati')::date - 182) = 180, 'the feed gap changes at the home''s midnight');
reset role;
update public.household h set timezone = t.timezone from mido_tz t where h.id = t.id;
select pg_temp.assert(not has_function_privilege('anon', 'private.feed_every_min(date)', 'execute'), 'anon still cannot call the feed gap');

-- The rows every home shares name no family (migration 5400): a new home reads its own names only.
do $$
declare t record; v_n bigint;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('household', 'job_runs')
              and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'household_id' and not a.attisdropped) loop
    execute format($q$select count(*) from public.%I t where t::text ~ '\m(Lana|Dana|Mido|Wafa|Luda|Lilly|Fanta)\M' or t::text ~* 'while dana'$q$, t.relname) into v_n;
    if v_n > 0 then raise exception 'ASSERT FAILED: % shared row(s) in % name the first family', v_n, t.relname; end if;
  end loop;
  raise notice 'ok  - shared rows (modules, roles, play ideas, skills, types…) name no family';
end $$;

-- The helper's write cards (13 November): each card calls the screen's own RPC as the member
-- who taps it, so each refuses whom the screen refuses. Permissions are set here, not inherited.
reset role;
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action in ('add', 'edit', 'delete');
update public.permissions set allowed = true  where role_id = 'family_carer' and module_id = 'lana' and action in ('add', 'edit');
update public.permissions set allowed = false where role_id = 'family_carer' and module_id = 'lana' and action = 'delete';
select pg_temp.act_as(:mido);
set role authenticated;
create temp table hc as select ((public.care_entry_log(:lana, 'lana.feed', now() - interval '5 minutes', null, '{"method":"Bottle","amount_ml":120}'::jsonb, 'helper cards test', null))->>'id')::uuid as id;
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.custody_set(:lana, :lilly))->>'error' = 'not_allowed', 'helper card: a member who cannot log for her cannot say who has her');
select pg_temp.assert((public.care_entry_update((select id from hc), now(), null, '{"method":"Bottle","amount_ml":90}'::jsonb, null))->>'error' = 'not_allowed', 'helper card: nor change an entry');
select pg_temp.assert((public.care_entry_delete((select id from hc)))->>'error' = 'not_allowed', 'helper card: nor delete one');
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((public.custody_set(:lana, :wafa))->>'ok' = 'true', 'helper card: Wafa says she has Lana now');
select pg_temp.assert((public.care_entry_update((select id from hc), (select occurred_at from public.care_entries where id = (select id from hc)), null, '{"method":"Bottle","amount_ml":90}'::jsonb, null))->>'ok' = 'true', 'helper card: Wafa (may edit) changes the bottle to 90 ml');
select pg_temp.assert((public.care_entry_delete((select id from hc)))->>'error' = 'not_allowed', 'helper card: Wafa (may not delete) cannot delete it');
reset role;
select pg_temp.assert((select payload->>'amount_ml' from public.care_entries where id = (select id from hc)) = '90'
  and (select deleted_at from public.care_entries where id = (select id from hc)) is null, 'the change stuck, and the refused delete left the entry in place');
select pg_temp.assert((select m.display_name from public.care_custody c join public.members m on m.id = c.member_id where c.subject_id = :lana order by c.since desc, c.id desc limit 1) = 'Wafa', 'who has Lana is now Wafa');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_delete((select id from hc)))->>'ok' = 'true', 'helper card: an admin deletes it');
reset role;
select pg_temp.assert((select deleted_at from public.care_entries where id = (select id from hc)) is not null, 'and it is gone from the log');

-- Diaper, never nappy (migration 6200): no helper skill or play idea says nappy, and the
-- illness skill wakes for diapers as well as nappies.
reset role;
select pg_temp.assert(not exists (select 1 from public.assistant_skills where body ~* '\mnapp(y|ies)\M' or "when" ~* '\mnapp(y|ies)\M'), 'no helper skill says nappy');
select pg_temp.assert(not exists (select 1 from public.activities where title ~* '\mnapp(y|ies)\M' or how ~* '\mnapp(y|ies)\M' or why ~* '\mnapp(y|ies)\M'), 'no play idea says nappy');
select pg_temp.assert((select triggers @> array['dry diapers', 'fewer diapers', 'dry nappies'] from public.assistant_skills where id = 'illness'), 'the illness skill wakes for diapers, and still for nappies');

-- Family words (migration 6300): the + sheet's labels match Home's rows (Pump, Medicine).
select pg_temp.assert((select label from public.care_entry_types where id = 'lana.pump') = 'Pump'
  and (select label from public.care_entry_types where id = 'lana.medication') = 'Medicine'
  and (select label from public.care_entry_types where id = 'lana.diaper') = 'Diaper', 'entry types match Home''s rows: Diaper, Pump, Medicine');

-- Milk past its time can only be binned (migration 6400): no thaw, warm, use or freeze brings it
-- back, a warmed bottle is not warmed again, and signed-out callers cannot run it at all.
reset role;
update public.permissions set allowed = true where role_id = 'admin' and module_id = 'lana' and action = 'add';
select pg_temp.act_as(:dana);
set role authenticated;
create temp table mf as select
  ((public.milk_add(91, 'fridge',  now() - interval '5 days',   'fresh test'))->>'id')::uuid as old_fridge,
  ((public.milk_add(92, 'freezer', now() - interval '7 months', 'fresh test'))->>'id')::uuid as old_bag,
  ((public.milk_add(93, 'fridge',  now() - interval '1 hour',   'fresh test'))->>'id')::uuid as new_fridge;
select pg_temp.assert((public.milk_move((select old_fridge from mf), 'warmed'))->>'error' = 'expired', 'expired milk cannot be warmed');
select pg_temp.assert((public.milk_move((select old_fridge from mf), 'used'))->>'error' = 'expired', 'nor marked used');
select pg_temp.assert((public.milk_move((select old_fridge from mf), 'freezer'))->>'error' = 'expired', 'nor frozen');
select pg_temp.assert((public.milk_move((select old_bag from mf), 'fridge'))->>'error' = 'expired', 'an expired frozen bag cannot be thawed');
select pg_temp.assert((public.milk_move((select new_fridge from mf), 'warmed'))->>'ok' = 'true', 'fresh milk is warmed');
select pg_temp.assert((public.milk_move((select new_fridge from mf), 'warmed'))->>'error' = 'already_warmed', 'and not warmed twice');
select pg_temp.assert((public.milk_move((select old_fridge from mf), 'binned'))->>'ok' = 'true', 'expired milk is binned');
select pg_temp.assert((public.milk_move((select old_bag from mf), 'binned'))->>'ok' = 'true', 'and so is an expired bag');
reset role;
select pg_temp.assert((select warmed_at is null and thawed_at is null from public.milk_bottles where id = (select old_bag from mf)), 'a refused thaw left the bag untouched');
select pg_temp.assert(not has_function_privilege('anon', 'public.milk_move(uuid, text)', 'execute'), 'signed-out callers cannot move milk');
select pg_temp.assert(pg_get_userbyid((select proowner from pg_proc where oid = 'public.milk_move(uuid, text)'::regprocedure)) = 'app_rls', 'milk_move still runs as app_rls');
update public.milk_bottles set deleted_at = now() where note = 'fresh test' and deleted_at is null;

-- The child's facts (migration 6600): only an admin of the home on screen changes the name, the birth
-- date, girl or boy or the name in other languages, through the save or through the table itself;
-- nobody else adds or removes a child; a carer still edits the rest of the health card. Permissions
-- are set here, not inherited, and the child's row is put back at the end.
reset role;
update public.permissions set allowed = true  where role_id in ('admin', 'family_carer') and module_id = 'lana' and action in ('view', 'edit');
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action = 'edit';
-- True only for a refusal (42501: the guard, or row security); any other error stops the suite.
create or replace function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when insufficient_privilege then
  return true;
end $$;
create temp table facts6600 as select name, birth_date, profile, settings, sort, is_active, created_at from public.care_subjects where id = :lana;
select birth_date as zayd_birth from public.care_subjects where id = :zayd \gset
select pg_temp.assert((select profile->>'sex' = 'Girl' and not (profile ? 'names') from facts6600), 'the test child starts as a girl with no other names');
insert into public.care_subjects (id, household_id, module_id, kind, name, is_active, sort)
select '00000000-0000-4000-8000-00000000a066', household_id, 'lana', 'child', 'Spare', false, 90 from public.care_subjects where id = :lana;
select pg_temp.assert(not has_function_privilege('anon', 'private.is_admin()', 'execute') and has_function_privilege('authenticated', 'private.is_admin()', 'execute')
  and pg_get_userbyid((select proowner from pg_proc where oid = 'private.is_admin()'::regprocedure)) = 'app_rls', 'is_admin runs as app_rls; members can ask it, anon cannot');
select pg_temp.assert(not has_function_privilege('anon', 'public.subject_profile_save(uuid, jsonb, date, text)', 'execute')
  and not (select prosecdef from pg_proc where oid = 'public.subject_profile_save(uuid, jsonb, date, text)'::regprocedure),
  'signed-out callers cannot save a profile, and the save runs as the caller, so the guard on the table holds it too');
select pg_temp.assert(not has_function_privilege('public', 'private.admin_names()', 'execute') and has_function_privilege('authenticated', 'private.admin_names()', 'execute'),
  'the admins'' names are for signed-in members, by a named grant');
select pg_temp.assert((select prosrc ~ 'for no key update;' and prosrc !~ 'for update;' from pg_proc where oid = 'public.subject_profile_save(uuid, jsonb, date, text)'::regprocedure),
  'the save takes the lock an update takes, so a new log entry for the child does not wait on it');

-- Wafa, a family carer who may edit the log: the health card is hers to edit, the facts are not.
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert(not private.is_admin(), 'Wafa is not an admin');
select pg_temp.assert(r->>'ok' = 'true' and not (r ? 'kept'), 'Wafa saves a health card line, sending the profile back whole')
  from (select public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) || '{"blood_group": "O+"}'::jsonb, null, null) as r) x;
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' like 'Ask % to change the name or the birth date.' and r->>'message' ~ 'Mido' and r->>'message' ~ 'Dana',
  'a new birth date from her is refused, naming the admins to ask')
  from (select public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana), current_date - 30, null) as r) x;
select pg_temp.assert((public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana), null, 'Hacked'))->>'error' = 'not_allowed', 'and so is a new name');
select pg_temp.assert((public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana), (select birth_date from public.care_subjects where id = :lana), (select name from public.care_subjects where id = :lana)))->>'ok' = 'true',
  'the name and date she was shown, sent back unchanged, are not a change');
select pg_temp.assert(r->>'ok' = 'true' and r->'kept' = '["sex", "names"]'::jsonb, 'a save carrying another sex and other names saves the rest and says what it kept')
  from (select public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) || '{"sex": "Boy", "names": {"ar": "x"}, "allergies": "None known"}'::jsonb, null, null) as r) x;
select pg_temp.assert((public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) - 'sex', null, null))->'kept' = '["sex"]'::jsonb,
  'a page from before girl or boy was set does not take it away');
-- The same through the table itself (PostgREST): the guard answers, whoever asks.
with u as (update public.care_subjects set profile = profile || '{"hospital_number": "H-1"}' where id = :lana returning 1) select count(*) as n_card from u \gset
select pg_temp.assert(:n_card = 1, 'Wafa''s direct write of a health card line goes through');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set name = %L where id = %L', 'Hacked', :lana)), 'her direct write of the name is refused');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set birth_date = current_date - 30 where id = %L', :lana)), 'of the birth date');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set birth_date = null where id = %L', :lana)), 'or clearing it');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set profile = profile || %L where id = %L', '{"sex": "Boy"}', :lana)), 'of girl or boy');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set profile = profile - %L where id = %L', 'sex', :lana)), 'or dropping it');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set profile = profile || %L where id = %L', '{"names": {"ar": "x"}}', :lana)), 'of the name in another language');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set created_at = now() where id = %L', :lana)), 'of the day she joined, which the vaccine book counts from');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set sort = 1, is_active = false, settings = %L where id = %L', '{}', :lana)), 'and of the rest of the row');
select pg_temp.assert(pg_temp.refused($q$insert into public.care_subjects (module_id, kind, name, sort) values ('lana', 'child', 'Second', 1)$q$), 'she cannot add a second child, which a lower sort would put first');
select pg_temp.assert(pg_temp.refused(format('delete from public.care_subjects where id = %L', '00000000-0000-4000-8000-00000000a066')), 'nor remove one');
reset role;
select pg_temp.assert((select s.name = f.name and s.birth_date = f.birth_date and s.created_at = f.created_at and s.sort = f.sort and s.is_active and s.settings = f.settings
  and s.profile->>'sex' = 'Girl' and not (s.profile ? 'names')
  and s.profile->>'blood_group' = 'O+' and s.profile->>'allergies' = 'None known' and s.profile->>'hospital_number' = 'H-1'
  from public.care_subjects s, facts6600 f where s.id = :lana), 'her name, age and sex are as they were; the health card lines were saved');
select pg_temp.assert(exists (select 1 from public.care_subjects where id = '00000000-0000-4000-8000-00000000a066')
  and (select count(*) from public.care_subjects where household_id = (select household_id from public.care_subjects where id = :lana)) = 2, 'the spare row is still there and no row was added');
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :wafa and target_table = 'care_subjects' and not allowed and detail->'facts' ? 'birth_date')
  and exists (select 1 from public.audit_log where actor_member = :wafa and target_table = 'care_subjects' and allowed and detail->'kept' ? 'sex'), 'the audit log has the refused birth date and the kept sex');

-- Lilly may see the log but not edit it: the older rule still answers first.
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.subject_profile_save(:lana, '{}'::jsonb, null, null))->>'message' = 'You are not allowed to change this profile.', 'a member who may not edit the log cannot save the card at all');
reset role;

-- A role that may edit but not view: the write policy is "for all", so the save can read the row it changes.
update public.permissions set allowed = false where role_id = 'family_carer' and module_id = 'lana' and action = 'view';
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert(public.has_permission('lana', 'edit') and not public.has_permission('lana', 'view'), 'Wafa may edit but not view, for the check');
select pg_temp.assert((public.subject_profile_save(:lana, '{"sex": "Girl", "emergency_ambulance": "998", "insurance": "Card 7"}'::jsonb, null, null))->>'ok' = 'true', 'she still saves the health card');
select pg_temp.assert((public.subject_profile_save(:lana, '{}'::jsonb, current_date - 30, null))->>'error' = 'not_allowed', 'and is refused the birth date like any carer');
reset role;
update public.permissions set allowed = true where role_id = 'family_carer' and module_id = 'lana' and action = 'view';
select pg_temp.assert((select profile->>'insurance' = 'Card 7' and profile->>'sex' = 'Girl' from public.care_subjects where id = :lana), 'the card was written');

-- A child who has her name in other languages: a carer's save keeps them as stored. And the health
-- card stays a card, also on a row with no facts to keep (the spare one).
update public.care_subjects set profile = profile || '{"names": {"ar": "A", "ru": "B"}}'::jsonb where id = :lana;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert(r->>'ok' = 'true' and r->'kept' = '["names"]'::jsonb, 'a save carrying another name in another language keeps the stored ones and says so')
  from (select public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) || '{"names": {"ar": "x"}}'::jsonb, null, null) as r) x;
select pg_temp.assert((public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) - 'names', null, null))->'kept' = '["names"]'::jsonb, 'and a save with none does not take them away');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set profile = jsonb_set(profile, %L, %L) where id = %L', '{names,ar}', '"x"', :lana)), 'her direct write of one of them is refused');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set profile = %L where id = %L', '["sex"]', '00000000-0000-4000-8000-00000000a066')), 'and she cannot turn a health card into a list');
reset role;
select pg_temp.assert((select profile->'names' = '{"ar": "A", "ru": "B"}'::jsonb and profile->>'insurance' = 'Card 7' from public.care_subjects where id = :lana)
  and (select jsonb_typeof(profile) = 'object' from public.care_subjects where id = '00000000-0000-4000-8000-00000000a066'), 'the stored names and both cards are as they were');

-- An admin at home is a carer in the Khans' home: there the facts are not his to change.
select pg_temp.act_as(:mido);
select set_config('request.headers', jsonb_build_object('x-home', :khan_home)::text, false);
set role authenticated;
select pg_temp.assert(not private.is_admin(), 'Mido is not an admin of the home on screen, the Khans''');
select pg_temp.assert((public.subject_profile_save(:zayd, '{}'::jsonb, current_date - 30, null))->>'message' = 'Ask Haitham to change the name or the birth date.', 'so a new birth date for Zayd is refused, naming that home''s admin');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set birth_date = current_date - 30 where id = %L', :zayd)), 'through the table too');
reset role;
select set_config('request.headers', '', false);
select pg_temp.assert((select birth_date from public.care_subjects where id = :zayd) = :'zayd_birth'::date, 'Zayd''s birth date is as it was');

-- View-as is read only (migration 3600), also when the member viewed is an admin.
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((public.subject_profile_save(:lana, '{}'::jsonb, current_date - 30, 'Hacked'))->>'error' = 'not_allowed', 'viewing as an admin, nothing about the child is saved');
with u as (update public.care_subjects set birth_date = current_date - 30 where id = :lana returning 1) select count(*) as n_preview from u \gset
select pg_temp.assert(:n_preview = 0, 'and a direct write in a preview changes no row');
reset role;

-- An admin changes all three, through the save and through the table; the server's own key is not held.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(private.is_admin(), 'Mido is an admin at home');
select pg_temp.assert(r->>'ok' = 'true' and not (r ? 'kept'), 'Mido corrects the name, the birth date and girl or boy in one save')
  from (select public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) || '{"sex": "Boy"}'::jsonb, current_date - 200, 'Layla') as r) x;
reset role;
select pg_temp.assert((select name = 'Layla' and birth_date = current_date - 200 and profile->>'sex' = 'Boy' and profile->>'insurance' = 'Card 7' from public.care_subjects where id = :lana), 'all three are stored, the card with them');
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :mido and target_table = 'care_subjects' and allowed and detail->'facts' @> '["name", "birth_date", "sex"]'), 'and the audit row names the facts that changed');
select pg_temp.act_as(:mido);
set role authenticated;
with u as (update public.care_subjects set birth_date = current_date - 201 where id = :lana returning 1) select count(*) as n_admin from u \gset
select pg_temp.assert(:n_admin = 1, 'an admin''s direct write is not held either');
-- Since migration 7099 a child is added and put away through subject_add and subject_archive, by a
-- parent: the table path is closed to admins too (these three said the opposite until then).
select pg_temp.assert(pg_temp.refused($q$insert into public.care_subjects (module_id, kind, name, is_active, sort) values ('lana', 'child', 'Third', false, 99)$q$),
  'but an admin no longer adds a child row through the table');
select pg_temp.assert(pg_temp.refused(format('delete from public.care_subjects where id = %L', '00000000-0000-4000-8000-00000000a066')), 'nor removes one');
reset role;
select pg_temp.assert(not exists (select 1 from public.care_subjects where name = 'Third') and exists (select 1 from public.care_subjects where id = '00000000-0000-4000-8000-00000000a066'),
  'no row was added and the spare row is still there');
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
set role service_role;
with u as (update public.care_subjects set birth_date = current_date - 202 where id = :lana returning 1) select count(*) as n_server from u \gset
select pg_temp.assert(:n_server = 1, 'nor is the server''s own key (the setup script)');
reset role;

-- Put back: her pinned age (the top of this file), her card, and the spare row.
update public.care_subjects s set name = f.name, birth_date = f.birth_date, profile = f.profile, settings = f.settings, sort = f.sort, is_active = f.is_active, created_at = f.created_at
  from facts6600 f where s.id = :lana;
delete from public.care_subjects where id = '00000000-0000-4000-8000-00000000a066';
select pg_temp.assert((select (s.name, s.birth_date, s.profile, s.settings, s.sort, s.is_active, s.created_at) is not distinct from (f.name, f.birth_date, f.profile, f.settings, f.sort, f.is_active, f.created_at)
  from public.care_subjects s, facts6600 f where s.id = :lana)
  and not exists (select 1 from public.care_subjects where id = '00000000-0000-4000-8000-00000000a066'), 'her name, her age and her card are put back, and the spare row is gone');

-- The answer follows the member (migration 6700). has_permission keeps its answer for the transaction;
-- it now counts only for the member it was worked out for. The app's requests are one call each, so
-- they never met this; several calls in ONE transaction did: make a home (its admin), ask, switch
-- back, and the admin's answer still answered. Everything here is rolled back.
select pg_temp.act_as(:wafa);
begin;
set local role authenticated;
select (public.household_create('Wafa''s flat', 'Asia/Dubai', 'Test', null, null, 'Wafa'))->>'household_id' as wafa_flat \gset
select pg_temp.assert(:'wafa_flat'::uuid <> :'our_home'::uuid and public.has_permission('members', 'edit'), 'one transaction: Wafa makes a home and is its admin');
select pg_temp.assert((public.home_switch(:'our_home'))->>'ok' = 'true' and public.current_member_id() = :wafa, 'and switches back to her real home');
select pg_temp.assert(not public.has_permission('members', 'edit'), 'where the admin''s answer from the other home does not follow her');
with u as (update public.members set role_id = 'admin' where id = :wafa returning 1)
select pg_temp.assert(count(*) = 0, 'so she cannot make herself an admin at home') from u;
select pg_temp.assert(not public.has_permission('members', 'edit') and public.has_permission('lana', 'edit'), 'asked again, the answers are still hers');
select pg_temp.assert(current_setting('fam.p.lana.edit', true) = :wafa::text || ':lana:edit:t' and current_setting('fam.p.members.edit', true) = :wafa::text || ':members:edit:f',
  'the kept answers name the member and the question');
select pg_temp.assert((select count(*) from generate_series(1, 2000) g where public.has_permission('lana', case when g > 0 then 'edit' end)) = 2000, '2000 asks in one statement are answered from it');
select pg_temp.assert(not public.has_permission('LANA', 'edit') and public.has_permission('lana', 'edit') and not public.has_permission('lana', 'EDIT') and public.has_permission('lana', 'edit'),
  'and a question spelled another way does not borrow the answer, nor spoil it');
rollback;
select pg_temp.assert((select role_id from public.members where id = :wafa) = 'family_carer' and not exists (select 1 from public.household where name = 'Wafa''s flat'), 'and nothing of it stayed');

-- A home whose member rows are gone is nobody's to move into (migration 6700). household_create took
-- the oldest home with no members, child and log included; that was meant for a fresh deployment's
-- seeded home, and now happens only when there are no member rows anywhere.
select user_id as wafa_user from public.members where id = :wafa \gset
begin;
delete from public.members where household_id = :khan_home;
select count(*) as homes_before from public.household \gset
select pg_temp.act_as(:wafa);
set local role authenticated;
select (public.household_create('Wafa''s flat', 'Asia/Dubai', 'Test', null, null, 'Wafa'))->>'household_id' as wafa_flat \gset
reset role;
select pg_temp.assert((select count(*) from public.household) = :homes_before + 1 and :'wafa_flat'::uuid <> :khan_home::uuid, 'Wafa gets a new home, not the one left without members');
select pg_temp.assert((select count(*) from public.members where household_id = :khan_home) = 0 and (select name from public.household where id = :khan_home) = 'The Khans'
  and exists (select 1 from public.care_subjects where id = :zayd and household_id = :khan_home and name = 'Zayd'), 'which keeps its name and its child, and stays empty');
rollback;
select pg_temp.assert((select count(*) from public.members where household_id = :khan_home) > 0 and not exists (select 1 from public.household where name = 'Wafa''s flat'), 'and nothing of it stayed');
-- The one peopled home emptied, which is every deployment with a single family: it has a child and a
-- log, so it is still nobody's to move into.
begin;
delete from public.members;
select count(*) as homes_before from public.household \gset
select set_config('request.jwt.claims', jsonb_build_object('sub', :'wafa_user', 'role', 'authenticated')::text, true);
set local role authenticated;
select (public.household_create('Someone else', 'Asia/Dubai', 'Test', null, null, 'Wafa'))->>'household_id' as else_home \gset
reset role;
select pg_temp.assert((select count(*) from public.household) = :homes_before + 1 and :'else_home'::uuid not in (:'our_home'::uuid, :khan_home::uuid),
  'with every member row gone, a newcomer still gets a new home');
select pg_temp.assert((select count(*) from public.care_subjects where household_id = :'our_home') = 1 and (select name from public.household where id = :'our_home') = 'Our home'
  and not exists (select 1 from public.members where household_id = :'our_home'), 'and the first home keeps its name, its one child and nobody in it');
rollback;
-- A deployment with nobody in it and a home with nothing in it: the first to arrive moves in.
begin;
delete from public.members;
insert into public.household (name, timezone, created_at) values ('Seeded', 'Asia/Dubai', '2000-01-01') returning id as seeded_home \gset
select count(*) as homes_before from public.household \gset
select set_config('request.jwt.claims', jsonb_build_object('sub', :'wafa_user', 'role', 'authenticated')::text, true);
set local role authenticated;
select (public.household_create('First family', 'Asia/Dubai', 'Test', null, null, 'Wafa'))->>'household_id' as first_home \gset
reset role;
select pg_temp.assert((select count(*) from public.household) = :homes_before and :'first_home'::uuid = :'seeded_home'::uuid and (select name from public.household where id = :'seeded_home') = 'First family',
  'a deployment with nobody in it: the first to arrive still moves into the home with nothing in it');
rollback;
select pg_temp.assert((select count(*) from public.members) > 5 and not exists (select 1 from public.household where name in ('First family', 'Seeded', 'Someone else')), 'and the members are all back');

-- The family's day (migration 6800). From 12 months an admin saves what age and the log cannot say
-- (milk on a clock, as a drink or not logged; naps; diapers; stored milk); home_summary and me()
-- follow it. A baby, a child with no birth date, a day with a bad answer and a day saved under a
-- birth date that was later moved all read as no day. An age on an edge is counted on the home's
-- date, as the 6500 checks above; current_date only well away from one (160, 400, 600). The potty
-- checks switch the Potty type off, or make it, inside a transaction that is rolled back, so they
-- hold before a migration brings that type and after. Permissions are set here, not inherited; the
-- child's row, the log and the permissions are put back at the end.
reset role;
select set_config('request.headers', '', false);
create temp table day6800 as select name, birth_date, profile, settings, created_at from public.care_subjects where id = :lana;
create temp table perm6800 as select role_id, module_id, action, allowed from public.permissions where module_id = 'lana' and action in ('view', 'edit');
update public.permissions set allowed = true  where role_id in ('admin', 'family_carer') and module_id = 'lana' and action in ('view', 'edit');
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action in ('view', 'edit');
select timezone as home_tz from public.household where id = :'our_home' \gset
select settings as zayd_settings from public.care_subjects where id = :zayd \gset
\set day_ok '''{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": true}'''
-- Is this kind among the ones Home is given?
create or replace function pg_temp.listed(p_subject uuid, p_type text) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements((public.home_summary(p_subject))->'types') t where t->>'id' = p_type)
$$;
-- The day as me() carries it for one child: SQL null when the key is not there at all.
create or replace function pg_temp.me_day(p_subject uuid) returns jsonb language sql as $$
  select x->'day' from jsonb_array_elements((public.me())->'subjects') x where x->>'id' = p_subject::text
$$;
-- Writes a day straight into the settings and says how it is then read, one letter each: in me(),
-- a next due on the last feed, Potty among the kinds.
create or replace function pg_temp.day_reads(p_subject uuid, p_day jsonb) returns text language plpgsql as $$
begin
  update public.care_subjects set settings = settings || jsonb_build_object('day', p_day) where id = p_subject;
  return case when pg_temp.me_day(p_subject) <> 'null'::jsonb then 'y' else 'n' end
      || case when (public.home_summary(p_subject))#>>'{last,lana.feed,next_due}' is not null then 'y' else 'n' end
      || case when pg_temp.listed(p_subject, 'lana.potty') then 'y' else 'n' end;
end $$;

select pg_temp.assert((select count(*) = 3 and not bool_or(prosecdef) from pg_proc
  where oid in ('private.day_band(date)'::regprocedure, 'private.subject_day(jsonb, date)'::regprocedure, 'public.subject_day_save(uuid, jsonb, text, text)'::regprocedure)),
  'the band, the day and its save run as the caller, so row security and the guard on the child''s row hold the save too');
select pg_temp.assert((select bool_and(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('public', f, 'execute') and has_function_privilege('authenticated', f, 'execute'))
  from unnest(array['private.day_band(date)', 'private.subject_day(jsonb, date)', 'public.subject_day_save(uuid, jsonb, text, text)']) f),
  'signed-out callers can run none of the three; members can');
select pg_temp.assert(has_function_privilege('app_rls', 'private.day_band(date)', 'execute') and has_function_privilege('app_rls', 'private.subject_day(jsonb, date)', 'execute'),
  'and app_rls can run the two helpers, which me() needs');
select pg_temp.assert((select prosecdef and pg_get_userbyid(proowner) = 'app_rls' and prosrc !~ 'auth\.' from pg_proc where oid = 'private.subject_names()'::regprocedure),
  'subject_names is still a definer of app_rls and does not name the auth schema');

-- The bands turn on days 366, 548, 731 and 1096 of the home's calendar. At UTC+14 the home's date is
-- ahead of UTC for most of the day, so a count on the server's date would show; then the home's own zone.
update public.household set timezone = 'Pacific/Kiritimati' where id = :'our_home';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(private.day_band(d - 365) is null and private.day_band(d - 366) = 12 and private.day_band(d - 547) = 12 and private.day_band(d - 548) = 18
  and private.day_band(d - 730) = 18 and private.day_band(d - 731) = 24 and private.day_band(d - 1095) = 24 and private.day_band(d - 1096) = 36,
  'no band on day 365, then 12 from day 366, 18 from 548, 24 from 731 and 36 from 1096, on the home''s calendar (home on UTC+14)')
  from (select (now() at time zone 'Pacific/Kiritimati')::date as d) x;
reset role;
update public.household set timezone = :'home_tz' where id = :'our_home';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(private.day_band(d - 365) is null and private.day_band(d - 366) = 12 and private.day_band(d - 547) = 12 and private.day_band(d - 548) = 18
  and private.day_band(d - 730) = 18 and private.day_band(d - 731) = 24 and private.day_band(d - 1095) = 24 and private.day_band(d - 1096) = 36,
  'and the same in the home''s own zone')
  from (select (now() at time zone :'home_tz')::date as d) x;
select pg_temp.assert(private.day_band(null) is null, 'with no birth date there is no band');
reset role;

-- Who may save it: an admin of the home on screen, and nobody in a preview. The child is 400 days old.
update public.care_subjects set birth_date = current_date - 400 where id = :lana;
select birth_date as birth400 from public.care_subjects where id = :lana \gset
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' like 'Ask % to change Lana''s day.' and r->>'message' ~ 'Mido' and r->>'message' ~ 'Dana',
  'Wafa, a carer who may edit the log, is refused the day, naming the admins to ask')
  from (select public.subject_day_save(:lana, :day_ok::jsonb) as r) x;
select pg_temp.assert((public.subject_day_save(:lana))->>'error' = 'not_allowed', 'nor can she settle the question as it is');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set settings = settings || %L where id = %L', '{"day": {"v": 1}}', :lana)), 'and her direct write of the settings is refused');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'message' = 'You are not allowed to do this.', 'Lilly, who may not edit the log, is refused');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'error' = 'not_found', 'another home''s admin is told there is no such child');
reset role;
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'error' = 'preview', 'viewing as an admin, the day is not saved');
reset role;
select pg_temp.assert((select settings from public.care_subjects where id = :lana) = (select settings from day6800), 'after the refusals her settings are as they were');
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :wafa and target_table = 'care_subjects' and not allowed and detail ? 'day')
  and exists (select 1 from public.audit_log where actor_member = :lilly and target_table = 'care_subjects' and not allowed and detail ? 'day'), 'and the audit log has Wafa''s and Lilly''s');

-- The day opens at 12 months: a baby is refused, to the day, and so is a child with no birth date.
update public.care_subjects set birth_date = current_date - 160 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(r->>'error' = 'too_young' and r->>'message' = 'Lana''s day opens at 12 months.', 'Mido is refused for a baby of 160 days')
  from (select public.subject_day_save(:lana, :day_ok::jsonb) as r) x;
reset role;
update public.care_subjects set birth_date = (now() at time zone :'home_tz')::date - 365 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'error' = 'too_young', 'and on day 365 of the home''s calendar, her last day as a baby');
select pg_temp.assert((public.subject_day_save(:lana))->>'error' = 'too_young', 'also when only settling the question');
reset role;
select pg_temp.act_as(:mido);
begin;
update public.care_subjects set birth_date = (now() at time zone :'home_tz')::date - 366 where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana))->'asked' = '12'::jsonb, 'on day 366 it is open');
rollback;
update public.care_subjects set birth_date = null where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(r->>'error' = 'no_birth_date' and r->>'message' = 'Add the date of birth first, on Doctor.', 'with no birth date he is asked for it first')
  from (select public.subject_day_save(:lana, :day_ok::jsonb) as r) x;
reset role;

-- At 400 days, each thing that is not an answer is refused as bad input, never as a database error.
update public.care_subjects set birth_date = :'birth400' where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select bool_and((public.subject_day_save(:lana, d::jsonb))->>'error' = 'bad_input') from (values
    ('{"milk": "x", "naps": 1, "diapers": "diapers", "stores_milk": true}'),
    ('{"naps": 1, "diapers": "diapers", "stores_milk": true}'),
    ('{"milk": "drink", "naps": 1, "diapers": "nappy", "stores_milk": true}'),
    ('{"milk": "drink", "naps": 1, "stores_milk": true}'),
    ('{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": "yes"}'),
    ('{"milk": "drink", "naps": 1, "diapers": "diapers"}')) v(d)),
  'a milk, diapers or stored-milk answer that is not one of its values, or is missing, is refused');
select pg_temp.assert((select bool_and((public.subject_day_save(:lana, d::jsonb))->>'error' = 'bad_input') from (values
    ('{"milk": "drink", "naps": 3, "diapers": "diapers", "stores_milk": true}'),
    ('{"milk": "drink", "naps": 1.5, "diapers": "diapers", "stores_milk": true}'),
    ('{"milk": "drink", "naps": 99999999999, "diapers": "diapers", "stores_milk": true}'),
    ('{"milk": "drink", "naps": "1", "diapers": "diapers", "stores_milk": true}'),
    ('{"milk": "drink", "naps": -1, "diapers": "diapers", "stores_milk": true}'),
    ('{"milk": "drink", "diapers": "diapers", "stores_milk": true}')) v(d)),
  'so are 3 naps, 1.5, 99999999999, the text "1", -1 and none given');
select pg_temp.assert((public.subject_day_save(:lana, '[{"milk": "drink"}]'::jsonb))->>'error' = 'bad_input' and (public.subject_day_save(:lana, '"drink"'::jsonb))->>'error' = 'bad_input',
  'and a list or a word in place of the day');
select pg_temp.assert((select bool_and((public.subject_day_save(:lana, :day_ok::jsonb, f, t))->>'error' = 'bad_time') from (values
    ('25:00', null), ('7pm', null), ('12:00', null), ('16:59', null), ('23:46', null), ('19:30:00', null),
    (null, '19:00'), (null, '03:59'), (null, '10:01'), ('19:00', '7:00')) v(f, t)),
  'a time that is not one, a bedtime outside 17:00 to 23:45 and a morning outside 04:00 to 10:00 are refused');
select pg_temp.assert(r->>'error' = 'too_young_potty' and r->>'message' = 'Potty is offered from 18 months.', 'both diapers and potty is not an answer under 18 months')
  from (select public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "both", "stores_milk": true}'::jsonb) as r) x;
reset role;
select pg_temp.assert((select settings from public.care_subjects where id = :lana) = (select settings from day6800), 'after every one of them her settings are still as they were');

-- From 18 months potty is an answer only where there is a Potty entry to log. The type is switched
-- off here (no row at all before the migration that brings it), and that is rolled back.
select pg_temp.act_as(:mido);
begin;
update public.care_entry_types set is_active = false where id = 'lana.potty';
update public.care_subjects set birth_date = current_date - 600 where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "both", "stores_milk": true}'::jsonb))->>'error' = 'bad_input',
  'at 600 days, both is refused while there is no Potty entry to log');
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "potty", "stores_milk": true}'::jsonb))->>'error' = 'bad_input', 'and so is potty alone');
rollback;

-- "No stored milk" is refused while a bottle is in stock, and a bottle past its time is not stock
-- (the rule behind milk_list's counts). The home's own bottles are set aside first; rolled back.
select pg_temp.act_as(:mido);
begin;
update public.milk_bottles set deleted_at = now() where household_id = :'our_home' and deleted_at is null;
set local role authenticated;
select pg_temp.assert((public.milk_add(100, 'fridge', now() - interval '5 days', 'day test'))->>'ok' = 'true', 'Mido puts away a bottle pumped five days ago, past its four days in the fridge');
select pg_temp.assert((select (m->>'fridge_count')::int + (m->>'freezer_count')::int = 0 and jsonb_array_length(m->'bottles') = 1 from (select public.milk_list() as m) x), 'the milk list holds it and counts nothing in stock');
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": false}'::jsonb, '17:00', '04:00'))->>'ok' = 'true',
  'with only that bottle "no stored milk" is saved, with the earliest bedtime and morning');
-- While the day says no milk is stored, the stash's one door is shut for every caller (a Milk
-- screen or a helper card opened before the parent answered, an older build): milk_add refuses,
-- for the parent and for a carer, in the words every screen shows, and nothing is added.
select pg_temp.assert((public.milk_add(120, 'fridge', now() - interval '1 hour', 'day test'))
  = '{"ok": false, "error": "no_stored_milk", "message": "Lana''s day says no milk is stored. A parent turns it on in Lana''s day."}'::jsonb,
  'with "no stored milk" saved, a bottle is not put away: the answer says where a parent turns it on');
reset role;
select pg_temp.act_as(:wafa);
set local role authenticated;
select pg_temp.assert((public.milk_add(90, 'freezer', now(), 'day test'))->>'error' = 'no_stored_milk', 'nor by Wafa, who may add to the log');
reset role;
select pg_temp.assert((select count(*) = 1 from public.milk_bottles where note = 'day test'), 'nothing went into the stash');
-- A day that does not count shuts nothing: the same child a baby again, by the birth date.
update public.care_subjects set birth_date = current_date - 160 where id = :lana;
select pg_temp.act_as(:mido);
set local role authenticated;
select pg_temp.assert((public.milk_add(60, 'fridge', now() - interval '1 hour', 'day test baby'))->>'ok' = 'true', 'for a baby the stored day is no day: the bottle is put away');
reset role;
update public.milk_bottles set deleted_at = now() where note = 'day test baby';
update public.care_subjects set birth_date = current_date - 600 where id = :lana;
select pg_temp.act_as(:mido);
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": true}'::jsonb, '23:45', '10:00'))->>'ok' = 'true',
  '"stored milk: yes" is saved, with the latest bedtime and morning');
select pg_temp.assert((public.milk_add(120, 'fridge', now() - interval '1 hour', 'day test'))->>'ok' = 'true', 'and now he puts away a bottle that is in date');
select pg_temp.assert(r->>'error' = 'milk_in_stock' and r->>'message' = 'Use or bin the bottles on Milk first.', 'with it in stock "no stored milk" is refused: use or bin the bottles first')
  from (select public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": false}'::jsonb) as r) x;
rollback;
select pg_temp.assert((select prosecdef and pg_get_userbyid(proowner) = 'app_rls' and prosrc !~ 'auth\.' and has_function_privilege('authenticated', oid, 'execute') from pg_proc where oid = 'public.milk_add(integer, text, timestamptz, text)'::regprocedure),
  'milk_add still runs as app_rls, names no auth table, and signed-in members may call it as before');
-- The two cannot pass each other: the save locks the child's row before it looks at the stash, and
-- milk_add reads the day under the lock that waits for that one (two sessions cannot be run from
-- here; the refusals above show the locked read still finds the row for a parent and a carer).
select pg_temp.assert((select prosrc ~ 'for share;' from pg_proc where oid = 'public.milk_add(integer, text, timestamptz, text)'::regprocedure)
  and (select prosrc ~ 'for no key update;' and position('for no key update;' in prosrc) < position('milk_bottles' in prosrc) from pg_proc where oid = 'public.subject_day_save(uuid, jsonb, text, text)'::regprocedure),
  'milk_add reads the day under a share lock on the child''s row, and subject_day_save locks that row before it reads the stash');

-- A good save. What is stored is built again from the checked answers: a key that is not an answer,
-- and a version, a date and a name that were sent, are not kept, and 1.0 naps is one nap.
update public.care_subjects set settings = settings || '{"marker": "kept"}' where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table save6800 as select public.subject_day_save(:lana,
  '{"milk": "drink", "naps": 1.0, "diapers": "diapers", "stores_milk": true, "v": 9, "saved_on": "1999-01-01", "saved_by": "x", "extra": "x"}'::jsonb, '20:30', null) as r;
create temp table me6800 as select 'mido' as who, pg_temp.me_day(:lana) as day;
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
insert into me6800 select 'wafa', pg_temp.me_day(:lana);
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
insert into me6800 select 'lilly', pg_temp.me_day(:lana);
reset role;
select pg_temp.assert((select r->>'ok' = 'true' and r->'asked' = '12'::jsonb and r->>'night_from' = '20:30' and r->>'night_to' = '07:00' from save6800), 'Mido saves the day at 400 days, with a new bedtime');
select pg_temp.assert((select array_agg(k order by k) from public.care_subjects s, jsonb_object_keys(s.settings->'day') k where s.id = :lana)
  = array['diapers', 'milk', 'naps', 'saved_at', 'saved_by', 'saved_on', 'stores_milk', 'v'], 'the stored day has its eight keys and nothing else that was sent');
select pg_temp.assert((select d->'v' = '1'::jsonb and d->>'milk' = 'drink' and d->>'naps' = '1' and d->>'diapers' = 'diapers' and d->'stores_milk' = 'true'::jsonb
    and d->>'saved_on' = to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD') and d->>'saved_by' = :mido::text and (d->>'saved_at')::timestamptz > now() - interval '1 minute'
  from (select settings->'day' as d from public.care_subjects where id = :lana) x), 'the answers as checked (1.0 naps is stored as 1), dated on the home''s day, by Mido');
select pg_temp.assert((select settings->'day_asked' = '12'::jsonb and settings->>'day_asked_on' = to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD')
    and settings->>'night_from' = '20:30' and settings->>'night_to' = (select settings->>'night_to' from day6800) and settings->>'marker' = 'kept'
  from public.care_subjects where id = :lana), 'the 12-month question is settled, bedtime is replaced, and morning (not given) and a key of another kind are kept');
select pg_temp.assert((select s.name = f.name and s.birth_date = :'birth400' and s.profile = f.profile and s.created_at = f.created_at from public.care_subjects s, day6800 f where s.id = :lana),
  'her name, her birth date, her health card and the day she joined are untouched');
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :mido and target_table = 'care_subjects' and allowed and detail->'day'->>'milk' = 'drink' and detail->>'night_from' = '20:30'),
  'and the audit log has the save');
select pg_temp.assert((select r->'day' from save6800) = (select settings->'day' from public.care_subjects where id = :lana)
  and (select day from me6800 where who = 'mido') = (select settings->'day' from public.care_subjects where id = :lana)
  and (select day from me6800 where who = 'wafa') = (select settings->'day' from public.care_subjects where id = :lana), 'the save answers with the stored day, and me() carries it for Mido and for Wafa');
select pg_temp.assert((select day from me6800 where who = 'lilly') = 'null'::jsonb, 'for Lilly, who may not view the child, the key is there and null');

-- home_summary follows the milk answer: a next due on the last feed only on a clock. Diapers and sleep stay without.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.feed', now() - interval '3 minutes', null, '{"method":"Bottle","amount_ml":120}', 'day test', null))->>'ok' = 'true', 'Mido logs a bottle');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.diaper', now() - interval '2 minutes', null, '{"kind":"Wet"}', 'day test', null))->>'ok' = 'true', 'a diaper');
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', now() - interval '40 minutes', now() - interval '4 minutes', '{"place":"Cot"}', 'day test', null))->>'ok' = 'true', 'and a nap');
create temp table sum_drink as select public.home_summary(:lana) as s;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "clock", "naps": 2, "diapers": "diapers", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'he puts milk on a clock');
create temp table sum_clock as select public.home_summary(:lana) as s;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "off", "naps": 0, "diapers": "off", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'and then stops logging it, and diapers');
create temp table sum_off as select public.home_summary(:lana) as s;
reset role;
select pg_temp.assert((select s#>>'{last,lana.feed,next_due}' is null and s#>>'{last,lana.diaper,next_due}' is null and s#>>'{last,lana.sleep,next_due}' is null and s->'last'->'lana.feed' ? 'next_due' from sum_drink),
  'milk as a drink: the last feed has no next due (the key stays, with null), nor the diaper or the sleep');
select pg_temp.assert((select s#>>'{last,lana.feed,next_due}' is not null and s#>>'{last,lana.diaper,next_due}' is null and s#>>'{last,lana.sleep,next_due}' is null from sum_clock),
  'milk on a clock: the last feed has its next due again; the diaper and the sleep still have none');
select pg_temp.assert((select s#>>'{last,lana.feed,next_due}' is null and s#>>'{last,lana.diaper,next_due}' is null and s#>>'{last,lana.sleep,next_due}' is null from sum_off), 'milk not logged: none');
select pg_temp.assert((select (s->'last'->'lana.feed') - 'next_due' from sum_clock) = (select (s->'last'->'lana.feed') - 'next_due' from sum_drink)
  and (select s->'types' from sum_clock) = (select s->'types' from sum_drink) and (select s->'types' from sum_off) = (select s->'types' from sum_drink),
  'the rest of the last feed and the kinds listed are the same under all three');
select pg_temp.assert((select settings->>'night_from' = '20:30' and settings->>'night_to' = (select settings->>'night_to' from day6800) from public.care_subjects where id = :lana),
  'and a save with no times keeps the bedtime and the morning');

-- Keep it as it is, at 600 days: the 18-month question is settled and nothing else moves.
update public.care_subjects set birth_date = current_date - 600 where id = :lana;
create temp table before_keep as select settings from public.care_subjects where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, null, '19:00', null))->>'error' = 'bad_input', 'a time with no day is refused');
select pg_temp.assert((public.subject_day_save(:lana)) = '{"ok": true, "asked": 18}'::jsonb, 'Mido keeps the day as it is, at 600 days');
select pg_temp.assert((public.subject_day_save(:lana, 'null'::jsonb)) = '{"ok": true, "asked": 18}'::jsonb, 'and a JSON null for the day is the same request');
reset role;
select pg_temp.assert((select s.settings - 'day_asked' - 'day_asked_on' = b.settings - 'day_asked' - 'day_asked_on' and s.settings->'day' = b.settings->'day' and b.settings->'day_asked' = '12'::jsonb
    and s.settings->'day_asked' = '18'::jsonb and s.settings->>'day_asked_on' = to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD')
  from public.care_subjects s, before_keep b where s.id = :lana), 'the day is unchanged and the question is settled at 18 months, on the home''s date');

-- A kind of entry marked settings.needs is listed only in a home whose day has turned it on. A Potty
-- type is made here (switched on, once a migration brings the real one) beside a kind that nothing
-- turns on, and it is all rolled back. Then a day written straight into the settings, which an
-- admin may do: it counts only when it reads whole.
select pg_temp.act_as(:mido);
begin;
insert into public.care_entry_types (id, module_id, key, label, icon, sort, has_end, due_after_min, fields, settings, show_on_home, is_active) values
  ('lana.potty', 'lana', 'potty', 'Potty', '🚽', 22, false, null,
   '[{"key":"kind","label":"What","type":"choice","options":["Wee","Poo","Tried","Accident"],"required":true}]'::jsonb, '{"needs": "potty"}'::jsonb, false, true)
on conflict (id) do update set is_active = true, settings = excluded.settings;
insert into public.care_entry_types (id, module_id, key, label, sort, settings, show_on_home, is_active) values
  ('lana.day_probe', 'lana', 'day_probe', 'Probe', 23, '{"needs": "something else"}'::jsonb, false, true);
set local role authenticated;
select pg_temp.assert(not pg_temp.listed(:lana, 'lana.potty') and not pg_temp.listed(:lana, 'lana.day_probe') and pg_temp.listed(:lana, 'lana.diaper'),
  'at 600 days with diapers not logged, Potty is not among the kinds, nor is a kind nothing turns on; the others are');
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "off", "naps": 0, "diapers": "both", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'with a Potty entry to log, both is an answer at 600 days');
select pg_temp.assert(pg_temp.listed(:lana, 'lana.potty'), 'and Potty is listed');
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "off", "naps": 0, "diapers": "potty", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'so is potty alone');
select pg_temp.assert(pg_temp.listed(:lana, 'lana.potty') and not pg_temp.listed(:lana, 'lana.day_probe'), 'Potty is listed; the other marked kind never is');
reset role;
update public.care_subjects set birth_date = :'birth400' where id = :lana;
set local role authenticated;
select pg_temp.assert(not pg_temp.listed(:lana, 'lana.potty'), 'under 18 months a day that says potty does not list it (a corrected birth date gets there)');
reset role;
update public.care_subjects set birth_date = current_date - 160 where id = :lana;
set local role authenticated;
select pg_temp.assert(not pg_temp.listed(:lana, 'lana.potty'), 'nor for a baby');
reset role;
update public.care_subjects set birth_date = current_date - 600 where id = :lana;
set local role authenticated;
select pg_temp.assert(pg_temp.listed(:lana, 'lana.potty'), 'back at 600 days it is listed again');
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "off", "naps": 0, "diapers": "diapers", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'Mido goes back to diapers');
select pg_temp.assert(not pg_temp.listed(:lana, 'lana.potty'), 'and Potty is gone from the kinds');
select pg_temp.assert(pg_temp.day_reads(:lana, b) = 'yyy' and pg_temp.day_reads(:lana, b || '{"v": "1", "naps": 2.0, "more": "x"}') = 'yyy',
  'a whole day written directly is read: in me(), the feed due again, Potty listed')
  from (select jsonb_build_object('v', 1, 'milk', 'clock', 'naps', 1, 'diapers', 'both', 'stores_milk', true,
                                  'saved_on', to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD')) as b) x;
select pg_temp.assert(bool_and(pg_temp.day_reads(:lana, v.d) = 'nnn'), 'with a bad or missing answer it is no day: null in me(), no next due on the feed, Potty not listed')
  from (select jsonb_build_object('v', 1, 'milk', 'clock', 'naps', 1, 'diapers', 'both', 'stores_milk', true,
                                  'saved_on', to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD')) as b) x,
       lateral (values (b || '{"v": 2}'), (b - 'v'), (b || '{"milk": "bottle"}'), (b - 'milk'), (b || '{"naps": 3}'), (b || '{"naps": 1.5}'), (b || '{"naps": "1"}'), (b - 'naps'),
                       (b || '{"diapers": "nappy"}'), (b - 'diapers'), (b || '{"stores_milk": "yes"}'), (b - 'stores_milk'),
                       (b || '{"saved_on": "06/06/2027"}'), (b || '{"saved_on": 20270606}'), (b - 'saved_on'), ('[1]'::jsonb), ('"clock"'::jsonb), ('null'::jsonb)) v(d);
rollback;
select pg_temp.assert(not exists (select 1 from public.care_entry_types where id = 'lana.day_probe')
  and (select settings from public.care_subjects where id = :lana) = (select settings from before_keep) || jsonb_build_object('day_asked', 18, 'day_asked_on', to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD')),
  'none of that stayed');

-- Bedtime and morning are read when the numbers are asked for: a sleep at 19:30, 45 days ago, is a
-- nap while bedtime is 20:30 and night sleep once it is 19:00. Nothing stored is rewritten.
select ((now() at time zone :'home_tz')::date - 45) as stat_day \gset
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.sleep', (:'stat_day'::date + time '19:30') at time zone :'home_tz', (:'stat_day'::date + time '19:50') at time zone :'home_tz', '{"place":"Cot"}', 'day test', null))->>'ok' = 'true',
  'Mido logs a sleep from 19:30 to 19:50, 45 days ago');
create temp table nap2030 as select (public.care_daily_stats(:lana, :'stat_day', :'stat_day'))->'days'->0 as d;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "off", "naps": 0, "diapers": "off", "stores_milk": true}'::jsonb, '19:00', '06:30'))->>'ok' = 'true', 'and moves bedtime to 19:00 and morning to 06:30');
create temp table nap1900 as select (public.care_daily_stats(:lana, :'stat_day', :'stat_day'))->'days'->0 as d;
reset role;
select pg_temp.assert((select d->>'nap_count' = '1' and d->>'night_sleep_min' = '0' from nap2030), 'with bedtime at 20:30 it is a nap');
select pg_temp.assert((select d->>'nap_count' = '0' and d->>'night_sleep_min' = '20' from nap1900), 'with bedtime at 19:00 it is twenty minutes of night sleep');
select pg_temp.assert((select settings->>'night_from' = '19:00' and settings->>'night_to' = '06:30' from public.care_subjects where id = :lana), 'both times are stored');

-- Absent means as before. Back at 160 days, and on day 365, with the day still stored (milk not
-- logged, which gives a toddler no next due): no day in me(), and the baby's clocks are all there.
update public.care_subjects set birth_date = current_date - 160 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table baby160 as select public.home_summary(:lana) as s, pg_temp.me_day(:lana) as day;
reset role;
update public.care_subjects set birth_date = (now() at time zone :'home_tz')::date - 365 where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table baby365 as select public.home_summary(:lana) as s, pg_temp.me_day(:lana) as day;
reset role;
-- The age is asked on its own account, not left to the day's date: a date still to come does not open it.
update public.care_subjects set settings = jsonb_set(settings, '{day,saved_on}', '"2999-01-01"') where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(pg_temp.me_day(:lana) = 'null'::jsonb, 'a baby has no day whatever date the stored one carries');
reset role;
select pg_temp.assert((select settings->'day'->>'milk' = 'off' from public.care_subjects where id = :lana)
  and (select day = 'null'::jsonb and s#>>'{last,lana.feed,next_due}' is not null and s#>>'{last,lana.diaper,next_due}' is not null and s#>>'{last,lana.sleep,next_due}' is not null from baby160),
  'at 160 days a stored day is not read: null in me(), and the last feed, diaper and sleep each have a next due');
select pg_temp.assert((select day = 'null'::jsonb and s#>>'{last,lana.feed,next_due}' is not null and s#>>'{last,lana.diaper,next_due}' is not null and s#>>'{last,lana.sleep,next_due}' is not null from baby365),
  'and the same on day 365 of the home''s calendar');

-- A day saved under a birth date that was later moved (a mistyped year at sign-up) does not come
-- into force when the child reaches 12 months by the true date. The suite cannot wait a year, so
-- the day's date is moved back instead: 400 days old today, and a day saved on her day 365, then 366.
update public.care_subjects set birth_date = :'birth400' where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "clock", "naps": 1, "diapers": "diapers", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'Mido saves a day with milk on a clock, at 400 days');
reset role;
update public.care_subjects set settings = jsonb_set(settings, '{day,saved_on}', to_jsonb(to_char(birth_date + 365, 'YYYY-MM-DD'))) where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table moved365 as select public.home_summary(:lana) as s, pg_temp.me_day(:lana) as day;
reset role;
update public.care_subjects set settings = jsonb_set(settings, '{day,saved_on}', to_jsonb(to_char(birth_date + 366, 'YYYY-MM-DD'))) where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table moved366 as select public.home_summary(:lana) as s, pg_temp.me_day(:lana) as day;
reset role;
select pg_temp.assert((select day = 'null'::jsonb and s#>>'{last,lana.feed,next_due}' is null from moved365), 'saved on what is now her day 365, it is no day: null in me() and no clock on the milk');
select pg_temp.assert((select day->>'milk' = 'clock' and s#>>'{last,lana.feed,next_due}' is not null from moved366), 'saved on her day 366, it counts');

-- An admin at home is a carer in the Khans' home: there the day is not his to save.
select pg_temp.act_as(:mido);
select set_config('request.headers', jsonb_build_object('x-home', :khan_home)::text, false);
set role authenticated;
select pg_temp.assert(not private.is_admin() and (public.subject_day_save(:zayd, :day_ok::jsonb))->>'message' = 'Ask Haitham to change Zayd''s day.', 'Mido, a carer in the home on screen, is refused Zayd''s day, naming that home''s admin');
reset role;
select set_config('request.headers', '', false);
select pg_temp.assert((select settings from public.care_subjects where id = :zayd) = :'zayd_settings'::jsonb, 'Zayd''s settings are as they were');

-- The stamps are the home's calendar day, not the server's. A home 14 hours ahead of UTC and one
-- 12 hours behind: at any moment one of them is on another date than the server, so a stamp taken
-- from the server's clock fails here whatever the hour the suite runs at. Rolled back with the zone.
select pg_temp.act_as(:mido);
begin;
update public.household set timezone = 'Pacific/Kiritimati' where id = :'our_home';
update public.care_subjects set birth_date = (now() at time zone 'Pacific/Kiritimati')::date - 600 where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana))->>'ok' = 'true', 'kept as it is, in a home 14 hours ahead of UTC');
reset role;
select pg_temp.assert((select settings->>'day_asked_on' = to_char((now() at time zone 'Pacific/Kiritimati')::date, 'YYYY-MM-DD') from public.care_subjects where id = :lana), 'the question is dated on that home''s day');
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'ok' = 'true', 'and saved there');
reset role;
select pg_temp.assert((select settings->'day'->>'saved_on' = to_char((now() at time zone 'Pacific/Kiritimati')::date, 'YYYY-MM-DD') and settings->>'day_asked_on' = settings->'day'->>'saved_on' from public.care_subjects where id = :lana), 'the day is dated on that home''s day too');
update public.household set timezone = 'Etc/GMT+12' where id = :'our_home';
update public.care_subjects set birth_date = (now() at time zone 'Etc/GMT+12')::date - 600 where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'ok' = 'true', 'saved in a home 12 hours behind UTC');
reset role;
select pg_temp.assert((select settings->'day'->>'saved_on' = to_char((now() at time zone 'Etc/GMT+12')::date, 'YYYY-MM-DD') and settings->>'day_asked_on' = settings->'day'->>'saved_on' from public.care_subjects where id = :lana), 'and dated on that home''s day');
rollback;
select pg_temp.assert((select timezone = :'home_tz' from public.household where id = :'our_home'), 'the home is back in its own zone');

-- Settings that are not an object (only a hand-written update stores that): a save replaces them
-- with an object that holds the day; it does not append to a list.
update public.care_subjects set birth_date = current_date - 600, settings = '[]'::jsonb where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb, '19:30', null))->'day'->>'milk' = 'drink', 'a save onto settings that are a list answers with the day');
reset role;
select pg_temp.assert((select jsonb_typeof(settings) = 'object' and settings->'day'->>'milk' = 'drink' and settings->>'night_from' = '19:30' and settings->'day_asked' = '18'::jsonb from public.care_subjects where id = :lana),
  'the stored settings are an object again, with the day, the bedtime and the question settled');
update public.care_subjects set settings = '"x"'::jsonb where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:lana))->>'ok' = 'true', 'kept as it is onto settings that are a bare text');
reset role;
select pg_temp.assert((select settings = jsonb_build_object('day_asked', 18, 'day_asked_on', to_char((now() at time zone :'home_tz')::date, 'YYYY-MM-DD')) from public.care_subjects where id = :lana), 'and only the settled question is stored');

-- A birth date no calendar holds (only a hand-made call stores one) must not sign the home out:
-- me() still answers, with no day, and the day cannot be saved.
update public.care_subjects set birth_date = 'infinity' where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->>'ok' = 'true' and pg_temp.me_day(:lana) = 'null'::jsonb, 'with a birth date of infinity me() still answers, and there is no day');
select pg_temp.assert((public.subject_day_save(:lana, :day_ok::jsonb))->>'error' = 'too_young', 'and the day is not opened for it');
reset role;

-- Put back: her row as it was (the top of this file pins her age), the log, and who may do what.
update public.care_subjects s set name = f.name, birth_date = f.birth_date, profile = f.profile, settings = f.settings, created_at = f.created_at from day6800 f where s.id = :lana;
update public.care_entries set deleted_at = now() where note = 'day test' and deleted_at is null;
update public.permissions p set allowed = f.allowed from perm6800 f where p.role_id = f.role_id and p.module_id = f.module_id and p.action = f.action;
select pg_temp.assert((select (s.name, s.birth_date, s.profile, s.settings, s.created_at) is not distinct from (f.name, f.birth_date, f.profile, f.settings, f.created_at) from public.care_subjects s, day6800 f where s.id = :lana)
  and not exists (select 1 from public.care_entries where note = 'day test' and deleted_at is null) and not exists (select 1 from public.milk_bottles where note = 'day test')
  and not exists (select 1 from public.permissions p join perm6800 f using (role_id, module_id, action) where p.allowed is distinct from f.allowed),
  'her row, the log and the permissions are put back');

-- Effort, counted (migration 7050): the caller's own sums and the home's, never another member's.
-- Read before and after a known handful of entries, so the checks do not lean on what the log holds.
select not prosecdef as effort_invoker from pg_proc where proname = 'effort_totals' and pronamespace = 'public'::regnamespace \gset
select pg_temp.assert(:'effort_invoker'::boolean, 'effort_totals runs as the caller, so row security decides what it may read');
select pg_temp.act_as(:dana);
set role authenticated;
create temp table eff_a0 as select public.effort_totals(:lana) as r;
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table eff_b0 as select public.effort_totals(:lana) as r;
reset role;
select birth_date as eff_birth from public.care_subjects where id = :lana \gset
insert into public.care_entries (subject_id, module_id, type_id, occurred_at, ended_at, payload, household_id, logged_by, attributed_to, deleted_at, note) values
  (:lana, 'lana', 'lana.feed',   now() - interval '26 hours', now() - interval '26 hours' + interval '40 minutes', '{"method":"Breast","side":"Left"}', :'fam_home', :dana, null, null, 'effort test'),
  (:lana, 'lana', 'lana.feed',   now() - interval '20 hours', now() - interval '15 hours', '{"method":"Breast","side":"Right"}', :'fam_home', :dana, null, null, 'effort test'),
  (:lana, 'lana', 'lana.feed',   now() - interval '12 hours', null, '{"method":"Bottle","amount_ml":120}', :'fam_home', :mido, :dana, null, 'effort test'),
  (:lana, 'lana', 'lana.pump',   now() - interval '11 hours', null, '{"amount_ml":120}', :'fam_home', :dana, null, null, 'effort test'),
  (:lana, 'lana', 'lana.pump',   now() - interval '10 hours', null, '{"amount_ml":"lots"}', :'fam_home', :dana, null, null, 'effort test'),
  (:lana, 'lana', 'lana.diaper', now() - interval '9 hours',  null, '{"kind":"Wet"}', :'fam_home', :dana, :mido, null, 'effort test'),
  (:lana, 'lana', 'lana.sleep',  now() - interval '8 hours',  now() - interval '7 hours', '{}', :'fam_home', :mido, null, null, 'effort test'),
  (:lana, 'lana', 'lana.feed',   now() - interval '6 hours',  null, '{"method":"Bottle"}', :'fam_home', :dana, null, now(), 'effort test'),
  (:lana, 'lana', 'lana.feed',   now() + interval '2 hours',  null, '{"method":"Bottle"}', :'fam_home', :dana, null, null, 'effort test'),
  (:lana, 'lana', 'lana.feed',   (:'eff_birth'::date - 2)::timestamp at time zone :'home_tz', null, '{"method":"Bottle"}', :'fam_home', :dana, null, null, 'effort test'),
  -- What only she can do stays hers even when the entry carries the other parent as having the child.
  (:lana, 'lana', 'lana.feed',   now() - interval '5 hours',  now() - interval '5 hours' + interval '20 minutes', '{"method":"Breast","side":"Left"}', :'fam_home', :dana, :mido, null, 'effort test'),
  (:lana, 'lana', 'lana.pump',   now() - interval '4 hours',  null, '{"amount_ml":30}', :'fam_home', :dana, :mido, null, 'effort test'),
  -- One hour into the day of the birth at home: the evening before on the server's calendar.
  (:lana, 'lana', 'lana.diaper', (:'eff_birth'::date + interval '1 hour') at time zone :'home_tz', null, '{"kind":"Wet"}', :'fam_home', :dana, null, null, 'effort test');
select pg_temp.act_as(:dana);
set role authenticated;
create temp table eff_a1 as select public.effort_totals(:lana) as r;
select pg_temp.assert((select (a1.r->'mine'->>'feeds')::int - (a0.r->'mine'->>'feeds')::int = 4 and (a1.r->'all'->>'feeds')::int - (a0.r->'all'->>'feeds')::int = 4 from eff_a0 a0, eff_a1 a1),
  'her feeds grow by four: three breastfeeds she saved and a bottle saved in her name; a deleted one, one not yet happened and one from before the birth are not counted');
select pg_temp.assert((select (a1.r->'mine'->>'breast_min')::int - (a0.r->'mine'->>'breast_min')::int = 150 from eff_a0 a0, eff_a1 a1),
  'a breastfeed counts for as long as it ran, a timer left running for at most 90 minutes, and one saved while the other parent had the child is still hers');
select pg_temp.assert((select (a1.r->'mine'->>'pumps')::int - (a0.r->'mine'->>'pumps')::int = 3 and (a1.r->'mine'->>'pump_ml')::int - (a0.r->'mine'->>'pump_ml')::int = 150 from eff_a0 a0, eff_a1 a1),
  'three pumps, the one carrying the other parent''s name among them; an amount that is not a number counts as nothing rather than failing');
select pg_temp.assert((select (a1.r->'mine'->>'diapers')::int - (a0.r->'mine'->>'diapers')::int = 1 and (a1.r->'all'->>'diapers')::int - (a0.r->'all'->>'diapers')::int = 2
  and (a1.r->'mine'->>'sleeps')::int = (a0.r->'mine'->>'sleeps')::int and (a1.r->'all'->>'sleeps')::int - (a0.r->'all'->>'sleeps')::int = 1 from eff_a0 a0, eff_a1 a1),
  'a diaper she saved while the other parent had the child and a sleep he saved are the home''s, not hers');
select pg_temp.assert((select (r->'mine'->>'days')::int between 1 and (r->'all'->>'days')::int and (r->'all'->>'first_day')::date <= (r->'mine'->>'first_day')::date
  and (r->'all'->>'first_day')::date = :'eff_birth'::date and r->>'birth_date' = :'eff_birth' from eff_a1),
  'days are counted on the home''s calendar: an entry one hour into the day of the birth at home is the first day, and nothing before the birth is');
select pg_temp.assert((select not (r ? 'members') and (select count(*) from jsonb_object_keys(r)) = 4 from eff_a1), 'the answer holds her sums and the home''s and nobody else''s');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table eff_b1 as select public.effort_totals(:lana) as r;
select pg_temp.assert((select (b1.r->'mine'->>'diapers')::int - (b0.r->'mine'->>'diapers')::int = 1 and (b1.r->'mine'->>'sleeps')::int - (b0.r->'mine'->>'sleeps')::int = 1
  and (b1.r->'mine'->>'feeds')::int = (b0.r->'mine'->>'feeds')::int and (b1.r->'mine'->>'pumps')::int = (b0.r->'mine'->>'pumps')::int
  and (b1.r->'mine'->>'breast_min')::int = (b0.r->'mine'->>'breast_min')::int and (b1.r->'all'->>'feeds')::int - (b0.r->'all'->>'feeds')::int = 4 from eff_b0 b0, eff_b1 b1),
  'the other parent is credited the diaper saved while he had the child and his own sleep; not the bottle he saved in her name, nor her breastfeed, nor her pump');
-- The app's own path: he takes the child with the "with ..." switch, she saves a pump, a
-- breastfeed and a diaper from her phone. care_entry_log marks all three as his (he has the
-- child); the pump and the breastfeed are still counted as hers. The breastfeed is nine hours
-- back, clear of the feeds the checks above saved: one within 30 minutes of another of hers
-- would be the same feed (migration 7110).
select pg_temp.assert((public.custody_set(:lana, :mido))->>'ok' = 'true', 'he says he has the child');
reset role;
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:lana, 'lana.pump', now() - interval '40 minutes', null, '{"amount_ml":150}', 'effort test', null))->>'ok' = 'true'
  and (public.care_entry_log(:lana, 'lana.feed', now() - interval '9 hours', now() - interval '8 hours 35 minutes', '{"method":"Breast","side":"Left"}', 'effort test', null))->>'ok' = 'true'
  and (public.care_entry_log(:lana, 'lana.diaper', now() - interval '3 minutes', null, '{"kind":"Wet"}', 'effort test', null))->>'ok' = 'true', 'she saves a pump, a breastfeed and a diaper while he has the child');
create temp table eff_a2 as select public.effort_totals(:lana) as r;
select pg_temp.assert((select (a2.r->'mine'->>'pumps')::int - (a1.r->'mine'->>'pumps')::int = 1 and (a2.r->'mine'->>'pump_ml')::int - (a1.r->'mine'->>'pump_ml')::int = 150
  and (a2.r->'mine'->>'feeds')::int - (a1.r->'mine'->>'feeds')::int = 1 and (a2.r->'mine'->>'breast_min')::int - (a1.r->'mine'->>'breast_min')::int = 25
  and (a2.r->'mine'->>'diapers')::int = (a1.r->'mine'->>'diapers')::int from eff_a1 a1, eff_a2 a2),
  'saved through the app while he has the child: her pump and her breastfeed are hers, the diaper is not');
reset role;
select pg_temp.assert((select count(*) from public.care_entries where note = 'effort test' and logged_by = :dana and attributed_to = :mido
    and (occurred_at > now() - interval '45 minutes' or ended_at - occurred_at = interval '25 minutes')) = 3,
  'all three carry him as having the child, as the app saves them: the count above did not pass for want of that');
select pg_temp.act_as(:mido);
set role authenticated;
create temp table eff_b2 as select public.effort_totals(:lana) as r;
select pg_temp.assert((select (b2.r->'mine'->>'diapers')::int - (b1.r->'mine'->>'diapers')::int = 1 and (b2.r->'mine'->>'pumps')::int = (b1.r->'mine'->>'pumps')::int
  and (b2.r->'mine'->>'feeds')::int = (b1.r->'mine'->>'feeds')::int and (b2.r->'mine'->>'breast_min')::int = (b1.r->'mine'->>'breast_min')::int from eff_b1 b1, eff_b2 b2),
  'and he is shown the diaper, never her litres or her hours at the breast');
reset role;
delete from public.care_custody where subject_id = :lana and set_by = :mido and since > now() - interval '1 minute';
-- "View as": the admin is answered the home's sums alone, never the viewed member's own.
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((public.effort_totals(:lana))->'mine' = 'null'::jsonb and ((public.effort_totals(:lana))->'all'->>'feeds')::int > 0, 'viewing as her, he is not handed her own sums; the home''s are there');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.effort_totals(:lana))->>'error' = 'not_found', 'another home''s child is not found');
reset role;
create temp table perm7050 as select role_id, module_id, action, allowed from public.permissions where role_id = 'home_carer' and module_id = 'lana';
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana';
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.effort_totals(:lana))->>'ok' = 'false', 'a member who may not view the child is refused');
reset role;
update public.permissions p set allowed = f.allowed from perm7050 f where p.role_id = f.role_id and p.module_id = f.module_id and p.action = f.action;
set role anon;
select pg_temp.assert(pg_temp.fails($q$select public.effort_totals('00000000-0000-4000-8000-00000000a001')$q$), 'signed out, no sums');
reset role;
update public.care_entries set deleted_at = now() where note = 'effort test' and deleted_at is null;

-- Meal plan (migration 7075). A week of the child's meals is kept on her own row, in
-- settings.meal_plan, a map from the home's calendar day to that day's meals. An admin of the home
-- on screen names the days to change; every other day, and every other key of settings, is kept.
-- No age is asked: the checks run at the pinned 160 days, a baby with a plan. Days are counted on
-- the home's calendar and worked out here once; a suite started in the minute before the home's
-- midnight would need a second run. Permissions are set here, not inherited; her row and the
-- permissions are put back at the end.
reset role;
select set_config('request.headers', '', false);
create temp table plan7075 as select birth_date, settings from public.care_subjects where id = :lana;
create temp table perm7075p as select role_id, module_id, action, allowed from public.permissions where module_id = 'lana' and action in ('view', 'add', 'edit');
update public.permissions set allowed = true  where role_id in ('admin', 'family_carer') and module_id = 'lana' and action in ('view', 'add', 'edit');
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action = 'edit';
select to_char(d - 1, 'YYYY-MM-DD') as p_yesterday, to_char(d, 'YYYY-MM-DD') as p_today, to_char(d + 1, 'YYYY-MM-DD') as p_d1, to_char(d + 2, 'YYYY-MM-DD') as p_d2,
       to_char(d + 13, 'YYYY-MM-DD') as p_d13, to_char(d + 14, 'YYYY-MM-DD') as p_d14
  from (select (now() at time zone h.timezone)::date as d from public.household h where h.id = :'our_home') x \gset
select settings as zayd_plan_settings from public.care_subjects where id = :zayd \gset
\set p_rice '''[{"food": "Rice"}]'''
-- Is this refused as bad input (and not as anything else, and not by a database error)?
create or replace function pg_temp.plan_bad(p_subject uuid, p_days jsonb) returns boolean language sql as $$
  select (public.subject_meal_plan_save(p_subject, p_days))->>'error' = 'bad_input'
$$;

select pg_temp.assert((select not prosecdef and prosrc !~ 'auth\.' and not has_function_privilege('anon', oid, 'execute') and not has_function_privilege('public', oid, 'execute')
    and has_function_privilege('authenticated', oid, 'execute') and has_function_privilege('service_role', oid, 'execute')
  from pg_proc where oid = 'public.subject_meal_plan_save(uuid, jsonb, jsonb, text)'::regprocedure),
  'the plan''s save runs as the caller, so row security and the guard on the child''s row hold it; signed-out callers cannot run it, members can');
select pg_temp.assert(to_regprocedure('public.subject_meal_plan_save(uuid, jsonb)') is null and to_regprocedure('public.subject_meal_plan_save(uuid, jsonb, jsonb)') is null and (select count(*) = 1 from pg_proc where proname = 'subject_meal_plan_save'),
  'it has one form (migrations 7095 and 7170 made it again with what the phone read and the day it was built on, rather than beside the first), so a call with two or three arguments is never ambiguous');
-- Two sessions cannot be run from here, so the lock is checked in the source: the days read are
-- compared with the row as locked (taken before the stored days are read), with the lock an
-- update takes, so a new log entry does not wait on the save. scripts/meal-scenario.mjs runs two
-- saves that overlap.
select pg_temp.assert((select prosrc ~ 'for no key update;' and prosrc !~ 'for update;' and position('for no key update;' in prosrc) < position('v_stored :=' in prosrc)
  from pg_proc where oid = 'public.subject_meal_plan_save(uuid, jsonb, jsonb, text)'::regprocedure),
  'the days read are compared with the child''s row as locked, and a new log entry does not wait on the save');

-- 1. Mido plans two days. What comes back is what is stored, and home_summary carries it on the
--    child's row for him and for a carer: the plan shows to everyone who may view her.
select pg_temp.act_as(:mido);
set role authenticated;
create temp table plan_a as select public.subject_meal_plan_save(:lana, jsonb_build_object(
  :'p_today', '[{"food": "  Carrot mash "}]'::jsonb,
  :'p_d2', '[{"food": "Avocado"}, {"food": "Lentil soup", "which": "Dinner", "recipe": "lentil-soup"}]'::jsonb)) as r;
create temp table plan_sum as select 'mido' as who, public.home_summary(:lana) as s;
reset role;
select pg_temp.act_as(:wafa);
set role authenticated;
insert into plan_sum select 'wafa', public.home_summary(:lana);
reset role;
select pg_temp.assert((select r->>'ok' = 'true' and r->'meal_plan'->'days' = jsonb_build_object(
    :'p_today', '[{"food": "Carrot mash"}]'::jsonb,
    :'p_d2', '[{"food": "Avocado"}, {"food": "Lentil soup", "which": "Dinner", "recipe": "lentil-soup"}]'::jsonb) from plan_a),
  'Mido plans today and the day after tomorrow: one meal and two, the food trimmed, the meal word and the recipe id kept');
select pg_temp.assert((select s->'subject'->'settings'->'meal_plan' = (select r->'meal_plan' from plan_a) from plan_sum where who = 'mido')
  and (select s->'subject'->'settings'->'meal_plan' = (select r->'meal_plan' from plan_a) from plan_sum where who = 'wafa'),
  'home_summary shows both days in subject.settings.meal_plan, to him and to Wafa, a carer');
select pg_temp.assert((select s.settings->'meal_plan' = (select r->'meal_plan' from plan_a) and s.settings - 'meal_plan' = f.settings
    and s.settings->'meal_plan'->'v' = '1'::jsonb and s.settings->'meal_plan'->>'saved_by' = :mido::text and (s.settings->'meal_plan'->>'saved_at')::timestamptz > now() - interval '1 minute'
    and (select array_agg(k order by k) from jsonb_object_keys(s.settings->'meal_plan') k) = array['days', 'saved_at', 'saved_by', 'v']
  from public.care_subjects s, plan7075 f where s.id = :lana),
  'the stored plan is the answer: version 1, its days, when and by whom; bedtime, morning and every other key of her settings are as they were');
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :mido and target_table = 'care_subjects' and allowed
    and detail->'meal_plan' = jsonb_build_object(:'p_today', 1, :'p_d2', 2)),
  'and the audit log has the save: the two days and how many meals each was given, not the foods');

-- 2. Dana changes one day from her phone: the other is kept.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d2', '[{"food": "Banana"}]'::jsonb)))->>'ok' = 'true', 'Dana changes the day after tomorrow');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days' = jsonb_build_object(:'p_today', '[{"food": "Carrot mash"}]'::jsonb, :'p_d2', '[{"food": "Banana"}]'::jsonb)
    and settings->'meal_plan'->>'saved_by' = :dana::text from public.care_subjects where id = :lana),
  'today is kept as Mido planned it, the day she named is replaced whole, and the plan says who saved it last');

-- 3. null clears a day, and so does an empty list. Clearing a day that holds nothing is not an error.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d2', null)))->'meal_plan'->'days' = jsonb_build_object(:'p_today', '[{"food": "Carrot mash"}]'::jsonb),
  'null clears the day after tomorrow');
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', '[{"food": "Pear"}]'::jsonb)))->'meal_plan'->'days' ? :'p_d1', 'Mido plans tomorrow');
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', '[]'::jsonb, :'p_d13', null)))->'meal_plan'->'days' = jsonb_build_object(:'p_today', '[{"food": "Carrot mash"}]'::jsonb),
  'an empty list clears it again, and a day with nothing planned can be cleared too');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days' = jsonb_build_object(:'p_today', '[{"food": "Carrot mash"}]'::jsonb) from public.care_subjects where id = :lana),
  'only today is left in the stored plan');

-- 4. A stored day that is now behind the home's calendar is gone after the next save, and so is a
--    key that is no day at all (only a hand-written update stores one).
update public.care_subjects set settings = jsonb_set(jsonb_set(settings, array['meal_plan', 'days', :'p_yesterday'], '[{"food": "Porridge"}]'::jsonb),
                                                     '{meal_plan,days,someday}', '[{"food": "Porridge"}]'::jsonb) where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', '[{"food": "Pear"}]'::jsonb)))->>'ok' = 'true', 'with yesterday still in the stored plan, Mido plans tomorrow');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days' = jsonb_build_object(:'p_today', '[{"food": "Carrot mash"}]'::jsonb, :'p_d1', '[{"food": "Pear"}]'::jsonb) from public.care_subjects where id = :lana),
  'yesterday is dropped by that save, and the key that was no day; today and tomorrow are there');

-- 5. Each thing that is not a plan is refused as bad input, never as a database error, and nothing is stored.
create temp table plan_before as select settings from public.care_subjects where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(pg_temp.plan_bad(:lana, :p_rice::jsonb) and pg_temp.plan_bad(:lana, '"Rice"'::jsonb) and pg_temp.plan_bad(:lana, null) and pg_temp.plan_bad(:lana, '{}'::jsonb),
  'in place of the days, a list, a word, nothing at all and no day named are refused');
select pg_temp.assert(pg_temp.plan_bad(:lana, '{"friday": [{"food": "Rice"}]}'::jsonb) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_today' || 'T12:00', :p_rice::jsonb))
    and pg_temp.plan_bad(:lana, '{"2026-02-30": [{"food": "Rice"}]}'::jsonb) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_today', :p_rice::jsonb, '9999-99-99', null)),
  'a key that is not a date is refused: a word, a date with a time, a date no calendar holds, and a good day sent beside one');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_yesterday', :p_rice::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_yesterday', null)), 'yesterday is refused, to plan or to clear');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d14', :p_rice::jsonb)), 'today + 14 is refused');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "a"}, {"food": "b"}, {"food": "c"}, {"food": "d"}, {"food": "e"}]'::jsonb)), 'five meals in a day are refused');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": ""}]'::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "   "}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', jsonb_build_array(jsonb_build_object('food', E' \t\n')))),
  'an empty food is refused, and one of spaces, a tab and a new line');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', jsonb_build_array(jsonb_build_object('food', repeat('a', 81))))), 'a food of 81 characters is refused');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Lentil soup", "recipe": "Lentil-soup"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Lentil soup", "recipe": "lentil soup"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Lentil soup", "recipe": null}]'::jsonb)),
  'a recipe id with a capital is refused, and one with a space, and a null in its place');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Rice", "note": "for Luda"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Rice", "reaction": "None"}]'::jsonb)),
  'a key that is not one of the four is refused, not dropped in silence');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Rice", "which": "Snack"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Rice", "which": "lunch"}]'::jsonb)),
  'a meal word that is not Breakfast, Lunch or Dinner is refused');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Toast", "allergen": "Gluten"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Toast", "allergen": "wheat"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Toast", "allergen": ["Wheat"]}]'::jsonb)),
  'an allergen that is not on the Meal entry''s own list is refused');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Toast", "allergen": "None"}]'::jsonb)), 'and so is "None": a meal with no allergen leaves the key out');
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '["Rice"]'::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"which": "Lunch"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": 5}]'::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": null}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '"Rice"'::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '{"food": "Rice"}'::jsonb)),
  'a meal that is a bare word, has no food or a food that is not text, and a day that is not a list, are refused');
reset role;
select pg_temp.assert((select settings from public.care_subjects where id = :lana) = (select settings from plan_before), 'after every one of them her settings are as they were');
-- And what does pass: a typed food with its allergen, and the most a plan holds in one save.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d2', '[{"food": "Toast fingers", "allergen": "Wheat"}]'::jsonb)))->'meal_plan'->'days'->:'p_d2'
    = '[{"food": "Toast fingers", "allergen": "Wheat"}]'::jsonb, 'a typed food with the allergen Wheat is stored with it');
select pg_temp.assert((select r->>'ok' = 'true' and (select count(*) = 14 and bool_and(jsonb_array_length(o.value) = 4) from jsonb_each(r->'meal_plan'->'days') o)
    and char_length(r->'meal_plan'->'days'->:'p_d13'->3->>'food') = 80
  from (select public.subject_meal_plan_save(:lana, (select jsonb_object_agg(to_char(:'p_today'::date + i, 'YYYY-MM-DD'),
          jsonb_build_array(jsonb_build_object('food', 'Porridge', 'which', 'Breakfast'), jsonb_build_object('food', 'Rice', 'which', 'Lunch'),
                            jsonb_build_object('food', 'Soup', 'which', 'Dinner'), jsonb_build_object('food', repeat('a', 80))))
        from generate_series(0, 13) i)) as r) x),
  'and all 14 days in one save, four meals each, the last a food of 80 characters');
reset role;

-- 6. Wafa may add to the log and edit it, and is not an admin: refused, told who to ask, through
--    the function and through the table.
create temp table plan_before2 as select settings from public.care_subjects where id = :lana;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert(public.has_permission('lana', 'add') and r->>'error' = 'not_allowed' and r->>'message' like 'Ask % to change the plan.' and r->>'message' ~ 'Mido' and r->>'message' ~ 'Dana',
  'Wafa, a carer who may add to the log, is refused the plan, naming the admins to ask')
  from (select public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', :p_rice::jsonb)) as r) x;
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set settings = settings || %L where id = %L', '{"meal_plan": {"v": 1, "days": {}}}', :lana)),
  'and her direct write of the plan is refused by the guard on the child''s row');
reset role;

-- 7. Lilly may not edit the log: refused. And nobody saves while viewing the app as someone else.
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', :p_rice::jsonb)))->>'message' = 'You are not allowed to do this.', 'Lilly, who may not edit the log, is refused');
reset role;
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', :p_rice::jsonb)))->>'error' = 'preview', 'viewing as an admin, the plan is not saved');
reset role;

-- 8. Another home: its admin is told there is no such child; an admin here who is a carer there is
--    told who to ask there. Signed out: no call at all.
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', :p_rice::jsonb)))->>'error' = 'not_found', 'Haitham, with Lana''s id, is told there is no such child');
reset role;
select pg_temp.act_as(:mido);
select set_config('request.headers', jsonb_build_object('x-home', :khan_home)::text, false);
set role authenticated;
select pg_temp.assert(not private.is_admin() and (public.subject_meal_plan_save(:zayd, jsonb_build_object(:'p_d1', :p_rice::jsonb)))->>'message' = 'Ask Haitham to change the plan.',
  'Mido, a carer in the home on screen, is refused Zayd''s plan, naming that home''s admin');
reset role;
select set_config('request.headers', '', false);
set role anon;
select pg_temp.assert(pg_temp.fails($q$select public.subject_meal_plan_save('00000000-0000-4000-8000-00000000a001', '{}'::jsonb)$q$), 'signed out, the plan cannot be saved');
reset role;
select pg_temp.assert((select settings from public.care_subjects where id = :lana) = (select settings from plan_before2)
  and (select settings from public.care_subjects where id = :zayd) = :'zayd_plan_settings'::jsonb, 'after the refusals Lana''s row is as it was, and Zayd''s');
select pg_temp.assert(exists (select 1 from public.audit_log where actor_member = :wafa and target_table = 'care_subjects' and not allowed and detail ? 'meal_plan')
  and exists (select 1 from public.audit_log where actor_member = :lilly and target_table = 'care_subjects' and not allowed and detail ? 'meal_plan'), 'and the audit log has Wafa''s and Lilly''s');

-- 9. The plan and the family's day (migration 6800) share her settings and do not overwrite each
--    other. The day opens at 12 months, so she is 400 days old here; first with no birth date at
--    all, where the plan is saved all the same. Rolled back.
select pg_temp.act_as(:mido);
begin;
update public.care_subjects set birth_date = null where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', :p_rice::jsonb)))->>'ok' = 'true', 'with no birth date the plan is saved: no age is asked');
reset role;
update public.care_subjects set birth_date = current_date - 400 where id = :lana;
create temp table plan_c on commit drop as select settings->'meal_plan' as p from public.care_subjects where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_day_save(:lana, '{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": true}'::jsonb, '20:30', null))->>'ok' = 'true', 'at 400 days Mido saves her day, with a bedtime');
reset role;
select pg_temp.assert((select settings->'meal_plan' = (select p from plan_c) and settings->'day'->>'milk' = 'drink' from public.care_subjects where id = :lana),
  'the plan survives the day being set beside it');
create temp table day_c on commit drop as select settings - 'meal_plan' as s from public.care_subjects where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', '[{"food": "Chicken and rice", "which": "Lunch"}]'::jsonb)))->>'ok' = 'true', 'and then plans tomorrow''s lunch');
reset role;
select pg_temp.assert((select settings - 'meal_plan' = (select s from day_c) and settings->'day'->>'milk' = 'drink' and settings->'day_asked' = '12'::jsonb and settings->>'night_from' = '20:30'
    and settings->'meal_plan'->'days'->:'p_d1' = '[{"food": "Chicken and rice", "which": "Lunch"}]'::jsonb from public.care_subjects where id = :lana),
  'the day, the settled question and the bedtime survive the plan''s save, which changed the plan alone');
rollback;

-- "Today" is the home's calendar day, not the server's. A home 14 hours ahead of UTC and one 12
-- hours behind: at any moment one of them is on another date than the server, so a window counted
-- on the server's clock fails here whatever the hour the suite runs at. Rolled back with the zone.
select pg_temp.act_as(:mido);
begin;
update public.household set timezone = 'Pacific/Kiritimati' where id = :'our_home';
set local role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(to_char(d, 'YYYY-MM-DD'), :p_rice::jsonb, to_char(d + 13, 'YYYY-MM-DD'), :p_rice::jsonb)))->>'ok' = 'true'
    and pg_temp.plan_bad(:lana, jsonb_build_object(to_char(d - 1, 'YYYY-MM-DD'), :p_rice::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(to_char(d + 14, 'YYYY-MM-DD'), :p_rice::jsonb)),
  'in a home 14 hours ahead of UTC: its today and its today + 13 are planned, its yesterday and its today + 14 refused')
  from (select (now() at time zone 'Pacific/Kiritimati')::date as d) x;
reset role;
update public.household set timezone = 'Etc/GMT+12' where id = :'our_home';
set local role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(to_char(d, 'YYYY-MM-DD'), :p_rice::jsonb, to_char(d + 13, 'YYYY-MM-DD'), :p_rice::jsonb)))->>'ok' = 'true'
    and pg_temp.plan_bad(:lana, jsonb_build_object(to_char(d - 1, 'YYYY-MM-DD'), :p_rice::jsonb)) and pg_temp.plan_bad(:lana, jsonb_build_object(to_char(d + 14, 'YYYY-MM-DD'), :p_rice::jsonb)),
  'and the same in a home 12 hours behind UTC')
  from (select (now() at time zone 'Etc/GMT+12')::date as d) x;
reset role;
select pg_temp.assert((select not exists (select 1 from jsonb_object_keys(settings->'meal_plan'->'days') k where k collate "C" < to_char((now() at time zone 'Etc/GMT+12')::date, 'YYYY-MM-DD'))
    from public.care_subjects where id = :lana), 'and no stored day is behind that home''s calendar');
rollback;

-- The allergens a meal may carry are the Meal entry's own answers, read at each save: with the
-- list changed, the plan follows it, and with the Meal entry switched off there are none (a food
-- alone is still planned). Rolled back.
select pg_temp.act_as(:mido);
begin;
update public.care_entry_types set fields = (select jsonb_agg(case when f->>'key' = 'allergen' then jsonb_set(f, '{options}', '["None", "Egg", "Lupin"]') else f end) from jsonb_array_elements(fields) f)
 where id = 'lana.meal';
set local role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', '[{"food": "Lupin flour pancake", "allergen": "Lupin"}]'::jsonb)))->>'ok' = 'true'
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Toast fingers", "allergen": "Wheat"}]'::jsonb))
    and pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Toast fingers", "allergen": "None"}]'::jsonb)),
  'with the Meal entry''s allergen answers changed, the plan takes the new one, refuses the one that left, and still refuses "None"');
reset role;
update public.care_entry_types set is_active = false where id = 'lana.meal';
set local role authenticated;
select pg_temp.assert(pg_temp.plan_bad(:lana, jsonb_build_object(:'p_d1', '[{"food": "Omelette", "allergen": "Egg"}]'::jsonb))
    and (public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', '[{"food": "Omelette"}]'::jsonb)))->>'ok' = 'true',
  'with the Meal entry switched off no allergen is an answer; the food alone is planned');
reset role;
rollback;

-- Settings that are not an object (only a hand-written update stores that): a save replaces them
-- with an object that holds the plan; it does not append to a list. Rolled back.
select pg_temp.act_as(:mido);
begin;
update public.care_subjects set settings = '[]'::jsonb where id = :lana;
set local role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d1', :p_rice::jsonb)))->'meal_plan'->'days' = jsonb_build_object(:'p_d1', :p_rice::jsonb), 'a save onto settings that are a list answers with the plan');
reset role;
select pg_temp.assert((select jsonb_typeof(settings) = 'object' and (select array_agg(k) from jsonb_object_keys(settings) k) = array['meal_plan'] from public.care_subjects where id = :lana),
  'the stored settings are an object again, holding the plan');
rollback;

-- What the phone read (migration 7095). A save carries the days it was built on as the phone's
-- reading held them, untouched; with the row locked, each is compared with what is stored, and a
-- day that differs refuses the whole save, naming the days that differ as they are now. Nothing
-- planned is one thing (no key, null, []). Without a reading the save is made as before.
-- Every check is as a signed-in member; what is stored is read after reset role.
create or replace function pg_temp.plan_read(p_subject uuid, p_days jsonb, p_read jsonb) returns jsonb language sql as $$
  select public.subject_meal_plan_save(p_subject, p_days, p_read)
$$;
-- The week this block starts from, put in place by hand: tomorrow Pear, the day after Avocado,
-- day 3 Rice (a typed allergen), day 4 an empty list (only a hand-written update stores one), and
-- yesterday still stored, as it is until the first save after midnight.
update public.care_subjects set settings = settings || jsonb_build_object('meal_plan', jsonb_build_object('v', 1, 'days', jsonb_build_object(
  :'p_yesterday', '[{"food": "Porridge"}]'::jsonb, :'p_d1', '[{"food": "Pear"}]'::jsonb, :'p_d2', '[{"food": "Avocado"}]'::jsonb,
  to_char(:'p_today'::date + 3, 'YYYY-MM-DD'), '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb, to_char(:'p_today'::date + 4, 'YYYY-MM-DD'), '[]'::jsonb)))
 where id = :lana;
select to_char(:'p_today'::date + 3, 'YYYY-MM-DD') as p_d3, to_char(:'p_today'::date + 4, 'YYYY-MM-DD') as p_d4, to_char(:'p_today'::date + 5, 'YYYY-MM-DD') as p_d5 \gset

-- 1. Read and unchanged: saved, and the answer is the plan, as before.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((select r->>'ok' = 'true' and r->'meal_plan'->'days'->:'p_d1' = '[{"food": "Banana"}]'::jsonb
  from (select pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Pear"}]'::jsonb)) as r) x),
  'Mido read tomorrow as Pear and it still is: his Banana is saved');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_today', '[{"food": "Oats"}]'::jsonb), jsonb_build_object(:'p_today', null)))->>'ok' = 'true'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d4', '[{"food": "Lentils"}]'::jsonb), jsonb_build_object(:'p_d4', '[]'::jsonb)))->>'ok' = 'true'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d5', '[{"food": "Mango"}]'::jsonb), jsonb_build_object(:'p_d5', '[]'::jsonb)))->>'ok' = 'true'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d5', null), jsonb_build_object(:'p_d5', '[{"food": "Mango"}]'::jsonb)))->>'ok' = 'true',
  'nothing planned is one thing: today read as null with no key stored, day 4 read as [] as it was stored, day 5 read as [] with no key; and a day read as it is, cleared');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days' = jsonb_build_object(:'p_today', '[{"food": "Oats"}]'::jsonb, :'p_d1', '[{"food": "Banana"}]'::jsonb,
    :'p_d2', '[{"food": "Avocado"}]'::jsonb, :'p_d3', '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb, :'p_d4', '[{"food": "Lentils"}]'::jsonb) from public.care_subjects where id = :lana),
  'those saves are stored, and yesterday was dropped by the first of them, as any save drops it');

-- 2. The other parent saves in the moment between Mido's reading and his save: refused, nothing
--    stored, no audit row, and the answer names the day as it is now.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', '[{"food": "Sweet potato"}]'::jsonb), jsonb_build_object(:'p_d2', '[{"food": "Avocado"}]'::jsonb)))->>'ok' = 'true',
  'Dana changes the day after tomorrow, from the day she read');
reset role;
create temp table plan_read_before as select settings, (select count(*) from public.audit_log where target_table = 'care_subjects' and actor_member = :mido) as audits from public.care_subjects where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
create temp table plan_read_r as select pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', '[{"food": "Avocado"}, {"food": "Yoghurt"}]'::jsonb), jsonb_build_object(:'p_d2', '[{"food": "Avocado"}]'::jsonb)) as r;
reset role;
select pg_temp.assert((select r = jsonb_build_object('ok', false, 'error', 'changed', 'message', 'That day changed. Pick again.', 'days', jsonb_build_object(:'p_d2', '[{"food": "Sweet potato"}]'::jsonb)) from plan_read_r),
  'Mido''s save, built on the Avocado he read, is refused: the day changed, and the answer names it with her Sweet potato');
select pg_temp.assert((select s.settings = b.settings and s.settings->'meal_plan'->>'saved_by' = :dana::text
    and (select count(*) from public.audit_log where target_table = 'care_subjects' and actor_member = :mido) = b.audits
  from public.care_subjects s, plan_read_before b where s.id = :lana),
  'nothing is stored over her day, the plan still says she saved it last, and the refusal writes no audit row');

-- 3. Every way a day can differ from what was read refuses; only the days that differ are named.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d3', '[{"food": "Rice"}]'::jsonb), jsonb_build_object(:'p_d3', '[{"food": "Rice"}]'::jsonb)))->'days'
    = jsonb_build_object(:'p_d3', '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb), 'read without the allergen it holds: refused');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d3', null), jsonb_build_object(:'p_d3', null)))->'days'
    = jsonb_build_object(:'p_d3', '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb), 'read as nothing planned while it holds Rice: refused, even to clear it');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', null), jsonb_build_object(:'p_d1', '[{"food": "Pear"}]'::jsonb)))->'days'
    = jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), 'read as Pear after it became Banana: refused');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d5', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d5', '[{"food": "Mango"}]'::jsonb)))->'days'
    = jsonb_build_object(:'p_d5', null), 'read as Mango after it was cleared: refused, and the day is named as holding nothing');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana", "which": "Lunch"}]'::jsonb)))->>'error' = 'changed'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "banana"}]'::jsonb)))->>'error' = 'changed'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}, {"food": "Banana"}]'::jsonb)))->>'error' = 'changed',
  'a meal word that is not stored, a food in another case and a meal twice are each a difference');
-- "Use these": it reads the whole week and fills some days. A change on a day it does not fill
-- refuses it all, naming that day alone; with that day read as it is, the same save goes.
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d4', '[{"food": "Lentils"}, {"food": "Pear"}]'::jsonb, :'p_d5', '[{"food": "Pear"}]'::jsonb),
      jsonb_build_object(:'p_today', '[{"food": "Oats"}]'::jsonb, :'p_d1', '[{"food": "Banana"}]'::jsonb, :'p_d2', '[{"food": "Avocado"}]'::jsonb,
        :'p_d3', '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb, :'p_d4', '[{"food": "Lentils"}]'::jsonb, :'p_d5', null)))->'days'
    = jsonb_build_object(:'p_d2', '[{"food": "Sweet potato"}]'::jsonb),
  'a week read with the Avocado that has gone: the save of days 4 and 5 is refused, and only the day after tomorrow is named');
reset role;
select pg_temp.assert((select settings = (select settings from plan_read_before) from public.care_subjects where id = :lana), 'after every one of those refusals her settings are as they were');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d4', '[{"food": "Lentils"}, {"food": "Pear"}]'::jsonb, :'p_d5', '[{"food": "Pear"}]'::jsonb),
      jsonb_build_object(:'p_today', '[{"food": "Oats"}]'::jsonb, :'p_d1', '[{"food": "Banana"}]'::jsonb, :'p_d2', '[{"food": "Sweet potato"}]'::jsonb,
        :'p_d3', '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb, :'p_d4', '[{"food": "Lentils"}]'::jsonb, :'p_d5', null)))->>'ok' = 'true',
  'the same week read again, as it is: days 4 and 5 are saved');

-- The day a save was built on (migration 7170, "Change the week"). With `today` given, a save
-- made on another home day than that is refused, writing nothing and no audit row; the right day
-- saves as before; text that is not a date is bad input; left out, nothing changes.
create or replace function pg_temp.plan_on(p_subject uuid, p_days jsonb, p_read jsonb, p_today text) returns jsonb language sql as $$
  select public.subject_meal_plan_save(p_subject, p_days, p_read, p_today)
$$;
reset role;
create temp table plan_on_before as select settings, (select count(*) from public.audit_log where target_table = 'care_subjects' and actor_member = :mido) as audits from public.care_subjects where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert(pg_temp.plan_on(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), :'p_yesterday')
    = jsonb_build_object('ok', false, 'error', 'new_day', 'message', 'A new day has started. Ask again.'),
  'an answer built yesterday, saved after the home''s midnight: its tomorrow is today, and it is refused');
select pg_temp.assert((pg_temp.plan_on(:lana, jsonb_build_object(:'p_d2', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d2', '[{"food": "Sweet potato"}]'::jsonb), :'p_d1'))->>'error' = 'new_day',
  'a day ahead of the home''s (a phone clock that runs fast) is refused too');
select pg_temp.assert((pg_temp.plan_on(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), 'tomorrow'))->>'error' = 'bad_input'
    and (pg_temp.plan_on(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), ''))->>'error' = 'bad_input',
  'a day that is not a date is bad input');
reset role;
select pg_temp.assert((select s.settings = b.settings and (select count(*) from public.audit_log where target_table = 'care_subjects' and actor_member = :mido) = b.audits
  from public.care_subjects s, plan_on_before b where s.id = :lana),
  'none of those refusals stored anything or wrote an audit row');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.plan_on(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), :'p_today'))->>'ok' = 'true'
    and (pg_temp.plan_on(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), null))->>'ok' = 'true',
  'built on the home''s day it is saved; with no day given it is saved as before');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((pg_temp.plan_on(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), :'p_yesterday'))->>'error' <> 'new_day',
  'someone who may not save is refused for that, before the day is looked at');
reset role;
select pg_temp.act_as(:mido);
set role authenticated;
-- Only the days read are compared: a save of one day, read as it is, goes whatever another day holds.
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d3', '[{"food": "Rice", "allergen": "Wheat"}, {"food": "Pear"}]'::jsonb), jsonb_build_object(:'p_d3', '[{"food": "Rice", "allergen": "Wheat"}]'::jsonb)))->>'ok' = 'true',
  'day 3, read as it is, is saved though Mido never read the day Dana changed');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days'->:'p_d2' = '[{"food": "Sweet potato"}]'::jsonb and settings->'meal_plan'->'days'->:'p_d5' = '[{"food": "Pear"}]'::jsonb
    and settings->'meal_plan'->'days'->:'p_d3' = '[{"food": "Rice", "allergen": "Wheat"}, {"food": "Pear"}]'::jsonb from public.care_subjects where id = :lana),
  'her Sweet potato is kept; his days 3, 4 and 5 are stored');

-- 4. A day is compared as it is stored, never as the phone tidies it for its screen: the phone
--    sends back what it read. Rolled back.
begin;
update public.care_subjects set settings = jsonb_set(settings, array['meal_plan', 'days', :'p_d1'], '[{"food": "Test mash", "recipe": "test-mash"}, {"food": "Banana"}]'::jsonb) where id = :lana;
set local role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb)))->>'error' = 'changed'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}, {"food": "Test mash", "recipe": "test-mash"}]'::jsonb)))->>'error' = 'changed'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"recipe": "test-mash", "food": "Test mash"}, {"food": "Banana"}]'::jsonb)))->>'ok' = 'true',
  'a day holding an idea''s row is a change when read without it, or in another order; read as stored (its keys in any order: it is JSON) it saves');
reset role;
rollback;

-- 5. A day saved unread, and a reading that is not one, are bad input; nothing is stored. A bad
--    day is refused as bad input before anything is compared.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d2', '[{"food": "Sweet potato"}]'::jsonb)))->>'error' = 'bad_input'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb, :'p_d2', null), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb)))->>'error' = 'bad_input',
  'a day saved that was not read is refused as bad input, alone or beside one that was');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), '[]'::jsonb))->>'error' = 'bad_input'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), '"Banana"'::jsonb))->>'error' = 'bad_input'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), '{}'::jsonb))->>'error' = 'bad_input'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Banana"}]'::jsonb, 'friday', null)))->>'error' = 'bad_input'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), (select jsonb_object_agg(to_char(:'p_today'::date + i, 'YYYY-MM-DD'), null) from generate_series(-1, 13) i)))->>'error' = 'bad_input',
  'a reading that is a list, a word, no day at all, one with a key that is no date, or 15 days, is refused as bad input');
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": ""}]'::jsonb), jsonb_build_object(:'p_d1', '[{"food": "Pear"}]'::jsonb)))->>'error' = 'bad_input'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_yesterday', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_yesterday', null)))->>'error' = 'bad_input',
  'an empty food on a day that also changed, and yesterday read as it is, are bad input first');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days'->:'p_d1' = '[{"food": "Banana"}]'::jsonb from public.care_subjects where id = :lana), 'tomorrow is still Banana');

-- 6. Who may save is asked before anything is compared, so a refusal for a change never tells
--    someone who may not save what a day holds: a carer, Lilly, a preview and another home are
--    answered as before, with a reading that is out of date.
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((select r->>'error' = 'not_allowed' and not r ? 'days' from (select pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', :p_rice::jsonb), jsonb_build_object(:'p_d2', null)) as r) x),
  'Wafa, a carer, is refused the plan as before, not told the day changed');
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', :p_rice::jsonb), jsonb_build_object(:'p_d2', null)))->>'message' = 'You are not allowed to do this.', 'Lilly is refused as before');
reset role;
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', :p_rice::jsonb), jsonb_build_object(:'p_d2', null)))->>'error' = 'preview', 'a preview is refused as before');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((select r = jsonb_build_object('ok', false, 'error', 'not_found') from (select pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', :p_rice::jsonb), jsonb_build_object(:'p_d2', null)) as r) x),
  'Haitham, of another home, is told there is no such child, and nothing of her days');
reset role;
set role anon;
select pg_temp.assert(pg_temp.fails(format('select public.subject_meal_plan_save(%L, %L, %L)', :lana, jsonb_build_object(:'p_d2', :p_rice::jsonb), jsonb_build_object(:'p_d2', null))), 'signed out, no call at all');
reset role;

-- 7. Without a reading (left out, or a JSON null): saved as before, unchecked. A phone still
--    running the app from before this change, and demo_data.sql, call it so.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'p_d2', '[{"food": "Peas"}]'::jsonb)))->>'ok' = 'true'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', '[{"food": "Corn"}]'::jsonb), null))->>'ok' = 'true'
    and (pg_temp.plan_read(:lana, jsonb_build_object(:'p_d2', '[{"food": "Leek"}]'::jsonb), 'null'::jsonb))->>'ok' = 'true',
  'with two arguments, a null reading and a JSON null, the day after tomorrow is saved over Sweet potato as before');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days'->:'p_d2' = '[{"food": "Leek"}]'::jsonb from public.care_subjects where id = :lana), 'and the last of them is stored');

-- 8. "Today" moves at the home's midnight: a day read that is now behind it is compared as it is
--    stored (it is, until the first save of the new day), and the save of today's days goes. Rolled back.
begin;
update public.care_subjects set settings = jsonb_set(settings, array['meal_plan', 'days', :'p_yesterday'], '[{"food": "Porridge"}]'::jsonb) where id = :lana;
set local role authenticated;
select pg_temp.assert((pg_temp.plan_read(:lana, jsonb_build_object(:'p_d1', '[{"food": "Kiwi"}]'::jsonb), jsonb_build_object(:'p_yesterday', '[{"food": "Porridge"}]'::jsonb, :'p_d1', '[{"food": "Banana"}]'::jsonb)))->>'ok' = 'true',
  'a week read the evening before, yesterday as it is stored: saved');
reset role;
rollback;

-- Put back: her settings as they were before this block, and who may do what.
update public.care_subjects s set birth_date = f.birth_date, settings = f.settings from plan7075 f where s.id = :lana;
update public.permissions p set allowed = f.allowed from perm7075p f where p.role_id = f.role_id and p.module_id = f.module_id and p.action = f.action;
select pg_temp.assert((select (s.birth_date, s.settings) is not distinct from (f.birth_date, f.settings) and not (s.settings ? 'meal_plan') from public.care_subjects s, plan7075 f where s.id = :lana)
  and (select is_active and fields @> '[{"key": "allergen", "options": ["None", "Egg", "Peanut", "Milk", "Wheat", "Fish", "Sesame", "Tree nuts", "Soy", "Shellfish"]}]' from public.care_entry_types where id = 'lana.meal')
  and not exists (select 1 from public.permissions p join perm7075p f using (role_id, module_id, action) where p.allowed is distinct from f.allowed),
  'her row, the Meal entry and the permissions are put back');

-- The new-food watch (migration 7210): one function writes it, as the signed-in member; a guard
-- keeps a stale edit from erasing a sign. Meals are logged here with care_entry_log at times
-- relative to now(), so no check depends on the hour (but one, which says so); ticks a check needs
-- in the past are written as postgres. A second child, Noor, is added for the checks that read
-- every meal of a child (Mark as watched), so the meals of the blocks above cannot reach them.
-- Her row, the permissions and Noor are put back at the end.
reset role;
select set_config('request.headers', '', false);
create temp table fw7210 as select settings from public.care_subjects where id = :lana;
create temp table perm7210 as select role_id, module_id, action, allowed from public.permissions where module_id = 'lana' and action in ('view', 'add', 'edit');
update public.permissions set allowed = true  where role_id in ('admin', 'family_carer') and module_id = 'lana' and action in ('view', 'add', 'edit');
update public.permissions set allowed = true  where role_id = 'sitter' and module_id = 'lana' and action in ('view', 'add');
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action in ('view', 'add', 'edit');
select id as fw_sam from public.members where email = 'sam@test.local' \gset
select timezone as fw_tz, to_char((now() at time zone timezone)::date, 'YYYY-MM-DD') as fw_today, extract(hour from now() at time zone timezone)::int as fw_hour
  from public.household where id = :'our_home' \gset

create or replace function pg_temp.fw(p_subject uuid, p_meal uuid, p_what text, p_value text default null, p_note text default null, p_keys text[] default null, p_at timestamptz default null) returns jsonb language sql as $$
  select public.subject_food_watch_mark(p_subject, p_meal, p_what, p_value, p_note, p_keys, p_at)
$$;
create or replace function pg_temp.fw_err(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;
-- The stored key, read as postgres.
create or replace function pg_temp.fw_key(p_subject uuid) returns jsonb language sql as $$
  select settings->'food_watch' from public.care_subjects where id = p_subject
$$;
-- A tick at d3's check + 1 hour on this meal, written as postgres (the watch's check of day 3 is long past).
create or replace function pg_temp.fw_tick_d3(p_subject uuid, p_meal uuid) returns void language plpgsql as $$
declare v_tz text; v_at timestamptz;
begin
  select h.timezone into v_tz from public.household h join public.care_subjects s on s.household_id = h.id where s.id = p_subject;
  select ((((e.occurred_at at time zone v_tz)::date + 2) + time '18:00') at time zone v_tz) + interval '1 hour' into v_at from public.care_entries e where e.id = p_meal;
  update public.care_subjects
     set settings = jsonb_set(coalesce(settings, '{}'::jsonb) || jsonb_build_object('food_watch',
           coalesce(settings->'food_watch', '{"v": 1, "since": null, "active": {}, "watched": []}'::jsonb)),
         array['food_watch', 'active', p_meal::text], jsonb_build_object('ticks', jsonb_build_array(v_at), 'signs', '[]'::jsonb))
   where id = p_subject;
end $$;
-- A meal at a time, logged by whoever acts (the signed-in role); its id.
create or replace function pg_temp.fw_meal(p_subject uuid, p_at timestamptz, p_payload jsonb, p_note text default null) returns uuid language sql as $$
  select ((public.care_entry_log(p_subject, 'lana.meal', p_at, null, p_payload, p_note))->>'id')::uuid
$$;

-- 1. What the migration made, and who may call it.
select pg_temp.assert((select count(*) = 3 from pg_proc p where p.oid in ('public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz)'::regprocedure, 'private.food_watch_seen_at(jsonb)'::regprocedure, 'private.food_watch_keep_sign()'::regprocedure)
    and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc !~ 'auth\.'),
  'the watch''s function, its helper and the edit guard exist, belong to app_rls and name no auth schema');
select pg_temp.assert((select prosecdef from pg_proc where oid = 'public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz)'::regprocedure)
  and not (select prosecdef from pg_proc where oid = 'private.food_watch_keep_sign()'::regprocedure),
  'the function is a definer (a carer may not update the child''s row); the guard is not');
select pg_temp.assert(not has_function_privilege('anon', 'public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz)', 'execute')
  and not has_function_privilege('public', 'public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.subject_food_watch_mark(uuid, uuid, text, text, text, text[], timestamptz)', 'execute')
  and not has_function_privilege('anon', 'private.food_watch_seen_at(jsonb)', 'execute') and not has_function_privilege('authenticated', 'private.food_watch_seen_at(jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.food_watch_keep_sign()', 'execute') and not has_function_privilege('authenticated', 'private.food_watch_keep_sign()', 'execute'),
  'signed-in members may call it, signed-out callers may not; the helper and the guard are no one''s to call');
select pg_temp.assert(exists (select 1 from pg_trigger where tgname = 'care_entries_food_watch_keep_sign' and tgrelid = 'public.care_entries'::regclass),
  'the guard is on meal edits');

-- Noor, a second child, for the checks that read every meal of a child.
select pg_temp.act_as(:mido);
set role authenticated;
select (public.subject_add('Noor', current_date - 150, 'Girl'))->>'id' as fw_noor \gset
reset role;
select pg_temp.assert(:'fw_noor' is not null, 'Mido adds Noor for these checks');

-- Dana logs the meals the checks act on.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:lana, now() - interval '3 hours', '{"food": "Zucchini", "reaction": "None", "went": "Ate it", "tummy": "None"}') as fw_m3 \gset
select pg_temp.fw_meal(:lana, now() - interval '3 hours 5 minutes', '{"food": "Carrot", "reaction": "None"}') as fw_m3b \gset
select pg_temp.fw_meal(:lana, now() - interval '3 hours 10 minutes', '{"food": "Pear", "reaction": "None", "went": "Ate some", "tummy": "Gas"}', 'Liked it') as fw_m3c \gset
select pg_temp.fw_meal(:lana, now() - interval '1 hour', '{"food": "Avocado", "reaction": "None"}') as fw_m1 \gset
select pg_temp.fw_meal(:lana, now() - interval '5 days', '{"food": "Lentils", "reaction": "None"}') as fw_m5 \gset
select pg_temp.fw_meal(:lana, now() - interval '9 days', '{"food": "Rice", "reaction": "None"}') as fw_m9 \gset
reset role;
select pg_temp.assert(:'fw_m3' is not null and :'fw_m1' is not null and :'fw_m5' is not null and :'fw_m9' is not null, 'Dana logs the meals the checks act on');

-- 2. A tick on a meal 3 hours old.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'nothing'))->>'ok' = 'true', 'Mido: nothing seen, on a meal 3 hours old');
reset role;
select pg_temp.assert(jsonb_array_length(pg_temp.fw_key(:lana)->'active'->:'fw_m3'->'ticks') = 1 and pg_temp.fw_key(:lana)->>'since' is not null
  and (select (s.settings - 'food_watch') = (f.settings - 'food_watch') from public.care_subjects s, fw7210 f where s.id = :lana),
  'one tick is kept, the first tick''s time is set, and every other key of her settings is as it was');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'care_subjects' and target_id = :lana::text and detail->>'food_watch' = 'nothing' and allowed) = 1, 'one audit row, allowed');

-- 3, 4. Too early, too old.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m1', 'nothing'))->>'error' = 'too_early', 'a meal 1 hour old: too early to tick');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m5', 'nothing'))->>'error' = 'too_old' and (pg_temp.fw(:lana, :'fw_m5', 'sign', 'Rash', 'rash'))->>'error' = 'too_old',
  'a meal 5 days old: too old to tick, or to sign');
reset role;
select pg_temp.assert(not (pg_temp.fw_key(:lana)->'active') ? :'fw_m1' and not (pg_temp.fw_key(:lana)->'active') ? :'fw_m5'
  and (select payload->>'reaction' = 'None' and note is null from public.care_entries where id = :'fw_m5'), 'and nothing changed');

-- 5. A family carer (Wafa: Luda's row went to Haitham's account above) ticks; she may not mark a food watched.
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3b', 'nothing'))->>'ok' = 'true', 'Wafa ticks another meal');
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' ~ 'Ask (Mido or Dana|Dana or Mido) to mark it\.', 'Wafa may not mark a food watched, and is told who to ask')
  from (select pg_temp.fw(:lana, :'fw_m3b', 'watched', null, null, array['carrot']) as r) x;
reset role;
select pg_temp.assert(jsonb_array_length(pg_temp.fw_key(:lana)->'watched') = 0
  and exists (select 1 from public.audit_log where actor_member = :wafa and detail->>'food_watch' = 'watched' and not allowed), 'watched is unchanged, and the refusal has its audit row');

-- 6. A sitter saves a sign; a second sign on the same meal is noted.
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert(r->>'ok' = 'true' and not r ? 'noted', 'the sitter saves a rash on a meal with no reaction')
  from (select pg_temp.fw(:lana, :'fw_m3c', 'sign', 'Rash', 'rash') as r) x;
reset role;
select pg_temp.assert((select payload->>'reaction' = 'Rash' and abs(extract(epoch from (payload->'reaction_seen'->>'at')::timestamptz - now())) < 60
    and (payload - 'reaction' - 'reaction_seen') = '{"food": "Pear", "went": "Ate some", "tummy": "Gas"}'::jsonb
    and note ~ '^Liked it · Seen [A-Z][a-z]{2} [0-9]{2}:[0-9]{2} by Sitter Sam: rash\.$' from public.care_entries where id = :'fw_m3c'),
  'the meal says Rash, when it was seen, keeps every other answer, and the note gains "Seen ... by Sitter Sam: rash."');
select pg_temp.assert(pg_temp.fw_key(:lana)->'active'->:'fw_m3c'->'signs'->0->>'by' = :'fw_sam' and pg_temp.fw_key(:lana)->'active'->:'fw_m3c'->'signs'->0->>'value' = 'Rash', 'the record says who saw it');
select payload->'reaction_seen' as fw_seen6 from public.care_entries where id = :'fw_m3c' \gset
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert(r->>'ok' = 'true' and (r->>'noted')::boolean, 'a second sign, being sick, is noted on the meal that has a reaction')
  from (select pg_temp.fw(:lana, :'fw_m3c', 'sign', 'Vomiting', 'being sick') as r) x;
reset role;
select pg_temp.assert((select payload->>'reaction' = 'Rash' and payload->'reaction_seen'->'at' = (:'fw_seen6'::jsonb)->'at' and (payload->'reaction_seen'->>'signs')::int = 2
    and note ~ ': rash\. · Seen .* by Sitter Sam: being sick\.$' from public.care_entries where id = :'fw_m3c'),
  'the reaction and its time stay; the note holds both lines');

-- 7. Undo: the signer's last sign, within 5 minutes, while the meal holds what it saved.
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3c', 'unsign'))->>'error' = 'changed', 'Wafa cannot undo the sitter''s sign');
reset role;
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3c', 'unsign'))->>'ok' = 'true', 'the sitter undoes the second sign');
reset role;
select pg_temp.assert((select payload->>'reaction' = 'Rash' and (payload->'reaction_seen'->>'signs')::int = 1 and note ~ 'by Sitter Sam: rash\.$' from public.care_entries where id = :'fw_m3c'),
  'only the second line goes');
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3c', 'unsign'))->>'ok' = 'true', 'and the first');
reset role;
select pg_temp.assert((select payload->>'reaction' = 'None' and not payload ? 'reaction_seen' and note = 'Liked it' from public.care_entries where id = :'fw_m3c')
  and jsonb_array_length(pg_temp.fw_key(:lana)->'active'->:'fw_m3c'->'signs') = 0, 'the reaction is None again, its time is gone, and the note is as it was');
-- A sign saved 10 minutes ago, and one whose meal was edited since: changed, nothing undone.
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3c', 'sign', 'Rash', 'rash'))->>'ok' = 'true', 'a sign again');
reset role;
update public.care_subjects set settings = jsonb_set(settings, array['food_watch', 'active', :'fw_m3c', 'signs', '0', 'saved'], to_jsonb(now() - interval '10 minutes')) where id = :lana;
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3c', 'unsign'))->>'error' = 'changed', 'saved 10 minutes ago: it cannot be undone');
reset role;
update public.care_subjects set settings = jsonb_set(settings, array['food_watch', 'active', :'fw_m3c', 'signs', '0', 'saved'], to_jsonb(now())) where id = :lana;
update public.care_entries set payload = payload || '{"reaction": "Swelling"}' where id = :'fw_m3c';
select pg_temp.act_as(:'fw_sam');
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3c', 'unsign'))->>'error' = 'changed', 'the meal''s reaction was edited to Swelling since: changed');
reset role;
select pg_temp.assert((select payload->>'reaction' = 'Swelling' and payload ? 'reaction_seen' and note ~ 'rash\.$' from public.care_entries where id = :'fw_m3c'), 'and nothing was undone');

-- 8. The note keeps within the app's 1000 characters.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:lana, now() - interval '3 hours 20 minutes', '{"food": "Banana", "reaction": "None"}', repeat('a', 990)) as fw_m990 \gset
select pg_temp.fw_meal(:lana, now() - interval '3 hours 25 minutes', '{"food": "Apple", "reaction": "None"}', repeat('b', 900)) as fw_m900 \gset
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m990', 'sign', 'Rash', 'rash'))->>'ok' = 'true', 'a sign on a meal whose note is 990 characters is saved');
reset role;
select pg_temp.assert((select payload->>'reaction' = 'Rash' and note = repeat('a', 990) from public.care_entries where id = :'fw_m990')
  and (pg_temp.fw_key(:lana)->'active'->:'fw_m990'->'signs'->0->>'noted_in_note') = 'false', 'the reaction is saved; the note is as it was (with the line it would pass 1000)');
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m990', 'unsign'))->>'ok' = 'true', 'Undo of it');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m900', 'sign', 'Other', 'loose stool'))->>'ok' = 'true', 'a sign on a meal whose note is 900 characters');
reset role;
select pg_temp.assert((select payload->>'reaction' = 'None' and note = repeat('a', 990) from public.care_entries where id = :'fw_m990')
  and (select char_length(note) <= 1000 and note ~ 'by Dana: loose stool\.$' from public.care_entries where id = :'fw_m900'),
  'Undo takes the reaction back and leaves the note; a 900-character note gains the line and stays within 1000');

-- 8b. A phone's clock set wrong: a sign kept on the phone carries its moment by that clock.
-- Ahead (10 minutes): read as now, never refused. Behind, soon after the meal: read as the meal's time.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:lana, now() - interval '2 minutes', '{"food": "Melon", "reaction": "None"}') as fw_mclk \gset
select pg_temp.fw_meal(:lana, now() - interval '3 minutes', '{"food": "Mango", "reaction": "None"}') as fw_mclk2 \gset
select pg_temp.assert((pg_temp.fw(:lana, :'fw_mclk', 'sign', 'Rash', 'rash', null, now() + interval '10 minutes'))->>'ok' = 'true', 'a sign stamped 10 minutes ahead is saved');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_mclk2', 'sign', 'Rash', 'rash', null, now() - interval '8 minutes'))->>'ok' = 'true', 'a sign stamped 5 minutes before its meal is saved');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_mclk2', 'sign', 'Vomiting', 'being sick', null, now() - interval '30 minutes'))->>'error' = 'too_early', 'one stamped 27 minutes before its meal is refused: before the meal');
reset role;
select pg_temp.assert((select abs(extract(epoch from (payload->'reaction_seen'->>'at')::timestamptz - now())) < 60 from public.care_entries where id = :'fw_mclk')
  and (select (payload->'reaction_seen'->>'at')::timestamptz = occurred_at from public.care_entries where id = :'fw_mclk2')
  and (select (payload->'reaction_seen'->>'signs')::int = 1 from public.care_entries where id = :'fw_mclk2'),
  'the one ahead is timed now, the one behind at the meal, and the refused one changed nothing');

-- 9. A home carer with no child log: refused, nothing changed.
create temp table fw_before9 as select settings from public.care_subjects where id = :lana;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'nothing'))->>'error' in ('not_allowed', 'not_found') and (pg_temp.fw(:lana, :'fw_m3', 'sign', 'Rash', 'rash'))->>'error' in ('not_allowed', 'not_found')
  and (pg_temp.fw(:lana, :'fw_m3', 'watched', null, null, array['zucchini']))->>'error' in ('not_allowed', 'not_found'), 'Lilly: every call refused');
reset role;
select pg_temp.assert((select s.settings = b.settings from public.care_subjects s, fw_before9 b where s.id = :lana) and (select payload->>'reaction' = 'None' from public.care_entries where id = :'fw_m3'), 'and nothing changed');

-- 10. Another home's parent; another child's id; a child put away.
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'nothing'))->>'error' = 'not_found', 'a parent of another home: not found');
reset role;
create temp table fw_noor10 as select settings from public.care_subjects where id = :'fw_noor';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_m3', 'nothing'))->>'error' = 'not_found', 'Lana''s meal with Noor''s id: not found');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'nothing'))->>'ok' = 'true', 'a tick on Lana''s meal');
reset role;
select pg_temp.assert((select s.settings is not distinct from b.settings from public.care_subjects s, fw_noor10 b where s.id = :'fw_noor'), 'leaves Noor''s row untouched');

-- 11. Signed out.
set role anon;
select pg_temp.assert(pg_temp.fails(format('select public.subject_food_watch_mark(%L, %L, %L)', :lana, :'fw_m3', 'nothing')), 'signed out: a permission error');
reset role;

-- 12. Bad input, refused with nothing changed.
create temp table fw_before12 as select settings from public.care_subjects where id = :lana;
select id as fw_other_entry from public.care_entries where subject_id = :lana and type_id <> 'lana.meal' and deleted_at is null limit 1 \gset
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:lana, now() - interval '3 hours 30 minutes', '{"food": "Kiwi", "reaction": "None"}') as fw_gone \gset
reset role;
update public.care_entries set deleted_at = now() where id = :'fw_gone';
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'x'))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'sign', 'None', 'rash'))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'sign', 'Hives', 'rash'))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'sign', null, 'rash'))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'sign', 'Rash', null))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'sign', 'Rash', repeat('a', 41)))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'sign', 'Rash', 'Rash!'))->>'error' = 'bad_input',
  'a sign with no value, None, a value the Meal entry does not offer, no note, a note of 41 characters, or "Rash!": bad input');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'watched'))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'watched', null, null, array['zucchini', 'zucchini', 'zucchini', 'zucchini', 'zucchini']))->>'error' = 'bad_input'
  and (pg_temp.fw(:lana, :'fw_m3', 'watched', null, null, array['carrot']))->>'error' = 'bad_input',
  'watched with no key, five, or a key not in the food: bad input');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_other_entry', 'nothing'))->>'error' = 'not_found' and (pg_temp.fw(:lana, :'fw_gone', 'nothing'))->>'error' = 'not_found',
  'an entry that is no meal, and a deleted meal: not found');
reset role;
select pg_temp.assert((select s.settings = b.settings from public.care_subjects s, fw_before12 b where s.id = :lana), 'nothing changed');

-- 13. View as.
select pg_temp.preview_as(:mido, :dana);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'nothing'))->>'error' = 'preview', 'viewing the app as someone else: preview');
reset role;

-- 14, 15, 20. Mark as watched, on Noor, whose meals are only these.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:'fw_noor', now() - interval '4 days', '{"food": "Zucchini", "reaction": "None"}') as fw_z4 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '4 days 1 minute', '{"food": "Carrot", "reaction": "None"}') as fw_c4 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '1 day', '{"food": "Mango", "reaction": "None"}') as fw_mango1 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '9 days', '{"food": "Melon", "reaction": "None"}') as fw_melon9 \gset
reset role;
select pg_temp.fw_tick_d3(:'fw_noor', :'fw_z4');
select pg_temp.fw_tick_d3(:'fw_noor', :'fw_melon9');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_c4', 'watched', null, null, array['carrot']))->>'error' = 'not_ready', 'no tick at or after day 3''s check: not ready');
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_mango1', 'watched', null, null, array['mango']))->>'error' = 'not_ready', 'a meal 1 day old: not ready');
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_melon9', 'watched', null, null, array['melon']))->>'error' = 'too_old', 'a meal 9 days old: too old');
-- 15. A reaction on another meal timed inside the window: not ready.
select pg_temp.fw_meal(:'fw_noor', now() - interval '2 days', '{"food": "Pear", "reaction": "Rash"}') as fw_r2 \gset
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_z4', 'watched', null, null, array['zucchini']))->>'error' = 'not_ready', 'a reaction on another meal inside the window: not ready');
reset role;
update public.care_entries set deleted_at = now() where id = :'fw_r2';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.fw_meal(:'fw_noor', now() - interval '6 days', '{"food": "Zucchini puree", "reaction": "Rash"}') as fw_r6 \gset
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_z4', 'watched', null, null, array['zucchini']))->>'error' = 'not_ready', 'a reaction outside the window on a meal whose food holds the key: not ready');
reset role;
update public.care_entries set deleted_at = now() where id = :'fw_r6';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.fw_meal(:'fw_noor', now() - interval '6 days', '{"food": "Apple", "reaction": "Rash"}') as fw_apple6 \gset
reset role;
update public.care_entries set payload = payload || jsonb_build_object('reaction_seen', jsonb_build_object('at', now() - interval '1 day', 'signs', 1)) where id = :'fw_apple6';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_z4', 'watched', null, null, array['zucchini']))->>'error' = 'not_ready', 'an older meal whose reaction was seen inside the window: not ready');
reset role;
update public.care_entries set payload = payload || '{"reaction_seen": {"at": "not a time"}}' where id = :'fw_apple6';
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.fw_meal(:'fw_noor', now() - interval '1 day 1 hour', '{"food": "Banana", "reaction": "None", "tummy": "Loose stool"}') as fw_loose \gset
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_z4', 'watched', null, null, array['zucchini']))->>'ok' = 'true',
  '{"at": "not a time"} reads as its meal''s time and raises nothing; "Tummy after: Loose stool" is no reaction: Mido marks zucchini watched');
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_z4', 'watched', null, null, array['zucchini']))->>'ok' = 'true', 'a second time');
reset role;
select pg_temp.assert((select count(*) = 1 from jsonb_array_elements_text(pg_temp.fw_key(:'fw_noor')->'watched') k where k.value = 'zucchini'), 'watched holds the key once');
update public.care_entries set deleted_at = now() where id = :'fw_apple6';
-- Whole words.
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.fw_meal(:'fw_noor', now() - interval '6 days', '{"food": "Peanut butter", "reaction": "Rash"}') as fw_pb6 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '4 days 2 minutes', '{"food": "Peas", "reaction": "None"}') as fw_peas4 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '4 days 3 minutes', '{"food": "كوسا", "reaction": "None"}') as fw_ar4 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '4 days 4 minutes', '{"food": "Crème brûlée", "reaction": "None"}') as fw_cb4 \gset
select pg_temp.fw_meal(:'fw_noor', now() - interval '4 days 5 minutes', '{"food": "CRÈME BRÛLÉE", "reaction": "None"}') as fw_cbu4 \gset
reset role;
select pg_temp.fw_tick_d3(:'fw_noor', :'fw_peas4');
select pg_temp.fw_tick_d3(:'fw_noor', :'fw_ar4');
select pg_temp.fw_tick_d3(:'fw_noor', :'fw_cb4');
select pg_temp.fw_tick_d3(:'fw_noor', :'fw_cbu4');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_peas4', 'watched', null, null, array['pea']))->>'ok' = 'true', 'a reaction on "Peanut butter" does not hold back "pea" on a "Peas" meal');
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_pb6', 'watched', null, null, array['nut']))->>'error' = 'bad_input', '"nut" is not a word of "Peanut butter"');
-- 20. Arabic letters and accents stay inside a word.
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_ar4', 'watched', null, null, array['كوسا']))->>'ok' = 'true', 'a meal typed in Arabic, marked with its own word');
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_cb4', 'watched', null, null, array['crème brûlée']))->>'ok' = 'true'
  and (pg_temp.fw(:'fw_noor', :'fw_cbu4', 'watched', null, null, array['crème brûlée']))->>'ok' = 'true', '"Crème brûlée", typed in capitals too (lower() of this database lowers È)');
reset role;

-- 16, 17, 18, 19 on Lana.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3', 'nothing'))->>'ok' = 'true', 'Dana ticks the meal Mido ticked');
reset role;
select pg_temp.assert(jsonb_array_length(pg_temp.fw_key(:lana)->'active'->:'fw_m3'->'ticks') = 3, 'every tick is kept (Mido''s two and Dana''s)');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.subject_meal_plan_save(:lana, jsonb_build_object(:'fw_today', '[{"food": "Rice"}]'::jsonb)))->>'ok' = 'true', 'Mido saves a plan after the ticks');
reset role;
select pg_temp.assert((select settings ? 'food_watch' and settings ? 'meal_plan' from public.care_subjects where id = :lana), 'the plan''s save keeps food_watch');
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3b', 'nothing'))->>'ok' = 'true', 'a tick after the plan''s save');
reset role;
select pg_temp.assert((select settings->'meal_plan'->'days' ? :'fw_today' from public.care_subjects where id = :lana), 'keeps meal_plan');
-- 18. Pruned: a deleted meal's entry, and one past its day 7.
update public.care_entries set deleted_at = now() where id = :'fw_m3';
update public.care_subjects set settings = jsonb_set(settings, array['food_watch', 'active', :'fw_m9'], '{"ticks": [], "signs": []}') where id = :lana;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_m3b', 'nothing'))->>'ok' = 'true', 'another tick');
reset role;
select pg_temp.assert(not (pg_temp.fw_key(:lana)->'active') ? :'fw_m3' and not (pg_temp.fw_key(:lana)->'active') ? :'fw_m9' and (pg_temp.fw_key(:lana)->'active') ? :'fw_m3b',
  'the deleted meal''s entry and the one past its day 7 are dropped');
-- 19. A carer still cannot write the child's row herself.
create temp table fw_before19 as select settings from public.care_subjects where id = :lana;
select pg_temp.act_as(:wafa);
set role authenticated;
select pg_temp.fails(format('update public.care_subjects set settings = settings || %L where id = %L', '{"food_watch": {"v": 1, "watched": ["egg"]}}', :lana));
reset role;
select pg_temp.assert((select s.settings = b.settings from public.care_subjects s, fw_before19 b where s.id = :lana), 'Wafa''s own update of the child''s row is still refused by its guard');

-- 21. When a sign was seen (p_at).
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:lana, now() - interval '3 hours 40 minutes', '{"food": "Plum", "reaction": "None"}') as fw_p3 \gset
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'sign', 'Rash', 'rash', null, now() - interval '40 minutes'))->>'ok' = 'true', 'a sign seen 40 minutes ago, sent now');
reset role;
select pg_temp.assert((select abs(extract(epoch from (payload->'reaction_seen'->>'at')::timestamptz - (now() - interval '40 minutes'))) < 60
    and note like '%Seen ' || to_char((payload->'reaction_seen'->>'at')::timestamptz at time zone :'fw_tz', 'Dy HH24:MI') || ' by Dana: rash.' from public.care_entries where id = :'fw_p3')
  and abs(extract(epoch from (pg_temp.fw_key(:lana)->'active'->:'fw_p3'->'signs'->-1->>'saved')::timestamptz - now())) < 60,
  'its time is the moment it was seen, the note names that minute, and the record says it was saved now');
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'unsign'))->>'ok' = 'true', 'Undo of a sign seen earlier but saved just now');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'sign', 'Rash', 'rash', null, now() - interval '5 hours'))->>'error' = 'too_early', 'seen before the meal: too early');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'sign', 'Rash', 'rash', null, now() + interval '10 minutes'))->>'ok' = 'true', '10 minutes ahead of now (a phone''s clock set wrong): saved, never refused');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'unsign'))->>'ok' = 'true', 'and undone');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'sign', 'Rash', 'rash', null, now() + interval '30 seconds'))->>'ok' = 'true', '30 seconds ahead (a phone''s clock): saved');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_p3', 'unsign'))->>'ok' = 'true', 'and undone');
-- After the end of day 3 and before the window's end (18:00 on day 4): only while the home's clock is before 18:00.
select pg_temp.fw_meal(:lana, (((:'fw_today'::date - 3) + time '10:00') at time zone :'fw_tz'), '{"food": "Fig", "reaction": "None"}') as fw_d4 \gset
select pg_temp.fw_meal(:lana, (((:'fw_today'::date - 4) + time '10:00') at time zone :'fw_tz'), '{"food": "Date", "reaction": "None"}') as fw_d5 \gset
select pg_temp.assert(:fw_hour >= 18 or ((pg_temp.fw(:lana, :'fw_d4', 'sign', 'Rash', 'rash'))->>'ok' = 'true' and (pg_temp.fw(:lana, :'fw_d4', 'nothing'))->>'ok' = 'true'),
  'day 3 is over, the window is not: a sign and a tick are saved (checked only before 18:00 at home)');
select pg_temp.assert((pg_temp.fw(:lana, :'fw_d5', 'sign', 'Rash', 'rash'))->>'error' = 'too_old' and (pg_temp.fw(:lana, :'fw_d5', 'nothing'))->>'error' = 'too_old',
  'after the window''s end: too old, both');
reset role;

-- 22. The guard: a stale edit cannot erase a sign.
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.fw_meal(:lana, now() - interval '3 hours 50 minutes', '{"food": "Egg", "reaction": "None", "amount": "A few spoons"}') as fw_g \gset
select payload as fw_g_stale, occurred_at as fw_g_at from public.care_entries where id = :'fw_g' \gset
select pg_temp.assert((pg_temp.fw(:lana, :'fw_g', 'sign', 'Rash', 'rash'))->>'ok' = 'true', 'a sign on the egg');
reset role;
select payload as fw_g_signed, note as fw_g_note from public.care_entries where id = :'fw_g' \gset
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert(pg_temp.fw_err(format('select public.care_entry_update(%L, %L, null, %L, %L)', :'fw_g', :'fw_g_at', :'fw_g_stale', 'Ate well')) = 'This meal changed since it was opened. Open it again.',
  'a form opened before the sign (no reaction_seen) is refused, with words that say why');
select pg_temp.assert(pg_temp.fw_err(format('select public.care_entry_update(%L, %L, null, %L, %L)', :'fw_g', :'fw_g_at',
    jsonb_set(:'fw_g_signed'::jsonb, '{reaction_seen,signs}', '0'), :'fw_g_note')) is not null, 'and so is one with an older count of signs');
reset role;
select pg_temp.assert((select payload = :'fw_g_signed'::jsonb and note = :'fw_g_note' from public.care_entries where id = :'fw_g'), 'the meal is unchanged: reaction, its time and the note');
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.care_entry_update(:'fw_g', :'fw_g_at', null, (:'fw_g_signed'::jsonb) || '{"reaction": "None"}', :'fw_g_note'))->>'ok' = 'true', 'a fresh form that sets the reaction to None is saved');
reset role;
select pg_temp.assert((select payload->>'reaction' = 'None' and not payload ? 'reaction_seen' from public.care_entries where id = :'fw_g'), 'and the sign''s time goes with it');
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((pg_temp.fw(:lana, :'fw_g', 'sign', 'Swelling', 'swollen face'))->>'ok' = 'true', 'a sign again');
reset role;
select payload as fw_g_signed2, note as fw_g_note2 from public.care_entries where id = :'fw_g' \gset
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.care_entry_update(:'fw_g', :'fw_g_at', null, (:'fw_g_signed2'::jsonb) || '{"amount": "A taste"}', :'fw_g_note2'))->>'ok' = 'true', 'a fresh form that changes only the amount is saved');
reset role;
select pg_temp.assert((select payload->>'amount' = 'A taste' and payload->'reaction_seen' = (:'fw_g_signed2'::jsonb)->'reaction_seen' from public.care_entries where id = :'fw_g'), 'and keeps the sign');
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.assert((public.care_entry_update(:'fw_m3b', null, null, '{"food": "Carrots", "reaction": "None"}', null))->>'ok' = 'true', 'a meal with no sign is edited as before');
reset role;

-- 10 (end). Noor put away: a call on her meal is not found (subject_module is null for a child who is not active).
-- Rolled back, so no audit row of a child put away outlives the block (the more-children checks count them).
begin;
select pg_temp.act_as(:mido);
set local role authenticated;
select pg_temp.assert((public.subject_archive(:'fw_noor', 'Noor'))->>'ok' = 'true', 'Mido puts Noor away');
select pg_temp.assert((pg_temp.fw(:'fw_noor', :'fw_z4', 'nothing'))->>'error' = 'not_found', 'a call on a put-away child''s meal: not found');
rollback;
reset role;

-- Put back: her settings, the meals of this block, Noor, and who may do what.
update public.care_entries set deleted_at = coalesce(deleted_at, now()) where subject_id = :lana and type_id = 'lana.meal' and id in (:'fw_m3', :'fw_m3b', :'fw_m3c', :'fw_m1', :'fw_m5', :'fw_m9', :'fw_m990', :'fw_m900', :'fw_p3', :'fw_d4', :'fw_d5', :'fw_g');
update public.care_subjects s set settings = f.settings from fw7210 f where s.id = :lana;
delete from public.care_entries where subject_id = :'fw_noor';
delete from public.care_subjects where id = :'fw_noor';
update public.permissions p set allowed = f.allowed from perm7210 f where p.role_id = f.role_id and p.module_id = f.module_id and p.action = f.action;
select pg_temp.assert((select s.settings is not distinct from f.settings from public.care_subjects s, fw7210 f where s.id = :lana)
  and not exists (select 1 from public.care_subjects where id = :'fw_noor')
  and not exists (select 1 from public.permissions p join perm7210 f using (role_id, module_id, action) where p.allowed is distinct from f.allowed),
  'her row, Noor and the permissions are put back');

-- For you (migration 7080): a member's own short list and today's ticks. Hers alone: no
-- function takes a member id, nobody reads the table, "view as" is handed no list at all,
-- and nothing of it reaches the audit log. By role: the parent who pumps keeps a list; the
-- other parent, a carer and the other home are the refusals.
reset role;
select set_config('request.headers', '', false);
select count(*) as self_audit_before from public.audit_log \gset
select pg_temp.assert((select count(*) = 4 and bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls' and pg_get_function_arguments(p.oid) !~* 'member'
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute'))
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('me_self', 'me_self_add', 'me_self_remove', 'me_self_tick')),
  'the four functions of the list belong to app_rls, take no member id, and are closed to signed-out callers');
select pg_temp.assert(not has_table_privilege('authenticated', 'public.self_items', 'select') and not has_table_privilege('anon', 'public.self_items', 'select')
  and (select relrowsecurity from pg_class where oid = 'public.self_items'::regclass), 'the table has row security on and no grant to anyone who signs in');
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.me_self())->'items' = '[]'::jsonb, 'her list starts empty');
select pg_temp.assert(jsonb_array_length((public.me_self_add(E'  A \t walk  '))->'items') = 1 and (public.me_self())->'items'->0->>'label' = 'A walk'
  and (public.me_self())->'items'->0->>'done' = 'false', 'she adds a thing: the words are tidied, and it is not ticked');
select pg_temp.assert(jsonb_array_length((public.me_self_add('a WALK'))->'items') = 1, 'the same thing again is one thing');
select pg_temp.assert(jsonb_array_length((public.me_self_add(U&' A\00A0\00A0walk\202F'))->'items') = 1, 'no-break spaces are spaces: it is the same thing again');
-- A zero-width mark among real letters is left alone: some emoji and some scripts need it.
select (public.me_self_add(U&'\+01F468\200D\+01F469\200D\+01F467'))->'items'->1->>'id' as self_emoji \gset
select pg_temp.assert((public.me_self())->'items'->1->>'label' = U&'\+01F468\200D\+01F469\200D\+01F467' and jsonb_array_length((public.me_self_remove(:'self_emoji'))->'items') = 1,
  'an emoji joined by zero-width marks is words she can see, kept as she wrote it');
select pg_temp.assert((public.me_self_add('   '))->>'error' = 'bad_label' and (public.me_self_add(repeat('a', 41)))->>'error' = 'bad_label' and (public.me_self_add(null))->>'error' = 'bad_label'
  and (public.me_self_add(U&'\00A0\00A0'))->>'error' = 'bad_label' and (public.me_self_add(U&'\200B'))->>'error' = 'bad_label' and (public.me_self_add(U&' \200B\00A0\FEFF '))->>'error' = 'bad_label'
  and (public.me_self_add(U&'\202F\2007'))->>'error' = 'bad_label'
  and (public.me_self_add(repeat('a', 40)))->>'ok' = 'true', 'a thing needs words she can see (not only spaces or zero-width marks), 40 letters at most');
select pg_temp.assert((public.me_self_add('Three'))->>'ok' = 'true' and (public.me_self_add('Four'))->>'ok' = 'true' and jsonb_array_length((public.me_self_add('Five'))->'items') = 5, 'she may keep five');
select pg_temp.assert((public.me_self_add('Six'))->>'error' = 'full' and jsonb_array_length((public.me_self())->'items') = 5, 'and not a sixth');
select pg_temp.assert((public.me_self_add('FIVE'))->>'ok' = 'true', 'naming one that is already on a full list is not an error');
select (public.me_self())->'items'->0->>'id' as self_walk, (public.me_self())->'items'->2->>'id' as self_three \gset
select pg_temp.assert((public.me_self_tick(:'self_walk', true))->'items'->0->>'done' = 'true'
  and (select count(*) from jsonb_array_elements((public.me_self())->'items') i where (i->>'done')::boolean) = 1, 'she ticks one for today, and only that one');
select pg_temp.assert((public.me_self_tick(:'self_walk', false))->'items'->0->>'done' = 'false' and (public.me_self_tick(:'self_walk', null))->'items'->0->>'done' = 'false'
  and (public.me_self_tick(:'self_walk', true))->'items'->0->>'done' = 'true', 'she takes the tick back, and gives it again');
select pg_temp.assert((public.me_self_tick(gen_random_uuid(), true))->>'ok' = 'false' and (public.me_self_tick(null, true))->>'ok' = 'false'
  and (public.me_self_tick(gen_random_uuid(), true))->>'error' = 'gone' and (public.me_self_tick(gen_random_uuid(), true))->'items' = (public.me_self())->'items',
  'a thing that is not on her list is refused, and the answer carries her list as it is');
select pg_temp.assert(pg_temp.fails('select * from public.self_items')
  and pg_temp.fails($q$insert into public.self_items (household_id, member_id, label) values (private.current_household_id(), public.current_member_id(), 'x')$q$)
  and pg_temp.fails($q$update public.self_items set done_on = current_date$q$) and pg_temp.fails('delete from public.self_items'), 'nobody reads or writes the table itself, she included');
reset role;
-- An earlier day's tick is wiped the next time she opens the list or ticks anything: the
-- table holds today and nothing else, so there is no history for any screen to count.
update public.self_items set done_on = (now() at time zone :'fam_tz')::date - 1 where id = :'self_walk';
update public.self_items set done_on = (now() at time zone :'fam_tz')::date - 9 where id = :'self_three';
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.me_self())->'items') i where (i->>'done')::boolean) = 0, 'a new day starts clear');
reset role;
select pg_temp.assert((select count(*) from public.self_items where done_on is not null) = 0, 'and the earlier dates are gone from the table, not only from the screen');
update public.self_items set done_on = (now() at time zone :'fam_tz')::date - 1 where id = :'self_three';
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.me_self_tick(:'self_walk', true))->'items'->2->>'done' = 'false', 'a tick wipes them too');
reset role;
select pg_temp.assert((select count(*) from public.self_items where done_on is not null) = 1
  and (select done_on = (now() at time zone :'fam_tz')::date from public.self_items where id = :'self_walk'), 'what is left is today''s tick, dated on the home''s calendar');
-- The other parent has his own list and no way into hers.
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.me_self())->'items' = '[]'::jsonb, 'the other parent is answered his own list, which is empty');
select pg_temp.assert((public.me_self_tick(:'self_walk', false))->>'ok' = 'false' and (public.me_self_tick(:'self_walk', false))->'items' = '[]'::jsonb, 'he cannot take her tick back: the refusal carries his own list, not hers');
select pg_temp.assert((public.me_self_remove(:'self_walk'))->'items' = '[]'::jsonb, 'nor remove her thing: the answer is his own list');
select pg_temp.assert(jsonb_array_length((public.me_self_add('A walk'))->'items') = 1, 'a thing of the same name on his list is his');
reset role;
select pg_temp.assert((select count(*) from public.self_items where member_id = :the_pumper) = 5 and (select done_on is not null from public.self_items where id = :'self_walk')
  and (select count(*) from public.self_items where member_id = :an_admin) = 1, 'her five and her tick are as she left them');
-- "View as": he is handed no list (not an empty one, which would say she keeps none) and can change nothing.
select pg_temp.preview_as(:an_admin, :the_pumper);
set role authenticated;
select pg_temp.assert(public.current_member_id() = :the_pumper and (public.me_self())->>'ok' = 'true' and (public.me_self())->'items' = 'null'::jsonb, 'viewing as her, he is handed no list at all');
select pg_temp.assert((public.me_self_add('From him'))->>'ok' = 'false' and (public.me_self_tick(:'self_walk', false))->>'ok' = 'false' and (public.me_self_remove(:'self_walk'))->>'ok' = 'false',
  'and he can add, tick and remove nothing');
reset role;
select pg_temp.assert((select count(*) from public.self_items where member_id = :the_pumper) = 5 and (select done_on is not null from public.self_items where id = :'self_walk'), 'nothing of hers moved');
-- Anyone in the home may keep one, whatever their role; another home is another world.
select pg_temp.act_as(:a_home_carer);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.me_self_add('Tea'))->'items') = 1 and (public.me_self_tick(:'self_walk', false))->>'ok' = 'false', 'a home carer keeps her own, and cannot touch the parent''s');
reset role;
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.me_self())->'items' = '[]'::jsonb and (public.me_self_tick(:'self_walk', false))->>'ok' = 'false' and (public.me_self_remove(:'self_walk'))->'items' = '[]'::jsonb,
  'a member of another home sees none of it and changes none of it');
reset role;
set role anon;
select pg_temp.assert(pg_temp.fails('select public.me_self()') and pg_temp.fails($q$select public.me_self_add('x')$q$), 'signed out, nothing');
reset role;
-- She removes one: its tick goes with it, and nothing else does.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.me_self_remove(:'self_walk'))->'items') = 4 and (public.me_self_add('Six'))->>'ok' = 'true', 'she removes one, and there is room for another');
reset role;
select pg_temp.assert((select count(*) from public.self_items where member_id = :the_pumper) = 5 and (select count(*) from public.self_items where done_on is not null) = 0
  and (select count(*) from public.audit_log) = :self_audit_before, 'five again, no tick left behind, and not one line of any of this in the audit log');
delete from public.self_items;

-- Round numbers (migration 7090): a member is told once when one of her own totals passes a
-- round number. The totals are the ones effort_totals() answers (one function reads both).
-- Every number here is crossed the way the app saves: care_entry_log, as the member. The
-- home's clock is moved for the block, because a moment is handed out in the daytime only,
-- and put back at the end. A new day is stood in for by moving the check's own date back.
reset role;
select timezone as rn_tz from public.household where id = :'fam_home' \gset
select 'Etc/GMT' || case when 12 - h >= 0 then '-' || (12 - h) else '+' || (h - 12) end as rn_noon,
       'Etc/GMT' || case when 2 - h >= -12 then case when 2 - h >= 0 then '-' || (2 - h) else '+' || (h - 2) end else '-' || (26 - h) end as rn_night
  from (select extract(hour from now() at time zone 'UTC')::int as h) x \gset
update public.household set timezone = :'rn_noon' where id = :'fam_home';
select pg_temp.assert(extract(hour from now() at time zone :'rn_noon') = 12 and extract(hour from now() at time zone :'rn_night') = 2, 'the two clocks the block uses read midday and two in the night');
select pg_temp.assert((select breastfeeds from public.members where id = :the_pumper) and not (select breastfeeds from public.members where id = :an_admin), 'the home marks one parent as breastfeeding and not the other');
select pg_temp.assert((select count(*) = 3 and bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls') from pg_proc p
    where p.proname in ('effort_mark_due', 'effort_mark_seen', 'achievements_check') and p.pronamespace in ('public'::regnamespace, 'private'::regnamespace))
  and not has_function_privilege('authenticated', 'private.effort_mark_due(uuid, uuid)', 'execute') and not has_function_privilege('anon', 'public.effort_mark_seen(text, integer)', 'execute')
  and (select not prosecdef from pg_proc where oid = 'private.effort_sums(uuid, uuid)'::regprocedure)
  and not has_table_privilege('authenticated', 'public.effort_marks', 'select') and not has_table_privilege('authenticated', 'public.effort_checks', 'select'),
  'the check and the seen mark belong to app_rls; the sums run as the caller; the two tables have no grant to anyone who signs in');
-- Earlier checks in this file called achievements_check(): start from nothing looked at.
delete from public.effort_marks;
delete from public.effort_checks;
create temp table perm7090 as select role_id, module_id, action, allowed from public.permissions where module_id = 'lana' and action in ('view', 'add');
update public.permissions set allowed = true where role_id = 'admin' and module_id = 'lana' and action in ('view', 'add');
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana';
-- A feed at the breast as the app saves it: p_n of them, 90 minutes each, two hours apart,
-- the first p_from * 2 hours back. Answers how many were saved.
create or replace function pg_temp.breastfeeds(p_subject uuid, p_from integer, p_n integer) returns integer language sql as $$
  select count(*)::integer from generate_series(p_from, p_from + p_n - 1) g
   where (public.care_entry_log(p_subject, 'lana.feed', now() - g * interval '2 hours', now() - g * interval '2 hours' + interval '90 minutes', '{"method":"Breast","side":"Left"}', 'round test', null))->>'ok' = 'true'
$$;
select pg_temp.act_as(:the_pumper);
set role authenticated;
-- 1. Her log holds hours at the breast before the first look. If the suite's own entries do
--    not reach ten, she saves what is missing.
select greatest(0, ceil((600 - ((public.effort_totals(:lana))->'mine'->>'breast_min')::numeric) / 90.0))::int as rn_n1 \gset
select pg_temp.assert(pg_temp.breastfeeds(:lana, 1, :rn_n1) = :rn_n1, 'she saves feeds at the breast until her total is past ten hours');
select floor(((public.effort_totals(:lana))->'mine'->>'breast_min')::numeric / 60)::int as rn_h1 \gset
create temp table rn_first as select public.achievements_check() as r;
reset role;
select max(need) as rn_step1 from private.effort_steps() where kind = 'breast_h' and need <= :rn_h1 \gset
select min(need) as rn_step2 from private.effort_steps() where kind = 'breast_h' and need > :rn_h1 \gset
select pg_temp.assert((select r ? 'mark' and r->'mark'->>'kind' = 'breast_h' and (r->'mark'->>'value')::int = :rn_step1 and r->'mark'->>'subject_id' = :lana::text
    and (select count(*) from jsonb_object_keys(r->'mark')) = 3 from rn_first),
  'the first look hands her one moment: hours at the breast, the highest round number her total has passed, and nothing about what comes next');
select pg_temp.assert((select count(*) from public.effort_marks where member_id = :the_pumper and seen_at is null) = 1
  and (select count(*) from public.effort_marks where member_id = :the_pumper) = (select count(*) from (
        select 1 from private.effort_steps() s, jsonb_each_text((select private.effort_sums(:lana, :the_pumper)->'mine')) t
         where (s.kind = t.key and s.need <= t.value::numeric) or (s.kind = 'breast_h' and t.key = 'breast_min' and s.need <= floor(t.value::numeric / 60))
            or (s.kind = 'pump_l' and t.key = 'pump_ml' and s.need <= floor(t.value::numeric / 1000))
         group by s.kind) k)
  and (select checked_on = (now() at time zone :'rn_noon')::date and shown_on is null from public.effort_checks where member_id = :the_pumper),
  'every kind already past a round number is kept, all but that one as seen: she is not walked through each; the look is dated on the home''s calendar');
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'mark' = (select r->'mark' from rn_first), 'left unopened, it waits: the next open of Home hands her the same one');
-- Another member's call, and "view as", do not open it for her.
reset role;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.effort_mark_seen('breast_h', :rn_step1))->>'seen' = '0', 'the other parent cannot mark hers seen');
reset role;
select pg_temp.preview_as(:an_admin, :the_pumper);
set role authenticated;
select pg_temp.assert(public.current_member_id() = :the_pumper and (public.achievements_check())->>'ok' = 'true' and (public.achievements_check())->'mark' = 'null'::jsonb
  and (public.effort_mark_seen('breast_h', :rn_step1))->>'ok' = 'false', 'viewing as her, he is handed no moment of hers and cannot take it from her');
reset role;
select pg_temp.assert((select seen_at is null from public.effort_marks where member_id = :the_pumper and kind = 'breast_h'), 'it is still hers to open');
-- 2. She opens it. One a day: nothing more is handed out today, whatever else is waiting.
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.effort_mark_seen('breast_h', :rn_step2))->>'seen' = '0' and (public.effort_mark_seen('breast_h', null))->>'seen' = '0', 'a number other than the one waiting marks nothing');
select pg_temp.assert((public.effort_mark_seen('breast_h', :rn_step1))->>'seen' = '1' and (public.effort_mark_seen('breast_h', :rn_step1))->>'seen' = '0' and (public.effort_mark_seen('feeds', 100))->>'seen' = '0'
  and (public.effort_mark_seen(null, null))->>'seen' = '0', 'she opens it: seen once; again, another kind, or no kind, marks nothing');
select pg_temp.assert((public.achievements_check())->'mark' = 'null'::jsonb, 'after it, Home hands her nothing more');
-- 3. She passes the next round number. The totals are read once a day, so nothing today.
select ceil((:rn_step2 * 60 - ((public.effort_totals(:lana))->'mine'->>'breast_min')::numeric) / 90.0)::int as rn_n2 \gset
select pg_temp.assert(pg_temp.breastfeeds(:lana, :rn_n1 + 1, :rn_n2) = :rn_n2, 'she saves more feeds at the breast');
select pg_temp.assert(floor(((public.effort_totals(:lana))->'mine'->>'breast_min')::numeric / 60) >= :rn_step2, 'and her total is past the next round number');
select pg_temp.assert((public.achievements_check())->'mark' = 'null'::jsonb, 'the same day: no second moment');
reset role;
select pg_temp.assert((select value = :rn_step1 from public.effort_marks where member_id = :the_pumper and kind = 'breast_h'), 'and the totals were not read a second time today');
update public.effort_checks set checked_on = checked_on - 1, shown_on = shown_on - 1 where member_id = :the_pumper;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'mark' = jsonb_build_object('kind', 'breast_h', 'value', :rn_step2, 'subject_id', :lana), 'the next day she is handed the new one');
select pg_temp.assert((public.effort_mark_seen('breast_h', :rn_step1))->>'seen' = '0' and (public.achievements_check())->'mark'->>'value' = :'rn_step2',
  'a Home left open on another phone, still showing the earlier number, cannot mark the new one seen');
-- The home takes the breastfeeding mark off her: the waiting moment is not handed out. Put back, it is hers again.
reset role;
update public.members set breastfeeds = false where id = :the_pumper;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'ok' = 'true' and (public.achievements_check())->'mark' = 'null'::jsonb, 'the mark taken off her, hours at the breast are not handed out');
reset role;
update public.members set breastfeeds = true where id = :the_pumper;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'mark' = jsonb_build_object('kind', 'breast_h', 'value', :rn_step2, 'subject_id', :lana), 'the mark put back, the same moment is hers again');
-- Not in the night, however long it has waited; and the night's look is not lost.
reset role;
update public.effort_checks set checked_on = checked_on - 3 where member_id = :the_pumper;
update public.household set timezone = :'rn_night' where id = :'fam_home';
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert((public.achievements_check())->'mark' = 'null'::jsonb, 'at two in the night Home hands her nothing');
reset role;
select pg_temp.assert((select checked_on = (now() at time zone :'rn_night')::date from public.effort_checks where member_id = :the_pumper)
  and (select value = :rn_step2 and seen_at is null from public.effort_marks where member_id = :the_pumper and kind = 'breast_h'), 'the look still happened, and the moment is still waiting');
update public.household set timezone = :'rn_noon' where id = :'fam_home';
-- 4. A total only moves up: her feeds are deleted, a day passes, and the number stays.
update public.care_entries set deleted_at = now() where note = 'round test' and logged_by = :the_pumper and deleted_at is null;
update public.effort_checks set checked_on = checked_on - 3 where member_id = :the_pumper;
select pg_temp.act_as(:the_pumper);
set role authenticated;
select pg_temp.assert(floor(((public.effort_totals(:lana))->'mine'->>'breast_min')::numeric / 60) < :rn_step2
  and (public.achievements_check())->'mark' = jsonb_build_object('kind', 'breast_h', 'value', :rn_step2, 'subject_id', :lana), 'entries deleted afterwards take nothing back');
select pg_temp.assert(pg_temp.fails('select * from public.effort_marks') and pg_temp.fails('select * from public.effort_checks')
  and pg_temp.fails($q$update public.effort_marks set seen_at = null$q$) and pg_temp.fails($q$update public.effort_checks set shown_on = null$q$)
  and pg_temp.fails('delete from public.effort_marks') and pg_temp.fails('select private.effort_mark_due(public.current_member_id(), private.current_household_id())'),
  'nobody reads or writes the two tables, or runs the check, directly');
reset role;
-- 5. The breast and the pump are counted only for a member the home marks as breastfeeding.
--    The other parent saves ten litres of pumping and ten hours at the breast from his phone
--    (hers, saved by him): effort_totals shows them under his name, and no moment calls them his.
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert(pg_temp.breastfeeds(:lana, :rn_n1 + :rn_n2 + 1, 7) = 7
  and (public.care_entry_log(:lana, 'lana.pump', now() - interval '50 minutes', null, '{"amount_ml":5000}', 'round test', null))->>'ok' = 'true'
  and (public.care_entry_log(:lana, 'lana.pump', now() - interval '40 minutes', null, '{"amount_ml":5000}', 'round test', null))->>'ok' = 'true', 'he saves seven feeds at the breast and two large pumps');
select pg_temp.assert(((public.effort_totals(:lana))->'mine'->>'breast_min')::int >= 600 and ((public.effort_totals(:lana))->'mine'->>'pump_ml')::int >= 10000, 'his own sums hold ten hours and ten litres');
create temp table rn_his as select public.achievements_check() as r;
select pg_temp.assert((select coalesce(r->'mark'->>'kind', '') not in ('breast_h', 'pump_l') from rn_his), 'his first look does not hand him hours at the breast or litres');
reset role;
select pg_temp.assert((select count(*) from public.effort_checks where member_id = :an_admin) = 1
  and not exists (select 1 from public.effort_marks where member_id = :an_admin and kind in ('breast_h', 'pump_l')), 'and neither is kept for him at all');
--    The mark is put on him by mistake for a day and taken off again: what that day's look
--    noted is not handed to him afterwards.
update public.members set breastfeeds = true where id = :an_admin;
update public.effort_checks set checked_on = checked_on - 1 where member_id = :an_admin;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'ok' = 'true', 'he opens Home on the day the mark is on him by mistake');
reset role;
select pg_temp.assert((select count(*) from public.effort_marks where member_id = :an_admin and kind in ('breast_h', 'pump_l') and seen_at is null) = 2, 'that day''s look notes hours and litres for him');
update public.members set breastfeeds = false where id = :an_admin;
update public.effort_checks set shown_on = null where member_id = :an_admin;
select pg_temp.act_as(:an_admin);
set role authenticated;
select pg_temp.assert((public.achievements_check())->>'ok' = 'true' and coalesce((public.achievements_check())->'mark'->>'kind', '') not in ('breast_h', 'pump_l'), 'the mark taken off, neither is handed to him');
reset role;
-- 6. A member who may not view the child is never looked at; another home has its own child.
select pg_temp.act_as(:a_home_carer);
set role authenticated;
select pg_temp.assert(not ((public.achievements_check()) ? 'mark') and (public.effort_mark_seen('breast_h', :rn_step2))->>'seen' = '0', 'a member without the child''s log gets no moment');
reset role;
select pg_temp.assert(not exists (select 1 from public.effort_checks where member_id = :a_home_carer), 'and no look is recorded for her');
select pg_temp.act_as(:haitham);
set role authenticated;
select pg_temp.assert((public.effort_mark_seen('breast_h', :rn_step2))->>'seen' = '0', 'a member of another home marks nothing here');
reset role;
set role anon;
select pg_temp.assert(pg_temp.fails($q$select public.effort_mark_seen('feeds', 100)$q$), 'signed out, nothing');
reset role;
select pg_temp.assert((select seen_at is null and value = :rn_step2 from public.effort_marks where member_id = :the_pumper and kind = 'breast_h'), 'through all of it her moment is still hers, unopened');
-- Put back: the home's clock, the permissions, and nothing of this block in the log.
update public.household set timezone = :'rn_tz' where id = :'fam_home';
update public.permissions p set allowed = f.allowed from perm7090 f where p.role_id = f.role_id and p.module_id = f.module_id and p.action = f.action;
update public.care_entries set deleted_at = now() where note = 'round test' and deleted_at is null;
delete from public.effort_marks;
delete from public.effort_checks;
select pg_temp.assert((select timezone = :'rn_tz' from public.household where id = :'fam_home')
  and not exists (select 1 from public.permissions p join perm7090 f using (role_id, module_id, action) where p.allowed is distinct from f.allowed)
  and not exists (select 1 from public.care_entries where note = 'round test' and deleted_at is null), 'the home''s clock, the permissions and the log are put back');

-- Before other families join (migration 7097). Each hole as a read-only check found it, refused now.
reset role;
select set_config('request.headers', '', false);
\set tess  '''00000000-0000-4000-8000-0000000e7001'''
\set s_one '''00000000-0000-4000-8000-0000000e7002'''
\set s_two '''00000000-0000-4000-8000-0000000e7003'''
select count(*) as audit_7097 from public.audit_log \gset
-- 1. The first home is a stored id. A new family's admin used to move their home's created_at back
--    with one PATCH and so become "the first home", editing what every home shares.
select pg_temp.assert(private.platform_home() = :'our_home' and (select household_id from private.platform) = :'our_home', 'the first home is stored, and it is Our home');
select pg_temp.assert(not has_table_privilege('authenticated', 'public.household', 'update') and not has_table_privilege('authenticated', 'public.household', 'insert')
  and not has_table_privilege('authenticated', 'public.household', 'delete') and has_table_privilege('authenticated', 'public.household', 'select')
  and not has_table_privilege('anon', 'public.household', 'select'), 'members only read the household table; anon not even that');
select pg_temp.assert(not has_table_privilege('authenticated', 'private.platform', 'select') and not has_table_privilege('app_rls', 'private.platform', 'update')
  and not has_table_privilege('service_role', 'private.platform', 'update'), 'the stored id is out of reach of members, app_rls and the server');
insert into auth.users (id, email) values (:tess, 'tess@test.local'), (:s_one, 's.one@test.local'), (:s_two, 's.two@test.local');
select set_config('request.jwt.claims', jsonb_build_object('sub', :tess, 'role', 'authenticated')::text, false);
set role authenticated;
select (public.household_create('First try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess'))->>'household_id' as try_home \gset
select pg_temp.assert(pg_temp.fails($q$update public.household set created_at = '2000-01-01' where id = private.current_household_id()$q$), 'a new home''s admin cannot move its created_at back');
select pg_temp.assert(pg_temp.fails($q$update public.household set name = 'x' where id = private.current_household_id()$q$)
  and pg_temp.fails($q$insert into public.household (name) values ('Another')$q$)
  and pg_temp.fails($q$delete from public.household where id = private.current_household_id()$q$), 'nor write the row, add one or delete one directly');
select pg_temp.assert((public.me())->>'platform' = 'false', 'her home is not the first');
select pg_temp.assert((public.role_save('probe_role', 'Probe', 'x'))->>'error' = 'shared' and (public.permission_set('family_carer', 'members', 'delete', true))->>'error' = 'shared'
  and (public.job_runs_list())->>'ok' = 'false', 'so the shared editors and the jobs'' record still refuse her');
select pg_temp.assert((public.household_save('First try', 'A note', 300, 150))->>'ok' = 'true', 'household_save still edits her own home');
select pg_temp.assert((select count(*) from public.household) = 1, 'and she reads her own home only');
reset role;
select pg_temp.assert((select notes = 'A note' and milk_target_ml = 300 and bottle_interval_min = 150 from public.household where id = :'try_home'), 'with the note, the target and the bottle gap saved');
select pg_temp.assert((select bool_and(prosecdef and pg_get_userbyid(proowner) = 'app_rls') from pg_proc where proname = 'household_save'), 'household_save runs as app_rls, inside the home policy');
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.household_save('Our home', 'Not hers to write', null))->>'ok' = 'false', 'a carer''s household_save is refused');
reset role;
select pg_temp.assert((select notes is distinct from 'Not hers to write' from public.household where id = :'our_home'), 'and Our home is unchanged');
begin;
update public.household set created_at = '2000-01-01' where id = :'try_home';
select pg_temp.assert(private.platform_home() = :'our_home', 'even backdated by the database owner, another home is not the first: the stored id is');
rollback;
select pg_temp.act_as(:mido);
set role authenticated;
select pg_temp.assert((public.me())->>'platform' = 'true' and not pg_temp.fails($q$select public.role_save('probe_role', 'Probe', 'x')$q$), 'Mido''s home is still the first, and its admin still edits what is shared');
reset role;
delete from public.permissions where role_id = 'probe_role';
delete from public.roles where id = 'probe_role';
select pg_temp.assert(has_function_privilege('service_role', 'public.platform_home_id()', 'execute') and not has_function_privilege('authenticated', 'public.platform_home_id()', 'execute')
  and not has_function_privilege('anon', 'public.platform_home_id()', 'execute'), 'the server, and only the server, may ask for the first home''s id');
set role service_role;
select pg_temp.assert(public.platform_home_id() = :'our_home', 'and it gets the stored one');
reset role;

-- 2. Accepting an invite never deletes an account that is in another home. A stranger used to list
--    Lilly's address in their own home (the row linked to her never-signed-in placeholder), accept
--    their own invite for that row, and so delete her account; then sign up with her address as her.
select user_id as lilly_account from public.members where id = :lilly \gset
select pg_temp.assert(not private.user_signed_in(:'lilly_account'), 'Lilly''s placeholder account has never signed in');
select set_config('request.jwt.claims', jsonb_build_object('sub', :s_one, 'role', 'authenticated')::text, false);
set role authenticated;
select (public.household_create('Home S', 'Europe/London', 'Kid S', current_date - 40, 'Boy', 'S'))->>'household_id' as s_home \gset
select (public.member_save(null, 'Bait', 'lilly@test.local', 'family_carer', null, null, true))->>'id' as bait \gset
select pg_temp.assert(pg_temp.fails(format('update public.members set user_id = %L where id = %L', :'lilly_account', :'bait')), 'the stranger cannot put her account on their row by a direct write');
select pg_temp.assert(pg_temp.fails(format('insert into public.members (display_name, role_id, user_id) values (%L, %L, %L)', 'Bait two', 'family_carer', :'lilly_account')), 'nor on a new row');
select (public.member_invite_create(:'bait'))->>'token' as bait_token \gset
reset role;
select pg_temp.assert((select user_id from public.members where id = :'bait') is null, 'listing her address in their own home links nothing to her account');
-- A row that does carry her account, as rows linked by e-mail before 7097 may (the database owner writes it here).
update public.members set user_id = :'lilly_account' where id = :'bait';
select set_config('request.jwt.claims', jsonb_build_object('sub', :s_two, 'role', 'authenticated')::text, false);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'bait_token'))->>'ok' = 'true', 'the stranger''s second account accepts their own invite for that row');
reset role;
select pg_temp.assert(exists (select 1 from auth.users where id = :'lilly_account'), 'Lilly''s account is not deleted: it is a member of another home');
select pg_temp.assert((select user_id from public.members where id = :lilly) = :'lilly_account', 'her row in Mido''s home still carries it');
select pg_temp.assert(pg_temp.fails($q$insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000e7004', 'lilly@test.local')$q$), 'so her address stays taken: nobody signs up as her');
select pg_temp.assert((select user_id from public.members where id = :'bait') = :s_two and (select household_id from public.members where id = :'bait') = :'s_home', 'the stranger''s row is theirs, in their own home only');
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.me())->'household'->>'name' = 'Our home' and (public.me())->'member'->>'display_name' = 'Lilly', 'and Lilly is still Lilly in Mido''s home');
reset role;
-- Inactive counts too: an account kept on an inactive row elsewhere is still not deleted.
begin;
update public.members set is_active = false where id = :lilly;
select set_config('request.jwt.claims', jsonb_build_object('sub', :s_one, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select (public.member_save(null, 'Bait three', null, 'family_carer', null, null, true))->>'id' as bait3 \gset
select (public.member_invite_create(:'bait3'))->>'token' as bait3_token \gset
reset role;
update public.members set user_id = :'lilly_account' where id = :'bait3';
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000e7005', 's.three@test.local');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000e7005","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'bait3_token'))->>'ok' = 'true', 'with her row in Mido''s home inactive, a stranger accepts another such invite');
reset role;
select pg_temp.assert(exists (select 1 from auth.users where id = :'lilly_account'), 'and her account is still not deleted');
rollback;

-- 3. Invite links are the only way in. With "Confirm email" off a sign-up is confirmed at once (as the
--    stub's accounts are), and whoever first signed up with an address an admin typed became that member.
select set_config('request.jwt.claims', jsonb_build_object('sub', :s_one, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.member_save(null, 'Co-parent', 'coparent.s@test.local', 'admin', null, 'Parent', true))->>'ok' = 'true', 'Home S lists a co-parent by e-mail, as admin');
reset role;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000e7006', 'coparent.s@test.local');
select pg_temp.assert((select user_id from public.members where email = 'coparent.s@test.local') is null, 'a stranger who signs up with that address is not linked to the row');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000e7006","role":"authenticated"}', false);
set role authenticated;
select pg_temp.assert((public.me())->>'error' = 'no_member' and (select count(*) from public.members) = 0, 'and is in no home: no admin powers, no members list');
reset role;
select pg_temp.assert((select user_id from public.members where email = 'coparent.s@test.local') is null, 'their first request links nothing either');
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000e7007', 'grandma.s@test.local');
select set_config('request.jwt.claims', jsonb_build_object('sub', :s_one, 'role', 'authenticated')::text, false);
set role authenticated;
select pg_temp.assert((public.member_save(null, 'Grandma', 'grandma.s@test.local', 'family_carer', null, 'Grandmother', true))->>'ok' = 'true', 'an address someone signed up with first is listed later');
reset role;
select pg_temp.assert((select user_id from public.members where email = 'grandma.s@test.local') is null, 'and the row still waits for its invite link');
-- An edit leaves the stored e-mail alone. The Members form has no e-mail field and sends back the address
-- it loaded, so a save from a page left open would write an old address over the one an invite stored.
select id as grandma_s from public.members where email = 'grandma.s@test.local' \gset
set role authenticated;
select pg_temp.assert((public.member_save(:'grandma_s', 'Grandma S', 'old.address@test.local', 'family_carer', null, 'Grandmother', true))->>'ok' = 'true'
  and (public.member_save(:'grandma_s', 'Grandma S', null, 'family_carer', null, 'Grandmother', true, null))->>'ok' = 'true', 'an edit that sends another e-mail, or none, is saved');
reset role;
select pg_temp.assert((select email = 'grandma.s@test.local' and display_name = 'Grandma S' from public.members where id = :'grandma_s'), 'with the new name, and the stored e-mail left as it was');
select pg_temp.assert((select count(*) from public.members where id in (:mido, :dana) and user_id in ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002')) = 2,
  'the accounts already linked (Mido, Dana) keep their rows');

-- 4. One account starts at most 3 homes: counted, the homes it made with household_create that still exist.
select set_config('request.jwt.claims', jsonb_build_object('sub', :tess, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.household_create('Second try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess'))->>'ok' = 'true', 'Tess starts a second home');
select (public.household_create('Third try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess'))->>'household_id' as third_home \gset
select pg_temp.assert(:'third_home' is not null, 'and a third');
create temp table fourth_7097 as select public.household_create('Fourth try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess') as r;
select pg_temp.assert((select r->>'error' = 'too_many_homes' and r->>'message' ~ '3 homes' from fourth_7097), 'a fourth is refused, and she is told why');
reset role;
select pg_temp.assert(not exists (select 1 from public.household where name = 'Fourth try') and (select count(*) from private.home_makers where user_id = :tess) = 3, 'nothing of it is made: she has started 3');
select pg_temp.assert((select count(*) from private.home_makers where user_id = :s_two) = 0, 'a home joined by invite is not counted as started');
select pg_temp.assert(not has_table_privilege('authenticated', 'private.home_makers', 'select') and not has_table_privilege('app_rls', 'private.home_makers', 'insert'), 'and the count is out of members'' reach');
select set_config('request.jwt.claims', jsonb_build_object('sub', :tess, 'role', 'authenticated')::text, false);
set role authenticated;
select pg_temp.assert((public.household_delete(:'third_home', 'Third try'))->>'ok' = 'true', 'she deletes one of hers');
-- The place among her 3 homes is free again, but not today: one account starts 3 homes in any 24 hours,
-- deleted ones included (probe b1, in 4b below).
create temp table fourth_today_7097 as select public.household_create('Fourth try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess') as r;
select pg_temp.assert((select r->>'ok' = 'false' and r->>'error' = 'too_many_yours_today' and r->>'message' ~ '3 homes in a day' and r->>'message' ~ 'deleted' and r->>'message' ~ 'tomorrow' from fourth_today_7097),
  'the same day another is refused: she has started 3 today, and she is told so');
reset role;
select pg_temp.assert(not exists (select 1 from public.household where name = 'Fourth try') and (select count(*) from private.home_starts where user_id = :tess) = 3
  and (select count(*) from private.home_makers where user_id = :tess) = 2, 'nothing of it is made, and the refused try is not counted');
update private.home_starts set made_at = made_at - interval '25 hours' where user_id = :tess;
select set_config('request.jwt.claims', jsonb_build_object('sub', :tess, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.household_create('Fourth try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess'))->>'ok' = 'true', 'a day later she starts another in its place');
select pg_temp.assert((public.household_create('Fifth try', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Tess'))->>'error' = 'too_many_homes', 'but not a fourth at once');
reset role;

-- 4b. Everyone together starts at most 10 homes in any 24 hours, and one account at most 3 of them,
--     both counted in a log that a deleted home does not leave. Ten free accounts used to make 30
--     homes, and one account deleting and remaking made as many as it liked (probe a4): each one more
--     home for the nightly backup, with its own daily helper allowance. With the day's 10 alone, one
--     account starting and deleting took all ten places, and no family could start a home (probe b1).
\set cy   '''00000000-0000-4000-8000-0000000e7008'''
\set late '''00000000-0000-4000-8000-0000000e7009'''
\set cy2  '''00000000-0000-4000-8000-0000000e700a'''
\set cy3  '''00000000-0000-4000-8000-0000000e700b'''
\set cy4  '''00000000-0000-4000-8000-0000000e700c'''
select pg_temp.assert((select count(*) from private.home_starts where user_id = :tess) = 4 and (select count(*) from private.home_makers where user_id = :tess) = 3,
  'every start is in the log: Tess''s four, the home she deleted included');
select pg_temp.assert(not has_table_privilege('authenticated', 'private.home_starts', 'select') and not has_table_privilege('app_rls', 'private.home_starts', 'insert')
  and not has_table_privilege('service_role', 'private.home_starts', 'delete') and not has_table_privilege('anon', 'private.home_starts', 'select'), 'and the log is out of everyone''s reach');
-- The suite has started homes of its own today. Moved a day back, none of them counts: the limits are on the last 24 hours.
update private.home_starts set made_at = made_at - interval '25 hours';
insert into auth.users (id, email) values (:cy, 'cy@test.local'), (:late, 'late@test.local'), (:cy2, 'cy2@test.local'), (:cy3, 'cy3@test.local'), (:cy4, 'cy4@test.local');
select set_config('request.jwt.claims', jsonb_build_object('sub', :cy, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
-- One account, one home at a time: started and deleted, three times over.
do $$
declare k integer; r jsonb;
begin
  for k in 1..3 loop
    r := public.household_create('Cycle ' || k, 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Cy');
    if r->>'ok' is distinct from 'true' then raise exception 'start % was refused: %', k, r; end if;
    r := public.household_delete((r->>'household_id')::uuid, 'Cycle ' || k);
    if r->>'ok' is distinct from 'true' then raise exception 'delete % was refused: %', k, r; end if;
  end loop;
end $$;
select set_config('fam.m.member', '', false);
create temp table cy_fourth_7097 as select public.household_create('Cycle 4', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Cy') as r;
select pg_temp.assert((select r->>'ok' = 'false' and r->>'error' = 'too_many_yours_today' and r->>'message' ~ '3 homes in a day' and r->>'message' ~ 'tomorrow' from cy_fourth_7097),
  'one account''s fourth start in a day is refused, though it deleted the first three, and it is told why');
reset role;
select pg_temp.assert(not exists (select 1 from public.household where name like 'Cycle %') and not exists (select 1 from public.members where user_id = :cy)
  and (select count(*) from private.home_starts where user_id = :cy) = 3 and (select count(*) from private.home_makers where user_id = :cy) = 0,
  'nothing of it is made, and the refused try is not counted: three starts in the log, no home left');
select set_config('request.jwt.claims', jsonb_build_object('sub', :cy2, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.household_create('Day 4', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Two'))->>'ok' = 'true', 'another account still starts a home the same day');
-- Six more by that account and two others fill the day: 3 + 3 + 3 + 1.
do $$
declare a record; k integer := 4; r jsonb;
begin
  for a in select * from (values ('00000000-0000-4000-8000-0000000e700a', 2), ('00000000-0000-4000-8000-0000000e700b', 3), ('00000000-0000-4000-8000-0000000e700c', 1)) v(id, n) loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', a.id, 'role', 'authenticated')::text, false);
    for i in 1..a.n loop
      k := k + 1;
      perform set_config('fam.m.member', '', false);
      r := public.household_create('Day ' || k, 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Maker');
      if r->>'ok' is distinct from 'true' then raise exception 'start % was refused: %', k, r; end if;
    end loop;
  end loop;
end $$;
reset role;
select household_id as cy4_home from private.home_makers where user_id = :cy4 \gset
select pg_temp.assert((select count(*) from private.home_starts where made_at > now() - interval '24 hours') = 10 and (select count(*) from public.household where name like 'Day %') = 7
  and (select count(*) from private.home_makers where user_id in (:cy2, :cy3)) = 6 and (select name from public.household where id = :'cy4_home') = 'Day 10',
  'ten starts today by four accounts, none with more than three: seven homes stand, three are gone');
select set_config('request.jwt.claims', jsonb_build_object('sub', :late, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
create temp table eleventh_7097 as select public.household_create('Late home', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Late') as r;
select pg_temp.assert((select r->>'ok' = 'false' and r->>'error' = 'too_many_today' and r->>'message' ~ '10 new homes' and r->>'message' ~ 'tomorrow' from eleventh_7097),
  'the eleventh home of the day is refused for another account, and they are told why');
reset role;
select pg_temp.assert(not exists (select 1 from public.household where name = 'Late home') and not exists (select 1 from public.members where user_id = :late)
  and (select count(*) from private.home_starts where user_id = :late) = 0, 'nothing of it is made, and a refusal is not counted');
select set_config('request.jwt.claims', jsonb_build_object('sub', :cy4, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.household_delete(:'cy4_home', 'Day 10'))->>'ok' = 'true', 'the account with one start today deletes the home it has');
select set_config('fam.m.member', '', false);
select pg_temp.assert((public.household_create('Day 11', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Maker'))->>'error' = 'too_many_today', 'and is refused another: deleting a home does not give the day a place back');
reset role;
select pg_temp.act_as(:mido);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.household_create('Mido''s second', 'Asia/Dubai', 'Kid', current_date - 30, 'Girl', 'Mido'))->>'error' = 'too_many_today', 'the first home''s admin is told the same');
reset role;
select pg_temp.assert((select count(*) from private.home_starts where made_at > now() - interval '24 hours') = 10 and not exists (select 1 from public.household where name in ('Day 11', 'Mido''s second')),
  'the day''s count is still ten, and neither home was made');
-- A day later there is room again, for everyone and for the account that used its three.
update private.home_starts set made_at = made_at - interval '25 hours';
select set_config('request.jwt.claims', jsonb_build_object('sub', :late, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select (public.household_create('Late home', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Late'))->>'household_id' as late_home \gset
reset role;
select pg_temp.assert(:'late_home' <> '' and (select count(*) from private.home_starts where made_at > now() - interval '24 hours') = 1, 'a day later the account that was refused starts its home');
select set_config('request.jwt.claims', jsonb_build_object('sub', :cy, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.household_create('Cycle 4', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Cy'))->>'ok' = 'true', 'and so does the account that had used its three');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'late_home' and actor_user_id = :late and module_id = 'members' and action = 'add' and allowed
  and target_table = 'household' and target_id = :'late_home' and detail->>'created' = 'true') = 1, 'and household_create still leaves its row, in the new home''s own log');

-- 5. Signed out is nobody: no audit row from anon, and of the definer functions only the invite page's.
select pg_temp.assert((select array_agg(p.proname::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')) = array['member_invite_peek'],
  'of the definer functions in public, anon may run only member_invite_peek');
select pg_temp.assert((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.proname <> 'member_invite_peek' and has_function_privilege('public', p.oid, 'execute')) = 0, 'nor through public');
-- A function a later migration makes. Supabase hands every new function in public to anon, the signed-in
-- role and the server by default (the local stub copies that), so one taken back "from public" alone
-- stayed anon's on the real project while it looked closed here. 7097 took anon out of that default.
select pg_temp.assert(exists (select 1 from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
    where n.nspname = 'public' and d.defaclobjtype = 'f' and pg_get_userbyid(d.defaclrole) = 'postgres' and pg_get_userbyid(a.grantee) = 'authenticated')
  and not exists (select 1 from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
    where n.nspname = 'public' and d.defaclobjtype = 'f' and pg_get_userbyid(a.grantee) = 'anon'),
  'a new function in public is handed to the signed-in role by default, as on Supabase, and no longer to anon');
begin;
create function public.later_7097() returns integer language sql security definer set search_path = public as 'select 1';
revoke execute on function public.later_7097() from public;
select pg_temp.assert(not has_function_privilege('anon', 'public.later_7097()', 'execute') and has_function_privilege('authenticated', 'public.later_7097()', 'execute')
  and has_function_privilege('service_role', 'public.later_7097()', 'execute'), 'a later definer function taken back from public alone is the signed-in role''s and the server''s, not anon''s');
rollback;
select pg_temp.assert(to_regprocedure('private.auth_user_id_by_email(text)') is null, 'and the e-mail to account lookup nothing calls any more is gone');
select pg_temp.assert((select bool_and(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('has_permission', 'current_member_id', 'household_create', 'household_delete', 'household_save', 'my_homes', 'home_switch',
    'link_current_user', 'chat_send', 'skill_save', 'member_invite_accept', 'member_invite_create', 'push_subscribe', 'job_runs_list')),
  'members keep every one they had');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.timers_close_forgotten()', 'execute') and has_function_privilege('service_role', 'public.timers_close_forgotten()', 'execute'),
  'and the server''s own stay the server''s');
select count(*) as audit_7097b from public.audit_log \gset
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
select pg_temp.assert((public.me())->>'error' = 'not_signed_in', 'signed out, me() still says to sign in');
select pg_temp.assert((public.member_invite_peek(:'bait_token'))->>'ok' = 'true', 'and an invite link still shows where it leads');
select pg_temp.assert(pg_temp.fails($q$select public.chat_send('hello from the internet', null)$q$) and pg_temp.fails($q$select public.household_create('x', 'Asia/Dubai', 'x')$q$)
  and pg_temp.fails($q$select public.link_current_user()$q$) and pg_temp.fails($q$select public.member_save(null, 'x', null, 'admin')$q$), 'but anything else is refused before it starts');
reset role;
select pg_temp.assert((select count(*) from public.audit_log) = :audit_7097b, 'and leaves no audit row');
-- Even a definer function anon is handed by mistake leaves no row: audit_write writes nothing for nobody (probe p8b).
begin;
grant execute on function public.chat_send(text, text) to anon;
grant execute on function public.skill_save(text, text, text, text[], text, text, boolean, integer, integer, integer, boolean) to anon;
set role anon;
select pg_temp.assert((public.chat_send('hello from the internet', null))->>'error' = 'not_allowed'
  and (public.skill_save('x', 'x', 'x', array['x'], 'x', null, true, 1, null, null, true))->>'error' = 'not_allowed', 'given chat_send and skill_save, anon is refused by them');
reset role;
select pg_temp.assert((select count(*) from public.audit_log) = :audit_7097b, 'and still no audit row is written');
rollback;
select pg_temp.act_as(:lilly);
set role authenticated;
select pg_temp.assert((public.skill_save('x', 'x', 'x', array['x'], 'x', null, true, 1, null, null, true))->>'ok' = 'false', 'a signed-in refusal');
reset role;
select pg_temp.assert((select count(*) from public.audit_log) = :audit_7097b + 1, 'is still logged');

-- An account in no home is nobody too (probe a6). Its refused calls were logged with no member, so the
-- row took the column's default home: the only home, while there is one. 936 calls left 250 rows there.
\set nobody '''00000000-0000-4000-8000-0000000e7006'''
select pg_temp.assert(not exists (select 1 from public.members where user_id = :nobody), 'the stranger who signed up with a listed address is still in no home');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'s_home' and actor_user_id = :s_two and target_id = :'bait' and allowed and detail->>'invite_accepted' = 'true') = 1,
  'member_invite_accept left its row in the home that sent the link');
select count(*) as audit_7097c from public.audit_log \gset
select set_config('request.jwt.claims', jsonb_build_object('sub', :nobody, 'role', 'authenticated')::text, false);
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.chat_send('hello from nobody', null))->>'error' = 'not_allowed' and (public.member_save(null, 'x', null, 'admin'))->>'error' = 'not_allowed'
  and (public.skill_save('x', 'x', 'x', array['x'], 'x', null, true, 1, null, null, true))->>'error' = 'not_allowed'
  and (public.household_delete(:'our_home', 'Our home'))->>'error' = 'not_allowed', 'an account in no home is refused by chat_send, member_save, skill_save and household_delete');
reset role;
select pg_temp.assert((select count(*) from public.audit_log) = :audit_7097c, 'and leaves no audit row: not in any home''s log, not outside them');
-- A deployment with one home, as the live one is today. Everything here is rolled back.
begin;
delete from public.household where id <> :'our_home';
select pg_temp.assert((select count(*) from public.household) = 1 and private.only_household_id() = :'our_home', 'with Our home the only home');
select count(*) as audit_one from public.audit_log where household_id = :'our_home' \gset
select count(*) as audit_all from public.audit_log \gset
select set_config('request.jwt.claims', jsonb_build_object('sub', :nobody, 'role', 'authenticated')::text, true);
select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.chat_send('hello from nobody', null))->>'error' = 'not_allowed' and (public.member_save(null, 'x', null, 'admin'))->>'error' = 'not_allowed'
  and (public.skill_save('x', 'x', 'x', array['x'], 'x', null, true, 1, null, null, true))->>'error' = 'not_allowed'
  and (public.household_delete(:'our_home', 'Our home'))->>'error' = 'not_allowed', 'the account in no home is refused the same');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'our_home') = :audit_one and (select count(*) from public.audit_log) = :audit_all,
  'and Our home''s log does not grow by a row');
-- It starts a home and deletes it. household_delete writes its own row once the home is gone; that row
-- named no home and took the default too: the name the stranger chose, in Our home's log.
set local role authenticated;
select (public.household_create('Read me, Mido', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Nobody'))->>'household_id' as gone_home \gset
select set_config('fam.m.member', '', true);
select pg_temp.assert((public.household_delete(:'gone_home', 'Read me, Mido'))->>'ok' = 'true', 'it starts a home of its own and deletes it, leaving Our home the only home again');
reset role;
select pg_temp.assert((select count(*) from public.household) = 1 and (select count(*) from public.audit_log where household_id = :'our_home') = :audit_one, 'Our home''s log still has not grown');
select pg_temp.assert((select count(*) from public.audit_log where household_id is null and actor_user_id = :nobody and module_id = 'members' and action = 'delete' and allowed
  and target_id = :'gone_home' and detail->>'name' = 'Read me, Mido') = 1, 'household_delete still leaves its row: on record, in no home''s log');
-- A member of the home is not nobody: Lilly's refusal is logged in it, as before.
select set_config('request.jwt.claims', jsonb_build_object('sub', (select user_id from public.members where id = :lilly), 'role', 'authenticated')::text, true);
select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.skill_save('x', 'x', 'x', array['x'], 'x', null, true, 1, null, null, true))->>'ok' = 'false', 'a member''s refusal there');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'our_home') = :audit_one + 1
  and (select count(*) from public.audit_log where household_id = :'our_home' and actor_member = :lilly and not allowed) >= 1, 'is still logged in her home, under her name');
rollback;
select pg_temp.assert((select count(*) from public.household) > 1 and (select count(*) from public.audit_log) = :audit_7097c, 'and the other homes and the log are back as they were');

-- ---------------------------------------------------------------------------
-- One feed (migration 7110): a feed logged within 30 minutes of another is the same feed
-- ---------------------------------------------------------------------------
select pg_temp.assert(not has_function_privilege('anon', 'private.feed_end(jsonb, timestamptz, timestamptz)', 'execute') and not has_function_privilege('anon', 'private.same_feed_min()', 'execute')
  and has_function_privilege('authenticated', 'private.feed_end(jsonb, timestamptz, timestamptz)', 'execute') and has_function_privilege('app_rls', 'private.same_feed_min()', 'execute'),
  'anon cannot call the rule''s two functions; members and app_rls can');
select pg_temp.assert(private.same_feed_min() = 30
  and private.feed_end('{}', timestamptz '2026-10-10 08:00+00', null) = timestamptz '2026-10-10 08:00+00'
  and private.feed_end('{}', timestamptz '2026-10-10 08:00+00', timestamptz '2026-10-10 08:15+00') = timestamptz '2026-10-10 08:15+00'
  and private.feed_end('{"auto_end": true}', timestamptz '2026-10-10 08:00+00', timestamptz '2026-10-10 09:00+00') = timestamptz '2026-10-10 08:00+00',
  'a feed ends when its timer was stopped; with no end, or one the limit guessed, at its start');
begin;
-- Every other feed is put aside, so the numbers below are these entries' alone.
update public.care_entries set deleted_at = now() where subject_id = :lana and type_id = 'lana.feed' and deleted_at is null;
select ((now() at time zone :'home_tz')::date - 60) as feed_day \gset
select (select household_id from public.care_subjects where id = :lana) as feed_home \gset
insert into public.care_entries (subject_id, module_id, type_id, occurred_at, ended_at, payload, household_id, logged_by, attributed_to, note) values
  -- the left side, the right side five minutes after it ended, a top-up fifteen minutes after that: one feed, a breastfeed
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '08:00') at time zone :'home_tz', (:'feed_day'::date + time '08:15') at time zone :'home_tz', '{"method":"Breast","side":"Left"}', :'feed_home', :dana, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '08:20') at time zone :'home_tz', (:'feed_day'::date + time '08:35') at time zone :'home_tz', '{"method":"Breast","side":"Right"}', :'feed_home', :dana, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '08:50') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":60}', :'feed_home', :mido, null, 'one feed test'),
  -- two bottles exactly 30 minutes apart are one feed; a third, 31 minutes after the second, is another
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '12:00') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":120}', :'feed_home', :mido, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '12:30') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":30}', :'feed_home', :mido, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '13:01') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":90}', :'feed_home', :mido, null, 'one feed test'),
  -- a timer the limit stopped ended nobody knows when: a bottle 45 minutes after it began is another feed
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '15:00') at time zone :'home_tz', (:'feed_day'::date + time '16:00') at time zone :'home_tz', '{"method":"Breast","side":"Left","auto_end":true}', :'feed_home', :dana, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '15:45') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":100}', :'feed_home', :mido, null, 'one feed test'),
  -- over midnight: the feed belongs to the day it began
  (:lana, 'lana', 'lana.feed', (:'feed_day'::date + time '23:50') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":100}', :'feed_home', :mido, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', ((:'feed_day'::date + 1) + time '00:10') at time zone :'home_tz', null, '{"method":"Bottle","amount_ml":50}', :'feed_home', :mido, null, 'one feed test'),
  -- today: 50 minutes ago, then 10 minutes ago with one more a minute ago
  (:lana, 'lana', 'lana.feed', now() - interval '50 minutes', null, '{"method":"Bottle","amount_ml":100}', :'feed_home', :mido, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', now() - interval '10 minutes', null, '{"method":"Bottle","amount_ml":100}', :'feed_home', :mido, null, 'one feed test'),
  (:lana, 'lana', 'lana.feed', now() - interval '1 minute', null, '{"method":"Bottle","amount_ml":20}', :'feed_home', :mido, null, 'one feed test');
select pg_temp.act_as(:dana);
set local role authenticated;
create temp table one_feed_days as select public.care_daily_stats(:lana, :'feed_day', :'feed_day'::date + 1) as r;
create temp table one_feed_home as select public.home_summary(:lana) as r;
create temp table one_feed_dana as select public.effort_totals(:lana) as r;
reset role;
select pg_temp.act_as(:mido);
-- within one transaction the member is remembered: forget her before asking as him
select set_config('fam.m.member', '', true);
set local role authenticated;
create temp table one_feed_mido as select public.effort_totals(:lana) as r;
reset role;
select pg_temp.assert((select r->>'ok' = 'true' and r->'days'->0->>'breast_count' = '2' and r->'days'->0->>'bottle_count' = '4' from one_feed_days),
  'ten entries that day are six feeds: two that began at the breast and four that began with a bottle');
select pg_temp.assert((select r->'days'->0->>'bottle_ml' = '500' and r->'days'->0->>'breast_min' = '90' and r->'days'->0->>'breast_entries' = '3' and r->'days'->0->>'left_count' = '2' and r->'days'->0->>'right_count' = '1' from one_feed_days),
  'what went in is every entry''s: the millilitres, the minutes at the breast and the sides are summed as before');
select pg_temp.assert((select r->'days'->0->>'night_feeds' = '1' and r->'days'->1->>'breast_count' = '0' and r->'days'->1->>'bottle_count' = '0' and r->'days'->1->>'bottle_ml' = '50' from one_feed_days),
  'the bottle at 23:50 and the one at 00:10 are one night feed, of the day it began; the next day has its millilitres and no feed of its own');
select pg_temp.assert((select coalesce((r->'today_counts'->>'lana.feed')::int, 0) from one_feed_home)
  = (select count(*) from (values (now() - interval '50 minutes'), (now() - interval '10 minutes')) v(at) where (v.at at time zone :'home_tz')::date = (now() at time zone :'home_tz')::date),
  'Home counts today''s three entries as two feeds (the one a minute ago is the one before it), and a feed begun before midnight is not counted again after it');
select pg_temp.assert((select jsonb_array_length(r->'today_entries') from one_feed_home) >= (select count(*) from public.care_entries where note = 'one feed test' and (occurred_at at time zone :'home_tz')::date = (now() at time zone :'home_tz')::date),
  'every entry is still in today''s list');
select pg_temp.assert((select (r->'all'->>'feeds')::int = 8 from one_feed_dana) and (select (r->'all'->>'feeds')::int = 8 from one_feed_mido),
  'the home''s total is eight feeds: six that day and two today');
select pg_temp.assert((select (r->'mine'->>'feeds')::int = 2 and (r->'mine'->>'breast_min')::int = 90 from one_feed_dana),
  'hers are two: the left side and then the right are one feed she gave; her minutes are all there');
select pg_temp.assert((select (r->'mine'->>'feeds')::int = 7 from one_feed_mido),
  'his are seven: the top-up after her breastfeed is a feed he gave, and his two bottles half an hour apart are one');
rollback;
select pg_temp.assert(not exists (select 1 from public.care_entries where note = 'one feed test'), 'none of that stayed');

-- ============================================================================
-- Migration 7099: more than one child in a home. A home of its own (the Twins), made the way
-- sign-up makes one, with a parent, a second parent, a family carer, a home carer and a sitter;
-- another family's home beside it; an account in no home. Every call is made as the signed-in
-- role; every look at a table comes after "reset role".
-- ============================================================================
select set_config('request.headers', '', false);
-- The day's home starts so far are aged, as the 7097 section does: this section starts three.
update private.home_starts set made_at = made_at - interval '25 hours';
\set k_pat  '''00000000-0000-4000-8000-000000798001'''
\set k_dad  '''00000000-0000-4000-8000-000000798002'''
\set k_gran '''00000000-0000-4000-8000-000000798003'''
\set k_hala '''00000000-0000-4000-8000-000000798004'''
\set k_sita '''00000000-0000-4000-8000-000000798005'''
\set k_omar '''00000000-0000-4000-8000-000000798006'''
\set k_none '''00000000-0000-4000-8000-000000798007'''
insert into auth.users (id, email) values
  (:k_pat, 'pat@kids.test'), (:k_dad, 'dad@kids.test'), (:k_gran, 'gran@kids.test'), (:k_hala, 'hala@kids.test'),
  (:k_sita, 'sita@kids.test'), (:k_omar, 'omar@kids.test'), (:k_none, 'none@kids.test') on conflict do nothing;
-- A request from this account's phone: its token, and nothing kept from the one before.
create or replace function pg_temp.as_account(p_account uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_account, 'role', 'authenticated')::text, false);
  perform set_config('fam.m.member', '', false);
end $$;
-- True when the statement is refused (42501) or changes no row (row security hid them all).
create or replace function pg_temp.no_row(p_sql text) returns boolean language plpgsql as $$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n = 0;
exception when insufficient_privilege then
  return true;
end $$;
-- The error a statement raises, as "code: message"; null when it passes.
create or replace function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ': ' || sqlerrm;
end $$;

select pg_temp.as_account(:k_pat);
set role authenticated;
create temp table k_made as select public.household_create('The Twins', 'Asia/Dubai', 'Maya', current_date - 150, 'Girl', 'Pat') as r;
reset role;
select r->>'household_id' as k_home, r->>'subject_id' as k_maya, r->>'member_id' as k_pat_m from k_made \gset
select pg_temp.assert(:'k_home' <> '' and :'k_maya' <> '', 'a parent starts a home with one child, Maya');
select pg_temp.as_account(:k_pat);
set role authenticated;
select (public.member_save(null, 'Dad', null, 'admin'))->>'id' as k_dad_m \gset
select (public.member_save(null, 'Gran', null, 'family_carer'))->>'id' as k_gran_m \gset
select (public.member_save(null, 'Hala', null, 'home_carer'))->>'id' as k_hala_m \gset
select (public.member_save(null, 'Sita', null, 'sitter'))->>'id' as k_sita_m \gset
-- What is true of the home, and what is true of Maya alone, on her card.
select pg_temp.assert((public.subject_profile_save(:'k_maya', (select profile from public.care_subjects where id = :'k_maya')
    || '{"emergency_mama_phone": "+971500000001", "emergency_papa_phone": "+971500000002", "emergency_hospital": "City Hospital", "emergency_hospital_map": "https://maps.example/h",
         "doctor_name": "Dr Salem", "doctor_phone": "+97140000000", "blood_group": "O+", "allergies": "Eggs", "hospital_number": "H-9", "insurance": "Card 1", "emergency_notes": "Asthma"}'::jsonb,
    null, null))->>'ok' = 'true', 'the parent fills in her card');
reset role;
update public.members set user_id = :k_dad where id = :'k_dad_m';
update public.members set user_id = :k_gran where id = :'k_gran_m';
update public.members set user_id = :k_hala where id = :'k_hala_m';
update public.members set user_id = :k_sita where id = :'k_sita_m';
select pg_temp.as_account(:k_omar);
set role authenticated;
create temp table k_omar_made as select public.household_create('Omar''s home', 'Asia/Dubai', 'Zed', current_date - 90, 'Boy', 'Omar') as r;
reset role;
select r->>'household_id' as k_omar_home, r->>'subject_id' as k_zed from k_omar_made \gset
select count(*) as k_starts from private.home_starts \gset
select count(*) as k_makers from private.home_makers \gset

-- The six functions: definers of app_rls, no word of the auth schema, closed to the signed out.
select pg_temp.assert((select count(*) = 6 and bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc !~ 'auth\.'
    and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute'))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('subject_add', 'subject_archive', 'subject_restore', 'subjects_archived', 'children_now', 'care_entry_move')),
  'the six functions of 7099 belong to app_rls, name no auth table, and are the signed-in role''s only: not anon''s, not public''s');
select pg_temp.assert((select bool_and(p.provolatile = 's') from pg_proc p where p.oid in ('public.children_now()'::regprocedure, 'public.subjects_archived()'::regprocedure)),
  'the two that only read are marked so: they cannot write a row');
select pg_temp.assert((select bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc !~ 'auth\.' and p.prosrc ~ 'order by s?\.?sort, s?\.?created_at, s?\.?id')
  from pg_proc p where p.oid in ('private.default_subject(text)'::regprocedure, 'private.subject_names()'::regprocedure)),
  'default_subject and subject_names are still definers of app_rls, and both go by sort, the day the row was made, the id');
select pg_temp.assert((select bool_and(not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute') and not p.prosecdef)
  from pg_proc p where p.oid in ('private.keep_child()'::regprocedure, 'private.care_subjects_guard()'::regprocedure, 'private.child_timer_open(uuid, text)'::regprocedure)),
  'the two trigger functions and the timer helper run as the caller and are not anon''s to call');
select pg_temp.assert((select indisunique and indpred is not null from pg_index where indexrelid = 'public.care_subjects_name_one'::regclass),
  'the one-name index is there: unique, over active children');
-- Every table with a subject_id: the signed-in role cannot update it, or the keep-child trigger is on it.
select pg_temp.assert((select count(*) > 0 and bool_and(not has_table_privilege('authenticated', c.oid, 'update')
      or exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'keep_child' and not t.tgisinternal and t.tgenabled <> 'D'))
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'subject_id' and not a.attisdropped
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')),
  'every table with a subject_id is closed to updates by the signed-in role, or guarded by keep_child');
select pg_temp.assert((select count(*) from pg_trigger t where t.tgname = 'keep_child' and not t.tgisinternal
    and t.tgrelid in ('public.care_entries'::regclass, 'public.vaccinations'::regclass, 'public.medicines'::regclass, 'public.care_custody'::regclass)) = 4,
  'and it is on the log, the vaccine book, the medicines and who-has-the-child whatever the grants say');
select pg_temp.assert((select p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc !~ 'auth\.'
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute')
    from pg_proc p where p.oid = 'private.child_active()'::regprocedure)
  and exists (select 1 from pg_trigger t where t.tgrelid = 'public.care_entries'::regclass and t.tgname = 'child_active' and not t.tgisinternal and t.tgenabled <> 'D'),
  'child_active, which keeps entries off a put-away child, is a definer of app_rls on the log, not anon''s or public''s to call');
select pg_temp.assert(not has_function_privilege('public', 'private.subject_names()', 'execute') and not has_function_privilege('anon', 'private.subject_names()', 'execute')
  and has_function_privilege('authenticated', 'private.subject_names()', 'execute'),
  'subject_names is the signed-in role''s, for me(), which runs as the caller; public lost it');

-- Adding a child: refused for everyone but a parent, and for a parent who sends something wrong.
select pg_temp.as_account(:k_gran);
set role authenticated;
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' ~ 'Ask (Pat or Dad|Dad or Pat)', 'a family carer cannot add a child, and is told who to ask')
  from (select public.subject_add('Adam', current_date - 150, 'Boy') as r) x;
reset role;
select pg_temp.as_account(:k_hala);
set role authenticated;
select pg_temp.assert((public.subject_add('Adam', current_date - 150, 'Boy'))->>'error' = 'not_allowed', 'nor a home carer');
reset role;
select pg_temp.as_account(:k_sita);
set role authenticated;
select pg_temp.assert((public.subject_add('Adam', current_date - 150, 'Boy'))->>'error' = 'not_allowed', 'nor a sitter');
reset role;
-- A member who may only view the log: the sitter, with "add" taken away for the moment.
update public.permissions set allowed = false where role_id = 'sitter' and module_id = 'lana' and action = 'add';
set role authenticated;
select pg_temp.assert((public.subject_add('Adam', current_date - 150, 'Boy'))->>'error' = 'not_allowed', 'nor a member who may only view');
reset role;
update public.permissions set allowed = true where role_id = 'sitter' and module_id = 'lana' and action = 'add';
select pg_temp.as_account(:k_none);
set role authenticated;
select pg_temp.assert((public.subject_add('Adam', current_date - 150, 'Boy'))->>'error' = 'not_allowed', 'nor an account in no home');
reset role;
-- Another family's parent: in his own home he is a parent, in this one he is nobody.
select pg_temp.as_account(:k_omar);
select set_config('request.headers', jsonb_build_object('x-home', :'k_home')::text, false);
set role authenticated;
select pg_temp.assert((public.subject_add('Adam', current_date - 150, 'Boy'))->>'error' = 'not_allowed', 'nor the parent of another home, naming this one');
reset role;
select set_config('request.headers', '', false);
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select set_config('fam.m.member', '', false);
set role anon;
select pg_temp.assert(pg_temp.fails($q$select public.subject_add('Adam', current_date - 150, 'Boy')$q$) and pg_temp.fails($q$select public.children_now()$q$)
  and pg_temp.fails($q$select public.subjects_archived()$q$) and pg_temp.fails(format('select public.subject_archive(%L, %L)', :'k_maya', 'Maya'))
  and pg_temp.fails(format('select public.subject_restore(%L)', :'k_maya')) and pg_temp.fails(format('select public.care_entry_move(%L, %L)', gen_random_uuid(), :'k_maya')),
  'signed out, none of the six can be called at all');
reset role;
-- Viewing as a parent is read only.
select pg_temp.preview_as(:'k_pat_m', :'k_dad_m');
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert(private.is_admin() and r->>'error' = 'not_allowed' and r->>'message' ~ 'Read only', 'viewing the app as the other parent, a child is not added')
  from (select public.subject_add('Adam', current_date - 150, 'Boy') as r) x;
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.subject_add('  ', current_date - 150, 'Boy'))->>'error' = 'bad_input', 'the parent is refused with no name');
select pg_temp.assert((public.subject_add(repeat('a', 81), current_date - 150, 'Boy'))->>'error' = 'bad_input', 'with a name of 81 letters');
select pg_temp.assert((public.subject_add('Adam', null, 'Boy'))->>'error' = 'bad_input', 'with no birth date');
select pg_temp.assert((public.subject_add('Adam', 'infinity', 'Boy'))->>'error' = 'bad_input' and (public.subject_add('Adam', '-infinity', 'Boy'))->>'error' = 'bad_input', 'with a date no calendar holds');
select pg_temp.assert((public.subject_add('Adam', current_date + 2, 'Boy'))->>'error' = 'bad_input', 'with a birth date in the future');
select pg_temp.assert((public.subject_add('Adam', current_date - 150, 'Other'))->>'error' = 'bad_input', 'with a sex that is neither');
select pg_temp.assert(r->>'error' = 'same_name' and r->>'message' ~ 'already a child called', 'and with the first child''s name in other letters: said in plain words')
  from (select public.subject_add(' MAYA ', current_date - 150, 'Girl') as r) x;
reset role;
select pg_temp.assert((select count(*) from public.care_subjects where household_id = :'k_home') = 1 and (select count(*) from public.care_subjects where household_id = :'k_omar_home') = 1
  and not exists (select 1 from public.audit_log where household_id = :'k_home' and target_table = 'care_subjects' and allowed and detail ? 'child_add'),
  'after every one of those refusals nothing was written: each home still has its one child');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'k_home' and target_table = 'care_subjects' and not allowed and detail ? 'child_add'
    and actor_member in (:'k_gran_m', :'k_hala_m', :'k_sita_m')) = 4
  and not exists (select 1 from public.audit_log where actor_user_id in (:k_none, :k_omar) and detail ? 'child_add'),
  'the members'' four tries are in the home''s log; the stranger''s and the other parent''s left no row anywhere');

-- The parent adds the twin.
select pg_temp.as_account(:k_pat);
set role authenticated;
create temp table k_add as select public.subject_add(' Adam ', current_date - 150, 'Boy') as r;
reset role;
select r->>'id' as k_adam from k_add \gset
select pg_temp.assert((select r->>'ok' = 'true' from k_add)
  and (select household_id = :'k_home' and name = 'Adam' and birth_date = current_date - 150 and is_active and kind = 'child' and module_id = 'lana'
         and sort = 20 and sort > (select sort from public.care_subjects where id = :'k_maya')
       from public.care_subjects where id = :'k_adam'),
  'a parent adds a second child: he lands in his own home, after the first');
select pg_temp.assert((select profile->>'sex' = 'Boy' and profile->'names' = '{}'::jsonb
    and profile->>'emergency_ambulance' = (select profile->>'emergency_ambulance' from public.care_subjects where id = :'k_maya') and profile->>'emergency_ambulance' <> ''
    and profile->>'emergency_mama_phone' = '+971500000001' and profile->>'emergency_papa_phone' = '+971500000002' and profile->>'emergency_hospital' = 'City Hospital'
    and profile->>'emergency_hospital_map' = 'https://maps.example/h' and profile->>'doctor_name' = 'Dr Salem' and profile->>'doctor_phone' = '+97140000000'
    and not (profile ?| array['blood_group', 'allergies', 'hospital_number', 'insurance', 'emergency_notes'])
  from public.care_subjects where id = :'k_adam'),
  'his card starts with what is true of the home (the emergency number, the parents'' phones, the hospital, the doctor) and none of what is Maya''s own');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'k_home' and actor_member = :'k_pat_m' and target_table = 'care_subjects' and target_id = :'k_adam'
    and allowed and detail->>'child_add' = 'true' and detail->>'name' = 'Adam') = 1, 'with one row in the audit log');
select pg_temp.assert((select count(*) from private.home_starts) = :k_starts and (select count(*) from private.home_makers) = :k_makers,
  'adding a child is not starting a home: the two counts 7097 keeps did not move');
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert(jsonb_array_length(m->'subjects') = 2 and m->'subjects'->0->>'id' = :'k_maya' and m->'subjects'->1->>'id' = :'k_adam' and m->'subjects'->1->>'sex' = 'Boy',
  'me() names two children, the first one first') from (select public.me() as m) x;
select pg_temp.assert((public.home_summary())->'subject'->>'id' = :'k_maya' and (public.home_summary(:'k_adam'))->'subject'->>'id' = :'k_adam',
  'home_summary with no id still answers for the first child, and for the twin by his id');
reset role;

-- Each twin has its own due list.
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.care_entry_log(:'k_maya', 'lana.feed', now() - interval '5 hours', null, '{"method":"Bottle","amount_ml":120}'::jsonb))->>'ok' = 'true'
  and (public.care_entry_log(:'k_adam', 'lana.feed', now() - interval '4 hours', null, '{"method":"Bottle","amount_ml":110}'::jsonb))->>'ok' = 'true', 'a bottle is logged for each');
create temp table k_due as select x from jsonb_array_elements((public.care_due_list(60))->'items') x;
reset role;
select pg_temp.assert((select count(*) from k_due where x->>'kind' = 'interval' and x->>'type_id' = 'lana.feed' and x->>'subject_id' = :'k_maya' and x->>'subject' = 'Maya') = 1
  and (select count(*) from k_due where x->>'kind' = 'interval' and x->>'type_id' = 'lana.feed' and x->>'subject_id' = :'k_adam' and x->>'subject' = 'Adam') = 1
  and (select x->>'last_at' from k_due where x->>'kind' = 'interval' and x->>'type_id' = 'lana.feed' and x->>'subject_id' = :'k_maya')
      <> (select x->>'last_at' from k_due where x->>'kind' = 'interval' and x->>'type_id' = 'lana.feed' and x->>'subject_id' = :'k_adam'),
  'care_due_list gives each twin its own next feed, from its own last one');
select pg_temp.assert((select count(*) from k_due where x->>'kind' = 'vaccine' and x->>'subject_id' = :'k_maya') > 0
  and (select array_agg(x->>'visit' order by x->>'visit') from k_due where x->>'kind' = 'vaccine' and x->>'subject_id' = :'k_maya')
    = (select array_agg(x->>'visit' order by x->>'visit') from k_due where x->>'kind' = 'vaccine' and x->>'subject_id' = :'k_adam'),
  'and the same vaccine visits are due for both, one item each');

-- Every child at a glance.
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.custody_set(:'k_maya', :'k_pat_m'))->>'ok' = 'true' and (public.custody_set(:'k_adam', :'k_gran_m'))->>'ok' = 'true', 'Pat has Maya, Gran has Adam');
select (public.care_entry_log(:'k_adam', 'lana.sleep', now() - interval '20 minutes', null, '{}'::jsonb))->>'id' as k_adam_sleep \gset
reset role;
select count(*) as k_audit_now from public.audit_log \gset
select count(*) filter (where ended_at is null) as k_open_now, max(updated_at) as k_touched_now from public.care_entries where household_id = :'k_home' \gset
select pg_temp.as_account(:k_gran);
set role authenticated;
create temp table k_now as select public.children_now() as r;
reset role;
select pg_temp.assert((select r->>'ok' = 'true' and jsonb_array_length(r->'children') = 2
    and r->'children'->0->>'id' = :'k_maya' and r->'children'->0->>'name' = 'Maya' and r->'children'->1->>'id' = :'k_adam' and r->'children'->1->>'name' = 'Adam' from k_now),
  'children_now gives the family carer one row per child, the first one first');
select pg_temp.assert((select (r->'children'->0->>'last_feed_at')::timestamptz < (r->'children'->1->>'last_feed_at')::timestamptz
    and r->'children'->0->>'asleep_since' is null and (r->'children'->1->>'asleep_since')::timestamptz < now()
    and r->'children'->0->'custody'->>'name' = 'Pat' and r->'children'->1->'custody'->>'name' = 'Gran' and r->'children'->1->'custody'->>'member_id' = :'k_gran_m' from k_now),
  'each with its own last feed, whether it is asleep, and who has it');
select pg_temp.assert((select count(*) from public.audit_log) = :k_audit_now
  and (select count(*) filter (where ended_at is null) = :k_open_now and max(updated_at) = :'k_touched_now' from public.care_entries where household_id = :'k_home'),
  'and it wrote nothing: no audit row, no timer closed, no entry touched');
select pg_temp.as_account(:k_hala);
set role authenticated;
reset role;
-- The home carer as the seed makes her (no view of the child's log; earlier checks gave her one),
-- then with view: what she may see decides, not her role.
select allowed as k_hala_view from public.permissions where role_id = 'home_carer' and module_id = 'lana' and action = 'view' \gset
update public.permissions set allowed = false where role_id = 'home_carer' and module_id = 'lana' and action = 'view';
set role authenticated;
select pg_temp.assert((public.children_now())->>'error' = 'not_allowed', 'a home carer who may not see the log is refused');
reset role;
update public.permissions set allowed = true where role_id = 'home_carer' and module_id = 'lana' and action = 'view';
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.children_now())->'children') = 2, 'and one who may see it sees both children');
reset role;
update public.permissions set allowed = :'k_hala_view' where role_id = 'home_carer' and module_id = 'lana' and action = 'view';
select pg_temp.as_account(:k_none);
set role authenticated;
select pg_temp.assert((public.children_now())->>'error' = 'not_allowed' and (public.subjects_archived())->>'error' = 'not_allowed', 'and an account in no home');
reset role;
select pg_temp.as_account(:k_omar);
set role authenticated;
select pg_temp.assert(jsonb_array_length(r->'children') = 1 and r->'children'->0->>'name' = 'Zed', 'the other family''s parent gets his own child and no other') from (select public.children_now() as r) x;
-- As the check near the top of this file does for a new family: no read-only function shows him this home.
do $$
declare f record; v text;
begin
  for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.pronargs = 0 and p.provolatile in ('s', 'i') and p.prorettype in ('jsonb'::regtype, 'json'::regtype)
              and has_function_privilege('authenticated', p.oid, 'execute') loop
    begin
      execute format('select public.%I()::text', f.proname) into v;
    exception when others then v := null;
    end;
    if v ~ '\m(Maya|Adam|Pat|Dad|Gran|Hala|Sita|The Twins)\M' then
      raise exception 'ASSERT FAILED: %() shows the other family the Twins'' home: %', f.proname, left(v, 200);
    end if;
  end loop;
  raise notice 'ok  - every read-only function, children_now and subjects_archived among them: no name from the Twins'' home';
end $$;
reset role;

-- Logged for the wrong twin. Gran has Adam; she taps Maya by mistake. The entry is credited to
-- Pat, who has Maya; moved, it is Adam's and Gran's.
select pg_temp.as_account(:k_gran);
set role authenticated;
select ((public.effort_totals(:'k_adam'))->'mine'->>'feeds')::int as k_gran_feeds from (select 1) x \gset
select (public.care_entry_log(:'k_maya', 'lana.feed', now() - interval '2 minutes', null, '{"method":"Bottle","amount_ml":90}'::jsonb))->>'id' as k_wrong \gset
select pg_temp.assert((public.home_summary(:'k_maya'))->'last'->'lana.feed'->>'by' = 'Pat', 'a feed Gran logs for Maya is shown under Pat, who has Maya');
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select ((public.effort_totals(:'k_maya'))->'mine'->>'feeds')::int as k_pat_feeds from (select 1) x \gset
reset role;
select pg_temp.assert((select attributed_to = :'k_pat_m' and logged_by = :'k_gran_m' from public.care_entries where id = :'k_wrong'), 'the row says so too');
-- First, everyone who may not.
select pg_temp.as_account(:k_hala);
set role authenticated;
select pg_temp.assert((public.care_entry_move(:'k_wrong', :'k_adam'))->>'error' = 'not_allowed', 'a home carer cannot move it');
reset role;
select pg_temp.as_account(:k_sita);
set role authenticated;
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' ~ '10 minutes' and r->>'message' ~ 'Ask ', 'a sitter cannot move an entry someone else logged, and is told the rule')
  from (select public.care_entry_move(:'k_wrong', :'k_adam') as r) x;
reset role;
select pg_temp.as_account(:k_none);
set role authenticated;
select pg_temp.assert((public.care_entry_move(:'k_wrong', :'k_adam'))->>'error' = 'not_allowed', 'an account in no home cannot');
reset role;
select pg_temp.as_account(:k_omar);
set role authenticated;
select pg_temp.assert((public.care_entry_move(:'k_wrong', :'k_adam'))->>'error' = 'not_found' and (public.care_entry_move(:'k_wrong', :'k_zed'))->>'error' = 'not_found',
  'the other family''s parent finds no such entry, to their child or to his own');
select (public.care_entry_log(:'k_zed', 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":60}'::jsonb))->>'id' as k_zed_feed \gset
select pg_temp.assert(r->>'error' = 'not_found' and r->>'message' = 'No such child in this home.', 'and cannot move his own child''s entry to a child of this home')
  from (select public.care_entry_move(:'k_zed_feed', :'k_adam') as r) x;
reset role;
select pg_temp.preview_as(:'k_pat_m', :'k_dad_m');
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.care_entry_move(:'k_wrong', :'k_adam'))->>'message' ~ 'Read only', 'viewing as a parent, nothing is moved');
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.care_entry_move(:'k_wrong', :'k_zed'))->>'error' = 'not_found', 'a parent cannot move an entry to another home''s child');
select pg_temp.assert((public.care_entry_move(gen_random_uuid(), :'k_adam'))->>'error' = 'not_found', 'nor an entry that does not exist');
select pg_temp.assert(r->>'ok' = 'true' and r->>'unchanged' = 'true', 'a move to the child it is already with changes nothing') from (select public.care_entry_move(:'k_wrong', :'k_maya') as r) x;
reset role;
select pg_temp.assert((select subject_id = :'k_maya' and attributed_to = :'k_pat_m' from public.care_entries where id = :'k_wrong')
  and (select subject_id = :'k_zed' from public.care_entries where id = :'k_zed_feed')
  and not exists (select 1 from public.audit_log where target_id = :'k_wrong' and allowed and detail ? 'moved'),
  'after every one of those nothing was moved: both entries are where they were');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'k_home' and target_table = 'care_entries' and target_id = :'k_wrong' and not allowed
    and detail->>'move_to' = :'k_adam' and actor_member in (:'k_hala_m', :'k_sita_m')) = 2, 'and the two members'' tries are in the audit log');
-- Then Gran, who may edit the log, puts it right.
select pg_temp.as_account(:k_gran);
set role authenticated;
select pg_temp.assert(r->>'ok' = 'true' and r->>'from' = 'Maya' and r->>'to' = 'Adam', 'Gran moves the feed to Adam') from (select public.care_entry_move(:'k_wrong', :'k_adam') as r) x;
select pg_temp.assert((public.home_summary(:'k_adam'))->'last'->'lana.feed'->>'by' = 'Gran' and (public.home_summary(:'k_adam'))->'last'->'lana.feed'->>'id' = :'k_wrong'
  and (public.home_summary(:'k_maya'))->'last'->'lana.feed'->>'id' <> :'k_wrong', 'Adam''s log shows it now, under Gran, who has Adam; Maya''s does not');
select pg_temp.assert(((public.effort_totals(:'k_adam'))->'mine'->>'feeds')::int = :k_gran_feeds + 1, 'and it counts in Gran''s total for Adam');
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert(((public.effort_totals(:'k_maya'))->'mine'->>'feeds')::int = :k_pat_feeds - 1, 'and no longer in Pat''s for Maya');
reset role;
select pg_temp.assert((select subject_id = :'k_adam' and attributed_to = :'k_gran_m' and logged_by = :'k_gran_m' and deleted_at is null
    and payload = '{"method":"Bottle","amount_ml":90}'::jsonb from public.care_entries where id = :'k_wrong'),
  'the row moved, with the carer on record worked out again for Adam; nothing else about it changed');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'k_home' and actor_member = :'k_gran_m' and target_table = 'care_entries' and target_id = :'k_wrong' and allowed
    and detail->>'moved' = 'true' and detail->>'from' = 'Maya' and detail->>'to' = 'Adam' and detail->>'from_id' = :'k_maya' and detail->>'to_id' = :'k_adam') = 1,
  'with one row in the audit log that names both children');
-- The sitter may log but not edit. Her own entry is hers to move for 10 minutes; no other, and not later.
select pg_temp.as_account(:k_sita);
set role authenticated;
select (public.care_entry_log(:'k_maya', 'lana.diaper', now(), null, '{"kind":"Wet"}'::jsonb))->>'id' as k_sita_fresh \gset
select (public.care_entry_log(:'k_maya', 'lana.diaper', now() - interval '1 hour', null, '{"kind":"Dirty"}'::jsonb))->>'id' as k_sita_old \gset
select (public.care_entry_log(:'k_maya', 'lana.diaper', now(), null, '{"kind":"Wet"}'::jsonb))->>'id' as k_sita_view \gset
select pg_temp.assert((public.care_entry_update(:'k_sita_fresh', now(), null, '{"kind":"Wet"}'::jsonb, null))->>'error' = 'not_allowed', 'the sitter still cannot edit an entry, her own included');
select pg_temp.assert(r->>'ok' = 'true' and r->>'to' = 'Adam', 'but she moves the diaper she just logged for the wrong twin') from (select public.care_entry_move(:'k_sita_fresh', :'k_adam') as r) x;
reset role;
update public.care_entries set created_at = now() - interval '11 minutes' where id = :'k_sita_old';
select pg_temp.as_account(:k_sita);
set role authenticated;
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' ~ '10 minutes', 'one she logged 11 minutes ago is refused') from (select public.care_entry_move(:'k_sita_old', :'k_adam') as r) x;
reset role;
update public.permissions set allowed = false where role_id = 'sitter' and module_id = 'lana' and action = 'add';
set role authenticated;
select pg_temp.assert(r->>'error' = 'not_allowed' and r->>'message' = 'You are not allowed to change this entry.', 'and a member who may only view cannot move even a fresh one of her own')
  from (select public.care_entry_move(:'k_sita_view', :'k_adam') as r) x;
select pg_temp.assert(jsonb_array_length((public.children_now())->'children') = 2, 'though she still sees both children');
reset role;
update public.permissions set allowed = true where role_id = 'sitter' and module_id = 'lana' and action = 'add';
select pg_temp.assert((select subject_id = :'k_adam' and attributed_to = :'k_gran_m' and logged_by = :'k_sita_m' from public.care_entries where id = :'k_sita_fresh')
  and (select bool_and(subject_id = :'k_maya') from public.care_entries where id in (:'k_sita_old', :'k_sita_view')),
  'her fresh entry is Adam''s now (and Gran''s, who has him); the other two did not move');
-- A medicine dose is never moved: it is tied to that child's medicine.
select pg_temp.as_account(:k_pat);
set role authenticated;
select (public.medicine_save(null, :'k_maya', 'Vitamin D drops', 20, '1 drop'))->>'id' as k_med \gset
select (public.medicine_give(:'k_med'))->>'id' as k_dose \gset
select pg_temp.assert(r->>'error' = 'medicine_dose' and r->>'message' = 'A medicine dose cannot be moved. Delete it and give it again for Adam.', 'a parent cannot move a medicine dose, and is told what to do instead')
  from (select public.care_entry_move(:'k_dose', :'k_adam') as r) x;
-- A running timer lands only where none of its kind is running. Adam is asleep (above).
select (public.care_entry_log(:'k_maya', 'lana.sleep', now() - interval '10 minutes', null, '{}'::jsonb))->>'id' as k_maya_sleep \gset
select (public.care_entry_log(:'k_maya', 'lana.sleep', now() - interval '6 hours', now() - interval '5 hours', '{}'::jsonb))->>'id' as k_maya_nap \gset
select pg_temp.assert(r->>'error' = 'timer_running' and r->>'message' ~ '^Adam already has this timer running', 'a running sleep is not moved onto a child who has one running')
  from (select public.care_entry_move(:'k_maya_sleep', :'k_adam') as r) x;
select pg_temp.assert((public.care_entry_move(:'k_maya_nap', :'k_adam'))->>'ok' = 'true', 'a sleep that has ended is');
reset role;
select pg_temp.assert((select subject_id = :'k_maya' and payload->>'medicine_id' = :'k_med' from public.care_entries where id = :'k_dose')
  and (select subject_id = :'k_maya' and ended_at is null from public.care_entries where id = :'k_maya_sleep')
  and (select subject_id = :'k_adam' and ended_at is null from public.care_entries where id = :'k_adam_sleep')
  and (select subject_id = :'k_adam' from public.care_entries where id = :'k_maya_nap'),
  'the dose and the running sleep stayed with Maya, Adam''s own sleep runs on, and the nap moved');
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.care_entry_end(:'k_adam_sleep', now()))->>'ok' = 'true' and (public.care_entry_move(:'k_maya_sleep', :'k_adam'))->>'ok' = 'true',
  'once Adam''s sleep is ended, the running one moves to him');
select pg_temp.assert((public.care_entry_delete(:'k_sita_view'))->>'ok' = 'true' and (public.care_entry_move(:'k_sita_view', :'k_adam'))->>'error' = 'not_found', 'a deleted entry is not there to move');
reset role;
select pg_temp.assert((select subject_id = :'k_adam' and ended_at is null from public.care_entries where id = :'k_maya_sleep'), 'and it is still running, for Adam');

-- The table paths. An entry, a vaccine, a medicine, a hand-over stay with their child for everyone.
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.vaccine_record(:'k_maya', 'bcg_1', current_date - 150))->>'ok' = 'true', 'a vaccine is recorded for Maya');
select pg_temp.assert(pg_temp.refused(format('update public.care_entries set subject_id = %L where id = %L', :'k_adam', :'k_dose')), 'a parent''s table update of an entry''s child is refused');
select pg_temp.assert(pg_temp.no_row(format('update public.vaccinations set subject_id = %L where subject_id = %L', :'k_adam', :'k_maya'))
  and pg_temp.no_row(format('update public.medicines set subject_id = %L where id = %L', :'k_adam', :'k_med'))
  and pg_temp.no_row(format('update public.care_custody set subject_id = %L where subject_id = %L', :'k_adam', :'k_maya')), 'of a vaccine, a medicine and a hand-over too');
with u as (update public.care_entries set note = 'checked by hand' where id = :'k_dose' returning 1) select count(*) as k_note from u \gset
select pg_temp.assert(:k_note = 1, 'any other table update of an entry still passes for whoever may edit');
-- And the child's own row: not added, not removed, not reordered, not switched off, by a parent either.
select pg_temp.assert(pg_temp.refused(format('insert into public.care_subjects (household_id, module_id, kind, name, sort) values (%L, %L, %L, %L, 1)', :'k_home', 'lana', 'child', 'By hand')), 'a parent cannot add a child by table');
select pg_temp.assert(pg_temp.refused(format('delete from public.care_subjects where id = %L', :'k_adam')), 'nor delete one, and the whole log with it');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set is_active = false where id = %L', :'k_adam')), 'nor put one away by table');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set sort = 1 where id = %L', :'k_adam')), 'nor change the order, which would make the twin the first child');
select pg_temp.assert(pg_temp.refused(format('update public.care_subjects set created_at = now() - interval %L where id = %L', '1 year', :'k_adam'))
  and pg_temp.refused(format('update public.care_subjects set id = gen_random_uuid() where id = %L', :'k_adam'))
  and pg_temp.refused(format('update public.care_subjects set household_id = %L where id = %L', :'k_omar_home', :'k_adam'))
  and pg_temp.refused(format('update public.care_subjects set kind = %L where id = %L', 'pet', :'k_adam'))
  and pg_temp.refused(format('update public.care_subjects set module_id = %L where id = %L', 'members', :'k_adam')), 'nor the day the row was made, its id, its home, its kind or its module');
with u as (update public.care_subjects set profile = profile || '{"allergies": "None known"}' where id = :'k_adam' returning 1) select count(*) as k_card from u \gset
select pg_temp.assert(:k_card = 1, 'the card is still a parent''s to write');
reset role;
select pg_temp.as_account(:k_gran);
set role authenticated;
select pg_temp.assert(pg_temp.refused(format('update public.care_entries set subject_id = %L where id = %L', :'k_maya', :'k_wrong')), 'a carer''s table update of an entry''s child is refused: the move is the only way, and it leaves a row');
select pg_temp.assert(pg_temp.refused(format('insert into public.care_subjects (household_id, module_id, kind, name) values (%L, %L, %L, %L)', :'k_home', 'lana', 'child', 'By hand'))
  and pg_temp.refused(format('delete from public.care_subjects where id = %L', :'k_adam')) and pg_temp.refused(format('update public.care_subjects set sort = 1 where id = %L', :'k_adam')), 'and the child''s row is as closed to her as before');
reset role;
select pg_temp.assert((select count(*) = 2 and bool_and(is_active) from public.care_subjects where household_id = :'k_home')
  and (select sort = 20 and kind = 'child' and module_id = 'lana' and household_id = :'k_home' from public.care_subjects where id = :'k_adam')
  and (select subject_id = :'k_maya' and note = 'checked by hand' from public.care_entries where id = :'k_dose') and (select subject_id = :'k_adam' from public.care_entries where id = :'k_wrong')
  and (select subject_id = :'k_maya' from public.medicines where id = :'k_med') and (select count(*) from public.vaccinations where subject_id = :'k_maya') = 1
  and (select count(*) from public.vaccinations where subject_id = :'k_adam') = 0 and (select count(*) from public.care_custody where subject_id = :'k_maya') = 1,
  'after all of that the two children and every row are where they were');

-- Putting a child away, and bringing him back.
select sort as k_adam_sort, created_at as k_adam_made from public.care_subjects where id = :'k_adam' \gset
select count(*) as k_adam_entries from public.care_entries where subject_id = :'k_adam' \gset
select pg_temp.as_account(:k_gran);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'error' = 'not_allowed' and (public.subjects_archived())->>'error' = 'not_allowed', 'a family carer cannot put a child away, or list the put-away');
reset role;
select pg_temp.as_account(:k_sita);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'error' = 'not_allowed', 'nor a sitter');
reset role;
select pg_temp.as_account(:k_hala);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'error' = 'not_allowed', 'nor a home carer');
reset role;
select pg_temp.as_account(:k_none);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'error' = 'not_allowed' and (public.subject_restore(:'k_adam'))->>'error' = 'not_allowed', 'nor an account in no home');
reset role;
select pg_temp.as_account(:k_omar);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'error' = 'not_found', 'the other family''s parent finds no such child');
select pg_temp.assert((public.subject_archive(:'k_zed', 'Zed'))->>'error' = 'last_child', 'and cannot put away his only child');
reset role;
select pg_temp.preview_as(:'k_pat_m', :'k_dad_m');
select set_config('fam.m.member', '', false);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'message' ~ 'Read only', 'viewing as a parent, nobody is put away');
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_adam', 'Maya'))->>'error' = 'bad_name' and (public.subject_archive(:'k_adam', null))->>'error' = 'bad_name', 'a parent must type the child''s own name');
select pg_temp.assert(r->>'error' = 'timer_running' and r->>'message' = 'Adam has a timer running. End it first.', 'and end his running timer first')
  from (select public.subject_archive(:'k_adam', 'Adam') as r) x;
reset role;
select pg_temp.assert((select bool_and(is_active) and count(*) = 2 from public.care_subjects where household_id = :'k_home') and (select is_active from public.care_subjects where id = :'k_zed')
  and not exists (select 1 from public.audit_log where allowed and detail ? 'child_put_away'), 'after every one of those nobody was put away');
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.care_entry_end(:'k_maya_sleep', now()))->>'ok' = 'true', 'the timer is ended');
select pg_temp.assert(r->>'ok' = 'true' and r->>'name' = 'Adam', 'and the parent puts Adam away, typing his name') from (select public.subject_archive(:'k_adam', ' adam ') as r) x;
select pg_temp.assert(jsonb_array_length(m->'subjects') = 1 and m->'subjects'->0->>'id' = :'k_maya', 'me() names Maya alone') from (select public.me() as m) x;
select pg_temp.assert(jsonb_array_length((public.children_now())->'children') = 1, 'children_now has one row');
select pg_temp.assert((public.home_summary(:'k_adam'))->>'error' = 'not_found' and (public.home_summary())->'subject'->>'id' = :'k_maya', 'home_summary has nobody of that id, and answers for Maya');
select pg_temp.assert((public.care_entry_log(:'k_adam', 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":100}'::jsonb))->>'error' = 'not_found', 'an entry for a put-away child is refused');
select pg_temp.assert((public.care_entry_move(:'k_dose', :'k_adam'))->>'error' = 'not_found' and (public.care_entry_move(:'k_maya_nap', :'k_adam'))->>'error' = 'not_found', 'and nothing is moved to him');
select pg_temp.assert(pg_temp.err(format('insert into public.care_entries (subject_id, module_id, type_id, payload) values (%L, %L, %L, %L)', :'k_adam', 'lana', 'lana.diaper', '{"kind":"Wet"}'))
  = '23514: That child is put away.', 'nor is an entry written for him by table: the log''s own trigger refuses it');
reset role;
-- The trigger acts within the caller's home only: the server's key and the scheduled jobs act in none.
begin;
select set_config('request.jwt.claims', '', true);
with i as (insert into public.care_entries (household_id, subject_id, module_id, type_id, payload) values (:'k_home', :'k_adam', 'lana', 'lana.diaper', '{"kind":"Wet"}') returning 1)
select count(*) as k_server_row from i \gset
select pg_temp.assert(:k_server_row = 1, 'a write that acts in no home (the server''s own) is not held by it');
rollback;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.care_due_list(60))->'items') x where x->>'subject_id' = :'k_adam') = 0
  and (select count(*) from jsonb_array_elements((public.care_due_list(60))->'items') x where x->>'subject_id' = :'k_maya') > 0, 'care_due_list has nothing for him, and still has Maya''s');
select pg_temp.assert(r->>'ok' = 'true' and jsonb_array_length(r->'items') = 1 and r->'items'->0->>'id' = :'k_adam' and r->'items'->0->>'name' = 'Adam'
    and r->'items'->0->>'birth_date' = (current_date - 150)::text, 'the parent''s list of put-away children has him: id, name, birth date')
  from (select public.subjects_archived() as r) x;
select pg_temp.assert((public.subject_archive(:'k_maya', 'Maya'))->>'error' = 'last_child', 'the last child of the home is not put away');
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'error' = 'not_found' and (public.subject_restore(:'k_maya'))->>'error' = 'not_found', 'nor one twice; and an active child is not "brought back"');
reset role;
select pg_temp.assert((select not is_active and sort = :k_adam_sort and created_at = :'k_adam_made' from public.care_subjects where id = :'k_adam')
  and (select count(*) from public.care_entries where subject_id = :'k_adam') = :k_adam_entries and (select is_active from public.care_subjects where id = :'k_maya')
  and (select subject_id = :'k_maya' from public.care_entries where id = :'k_dose'),
  'he is hidden, not gone: every entry of his is kept, and the refusals wrote nothing');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'k_home' and actor_member = :'k_pat_m' and target_id = :'k_adam' and allowed
    and detail->>'child_put_away' = 'true' and detail->>'name' = 'Adam') = 1, 'with one row in the audit log');
select pg_temp.as_account(:k_omar);
set role authenticated;
select pg_temp.assert(jsonb_array_length((public.subjects_archived())->'items') = 0 and (public.subject_restore(:'k_adam'))->>'error' = 'not_found', 'the other family''s parent sees no put-away child of this home and cannot bring him back');
reset role;
select pg_temp.as_account(:k_gran);
set role authenticated;
select pg_temp.assert((public.subject_restore(:'k_adam'))->>'error' = 'not_allowed', 'nor can a family carer');
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.subject_restore(:'k_adam'))->>'ok' = 'true', 'the parent brings Adam back');
select pg_temp.assert(jsonb_array_length(m->'subjects') = 2 and m->'subjects'->0->>'id' = :'k_maya' and m->'subjects'->1->>'id' = :'k_adam', 'in the same place: second') from (select public.me() as m) x;
select pg_temp.assert((public.home_summary(:'k_adam'))->'last'->'lana.feed'->>'id' = :'k_wrong', 'with his log as he left it');
reset role;
select pg_temp.assert((select is_active and sort = :k_adam_sort and created_at = :'k_adam_made' from public.care_subjects where id = :'k_adam')
  and (select count(*) from public.audit_log where household_id = :'k_home' and target_id = :'k_adam' and allowed and detail->>'child_brought_back' = 'true') = 1,
  'his order and the day his row was made never changed, and the audit log has the return');

-- A rename to a sibling's name: the index refuses it, through the save and through the table.
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert(pg_temp.fails(format('select public.subject_profile_save(%L, (select profile from public.care_subjects where id = %L), null, %L)', :'k_adam', :'k_adam', ' MAYA ')),
  'a rename to the sibling''s name through subject_profile_save is refused, in whatever letters');
select pg_temp.assert(pg_temp.fails(format('update public.care_subjects set name = %L where id = %L', 'maya', :'k_adam')), 'and through the table');
reset role;
select pg_temp.assert((select name = 'Adam' from public.care_subjects where id = :'k_adam') and (select name = 'Maya' from public.care_subjects where id = :'k_maya'), 'both names are as they were');

-- The home named by the device (x-home) is the home the child lands in. Pat starts a second home,
-- which becomes the one his account opens; a request that names the Twins still adds there.
select pg_temp.as_account(:k_pat);
set role authenticated;
create temp table k_other as select public.household_create('Pat''s other', 'Asia/Dubai', 'Solo', current_date - 30, 'Boy', 'Pat') as r;
select pg_temp.assert((public.me())->'household'->>'name' = 'Pat''s other', 'Pat''s account opens his second home now');
reset role;
select r->>'household_id' as k_other_home from k_other \gset
select count(*) as k_starts2 from private.home_starts \gset
select count(*) as k_makers2 from private.home_makers \gset
select set_config('request.headers', jsonb_build_object('x-home', :'k_home')::text, false);
select pg_temp.as_account(:k_pat);
set role authenticated;
select (public.subject_add('Lina', current_date - 900, 'Girl'))->>'id' as k_lina \gset
select pg_temp.assert(jsonb_array_length((public.me())->'subjects') = 3 and (public.me())->'subjects'->2->>'id' = :'k_lina', 'with the Twins named by the device, the third child is listed there, last');
reset role;
select set_config('request.headers', '', false);
select pg_temp.assert((select household_id = :'k_home' and sort = 30 from public.care_subjects where id = :'k_lina')
  and (select count(*) from public.care_subjects where household_id = :'k_other_home') = 1, 'she landed in the home named, not in the one the account opens');
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.home_switch(:'k_home'))->>'ok' = 'true' and (public.me())->'household'->>'name' = 'The Twins', 'Pat goes back to the Twins');
-- Four at most.
select (public.subject_add('Noor', current_date - 1500, null))->>'id' as k_noor \gset
select pg_temp.assert(r->>'error' = 'too_many' and r->>'message' = 'A home can have up to 4 children.', 'a fifth child is refused') from (select public.subject_add('Five', current_date - 10, null) as r) x;
select pg_temp.assert((public.subject_archive(:'k_noor', 'Noor'))->>'ok' = 'true', 'Noor is put away');
select (public.subject_add('Sami', current_date - 10, 'Boy'))->>'id' as k_sami \gset
select pg_temp.assert((public.subject_restore(:'k_noor'))->>'error' = 'too_many', 'with four again, she cannot be brought back');
select pg_temp.assert((public.subject_archive(:'k_sami', 'Sami'))->>'ok' = 'true', 'Sami is put away');
select (public.subject_add('noor', current_date - 5, 'Girl'))->>'id' as k_noor2 \gset
select pg_temp.assert((public.subject_restore(:'k_sami'))->>'error' = 'too_many' and (public.subject_archive(:'k_lina', 'Lina'))->>'ok' = 'true', 'four again; Lina is put away, which leaves room for one');
select pg_temp.assert(r->>'error' = 'same_name' and r->>'message' = 'Rename the other child called noor first, then bring Noor back.',
  'a put-away child whose name was given to another is not brought back under it, and the parent is told which child to rename') from (select public.subject_restore(:'k_noor') as r) x;
reset role;
select pg_temp.assert((select count(*) filter (where is_active) = 3 and count(*) = 6 and count(*) filter (where name = 'Five') = 0 from public.care_subjects where household_id = :'k_home')
  and (select bool_and(not is_active) from public.care_subjects where id in (:'k_noor', :'k_sami', :'k_lina'))
  and (select array_agg(sort order by created_at, id) from public.care_subjects where household_id = :'k_home') = array[10, 20, 30, 40, 50, 60],
  'three are active, three are put away, no fifth was made; each new child came after every child the home has had, put-away ones included');
select pg_temp.assert((select profile->>'sex' is null and profile->>'emergency_mama_phone' = '+971500000001' from public.care_subjects where id = :'k_noor'), 'a child added with no sex has none, and the home''s facts');
select pg_temp.assert((select count(*) from private.home_starts) = :k_starts2 and (select count(*) from private.home_makers) = :k_makers2, 'and none of it moved 7097''s two counts');
-- Back to two: Maya and Adam.
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.subject_archive(:'k_noor2', 'noor'))->>'ok' = 'true', 'the last extra child is put away');
-- A new statement: me() and subjects_archived() are stable, and read as the statement began.
select pg_temp.assert(jsonb_array_length((public.me())->'subjects') = 2 and jsonb_array_length((public.subjects_archived())->'items') = 4, 'two are left, four are on the parent''s list');
reset role;

-- A rename that lands between subject_add's name check and its insert: the index refuses the
-- insert, and the parent gets the same plain answer. The rename is made by a trigger for the
-- moment, rolled back with everything else.
begin;
create function public.k_race() returns trigger language plpgsql as $f$
begin
  if new.name = 'Race' then update public.care_subjects set name = 'race' where household_id = new.household_id and name = 'Adam'; end if;
  return new;
end $f$;
create trigger k_race before insert on public.care_subjects for each row execute function public.k_race();
select pg_temp.as_account(:k_pat);
set local role authenticated;
select pg_temp.assert(r->>'ok' = 'false' and r->>'error' = 'same_name' and r->>'message' ~ '^There is already a child called Race here',
  'subject_add answers same_name, not a raw key error, when a rename takes the name in the same instant') from (select public.subject_add('Race', current_date - 10, null) as r) x;
reset role;
select pg_temp.assert((select name = 'Adam' from public.care_subjects where id = :'k_adam') and not exists (select 1 from public.care_subjects where lower(name) = 'race'),
  'and nothing was written, the rename in the same instant included');
rollback;

-- The same for subject_restore: a rename that takes the put-away child's name between its name
-- check and its update gets the plain same_name answer, not a raw key error.
begin;
create function public.k_race2() returns trigger language plpgsql as $f$
begin
  if new.name = 'Sami' and new.is_active and not old.is_active then
    update public.care_subjects set name = 'sami' where household_id = new.household_id and name = 'Adam';
  end if;
  return new;
end $f$;
create trigger k_race2 before update on public.care_subjects for each row execute function public.k_race2();
select pg_temp.as_account(:k_pat);
set local role authenticated;
select pg_temp.assert(r->>'ok' = 'false' and r->>'error' = 'same_name' and r->>'message' ~ '^Another child here was just given the name Sami',
  'subject_restore answers same_name, not a raw key error, when a rename takes the name in the same instant') from (select public.subject_restore(:'k_sami') as r) x;
reset role;
select pg_temp.assert((select name = 'Adam' from public.care_subjects where id = :'k_adam') and (select not is_active from public.care_subjects where id = :'k_sami'),
  'and nothing was written: Sami stays put away and the rename in the same instant is undone');
rollback;

-- Who is credited when an entry moves: whoever had the child it lands on when it was logged,
-- within the 12 hours before; else whoever logged it. Not someone handed the child after it.
select pg_temp.as_account(:k_pat);
set role authenticated;
select (public.care_entry_log(:'k_maya', 'lana.diaper', now(), null, '{"kind":"Wet"}'::jsonb))->>'id' as k_win1 \gset
select pg_temp.assert((public.custody_set(:'k_adam', :'k_hala_m'))->>'ok' = 'true', 'after Pat logs a diaper for Maya, Adam goes from Gran to Hala');
select pg_temp.assert((public.custody_set(:'k_adam', :'k_dad_m'))->>'ok' = 'true', 'and then to Dad');
select pg_temp.assert(r->'children'->1->>'id' = :'k_adam' and r->'children'->1->'custody'->>'name' = 'Dad' and r->'children'->1->'custody'->>'member_id' = :'k_dad_m',
  'children_now names who has Adam now: the last hand-over, not the first') from (select public.children_now() as r) x;
select pg_temp.assert((public.care_entry_move(:'k_win1', :'k_adam'))->>'ok' = 'true', 'Pat moves the diaper to Adam');
reset role;
select pg_temp.assert((select subject_id = :'k_adam' and attributed_to = :'k_gran_m' and logged_by = :'k_pat_m' from public.care_entries where id = :'k_win1'),
  'it is Gran''s, who had Adam when it was logged; not Hala''s or Dad''s, who took him after, nor Pat''s, who logged it');
update public.care_custody set since = since - interval '13 hours' where subject_id = :'k_adam';
select pg_temp.as_account(:k_gran);
set role authenticated;
select (public.care_entry_log(:'k_maya', 'lana.diaper', now(), null, '{"kind":"Dirty"}'::jsonb))->>'id' as k_win2 \gset
select pg_temp.assert((public.care_entry_move(:'k_win2', :'k_adam'))->>'ok' = 'true', 'Gran logs a diaper for Maya and moves it to Adam');
reset role;
select pg_temp.assert((select subject_id = :'k_adam' and attributed_to = :'k_gran_m' and logged_by = :'k_gran_m' from public.care_entries where id = :'k_win2'),
  'with nobody handed Adam in the 12 hours before it, it is Gran''s, who logged it, not Dad''s, who had him 13 hours before');

-- children_now: a sleep left on past its limit is not "asleep", as on Home.
select pg_temp.as_account(:k_pat);
set role authenticated;
select (public.care_entry_log(:'k_adam', 'lana.sleep', now() - interval '30 minutes', null, '{}'::jsonb))->>'id' as k_stale \gset
select pg_temp.assert((r->'children'->1->>'asleep_since')::timestamptz < now(), 'Adam asleep for 30 minutes is asleep in children_now') from (select public.children_now() as r) x;
reset role;
update public.care_entries set occurred_at = now() - private.timer_limit('sleep') - interval '1 minute' where id = :'k_stale';
select pg_temp.as_account(:k_gran);
set role authenticated;
select pg_temp.assert(r->'children'->1->>'id' = :'k_adam' and r->'children'->1->>'asleep_since' is null, 'the same sleep left on past its limit is not')
  from (select public.children_now() as r) x;
reset role;
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.care_entry_delete(:'k_stale'))->>'ok' = 'true', 'the forgotten sleep is deleted');
-- A running timer of another kind does not stop a move: Adam's wake window runs, Maya's sleep moves to him.
select (public.care_entry_log(:'k_adam', 'lana.wake', now() - interval '5 minutes', null, '{}'::jsonb))->>'id' as k_wake \gset
select (public.care_entry_log(:'k_maya', 'lana.sleep', now() - interval '5 minutes', null, '{}'::jsonb))->>'id' as k_sleep3 \gset
select pg_temp.assert(:'k_wake' <> '' and :'k_sleep3' <> '', 'a wake window runs for Adam and a sleep for Maya');
select pg_temp.assert((public.care_entry_move(:'k_sleep3', :'k_adam'))->>'ok' = 'true', 'the running sleep moves to Adam: his running timer is not a sleep');
select pg_temp.assert((public.care_entry_end(:'k_sleep3', now()))->>'ok' = 'true', 'and is ended');
reset role;
update public.care_entries set ended_at = now() where id = :'k_wake' and ended_at is null;
select pg_temp.assert((select subject_id = :'k_adam' from public.care_entries where id = :'k_sleep3')
  and not exists (select 1 from public.care_entries e join public.care_entry_types t on t.id = e.type_id
                   where e.subject_id in (:'k_maya', :'k_adam') and t.has_end and e.ended_at is null and e.deleted_at is null),
  'no timer is left running for either twin');
select pg_temp.as_account(:k_pat);
set role authenticated;

-- A save to one child leaves the other alone: the card, the day, the night, the meal plan, who has
-- the child, the log. Both are toddlers for this (a day opens at 12 months).
select pg_temp.assert((public.subject_profile_save(:'k_maya', (select profile from public.care_subjects where id = :'k_maya'), current_date - 400, null))->>'ok' = 'true'
  and (public.subject_profile_save(:'k_adam', (select profile from public.care_subjects where id = :'k_adam'), current_date - 400, null))->>'ok' = 'true', 'the twins are 13 months old now');
select pg_temp.assert((public.subject_day_save(:'k_maya', '{"milk": "drink", "naps": 1, "diapers": "diapers", "stores_milk": false}'::jsonb, '19:30', '06:30'))->>'ok' = 'true'
  and (public.subject_meal_plan_save(:'k_maya', jsonb_build_object(to_char((now() at time zone 'Asia/Dubai')::date, 'YYYY-MM-DD'), '[{"food": "Porridge", "which": "Breakfast"}]'::jsonb)))->>'ok' = 'true',
  'Maya''s day, her night and her meal plan are saved');
select pg_temp.assert((public.home_summary(:'k_maya'))->>'ok' = 'true', 'her summary is read once');
create temp table k_maya_before as select public.home_summary(:'k_maya') as summary, (public.me())->'subjects'->0 as me_row, public.effort_totals(:'k_maya') as effort;
reset role;
create temp table k_maya_row as select to_jsonb(s) as j from public.care_subjects s where s.id = :'k_maya';
select count(*) as k_maya_custody from public.care_custody where subject_id = :'k_maya' \gset
select count(*) as k_maya_entries, max(updated_at) as k_maya_touched from public.care_entries where subject_id = :'k_maya' \gset
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:'k_adam', '{"milk": "clock", "naps": 2, "diapers": "diapers", "stores_milk": false}'::jsonb, '20:15', '07:15'))->>'ok' = 'true'
  and (public.subject_meal_plan_save(:'k_adam', jsonb_build_object(to_char((now() at time zone 'Asia/Dubai')::date, 'YYYY-MM-DD'), '[{"food": "Pear"}]'::jsonb)))->>'ok' = 'true'
  and (public.subject_profile_save(:'k_adam', (select profile from public.care_subjects where id = :'k_adam') || '{"blood_group": "A+", "emergency_mama_phone": "+971500000009"}'::jsonb, null, null))->>'ok' = 'true'
  and (public.custody_set(:'k_adam', :'k_dad_m'))->>'ok' = 'true'
  and (public.care_entry_log(:'k_adam', 'lana.meal', now(), null, '{"food": "Pear"}'::jsonb))->>'ok' = 'true'
  and (public.vaccine_record(:'k_adam', 'hexa_1', current_date - 340))->>'ok' = 'true',
  'Adam''s day, night, meal plan, card, hand-over, a meal and a vaccine are saved');
select pg_temp.assert((select summary from k_maya_before) = public.home_summary(:'k_maya') and (select me_row from k_maya_before) = (public.me())->'subjects'->0
  and (select effort from k_maya_before) = public.effort_totals(:'k_maya'), 'Maya''s summary, her row in me() and her totals read exactly as before');
select pg_temp.assert(a->'day'->>'milk' = 'clock' and a->>'night_from' = '20:15' and a->>'night_to' = '07:15' and m->'day'->>'milk' = 'drink' and m->>'night_from' = '19:30' and m->>'night_to' = '06:30',
  'me() carries each child''s own day and night') from (select (public.me())->'subjects'->0 as m, (public.me())->'subjects'->1 as a) x;
reset role;
select pg_temp.assert((select j from k_maya_row) = (select to_jsonb(s) from public.care_subjects s where s.id = :'k_maya')
  and (select count(*) from public.care_custody where subject_id = :'k_maya') = :k_maya_custody
  and (select count(*) = :k_maya_entries and max(updated_at) = :'k_maya_touched' from public.care_entries where subject_id = :'k_maya')
  and (select count(*) from public.vaccinations where subject_id = :'k_maya') = 1,
  'and her row (card, day, night, meal plan), her hand-overs, her log and her vaccine book are untouched');
select pg_temp.assert((select settings->'day'->>'milk' = 'clock' and settings->'meal_plan' is not null and profile->>'blood_group' = 'A+' and profile->>'emergency_mama_phone' = '+971500000009'
  from public.care_subjects where id = :'k_adam'), 'Adam''s row has his');

-- The stash's one door. No child stores milk: refused, in the first child's name. One does: allowed.
select count(*) as k_bottles from public.milk_bottles where household_id = :'k_home' \gset
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert(r->>'error' = 'no_stored_milk' and r->>'message' = 'Maya''s day says no milk is stored. A parent turns it on in Maya''s day.', 'with neither twin storing milk, a bottle is refused as before')
  from (select public.milk_add(120, 'fridge') as r) x;
reset role;
select pg_temp.assert((select count(*) from public.milk_bottles where household_id = :'k_home') = :k_bottles, 'and none is put away');
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert((public.subject_day_save(:'k_adam', '{"milk": "clock", "naps": 2, "diapers": "diapers", "stores_milk": true}'::jsonb))->>'ok' = 'true', 'Adam''s day stores milk now; Maya''s, the first child''s, still does not');
select pg_temp.assert((public.milk_add(120, 'fridge'))->>'ok' = 'true', 'a bottle is put away: the first child''s day no longer locks the second child''s milk');
select pg_temp.assert((public.subject_archive(:'k_adam', 'Adam'))->>'ok' = 'true' and (public.milk_add(90, 'fridge'))->>'error' = 'no_stored_milk', 'with Adam put away it is refused again: only active children count');
select pg_temp.assert((public.subject_restore(:'k_adam'))->>'ok' = 'true', 'Adam is brought back');
reset role;
select pg_temp.assert((select count(*) from public.milk_bottles where household_id = :'k_home') = :k_bottles + 1, 'one bottle in all');

-- One order, with a tie. Both twins at one sort: the older row is first. Made in the same instant
-- too: the lower id is first. The three places that pick "the first child" agree each time.
update public.care_subjects set sort = 10 where id in (:'k_maya', :'k_adam');
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert(private.default_subject('child') = :'k_maya' and (public.me())->'subjects'->0->>'id' = :'k_maya' and (public.home_summary())->'subject'->>'id' = :'k_maya',
  'at one sort, default_subject, me() and home_summary() all take the child whose row is older');
reset role;
update public.care_subjects set created_at = (select created_at from public.care_subjects where id = :'k_maya') where id = :'k_adam';
select least(:'k_maya'::uuid, :'k_adam'::uuid) as k_low, greatest(:'k_maya'::uuid, :'k_adam'::uuid) as k_high \gset
select pg_temp.as_account(:k_pat);
set role authenticated;
select pg_temp.assert(private.default_subject('child') = :'k_low' and (public.me())->'subjects'->0->>'id' = :'k_low' and (public.me())->'subjects'->1->>'id' = :'k_high'
  and (public.home_summary())->'subject'->>'id' = :'k_low' and (public.children_now())->'children'->0->>'id' = :'k_low',
  'made in the same instant too, all of them take the lower id (with names it was Adam for me() and either for the rest)');
reset role;
update public.care_subjects set sort = 20, created_at = :'k_adam_made' where id = :'k_adam';

-- A home with one child reads as it did before 7099. With the two bodies main has (default_subject
-- of migration 3900, subject_names of 6800) put back for a moment, me() and home_summary() answer
-- Mido, Dana, Wafa and Lilly with the very same bytes. Rolled back.
begin;
create temp table k_one (who text, body text, me jsonb, summary jsonb) on commit drop;
select set_config('request.headers', jsonb_build_object('x-home', :'our_home')::text, true);
grant all on k_one to authenticated;
select pg_temp.act_as(:mido);  set local role authenticated; select public.home_summary();
insert into k_one select 'mido', 'new', public.me(), public.home_summary();   reset role;
select pg_temp.act_as(:dana);  select set_config('fam.m.member', '', true); set local role authenticated; select public.home_summary();
insert into k_one select 'dana', 'new', public.me(), public.home_summary();   reset role;
select pg_temp.act_as(:wafa);  select set_config('fam.m.member', '', true); set local role authenticated; select public.home_summary();
insert into k_one select 'wafa', 'new', public.me(), public.home_summary();   reset role;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true); set local role authenticated;
insert into k_one select 'lilly', 'new', public.me(), public.home_summary();  reset role;
create or replace function private.default_subject(p_kind text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.care_subjects
   where kind = p_kind and is_active and household_id = private.current_household_id()
   order by sort, created_at limit 1
$$;
create or replace function private.subject_names() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'module_id', s.module_id, 'kind', s.kind, 'name', s.name,
           'birth_date', s.birth_date, 'names', coalesce(s.profile->'names', '{}'::jsonb),
           'sex', s.profile->>'sex',
           'night_from', coalesce(nullif(s.settings->>'night_from', ''), '19:00'),
           'night_to', coalesce(nullif(s.settings->>'night_to', ''), '07:00'),
           'day', case when public.has_permission(s.module_id, 'view') then private.subject_day(s.settings, s.birth_date) end) order by s.sort, s.name), '[]'::jsonb)
    from public.care_subjects s
   where s.is_active and s.household_id = private.current_household_id()
$$;
select pg_temp.act_as(:mido);  select set_config('fam.m.member', '', true); set local role authenticated;
insert into k_one select 'mido', 'main', public.me(), public.home_summary();  reset role;
select pg_temp.act_as(:dana);  select set_config('fam.m.member', '', true); set local role authenticated;
insert into k_one select 'dana', 'main', public.me(), public.home_summary();  reset role;
select pg_temp.act_as(:wafa);  select set_config('fam.m.member', '', true); set local role authenticated;
insert into k_one select 'wafa', 'main', public.me(), public.home_summary();  reset role;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true); set local role authenticated;
insert into k_one select 'lilly', 'main', public.me(), public.home_summary(); reset role;
select pg_temp.assert((select count(*) = 4 and bool_and(n.me = o.me and n.summary = o.summary and n.me->>'ok' = 'true' and jsonb_array_length(n.me->'subjects') = 1 and n.me->'subjects'->0->>'id' = :lana)
    from k_one n join k_one o on o.who = n.who and o.body = 'main' where n.body = 'new')
  and (select count(*) from k_one where who in ('mido', 'dana') and summary->>'ok' = 'true' and summary->'subject'->>'id' = :lana) = 4,
  'in the one-child home, me() and home_summary() answer Mido, Dana, Wafa and Lilly exactly as with main''s two function bodies');
rollback;
select pg_temp.assert((select prosrc ~ 'order by sort, created_at, id' from pg_proc where oid = 'private.default_subject(text)'::regprocedure), 'and 7099''s bodies are back');
select set_config('request.headers', '', false);

-- ===========================================================================
-- Photos, step 1: privacy (migration 7100). Everything here is rolled back.
-- ===========================================================================
begin;
\set khan_home_p '00000000-0000-4000-8000-00000000b000'
select 'home-' || id || '/entries/' as pdir from public.household where name = 'Our home' \gset
select pg_temp.assert((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.proname in ('photo_removed', 'entry_photos_removed', 'photo_consent_accept', 'photos_delete_all', 'photo_file_free') and p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls') = 5,
  'the photo functions that run as definer run as app_rls');
select pg_temp.assert(not has_function_privilege('anon', 'public.photos_all()', 'execute') and not has_function_privilege('anon', 'public.photos_delete_all(boolean)', 'execute')
  and not has_function_privilege('anon', 'public.photo_consent_accept(integer)', 'execute') and not has_function_privilege('anon', 'public.photo_consent()', 'execute'),
  'nobody signed out can call them');
-- Photos left on the log by earlier steps are put aside, so the counts below are this section's own.
update public.attachments set deleted_at = now() where entity_table = 'care_entries' and deleted_at is null;
select count(*) as removals_before from public.photo_removals \gset

-- Removing a photo lists its file for erasing; a file outside the home's folder is never listed.
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.care_entry_log(:lana, 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":90}', null, null))->>'id' as e1 \gset
select (public.care_entry_log(:lana, 'lana.note', now(), null, '{}', 'A moment', null))->>'id' as e2 \gset
select (public.attachment_add('lana', 'care_entries', :'e1', :'pdir' || 'a.jpg', null, null))->>'id' as p_a \gset
select (public.attachment_add('lana', 'care_entries', :'e1', 'entries/old-style.jpg', null, null))->>'id' as p_old \gset
select (public.attachment_add('lana', 'care_entries', :'e1', 'home-' || :'khan_home_p' || '/entries/theirs.jpg', null, null))->>'id' as p_theirs \gset
select (public.attachment_add('lana', 'care_entries', :'e2', :'pdir' || 'b.jpg', null, null))->>'id' as p_b \gset
select (public.attachment_add('lana', 'care_entries', :'e2', :'pdir' || 'c.jpg', null, null))->>'id' as p_c \gset
select pg_temp.assert(:'p_a' is not null and :'p_c' is not null, 'Wafa adds photos to two entries');
select pg_temp.assert((public.attachment_remove(:'p_a'))->>'ok' = 'true' and (public.attachment_remove(:'p_old'))->>'ok' = 'true' and (public.attachment_remove(:'p_theirs'))->>'ok' = 'true', 'and removes three of them');
select pg_temp.assert(pg_temp.fails($q$select count(*) from public.photo_removals$q$) and pg_temp.fails($q$insert into public.photo_removals (path) values ('x')$q$), 'nobody signed in reads or writes the list of files to erase');
select pg_temp.assert((public.photos_all())->>'ok' = 'false' and (public.photos_delete_all())->>'ok' = 'false' and (public.photos_delete_all(true))->>'ok' = 'false'
  and (public.photo_consent_accept(1))->>'ok' = 'false', 'Wafa (not a parent) cannot list them all, delete them all, or answer the consent');
select pg_temp.assert(pg_temp.fails($q$insert into public.photo_consents (version) values (1)$q$) and (public.photo_consent())->'consent' = 'null'::jsonb, 'nor write the consent directly; the home has given none yet');
reset role;
select pg_temp.assert((select count(*) from public.photo_removals) = :removals_before + 1
  and (select count(*) from public.photo_removals where path = :'pdir' || 'a.jpg' and done_at is null and household_id = (select id from public.household where name = 'Our home')) = 1,
  'only the file in the home''s own folder is listed: not the old-style path, not a path in another home''s folder');
select pg_temp.assert((select count(*) from public.audit_log where module_id = 'photos' and action = 'delete' and not allowed and actor_member = :wafa) >= 2, 'her refusals are in the audit log');

-- A row's path is whatever its member sent: attaching someone else's file to an entry of her
-- own and removing that row must not have the file erased.
select 'home-' || id || '/' as hdir from public.household where name = 'Our home' \gset
update public.members set photo_path = :'hdir' || 'members/mido.jpg' where id = :mido;
update public.care_subjects set profile = coalesce(profile, '{}'::jsonb) || jsonb_build_object('photo_path', :'hdir' || 'subjects/lana.jpg') where id = :lana;
insert into public.family_messages (household_id, author, body, photo_path)
  select household_id, :mido, 'Look', :'hdir' || 'entries/in-chat.jpg' from public.members where id = :mido;
select count(*) as removals_own from public.photo_removals \gset
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.attachment_add('lana', 'care_entries', :'e1', :'hdir' || 'members/mido.jpg', null, null))->>'id' as x_member \gset
select (public.attachment_add('lana', 'care_entries', :'e1', :'hdir' || 'subjects/lana.jpg', null, null))->>'id' as x_child \gset
select (public.attachment_add('lana', 'care_entries', :'e1', :'hdir' || 'chat/someone.jpg', null, null))->>'id' as x_chat \gset
select (public.attachment_add('lana', 'care_entries', :'e1', :'hdir' || 'entries/in-chat.jpg', null, null))->>'id' as x_chat2 \gset
select (public.attachment_add('lana', 'care_entries', :'e1', :'pdir' || 'b.jpg', null, null))->>'id' as x_other \gset
select pg_temp.assert((public.attachment_remove(:'x_member'))->>'ok' = 'true' and (public.attachment_remove(:'x_child'))->>'ok' = 'true' and (public.attachment_remove(:'x_chat'))->>'ok' = 'true'
  and (public.attachment_remove(:'x_chat2'))->>'ok' = 'true' and (public.attachment_remove(:'x_other'))->>'ok' = 'true', 'Wafa attaches five files that are not hers to erase, and removes the rows');
select pg_temp.assert(pg_temp.fails($q$select private.photo_file_free(null, 'x', null)$q$), 'the check itself is not hers to call');
reset role;
select pg_temp.assert((select count(*) from public.photo_removals) = :removals_own,
  'none is listed for erasing: not a member''s picture, the child''s picture, a chat photo in either folder, or a photo another row still shows');

-- A parent: the consent, the list, an entry deleted, delete all, withdraw.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.photo_consent_accept(null))->>'error' = 'bad_input' and (public.photo_consent_accept(1))->>'ok' = 'true', 'Mido accepts wording 1');
select pg_temp.assert((public.photo_consent())#>>'{consent,version}' = '1' and (public.photo_consent())#>>'{consent,by_name}' = 'Mido' and (public.photo_consent())#>>'{consent,accepted_at}' is not null, 'stored with who, when and which wording');
select pg_temp.assert(jsonb_array_length((public.photos_all())->'photos') = 2 and (public.photos_all())#>>'{photos,0,child}' is not null and (public.photos_all())#>>'{photos,0,type}' = 'note'
  and (public.photos_all())#>>'{photos,0,by_name}' = 'Wafa', 'the download list has the two photos left, with child, kind and who added them');
select (public.care_entry_log(:lana, 'lana.note', now(), null, '{}', 'Another', null))->>'id' as e3 \gset
select pg_temp.assert((public.attachment_add('lana', 'care_entries', :'e3', :'pdir' || 'd.jpg', null, null))->>'ok' = 'true', 'a photo on a third entry');
select pg_temp.assert((public.care_entry_delete(:'e3'))->>'ok' = 'true', 'the entry is deleted');
select pg_temp.assert(jsonb_array_length((public.attachments_list('care_entries', :'e3'))->'attachments') = 0, 'and its photo is gone with it');
select pg_temp.assert(((public.photos_delete_all())->>'removed')::int = 2, 'Mido deletes all: the two left are removed');
select pg_temp.assert(jsonb_array_length((public.photos_all())->'photos') = 0, 'and the download list is empty');
select pg_temp.assert((public.photo_consent())#>>'{consent,version}' = '1', 'the consent stays');
select pg_temp.assert((public.attachment_add('lana', 'care_entries', :'e2', :'pdir' || 'e.jpg', null, null))->>'ok' = 'true', 'one more photo');
select pg_temp.assert(((public.photos_delete_all(true))->>'removed')::int = 1, 'withdrawing removes it');
select pg_temp.assert((public.photo_consent())->'consent' = 'null'::jsonb, 'and the consent');
reset role;
select pg_temp.assert((select count(*) from public.photo_removals where path in (:'pdir' || 'b.jpg', :'pdir' || 'c.jpg', :'pdir' || 'd.jpg', :'pdir' || 'e.jpg') and done_at is null) = 4
  and (select count(*) from public.photo_removals) = :removals_before + 5, 'every removed photo''s file is listed once');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'photo_consents' and allowed and detail->>'consent' = 'accepted') = 1
  and (select count(*) from public.audit_log where module_id = 'photos' and action = 'delete' and allowed and detail->>'consent' = 'withdrawn' and detail->>'photos_removed' = '1') = 1,
  'accepting and withdrawing are in the audit log');

-- Another home's parent sees and removes nothing of ours.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.care_entry_log(:lana, 'lana.note', now(), null, '{}', 'Ours', null))->>'id' as e4 \gset
select (public.attachment_add('lana', 'care_entries', :'e4', :'pdir' || 'ours.jpg', null, null))->>'id' as p_ours \gset
select pg_temp.assert((public.photo_consent_accept(1))->>'ok' = 'true', 'Our home has a photo and a consent again');
reset role;
select count(*) as removals_mid from public.photo_removals \gset
select pg_temp.act_as(:haitham); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.photo_consent())->'consent' = 'null'::jsonb, 'the Khans'' parent sees no consent: ours is not his');
select pg_temp.assert(jsonb_array_length((public.photos_all())->'photos') = 0 and (public.attachment_remove(:'p_ours'))->>'ok' = 'false', 'his download list has none of our photos, and he cannot remove ours');
select pg_temp.assert(((public.photos_delete_all(true))->>'removed')::int = 0, 'his delete-all removes nothing of ours');
reset role;
select pg_temp.assert((select count(*) from public.attachments where id = :'p_ours' and deleted_at is null) = 1 and (select count(*) from public.photo_consents) = 1
  and (select count(*) from public.photo_removals) = :removals_mid, 'our photo, our consent and the list of files are as they were');
rollback;

-- ===========================================================================
-- Photos, step 2: capture (migration 7120). Everything here is rolled back.
-- ===========================================================================
begin;
select 'home-' || id || '/entries/' as cdir, 'home-' || id || '/' as chome from public.household where name = 'Our home' \gset
\set khan_home_c '00000000-0000-4000-8000-00000000b000'
\set cid_late '00000000-0000-4000-8000-0000000c0001'
\set cid_now '00000000-0000-4000-8000-0000000c0002'
select pg_temp.assert(not has_function_privilege('anon', 'public.entry_photo_add(uuid, uuid, text, text, timestamptz, text)', 'execute')
  and not has_function_privilege('public', 'public.entry_photo_add(uuid, uuid, text, text, timestamptz, text)', 'execute'), 'nobody signed out can add a log photo');
update public.attachments set deleted_at = now() where entity_table = 'care_entries' and deleted_at is null;
select count(*) as c_removals from public.photo_removals \gset

select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
-- The photo arrives before its entry (both were waiting on the phone): not yet, and nothing is kept.
select pg_temp.assert((public.entry_photo_add(null, :'cid_late', :'cdir' || 'late.jpg', :'cdir' || 'late.t.jpg'))->>'error' = 'not_yet', 'a photo for an entry that has not arrived is told "not yet"');
select (public.care_entry_log(:lana, 'lana.note', now(), null, '{}', 'Late', :'cid_late'))->>'id' as c1 \gset
select (public.entry_photo_add(null, :'cid_late', :'cdir' || 'late.jpg', :'cdir' || 'late.t.jpg', now() - interval '2 hours'))->>'id' as ph1 \gset
select pg_temp.assert(:'ph1' is not null, 'once the entry is there, the same call adds it, by the entry''s client id');
select pg_temp.assert((public.entry_photo_add(null, :'cid_late', :'cdir' || 'late.jpg', :'cdir' || 'late.t.jpg'))->>'again' = 'true'
  and (public.entry_photo_add(:'c1', null, :'cdir' || 'late.jpg', null))->>'id' = :'ph1', 'asked again (a retry), by client id or by id: the same row');
select (public.care_entry_log(:lana, 'lana.feed', now(), null, '{"method":"Bottle","amount_ml":60}', null, :'cid_now'))->>'id' as c2 \gset
select pg_temp.assert((public.entry_photo_add(:'c2', null, :'cdir' || 'future.jpg', null, now() + interval '3 days'))->>'ok' = 'true', 'a photo by the entry''s id, with a time from a wrong clock');
-- What is refused.
select pg_temp.assert((public.entry_photo_add(null, null, :'cdir' || 'x.jpg'))->>'error' = 'bad_input', 'no entry named: refused');
select pg_temp.assert((public.entry_photo_add(:'c2', null, 'home-' || :'khan_home_c' || '/entries/theirs.jpg'))->>'error' = 'bad_input', 'a file in another home''s folder: refused');
select pg_temp.assert((public.entry_photo_add(:'c2', null, :'chome' || 'members/mido.jpg'))->>'error' = 'bad_input' and (public.entry_photo_add(:'c2', null, :'chome' || 'chat/a.jpg'))->>'error' = 'bad_input',
  'a member''s picture or a chat photo: refused');
select pg_temp.assert((public.entry_photo_add(:'c2', null, :'cdir' || '../members/mido.jpg'))->>'error' = 'bad_input' and (public.entry_photo_add(:'c2', null, 'entries/old.jpg'))->>'error' = 'bad_input'
  and (public.entry_photo_add(:'c2', null, null))->>'error' = 'bad_input', 'a path that climbs out, an old-style path, no path: refused');
select pg_temp.assert((public.entry_photo_add(:'c2', null, :'cdir' || 'ok.jpg', 'home-' || :'khan_home_c' || '/entries/t.jpg'))->>'error' = 'bad_input'
  and (public.entry_photo_add(:'c2', null, :'cdir' || 'same.jpg', :'cdir' || 'same.jpg'))->>'error' = 'bad_input', 'a small picture elsewhere, or the same file twice: refused');
select pg_temp.assert((public.entry_photo_add(:'c2', null, :'cdir' || 'late.jpg'))->>'error' = 'bad_input' and (public.entry_photo_add(:'c2', null, :'cdir' || 'late.t.jpg'))->>'error' = 'bad_input'
  and (public.entry_photo_add(:'c2', null, :'cdir' || 'mine.jpg', :'cdir' || 'late.jpg'))->>'error' = 'bad_input', 'a file another entry''s photo already uses, as photo or as small picture: refused');
select pg_temp.assert((public.entry_photo_add('00000000-0000-4000-8000-0000000c00ff', null, :'cdir' || 'x.jpg'))->>'error' = 'not_found', 'an entry that is not there: not found');
reset role;
select pg_temp.assert((select count(*) from public.attachments where entity_table = 'care_entries' and deleted_at is null) = 2, 'two photo rows, no more');
select pg_temp.assert((select thumb_path = :'cdir' || 'late.t.jpg' and taken_at < now() - interval '1 hour' and created_by = :wafa from public.attachments where id = :'ph1'), 'the row keeps the small picture, when it was taken, and who added it');
select pg_temp.assert((select taken_at <= now() from public.attachments where path = :'cdir' || 'future.jpg'), 'a time in the future is brought back to now');

-- The day's list carries the photos; an entry without one has no such key.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select public.care_entries_list(:lana, now() - interval '1 day', now() + interval '1 hour') as c_list \gset
select pg_temp.assert((select e->'photos'->0->>'thumb' = :'cdir' || 'late.t.jpg' and e->'photos'->0->>'path' = :'cdir' || 'late.jpg' and e->'photos'->0->>'id' = :'ph1' and jsonb_array_length(e->'photos') = 1
    from jsonb_array_elements((:'c_list')::jsonb->'entries') e where e->>'id' = :'c1'), 'the list shows the entry''s photo with its small picture');
select pg_temp.assert((select jsonb_array_length(e->'photos') = 1 and not (e->'photos'->0 ? 'thumb') from jsonb_array_elements((:'c_list')::jsonb->'entries') e where e->>'id' = :'c2'), 'a photo with no small picture has none named');
select pg_temp.assert((select count(*) > 0 and bool_and(not (e ? 'photos')) from jsonb_array_elements((:'c_list')::jsonb->'entries') e where e->>'id' not in (:'c1', :'c2')), 'and entries without a photo carry no photos key');
-- Up to six on one entry.
select pg_temp.assert((select bool_and((public.entry_photo_add(:'c2', null, :'cdir' || 'n' || g || '.jpg'))->>'ok' = 'true') from generate_series(1, 5) g), 'five more on the bottle');
select pg_temp.assert((public.entry_photo_add(:'c2', null, :'cdir' || 'n7.jpg'))->>'error' = 'too_many', 'the seventh is refused');
reset role;

-- Who may not: no view of the child, another home, someone taken out of the home, nobody signed in.
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.entry_photo_add(:'c1', null, :'cdir' || 'lilly.jpg'))->>'ok' = 'false', 'Lilly (no view of the child yet) cannot add a photo to the entry');
reset role;
select pg_temp.act_as(:haitham); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.entry_photo_add(:'c1', null, 'home-' || :'khan_home_c' || '/entries/h.jpg'))->>'error' = 'not_found'
  and (public.entry_photo_add(null, :'cid_late', 'home-' || :'khan_home_c' || '/entries/h.jpg'))->>'error' = 'not_yet', 'another home''s parent: our entry is not there for him, by id or by client id');
select pg_temp.assert((select count(*) = 0 from jsonb_array_elements(coalesce((public.care_entries_list(:lana, now() - interval '1 day', now() + interval '1 hour'))->'entries', '[]'::jsonb))), 'and our list, photos and all, is not his to read');
reset role;
update public.members set is_active = false where id = :wafa;
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.entry_photo_add(:'c1', null, :'cdir' || 'after.jpg'))->>'ok' = 'false' and (public.entry_photo_add(null, :'cid_late', :'cdir' || 'after.jpg'))->>'ok' = 'false',
  'Wafa, taken out of the home, can add no photo, even to her own entry');
select pg_temp.assert((public.care_entries_list(:lana, now() - interval '1 day', now() + interval '1 hour'))->>'ok' = 'false', 'nor read the list that carries them');
reset role;
update public.members set is_active = true where id = :wafa;
set local role anon;
select pg_temp.assert(pg_temp.fails($q$select public.entry_photo_add(null, '00000000-0000-4000-8000-0000000c0001', 'x')$q$), 'signed out: no');
reset role;
select pg_temp.assert((select count(*) from public.attachments where entity_table = 'care_entries' and deleted_at is null) = 7, 'seven photo rows in all: none of the refused ones');

-- Removing: the small picture is erased with its photo; a file another row still shows is left.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.attachment_remove(:'ph1'))->>'ok' = 'true', 'Mido removes the first photo');
reset role;
select pg_temp.assert((select count(*) from public.photo_removals where path in (:'cdir' || 'late.jpg', :'cdir' || 'late.t.jpg') and done_at is null) = 2
  and (select count(*) from public.photo_removals) = :c_removals + 2, 'its file and its small picture are both listed for erasing, once each');
-- A row written around the function, whose small picture is another row's photo: removing it leaves that photo alone.
insert into public.attachments (household_id, module_id, entity_table, entity_id, path, thumb_path, created_by)
  select household_id, 'lana', 'care_entries', :'c1', :'cdir' || 'own.jpg', :'cdir' || 'future.jpg', :wafa from public.members where id = :wafa;
update public.attachments set deleted_at = now() where path = :'cdir' || 'own.jpg';
select pg_temp.assert((select count(*) from public.photo_removals where path = :'cdir' || 'own.jpg') = 1 and (select count(*) from public.photo_removals where path = :'cdir' || 'future.jpg') = 0,
  'a small picture that is another row''s photo is not erased with the row that borrowed it');
-- Files that went up and no row took (migration 7120, entry_photo_discard): listed for erasing, once, and only this home's unused log photos.
select pg_temp.assert(not has_function_privilege('anon', 'public.entry_photo_discard(text, text)', 'execute') and not has_function_privilege('public', 'public.entry_photo_discard(text, text)', 'execute'), 'nobody signed out can list a file for erasing');
select count(*) as c_removals2 from public.photo_removals \gset
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(((public.entry_photo_discard(:'cdir' || 'orphan.jpg', :'cdir' || 'orphan.t.jpg'))->>'listed')::int = 2, 'Wafa''s two files that no row took are listed');
select pg_temp.assert(((public.entry_photo_discard(:'cdir' || 'orphan.jpg', :'cdir' || 'orphan.t.jpg'))->>'listed')::int = 0, 'asked again: nothing more');
select pg_temp.assert(((public.entry_photo_discard(:'cdir' || 'future.jpg', :'cdir' || 'n1.jpg'))->>'listed')::int = 0, 'a file a photo row still uses is not listed');
select pg_temp.assert(((public.entry_photo_discard(:'chome' || 'members/mido.jpg', :'chome' || 'chat/a.jpg'))->>'listed')::int = 0
  and ((public.entry_photo_discard('home-' || :'khan_home_c' || '/entries/theirs.jpg', :'cdir' || '../members/mido.jpg'))->>'listed')::int = 0, 'nor a member''s picture, a chat photo, another home''s file, or a path that climbs out');
reset role;
select pg_temp.act_as(:haitham); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(coalesce(((public.entry_photo_discard(:'cdir' || 'his.jpg'))->>'listed')::int, 0) = 0, 'another home''s parent lists none of our files');
reset role;
update public.members set is_active = false where id = :wafa;
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.entry_photo_discard(:'cdir' || 'gone.jpg'))->>'ok' = 'false', 'Wafa, taken out of the home, lists nothing');
reset role;
update public.members set is_active = true where id = :wafa;
set local role anon;
select pg_temp.assert(pg_temp.fails($q$select public.entry_photo_discard('x')$q$), 'signed out: no');
reset role;
select pg_temp.assert((select count(*) from public.photo_removals) = :c_removals2 + 2 and (select count(*) from public.photo_removals where path in (:'cdir' || 'orphan.jpg', :'cdir' || 'orphan.t.jpg') and done_at is null) = 2,
  'two files listed in all, both Wafa''s own');
rollback;


-- ---------------------------------------------------------------- the password step and start codes (7101)
-- Fresh accounts, so nothing above decides the outcome. j_new has a password a stranger chose; j_free and
-- the others have none, as Google and e-mail-link accounts do.
reset role;
select set_config('request.headers', '', false);
\set j_new   '''00000000-0000-4000-8000-0000000e7101'''
\set j_free  '''00000000-0000-4000-8000-0000000e7102'''
\set j_carer '''00000000-0000-4000-8000-0000000e7103'''
\set j_admin '''00000000-0000-4000-8000-0000000e7104'''
\set j_other '''00000000-0000-4000-8000-0000000e7105'''
\set j_mum   '''00000000-0000-4000-8000-0000000e7106'''
\set j_mum2  '''00000000-0000-4000-8000-0000000e7107'''
\set j_joiner  '''00000000-0000-4000-8000-0000000e7111'''
\set j_joiner2 '''00000000-0000-4000-8000-0000000e7112'''
\set j_joiner3 '''00000000-0000-4000-8000-0000000e7113'''
\set j_carer_m '''00000000-0000-4000-8000-0000000e7121'''
\set j_admin_m '''00000000-0000-4000-8000-0000000e7122'''
-- Act as an account: its claims (amr, a named member, a preview) and nothing cached from the last one.
create or replace function pg_temp.as_user(p_user uuid, p_extra jsonb default '{}') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', p_user, 'role', 'authenticated') || p_extra)::text, false);
  perform set_config('fam.m.member', '', false);
  perform set_config('fam.m.preview', '', false);
end $$;
-- The day's starts from the sections above are a day old: this section starts homes of its own.
update private.home_starts set made_at = made_at - interval '25 hours';
insert into auth.users (id, email, encrypted_password) values
  (:j_new, 'j.new@test.local', '$2a$10$chosen.by.a.stranger'), (:j_free, 'j.free@test.local', ''),
  (:j_carer, 'j.carer@test.local', null), (:j_admin, 'j.admin@test.local', null), (:j_other, 'j.other@test.local', null),
  (:j_mum, 'j.mum@test.local', '$2a$10$someone.chose.this'), (:j_mum2, 'j.mum2@test.local', null);
insert into public.members (id, household_id, user_id, display_name, role_id) values
  (:j_carer_m, :'our_home', :j_carer, 'Carer J', 'family_carer'), (:j_admin_m, :'our_home', :j_admin, 'Admin J', 'admin');
insert into public.members (id, household_id, display_name, role_id) values
  (:j_joiner, :'our_home', 'Joiner', 'family_carer'), (:j_joiner2, :'our_home', 'Joiner two', 'family_carer'), (:j_joiner3, :'our_home', 'Joiner three', 'family_carer');
insert into private.member_invites (member_id, household_id, created_by) values (:j_joiner, :'our_home', :mido) returning token as j_token \gset
insert into private.member_invites (member_id, household_id, created_by) values (:j_joiner2, :'our_home', :mido) returning token as j_token2 \gset
insert into private.member_invites (member_id, household_id, created_by) values (:j_joiner3, :'our_home', :mido) returning token as j_token3 \gset
select set_config('j.token', :'j_token', false);
select count(*) as j_audit from public.audit_log \gset

-- The rule is not anyone's to call: only the functions that use it run it.
select pg_temp.assert(not has_function_privilege('authenticated', 'private.password_proven(boolean)', 'execute') and not has_function_privilege('anon', 'private.password_proven(boolean)', 'execute')
  and not has_function_privilege('service_role', 'private.password_proven(boolean)', 'execute') and not has_function_privilege('app_rls', 'private.password_proven(boolean)', 'execute')
  and not has_function_privilege('authenticated', 'private.start_code_open(text)', 'execute') and not has_function_privilege('anon', 'private.start_code_open(text)', 'execute')
  and not has_function_privilege('service_role', 'private.start_code_open(text)', 'execute') and not has_function_privilege('app_rls', 'private.start_code_open(text)', 'execute'),
  'the password rule and the code lookup are no API role''s to call');
select pg_temp.assert((select not prosecdef and pg_get_userbyid(proowner) = 'postgres' from pg_proc where oid = 'private.password_proven(boolean)'::regprocedure)
  and (select not prosecdef and pg_get_userbyid(proowner) = 'postgres' from pg_proc where oid = 'private.start_code_open(text)'::regprocedure),
  'both run as their caller (the postgres-owned functions that need them), so they are on no exception list');

-- Joining. An account with a password the session did not prove: a stranger may have chosen it.
select pg_temp.as_user(:j_new);
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'j_token'))->>'need_password' = 'true', 'join: an account with a password and no amr in the token is asked for a password');
select pg_temp.assert((public.member_invite_accept(:'j_token'))->>'error' = 'password_first'
  and (public.member_invite_accept(:'j_token'))->>'message' ~ 'Choose your password', 'and accept refuses it, saying what to do');
-- An e-mail link, Google, a reset link, and amr in a shape no session gives: the same.
do $$
declare a jsonb;
begin
  foreach a in array array['[{"method":"otp","timestamp":1}]', '[{"method":"oauth","timestamp":1}]', '[{"method":"recovery","timestamp":1}]',
                           '[{"method":"magiclink","timestamp":1}]', '"password"', '{"method":"password"}', '{}', '[]', 'null']::jsonb[] loop
    perform pg_temp.as_user('00000000-0000-4000-8000-0000000e7101', jsonb_build_object('amr', a));
    perform pg_temp.assert((public.member_invite_peek(current_setting('j.token')::uuid))->>'need_password' = 'true'
      and (public.member_invite_accept(current_setting('j.token')::uuid))->>'error' = 'password_first', 'join: amr ' || a::text || ' is not proof');
  end loop;
end $$;
reset role;
select pg_temp.assert((select user_id from public.members where id = :j_joiner) is null and (select used_at from private.member_invites where token = :'j_token') is null
  and (select count(*) from public.audit_log) = :j_audit, 'and nothing is written: the place waits, the link is open, the log is as it was');
-- With the password typed in this session (the join page signs in with the one she just chose).
select pg_temp.as_user(:j_new, '{"amr": ["password"]}');
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'j_token'))->>'need_password' = 'false', 'amr "password" as a plain string is proof');
select pg_temp.as_user(:j_new, '{"amr": [{"method": "password", "timestamp": 1765000000}]}');
select pg_temp.assert((public.member_invite_peek(:'j_token'))->>'need_password' = 'false', 'and as the auth server writes it');
select pg_temp.assert((public.member_invite_accept(:'j_token'))->>'ok' = 'true', 'so she joins');
-- Tapped again from an e-mail-link session: she is that member already; no password asked.
select pg_temp.as_user(:j_new, '{"amr": [{"method": "otp", "timestamp": 1}]}');
select pg_temp.assert((public.member_invite_accept(:'j_token'))->>'already' = 'true', 'the link again, from any session, just lands her there');
-- A dead link says so first, before any password is asked for.
select pg_temp.as_user(:j_mum);
select pg_temp.assert((public.member_invite_accept(:'j_token'))->>'error' = 'used', 'a used link answers "used", not password_first');
select pg_temp.as_user(:j_new);
select pg_temp.assert((public.member_invite_accept(:'j_token3'))->>'error' = 'already_member', 'one already in the home answers already_member');
reset role;
update public.members set is_active = false where id = :j_joiner;
select pg_temp.as_user(:j_new);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'j_token3'))->>'error' = 'inactive_member', 'one taken out of it answers inactive_member');
reset role;
update public.members set is_active = true where id = :j_joiner;
update private.member_invites set expires_at = now() - interval '1 day' where token = :'j_token3';
select pg_temp.as_user(:j_mum);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'j_token3'))->>'error' = 'expired', 'an old link answers expired');
reset role;
update private.member_invites set expires_at = now() + interval '7 days' where token = :'j_token3';
update public.members set user_id = :j_other where id = :j_joiner3;
update auth.users set last_sign_in_at = now() where id = :j_other;
select pg_temp.as_user(:j_mum);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'j_token3'))->>'error' = 'taken', 'a place an account has signed in to answers taken');
reset role;
update public.members set user_id = null, is_active = false where id = :j_joiner3;
select pg_temp.as_user(:j_mum);
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'j_token3'))->>'error' = 'gone', 'a place that is gone answers gone');
-- An account with no password at all (Google only): nothing for a stranger to know, so she joins with one tap.
select pg_temp.as_user(:j_free, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
select pg_temp.assert((public.member_invite_peek(:'j_token2'))->>'need_password' = 'false', 'an account whose password is empty is not asked');
select pg_temp.assert((public.member_invite_accept(:'j_token2'))->>'ok' = 'true', 'and joins from a Google session');
reset role;
select pg_temp.assert((select user_id from public.members where id = :j_joiner) = :j_new and (select user_id from public.members where id = :j_joiner2) = :j_free,
  'each place now carries the account that proved itself');
-- Signed out: the invite page still shows the home, asks for no password, and accept is not anon's.
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set role anon;
select pg_temp.assert((public.member_invite_peek(:'j_token2'))->>'ok' = 'true' and (public.member_invite_peek(:'j_token2'))->>'need_password' = 'false', 'signed out, peek answers and asks for no password');
select pg_temp.assert(pg_temp.fails('select public.member_invite_accept(' || quote_literal(:'j_token2') || ')'), 'and accept is refused before it starts');
reset role;

-- Start codes. Made by an admin of the first home, on the first home's screen.
select pg_temp.as_user(:j_other);
set role authenticated;
select (public.household_create('Other home', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Other'))->>'household_id' as j_other_home \gset
reset role;
update private.platform set start_code_needed = true;
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
create temp table sc1 as select public.start_code_create('  For the Haddads  ') as r;
reset role;
select r->>'code' as code1, r->>'id' as code1_id, r->>'ok' as code1_ok from sc1 \gset
select pg_temp.assert(:'code1_ok' = 'true' and :'code1' ~ '^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$',
  'start code: a first-home admin makes one, three groups of four with no 0, O, 1 or I');
select pg_temp.assert((select code_hash = sha256(convert_to(replace(:'code1', '-', ''), 'UTF8')) and note = 'For the Haddads' and made_by = :j_admin_m
  and expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute' from private.start_codes where id = :'code1_id'),
  'only its sha256 is stored, with the note trimmed, who made it, and a week to live');
select pg_temp.assert(not exists (select 1 from private.start_codes s where to_jsonb(s)::text ~* replace(:'code1', '-', '')), 'the code itself is in no column');
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'our_home' and actor_user_id = :j_admin and target_table = 'start_codes'
  and target_id = :'code1_id' and action = 'add' and allowed) = 1
  and not exists (select 1 from public.audit_log where coalesce(detail::text, '') ~* replace(:'code1', '-', '')), 'the first home''s log has a row for it, without the code');
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
create temp table sc_list as select public.start_code_list() as r;
reset role;
select pg_temp.assert((select r->>'ok' = 'true' and r->'codes'->0->>'id' = :'code1_id' and r->'codes'->0->>'state' = 'open' and r->'codes'->0->>'made_by' = 'Admin J'
  and r->'codes'->0->>'note' = 'For the Haddads' and r::text !~* replace(:'code1', '-', '') and r->'codes'->0 ? 'expires_at' and not (r->'codes'->0 ? 'household_id') from sc_list),
  'the list shows it open, by whom and for whom, never the code or the home it started');
-- Anyone else is refused, and a refusal by someone in the first home is in its log.
select count(*) as j_audit2 from public.audit_log \gset
select pg_temp.as_user(:j_carer);
set role authenticated;
select pg_temp.assert((public.start_code_create(null))->>'error' = 'not_allowed' and (public.start_code_list())->>'error' = 'not_allowed'
  and (public.start_code_cancel(:'code1_id'))->>'error' = 'not_allowed', 'a carer of the first home cannot make, see or cancel codes');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'our_home' and actor_user_id = :j_carer and not allowed and target_table = 'start_codes') = 2,
  'and her two refused writes are in the first home''s log');
select count(*) as j_audit3 from public.audit_log where household_id = :'our_home' \gset
select count(*) as j_audit4 from public.audit_log \gset
select pg_temp.as_user(:j_other);
set role authenticated;
select pg_temp.assert((public.start_code_create(null))->>'error' = 'not_allowed' and (public.start_code_list())->>'error' = 'not_allowed'
  and (public.start_code_cancel(:'code1_id'))->>'error' = 'not_allowed', 'nor can the admin of another home');
select pg_temp.as_user(:j_mum);
select pg_temp.assert((public.start_code_create(null))->>'error' = 'not_allowed' and (public.start_code_list())->>'error' = 'not_allowed'
  and (public.start_code_cancel(:'code1_id'))->>'error' = 'not_allowed', 'nor an account in no home');
-- Viewing as someone else: not even the admin makes or cancels a code.
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'preview_member', :j_carer_m, 'preview_by', :j_admin));
select pg_temp.assert((public.start_code_create(null))->>'error' = 'not_allowed' and (public.start_code_cancel(:'code1_id'))->>'error' = 'not_allowed'
  and (public.start_code_list())->>'error' = 'not_allowed',
  'nor the admin while viewing the app as someone else, not even to see the list');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where household_id = :'our_home') = :j_audit3
  and (select count(*) from public.audit_log where actor_user_id = :j_mum) = 0 and (select count(*) from private.start_codes) = 1
  and (select cancelled_at is null from private.start_codes where id = :'code1_id'),
  'none of them left a row in the first home''s log (the no-home account none anywhere), and the code is as it was');
select pg_temp.assert(not has_function_privilege('anon', 'public.start_code_create(text)', 'execute') and not has_function_privilege('anon', 'public.start_code_list()', 'execute')
  and not has_function_privilege('anon', 'public.start_code_cancel(uuid)', 'execute') and not has_function_privilege('public', 'public.start_code_create(text)', 'execute')
  and has_function_privilege('authenticated', 'public.start_code_create(text)', 'execute') and has_function_privilege('authenticated', 'public.start_code_list()', 'execute')
  and has_function_privilege('authenticated', 'public.start_code_cancel(uuid)', 'execute'), 'the three are the signed-in role''s, not anon''s');
select pg_temp.assert((select count(*) = 3 and bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc !~ 'auth\.') from pg_proc p
  where p.oid in ('public.start_code_create(text)'::regprocedure, 'public.start_code_list()'::regprocedure, 'public.start_code_cancel(uuid)'::regprocedure)),
  'and run as app_rls, naming nothing in the auth schema');
-- Ten may wait at once; cancelling one makes room. Cancel works once, on an open code only.
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
do $$ begin
  for i in 2..10 loop
    perform pg_temp.assert((public.start_code_create('Code ' || i))->>'ok' = 'true', 'code ' || i || ' of 10');
  end loop;
end $$;
create temp table sc11 as select public.start_code_create('Eleven') as r;
select pg_temp.assert((select r->>'error' = 'too_many_open' and r->>'message' ~ 'Cancel one' from sc11), 'the eleventh waiting code is refused');
reset role;
select id as code10_id from private.start_codes where note = 'Code 10' \gset
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
select pg_temp.assert((public.start_code_cancel(:'code10_id'))->>'ok' = 'true', 'an admin cancels a waiting code');
select pg_temp.assert((public.start_code_cancel(:'code10_id'))->>'error' = 'not_found', 'and cannot cancel it twice');
select pg_temp.assert((public.start_code_list())->'codes'->0->>'state' = 'open' and jsonb_array_length((public.start_code_list())->'codes') = 8,
  'the list holds eight at most, waiting codes first');
reset role;
select pg_temp.assert((select count(*) from public.audit_log where actor_user_id = :j_admin and target_table = 'start_codes' and target_id = :'code10_id'
  and action = 'edit' and allowed and detail->>'cancelled' = 'true') = 1, 'the cancel is in the log');

-- Starting a home with a code. A new family in no home, with no password on the account.
select count(*) as hs0 from private.home_starts \gset
select count(*) as hm0 from private.home_makers \gset
select count(*) as hh0 from public.household \gset
select pg_temp.as_user(:j_mum2);
set role authenticated;
create temp table nc as select public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum') as r;
select pg_temp.assert((select r->>'error' = 'need_code' and r->>'message' ~ 'start code' from nc), 'start: with no code, a new account is asked for one');
select pg_temp.assert((public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', '   '))->>'error' = 'need_code', 'blank is no code');
create temp table bc as select public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', 'ABCD-EFGH-JKLM') as r;
select pg_temp.assert((select r->>'error' = 'bad_code' and r->>'message' ~ 'did not work' from bc), 'a wrong code is refused in plain words');
select pg_temp.assert((public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', 'short'))->>'error' = 'bad_code', 'and so is a short one');
select pg_temp.assert((public.household_create('Mum home', 'Mars/Olympus', 'Kid', current_date - 30, 'Girl', 'Mum', :'code1'))->>'error' = 'bad_input', 'a good code with a bad timezone: the input is refused first');
reset role;
select pg_temp.assert((select count(*) from private.home_starts) = :hs0 and (select count(*) from private.home_makers) = :hm0 and (select count(*) from public.household) = :hh0
  and (select used_at is null from private.start_codes where id = :'code1_id'), 'none of it counts as a start, and the code is still good');
-- A limit reached keeps the code good too (everyone's 10 today; the account's 3 kept).
begin;
insert into private.home_starts (user_id) select gen_random_uuid() from generate_series(1, 10);
select pg_temp.as_user(:j_mum2);
set local role authenticated;
select pg_temp.assert((public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code1'))->>'error' = 'too_many_today', 'a good code on a full day: too_many_today');
reset role;
select pg_temp.assert((select used_at is null from private.start_codes where id = :'code1_id'), 'and the code stays good');
rollback;
begin;
with h as (insert into public.household (name) select 'Made ' || g from generate_series(1, 3) g returning id)
insert into private.home_makers (household_id, user_id) select id, :j_mum2 from h;
select pg_temp.as_user(:j_mum2);
set local role authenticated;
select pg_temp.assert((public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code1'))->>'error' = 'too_many_homes', 'a good code past three homes: too_many_homes');
reset role;
select pg_temp.assert((select used_at is null from private.start_codes where id = :'code1_id'), 'and the code stays good');
rollback;
-- The right code, typed loosely: lower case, spaces, no dashes.
select pg_temp.as_user(:j_mum2);
set role authenticated;
select (public.household_create('Mum home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', lower(' ' || replace(:'code1', '-', ' ') || ' ')))->>'household_id' as mum_home \gset
reset role;
select pg_temp.assert(:'mum_home' <> '' and (select used_at is not null and used_by = :j_mum2 and household_id = :'mum_home' from private.start_codes where id = :'code1_id')
  and (select count(*) from private.home_starts) = :hs0 + 1, 'the right code, typed loosely, starts her home, and is marked used by her for that home');
select pg_temp.as_user(:j_mum2);
set role authenticated;
select pg_temp.assert((public.household_create('Mum two', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code1'))->>'error' = 'bad_code', 'used once, the code is spent');
select pg_temp.assert((public.household_create('Mum two', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum'))->>'error' = 'need_code', 'and an admin of a home that is not the first needs a code too');
reset role;
-- Cancelled and old codes read the same as a wrong one. (Codes 2 to 9 are cancelled first: room for the codes below.)
update private.start_codes set cancelled_at = now() where note ~ '^Code [2-9]$';
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
select (public.start_code_create('Old'))->>'code' as code_old \gset
select (public.start_code_create('Cancelled'))->>'code' as code_cx \gset
reset role;
update private.start_codes set expires_at = now() - interval '1 day', made_at = now() - interval '8 days' where note = 'Old';
update private.start_codes set cancelled_at = now() where note = 'Cancelled';
select pg_temp.as_user(:j_mum2);
set role authenticated;
select pg_temp.assert((public.household_create('Mum two', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code_old'))->>'message'
  = (public.household_create('Mum two', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code_cx'))->>'message'
  and (public.household_create('Mum two', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code_cx'))->>'error' = 'bad_code'
  and (public.household_create('Mum two', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code_old'))->>'message' ~ 'older than a week',
  'a cancelled code and one past its week get the same one message as a wrong one');
reset role;
-- The password rule, for someone in no home: her own password proven, or none on the account.
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
select (public.start_code_create('For Mum'))->>'code' as code2 \gset
select (public.start_code_create('For Joiner'))->>'code' as code3 \gset
select pg_temp.as_user(:j_mum, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
create temp table pf as select public.household_create('Stranger''s bait', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code2') as r;
select pg_temp.assert((select r->>'error' = 'password_first' and r->>'message' ~ 'Choose your password' from pf),
  'a good code from a Google session on an account with a password: choose a password first');
reset role;
select pg_temp.assert((select used_at is null from private.start_codes s where s.code_hash = sha256(convert_to(replace(:'code2', '-', ''), 'UTF8')))
  and (select count(*) from private.home_starts where user_id = :j_mum) = 0, 'the code stays good and nothing is counted');
select pg_temp.as_user(:j_mum, '{"amr": [{"method": "password", "timestamp": 1}]}');
set role authenticated;
select pg_temp.assert((public.household_create('Mum''s own', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Mum', :'code2'))->>'ok' = 'true', 'signed in with her own password, she starts it');
-- Being in a home already is no proof (a stranger can put her account in a home of his first): j_new,
-- a carer of the first home with a password and no amr, is asked too, and the code stays good.
select pg_temp.as_user(:j_new, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
select pg_temp.assert((public.household_create('Joiner''s own', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Joiner', :'code3'))->>'error' = 'password_first',
  'a member of a home, with a password this session did not prove, is asked for her password before she starts another');
select pg_temp.as_user(:j_new, '{"amr": [{"method": "password", "timestamp": 1}]}');
select pg_temp.assert((public.household_create('Joiner''s own', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Joiner', :'code3'))->>'ok' = 'true',
  'and with it proven she starts it, with the same code');
-- A first-home admin is not asked: j_admin, given a password, signs in with Google.
reset role;
update auth.users set encrypted_password = '$2a$10$admins.own' where id = :j_admin;
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'amr', '[{"method": "oauth", "timestamp": 1}]'::jsonb));
set role authenticated;
select pg_temp.assert((public.household_create('Admin''s first extra', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Admin J'))->>'ok' = 'true',
  'an admin of the first home starts one from a Google session, password or not');
reset role;
update auth.users set encrypted_password = null where id = :j_admin;
-- Already in the home: the join page asks no password, and accept says already_member (j_new, with a
-- password and a Google session, opens a link the admin made for someone else in the first home).
insert into public.members (id, household_id, display_name, role_id) values ('00000000-0000-4000-8000-0000000e7114', :'our_home', 'Joiner four', 'family_carer');
insert into private.member_invites (member_id, household_id, created_by) values ('00000000-0000-4000-8000-0000000e7114', :'our_home', :mido) returning token as j_token4 \gset
select pg_temp.as_user(:j_new, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'j_token4'))->>'state' = 'open' and (public.member_invite_peek(:'j_token4'))->>'need_password' = 'false',
  'one already in the home, with a password and a Google session, is not asked for a password on a link for someone else');
select pg_temp.assert((public.member_invite_accept(:'j_token4'))->>'error' = 'already_member', 'and accept answers already_member, not password_first');
-- A place someone has signed in to: accept answers taken before the rule, so peek asks nothing either.
reset role;
update public.members set user_id = :j_other where id = '00000000-0000-4000-8000-0000000e7114';
select pg_temp.as_user(:j_mum, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'j_token4'))->>'need_password' = 'false' and (public.member_invite_accept(:'j_token4'))->>'error' = 'taken',
  'a taken place: no password asked, and accept answers taken');
reset role;
update public.members set user_id = null where id = '00000000-0000-4000-8000-0000000e7114';
-- First-home admins need no code; a code they pass is not spent.
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
select (public.start_code_create('Kept'))->>'code' as code4 \gset
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
select pg_temp.assert((public.household_create('Admin''s second', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Admin J'))->>'ok' = 'true', 'a first-home admin starts a home with no code');
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
select pg_temp.assert((public.household_create('Admin''s third', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Admin J', :'code4'))->>'ok' = 'true', 'and with one');
reset role;
select pg_temp.assert((select used_at is null from private.start_codes where note = 'Kept'), 'which stays good for the family it was made for');
-- A deployment with nobody in it: its first account needs no code (no one could have made one).
begin;
delete from public.members;
select pg_temp.as_user(:j_mum2);
set local role authenticated;
select pg_temp.assert((public.household_create('First family', 'Asia/Dubai', 'Test'))->>'ok' = 'true', 'an empty deployment''s first account starts a home with no code');
reset role;
rollback;
-- The operator's switch: off, nobody needs a code. Only the database owner turns it.
update private.platform set start_code_needed = false;
select pg_temp.as_user(:j_other);
set role authenticated;
select pg_temp.assert((public.household_create('Other two', 'Europe/London', 'Kid', current_date - 30, 'Boy', 'Other'))->>'ok' = 'true', 'with the switch off, no code is needed');
reset role;
select pg_temp.assert(not has_table_privilege('authenticated', 'private.platform', 'update') and not has_table_privilege('service_role', 'private.platform', 'update')
  and not has_table_privilege('app_rls', 'private.platform', 'update') and not has_table_privilege('anon', 'private.platform', 'update')
  and not has_table_privilege('app_rls', 'private.platform', 'select'), 'and no API role may read or turn it');
select pg_temp.assert(not has_table_privilege('authenticated', 'private.start_codes', 'select') and not has_table_privilege('anon', 'private.start_codes', 'select')
  and not has_table_privilege('service_role', 'private.start_codes', 'select') and not has_table_privilege('authenticated', 'private.start_codes', 'insert')
  and not has_table_privilege('service_role', 'private.start_codes', 'update') and not has_table_privilege('app_rls', 'private.start_codes', 'delete')
  and has_table_privilege('app_rls', 'private.start_codes', 'select') and has_table_privilege('app_rls', 'private.start_codes', 'insert')
  and has_table_privilege('app_rls', 'private.start_codes', 'update'), 'the codes table is app_rls''s to read and write (hashes only), and nobody else''s');
select pg_temp.assert((select count(*) = 1 and bool_and(pronargs = 7 and pronargdefaults = 4 and prosecdef and pg_get_userbyid(proowner) = 'postgres'
    and prosrc ~ 'start_code_open' and prosrc ~ 'password_proven'
    and not has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute'))
  from pg_proc where proname = 'household_create' and pronamespace = 'public'::regnamespace),
  'one household_create, seven arguments (the last three and the code optional), checking the code and the password');
select pg_temp.assert((select prosrc ~ 'password_proven' from pg_proc where oid = 'public.member_invite_accept(uuid)'::regprocedure)
  and (select prosrc ~ 'password_proven' and provolatile = 's' from pg_proc where oid = 'public.member_invite_peek(uuid)'::regprocedure),
  'accept checks the rule and peek reports it');
-- A token whose session is gone (her password saved on the join page signed his sessions out) is
-- refused by the calls that hand out a lasting place; one whose session lives, or that names none, is not.
select pg_temp.assert(not has_function_privilege('authenticated', 'private.session_alive()', 'execute') and not has_function_privilege('anon', 'private.session_alive()', 'execute')
  and not has_function_privilege('service_role', 'private.session_alive()', 'execute') and has_function_privilege('app_rls', 'private.session_alive()', 'execute')
  and (select prosecdef and pg_get_userbyid(proowner) = 'postgres' from pg_proc where oid = 'private.session_alive()'::regprocedure),
  'the session check is postgres''s (it reads auth.sessions), for the functions that use it, app_rls''s start codes included');
update private.platform set start_code_needed = true;
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-0000000e7201', :j_admin);
insert into public.members (id, household_id, display_name, role_id) values ('00000000-0000-4000-8000-0000000e7115', :'our_home', 'Joiner five', 'family_carer');
insert into private.member_invites (member_id, household_id, created_by) values ('00000000-0000-4000-8000-0000000e7115', :'our_home', :mido) returning token as j_token5 \gset
select count(*) as sess_audit from public.audit_log \gset
select count(*) as sess_codes from private.start_codes \gset
select count(*) as sess_homes from public.household \gset
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'session_id', '00000000-0000-4000-8000-0000000e7299'));
set role authenticated;
select pg_temp.assert((public.member_invite_create('00000000-0000-4000-8000-0000000e7115'))->>'error' = 'session_ended'
  and (public.start_code_create('Dead'))->>'error' = 'session_ended'
  and (public.household_create('Dead home', 'Europe/London', 'Kid'))->>'error' = 'session_ended'
  and (public.member_invite_accept(:'j_token5'))->>'error' = 'session_ended',
  'a signed-out session''s token makes no link, no code, no home, and joins nothing');
reset role;
select pg_temp.assert((select count(*) from public.audit_log) = :sess_audit and (select count(*) from private.start_codes) = :sess_codes
  and (select count(*) from public.household) = :sess_homes and (select i.used_at is null and m.user_id is null from private.member_invites i join public.members m on m.id = i.member_id where i.token = :'j_token5'),
  'and nothing is written');
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'session_id', '00000000-0000-4000-8000-0000000e7201'));
set role authenticated;
select pg_temp.assert((public.member_invite_create('00000000-0000-4000-8000-0000000e7115'))->>'ok' = 'true' and (public.start_code_create('Alive'))->>'ok' = 'true',
  'a living session''s token makes them as before');
reset role;
-- A phone's notifications outlive the token that asked for them: a dead session adds none.
select count(*) as push0 from public.push_subscriptions \gset
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'session_id', '00000000-0000-4000-8000-0000000e7299'));
set role authenticated;
select pg_temp.assert((public.push_subscribe('https://push.test/j-dead', 'p256', 'auth'))->>'error' = 'session_ended', 'push: a signed-out session''s token adds no subscription');
reset role;
select pg_temp.assert((select count(*) from public.push_subscriptions) = :push0 and not exists (select 1 from public.push_subscriptions where endpoint = 'https://push.test/j-dead'),
  'and no row is written');
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'session_id', '00000000-0000-4000-8000-0000000e7201'));
set role authenticated;
select pg_temp.assert((public.push_subscribe('https://push.test/j-live', 'p256', 'auth'))->>'ok' = 'true', 'a living session''s token adds one as before');
reset role;
select pg_temp.assert((select member_id = :j_admin_m and is_active from public.push_subscriptions where endpoint = 'https://push.test/j-live'), 'under that member');
select pg_temp.assert((select pg_get_userbyid(proowner) = 'app_rls' and prosecdef and has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
  from pg_proc where oid = 'public.push_subscribe(text, text, text, text)'::regprocedure), 'push_subscribe stays app_rls''s, the signed-in role''s and not anon''s');
-- An account with no password that someone else is also signed in to (an anonymous sign-in that took
-- her address, a sign-in linked to it): not proof until the other session is gone. The page signs
-- other sessions out before it joins, so peek does not show the boxes for it.
\set j_two '''00000000-0000-4000-8000-0000000e7108'''
insert into auth.users (id, email, encrypted_password) values (:j_two, 'j.two@test.local', null);
insert into auth.sessions (id, user_id) values ('00000000-0000-4000-8000-0000000e7202', :j_two), ('00000000-0000-4000-8000-0000000e7203', :j_two);
insert into public.members (id, household_id, display_name, role_id) values ('00000000-0000-4000-8000-0000000e7116', :'our_home', 'Joiner six', 'family_carer');
insert into private.member_invites (member_id, household_id, created_by) values ('00000000-0000-4000-8000-0000000e7116', :'our_home', :mido) returning token as j_token6 \gset
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
select (public.start_code_create('For two'))->>'code' as code_two \gset
reset role;
select count(*) as two_audit from public.audit_log \gset
select count(*) as two_starts from private.home_starts \gset
select pg_temp.as_user(:j_two, '{"amr": [{"method": "oauth", "timestamp": 1}], "session_id": "00000000-0000-4000-8000-0000000e7202"}');
set role authenticated;
select pg_temp.assert((public.member_invite_peek(:'j_token6'))->>'need_password' = 'false', 'no password, a second session: the page shows no boxes (it signs the other out first)');
select pg_temp.assert((public.member_invite_accept(:'j_token6'))->>'error' = 'password_first', 'but accept refuses while the other session lives');
select pg_temp.assert((public.household_create('Two''s home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Two', :'code_two'))->>'error' = 'password_first',
  'and so does starting a home');
reset role;
select pg_temp.assert((select user_id from public.members where id = '00000000-0000-4000-8000-0000000e7116') is null
  and (select used_at is null from private.member_invites where token = :'j_token6') and (select count(*) from public.audit_log) = :two_audit
  and (select count(*) from private.home_starts) = :two_starts
  and (select used_at is null from private.start_codes where code_hash = sha256(convert_to(replace(:'code_two', '-', ''), 'UTF8'))),
  'nothing is written: the place waits, the link and the code stay good');
-- A token that names no session: every session of the account is another one.
select pg_temp.as_user(:j_two, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'j_token6'))->>'error' = 'password_first', 'a token naming no session, with sessions on the account: not proof');
reset role;
-- The page signed the other session out: now she joins, and starts her home.
delete from auth.sessions where id = '00000000-0000-4000-8000-0000000e7203';
select pg_temp.as_user(:j_two, '{"amr": [{"method": "oauth", "timestamp": 1}], "session_id": "00000000-0000-4000-8000-0000000e7202"}');
set role authenticated;
select pg_temp.assert((public.member_invite_accept(:'j_token6'))->>'ok' = 'true', 'once the other session is gone, she joins in one tap');
select pg_temp.assert((public.household_create('Two''s home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Two', :'code_two'))->>'ok' = 'true', 'and starts a home with her code');
reset role;
select pg_temp.assert((select user_id from public.members where id = '00000000-0000-4000-8000-0000000e7116') = :j_two, 'the place carries her account');
-- Viewing as another first-home admin: the screen's three calls still refuse (is_admin() alone would let them through).
select id as kept_id from private.start_codes where note = 'Kept' \gset
select count(*) as pv_codes from private.start_codes \gset
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m, 'preview_member', :mido, 'preview_by', :j_admin));
set role authenticated;
select pg_temp.assert((public.start_code_list())->>'message' ~ 'viewing the app as someone else'
  and (public.start_code_create('Preview'))->>'message' ~ 'Read only while viewing'
  and (public.start_code_cancel(:'kept_id'))->>'message' ~ 'Read only while viewing',
  'a first-home admin viewing as another first-home admin cannot list, make or cancel codes');
reset role;
select pg_temp.assert((select count(*) from private.start_codes) = :pv_codes and (select cancelled_at is null from private.start_codes where id = :'kept_id'), 'and nothing changes');
-- A carer of the first home is no admin of it: she needs a code like anyone.
select count(*) as cr_homes from public.household \gset
select count(*) as cr_starts from private.home_starts \gset
select pg_temp.as_user(:j_carer);
set role authenticated;
select pg_temp.assert((public.household_create('Carer home', 'Asia/Dubai', 'Kid'))->>'error' = 'need_code', 'a first-home carer needs a start code');
reset role;
select pg_temp.assert((select count(*) from public.household) = :cr_homes and (select count(*) from private.home_starts) = :cr_starts, 'and nothing is written');
-- An admin of the first home taken out of it is no longer exempt from the password rule.
select pg_temp.as_user(:j_admin, jsonb_build_object('member_id', :j_admin_m));
set role authenticated;
select (public.start_code_create('For inactive'))->>'code' as code_inactive \gset
reset role;
update public.members set is_active = false where id = :j_admin_m;
update auth.users set encrypted_password = '$2a$10$admins.own' where id = :j_admin;
select pg_temp.as_user(:j_admin, '{"amr": [{"method": "oauth", "timestamp": 1}]}');
set role authenticated;
select pg_temp.assert((public.household_create('Inactive''s home', 'Europe/London', 'Kid', current_date - 30, 'Girl', 'Admin J', :'code_inactive'))->>'error' = 'password_first',
  'an inactive first-home admin with a password, on a Google session, is asked for her password');
reset role;
select pg_temp.assert((select used_at is null from private.start_codes where note = 'For inactive'), 'and the code stays good');
update public.members set is_active = true where id = :j_admin_m;
update auth.users set encrypted_password = null where id = :j_admin;
update private.platform set start_code_needed = false;
select set_config('request.jwt.claims', '', false);
-- ===========================================================================
-- The vaccine card, part 1 (migration 7111). In the Twins' home: Pat and Dad (parents), Gran
-- (family carer), Hala (home carer), Sita (sitter), and two children, Maya and Adam; Omar's home
-- beside it (Zed); an account in no home. Every call as the signed-in role (or anon); every look
-- at a table after "reset role". Everything here is rolled back.
-- ===========================================================================
select set_config('request.headers', '', false);
begin;
-- A request from this account's phone; with p_preview, the account (a parent) viewing the app as that member.
create or replace function pg_temp.vx_as(p_account uuid, p_preview uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', (jsonb_build_object('sub', p_account, 'role', 'authenticated')
    || case when p_preview is null then '{}'::jsonb else jsonb_build_object('preview_member', p_preview, 'preview_by', p_account) end)::text, false);
  -- The helpers cache who is asking for the transaction; this whole section is one.
  perform set_config('fam.m.member', '', true);
  perform set_config('fam.m.preview', '', true);
  -- has_permission keeps its answers per member, and a preview's "no" is the previewed member's.
  perform set_config('fam.p.lana.' || a, '', true) from unnest(array['view', 'add', 'edit', 'delete']) a;
end $$;
select birth_date as vx_birth from public.care_subjects where id = :'k_maya' \gset
select (select count(*) from public.vaccinations where subject_id = :'k_adam' and deleted_at is null) as vx_adam_doses \gset
-- A proposal as lib/vaccines/card-match.ts makes it: 6-in-1, PCV and rotavirus dose 1, a flu line not in the book, BCG.
select jsonb_build_array(
  jsonb_build_object('as_written', 'Hexyon', 'kind', 'hexavalent', 'dose', 1, 'date_as_written', 'a', 'given_on', (:'vx_birth'::date + 61)::text, 'schedule_id', 'hexa_1', 'options', '[]'::jsonb, 'flags', '[]'::jsonb, 'state', 'clear', 'place', 'Clinic', 'batch', 'X1', 'book_date', null),
  jsonb_build_object('as_written', 'Prevenar 13', 'kind', 'pcv', 'dose', 1, 'date_as_written', 'b', 'given_on', (:'vx_birth'::date + 61)::text, 'schedule_id', 'pcv_1', 'options', '[]'::jsonb, 'flags', '["swapped"]'::jsonb, 'state', 'check', 'place', null, 'batch', null, 'book_date', null),
  jsonb_build_object('as_written', 'Rotarix', 'kind', 'rota', 'dose', null, 'date_as_written', 'c', 'given_on', (:'vx_birth'::date + 61)::text, 'schedule_id', 'rota_1', 'options', '[]'::jsonb, 'flags', '[]'::jsonb, 'state', 'clear', 'place', null, 'batch', null, 'book_date', null),
  jsonb_build_object('as_written', 'Vaxigrip (flu)', 'kind', 'flu', 'dose', null, 'date_as_written', 'd', 'given_on', (:'vx_birth'::date + 200)::text, 'schedule_id', null, 'options', '[]'::jsonb, 'flags', '[]'::jsonb, 'state', 'not_listed', 'place', null, 'batch', null, 'book_date', null),
  jsonb_build_object('as_written', 'BCG', 'kind', 'bcg', 'dose', 1, 'date_as_written', 'e', 'given_on', :'vx_birth', 'schedule_id', 'bcg_1', 'options', '[]'::jsonb, 'flags', '[]'::jsonb, 'state', 'clear', 'place', null, 'batch', null, 'book_date', null)
)::text as vx_lines \gset

-- What the migration made.
select pg_temp.assert((select count(*) = 6 and bool_and(p.prosecdef and pg_get_userbyid(p.proowner) = 'app_rls' and p.prosrc !~ 'auth\.'
    and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute'))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('vaccine_card_read_start', 'vaccine_card_read_finish', 'vaccine_card_read_get', 'vaccine_card_reads_open', 'vaccine_card_confirm', 'vaccine_card_read_discard')),
  'the six card functions belong to app_rls, name no auth table, and are the signed-in role''s only: not anon''s, not public''s');
select pg_temp.assert((select not p.prosecdef and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute')
    and not has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('app_rls', p.oid, 'execute')
  from pg_proc p where p.oid = 'private.vaccine_card_lines_problem(jsonb)'::regprocedure), 'the line check runs as its caller, and only the card functions (app_rls) call it');
select pg_temp.assert(has_table_privilege('authenticated', 'public.vaccine_card_reads', 'select')
  and not has_table_privilege('authenticated', 'public.vaccine_card_reads', 'insert') and not has_table_privilege('authenticated', 'public.vaccine_card_reads', 'update')
  and not has_table_privilege('authenticated', 'public.vaccine_card_reads', 'delete') and not has_table_privilege('anon', 'public.vaccine_card_reads', 'select')
  and (select relrowsecurity from pg_class where oid = 'public.vaccine_card_reads'::regclass)
  and exists (select 1 from pg_policy where polrelid = 'public.vaccine_card_reads'::regclass and polname = 'vaccine_card_reads_home' and not polpermissive),
  'members may only read the readings, through row security with the home policy; anon not at all');
select pg_temp.assert(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'vaccinations' and column_name = 'card_read_id'),
  'a dose can say which reading it came from');
select pg_temp.assert((select array_agg(id order by id) from public.vaccine_schedule where is_active and kind = 'child')
  = array['bcg_1', 'bopv_1', 'bopv_2', 'dtap_5', 'hepb_1', 'hexa_1', 'hexa_2', 'hexa_3', 'hpv_1', 'menacwy_2', 'menacwy_3', 'mmr_1', 'mmr_2', 'mmrv_s',
          'pcv_1', 'pcv_2', 'pcv_3', 'penta_4', 'rota_1', 'rota_2', 'tdap_6', 'var_1'],
  'the 22 active lines are the ones lib/vaccines/card-match.ts knows (SCHEDULE_KIND, and the fixtures'' ACTIVE_LINES): change one, change both');
select pg_temp.assert((select pg_get_userbyid(proowner) = 'app_rls' from pg_proc where oid = 'public.vaccine_record(uuid, text, date, text, text, text)'::regprocedure)
  and (select not prosecdef from pg_proc where oid = 'public.vaccines_list(uuid)'::regprocedure),
  'vaccine_record and vaccines_list are as they were');

-- Signed out: none of the six.
select set_config('request.jwt.claims', '{"role":"anon"}', false);
set local role anon;
select pg_temp.assert(pg_temp.fails(format('select public.vaccine_card_read_start(%L)', :'k_maya')) and pg_temp.fails(format('select public.vaccine_card_read_finish(%L, ''[]'')', :'k_maya'))
  and pg_temp.fails(format('select public.vaccine_card_read_get(%L)', :'k_maya')) and pg_temp.fails(format('select public.vaccine_card_reads_open(%L)', :'k_maya'))
  and pg_temp.fails(format('select public.vaccine_card_confirm(%L, ''[]'')', :'k_maya')) and pg_temp.fails(format('select public.vaccine_card_read_discard(%L)', :'k_maya'))
  and pg_temp.fails('select count(*) from public.vaccine_card_reads'),
  'anon can call none of the six, nor read the table');
reset role;

-- An account in no home: nothing to start, nothing found.
select pg_temp.vx_as(:k_none);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_start(:'k_maya'))->>'error' = 'not_found' and (public.vaccine_card_reads_open(:'k_maya'))->>'error' = 'not_found',
  'an account in no home cannot start a read of Maya''s card or ask for one');
reset role;

-- The sitter and the home carer: refused, and the sitter's own vaccine_record is as it was.
select pg_temp.vx_as(:k_sita);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_start(:'k_maya'))->>'error' = 'not_allowed' and (public.vaccine_card_reads_open(:'k_maya'))->>'error' = 'not_allowed',
  'the sitter cannot read a card (she can add a dose but not undo one)');
select pg_temp.assert((public.vaccine_record(:'k_adam', 'mmr_1', current_date - 5))->>'ok' = 'true', 'and records a dose by hand as before');
reset role;
select pg_temp.vx_as(:k_hala);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_start(:'k_maya'))->>'error' = 'not_allowed', 'nor can the home carer');
reset role;
select pg_temp.assert((select count(*) from public.vaccine_card_reads) = 0, 'no reading was started by any of them');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'vaccine_card_reads' and not allowed) >= 2, 'the refusals are in the audit log');

-- A parent starts one: the second for the same child is refused while it runs; the other child is free.
select pg_temp.vx_as(:k_pat);
set local role authenticated;
select (public.vaccine_card_read_start(:'k_maya')) as vx_s1 \gset
select :'vx_s1'::jsonb->>'id' as vx_r1 \gset
select pg_temp.assert(:'vx_s1'::jsonb->>'ok' = 'true' and :'vx_s1'::jsonb->>'name' = 'Maya' and :'vx_s1'::jsonb->>'birth_date' = :'vx_birth', 'Pat starts a read of Maya''s card: her name and birth date for the wrong-child check');
select pg_temp.assert((public.vaccine_card_read_start(:'k_maya'))->>'error' = 'busy', 'a second read of Maya while it runs is refused');
select (public.vaccine_card_read_start(:'k_adam'))->>'id' as vx_r2 \gset
select pg_temp.assert(:'vx_r2' <> '', 'a read of Adam''s card can run beside it');
select pg_temp.assert((public.vaccine_card_reads_open(:'k_maya'))->'id' = 'null'::jsonb, 'a read still running is not one to check yet');
reset role;

-- Only the one who started it finishes it, once, and only with plain, short lines.
select pg_temp.vx_as(:k_gran);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', :'vx_lines'::jsonb))->>'error' = 'not_allowed', 'Gran cannot finish Pat''s read');
reset role;
select pg_temp.vx_as(:k_pat);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', '[{"name": "Maya Smith"}]'))->>'error' = 'bad_input', 'a field the proposal does not have is refused');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', jsonb_build_array(jsonb_build_object('as_written', repeat('x', 201)))))->>'error' = 'bad_input', 'so is a text over 200 characters');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', '[{"place": {"name": "x"}}]'))->>'error' = 'bad_input', 'and a nested object');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', (select jsonb_agg('{}'::jsonb) from generate_series(1, 61))))->>'error' = 'bad_input', 'and more than 60 lines');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', :'vx_lines'::jsonb))->>'status' = 'open', 'Pat finishes it with five lines: open to check');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r1', '[]'::jsonb, true))->>'error' = 'not_reading', 'and cannot finish it again');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r2', null, true))->>'status' = 'failed', 'Adam''s read failed');
reset role;

-- The sitter, the home carer and another home: nothing of it, by function or by table.
select pg_temp.vx_as(:k_sita);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_get(:'vx_r1'))->>'error' = 'not_allowed' and (public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "schedule_id": "hexa_1", "given_on": "2025-01-01"}]'))->>'error' = 'not_allowed'
  and (public.vaccine_card_read_discard(:'vx_r1'))->>'error' = 'not_allowed' and (public.vaccine_card_read_finish(:'vx_r1', '[]'::jsonb, true))->>'error' = 'not_allowed',
  'the sitter can neither read, save from, put away nor finish the reading');
select pg_temp.assert((select count(*) from public.vaccine_card_reads) = 0, 'nor see it in the table');
reset role;
select pg_temp.vx_as(:k_hala);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_get(:'vx_r1'))->>'error' = 'not_allowed' and (public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "schedule_id": "hexa_1", "given_on": "2025-01-01"}]'))->>'error' = 'not_allowed'
  and (public.vaccine_card_read_discard(:'vx_r1'))->>'error' = 'not_allowed' and (public.vaccine_card_reads_open(:'k_maya'))->>'error' = 'not_allowed', 'nor can the home carer');
select pg_temp.assert((select count(*) from public.vaccine_card_reads) = 0, 'who sees no row either');
reset role;
select pg_temp.vx_as(:k_omar);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_get(:'vx_r1'))->>'error' = 'not_found' and (public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "schedule_id": "hexa_1", "given_on": "2025-01-01"}]'))->>'error' = 'not_found'
  and (public.vaccine_card_read_discard(:'vx_r1'))->>'error' = 'not_found' and (public.vaccine_card_read_finish(:'vx_r1', '[]'::jsonb, true))->>'error' = 'not_found'
  and (public.vaccine_card_read_start(:'k_maya'))->>'error' = 'not_found' and (public.vaccine_card_reads_open(:'k_maya'))->>'error' = 'not_found',
  'another home''s parent finds neither the reading nor Maya');
select pg_temp.assert((select count(*) from public.vaccine_card_reads) = 0, 'and sees no row');
reset role;
select pg_temp.assert((select status from public.vaccine_card_reads where id = :'vx_r1') = 'open' and (select count(*) from public.vaccinations where card_read_id is not null) = 0,
  'the reading is as Pat left it, and nothing was saved');

-- Viewing the app as Gran: nothing is started, saved or finished, though Gran herself may.
select pg_temp.vx_as(:k_pat, :'k_gran_m');
set local role authenticated;
select pg_temp.assert(public.current_member_id() = :'k_gran_m', 'Pat views the app as Gran');
select pg_temp.assert((public.vaccine_card_read_start(:'k_adam'))->>'error' = 'not_allowed'
  and (public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "schedule_id": "hexa_1", "given_on": "2025-01-01"}]'))->>'error' = 'not_allowed'
  and (public.vaccine_card_read_discard(:'vx_r1'))->>'error' = 'not_allowed', 'in preview nothing is started, saved or put away');
reset role;
select pg_temp.vx_as(:k_gran);
set local role authenticated;
select (public.vaccine_card_read_start(:'k_adam'))->>'id' as vx_r3 \gset
select pg_temp.assert(:'vx_r3' <> '' and (public.vaccine_card_read_get(:'vx_r1'))->>'ok' = 'true', 'Gran (a family carer) starts a read of Adam''s card and can open Pat''s');
reset role;
select pg_temp.vx_as(:k_pat, :'k_gran_m');
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r3', '[]'::jsonb, true))->>'error' = 'not_allowed', 'and viewing as Gran, Pat cannot finish Gran''s read');
reset role;
select pg_temp.vx_as(:k_gran);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r3', '[]'::jsonb, true))->>'status' = 'failed', 'Gran finishes it herself');
reset role;

-- The book has PCV dose 1 on day 62; Dad (the other parent) finishes checking Pat's reading at no cost.
select pg_temp.vx_as(:k_dad);
set local role authenticated;
select pg_temp.assert((public.vaccine_record(:'k_maya', 'pcv_1', :'vx_birth'::date + 61))->>'ok' = 'true', 'PCV dose 1 is in the book by hand');
select pg_temp.assert((public.vaccine_card_reads_open(:'k_maya'))->>'id' = :'vx_r1', 'Dad finds the reading still to check');
select pg_temp.assert((select r->'read'->>'status' = 'open' and jsonb_array_length(r->'read'->'lines') = 5 and jsonb_array_length(r->'book') = 22 and r->'child'->>'name' = 'Maya'
    and r->'read'->>'by_name' = 'Pat'
  from (select public.vaccine_card_read_get(:'vx_r1') as r) x), 'with its lines, who read it, and Maya''s book as it is now');
-- One bad line saves nothing.
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%s"}, {"idx": 3, "schedule_id": "flu_1", "given_on": "%s"}]', :'vx_birth'::date + 61, :'vx_birth'::date + 200)::jsonb))->>'error' = 'bad_schedule',
  'a line off the active schedule (flu) refuses the call');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "schedule_id": "nope", "given_on": "2025-01-01"}]'))->>'error' = 'bad_schedule', 'as does one that does not exist');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%s"}, {"idx": 2, "schedule_id": "rota_1", "given_on": "%s"}]', :'vx_birth'::date + 61, current_date + 5)::jsonb))->>'error' = 'bad_date',
  'a date in the future');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%s"}]', :'vx_birth'::date - 1)::jsonb))->>'message' = 'That is before Maya was born.',
  'a date before her birth, in vaccine_record''s words');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "schedule_id": "hexa_1", "given_on": "2025-02-30"}]'))->>'error' = 'bad_date', 'a date that does not exist');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 9, "schedule_id": "hexa_1", "given_on": "%s"}]', :'vx_birth'::date + 61)::jsonb))->>'error' = 'bad_line', 'a line the reading does not have');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": "0; drop", "schedule_id": "hexa_1", "given_on": "%s"}]', :'vx_birth'::date + 61)::jsonb))->>'error' = 'bad_input', 'a line number that is not one');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%1$s"}, {"idx": 0, "schedule_id": "rota_1", "given_on": "%1$s"}]', :'vx_birth'::date + 61)::jsonb))->>'error' = 'duplicate', 'one line sent twice');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%1$s"}, {"idx": 2, "schedule_id": "hexa_1", "given_on": "%1$s"}]', :'vx_birth'::date + 61)::jsonb))->>'error' = 'duplicate', 'two lines for one dose');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', '[{"idx": 0, "outcome": "saved"}]'))->>'error' = 'bad_input', 'a line marked anything but skipped or not listed');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', '[]'))->>'error' = 'bad_input', 'nothing ticked');
-- A date the book has otherwise is never changed from the card.
select pg_temp.assert((select r->>'error' = 'conflict' and r->>'schedule_id' = 'pcv_1' and r->>'message' ~ 'undo it in the book first'
  from (select public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%s"}, {"idx": 1, "schedule_id": "pcv_1", "given_on": "%s"}]', :'vx_birth'::date + 61, :'vx_birth'::date + 63)::jsonb) as r) x),
  'PCV on another date than the book''s refuses the whole call, naming it');
reset role;
select pg_temp.assert((select count(*) from public.vaccinations where subject_id = :'k_maya' and deleted_at is null and schedule_id = 'hexa_1') = 0
  and (select given_on from public.vaccinations where subject_id = :'k_maya' and schedule_id = 'pcv_1' and deleted_at is null) = :'vx_birth'::date + 61
  and (select outcomes from public.vaccine_card_reads where id = :'vx_r1') = '{}'::jsonb,
  'none of the refused calls saved a dose, changed the book''s PCV date or marked a line');
-- A dose saved through vaccine_record between confirm's check and its write, on another date,
-- undoes the whole call; it never counts as already there (the trigger stands in for that save).
savepoint vx_race;
create function public.vx_race() returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if new.schedule_id = 'hexa_1' and new.card_read_id is not null then
    insert into public.vaccinations (subject_id, schedule_id, given_on) values (new.subject_id, 'rota_1', new.given_on + 9);
  end if;
  return new;
end $f$;
create trigger vx_race after insert on public.vaccinations for each row execute function public.vx_race();
select pg_temp.vx_as(:k_dad);
set local role authenticated;
select pg_temp.assert((select r->>'ok' = 'false' and r->>'error' = 'conflict'
  from (select public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%1$s"}, {"idx": 2, "schedule_id": "rota_1", "given_on": "%1$s"}]', :'vx_birth'::date + 61)::jsonb) as r) x),
  'a rotavirus dose saved on another date in the same instant refuses the whole call');
reset role;
select pg_temp.assert((select count(*) from public.vaccinations where subject_id = :'k_maya' and deleted_at is null and schedule_id in ('hexa_1', 'rota_1')) = 0
  and (select outcomes from public.vaccine_card_reads where id = :'vx_r1') = '{}'::jsonb,
  'and nothing of it was written: no 6-in-1, no line marked');
rollback to savepoint vx_race;
select pg_temp.vx_as(:k_dad);
set local role authenticated;
select pg_temp.assert((select r->>'ok' = 'true' and r->>'saved' = '1' and r->>'already' = '1' and r->>'marked' = '1' and r->>'closed' = 'false'
  from (select public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%1$s", "place": " Clinic ", "batch": "X1"}, {"idx": 1, "schedule_id": "pcv_1", "given_on": "%1$s"}, {"idx": 3, "outcome": "not_listed"}]', :'vx_birth'::date + 61)::jsonb) as r) x),
  'Dad saves the 6-in-1, PCV on the book''s own date counts as already there, and flu is kept as not in the list');
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%s"}]', :'vx_birth'::date + 61)::jsonb))->>'error' = 'bad_line', 'the same line cannot be saved twice');
-- Undone in the book, a dose saved from the card is not saved from the card again: the line was
-- decided. The check screen says so and sends it to the book (lib/vaccines/card-steps.ts, greyWords).
savepoint vx_undo;
select pg_temp.assert((public.vaccine_unrecord((select id from public.vaccinations where subject_id = :'k_maya' and schedule_id = 'hexa_1' and deleted_at is null)))->>'ok' = 'true',
  'Dad undoes the 6-in-1 in the book');
select pg_temp.assert((select r->>'error' = 'bad_line' and r->>'message' = 'A line was already done.'
  from (select public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 0, "schedule_id": "hexa_1", "given_on": "%s"}]', :'vx_birth'::date + 61)::jsonb) as r) x),
  'and the card''s line for it still cannot be saved again');
rollback to savepoint vx_undo;
reset role;
select pg_temp.assert((select count(*) = 1 and bool_and(card_read_id = :'vx_r1' and recorded_by = :'k_dad_m' and place = 'Clinic' and batch = 'X1' and given_on = :'vx_birth'::date + 61)
    from public.vaccinations where subject_id = :'k_maya' and schedule_id = 'hexa_1' and deleted_at is null)
  and (select count(*) = 1 and bool_and(card_read_id is null) from public.vaccinations where subject_id = :'k_maya' and schedule_id = 'pcv_1' and deleted_at is null),
  'one 6-in-1 row, pointing at the reading and recorded by Dad; PCV is still the one row typed by hand');
select pg_temp.assert((select count(*) from public.vaccinations where subject_id = :'k_adam' and deleted_at is null) = :vx_adam_doses + 1,
  'the doses went to Maya, the reading''s child: Adam''s book has only the sitter''s dose');
select pg_temp.vx_as(:k_pat);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_confirm(:'vx_r1', format('[{"idx": 2, "schedule_id": "rota_1", "given_on": "%s"}, {"idx": 4, "outcome": "skipped"}]', :'vx_birth'::date + 61)::jsonb))->>'closed' = 'true',
  'the last two lines decided: the reading closes');
select pg_temp.assert((public.vaccine_card_reads_open(:'k_maya'))->'id' = 'null'::jsonb and (public.vaccine_card_confirm(:'vx_r1', '[{"idx": 4, "outcome": "skipped"}]'))->>'error' = 'not_open',
  'nothing left to check, and nothing more saves from it');
select pg_temp.assert((public.vaccine_card_read_discard(:'vx_r1'))->>'kept' = 'true', 'put away, it keeps its lines: doses point at it');
-- A reading that saved nothing keeps no text when put away ("Wrong child").
select (public.vaccine_card_read_start(:'k_maya'))->>'id' as vx_r4 \gset
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r4', :'vx_lines'::jsonb))->>'status' = 'open' and (public.vaccine_card_read_discard(:'vx_r4'))->>'kept' = 'false', 'a second page, put away unsaved');
reset role;
select pg_temp.assert((select status = 'closed' and lines = '[]'::jsonb and outcomes = '{}'::jsonb from public.vaccine_card_reads where id = :'vx_r4')
  and (select status = 'closed' and jsonb_array_length(lines) = 5 and outcomes = '{"0": "saved", "1": "already", "2": "saved", "3": "not_listed", "4": "skipped"}'::jsonb from public.vaccine_card_reads where id = :'vx_r1'),
  'the unsaved page keeps no text; the first keeps its five lines and what became of each');

-- The day's brake: 8 started reads a home, failed and put-away ones too; a read left running is
-- given up after 3 minutes; the brake counts the home's own day; another home has its own 8.
select pg_temp.assert((select count(*) from public.vaccine_card_reads r join public.household h on h.id = r.household_id where h.id = :'k_home') = 4, 'four started so far today in the Twins'' home');
select pg_temp.vx_as(:k_pat);
set local role authenticated;
select (public.vaccine_card_read_start(:'k_maya'))->>'id' as vx_r5 \gset
reset role;
update public.vaccine_card_reads set created_at = now() - interval '4 minutes' where id = :'vx_r5';
select pg_temp.vx_as(:k_pat);
set local role authenticated;
select (public.vaccine_card_read_start(:'k_maya'))->>'id' as vx_r6 \gset
select pg_temp.assert(:'vx_r6' <> '', 'a read left running for 4 minutes no longer blocks the next');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r5', :'vx_lines'::jsonb))->>'error' = 'not_reading', 'and its late answer is not kept');
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r6', null, true))->>'ok' = 'true', 'read 6 fails');
select (public.vaccine_card_read_start(:'k_maya'))->>'id' as vx_r7 \gset
select pg_temp.assert((public.vaccine_card_read_discard(:'vx_r7'))->>'ok' = 'true', 'read 7 is put away while it runs');
select (public.vaccine_card_read_start(:'k_adam'))->>'id' as vx_r8 \gset
select pg_temp.assert((public.vaccine_card_read_finish(:'vx_r8', '[]'::jsonb))->>'status' = 'failed', 'read 8, of Adam, comes back with no lines: failed');
select pg_temp.assert((select r->>'error' = 'card_limit' and r->>'message' = 'This home has read 8 card pages today. It starts again at midnight.' from (select public.vaccine_card_read_start(:'k_maya') as r) x)
  and (public.vaccine_card_read_start(:'k_adam'))->>'error' = 'card_limit', 'the ninth start of the day is refused, for either child');
reset role;
select pg_temp.assert((select count(*) from public.vaccine_card_reads where household_id = :'k_home') = 8
  and (select count(*) from public.vaccine_card_reads where household_id = :'k_home' and status in ('failed', 'closed')) = 8,
  'eight rows, every one of them failed or put away: every started read counted');
select pg_temp.vx_as(:k_omar);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_start(:'k_zed'))->>'ok' = 'true', 'Omar''s home has its own eight');
reset role;
-- The home's own day (Dubai, four hours ahead of UTC): a read a second before its midnight was
-- yesterday's, one a second after is today's, whatever the date is in UTC.
update public.vaccine_card_reads set created_at = (((now() at time zone 'Asia/Dubai')::date)::timestamp at time zone 'Asia/Dubai') - interval '1 second'
 where id = :'vx_r7';
update public.vaccine_card_reads set created_at = (((now() at time zone 'Asia/Dubai')::date)::timestamp at time zone 'Asia/Dubai') + interval '1 second'
 where id = :'vx_r6';
select pg_temp.vx_as(:k_pat);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_start(:'k_maya'))->>'ok' = 'true', 'the read from just before midnight in Dubai frees one start today');
select pg_temp.assert((public.vaccine_card_read_start(:'k_adam'))->>'error' = 'card_limit', 'and only one: the read from just after midnight still counts');
reset role;
select pg_temp.assert((select count(*) from public.vaccine_card_reads where subject_id = :'k_maya' and status = 'reading') = 1
  and pg_temp.fails(format('insert into public.vaccine_card_reads (household_id, subject_id, status) values (%L, %L, ''reading'')', :'k_home', :'k_maya')),
  'one read running per child, held by an index whoever writes');
select pg_temp.assert(pg_temp.fails(format('insert into public.vaccine_card_reads (household_id, subject_id, status) values (%L, %L, ''failed'')', :'k_omar_home', :'k_maya'))
  and not pg_temp.fails(format('insert into public.vaccine_card_reads (household_id, subject_id, status) values (%L, %L, ''failed'')', :'k_omar_home', :'k_zed')),
  'and a reading cannot name a child of another home');
-- A pet has no vaccine book to read into. Since migration 4800 a subject can only be a child, so the
-- rule that keeps a subject a child is lifted for this one check, and put back after it.
select count(*) as vx_zed_reads from public.vaccine_card_reads where subject_id = :'k_zed' \gset
savepoint vx_pet;
alter table public.care_subjects drop constraint care_subjects_kind_check;
update public.care_subjects set kind = 'pet' where id = :'k_zed';
select pg_temp.vx_as(:k_omar);
set local role authenticated;
select pg_temp.assert((public.vaccine_card_read_start(:'k_zed'))->>'error' = 'not_found', 'a pet''s card is never read: the start is refused');
reset role;
select pg_temp.assert((select count(*) from public.vaccine_card_reads where subject_id = :'k_zed') = :vx_zed_reads, 'and no reading was started for it');
rollback to savepoint vx_pet;
select pg_temp.assert((select kind from public.care_subjects where id = :'k_zed') = 'child'
  and exists (select 1 from pg_constraint where conname = 'care_subjects_kind_check'), 'Zed is a child again, and the rule is back');
rollback;
select set_config('request.jwt.claims', '', false);

-- ===========================================================================
-- Past photos (migration 7135): photos of the child, kept beside the log, not in it. Rolled back.
-- ===========================================================================
begin;
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
select 'home-' || household_id || '/entries/' as pdir from public.members where id = :mido \gset
\set khan_home_p '00000000-0000-4000-8000-00000000b000'
select pg_temp.assert(not has_function_privilege('anon', 'public.child_photo_add(uuid, text, text, timestamptz)', 'execute')
  and not has_function_privilege('public', 'public.child_photo_add(uuid, text, text, timestamptz)', 'execute'), 'nobody signed out can add a past photo');
select count(*) as p_entries from public.care_entries \gset
select count(*) as p_removals from public.photo_removals \gset
set local role authenticated;
select (public.child_photo_add(:lana, :'pdir' || 'past1.jpg', :'pdir' || 'past1.t.jpg', '2026-03-01 10:00+04'))->>'id' as past1 \gset
select pg_temp.assert(:'past1' is not null, 'a parent adds a past photo, dated by its own time');
select pg_temp.assert((public.child_photo_add(:lana, :'pdir' || 'past1.jpg', :'pdir' || 'past1.t.jpg', '2026-03-01 10:00+04'))->>'again' = 'true', 'asked again (a retry): the same row');
select pg_temp.assert((public.child_photo_add(:lana, :'pdir' || 'past2.jpg', null, now() + interval '2 days'))->>'ok' = 'true', 'a time from a wrong clock is taken');
-- What is refused.
select pg_temp.assert((public.child_photo_add(:lana, :'pdir' || 'x.jpg', null, null))->>'error' = 'bad_input', 'no time: refused');
select pg_temp.assert((public.child_photo_add(:lana, 'home-' || :'khan_home_p' || '/entries/t.jpg', null, now()))->>'error' = 'bad_input'
  and (public.child_photo_add(:lana, :'pdir' || '../members/mido.jpg', null, now()))->>'error' = 'bad_input', 'a file in another home''s folder or one that climbs out: refused');
select pg_temp.assert((public.child_photo_add(:lana, :'pdir' || 'past1.t.jpg', null, now()))->>'error' = 'bad_input', 'a file another photo already uses: refused');
select pg_temp.assert((public.child_photo_add('00000000-0000-4000-8000-0000000c00ff', :'pdir' || 'y.jpg', null, now()))->>'error' = 'not_found', 'a child who is not here: not found');
-- The day's list shows it in its window, and only there.
select pg_temp.assert((select m->>'id' = :'past1' and m->>'thumb' = :'pdir' || 'past1.t.jpg' and m->>'by' = (:mido)::text
    from jsonb_array_elements((public.care_entries_list(:lana, '2026-03-01 00:00+04', '2026-03-02 00:00+04'))->'moments') m), 'the day''s list carries the photo on its day');
select pg_temp.assert(not ((public.care_entries_list(:lana, '2026-03-02 00:00+04', '2026-03-03 00:00+04')) ? 'moments'), 'and a day without one carries no moments key');
reset role;
select pg_temp.assert((select count(*) from public.care_entries) = :p_entries, 'no log entry was made: past photos count as no care');
select pg_temp.assert((select taken_at <= now() from public.attachments where path = :'pdir' || 'past2.jpg'), 'a time in the future is brought back to now');

-- A carer sees it on the day and cannot add one; another home sees nothing; a removed parent adds nothing.
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(jsonb_array_length((public.care_entries_list(:lana, '2026-03-01 00:00+04', '2026-03-02 00:00+04'))->'moments') = 1, 'Wafa sees the photo in the day''s list');
select pg_temp.assert((public.child_photo_add(:lana, :'pdir' || 'wafa.jpg', null, now() - interval '1 day'))->>'ok' = 'false', 'Wafa, a carer, cannot add past photos');
reset role;
select pg_temp.act_as(:haitham); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.child_photo_add(:lana, 'home-' || :'khan_home_p' || '/entries/h.jpg', null, now()))->>'error' = 'not_found', 'another home''s parent: our child is not there for him');
select pg_temp.assert(not coalesce((public.care_entries_list(:lana, '2026-03-01 00:00+04', '2026-03-02 00:00+04')) ? 'moments', false), 'and he sees none of our photos');
reset role;
update public.members set is_active = false where id = :dana;
select pg_temp.act_as(:dana); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.child_photo_add(:lana, :'pdir' || 'dana.jpg', null, now() - interval '1 day'))->>'ok' = 'false', 'Dana, taken out of the home, can add none');
select pg_temp.assert(not coalesce((public.care_entries_list(:lana, '2026-03-01 00:00+04', '2026-03-02 00:00+04')) ? 'moments', false), 'nor see them');
reset role;
update public.members set is_active = true where id = :dana;
set local role anon;
select pg_temp.assert(pg_temp.fails($q$select public.child_photo_add('00000000-0000-4000-8000-00000000a001', 'x', null, now())$q$), 'signed out: no');
reset role;

-- A parent's download takes it; removing it lists both its files for erasing; delete-all takes the rest.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((select count(*) = 2 from jsonb_array_elements((public.photos_all())->'photos') p where p->>'type' = 'photo'), 'the download lists both past photos');
select pg_temp.assert((public.attachment_remove(:'past1'))->>'ok' = 'true', 'Mido removes the first');
reset role;
select pg_temp.assert((select count(*) from public.photo_removals where path in (:'pdir' || 'past1.jpg', :'pdir' || 'past1.t.jpg') and done_at is null) = 2, 'its photo and its small picture are listed for erasing');
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(((public.photos_delete_all(false))->>'removed')::int >= 1, 'delete-all removes the other');
reset role;
select pg_temp.assert((select count(*) from public.attachments where entity_table = 'care_subjects' and deleted_at is null) = 0
  and (select count(*) from public.photo_removals where path = :'pdir' || 'past2.jpg') = 1, 'no past photo is left, and its file is listed for erasing');
rollback;
select set_config('request.jwt.claims', '', false);

-- ===========================================================================
-- Who sees which photos (migration 7140): a parent sets it per person. Rolled back.
-- ===========================================================================
begin;
select 'home-' || household_id || '/entries/' as rdir from public.members where id = :mido \gset
select pg_temp.assert(not has_function_privilege('anon', 'public.member_photo_rules_save(uuid, text, boolean)', 'execute')
  and not has_function_privilege('public', 'public.member_photo_rules_save(uuid, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'private.photo_visible(text, uuid, uuid, timestamptz)', 'execute'), 'nobody signed out can set or ask the photo rules');
select pg_temp.assert((select count(*) from pg_proc where proname in ('member_photo_rules_save', 'photo_scope', 'photo_visible', 'photo_file_visible') and prosecdef and pg_get_userbyid(proowner) = 'app_rls') = 4,
  'the rules run as app_rls');
select pg_temp.assert(not (select prosecdef from pg_proc where proname = 'member_photo_rules_guard'), 'the guard runs as the caller, so it sees who is changing the row');
insert into public.permissions (role_id, module_id, action, allowed) values ('home_carer', 'lana', 'view', true), ('home_carer', 'lana', 'add', true)
  on conflict (role_id, module_id, action) do update set allowed = true;
update public.members set photo_view = null, photo_save = null, is_active = true where id in (:wafa, :lilly);

-- Wafa logs on 10 April and adds a photo to it; Lilly logs on 10 April too. Mido adds two past
-- photos, one of 10 April and one of 11 April; and one row Lilly added herself, of 13 April.
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.care_entry_log(:lana, 'lana.note', '2026-04-10 10:00+04', null, '{}', 'Park', gen_random_uuid()))->>'id' as rw_entry \gset
select (public.entry_photo_add(:'rw_entry', null, :'rdir' || 'r-wafa.jpg', :'rdir' || 'r-wafa.t.jpg', '2026-04-10 10:05+04'))->>'id' as rw_photo \gset
reset role;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.care_entry_log(:lana, 'lana.note', '2026-04-10 08:00+04', null, '{}', 'Breakfast', gen_random_uuid()))->>'id' as rl_entry \gset
reset role;
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.child_photo_add(:lana, :'rdir' || 'r-10.jpg', null, '2026-04-10 18:00+04'))->>'id' as r10 \gset
select (public.child_photo_add(:lana, :'rdir' || 'r-11.jpg', :'rdir' || 'r-11.t.jpg', '2026-04-11 09:00+04'))->>'id' as r11 \gset
reset role;
select pg_temp.assert(:'rw_entry' is not null and :'rw_photo' is not null and :'rl_entry' is not null and :'r10' is not null and :'r11' is not null, 'the photos and entries are in');
insert into public.attachments (household_id, module_id, entity_table, entity_id, path, created_by, taken_at)
  select household_id, 'lana', 'care_subjects', :lana, :'rdir' || 'r-own.jpg', :lilly, '2026-04-13 12:00+04' from public.members where id = :lilly
  returning id as r_own \gset
insert into storage.objects (bucket_id, name) values ('photos', :'rdir' || 'r-wafa.jpg'), ('photos', :'rdir' || 'r-11.jpg'), ('photos', :'rdir' || 'r-11.t.jpg'), ('photos', :'rdir' || 'r-10.jpg');

-- The helper, by default: her own photos and the days she logged.
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(private.photo_scope() = 'own_days', 'the helper sees her own days by default');
select pg_temp.assert((select count(*) from public.attachments where id in (:'rw_photo', :'r10')) = 2, 'Lilly sees the photos of 10 April, a day she logged: the entry''s and the past one');
select pg_temp.assert((select count(*) from public.attachments where id = :'r11') = 0, 'not the one of 11 April');
select pg_temp.assert((select count(*) from public.attachments where id = :'r_own') = 1, 'and her own, whatever its day');
select pg_temp.assert(not coalesce((public.care_entries_list(:lana, '2026-04-11 00:00+04', '2026-04-12 00:00+04')) ? 'moments', false), 'the day''s list of 11 April shows her no photo');
select pg_temp.assert((select jsonb_array_length(e->'photos') = 1 from jsonb_array_elements((public.care_entries_list(:lana, '2026-04-10 00:00+04', '2026-04-11 00:00+04'))->'entries') e where e->>'id' = :'rw_entry'),
  'and the list of 10 April carries Wafa''s photo');
-- 7190: the list keeps an entry whole; an empty note or a running end is null, never missing
-- (the edit sheet sends what it read, and a missing note called no function at all).
select pg_temp.assert((select bool_and(e ? 'note' and e ? 'ended_at' and e ? 'logged_by') and count(*) > 0
  from jsonb_array_elements((public.care_entries_list(:lana, '2026-04-10 00:00+04', '2026-04-11 00:00+04'))->'entries') e),
  'every entry in the day''s list keeps its note and end, null or not');
select pg_temp.assert((select count(*) from storage.objects where name = :'rdir' || 'r-wafa.jpg') = 1
  and (select count(*) from storage.objects where name in (:'rdir' || 'r-11.jpg', :'rdir' || 'r-11.t.jpg')) = 0, 'the file of 11 April, and its small picture, cannot be read: no link can be signed');
select pg_temp.assert((public.member_photo_rules_save(:lilly, 'all', true))->>'ok' = 'false', 'she cannot widen her own rules');
-- A row of her own naming the hidden file does not make the file hers.
select (public.attachment_add('lana', 'care_entries', :'rl_entry', :'rdir' || 'r-11.jpg'))->>'id' as r_alias \gset
select pg_temp.assert((select count(*) from storage.objects where name = :'rdir' || 'r-11.jpg') = 0, 'a second row of hers pointing at the hidden file does not open it');
reset role;

-- A relative, by default: every photo.
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(private.photo_scope() = 'all' and (select count(*) from public.attachments where id in (:'rw_photo', :'r10', :'r11', :'r_own')) = 4, 'Wafa, a relative, sees every photo by default');
select pg_temp.assert((public.member_photo_rules_save(:lilly, 'all', true))->>'error' = 'not_allowed', 'and cannot set anyone''s rules');
-- Even where she may edit members, the photo rules stay a parent's.
reset role;
insert into public.permissions (role_id, module_id, action, allowed) values ('family_carer', 'members', 'edit', true) on conflict (role_id, module_id, action) do update set allowed = true;
set local role authenticated;
with u as (update public.members set relationship = relationship where id = :lilly returning 1) select count(*) as r_edit from u \gset
select pg_temp.assert(:r_edit = 1, 'a relative who may edit members can change Lilly''s row');
select pg_temp.assert(pg_temp.fails(format('update public.members set photo_view = %L where id = %L', 'all', :lilly)), 'a relative who may edit members still cannot change the photo rules directly');
reset role;
update public.permissions set allowed = false where role_id = 'family_carer' and module_id = 'members' and action = 'edit';
select pg_temp.assert((select count(*) from public.audit_log where module_id = 'photos' and action = 'edit' and not allowed and actor_member in (:wafa, :lilly)) >= 2, 'the refusals are in the audit log');

-- A parent sets them.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.member_photo_rules_save(:lilly, 'sometimes', null))->>'error' = 'bad_input', 'a view that is not one of the two: refused');
select pg_temp.assert((public.member_photo_rules_save(:dana, 'own_days', false))->>'error' = 'bad_input', 'a parent''s rules cannot be narrowed');
select pg_temp.assert((public.member_photo_rules_save(:haitham, 'own_days', false))->>'error' = 'not_found', 'someone in another home: not found');
select pg_temp.assert((public.member_photo_rules_save(:wafa, 'own_days', false))->>'ok' = 'true' and (public.member_photo_rules_save(:lilly, 'all', true))->>'ok' = 'true', 'Mido narrows Wafa and widens Lilly');
select pg_temp.assert((public.me())->'member' ? 'photo_view', 'me() carries the rules');
reset role;
select pg_temp.assert((select photo_view = 'own_days' and not photo_save from public.members where id = :wafa) and (select photo_view = 'all' and photo_save from public.members where id = :lilly), 'the rules are kept');
select pg_temp.assert((select count(*) from public.audit_log where module_id = 'photos' and action = 'edit' and allowed and target_id = (:lilly)::text) = 1, 'and the change is in the audit log');
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((select count(*) from public.attachments where id in (:'rw_photo', :'r10')) = 2 and (select count(*) from public.attachments where id in (:'r11', :'r_own')) = 0,
  'now Wafa sees only 10 April, the day she logged');
reset role;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((select count(*) from public.attachments where id in (:'rw_photo', :'r10', :'r11', :'r_own')) = 4 and (select count(*) from storage.objects where name = :'rdir' || 'r-11.jpg') = 1,
  'and Lilly sees every photo, files and all');
reset role;
-- Back to the role's default.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.member_photo_rules_save(:lilly, null, null))->>'ok' = 'true', 'Mido puts Lilly back to the default');
reset role;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((select count(*) from public.attachments where id = :'r11') = 0, 'and 11 April is hidden from her again');
reset role;

-- Taken out of the home: no photo at all, from that moment.
update public.members set photo_view = 'all' where id = :lilly;
update public.members set is_active = false where id = :lilly;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert(private.photo_scope() is null and (select count(*) from public.attachments where entity_table in ('care_entries', 'care_subjects')) = 0
  and (select count(*) from storage.objects where name like :'rdir' || '%') = 0, 'Lilly, taken out of the home, sees no photo and no file');
reset role;
-- Another home sees none of ours.
select pg_temp.act_as(:haitham); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((select count(*) from public.attachments where id in (:'rw_photo', :'r10', :'r11', :'r_own')) = 0, 'another home sees none of them');
select pg_temp.assert((public.member_photo_rules_save(:lilly, 'all', true))->>'error' = 'not_found', 'and cannot set the rules of our people');
reset role;

-- What to Expect, step 5 (migration 7160): one monthly story per child. Twins share a month
-- birthday; each keeps a story of their own, and the briefs about the home are as they were.
\set twin '''00000000-0000-4000-8000-00000000a716'''
insert into public.care_subjects (id, household_id, module_id, kind, name, birth_date, is_active, sort)
  select :twin, household_id, 'lana', 'child', 'Twin', birth_date, false, 99 from public.care_subjects where id = :lana;
select pg_temp.act_as(:dana); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.assistant_brief_save(current_date, 'story', 'Lana''s month.', null, null, null, :lana))->>'ok' = 'true'
  and (public.assistant_brief_save(current_date, 'story', 'Her twin''s month.', null, null, null, :twin))->>'ok' = 'true', 'two children, one birthday: a story for each');
select pg_temp.assert((public.assistant_brief_get(current_date, 'story', :lana))#>>'{brief,content}' = 'Lana''s month.'
  and (public.assistant_brief_get(current_date, 'story', :twin))#>>'{brief,content}' = 'Her twin''s month.', 'and each reads back its own');
select pg_temp.assert((public.assistant_brief_save(current_date, 'story', 'Lana''s month, again.', null, null, null, :lana))->>'ok' = 'true'
  and (public.assistant_brief_get(current_date, 'story', :lana))#>>'{brief,content}' = 'Lana''s month, again.'
  and (select count(*) from public.assistant_briefs where kind = 'story' and day = current_date and subject_id in (:lana, :twin)) = 2, 'writing one again replaces it, not the other');
select pg_temp.assert(coalesce((public.assistant_brief_get(current_date, 'story'))#>>'{brief,content}', '') not in ('Lana''s month, again.', 'Her twin''s month.'), 'a story asked for with no child is never a child''s');
select pg_temp.assert((public.assistant_brief_save(current_date, 'story', 'x', null, null, null, :zayd))->>'error' = 'not_found'
  and (public.assistant_brief_get(current_date, 'story', :zayd))->'brief' = 'null'::jsonb, 'a child of another home is refused');
select pg_temp.assert((public.assistant_brief_save(current_date, 'evening', 'A quiet day.'))->>'ok' = 'true', 'an evening digest is saved with no child, as before');
select pg_temp.assert((public.assistant_brief_save(current_date, 'evening', 'A quiet day, then a long nap.'))->>'ok' = 'true'
  and (public.assistant_brief_get(current_date, 'evening'))#>>'{brief,content}' = 'A quiet day, then a long nap.', 'and written again, reads back the new one');
select pg_temp.assert((select count(*) from public.assistant_briefs where kind = 'evening' and day = current_date) = 1, 'a brief about the home is still one a day');
reset role;
select pg_temp.assert(not has_function_privilege('anon', 'public.assistant_brief_save(date, text, text, text, jsonb, jsonb, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.assistant_brief_get(date, text, uuid)', 'execute'), 'neither is open to anon');
rollback;
select set_config('request.jwt.claims', '', false);

-- 7200: a parent's own off switch for the stretch notices. On by default; hers alone.
begin;
select pg_temp.act_as(:the_pumper);
set local role authenticated;
select pg_temp.assert(((public.me())->'member'->>'stretch_notices')::boolean, 'stretch notices are on until she says otherwise');
select pg_temp.assert((public.me_stretch_notices_set(null))->>'ok' = 'false', 'the switch takes on or off, not nothing');
select pg_temp.assert((public.me_stretch_notices_set(false))->>'ok' = 'true' and not ((public.me())->'member'->>'stretch_notices')::boolean, 'she turns them off, and her row says so');
reset role;
select pg_temp.assert((select count(*) from public.members where stretch_notices = false) = 1, 'only her row changed');
select pg_temp.preview_as(:an_admin, :the_pumper); select set_config('fam.m.member', '', true), set_config('fam.m.preview', '', true);
set local role authenticated;
select pg_temp.assert((public.me_stretch_notices_set(true))->>'ok' = 'false', 'an admin viewing as her cannot turn them back on for her');
reset role;
select pg_temp.assert(not (select stretch_notices from public.members where id = :the_pumper), 'and they stay off');
select pg_temp.assert(not has_function_privilege('anon', 'public.me_stretch_notices_set(boolean)', 'execute'), 'anon cannot call it');
rollback;
select set_config('request.jwt.claims', '', false);

-- 7240: the photo gallery and a parent's heart. Rolled back.
begin;
select 'home-' || household_id || '/entries/' as gdir from public.members where id = :mido \gset
select pg_temp.assert(not has_function_privilege('anon', 'public.photos_gallery(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.photo_heart_set(uuid, boolean)', 'execute'), 'nobody signed out can list the gallery or heart a photo');
select pg_temp.assert((select prosecdef and pg_get_userbyid(proowner) = 'app_rls' from pg_proc where proname = 'photo_heart_set')
  and not (select prosecdef from pg_proc where proname = 'photos_gallery'), 'the heart runs as app_rls; the gallery runs as the caller, under the photo rules');
update public.members set photo_view = 'own_days', photo_save = false, is_active = true where id = :lilly;
update public.members set photo_view = null, photo_save = null, is_active = true where id = :wafa;
insert into public.permissions (role_id, module_id, action, allowed)
  select r.role_id, m, a, true from public.members r, unnest(array['lana', 'photos']) m, unnest(array['view', 'add']) a where r.id = :lilly
  on conflict (role_id, module_id, action) do update set allowed = true;

-- Wafa logs on 10 May with a photo; Lilly logs on 10 May; Mido adds a past photo of 11 May and a first with a photo.
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.care_entry_log(:lana, 'lana.note', '2026-05-10 10:00+04', null, '{}', 'Swim', gen_random_uuid()))->>'id' as gw_entry \gset
select (public.entry_photo_add(:'gw_entry', null, :'gdir' || 'g-wafa.jpg', :'gdir' || 'g-wafa.t.jpg', null))->>'id' as gw_photo \gset
reset role;
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.care_entry_log(:lana, 'lana.note', '2026-05-10 08:00+04', null, '{}', 'Breakfast', gen_random_uuid()))->>'id' as gl_entry \gset
reset role;
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.child_photo_add(:lana, :'gdir' || 'g-11.jpg', null, '2026-05-11 09:00+04'))->>'id' as g11 \gset
select (public.care_entry_log(:lana, 'lana.milestone', '2026-05-12 17:00+04', null, '{"what": "First swim"}', null, gen_random_uuid()))->>'id' as gm_entry \gset
select (public.entry_photo_add(:'gm_entry', null, :'gdir' || 'g-first.jpg', null, null))->>'id' as gm_photo \gset
select pg_temp.assert(:'gw_photo' is not null and :'g11' is not null and :'gm_photo' is not null and :'gl_entry' is not null, 'the gallery''s photos are in');

-- A parent sees them all, newest first, each with what the gallery sorts by.
select (public.photos_gallery(:lana)) as g \gset
select pg_temp.assert((:'g'::jsonb)->>'ok' = 'true' and not ((:'g'::jsonb)->>'more')::boolean, 'Mido lists the gallery');
select pg_temp.assert((select array_agg(x->>'id' order by o) from jsonb_array_elements((:'g'::jsonb)->'photos') with ordinality t(x, o) where x->>'id' in (:'gw_photo', :'g11', :'gm_photo'))
  = array[:'gm_photo', :'g11', :'gw_photo'], 'newest first: the first swim, the past photo, Wafa''s');
select pg_temp.assert((select x->>'first' = 'true' and x->>'what' = 'First swim' and x->>'type' = 'lana.milestone' and x->>'entry' = :'gm_entry' and x->>'by_name' = 'Mido'
  from jsonb_array_elements((:'g'::jsonb)->'photos') x where x->>'id' = :'gm_photo'), 'a first carries its words, its kind, its entry and who added it');
select pg_temp.assert((select x->>'type' = 'lana.note' and x->>'label' is not null and x->>'thumb' = :'gdir' || 'g-wafa.t.jpg' and not x ? 'first' and not x ? 'what' and (x->>'at')::timestamptz = '2026-05-10 10:00+04'
  from jsonb_array_elements((:'g'::jsonb)->'photos') x where x->>'id' = :'gw_photo'), 'a photo on an entry is at the entry''s time, with its kind and small picture');
select pg_temp.assert((select not x ? 'type' and not x ? 'entry' and (x->>'at')::timestamptz = '2026-05-11 09:00+04'
  from jsonb_array_elements((:'g'::jsonb)->'photos') x where x->>'id' = :'g11'), 'a past photo is at its own time, with no entry');

-- A parent hearts one; twice is once; another tap takes it off.
select pg_temp.assert((public.photo_heart_set(:'g11', null))->>'error' = 'bad_input', 'a heart is on or off');
select pg_temp.assert((public.photo_heart_set(:'g11', true))->>'ok' = 'true' and (public.photo_heart_set(:'g11', true))->>'ok' = 'true', 'Mido hearts the past photo, twice');
select pg_temp.assert((select x->>'heart' = 'true' from jsonb_array_elements((public.photos_gallery(:lana))->'photos') x where x->>'id' = :'g11')
  and (select not x ? 'heart' from jsonb_array_elements((public.photos_gallery(:lana))->'photos') x where x->>'id' = :'gw_photo'), 'the gallery shows the heart on that photo only');
select pg_temp.assert((public.photo_heart_set(:'gm_photo', true))->>'ok' = 'true', 'and hearts the first');
select pg_temp.assert(pg_temp.fails(format('insert into public.photo_hearts (attachment_id) values (%L)', :'gw_photo')), 'a heart is never written directly');
reset role;
select pg_temp.assert((select count(*) from public.photo_hearts where attachment_id in (:'g11', :'gm_photo') and hearted_by = :mido) = 2, 'two hearts kept, with who gave them');

-- Nobody else hearts.
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.photo_heart_set(:'gw_photo', true))->>'error' = 'not_allowed' and (public.photo_heart_set(:'g11', false))->>'error' = 'not_allowed', 'Wafa, a relative, cannot heart or unheart');
select pg_temp.assert(jsonb_array_length((public.photos_gallery(:lana))->'photos') >= 3, 'she sees every photo by default');
reset role;
select pg_temp.assert((select count(*) from public.photo_hearts where attachment_id = :'g11') = 1 and (select count(*) from public.photo_hearts where attachment_id = :'gw_photo') = 0, 'and nothing changed');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'photo_hearts' and not allowed and actor_member = :wafa) = 2, 'her refusals are in the audit log');

-- The photo rules hold in the gallery: Lilly sees the days she logged.
select pg_temp.act_as(:lilly); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((select count(*) from jsonb_array_elements((public.photos_gallery(:lana))->'photos') x where x->>'id' = :'gw_photo') = 1
  and (select count(*) from jsonb_array_elements((public.photos_gallery(:lana))->'photos') x where x->>'id' in (:'g11', :'gm_photo')) = 0, 'Lilly''s gallery holds 10 May, the day she logged, and not 11 or 12 May');
reset role;

-- Another home.
select pg_temp.act_as(:haitham); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.photos_gallery(:lana))->>'error' = 'not_found', 'the Khans'' parent cannot list our child''s photos');
select pg_temp.assert((public.photo_heart_set(:'g11', false))->>'error' = 'not_found', 'nor touch our heart');
select pg_temp.assert(not exists (select 1 from public.photo_hearts), 'nor read our hearts');
reset role;
select pg_temp.assert((select count(*) from public.photo_hearts where attachment_id = :'g11') = 1, 'our heart stays');

-- A removed photo leaves the gallery, heart and all.
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.attachment_remove(:'g11'))->>'ok' = 'true', 'Mido removes the past photo');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements((public.photos_gallery(:lana))->'photos') x where x->>'id' = :'g11'), 'it is gone from the gallery');
select pg_temp.assert((public.photo_heart_set(:'g11', true))->>'error' = 'not_found', 'and a removed photo cannot be hearted');
select pg_temp.assert((public.photo_heart_set(:'gm_photo', false))->>'ok' = 'true', 'a second tap takes a heart off');
select pg_temp.assert((select not x ? 'heart' from jsonb_array_elements((public.photos_gallery(:lana))->'photos') x where x->>'id' = :'gm_photo'), 'and the gallery shows it off');
select pg_temp.assert((public.photos_gallery(:zayd))->>'error' = 'not_found', 'another home''s child: not found');
reset role;
rollback;
select set_config('request.jwt.claims', '', false);

-- 7250: a nanny starts with the days she logged and no saving. Rolled back.
begin;
select pg_temp.assert(not has_function_privilege('anon', 'public.member_save(uuid, text, text, text, date, text, boolean, text, boolean)', 'execute'), 'nobody signed out adds a nanny');
select pg_temp.assert(not (select prosecdef from pg_proc where oid = 'public.member_save(uuid, text, text, text, date, text, boolean, text, boolean)'::regprocedure), 'adding a nanny runs as the caller');
select pg_temp.act_as(:mido); select set_config('fam.m.member', '', true);
set local role authenticated;
select (public.member_save(null, 'Rosa', null, 'family_carer', null, 'Nanny', true, null, true)) as n1 \gset
select pg_temp.assert((:'n1'::jsonb)->>'ok' = 'true', 'Mido adds Rosa as the nanny');
select (public.member_save(null, 'Teta', null, 'family_carer', null, 'Grandmother', true, null, false)) as r1 \gset
select pg_temp.assert((:'r1'::jsonb)->>'ok' = 'true', 'and Teta as a relative');
select (public.member_save(null, 'Old way', null, 'family_carer', null, null, true, 'Mornings')) as o1 \gset
select pg_temp.assert((:'o1'::jsonb)->>'ok' = 'true', 'eight arguments still add a member as before');
select pg_temp.assert((public.member_save(null, 'Sam', null, 'sitter', null, null, true, null, true))->>'error' = 'bad_input', 'nanny is asked of a family carer only');
select pg_temp.assert((public.member_save((:'r1'::jsonb->>'id')::uuid, 'Teta', null, 'family_carer', null, 'Grandmother', true, null, true))->>'error' = 'bad_input', 'and only when adding');
reset role;
select pg_temp.assert((select photo_view = 'own_days' and photo_save = false and routine is null from public.members where id = (:'n1'::jsonb->>'id')::uuid), 'Rosa sees the days she logged, with no saving');
select pg_temp.assert((select photo_view is null and photo_save is null from public.members where id = (:'r1'::jsonb->>'id')::uuid), 'Teta keeps the relative''s default');
select pg_temp.assert((select photo_view is null and routine = 'Mornings' from public.members where id = (:'o1'::jsonb->>'id')::uuid), 'the eight-argument add keeps the default and the routine');
select pg_temp.assert(not exists (select 1 from public.members where display_name = 'Sam'), 'a refused nanny is not added');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'members' and action = 'edit' and module_id = 'photos' and allowed and target_id = :'n1'::jsonb->>'id') = 1, 'Rosa''s photo rules are in the audit log');

-- Only a parent adds a nanny, even one who may add members.
insert into public.permissions (role_id, module_id, action, allowed)
  select r.role_id, 'members', 'add', true from public.members r where r.id = :wafa
  on conflict (role_id, module_id, action) do update set allowed = true;
select pg_temp.act_as(:wafa); select set_config('fam.m.member', '', true);
set local role authenticated;
select pg_temp.assert((public.member_save(null, 'Nina', null, 'family_carer', null, 'Nanny', true, null, true))->>'error' = 'not_allowed', 'Wafa cannot add a nanny');
reset role;
select pg_temp.assert(not exists (select 1 from public.members where display_name = 'Nina'), 'and nobody was added');
select pg_temp.assert((select count(*) from public.audit_log where target_table = 'members' and action = 'add' and not allowed and actor_member = :wafa) >= 1, 'her refusal is in the audit log');
rollback;
select set_config('request.jwt.claims', '', false);

\echo 'All Step 1 to 6 database checks passed (view-as, adoptions, finishing, perf, chat, vaccines, end_if, milk, parity, smart care, coach, skills, week, helper skills, entry checks, memory, sprouty, timers, preview guards, signed out, end once, many homes, definer scope, home ops, homes per account, home on screen, invite links, helper cards, diaper, family words, milk past its time, after the first birthday, the child''s facts, the answer follows the member, the family''s day, the meal plan, before others join, more children, photo privacy, start codes and the password step, the vaccine card, photo capture, past photos, who sees the photos, the note limit, the text limits, a story per child, the day''s list whole, the stretch switch, the new-food watch, the photo gallery, the nanny''s photos).'
select count(*) as audit_rows, sum(case when allowed then 0 else 1 end) as denied from public.audit_log;
