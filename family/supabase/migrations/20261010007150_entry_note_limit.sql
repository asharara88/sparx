-- A length limit on a log entry's note and payload.
--
-- care_entries.note had no limit, so one account could make its own home slow or too large for
-- the nightly backup (a probe stored 2 MB notes as an ordinary new account; HANDOVER, "A home too
-- big to back up"). The app stops a note at 1000 characters (NOTE_MAX in lib/offline.ts: the
-- inputs stop typing there, and dictation or the helper are cut before sending). The database
-- refuses a signed-in person's note past 1200 and payload past 8 KB. A payload is a handful of
-- choices and numbers (the longest on live on 9 December: 126 bytes; the longest note: 76
-- characters).
--
-- A trigger, not a check constraint: the system adds to entries itself (the 12-hour timer cap
-- appends "Timer left on; end set to ..." to the note, jobs add timer_ok and checked to the
-- payload), and a check would make such a write fail on an entry already at the limit; the
-- overdue-timer close is one statement for every home. So:
--   - a new entry is held whoever writes it, the definer functions too (medicine_give logs the
--     dose and note a person gives it, as its owner); nothing the system logs comes near the limit;
--   - an update is held for the signed-in roles (care_entry_update, the meal merge), and only
--     when it makes the note or payload longer than it was: an edit that leaves them as they were,
--     or shortens them, passes. The definer functions that update an entry only add the system's
--     own small keys or take the timer line away, so they are not held.

create or replace function private.care_entry_limits() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.note is not null and char_length(new.note) > 1200
     and (tg_op = 'INSERT' or char_length(new.note) > coalesce(char_length(old.note), 0)) then
    raise exception 'A note can be at most 1200 characters.' using errcode = 'check_violation';
  end if;
  if octet_length(new.payload::text) > 8192
     and (tg_op = 'INSERT' or octet_length(new.payload::text) > octet_length(old.payload::text)) then
    raise exception 'An entry''s details can be at most 8 KB.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke execute on function private.care_entry_limits() from public, anon;

create trigger care_entries_limits
  before insert or update of note, payload on public.care_entries
  for each row execute function private.care_entry_limits();
