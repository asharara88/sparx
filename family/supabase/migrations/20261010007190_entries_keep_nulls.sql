-- care_entries_list kept the day's entries whole again (10 December).
--
-- (Migration 7190.) Migration 7135 wrapped the whole answer in jsonb_strip_nulls, which strips recursively: an
-- entry with no note lost its "note" key (and a running one its "ended_at"), so the edit sheet
-- sent care_entry_update without p_note and PostgREST found no such function ("Could not find
-- the function public.care_entry_update(p_ended_at, p_id, p_occurred_at, p_payload)"). Nulls
-- inside a payload were dropped the same way. Only the two optional keys are left out now:
-- "moments" when there are none, an entry's "photos" when it has none, and a photo's "thumb"
-- when it has no small picture.
create or replace function public.care_entries_list(p_subject_id uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_module text := private.subject_module(p_subject_id);
  v_moments jsonb;
begin
  if v_module is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not private.authz(v_module, 'view', 'care_entries', p_subject_id::text,
                       jsonb_build_object('from', p_from, 'to', p_to)) then
    return private.denied('You are not allowed to see this log.');
  end if;
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'path', a.path, 'thumb', a.thumb_path, 'taken_at', a.taken_at,
                                                        'by', a.created_by, 'by_name', m.display_name)) order by a.taken_at desc, a.id)
    into v_moments
    from public.attachments a
    left join public.members m on m.id = a.created_by
   where a.entity_table = 'care_subjects' and a.entity_id = p_subject_id and a.deleted_at is null
     and a.taken_at >= p_from and a.taken_at < p_to;
  return jsonb_build_object('ok', true, 'entries', coalesce((
    select jsonb_agg(case when ph.photos is null then '{}'::jsonb else jsonb_build_object('photos', ph.photos) end || jsonb_build_object(
      'id', e.id, 'type_id', e.type_id, 'type_label', t.label, 'icon', t.icon,
      'occurred_at', e.occurred_at, 'ended_at', e.ended_at, 'payload', e.payload, 'note', e.note,
      'logged_by', e.logged_by, 'logged_by_name', lb.display_name,
      'attributed_to', e.attributed_to, 'attributed_name', ab.display_name) order by e.occurred_at desc)
    from public.care_entries e
    join public.care_entry_types t on t.id = e.type_id
    left join public.members lb on lb.id = e.logged_by
    left join public.members ab on ab.id = e.attributed_to
    left join lateral (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'path', a.path, 'thumb', a.thumb_path)) order by a.created_at, a.id) as photos
        from public.attachments a
       where a.entity_table = 'care_entries' and a.entity_id = e.id and a.deleted_at is null) ph on true
    where e.subject_id = p_subject_id and e.deleted_at is null
      and e.occurred_at >= p_from and e.occurred_at < p_to), '[]'::jsonb))
    || case when v_moments is null then '{}'::jsonb else jsonb_build_object('moments', v_moments) end;
end $$;
