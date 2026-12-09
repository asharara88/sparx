-- A length limit on a log entry's note and payload.
--
-- care_entries.note had no limit, so one account could make its own home slow or too large for
-- the nightly backup (a probe stored 2 MB notes as an ordinary new account; HANDOVER, "A home too
-- big to back up"). The app stops a note at 1000 characters (NOTE_MAX in lib/offline.ts: the
-- inputs stop typing there, and dictation or the helper are cut before sending). The database
-- allows 1200, so the system's own additions to a full note (the 12-hour timer cap appends
-- "Timer left on; end set to ...") never make a nightly job fail. A payload is a handful of
-- choices and numbers (the longest on live on 9 December: 126 bytes); 8 KB leaves room for the
-- keys jobs add (timer_ok, checked) and refuses a payload used as a store.
--
-- Live on 9 December the longest note was 76 characters, so every row already passes and the
-- checks are validated as they are added.

alter table public.care_entries
  add constraint care_entries_note_length check (note is null or char_length(note) <= 1200),
  add constraint care_entries_payload_size check (octet_length(payload::text) <= 8192);
