-- Length limits on the free text a person types, in the tables the nightly backup copies.
--
-- Migration 7150 limited a log entry's note and payload; the other free text had none, so one
-- account could still make its own home too large for the backup through a calendar note, the
-- notes board or a saved chat (HANDOVER, "A home too big to back up"). Each limit is far above
-- what anyone types: on live on 10 December the longest values were a calendar title of 53
-- characters, a calendar note of 130, the home's notes 137, a routine 323, a memory 204, a
-- child's profile 1.7 KB and a saved chat 19 KB. Text read from a photo (OCR) gets the widest
-- limit; the phone cuts OCR text to the same length before it sends it. A saved chat was already
-- held to about 400 KB by ask_chat_save; its 512 KB check is a backstop for any other path.
--
-- Plain checks: nothing the system does appends to these columns, so no job can trip them.

alter table public.calendar_events
  add constraint calendar_events_title_length check (char_length(title) <= 200),
  add constraint calendar_events_note_length check (note is null or char_length(note) <= 2000);
alter table public.notes
  add constraint notes_body_length check (body is null or char_length(body) <= 4000);
alter table public.household
  add constraint household_notes_length check (notes is null or char_length(notes) <= 4000),
  add constraint household_name_length check (char_length(name) <= 200);
alter table public.presence
  add constraint presence_note_length check (note is null or char_length(note) <= 500);
alter table public.care_custody
  add constraint care_custody_note_length check (note is null or char_length(note) <= 500);
alter table public.milk_bottles
  add constraint milk_bottles_note_length check (note is null or char_length(note) <= 1000);
alter table public.vaccinations
  add constraint vaccinations_note_length check (note is null or char_length(note) <= 1000),
  add constraint vaccinations_place_length check (place is null or char_length(place) <= 200),
  add constraint vaccinations_batch_length check (batch is null or char_length(batch) <= 100);
alter table public.medicines
  add constraint medicines_name_length check (char_length(name) <= 100);
alter table public.bag_items
  add constraint bag_items_label_length check (char_length(label) <= 200);
alter table public.attachments
  add constraint attachments_caption_length check (caption is null or char_length(caption) <= 1000),
  add constraint attachments_ocr_length check (ocr_text is null or char_length(ocr_text) <= 50000);
alter table public.assistant_memories
  add constraint assistant_memories_body_length check (char_length(body) <= 2000);
alter table public.members
  add constraint members_routine_length check (routine is null or char_length(routine) <= 4000),
  add constraint members_display_name_length check (char_length(display_name) <= 100);
alter table public.ask_chats
  add constraint ask_chats_messages_size check (octet_length(messages::text) <= 524288);
