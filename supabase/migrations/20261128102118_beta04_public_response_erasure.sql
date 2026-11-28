-- Request-scoped erasure of identifiable public feedback. Preserve published
-- instruments, collection budgets and all private/qualified evidence contracts.
create or replace function public.validation_protect_survey_history()
returns trigger language plpgsql set search_path = ''
as $$
declare
  erasure_id text := current_setting('saasscout.validation_erasure_submission', true);
begin
  if tg_op = 'DELETE' and current_user = 'postgres' then
    if (tg_table_name = 'validation_survey_submissions' and to_jsonb(old)->>'id' = erasure_id)
      or (tg_table_name = 'validation_survey_answers' and to_jsonb(old)->>'submission_id' = erasure_id) then
      return old;
    end if;
  end if;
  raise exception 'survey history is immutable' using errcode = '23514';
end;
$$;

create function public.validation_erase_public_response(
  p_method text,
  p_owner_id uuid,
  p_submission_id uuid
) returns boolean language plpgsql security invoker
set search_path = ''
as $$
declare
  submissions regclass;
  publications regclass;
  target_publication_id uuid;
  target_visitor_hash text;
  previous_erasure text;
  removed bigint;
begin
  if current_user <> 'postgres' then
    raise insufficient_privilege;
  end if;
  case p_method
    when 'survey' then
      submissions := 'public.validation_survey_submissions'::regclass;
      publications := 'public.validation_survey_publications'::regclass;
    when 'interactive_prototype' then
      submissions := 'public.validation_prototype_submissions'::regclass;
      publications := 'public.validation_prototype_publications'::regclass;
    when 'external_mvp' then
      submissions := 'public.validation_external_mvp_submissions'::regclass;
      publications := 'public.validation_external_mvp_publications'::regclass;
    when 'commercial_intent' then
      submissions := 'public.validation_commercial_intent_submissions'::regclass;
      publications := 'public.validation_commercial_intent_publications'::regclass;
    else
      raise exception 'Unsupported public response method' using errcode = '22023';
  end case;
  execute format('select publication_id from %s where owner_id = $1 and id = $2', submissions)
    into target_publication_id using p_owner_id, p_submission_id;
  if target_publication_id is null then
    return false;
  end if;

  -- Close the originating link under the same publication lock used by
  -- collection. This prevents a replay from recreating erased content.
  if p_method = 'survey' then
    update public.validation_survey_publications
    set state = 'revoked', revoked_at = clock_timestamp()
    where id = target_publication_id and owner_id = p_owner_id and state = 'published';
    previous_erasure := current_setting('saasscout.validation_erasure_submission', true);
    perform set_config('saasscout.validation_erasure_submission', p_submission_id::text, true);
    delete from public.validation_survey_answers
    where owner_id = p_owner_id and submission_id = p_submission_id;
  else
    execute format('update %s set revoked_at = clock_timestamp() where id = $1 and owner_id = $2 and revoked_at is null', publications)
      using target_publication_id, p_owner_id;
  end if;

  if p_method = 'interactive_prototype' then
    select s.visitor_hash into target_visitor_hash from public.validation_prototype_submissions s
    where s.owner_id = p_owner_id and s.id = p_submission_id;
    delete from public.validation_prototype_views v
    where v.owner_id = p_owner_id and v.publication_id = target_publication_id and v.visitor_hash = target_visitor_hash;
  end if;
  execute format('delete from %s where owner_id = $1 and id = $2', submissions)
    using p_owner_id, p_submission_id;
  get diagnostics removed = row_count;
  if p_method = 'survey' then
    perform set_config('saasscout.validation_erasure_submission', coalesce(previous_erasure, ''), true);
  end if;
  return removed = 1;
end;
$$;

revoke all on function public.validation_erase_public_response(text, uuid, uuid)
  from public, anon, authenticated, service_role;
