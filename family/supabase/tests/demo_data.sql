-- Demo data for screenshots and local play: two weeks of Lana's log,
-- her first meals and this week's meal plan, notes, chat, milk, calendar, vaccines. Run after the
-- migrations on a local database built by run-local.sh (needs the stub).
--   su postgres -c "psql -d family_shots -v ON_ERROR_STOP=1 -f supabase/tests/demo_data.sql"
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
update public.members set email = 'dana@test.local'  where id = '00000000-0000-4000-8000-000000000002' and email is null;
update public.members set email = 'wafa@test.local'  where id = '00000000-0000-4000-8000-000000000003' and email is null;
update public.members set email = 'luda@test.local'  where id = '00000000-0000-4000-8000-000000000004' and email is null;
update public.members set email = 'lilly@test.local' where id = '00000000-0000-4000-8000-000000000005' and email is null;
insert into auth.users (id, email) select m.id, m.email from public.members m where m.email is not null and m.user_id is null on conflict (email) do nothing;
-- Linked as scripts/setup-household.mjs links them: an e-mail alone links nothing (migration 7097).
update public.members m set user_id = m.id where m.email is not null and m.user_id is null and exists (select 1 from auth.users u where u.id = m.id);
update public.members set photo_path = null, breastfeeds = true where id = '00000000-0000-4000-8000-000000000002';

create or replace function pg_temp.at(day date, hm text) returns timestamptz language sql as $f$ select (day + hm::time) at time zone 'Asia/Dubai' $f$;
create or replace function pg_temp.act_as(p_member uuid) returns void language plpgsql as $$
declare v_user uuid;
begin
  select user_id into v_user from public.members where id = p_member;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_user, 'role', 'authenticated')::text, false);
end $$;
\set mido  '''00000000-0000-4000-8000-000000000001'''
\set dana  '''00000000-0000-4000-8000-000000000002'''
\set wafa  '''00000000-0000-4000-8000-000000000003'''
\set luda  '''00000000-0000-4000-8000-000000000004'''
\set lilly '''00000000-0000-4000-8000-000000000005'''
\set lana  '''00000000-0000-4000-8000-00000000a001'''
-- Her live row was made on 10 October 2026: the day her vaccine book counts from (migration 6500).
update public.care_subjects set created_at = timestamptz '2026-10-10 12:00+04' where id = :lana;

-- Lana: fourteen days, as Dana (breast) and Luda (bottles on weekdays). The bottles were
-- Lilly's until a home carer lost "add" on the log: care_entry_log then refused each one
-- without an error, and the demo day read "Feed 8 h ago" with four feeds in 24 hours.
select pg_temp.act_as(:dana);
set role authenticated;
do $$
declare d int; day date; tz text := 'Asia/Dubai'; n timestamptz := now();
begin
  for d in reverse 13..0 loop
    day := (n at time zone tz)::date - d;
    -- night sleep from the evening before, split by a 1 am feed
    if pg_temp.at(day, '00:55') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.sleep', pg_temp.at(day - 1, '19:50'), pg_temp.at(day, '00:55'), '{"place":"Cot"}'); end if;
    if pg_temp.at(day, '01:00') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '01:00'), pg_temp.at(day, '01:18'), '{"method":"Breast","side":"Right","duration_min":18}'); end if;
    if pg_temp.at(day, '06:10') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.sleep', pg_temp.at(day, '01:25'), pg_temp.at(day, '06:10'), '{"place":"Cot"}'); end if;
    if pg_temp.at(day, '06:30') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '06:30'), pg_temp.at(day, '06:52'), '{"method":"Breast","side":"Left","duration_min":22}'); end if;
    if pg_temp.at(day, '07:05') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.diaper', pg_temp.at(day, '07:05'), null, '{"kind":"Both"}'); end if;
    if pg_temp.at(day, '09:40') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.sleep', pg_temp.at(day, '08:30'), pg_temp.at(day, '09:40'), '{"place":"Pram"}'); end if;
    if pg_temp.at(day, '10:10') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.diaper', pg_temp.at(day, '10:10'), null, '{"kind":"Wet"}'); end if;
    if pg_temp.at(day, '12:50') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.sleep', pg_temp.at(day, '11:35'), pg_temp.at(day, '12:50'), '{"place":"Cot"}'); end if;
    if pg_temp.at(day, '13:05') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.diaper', pg_temp.at(day, '13:05'), null, '{"kind":"Dirty"}'); end if;
    if pg_temp.at(day, '15:35') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.sleep', pg_temp.at(day, '14:30'), pg_temp.at(day, '15:35'), '{"place":"Arms"}'); end if;
    if pg_temp.at(day, '16:20') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.diaper', pg_temp.at(day, '16:20'), null, '{"kind":"Wet"}'); end if;
    if pg_temp.at(day, '18:20') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '18:20'), pg_temp.at(day, '18:45'), '{"method":"Breast","side":"Right","duration_min":25}'); end if;
    if pg_temp.at(day, '19:30') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.diaper', pg_temp.at(day, '19:30'), null, '{"kind":"Both"}'); end if;
    if pg_temp.at(day, '21:30') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '21:30'), pg_temp.at(day, '21:45'), '{"method":"Bottle","amount_ml":150,"milk":"Fridge"}'); end if;
  end loop;
end $$;
reset role;
select pg_temp.act_as(:luda);
set role authenticated;
do $$
declare d int; day date; tz text := 'Asia/Dubai'; n timestamptz := now();
begin
  for d in reverse 13..0 loop
    day := (n at time zone tz)::date - d;
    if extract(isodow from day) <= 5 then
      if pg_temp.at(day, '09:50') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '09:50'), pg_temp.at(day, '10:05'), '{"method":"Bottle","amount_ml":120,"milk":"Fridge"}'); end if;
      if pg_temp.at(day, '13:10') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '13:10'), pg_temp.at(day, '13:25'), '{"method":"Bottle","amount_ml":130,"milk":"Fridge"}'); end if;
      if pg_temp.at(day, '16:00') < n then perform public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.feed', pg_temp.at(day, '16:00'), pg_temp.at(day, '16:15'), '{"method":"Bottle","amount_ml":120,"milk":"Fridge"}'); end if;
    end if;
  end loop;
end $$;
reset role;

-- Her first meals: eight over six days, saved as the meal sheet saves them (all five answers, in
-- the Meal entry's own words, migration 5800). Carrot three times, avocado twice (the second this
-- morning), lentils and banana for the first time this week (the banana only a taste), and egg
-- once, two days ago, with a rash. One at 07:40, which Dana gives before work; the one at 17:00 is
-- Luda's on a weekday and Dana's at the weekend, as the bottles are. A meal still to come today is
-- not logged, so a database built before 07:40 in Dubai has seven. Before the "with ..." switch
-- below, so each meal carries the name of who gave it.
create or replace function pg_temp.log_meals(p_who text) returns void language plpgsql as $f$
declare m record; day date; n timestamptz := now(); r jsonb;
begin
  for m in
    select * from (values
      (5, '07:40', 'Carrot',  'A few spoons', 'No',  'None', 'None'),
      (4, '07:40', 'Avocado', 'A few spoons', 'No',  'None', 'None'),
      (4, '17:00', 'Carrot',  'A few spoons', 'No',  'None', 'None'),
      (3, '07:40', 'Lentils', 'A few spoons', 'Yes', 'None', 'None'),
      (2, '07:40', 'Egg',     'A few spoons', 'No',  'Egg',  'Rash'),
      (1, '07:40', 'Banana',  'A taste',      'Yes', 'None', 'None'),
      (1, '17:00', 'Carrot',  'A few spoons', 'No',  'None', 'None'),
      (0, '07:40', 'Avocado', 'A few spoons', 'No',  'None', 'None')
    ) as t(d, hm, food, amount, new_food, allergen, reaction)
  loop
    day := (n at time zone 'Asia/Dubai')::date - m.d;
    if pg_temp.at(day, m.hm) < n and (p_who = 'dana') = (m.hm = '07:40' or extract(isodow from day) > 5) then
      r := public.care_entry_log('00000000-0000-4000-8000-00000000a001', 'lana.meal', pg_temp.at(day, m.hm), null,
        jsonb_build_object('food', m.food, 'amount', m.amount, 'new_food', m.new_food, 'allergen', m.allergen, 'reaction', m.reaction));
      if not coalesce((r->>'ok')::boolean, false) then raise exception 'demo_data.sql: the meal % on day -% was not logged: %', m.food, m.d, r; end if;
    end if;
  end loop;
end $f$;
select pg_temp.act_as(:dana);
set role authenticated;
select pg_temp.log_meals('dana');
reset role;
select pg_temp.act_as(:luda);
set role authenticated;
select pg_temp.log_meals('luda');
reset role;

-- Right now: a nap that started 25 minutes ago, Dana has Lana, Lilly is in
select pg_temp.act_as(:dana);
set role authenticated;
select public.care_entry_log(:lana, 'lana.sleep', now() - interval '25 minutes', null, '{"place":"Cot"}');
select public.custody_set(:lana, :dana);
select public.milk_add(120, 'fridge', now() - interval '2 hours', 'Morning pump');
select public.milk_add(150, 'fridge', now() - interval '26 hours', null);
select public.milk_add(180, 'freezer', now() - interval '9 days', null);
select public.milk_add(180, 'freezer', now() - interval '12 days', null);
select public.chat_send('Lana had a big smile at bath time 😊', null);
reset role;
select pg_temp.act_as(:lilly);
set role authenticated;
select public.attendance_toggle();
select public.chat_send('Lana fed 120 ml at 9:50 and went down for a nap', null);
reset role;

-- Growth and milestones, vaccines, the doctor's card
select pg_temp.act_as(:mido);
set role authenticated;
select public.care_entry_log(:lana, 'lana.growth', timestamptz '2026-06-05 12:00+04', null, '{"weight_kg":3.38,"length_cm":52,"head_cm":36}', 'At birth, NMC Royal Hospital Abu Dhabi');
select public.care_entry_log(:lana, 'lana.growth', timestamptz '2026-07-06 10:00+04', null, '{"weight_kg":4.55,"length_cm":55.5}', null);
select public.care_entry_log(:lana, 'lana.growth', timestamptz '2026-08-06 10:00+04', null, '{"weight_kg":5.5,"length_cm":59,"head_cm":39.5}', 'Two-month visit');
select public.care_entry_log(:lana, 'lana.growth', timestamptz '2026-09-07 10:00+04', null, '{"weight_kg":6.2,"length_cm":61.5}', null);
select public.care_entry_log(:lana, 'lana.growth', timestamptz '2026-10-05 10:00+04', null, '{"weight_kg":6.75,"length_cm":63,"head_cm":41}', null);
select public.care_entry_log(:lana, 'lana.milestone', timestamptz '2026-08-20 17:00+04', null, '{"what":"First real laugh"}', null);
select public.care_entry_log(:lana, 'lana.milestone', timestamptz '2026-09-28 11:00+04', null, '{"what":"Rolled from tummy to back"}', null);
select public.care_entry_log(:lana, 'lana.appointment', timestamptz '2026-08-06 10:30+04', null, '{"clinic":"NMC Royal Hospital Abu Dhabi","reason":"2-month check and vaccines"}', 'All good. 5.5 kg.');
select public.vaccine_record(:lana, 'bcg_1', date '2026-06-06', 'NMC Royal Hospital Abu Dhabi, Dr Sameh Abdelazim', '0375MA030', 'Expiry 06/27. From the NMC card.');
select public.vaccine_record(:lana, 'hepb_1', date '2026-06-06', 'NMC Royal Hospital Abu Dhabi, Dr Sameh Abdelazim', '0325Q016C', null);
select public.vaccine_record(:lana, 'hexa_1', date '2026-08-06', 'NMC Royal Hospital Abu Dhabi, Dr Sameh Abdelazim', 'A21CE609B', 'Infanrix Hexa');
select public.vaccine_record(:lana, 'pcv_1', date '2026-08-06', 'NMC Royal Hospital Abu Dhabi, Dr Sameh Abdelazim', 'NG6862', 'Prevenar 20');
select public.vaccine_record(:lana, 'rota_1', date '2026-08-06', 'NMC Royal Hospital Abu Dhabi, Dr Sameh Abdelazim', 'AROLES24AE', 'Rotarix');
select public.subject_profile_save(:lana, (select profile from public.care_subjects where id = :lana) || '{"doctor_questions":"Hip screening was not ticked on the card. Was it done?\nFlu jab from 6 months?"}'::jsonb, null, null);

-- This week's plan, by hand (migration 7075): four days from today, one meal a day as her age has
-- it. Today and tomorrow are foods from her log (carrot, lentils), then one typed that is not in
-- her log (sweet potato), then avocado again; the last three days of the week are left empty.
-- Today's is not the avocado she was given this morning, so it is still waiting on Meals.
select public.subject_meal_plan_save(:lana, jsonb_build_object(
  to_char((now() at time zone 'Asia/Dubai')::date,     'YYYY-MM-DD'), '[{"food": "Carrot"}]'::jsonb,
  to_char((now() at time zone 'Asia/Dubai')::date + 1, 'YYYY-MM-DD'), '[{"food": "Lentils"}]'::jsonb,
  to_char((now() at time zone 'Asia/Dubai')::date + 2, 'YYYY-MM-DD'), '[{"food": "Sweet potato"}]'::jsonb,
  to_char((now() at time zone 'Asia/Dubai')::date + 3, 'YYYY-MM-DD'), '[{"food": "Avocado"}]'::jsonb));

-- Calendar and notes
select public.calendar_save(null, 'Lana: 4-month vaccines (second doses)', 'appointment', timestamptz '2026-10-15 09:00+04', timestamptz '2026-10-15 10:00+04', true, 'household', null, 'Second doses of the 2-month vaccines.');
select public.calendar_save(null, 'Dana''s parents for dinner', 'guest', (current_date + 3 + time '19:00') at time zone 'Asia/Dubai', (current_date + 3 + time '22:00') at time zone 'Asia/Dubai', false, 'household', null, null);
select public.calendar_save(null, 'Amazon delivery', 'delivery', (current_date + 1 + time '14:00') at time zone 'Asia/Dubai', null, false, 'household', '00000000-0000-4000-8000-000000000005', 'Diapers size 3');
select public.calendar_save(null, 'AC service', 'contractor', (current_date + 5 + time '10:00') at time zone 'Asia/Dubai', (current_date + 5 + time '12:00') at time zone 'Asia/Dubai', false, 'household', null, null);
select public.note_save(null, 'Bedtime routine: bath 18:45, feed, story, cot by 19:30.', false, true);
select public.note_save(null, 'Formula tin opened Monday. Finish within 4 weeks.', false, false);
select public.note_save(null, 'Call insurance about the policy expiry on Lana''s card.', true, false);
reset role;

-- Wafa's preferences
select pg_temp.act_as(:wafa);
set role authenticated;
select public.me_prefs_save('ar', true, null, false);
reset role;

-- The calls above do not look at their answers, so a call that refused would leave a quiet hole.
-- Count what each kind of call leaves in Lana's home; short of one run's worth, the seed is broken.
do $$
declare
  lana constant uuid := '00000000-0000-4000-8000-00000000a001';
  home uuid := (select household_id from public.care_subjects where id = lana);
  n record;
begin
  select (select count(*) from public.care_entries where subject_id = lana and deleted_at is null and type_id in ('lana.feed', 'lana.sleep', 'lana.diaper')) as log,
         (select count(*) from public.milk_bottles where household_id = home) as bottles,
         (select count(*) from public.vaccinations where subject_id = lana) as doses,
         (select count(*) from public.notes where household_id = home) as notes,
         (select count(*) from public.calendar_events where household_id = home) as events,
         (select count(*) from public.care_custody where subject_id = lana) as custody,
         -- seven meals on the days before today, and an eighth once it is past 07:40 in Dubai
         (select count(*) from public.care_entries where subject_id = lana and deleted_at is null and type_id = 'lana.meal') as meals,
         (select count(*) from public.care_entries where subject_id = lana and deleted_at is null and type_id = 'lana.meal'
            and (payload->>'new_food' = 'Yes' or payload->>'reaction' = 'Rash' or payload->>'amount' = 'A taste')) as meals_marked,
         (select count(*) from public.care_subjects s, jsonb_each(s.settings->'meal_plan'->'days') where s.id = lana) as plan_days
    into n;
  if n.log < 100 or n.bottles < 4 or n.doses < 5 or n.notes < 3 or n.events < 4 or n.custody < 1
     or n.meals < 7 or n.meals_marked < 3 or n.plan_days < 4 then
    raise exception 'demo_data.sql left Lana''s home short of what it makes: %', row_to_json(n);
  end if;
end $$;
\o
\echo 'Demo data loaded.'
