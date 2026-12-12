-- The nanny's photo default (12 December 2026).
--
-- Since migration 7230 the nanny is a family carer, and a family carer's photo default is
-- every photo with Save (lib/photo-rules.ts, private.photo_scope()). The Photo Moments brief
-- asks for the nanny to start with only the days they logged and no saving. So adding a family
-- carer now asks "nanny or relative?", and a nanny gets those two rules set on their row as they
-- are added, in the same transaction: a nanny is never in the home with the wider default.
--
-- member_save gains a ninth argument, p_nanny, with no default: a call with seven or eight
-- arguments still reaches the version it reached before. p_nanny true is for a new family
-- carer only, and only a parent sets photo rules, so a nanny is added by a parent.

create or replace function public.member_save(
  p_id uuid, p_display_name text, p_email text, p_role_id text,
  p_birth_date date, p_relationship text, p_is_active boolean, p_routine text, p_nanny boolean
) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v jsonb; v_rules jsonb;
begin
  if not coalesce(p_nanny, false) then
    return public.member_save(p_id, p_display_name, p_email, p_role_id, p_birth_date, p_relationship, p_is_active, p_routine);
  end if;
  if p_id is not null or p_role_id is distinct from 'family_carer' then
    return jsonb_build_object('ok', false, 'error', 'bad_input', 'message', 'Nanny is asked only when adding a family carer.');
  end if;
  if public.current_member_id() is null then
    return jsonb_build_object('ok', false, 'error', 'not_allowed', 'message', 'Sign in first.');
  end if;
  if not private.is_admin() or private.read_only_preview() then
    perform private.audit_write('members', 'add', false, 'members', null);
    return private.denied('Only a parent adds the nanny.');
  end if;
  begin
    v := public.member_save(p_id, p_display_name, p_email, p_role_id, p_birth_date, p_relationship, p_is_active, p_routine);
    if not coalesce((v->>'ok')::boolean, false) then
      return v;
    end if;
    v_rules := public.member_photo_rules_save((v->>'id')::uuid, 'own_days', false);
    if not coalesce((v_rules->>'ok')::boolean, false) then
      raise exception using errcode = 'P0001', message = 'nanny_rules';
    end if;
  exception when sqlstate 'P0001' then
    if sqlerrm = 'nanny_rules' then
      -- The add is undone with the block: no nanny with the wider default.
      return v_rules;
    end if;
    raise;
  end;
  return v;
end $$;
revoke execute on function public.member_save(uuid, text, text, text, date, text, boolean, text, boolean) from public, anon;
grant execute on function public.member_save(uuid, text, text, text, date, text, boolean, text, boolean) to authenticated, service_role;
