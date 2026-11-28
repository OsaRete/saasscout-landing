-- The founder command can append a founder interpretation to an owned interview,
-- or replace its one current founder interpretation. Existing evidence writers
-- and B3.1/B4.2 qualification and snapshot contracts retain their own grants.
create function public.validation_insert_founder_classification(
  p_owner_id uuid,
  p_observation_id uuid,
  p_polarity text,
  p_rationale text,
  p_supersedes_classification_id uuid
) returns jsonb language plpgsql security invoker
set search_path = ''
as $$
declare
  observation public.validation_evidence_observations;
  existing public.validation_evidence_classifications;
  current_rows uuid[];
begin
  select o.* into observation
  from public.validation_evidence_observations o
  join public.validation_experiment_versions e
    on e.id = o.experiment_version_id and e.owner_id = o.owner_id
  where o.id = p_observation_id and o.owner_id = p_owner_id
    and e.family = 'customer_interview';
  if not found then
    raise exception 'Interview observation not found' using errcode = 'P0002';
  end if;

  -- Match the existing interview classification lock order before reading
  -- the current chain so competing first writes/corrections cannot fork it.
  perform public.validation_b31_lock('experiment', observation.experiment_version_id::text);
  if observation.participant_id is not null then
    perform public.validation_b31_lock('participant', observation.participant_id::text);
  end if;

  select array_agg(c.id) into current_rows
  from public.validation_evidence_classifications c
  where c.owner_id = p_owner_id and c.observation_id = p_observation_id
    and c.authority_status = 'authoritative'
    and not exists (
      select 1 from public.validation_evidence_classifications next
      where next.owner_id = c.owner_id and next.observation_id = c.observation_id
        and next.supersedes_classification_id = c.id
    );
  if cardinality(current_rows) > 1 then
    raise exception 'Conflicting historical classifications' using errcode = '23505';
  end if;
  if cardinality(current_rows) = 1 then
    select * into strict existing
    from public.validation_evidence_classifications
    where id = current_rows[1] and owner_id = p_owner_id and observation_id = p_observation_id;
    if existing.classification_source is distinct from 'user_supplied' then
      raise exception 'The current classification has different provenance' using errcode = '23505';
    end if;
    if existing.supersedes_classification_id is not distinct from p_supersedes_classification_id
      and existing.polarity is not distinct from p_polarity
      and existing.rationale is not distinct from p_rationale then
      return to_jsonb(existing) - 'owner_id';
    end if;
  end if;
  if existing.id is distinct from p_supersedes_classification_id then
    raise exception 'The current classification changed' using errcode = '23505';
  end if;

  return public.validation_insert_classification(
    p_owner_id, p_observation_id, p_polarity,
    'user_supplied', 'authoritative', p_rationale, p_supersedes_classification_id
  );
end;
$$;

revoke all on function public.validation_insert_founder_classification(uuid, uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.validation_insert_founder_classification(uuid, uuid, text, text, uuid)
  to service_role;


-- A status transition preserves saved working notes unless the founder edits them.
create or replace function public.validation_update_interview_session(
  p_owner_id uuid,
  p_session_id uuid,
  p_expected_status text,
  p_target_status text,
  p_notes text
)
returns jsonb
language plpgsql
set search_path=public
as $$
declare
  current_session public.validation_interview_sessions;
  parent public.validation_experiment_versions;
  s public.validation_interview_sessions;
  t timestamptz := clock_timestamp();
begin
  select *
  into current_session
  from public.validation_interview_sessions
  where
    id = p_session_id
    and owner_id = p_owner_id;

  if not found then
    raise exception 'stale interview'
      using errcode='40001';
  end if;

  perform public.validation_b31_lock(
    'experiment',
    current_session.experiment_version_id::text
  );

  perform public.validation_b31_lock(
    'participant',
    current_session.participant_id::text
  );

  if
    p_expected_status = 'draft'
    and p_target_status = 'in_progress'
  then
    select *
    into parent
    from public.validation_experiment_versions
    where
      id = current_session.experiment_version_id
      and owner_id = p_owner_id
      and family = 'customer_interview';

    if
      not found
      or parent.lifecycle <> 'running'
    then
      raise exception
        'parent experiment is not running'
        using errcode='40001';
    end if;
  end if;

  update public.validation_interview_sessions
  set
    notes = case when p_notes is null then notes else nullif(p_notes, '') end,
    status = p_target_status,
    started_at = case
      when p_target_status = 'in_progress'
        then coalesce(started_at, t)
      else started_at
    end,
    completed_at = case
      when p_target_status = 'completed'
        then t
      else completed_at
    end,
    cancelled_at = case
      when p_target_status = 'cancelled'
        then t
      else cancelled_at
    end
  where
    id = p_session_id
    and owner_id = p_owner_id
    and status = p_expected_status
  returning *
  into s;

  if not found then
    raise exception 'stale interview'
      using errcode='40001';
  end if;

  return to_jsonb(s) - 'owner_id';
end
$$;
